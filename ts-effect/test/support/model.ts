import { Effect } from "effect"
import { watchConst } from "../../src/constants.ts"
import { makeModel, type Model } from "../../src/model.ts"

/** Decode the constants and build the model of this watch, from scratch. */
export const buildModel = (): Model => Effect.runSync(Effect.flatMap(watchConst, makeModel))

/**
 * The model of this watch, built once per test file.
 *
 * Tests that are *about* building it call `buildModel()` in their own body
 * instead: mutation testing attributes code to the tests that run it, and code
 * run while a file loads belongs to no test.
 */
export const model: Model = buildModel()
