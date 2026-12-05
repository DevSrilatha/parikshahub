import { performance } from "node:perf_hooks";

import { allocateSeats, type Candidate, type Seat } from "../workers/allocation/src/allocator.js";

const total = 900000;

const candidates: Candidate[] = Array.from({ length: total }, (_, i) => ({
  id: `candidate-${i}`,
  applicationTime: new Date(1796000000000 + i * 1000).toISOString(),
  districtPreferences: [
    `district-${i % 30}`,
    `district-${(i + 1) % 30}`,
    `district-${(i + 2) % 30}`,
  ],
  requiresAccessibleSeat: i % 20 === 0,
  requiresScribe: i % 50 === 0,
}));

const seats: Seat[] = Array.from({ length: total }, (_, i) => ({
  id: `seat-${i}`,
  centreId: `centre-${i % 450}`,
  districtId: `district-${i % 30}`,
  shiftId: `shift-${Math.floor(i / 300000) + 1}`,
  accessible: i % 20 === 0,
  scribeSupported: i % 50 === 0,
}));

const start = performance.now();

const result = allocateSeats(candidates, seats);

const duration = performance.now() - start;

const uniqueSeats = new Set(result.assignments.map((a) => a.seatId));

if (uniqueSeats.size !== result.assignments.length) {
  throw new Error("Duplicate allocation detected");
}

if (result.assignments.length + result.unallocated.length !== total) {
  throw new Error("Candidate count mismatch");
}

console.log({
  candidates: total,
  seats: total,
  allocated: result.assignments.length,
  unallocated: result.unallocated.length,
  duplicateSeats: result.assignments.length - uniqueSeats.size,
  durationSeconds: (duration / 1000).toFixed(2),
  heapMB: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
});

if (result.unallocated.length !== 0) {
  throw new Error("Synthetic allocation incomplete");
}
