import { describe, expect, it } from "vitest";
import fc from "fast-check";

import { createTestStudent, generateStudents } from "../helpers/test-data.js";

import { createEvent, validateEvent } from "../../packages/contracts/src/index.js";

import { ManualClock } from "../../packages/clock/src/index.js";

describe("Property-based testing", () => {
  it("generates deterministic student records", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 100000 }), (index) => {
        expect(createTestStudent(index)).toEqual(createTestStudent(index));
      }),
      { seed: 42, numRuns: 100 },
    );
  });

  it("generates unique student identifiers", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 1000 }), (count) => {
        const students = generateStudents(count);

        const ids = new Set(students.map((student) => student.studentId));

        expect(ids.size).toBe(count);
        expect(students.length).toBe(count);
      }),
      { seed: 42, numRuns: 100 },
    );
  });

  it("preserves valid event payloads", () => {
    fc.assert(
      fc.property(fc.string(), fc.integer(), (message, value) => {
        const event = createEvent({
          eventType: "Infrastructure.Test",
          source: "property-test",
          payload: { message, value },
        });

        expect(validateEvent(event).payload).toEqual({ message, value });
      }),
      { seed: 42, numRuns: 100 },
    );
  });

  it("advances simulated time correctly", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 100000000 }), (milliseconds) => {
        const clock = new ManualClock("2026-01-01T00:00:00.000Z");

        const before = clock.now().getTime();

        clock.advance(milliseconds);

        expect(clock.now().getTime()).toBe(before + milliseconds);
      }),
      { seed: 42, numRuns: 100 },
    );
  });

  it("generates unique application identifiers", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 1000 }), (count) => {
        const students = generateStudents(count);

        expect(new Set(students.map((student) => student.applicationId)).size).toBe(count);
      }),
      { seed: 42, numRuns: 100 },
    );
  });
});
