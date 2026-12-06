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

describe("Advanced allocation invariants", () => {
  it("reserves accessible seats for candidates who need them", () => {
    const result = allocateSeats(
      [
        candidate("ordinary", {
          applicationTime: "2026-12-01T09:00:00Z",
        }),
        candidate("accessible", {
          requiresAccessibleSeat: true,
        }),
      ],
      [
        seat("accessible-seat", {
          accessible: true,
        }),
        seat("ordinary-seat", {
          districtId: "MEDCHAL",
        }),
      ],
    );

    expect(result.unallocated).toHaveLength(0);

    expect(
      result.assignments.find(
        (a) => a.candidateId === "accessible",
      )?.seatId,
    ).toBe("accessible-seat");
  });

  it("reserves scribe seats for candidates who need them", () => {
    const result = allocateSeats(
      [
        candidate("ordinary"),
        candidate("scribe", {
          requiresScribe: true,
        }),
      ],
      [
        seat("scribe-seat", {
          scribeSupported: true,
        }),
        seat("ordinary-seat", {
          districtId: "MEDCHAL",
        }),
      ],
    );

    expect(result.unallocated).toHaveLength(0);

    expect(
      result.assignments.find(
        (a) => a.candidateId === "scribe",
      )?.seatId,
    ).toBe("scribe-seat");
  });

  it("prioritises candidates requiring both facilities", () => {
    const result = allocateSeats(
      [
        candidate("accessible", {
          requiresAccessibleSeat: true,
        }),
        candidate("both", {
          requiresAccessibleSeat: true,
          requiresScribe: true,
        }),
      ],
      [
        seat("both-seat", {
          accessible: true,
          scribeSupported: true,
        }),
        seat("accessible-seat", {
          accessible: true,
          districtId: "MEDCHAL",
        }),
      ],
    );

    expect(result.unallocated).toHaveLength(0);

    expect(
      result.assignments.find(
        (a) => a.candidateId === "both",
      )?.seatId,
    ).toBe("both-seat");
  });

  it("never assigns incompatible specialised seats", () => {
    const result = allocateSeats(
      [
        candidate("both", {
          requiresAccessibleSeat: true,
          requiresScribe: true,
        }),
      ],
      [
        seat("accessible", {
          accessible: true,
        }),
        seat("scribe", {
          scribeSupported: true,
        }),
      ],
    );

    expect(result.assignments).toHaveLength(0);
    expect(result.unallocated).toEqual(["both"]);
  });

  it("never assigns seats outside district preferences", () => {
    const result = allocateSeats(
      [candidate("c1")],
      [seat("s1", { districtId: "OTHER" })],
    );

    expect(result.assignments).toHaveLength(0);
    expect(result.unallocated).toEqual(["c1"]);
  });

  it("rejects invalid application timestamps", () => {
    expect(() =>
      allocateSeats(
        [candidate("c1", {
          applicationTime: "invalid",
        })],
        [seat("s1")],
      ),
    ).toThrow();
  });

  it("rejects duplicate district preferences", () => {
    expect(() =>
      allocateSeats(
        [candidate("c1", {
          districtPreferences: ["A", "A", "B"],
        })],
        [seat("s1")],
      ),
    ).toThrow();
  });

  it("produces stable assignments across repeated executions", () => {
    const candidates = Array.from(
      { length: 100 },
      (_, i) => candidate(`candidate-${i}`, {
        requiresAccessibleSeat: i % 10 === 0,
      }),
    );

    const seats = Array.from(
      { length: 100 },
      (_, i) => seat(`seat-${i}`, {
        accessible: i % 10 === 0,
      }),
    );

    const first = allocateSeats(candidates, seats);

    expect(first.unallocated).toHaveLength(0);

    for (let i = 0; i < 5; i++) {
      expect(
        allocateSeats(
          [...candidates].reverse(),
          [...seats].reverse(),
        ),
      ).toEqual(first);
    }
  });
});
