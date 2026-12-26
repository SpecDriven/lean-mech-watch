/**
 * Vitest as Stryker runs it: the same tests, but every property test draws a
 * small fixed set of cases (see test/support/property.ts), so that each of the
 * thousands of mutants is judged quickly and by the same inputs.
 */
import { defineConfig, mergeConfig } from "vitest/config"
import base from "./vitest.config.ts"

export default mergeConfig(
  base,
  defineConfig({
    test: {
      env: { WATCH_PBT: "mutation" }
    }
  })
)
