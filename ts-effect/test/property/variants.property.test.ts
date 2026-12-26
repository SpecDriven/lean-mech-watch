/**
 * The model is not only this watch: any constants the Lean laws accept build a
 * watch, and what is true of this one for reasons of ratio is true of them all.
 */
import * as gs from "@hegeldev/hegel/generators"
import type { TestCase } from "@hegeldev/hegel"
import { Effect, Result } from "effect"
import { describe, expect, test } from "vitest"
import { decodeWatchConst, type WatchConst } from "../../src/constants.ts"
import { mod } from "../../src/geometry.ts"
import { makeModel, type Model, poseOf } from "../../src/model.ts"
import { nMax, stored } from "../../src/simulation.ts"
import { drawReachable } from "../support/generators.ts"
import { model } from "../support/model.ts"
import { property } from "../support/property.ts"

const MESHES = [
  ["barrelTeeth", "centrePinion", "barrelCentre", "barrel"],
  ["centreWheelTeeth", "thirdPinion", "centreThird", "centre"],
  ["thirdWheelTeeth", "fourthPinion", "thirdFourth", "third"],
  ["fourthWheelTeeth", "escapePinion", "fourthEscape", "fourth"],
  ["cannonPinion", "minuteWheelTeeth", "cannonMinute", "cannon"],
  ["minutePinion", "hourWheelTeeth", "minuteHour", "minute"]
] as const

const build = (K: WatchConst) => Effect.runSync(Effect.result(makeModel(K)))

const scaled = (cuts: Readonly<Record<string, number>>): WatchConst => {
  const K: Record<string, unknown> = { ...model.K }
  for (const mesh of MESHES) {
    K[mesh[0]] = model.K[mesh[0]] * cuts[mesh[2]]
    K[mesh[1]] = model.K[mesh[1]] * cuts[mesh[2]]
  }
  return Effect.runSync(decodeWatchConst(K))
}

/**
 * Constants of another watch the laws accept. The laws fix every ratio, the
 * spring and the ratchet; what is left free is how fine each mesh is cut.
 */
const drawConstants = (tc: TestCase): WatchConst =>
  scaled(Object.fromEntries(MESHES.map((mesh) => [mesh[2], tc.draw(gs.integers({ minValue: 1, maxValue: 4 }), "finer " + mesh[2])])))

/**
 * Another watch, of those that can be laid out on the plate: the motion work
 * cut alike on both its meshes, and the third wheel's two meshes cut so that
 * it still reaches both neighbours.
 */
const drawVariant = (tc: TestCase): { readonly K: WatchConst; readonly variant: Model } => {
  const [centreThird, thirdFourth] = tc.draw(
    gs.sampledFrom([[1, 1], [1, 2], [2, 1], [2, 2], [2, 3], [3, 3], [3, 4], [4, 4]] as const),
    "third wheel"
  )
  const motion = tc.draw(gs.integers({ minValue: 1, maxValue: 4 }), "motion work")
  const K = scaled({
    barrelCentre: tc.draw(gs.integers({ minValue: 1, maxValue: 4 }), "barrel"),
    centreThird,
    thirdFourth,
    fourthEscape: tc.draw(gs.integers({ minValue: 1, maxValue: 4 }), "escape"),
    cannonMinute: motion,
    minuteHour: motion
  })
  return { K, variant: Result.getOrThrow(build(K)) }
}

/** Every number anywhere inside a model. */
const numbersIn = (value: unknown, path = "model"): Array<readonly [string, number]> => {
  if (typeof value === "number") return [[path, value]]
  if (value instanceof Float64Array) return Array.from(value, (x, i) => [`${path}[${i}]`, x] as const)
  if (typeof value === "object" && value !== null) {
    return Object.entries(value).flatMap(([k, v]) => numbersIn(v, `${path}.${k}`))
  }
  return []
}

