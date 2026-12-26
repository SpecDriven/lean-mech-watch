/** The closed (variable-free) theorems of watch.lean, and worked examples of each definition. */
import { describe, expect, test } from "vitest"
import * as L from "../../src/lean.ts"

describe("closed theorems", () => {
  test("ratchet_step: 60 teeth, one click winds the arbor 1/60 turn", () => {
    expect(L.ratchetTeeth * 3600n).toBe(L.rev)
  })

  test("escape_step: half a tooth of a 15-tooth wheel is 7200 u; 30 beats = one turn", () => {
    expect(2n * L.escapeTeeth * 7200n).toBe(L.rev)
  })

  test("beats_per_hour: 5 beats per second is 18 000 per hour", () => {
    expect(L.beatsPerSecond * 3600n).toBe(18000n)
  })

  test("full_wind_runs_42_hours: 756 000 beats, then the watch stops", () => {
    const beats = 42 * 18000
    const end = L.iter(L.tick, beats, { beats: 0n, spring: L.springTurns * L.rev })
    expect(end).toEqual({ beats: 756000n, spring: 0n })
    expect(L.tick(end)).toEqual(end)
  })

  test("power_reserve: seven barrel turns are 42 turns of the centre wheel", () => {
    const b = -(L.springTurns * L.rev)
    const c = 42n * L.rev
    expect(L.meshed(L.barrelTeeth, L.centrePinion, b, c)).toBe(true)
  })
})

describe("definitions", () => {
  test("emod is Lean's Int.emod: never negative", () => {
    expect(L.emod(7n, 3n)).toBe(1n)
    expect(L.emod(-7n, 3n)).toBe(2n)
    expect(L.emod(-7n, -3n)).toBe(2n)
    expect(L.emod(7n, -3n)).toBe(1n)
    expect(L.emod(-6n, 3n)).toBe(0n)
  })

  test("iter applies a function n times", () => {
    expect(L.iter((x: number) => x * 2, 0, 3)).toBe(3)
    expect(L.iter((x: number) => x * 2, 5, 3)).toBe(96)
  })

  test("meshed: a·x + b·y = 0", () => {
    expect(L.meshed(72n, 12n, 1n, -6n)).toBe(true)
    expect(L.meshed(72n, 12n, 1n, 6n)).toBe(false)
    expect(L.meshed(72n, 12n, 1n, -5n)).toBe(false)
  })

  test("stored is barrel minus arbor", () => {
    expect(L.stored(-10n, -4n)).toBe(6n)
  })

  test("click advances one tooth on a wind and holds on a twist back", () => {
    expect(L.click(5n, "wind")).toBe(6n)
    expect(L.click(5n, "back")).toBe(5n)
  })

  test("a tooth stands at the entry pallet on even steps and at the exit pallet on odd steps", () => {
    expect([0n, 1n, 2n, -1n, -2n].map(L.toothAtEntry)).toEqual([true, false, true, false, true])
    expect([0n, 1n, 2n, -1n, -2n].map(L.toothAtExit)).toEqual([false, true, false, true, false])
  })

  test("escLocked looks at the stone that is in the wheel", () => {
    expect(L.escLocked({ steps: 0n, fork: false })).toBe(true)
    expect(L.escLocked({ steps: 0n, fork: true })).toBe(false)
    expect(L.escLocked({ steps: 1n, fork: true })).toBe(true)
    expect(L.escLocked({ steps: 1n, fork: false })).toBe(false)
  })

  test("escBeat releases one step and throws the fork across", () => {
    expect(L.escBeat({ steps: 4n, fork: false })).toEqual({ steps: 5n, fork: true })
    expect(L.escBeat({ steps: 5n, fork: true })).toEqual({ steps: 6n, fork: false })
  })

  test("forkPos follows the pin inside ±L and rests on a banking pin outside", () => {
    expect(L.forkPos(6n, 3n)).toBe(3n)
    expect(L.forkPos(6n, -3n)).toBe(-3n)
    expect(L.forkPos(6n, 6n)).toBe(6n)
    expect(L.forkPos(6n, 100n)).toBe(6n)
    expect(L.forkPos(6n, -6n)).toBe(-6n)
    expect(L.forkPos(6n, -100n)).toBe(-6n)
  })

  test("oscillates: I·α = −k·θ", () => {
    expect(L.oscillates(2n, 3n, 4n, -6n)).toBe(true)
    expect(L.oscillates(2n, 3n, 4n, 6n)).toBe(false)
  })

  test("arbor positions after one beat are the constants handed to the animation", () => {
    expect([
      L.escapeWheel(1n),
      L.fourthWheel(1n),
      L.thirdWheel(1n),
      L.centreWheel(1n),
      L.barrel(1n),
      L.minuteWheel(1n),
      L.hourWheel(1n)
    ]).toEqual([-7200n, 720n, -96n, 12n, -2n, -4n, 1n])
  })

  test("tick spends 2 u per beat and does nothing below 2 u", () => {
    expect(L.tick({ beats: 10n, spring: 2n })).toEqual({ beats: 11n, spring: 0n })
    expect(L.tick({ beats: 10n, spring: 1n })).toEqual({ beats: 10n, spring: 1n })
    expect(L.tick({ beats: 10n, spring: 0n })).toEqual({ beats: 10n, spring: 0n })
    expect(L.tick({ beats: 10n, spring: 3n })).toEqual({ beats: 11n, spring: 1n })
  })

  test("dial-side positions with slip", () => {
    expect(L.cannonSet(10n, 3n)).toBe(156n)
    expect(L.minuteWheelSet(10n, 3n)).toBe(-52n)
    expect(L.hourWheelSet(10n, 3n)).toBe(13n)
  })

  test("the tooth counts are those of the design", () => {
    expect([
      L.barrelTeeth,
      L.centrePinion,
      L.centreWheelTeeth,
      L.thirdPinion,
      L.thirdWheelTeeth,
      L.fourthPinion,
      L.fourthWheelTeeth,
      L.escapePinion,
      L.escapeTeeth,
      L.cannonPinion,
      L.minuteWheelTeeth,
      L.minutePinion,
      L.hourWheelTeeth,
      L.ratchetTeeth,
      L.springTurns,
      L.beatsPerSecond
    ]).toEqual([72n, 12n, 64n, 8n, 60n, 8n, 70n, 7n, 15n, 12n, 36n, 10n, 40n, 60n, 7n, 5n])
  })
})
