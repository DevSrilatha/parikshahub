import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { performance } from "node:perf_hooks";

import {
  allocateSeats,
  type Candidate,
  type Seat,
  type AllocationResult,
} from "../services/exam-operations/src/domain/allocator.js";

const total = Number(process.env.ALLOCATION_SIZE ?? 900000);

assert.ok(Number.isSafeInteger(total) && total > 0);

console.log("=== SCENARIO 2: DETERMINISTIC ALLOCATION ===");

const candidates: Candidate[] = Array.from(
  { length: total },
  (_, i) => ({
    id: `candidate-${i}`,
    applicationTime:
      new Date(1796000000000 + i * 1000).toISOString(),
    districtPreferences: [
      `district-${i % 30}`,
      `district-${(i + 1) % 30}`,
      `district-${(i + 2) % 30}`,
    ],
    requiresAccessibleSeat: i % 20 === 0,
    requiresScribe: i % 50 === 0,
  }),
);

const seats: Seat[] = Array.from(
  { length: total },
  (_, i) => ({
    id: `seat-${i}`,
    centreId: `centre-${i % 450}`,
    districtId: `district-${i % 30}`,
    shiftId: `shift-${Math.floor(i * 3 / total) + 1}`,
    accessible: i % 20 === 0,
    scribeSupported: i % 50 === 0,
  }),
);

function hashResult(result: AllocationResult) {
  const hash = createHash("sha256");

  for (const assignment of result.assignments) {
    hash.update(JSON.stringify(assignment));
    hash.update("\n");
  }

  for (const candidate of result.unallocated) {
    hash.update(`unallocated:${candidate}\n`);
  }

  return hash.digest("hex");
}

const groupKey = (centre: string, shift: string) =>
  `${centre}:${shift}`;

const capacity = new Map<string, number>();

for (const seat of seats) {
  const key = groupKey(seat.centreId, seat.shiftId);

  capacity.set(key, (capacity.get(key) ?? 0) + 1);
}

let firstHash = "";
let firstDuration = 0;
let accessibleCount = 0;
let scribeCount = 0;
let heapMB = 0;

function verifyFirstRun() {
  const start = performance.now();
  const result = allocateSeats(candidates, seats);

  firstDuration = performance.now() - start;

  assert.equal(result.assignments.length, total);
  assert.equal(result.unallocated.length, 0);

  console.log("PASS: Every candidate allocated");

  const usedSeats = new Set<string>();
  const usedCandidates = new Set<string>();
  const occupied = new Map<string, number>();

  for (const assignment of result.assignments) {
    assert.ok(!usedSeats.has(assignment.seatId));
    assert.ok(!usedCandidates.has(assignment.candidateId));

    usedSeats.add(assignment.seatId);
    usedCandidates.add(assignment.candidateId);

    const candidateIndex = Number(
      assignment.candidateId.slice("candidate-".length),
    );

    const seatIndex = Number(
      assignment.seatId.slice("seat-".length),
    );

    const candidate = candidates[candidateIndex];
    const seat = seats[seatIndex];

    assert.ok(candidate);
    assert.ok(seat);

    assert.equal(candidate.id, assignment.candidateId);
    assert.equal(seat.id, assignment.seatId);
    assert.equal(seat.centreId, assignment.centreId);
    assert.equal(seat.shiftId, assignment.shiftId);
    assert.equal(seat.districtId, assignment.districtId);

    assert.ok(
      candidate.districtPreferences.includes(seat.districtId),
    );

    if (candidate.requiresAccessibleSeat) {
      assert.ok(seat.accessible);
      accessibleCount++;
    }

    if (candidate.requiresScribe) {
      assert.ok(seat.scribeSupported);
      scribeCount++;
    }

    const key = groupKey(seat.centreId, seat.shiftId);
    const count = (occupied.get(key) ?? 0) + 1;

    occupied.set(key, count);

    assert.ok(count <= (capacity.get(key) ?? 0));
  }

  assert.equal(usedSeats.size, total);
  assert.equal(usedCandidates.size, total);

  console.log("PASS: No duplicate seats");
  console.log("PASS: No duplicate candidates");
  console.log("PASS: Centre-shift capacity respected");
  console.log("PASS: Accessibility requirements respected");
  console.log("PASS: Scribe requirements respected");
  console.log("PASS: District preferences respected");

  firstHash = hashResult(result);

  heapMB = Math.round(
    process.memoryUsage().heapUsed / 1024 / 1024,
  );
}

verifyFirstRun();

const repeatStart = performance.now();

const secondHash = hashResult(
  allocateSeats(
    candidates.reverse(),
    seats.reverse(),
  ),
);

const repeatDuration = performance.now() - repeatStart;

assert.equal(secondHash, firstHash);

console.log("PASS: Identical allocation with reversed input");

console.log(JSON.stringify({
  candidates: total,
  seats: total,
  allocated: total,
  unallocated: 0,
  duplicateSeats: 0,
  duplicateCandidates: 0,
  capacityViolations: 0,
  accessibilityViolations: 0,
  scribeViolations: 0,
  districtViolations: 0,
  accessibleCandidates: accessibleCount,
  scribeCandidates: scribeCount,
  centreShiftGroups: capacity.size,
  allocationSeconds:
    Number((firstDuration / 1000).toFixed(2)),
  repeatIncludingHashSeconds:
    Number((repeatDuration / 1000).toFixed(2)),
  candidatesPerSecond:
    Math.round(total / (firstDuration / 1000)),
  observedHeapMB: heapMB,
  deterministic: true,
  firstHash,
  secondHash,
}, null, 2));

console.log("\nSCENARIO 2: PASS");