describe("constants the laws accept", () => {
  test("build a model in which every number is a number, or are refused: never a model with holes in it", () =>
    property((tc) => {
      const built = build(drawConstants(tc))
      if (Result.isFailure(built)) {
        expect(["TrainLayoutError", "EscapementGeometryError"]).toContain(built.failure._tag)
        return
      }
      for (const [path, x] of numbersIn(built.success)) expect(Number.isFinite(x), path).toBe(true)
    }, 60, 10))

  test("are refused as a layout exactly when the third wheel cannot reach both its neighbours, or the motion work is not coaxial", () =>
    property((tc) => {
      const K = drawConstants(tc)
      const built = build(K)
      // a triangle: centre wheel to third, third to fourth, and the fixed distance from centre to fourth
      const a = model.M.centre * (K.centreWheelTeeth + K.thirdPinion) / 2
      const b = model.M.third * (K.thirdWheelTeeth + K.fourthPinion) / 2
      const c = Math.hypot(model.pos.fourth[0] - model.pos.centre[0], model.pos.fourth[1] - model.pos.centre[1])
      const closes = a + b >= c && Math.abs(a - b) <= c
      // the hour wheel sits on the cannon pinion's axis: the minute wheel is one distance from both
      const coaxial = model.M.cannon * (K.cannonPinion + K.minuteWheelTeeth) === model.M.minute * (K.minutePinion + K.hourWheelTeeth)
      expect(Result.isFailure(built) && built.failure._tag === "TrainLayoutError").toBe(!(closes && coaxial))
    }, 60, 10))
})

describe("any watch the laws accept", () => {
  test("is built from the constants it was given", () =>
    property((tc) => {
      const { K, variant } = drawVariant(tc)
      expect(variant.K).toEqual(K)
      expect(variant.FULL).toBe(K.springTurns * K.rev)
    }, 60, 10))

  test("every centre distance is m × (a + b) / 2 for the teeth it was given", () =>
    property((tc) => {
      const { K, variant } = drawVariant(tc)
      for (const [a, b, distance, module] of MESHES) {
        expect(variant.D[distance]).toBe(variant.M[module] * (K[a] + K[b]) / 2)
      }
    }, 60, 10))

  test("every gear has the teeth it was given, and the pitch radius m × N / 2", () =>
    property((tc) => {
      const { K, variant } = drawVariant(tc)
      const given = new Set<number>(Object.entries(K).filter(([k]) => /Teeth|Pinion/.test(k)).map(([, v]) => v as number))
      for (const gear of Object.values(variant.gears)) {
        expect(given.has(gear.N), gear.id).toBe(true)
        expect(gear.rp).toBe(gear.m * gear.N / 2)
      }
    }, 60, 10))

  test("meshing gears sit exactly their two pitch radii apart", () =>
    property((tc) => {
      const { variant } = drawVariant(tc)
      for (const [a, b] of variant.meshes) {
        const p = variant.pos[variant.gears[a].arbor]
        const q = variant.pos[variant.gears[b].arbor]
        expect(Math.abs(Math.hypot(p[0] - q[0], p[1] - q[1]) - (variant.gears[a].rp + variant.gears[b].rp))).toBeLessThan(1e-9)
      }
    }, 60, 10))

  test("turns every arbor exactly as this watch does: tooth counts cancel, only the ratios matter", () =>
    property((tc) => {
      const { variant } = drawVariant(tc)
      const s = drawReachable(tc, variant, 8)
      const here = poseOf(variant, s)
      const there = poseOf(model, s)
      // a finer mesh moves the escape wheel on the plate, and the escapement solved there differs in its last
      // bits; the whole-beat part of every angle is exact, so only that rounding is left
      for (const id of Object.keys(there.ang) as Array<keyof typeof there.ang>) {
        expect(Math.abs(here.ang[id] - there.ang[id]), id).toBeLessThan(1e-9)
      }
      expect(here.dialU).toEqual(there.dialU)
      expect(here.n).toBe(there.n)
    }, 60, 10))

  test("keeps its spring between empty and full, whatever is done to it", () =>
    property((tc) => {
      const { variant } = drawVariant(tc)
      const s = drawReachable(tc, variant, 12)
      expect(stored(variant, s)).toBeGreaterThanOrEqual(0)
      expect(stored(variant, s)).toBeLessThanOrEqual(variant.FULL)
      expect(poseOf(variant, s).E).toBeLessThanOrEqual(nMax(s))
    }, 60, 10))

  test("hands_stay_in_step: keeps its minute hand at 12 × its hour hand", () =>
    property((tc) => {
      const { variant } = drawVariant(tc)
      const p = poseOf(variant, drawReachable(tc, variant, 12))
      expect(p.dialU.cannon).toBe(mod(12 * p.dialU.hour, variant.REV))
    }, 60, 10))
})
