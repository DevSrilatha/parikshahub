export interface Candidate {
  id: string;
  applicationTime: string;
  districtPreferences: readonly string[];
  requiresAccessibleSeat: boolean;
  requiresScribe: boolean;
}

export interface Seat {
  id: string;
  centreId: string;
  districtId: string;
  shiftId: string;
  accessible: boolean;
  scribeSupported: boolean;
}

export interface Assignment {
  candidateId: string;
  seatId: string;
  centreId: string;
  shiftId: string;
  districtId: string;
}

export interface AllocationResult {
  assignments: Assignment[];
  unallocated: string[];
}

interface SeatBucket {
  seats: Seat[];
  cursor: number;
}

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function bucketKey(district: string, accessible: boolean, scribe: boolean): string {
  return JSON.stringify([district, accessible, scribe]);
}

export function allocateSeats(
  candidates: readonly Candidate[],
  seats: readonly Seat[],
): AllocationResult {
  const orderedCandidates = [...candidates].sort(
    (a, b) => {
      const priority = (candidate: Candidate) =>
        Number(candidate.requiresAccessibleSeat) +
        Number(candidate.requiresScribe);

      return (
        priority(b) - priority(a) ||
        Date.parse(a.applicationTime) -
          Date.parse(b.applicationTime) ||
        compare(a.id, b.id)
      );
    },
  );

  const orderedSeats = [...seats].sort(
    (a, b) =>
      compare(a.centreId, b.centreId) || compare(a.shiftId, b.shiftId) || compare(a.id, b.id),
  );

  const buckets = new Map<string, SeatBucket>();
  const seatIds = new Set<string>();
  const candidateIds = new Set<string>();

  for (const seat of orderedSeats) {
    if (seatIds.has(seat.id)) {
      throw new Error("Duplicate seat inventory");
    }

    seatIds.add(seat.id);

    const key = bucketKey(seat.districtId, seat.accessible, seat.scribeSupported);

    let bucket = buckets.get(key);

    if (!bucket) {
      bucket = { seats: [], cursor: 0 };
      buckets.set(key, bucket);
    }

    bucket.seats.push(seat);
  }

  const assignments: Assignment[] = [];
  const unallocated: string[] = [];

  for (const candidate of orderedCandidates) {
    if (candidateIds.has(candidate.id)) {
      throw new Error("Duplicate candidate");
    }

    candidateIds.add(candidate.id);

    if (
      !Number.isFinite(Date.parse(candidate.applicationTime)) ||
      candidate.districtPreferences.length !== 3 ||
      new Set(candidate.districtPreferences).size !== 3
    ) {
      throw new Error("Invalid candidate allocation input");
    }

    let assigned: Seat | undefined;

    for (const district of candidate.districtPreferences) {
      const capabilities = [
        [false, false],
        [false, true],
        [true, false],
        [true, true],
      ] as const;

      for (const [accessible, scribe] of capabilities) {
        if (candidate.requiresAccessibleSeat && !accessible) {
          continue;
        }

        if (candidate.requiresScribe && !scribe) {
          continue;
        }

        const key = bucketKey(district, accessible, scribe);

        const bucket = buckets.get(key);

        if (!bucket) continue;

        assigned = bucket.seats[bucket.cursor];

        if (assigned) {
          bucket.cursor++;
          break;
        }
      }

      if (assigned) break;
    }

    if (!assigned) {
      unallocated.push(candidate.id);
      continue;
    }

    assignments.push({
      candidateId: candidate.id,
      seatId: assigned.id,
      centreId: assigned.centreId,
      shiftId: assigned.shiftId,
      districtId: assigned.districtId,
    });
  }

  return { assignments, unallocated };
}

