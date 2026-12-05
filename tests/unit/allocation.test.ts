import { describe, expect, it } from "vitest";

import {
  allocateSeats,
  type Candidate,
  type Seat,
} from "../../workers/allocation/src/allocator.js";

function candidate(id: string, overrides: Partial<Candidate> = {}): Candidate {
  return {
    id,
    applicationTime: "2026-12-01T10:00:00Z",
    districtPreferences: ["HYDERABAD", "MEDCHAL", "RANGAREDDY"],
    requiresAccessibleSeat: false,
    requiresScribe: false,
    ...overrides,
  };
}

function seat(id: string, overrides: Partial<Seat> = {}): Seat {
  return {
    id,
    centreId: "centre-1",
    districtId: "HYDERABAD",
    shiftId: "shift-1",
    accessible: false,
    scribeSupported: false,
    ...overrides,
  };
}

describe("Deterministic seat allocation", () => {
  it("allocates available seats", () => {
    const result = allocateSeats([candidate("c1")], [seat("s1")]);

    expect(result.assignments).toHaveLength(1);
    expect(result.unallocated).toHaveLength(0);
  });

  it("never exceeds seat capacity", () => {
    const result = allocateSeats([candidate("c1"), candidate("c2")], [seat("s1")]);

    expect(result.assignments).toHaveLength(1);
    expect(result.unallocated).toHaveLength(1);
  });

  it("prioritises earlier applicants", () => {
    const result = allocateSeats(
      [
        candidate("c1", {
          applicationTime: "2026-12-02T10:00:00Z",
        }),
        candidate("c2"),
      ],
      [seat("s1")],
    );

    expect(result.assignments[0]?.candidateId).toBe("c2");
  });

  it("respects district preferences", () => {
    const result = allocateSeats(
      [candidate("c1")],
      [seat("s1", { districtId: "MEDCHAL" }), seat("s2")],
    );

    expect(result.assignments[0]?.seatId).toBe("s2");
  });

  it("falls back to the second district", () => {
    const result = allocateSeats([candidate("c1")], [seat("s1", { districtId: "MEDCHAL" })]);

    expect(result.assignments[0]?.districtId).toBe("MEDCHAL");
  });

  it("requires accessible seats", () => {
    const result = allocateSeats(
      [
        candidate("c1", {
          requiresAccessibleSeat: true,
        }),
      ],
      [seat("s1"), seat("s2", { accessible: true })],
    );

    expect(result.assignments[0]?.seatId).toBe("s2");
  });

  it("requires scribe support", () => {
    const result = allocateSeats(
      [
        candidate("c1", {
          requiresScribe: true,
        }),
      ],
      [seat("s1")],
    );

    expect(result.unallocated).toEqual(["c1"]);
  });

  it("prefers ordinary seats for ordinary candidates", () => {
    const result = allocateSeats([candidate("c1")], [seat("s1", { accessible: true }), seat("s2")]);

    expect(result.assignments[0]?.seatId).toBe("s2");
  });

  it("rejects duplicate seat inventory", () => {
    expect(() => allocateSeats([candidate("c1")], [seat("s1"), seat("s1")])).toThrow();
  });

  it("rejects duplicate candidates", () => {
    expect(() => allocateSeats([candidate("c1"), candidate("c1")], [seat("s1")])).toThrow();
  });

  it("produces identical results for reordered inputs", () => {
    const candidates = [candidate("c1"), candidate("c2"), candidate("c3")];

    const seats = [seat("s1"), seat("s2"), seat("s3")];

    expect(allocateSeats(candidates, seats)).toEqual(
      allocateSeats([...candidates].reverse(), [...seats].reverse()),
    );
  });

  it("never assigns the same seat twice", () => {
    const candidates = Array.from({ length: 1000 }, (_, i) => candidate(`candidate-${i}`));

    const seats = Array.from({ length: 1000 }, (_, i) => seat(`seat-${i}`));

    const result = allocateSeats(candidates, seats);

    expect(result.assignments).toHaveLength(1000);

    expect(new Set(result.assignments.map((a) => a.seatId)).size).toBe(1000);
  });
});
