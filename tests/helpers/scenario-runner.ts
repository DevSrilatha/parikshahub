import { assertInvariants, type Invariant } from "./invariants.js";

export interface ScenarioStep<T> {
  name: string;
  execute: (state: T) => void | Promise<void>;
}

export interface Scenario<T> {
  name: string;
  initialState: T;
  steps: readonly ScenarioStep<T>[];
  invariants: readonly Invariant<T>[];
}

export async function runScenario<T>(scenario: Scenario<T>): Promise<T> {
  const state = scenario.initialState;

  await assertInvariants(state, scenario.invariants);

  for (const step of scenario.steps) {
    try {
      await step.execute(state);

      await assertInvariants(state, scenario.invariants);
    } catch (error) {
      throw new Error(`Scenario "${scenario.name}" failed at "${step.name}"`, { cause: error });
    }
  }

  return state;
}
