import { assert, describe, it } from "@effect/vitest"
import { Effect } from "effect"
import { constantLaws, decodeWatchConst, watchConst } from "../../src/constants.ts"
import { WATCH_CONST_RAW } from "../../src/generated/lean.ts"
import * as L from "../../src/lean.ts"

const raw = WATCH_CONST_RAW as Record<string, unknown> & { perBeat: Record<string, number> }
const withField = (key: string, value: unknown) => ({ ...raw, [key]: value })
const withPerBeat = (key: string, value: unknown) => ({ ...raw, perBeat: { ...raw.perBeat, [key]: value } })

describe("watchConst", () => {
  it.effect("decodes the constants printed by Lean", () =>
    Effect.gen(function*() {
      const K = yield* watchConst
      assert.deepStrictEqual(K, raw as never)
    }))

  it.effect("agrees with the transcription of watch.lean in lean.ts", () =>
    Effect.gen(function*() {
      const K = yield* watchConst
      assert.strictEqual(BigInt(K.rev), L.rev)
      assert.strictEqual(BigInt(K.barrelTeeth), L.barrelTeeth)
      assert.strictEqual(BigInt(K.centrePinion), L.centrePinion)
      assert.strictEqual(BigInt(K.centreWheelTeeth), L.centreWheelTeeth)
      assert.strictEqual(BigInt(K.thirdPinion), L.thirdPinion)
      assert.strictEqual(BigInt(K.thirdWheelTeeth), L.thirdWheelTeeth)
      assert.strictEqual(BigInt(K.fourthPinion), L.fourthPinion)
      assert.strictEqual(BigInt(K.fourthWheelTeeth), L.fourthWheelTeeth)
      assert.strictEqual(BigInt(K.escapePinion), L.escapePinion)
      assert.strictEqual(BigInt(K.escapeTeeth), L.escapeTeeth)
      assert.strictEqual(BigInt(K.cannonPinion), L.cannonPinion)
      assert.strictEqual(BigInt(K.minuteWheelTeeth), L.minuteWheelTeeth)
      assert.strictEqual(BigInt(K.minutePinion), L.minutePinion)
      assert.strictEqual(BigInt(K.hourWheelTeeth), L.hourWheelTeeth)
      assert.strictEqual(BigInt(K.ratchetTeeth), L.ratchetTeeth)
      assert.strictEqual(BigInt(K.springTurns), L.springTurns)
      assert.strictEqual(BigInt(K.beatsPerSecond), L.beatsPerSecond)
      assert.strictEqual(BigInt(K.perBeat.escape), L.escapeWheel(1n))
      assert.strictEqual(BigInt(K.perBeat.fourth), L.fourthWheel(1n))
      assert.strictEqual(BigInt(K.perBeat.third), L.thirdWheel(1n))
      assert.strictEqual(BigInt(K.perBeat.centre), L.centreWheel(1n))
      assert.strictEqual(BigInt(K.perBeat.barrel), L.barrel(1n))
      assert.strictEqual(BigInt(K.perBeat.minuteWheel), L.minuteWheel(1n))
      assert.strictEqual(BigInt(K.perBeat.hour), L.hourWheel(1n))
    }))

  it.effect("every law holds for the real constants", () =>
    Effect.gen(function*() {
      const K = yield* watchConst
      const laws = constantLaws(K)
      assert.strictEqual(laws.length, 14)
      assert.deepStrictEqual(laws.filter(([, holds]) => !holds), [])
    }))
})

