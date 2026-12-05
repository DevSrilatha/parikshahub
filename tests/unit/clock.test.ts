import { describe, expect, it } from "vitest";
import { RealClock, ManualClock, isExpired } from "../../packages/clock/src/index.js";

describe("Clock utility", () => {
  it("returns real system time", () => {
    const clock = new RealClock();

    expect(clock.now()).toBeInstanceOf(Date);
  });

  it("supports fixed simulated time", () => {
    const clock = new ManualClock("2026-12-05T10:00:00.000Z");

    expect(clock.now().toISOString()).toBe("2026-12-05T10:00:00.000Z");
  });

  it("advances simulated time", () => {
    const clock = new ManualClock("2026-12-05T10:00:00.000Z");

    clock.advance(30 * 60 * 1000);

    expect(clock.now().toISOString()).toBe("2026-12-05T10:30:00.000Z");
  });

  it("detects expired deadlines", () => {
    const clock = new ManualClock("2026-12-05T10:00:00.000Z");

    const deadline = new Date("2026-12-05T10:30:00.000Z");

    expect(isExpired(deadline, clock)).toBe(false);

    clock.advance(30 * 60 * 1000);

    expect(isExpired(deadline, clock)).toBe(true);
  });

  it("rejects invalid initial time", () => {
    expect(() => new ManualClock("invalid")).toThrow();
  });

  it("rejects negative time advancement", () => {
    const clock = new ManualClock("2026-12-05T10:00:00.000Z");

    expect(() => clock.advance(-1000)).toThrow();
  });

  it("protects internal time from external mutation", () => {
    const clock = new ManualClock("2026-12-05T10:00:00.000Z");

    const time = clock.now();
    time.setFullYear(2030);

    expect(clock.now().getUTCFullYear()).toBe(2026);
  });
});
