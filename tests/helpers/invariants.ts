export interface Invariant<T> {
  name: string;
  check: (state: T) => boolean | Promise<boolean>;
}

export async function assertInvariants<T>(
  state: T,
  invariants: readonly Invariant<T>[],
): Promise<void> {
  const violations: string[] = [];

  for (const invariant of invariants) {
    if (!(await invariant.check(state))) {
      violations.push(invariant.name);
    }
  }

  if (violations.length > 0) {
    throw new Error(`Invariant violations: ${violations.join(", ")}`);
  }
}
