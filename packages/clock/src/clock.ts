export interface Clock {
  now(): Date;
}

export class RealClock implements Clock {
  now(): Date {
    return new Date();
  }
}

export class ManualClock implements Clock {
  private currentTime: number;

  constructor(initialTime: Date | string) {
    this.currentTime = new Date(initialTime).getTime();

    if (!Number.isFinite(this.currentTime)) {
      throw new Error("Invalid initial time");
    }
  }

  now(): Date {
    return new Date(this.currentTime);
  }

  advance(milliseconds: number): void {
    const nextTime = this.currentTime + milliseconds;

    if (
      !Number.isFinite(milliseconds) ||
      milliseconds < 0 ||
      !Number.isFinite(new Date(nextTime).getTime())
    ) {
      throw new Error("Invalid time advancement");
    }

    this.currentTime = nextTime;
  }

  set(time: Date | string): void {
    const value = new Date(time).getTime();

    if (!Number.isFinite(value)) {
      throw new Error("Invalid time");
    }

    this.currentTime = value;
  }
}

export function isExpired(deadline: Date, clock: Clock): boolean {
  return clock.now().getTime() >= deadline.getTime();
}

export const realClock = new RealClock();
