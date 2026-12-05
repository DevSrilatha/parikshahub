import { describe, expect, it } from "vitest";

import { assertInvariants } from "../helpers/invariants.js";

import { runScenario } from "../helpers/scenario-runner.js";

describe("Invariant framework", () => {
  it("accepts a valid state", async () => {
    await expect(
      assertInvariants({ count: 5 }, [
        {
          name: "Non-negative count",
          check: (state) => state.count >= 0,
        },
      ]),
    ).resolves.toBeUndefined();
  });

  it("detects an invariant violation", async () => {
    await expect(
      assertInvariants({ count: -1 }, [
        {
          name: "Non-negative count",
          check: (state) => state.count >= 0,
        },
      ]),
    ).rejects.toThrow("Non-negative count");
  });

  it("reports multiple violations", async () => {
    await expect(
      assertInvariants({ count: -1 }, [
        {
          name: "Rule A",
          check: () => false,
        },
        {
          name: "Rule B",
          check: () => false,
        },
      ]),
    ).rejects.toThrow("Rule A, Rule B");
  });

  it("supports asynchronous invariant checks", async () => {
    await expect(
      assertInvariants({ count: 1 }, [
        {
          name: "Async check",
          check: async (state) => state.count > 0,
        },
      ]),
    ).resolves.toBeUndefined();
  });
});

describe("Scenario framework", () => {
  it("executes steps in order", async () => {
    const result = await runScenario({
      name: "Sequential operations",
      initialState: { count: 0 },
      steps: [
        {
          name: "Increment",
          execute: (state) => {
            state.count++;
          },
        },
        {
          name: "Double",
          execute: (state) => {
            state.count *= 2;
          },
        },
      ],
      invariants: [
        {
          name: "Non-negative count",
          check: (state) => state.count >= 0,
        },
      ],
    });

    expect(result.count).toBe(2);
  });

  it("detects invalid intermediate states", async () => {
    await expect(
      runScenario({
        name: "Invalid operation",
        initialState: { count: 0 },
        steps: [
          {
            name: "Invalid decrement",
            execute: (state) => {
              state.count--;
            },
          },
        ],
        invariants: [
          {
            name: "Non-negative count",
            check: (state) => state.count >= 0,
          },
        ],
      }),
    ).rejects.toThrow("Invalid decrement");
  });

  it("rejects invalid initial states", async () => {
    await expect(
      runScenario({
        name: "Invalid initial state",
        initialState: { count: -1 },
        steps: [],
        invariants: [
          {
            name: "Non-negative count",
            check: (state) => state.count >= 0,
          },
        ],
      }),
    ).rejects.toThrow("Non-negative count");
  });
});