describe("decodeWatchConst rejects", () => {
  const rejected = (input: unknown) => Effect.flip(decodeWatchConst(input))

  it.effect("something that is not an object", () =>
    Effect.gen(function*() {
      assert.strictEqual((yield* rejected(null))._tag, "InvalidConstants")
      assert.strictEqual((yield* rejected("72"))._tag, "InvalidConstants")
    }))

  it.effect("a missing field, naming it", () =>
    Effect.gen(function*() {
      const { escapeTeeth: _, ...rest } = raw
      const error = yield* rejected(rest)
      assert.strictEqual(error._tag, "InvalidConstants")
      assert.include(error.message, "escapeTeeth")
    }))

  it.effect.each([
    ["a fractional tooth count", withField("barrelTeeth", 72.5)],
    ["a tooth count of zero", withField("centrePinion", 0)],
    ["a negative tooth count", withField("escapeTeeth", -15)],
    ["a tooth count given as text", withField("escapeTeeth", "15")],
    ["a missing perBeat", withField("perBeat", undefined)],
    ["a fractional per-beat movement", withPerBeat("hour", 1.5)]
  ])("%s", ([, input]) =>
    Effect.gen(function*() {
      const error = yield* rejected(input)
      assert.strictEqual(error._tag, "InvalidConstants")
      assert.notInclude(error.message, "constants break")
    }))

  it.effect.each([
    ["barrelTeeth", 73, "barrel and centre pinion"],
    ["centrePinion", 13, "barrel and centre pinion"],
    ["centreWheelTeeth", 65, "centre wheel and third pinion"],
    ["thirdPinion", 9, "centre wheel and third pinion"],
    ["thirdWheelTeeth", 61, "third wheel and fourth pinion"],
    ["fourthPinion", 9, "third wheel and fourth pinion"],
    ["fourthWheelTeeth", 71, "fourth wheel and escape pinion"],
    ["escapePinion", 8, "fourth wheel and escape pinion"],
    ["cannonPinion", 13, "cannon pinion and minute wheel"],
    ["minuteWheelTeeth", 37, "cannon pinion and minute wheel"],
    ["minutePinion", 11, "minute pinion and hour wheel"],
    ["hourWheelTeeth", 41, "minute pinion and hour wheel"],
    ["escapeTeeth", 16, "escape_step"],
    ["beatsPerSecond", 6, "seconds_hand"],
    ["beatsPerSecond", 6, "minute_hand"],
    ["beatsPerSecond", 6, "hour_hand"],
    ["ratchetTeeth", 7, "ratchet_step"],
    ["ratchetTeeth", 120, "ratchet_step"],
    ["springTurns", 8, "power_reserve"],
    ["springTurns", 6, "full_wind_runs_42_hours"],
    ["barrelTeeth", 73, "power_reserve"],
    ["rev", 216001, "escape_step"]
  ] as const)("%s = %d: breaks %s", ([key, value, law]) =>
    Effect.gen(function*() {
      const error = yield* rejected(withField(key, value))
      assert.strictEqual(error._tag, "InvalidConstants")
      assert.include(error.message, "constants break")
      assert.include(error.message, law)
    }))

  it.effect.each([
    ["escape", 7200, "fourth wheel and escape pinion"],
    ["fourth", -720, "third wheel and fourth pinion"],
    ["third", 96, "centre wheel and third pinion"],
    ["centre", -12, "barrel and centre pinion"],
    ["barrel", 2, "barrel and centre pinion"],
    ["minuteWheel", 4, "cannon pinion and minute wheel"],
    ["hour", 2, "hourWheel"],
    ["hour", -1, "minute pinion and hour wheel"]
  ] as const)("perBeat.%s = %d: breaks %s", ([key, value, law]) =>
    Effect.gen(function*() {
      const error = yield* rejected(withPerBeat(key, value))
      assert.include(error.message, "constants break")
      assert.include(error.message, law)
    }))

  it.effect("only the broken laws are named", () =>
    Effect.gen(function*() {
      const error = yield* rejected(withField("ratchetTeeth", 7))
      assert.strictEqual(error.message, "constants break ratchet_step: one click of the ratchet is 3600 u")
    }))

  it.effect("a watch running the other way: every mesh still holds, but the fourth wheel no longer shows seconds", () =>
    Effect.gen(function*() {
      const mirrored = {
        ...raw,
        perBeat: Object.fromEntries(Object.entries(raw.perBeat).map(([k, v]) => [k, -v]))
      }
      const error = yield* rejected(mirrored)
      assert.include(error.message, "hourWheel")
      assert.include(error.message, "seconds_hand")
      assert.include(error.message, "minute_hand")
      assert.include(error.message, "hour_hand")
      assert.notInclude(error.message, "positions_mesh")
      assert.notInclude(error.message, "escape_step")
    }))
})
