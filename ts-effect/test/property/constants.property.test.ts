/**
 * Properties of the constants check: the Lean laws accept this watch and its
 * harmless variations, and reject anything that is a different mechanism.
 */
import * as gs from "@hegeldev/hegel/generators"
import { Effect, Result } from "effect"
import { describe, expect, test } from "vitest"
import { constantLaws, decodeWatchConst, type WatchConst } from "../../src/constants.ts"
import { InvalidConstants } from "../../src/errors.ts"
import { WATCH_CONST_RAW } from "../../src/generated/lean.ts"
import { property } from "../support/property.ts"

const K = Effect.runSync(decodeWatchConst(WATCH_CONST_RAW))
const decode = (input: unknown) => Effect.runSync(Effect.result(decodeWatchConst(input)))
const rejected = (input: unknown): string => {
  const r = decode(input)
  if (Result.isSuccess(r)) throw new Error("accepted: " + JSON.stringify(input))
  expect(r.failure).toBeInstanceOf(InvalidConstants)
  return r.failure.message
}

type Top = Exclude<keyof WatchConst, "perBeat">
type Beat = keyof WatchConst["perBeat"]
const TOP = Object.keys(K).filter((k) => k !== "perBeat") as Array<Top>
const BEAT = Object.keys(K.perBeat) as Array<Beat>
const nonZero = gs.integers({ minValue: -500, maxValue: 500 }).filter((d) => d !== 0)

