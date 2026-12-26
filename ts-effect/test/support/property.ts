/**
 * How the property tests run.
 *
 * Normally each property sees thousands of generated cases. Under mutation
 * testing (WATCH_PBT=mutation, set by vitest.stryker.config.ts) every mutant
 * re-runs the tests that cover it, so each property gets a small, fixed set of
 * cases instead: fast, and the same for every mutant.
 */
import * as hegel from "@hegeldev/hegel"

const mutation = process.env["WATCH_PBT"] === "mutation"

/** Cases per property unless a test asks for a different number. */
export const DEFAULT_CASES = 2000
const MUTATION_CASES = 60

/**
 * Check `fn` on `cases` generated inputs. `mutationCases` is the number drawn
 * under mutation testing, for properties whose every case is expensive.
 */
export const property = (
  fn: (tc: hegel.TestCase) => void,
  cases: number = DEFAULT_CASES,
  mutationCases: number = MUTATION_CASES
): void =>
  hegel.test(
    fn,
    mutation
      ? { testCases: Math.min(cases, mutationCases), derandomize: true, database: hegel.Database.disabled }
      : { testCases: cases }
  )