describe("decodeWatchConst", () => {
  test("accepts the constants Lean printed, unchanged", () => {
    expect(decode(WATCH_CONST_RAW)).toEqual(Result.succeed(K))
    expect(constantLaws(K).every(([, holds]) => holds)).toBe(true)
  })

  test("rejects a change to any one constant: the laws tie every one of them down", () =>
    property((tc) => {
      const field = tc.draw(gs.sampledFrom(TOP), "field")
      const changed = K[field] + tc.draw(nonZero, "delta")
      tc.assume(changed > 0)
      expect(rejected({ ...K, [field]: changed })).toMatch(/^constants break /)
    }))

  test("rejects a change to any arbor's movement per beat", () =>
    property((tc) => {
      const field = tc.draw(gs.sampledFrom(BEAT), "field")
      const perBeat = { ...K.perBeat, [field]: K.perBeat[field] + tc.draw(nonZero, "delta") }
      expect(rejected({ ...K, perBeat })).toMatch(/^constants break /)
    }))

  test("names every law the constants break, and only those", () =>
    property((tc) => {
      const field = tc.draw(gs.sampledFrom(BEAT), "field")
      const perBeat = { ...K.perBeat, [field]: K.perBeat[field] + tc.draw(nonZero, "delta") }
      const broken = constantLaws({ ...K, perBeat }).filter(([, holds]) => !holds).map(([name]) => name)
      expect(rejected({ ...K, perBeat })).toBe("constants break " + broken.join("; "))
    }))

  test("ratchet_step: accepts a ratchet exactly when one click is 3600 u", () =>
    property((tc) => {
      const ratchetTeeth = tc.draw(gs.oneOf(gs.integers({ minValue: 1, maxValue: 1000 }), gs.sampledFrom([1, 30, 60, 120, 216000])), "teeth")
      expect(Result.isSuccess(decode({ ...K, ratchetTeeth }))).toBe(ratchetTeeth * 3600 === K.rev)
    }))

  test("full_wind_runs_42_hours: accepts a mainspring exactly when a full wind is 42 hours of beats", () =>
    property((tc) => {
      const springTurns = tc.draw(gs.integers({ minValue: 1, maxValue: 100 }), "turns")
      expect(Result.isSuccess(decode({ ...K, springTurns }))).toBe(springTurns * K.rev === 2 * 42 * 3600 * K.beatsPerSecond)
    }))

  test("power_reserve: a spring and barrel that together still give 42 turns of the centre wheel break only the 42 hours of beats", () =>
    property((tc) => {
      // k times the turns behind a barrel of 1/k the teeth: the centre wheel still turns 42 times
      const k = tc.draw(gs.sampledFrom([2, 3, 4, 6]), "k")
      const message = rejected({ ...K, springTurns: K.springTurns * k, barrelTeeth: K.barrelTeeth / k })
      expect(message).not.toContain("power_reserve")
      expect(message).toContain("full_wind_runs_42_hours")
    }))

  test("positions_mesh: accepts both wheels of a mesh made finer or coarser together, since the ratio is the same", () =>
    property((tc) => {
      const pair = tc.draw(
        gs.sampledFrom([
          ["barrelTeeth", "centrePinion"],
          ["centreWheelTeeth", "thirdPinion"],
          ["thirdWheelTeeth", "fourthPinion"],
          ["fourthWheelTeeth", "escapePinion"],
          ["cannonPinion", "minuteWheelTeeth"],
          ["minutePinion", "hourWheelTeeth"]
        ] as const),
        "mesh"
      )
      const k = tc.draw(gs.integers({ minValue: 1, maxValue: 50 }), "k")
      const scaled = { ...K, [pair[0]]: K[pair[0]] * k, [pair[1]]: K[pair[1]] * k }
      expect(decode(scaled)).toEqual(Result.succeed(scaled))
    }))

  test("rejects a count that is not a positive whole number", () =>
    property((tc) => {
      const field = tc.draw(gs.sampledFrom(TOP), "field")
      const bad = tc.draw(
        gs.oneOf<unknown>(
          gs.integers({ minValue: -1000, maxValue: 0 }),
          gs.floats({ minValue: 0.01, maxValue: 1000 }).filter((x) => !Number.isInteger(x)),
          gs.sampledFrom([NaN, Infinity, -Infinity, null, "60", true, [], {}])
        ),
        "value"
      )
      rejected({ ...K, [field]: bad })
    }))

  test("rejects a movement per beat that is not a whole number", () =>
    property((tc) => {
      const field = tc.draw(gs.sampledFrom(BEAT), "field")
      const bad = tc.draw(
        gs.oneOf<unknown>(
          gs.floats({ minValue: -1000, maxValue: 1000 }).filter((x) => !Number.isInteger(x)),
          gs.sampledFrom([NaN, Infinity, null, "1", false])
        ),
        "value"
      )
      rejected({ ...K, perBeat: { ...K.perBeat, [field]: bad } })
    }))

  test("rejects constants with a field missing", () =>
    property((tc) => {
      const top = tc.draw(gs.booleans(), "top level")
      const copy: Record<string, unknown> = { ...K, perBeat: { ...K.perBeat } }
      if (top) delete copy[tc.draw(gs.sampledFrom([...TOP, "perBeat"]), "field")]
      else delete (copy["perBeat"] as Record<string, unknown>)[tc.draw(gs.sampledFrom(BEAT), "field")]
      rejected(copy)
    }))

  test("rejects anything that is not a table of constants at all", () =>
    property((tc) => {
      rejected(tc.draw(
        gs.oneOf<unknown>(gs.text({ maxSize: 10 }), gs.integers(), gs.sampledFrom([null, undefined, [], {}, [K], true]), gs.arrays(gs.integers(), { maxSize: 5 })),
        "input"
      ))
    }))

  test("ignores fields it does not know", () =>
    property((tc) => {
      const name = tc.draw(gs.text({ minSize: 1, maxSize: 8 }), "name")
      tc.assume(!(name in K) && name !== "__proto__")
      expect(decode({ ...K, [name]: tc.draw(gs.integers(), "value") })).toEqual(Result.succeed(K))
    }))
})

describe("constantLaws", () => {
  test("is one verdict per law, in the same order, whatever the constants", () =>
    property((tc) => {
      const field = tc.draw(gs.sampledFrom(TOP), "field")
      const other = { ...K, [field]: tc.draw(gs.integers({ minValue: 1, maxValue: 1_000_000 }), "value") }
      expect(constantLaws(other).map(([name]) => name)).toEqual(constantLaws(K).map(([name]) => name))
    }))
})
