/**
 * Properties of the running watch. Each one is a sentence from the model's
 * documentation or a theorem of watch.lean, checked on generated histories.
 */
import * as gs from "@hegeldev/hegel/generators"
import { describe, expect, test } from "vitest"
import { mod } from "../../src/geometry.ts"
import * as L from "../../src/lean.ts"
import { poseOf, type SimState } from "../../src/model.ts"
import { advance, initialState, nMax, setHands, settleSlip, step, stored, wind } from "../../src/simulation.ts"
import { applyOp, beatPhases, drawReachable, drawStart, handTargets, ops, stepSizes, windAmounts } from "../support/generators.ts"
import { model } from "../support/model.ts"
import { property } from "../support/property.ts"

const { BPS, FULL, REV } = model
const TRAIN = ["escape", "fourth", "third", "centre", "barrel"] as const

/** Distance between two positions on a circle of circumference `turn`. */
const circular = (a: number, b: number, turn: number) => {
  const d = mod(a - b, turn)
  return Math.min(d, turn - d)
}

describe("mainspring", () => {
  test("whatever is done to the watch, the spring holds between nothing and a full wind", () =>
    property((tc) => {
      const s = drawReachable(tc, model, 30)
      const left = stored(model, s)
      expect(left).toBeGreaterThanOrEqual(0)
      expect(left).toBeLessThanOrEqual(FULL)
    }))

  test("the pose reports the same spring as the bookkeeping", () =>
    property((tc) => {
      const s = drawReachable(tc, model)
      expect(poseOf(model, s).storedU).toBe(stored(model, s))
    }))

  test("a watch never counts more beats than its spring has paid for", () =>
    property((tc) => {
      const s = drawReachable(tc, model, 30)
      expect(poseOf(model, s).n).toBeLessThanOrEqual(nMax(s))
    }))

  test("runs_while_wound, stops_when_run_down: beats run are Lean's tick applied once per beat of time", () =>
    property((tc) => {
      // a nearly empty spring, and a twin with a full one that keeps count of the beats of time
      const bStart = tc.draw(beatPhases, "bStart")
      const turns = tc.draw(gs.floats({ minValue: 0, maxValue: 0.01 }), "turns")
      let low = initialState(model, bStart, turns)
      let twin = initialState(model, bStart, 7)
      for (const dt of tc.draw(gs.arrays(gs.floats({ minValue: 0, maxValue: 60 }), { maxSize: 20 }), "steps")) {
        low = step(model, low, dt)
        twin = step(model, twin, dt)
      }
      const beatsOfTime = poseOf(model, twin).n - twin.nInit
      const lean = L.iter(L.tick, beatsOfTime, { beats: 0n, spring: BigInt(low.wound) })
      expect(poseOf(model, low).n - low.nInit).toBe(Number(lean.beats))
      expect(stored(model, low)).toBe(Number(lean.spring))
    }))

  test("a watch left long enough runs its spring right down and then stays stopped", () =>
    property((tc) => {
      const { bStart, woundTurns } = drawStart(tc)
      const s0 = initialState(model, bStart, woundTurns)
      const enough = s0.wound / 2 / BPS + 1
      const down = step(model, s0, enough + tc.draw(gs.floats({ minValue: 0, maxValue: 100_000 }), "longer"))
      expect(down.powered).toBe(false)
      expect(poseOf(model, down).n - s0.nInit).toBe(s0.wound / 2)
      expect(stored(model, down)).toBe(0)
      const later = step(model, down, tc.draw(stepSizes, "later"))
      expect(poseOf(model, later).n).toBe(poseOf(model, down).n)
    }))
})

describe("the spring pays for every beat", () => {
  test("the escape wheel is never ahead of the last beat the spring can pay for", () =>
    property((tc) => {
      const s = drawReachable(tc, model, 30)
      expect(poseOf(model, s).E).toBeLessThanOrEqual(nMax(s))
    }))

  test("stored: the spring as drawn (barrel − arbor) is never negative", () =>
    property((tc) => {
      expect(poseOf(model, drawReachable(tc, model, 30)).storedTurns).toBeGreaterThanOrEqual(0)
    }))

  test("the spring as drawn is never fuller than full by more than the beat under way", () =>
    property((tc) => {
      // a beat (2 u) is counted at the drop, when the wheel has done 0.9 of it; and unlocking pushes the
      // wheel, and with it the barrel, back by up to 0.05 of a beat
      const p = poseOf(model, drawReachable(tc, model, 30))
      expect(p.storedTurns * REV).toBeLessThanOrEqual(FULL + 2 * (1 - 0.9) + 2 * 0.05)
    }))

  test("the spring as drawn is within one beat's worth of the exact bookkeeping", () =>
    property((tc) => {
      const p = poseOf(model, drawReachable(tc, model, 30))
      // a beat is paid for when the tooth drops; until then the barrel has already let part of it go
      expect(Math.abs(p.storedTurns * REV - p.storedU)).toBeLessThanOrEqual(2)
    }))
})

describe("the train only runs forward", () => {
  test("the escape wheel never turns back by more than the recoil of unlocking", () =>
    property((tc) => {
      let s = drawReachable(tc, model)
      for (const o of tc.draw(gs.arrays(ops, { maxSize: 30 }), "ops")) {
        const next = applyOp(model, s, o)
        expect(poseOf(model, next).E).toBeGreaterThan(poseOf(model, s).E - 0.05)
        s = next
      }
    }))


  test("no operation makes the beat count go down", () =>
    property((tc) => {
      let s = drawReachable(tc, model)
      for (const o of tc.draw(gs.arrays(ops, { maxSize: 30 }), "ops")) {
        const next = applyOp(model, s, o)
        expect(poseOf(model, next).n).toBeGreaterThanOrEqual(poseOf(model, s).n)
        s = next
      }
    }))

  test("within a beat the count changes once, at the drop: n is Eint or Eint + 1", () =>
    property((tc) => {
      const p = poseOf(model, drawReachable(tc, model))
      expect([0, 1]).toContain(p.n - p.Eint)
    }))
})

describe("step", () => {
  test("moves the beat phase by exactly 5 beats per second", () =>
    property((tc) => {
      const s = { ...drawReachable(tc, model), paused: false }
      const dt = tc.draw(stepSizes.filter((x) => x > 0), "dt")
      expect(step(model, s, dt).b).toBe(s.b + BPS * dt)
    }))

  test("a paused watch does not change", () =>
    property((tc) => {
      const s = { ...drawReachable(tc, model), paused: true }
      expect(step(model, s, tc.draw(stepSizes, "dt"))).toBe(s)
    }))

  test("time that is not positive and finite does not pass", () =>
    property((tc) => {
      const s = drawReachable(tc, model)
      const dt = tc.draw(
        gs.oneOf(gs.floats({ maxValue: 0, allowNan: false }), gs.sampledFrom([NaN, Infinity, -Infinity, 0, -0, 1e308, Number.MAX_VALUE])),
        "dt"
      )
      expect(step(model, s, dt)).toBe(s)
    }))

  test("touches nothing but the phase, the amplitude and whether the train is powered", () =>
    property((tc) => {
      const s = drawReachable(tc, model)
      const next = step(model, s, tc.draw(stepSizes, "dt"))
      expect({ ...next, b: 0, amp: 0, powered: true, offset: 0, frozenE: 0 }).toEqual(
        { ...s, b: 0, amp: 0, powered: true, offset: 0, frozenE: 0 }
      )
    }))

  test("the balance never swings wider than its full amplitude, nor negatively", () =>
    property((tc) => {
      const s = drawReachable(tc, model, 30)
      expect(s.amp).toBeGreaterThanOrEqual(0)
      expect(s.amp).toBeLessThanOrEqual(model.AMP)
    }))

  test("beats swung while stopped are an even number, so the fork is on the right side when the train restarts", () =>
    property((tc) => {
      const s = drawReachable(tc, model, 40)
      expect(mod(s.offset, 2)).toBe(0)
    }))

  test("advance is step for a watch that is not paused, and keeps a paused watch paused", () =>
    property((tc) => {
      const s = drawReachable(tc, model)
      const dt = tc.draw(stepSizes, "dt")
      expect(advance(model, s, dt)).toEqual({ ...step(model, { ...s, paused: false }, dt), paused: s.paused })
    }))
})

describe("wind", () => {
  test("accepts what was asked, up to the room left, and never less than nothing", () =>
    property((tc) => {
      const s = drawReachable(tc, model)
      const du = tc.draw(windAmounts, "du")
      const [accepted] = wind(model, s, du)
      expect(accepted).toBe(Math.max(0, Math.min(du, FULL - stored(model, s))))
    }))

  test("stores exactly what it accepted and changes nothing else", () =>
    property((tc) => {
      const s = drawReachable(tc, model)
      const [accepted, next] = wind(model, s, tc.draw(windAmounts, "du"))
      expect(stored(model, next)).toBe(stored(model, s) + accepted)
      expect(next).toEqual({ ...s, wound: s.wound + accepted })
    }))

  test("click_never_unwinds: a twist backwards (or no number at all) leaves the watch untouched", () =>
    property((tc) => {
      const s = drawReachable(tc, model)
      const du = tc.draw(gs.oneOf(gs.floats({ maxValue: 0, allowNan: false }), gs.sampledFrom([NaN, -Infinity, -0])), "du")
      expect(wind(model, s, du)).toEqual([0, s])
    }))

  test("winding in two goes is winding once by the sum", () =>
    property((tc) => {
      const s = drawReachable(tc, model)
      const a = tc.draw(gs.integers({ minValue: 0, maxValue: 8 * REV }), "a")
      const b = tc.draw(gs.integers({ minValue: 0, maxValue: 8 * REV }), "b")
      const [first, mid] = wind(model, s, a)
      const [second, twice] = wind(model, mid, b)
      const [whole, once] = wind(model, s, a + b)
      expect(first + second).toBe(whole)
      expect(twice).toEqual(once)
    }))

  test("a full spring accepts nothing more", () =>
    property((tc) => {
      const [, full] = wind(model, drawReachable(tc, model), Infinity)
      expect(stored(model, full)).toBe(FULL)
      expect(wind(model, full, tc.draw(windAmounts, "du"))[0]).toBe(0)
    }))
})

describe("setHands", () => {
  /** A running watch with spring for at least another minute. */
  const drawRunning = (tc: Parameters<typeof drawReachable>[0]): SimState => {
    const s = drawReachable(tc, model)
    tc.assume(s.powered && stored(model, s) >= 2 * 301)
    return s
  }

  test("the slip is a whole number of minutes, less than twelve hours", () =>
    property((tc) => {
      const [r, next] = setHands(model, drawReachable(tc, model), tc.draw(handTargets, "target"))
      expect(mod(r.slipH, 300)).toBe(0)
      expect(r.slipH).toBeGreaterThanOrEqual(0)
      expect(r.slipH).toBeLessThan(REV)
      expect(next.slipH).toBe(r.slipH)
    }))

  test("seconds_by_running: the train runs forward, and never a whole minute", () =>
    property((tc) => {
      const s = drawReachable(tc, model)
      const [r, next] = setHands(model, s, tc.draw(handTargets, "target"))
      expect(r.ran).toBe(poseOf(model, next).n - poseOf(model, s).n)
      expect(r.ran).toBeGreaterThanOrEqual(0)
      expect(r.ran).toBeLessThan(300)
      expect(next.b - s.b).toBeGreaterThanOrEqual(0)
      expect(next.b - s.b).toBeLessThan(300)
    }))

  test("set_reaches_any_time: a running watch then shows the target, to within a beat and a half", () =>
    property((tc) => {
      const s = drawRunning(tc)
      const target = tc.draw(handTargets, "target")
      const [r, next] = setHands(model, s, target)
      expect(r.secondsSynced).toBe(true)
      // one beat: the pose counts whole beats; half a beat: a run that would take a whole minute less half a beat is skipped
      expect(circular(poseOf(model, next).shownBeats, target, REV)).toBeLessThanOrEqual(1.5 + 1e-6)
    }))

  test("a stopped watch does not move its train; hour and minute hands land within half a minute of the target", () =>
    property((tc) => {
      const s = drawReachable(tc, model, 20)
      tc.assume(!s.powered)
      const target = tc.draw(handTargets, "target")
      const [r, next] = setHands(model, s, target)
      expect(r).toEqual({ ran: 0, secondsSynced: false, slipH: next.slipH })
      expect({ ...next, slipH: 0, slipAnim: 0 }).toEqual({ ...s, slipH: 0, slipAnim: 0 })
      expect(circular(poseOf(model, next).shownBeats, target, REV)).toBeLessThanOrEqual(150 + 1e-6)
    }))

  test("setting the same time twice is setting it once", () =>
    property((tc) => {
      const s = drawRunning(tc)
      const target = tc.draw(handTargets, "target")
      const [, once] = setHands(model, s, target)
      tc.assume(once.powered && stored(model, once) >= 2 * 301)
      const [r, twice] = setHands(model, once, target)
      expect(r.ran).toBe(0)
      expect(twice.slipH).toBe(once.slipH)
      expect(twice.b - once.b).toBeLessThan(1e-6)
    }))

  test("the display sweeps the short way: never more than half a turn per setting", () =>
    property((tc) => {
      const s = { ...drawReachable(tc, model), slipAnim: 0 }
      const [, next] = setHands(model, s, tc.draw(handTargets, "target"))
      expect(Math.abs(next.slipAnim)).toBeLessThanOrEqual(REV / 2)
      // the sweep starts where the hands were: old slip = new slip + what is left to sweep
      expect(mod(next.slipH + next.slipAnim, REV)).toBe(s.slipH)
    }))

  test("a target that is not a finite number sets nothing", () =>
    property((tc) => {
      const s = drawReachable(tc, model)
      const target = tc.draw(gs.sampledFrom([NaN, Infinity, -Infinity]), "target")
      expect(setHands(model, s, target)).toEqual([{ ran: 0, secondsSynced: false, slipH: s.slipH }, s])
    }))

  test("running_keeps_setting: the hands keep the slip and move on by exactly the beats run", () =>
    property((tc) => {
      const [, set] = setHands(model, drawRunning(tc), tc.draw(handTargets, "target"))
      const later = step(model, { ...set, paused: false }, tc.draw(gs.floats({ minValue: 0, maxValue: 50 }), "dt"))
      const before = poseOf(model, set)
      const after = poseOf(model, later)
      expect(later.slipH).toBe(set.slipH)
      expect(mod(after.dialU.hour - before.dialU.hour, REV)).toBe(mod(after.n - before.n, REV))
      expect(mod(after.dialU.cannon - before.dialU.cannon, REV)).toBe(mod(12 * (after.n - before.n), REV))
    }))
})

describe("setHands and the Lean theorems about it", () => {
  /** A running watch with spring for at least another minute. */
  const drawRunning = (tc: Parameters<typeof drawReachable>[0]): SimState => {
    const s = drawReachable(tc, model)
    tc.assume(s.powered && stored(model, s) >= 2 * 301)
    return s
  }
  /** A whole beat on the dial: what the time field of the page can ask for, and any other. */
  const wholeBeats = gs.oneOf(
    gs.integers({ minValue: 0, maxValue: REV / 5 - 1 }).map((sec) => sec * 5),
    gs.integers({ minValue: -REV, maxValue: 3 * REV })
  )

  test("set_reaches_any_time: set to a whole beat, a running watch shows exactly that beat", () =>
    property((tc) => {
      const s = drawRunning(tc)
      const target = tc.draw(wholeBeats, "target")
      const p = poseOf(model, setHands(model, s, target)[1])
      expect(p.dialU.hour).toBe(mod(target, REV))
    }))

  test("seconds_by_running: the beats run are the target minus the count, modulo one turn of the seconds hand", () =>
    property((tc) => {
      const s = drawRunning(tc)
      const target = tc.draw(wholeBeats, "target")
      const n0 = poseOf(model, s).n
      const [r] = setHands(model, s, target)
      // Lean's witness is (j − n) % 300
      expect(r.ran).toBe(Number(L.emod(BigInt(target) - BigInt(n0), 300n)))
    }))

  test("asked for the whole beat its seconds hand shows, in any minute, a running watch runs nothing", () =>
    property((tc) => {
      const s = drawReachable(tc, model)
      // with a beat of spring left: on its very last beat the watch stops as that beat ends, set or not
      tc.assume(s.powered && stored(model, s) >= 2)
      const n0 = poseOf(model, s).n
      const target = n0 + 300 * tc.draw(gs.integers({ minValue: -720, maxValue: 720 }), "minutes on")
      const [r, next] = setHands(model, s, target)
      expect(r.ran).toBe(0)
      expect(r.secondsSynced).toBe(true)
      // the balance may finish the swing it is in, up to where the next beat begins; no beat is counted
      expect(next.b - s.b).toBeGreaterThanOrEqual(0)
      expect(next.b - s.b).toBeLessThan(1)
      expect(next.powered).toBe(true)
      expect(stored(model, next)).toBe(stored(model, s))
      expect(poseOf(model, next).dialU.hour).toBe(mod(target, REV))
    }))

  test("asked for the beat it shows, a watch between beats runs nothing", () =>
    property((tc) => {
      // between beats: let the balance swing on to a point away from its centre, where the wheel is locked
      const running = drawRunning(tc)
      const away = tc.draw(gs.floats({ minValue: 0.05, maxValue: 0.5 }), "beats from centre")
      const before = tc.draw(gs.booleans(), "before the centre")
      const crossing = Math.ceil(running.b) + (before ? 1 : 0)
      const s = advance(model, running, (crossing + (before ? -away : away) - running.b) / model.BPS)
      const p = poseOf(model, s)
      // (a balance still picking up after a restart swings too little to lock the wheel this near its centre)
      tc.assume(s.powered && p.phase === "locked")
      const [r, next] = setHands(model, s, p.shownBeats)
      expect(r.ran).toBe(0)
      expect(next.slipH).toBe(s.slipH)
    }))

  test("the spring pays for the beats run and for nothing else: setting does not wind or unwind", () =>
    property((tc) => {
      const s = drawReachable(tc, model)
      const [r, next] = setHands(model, s, tc.draw(handTargets, "target"))
      expect(next.wound).toBe(s.wound)
      expect(next.nInit).toBe(s.nInit)
      expect(stored(model, next)).toBe(stored(model, s) - 2 * r.ran)
    }))

  test("the seconds hand is reported set exactly when the watch was running and is still running afterwards", () =>
    property((tc) => {
      const s = drawReachable(tc, model, 20)
      const [r, next] = setHands(model, s, tc.draw(handTargets, "target"))
      expect(r.secondsSynced).toBe(s.powered && next.powered)
    }))

  test("a spring that runs out on the way stops the train at the last beat it paid for", () =>
    property((tc) => {
      // nearly run down: a few beats left
      const start = initialState(model, tc.draw(beatPhases, "bStart"), tc.draw(gs.integers({ minValue: 1, maxValue: 250 }), "beats left") * 2 / REV)
      const [r, next] = setHands(model, start, tc.draw(handTargets, "target"))
      tc.assume(!r.secondsSynced)
      expect(next.powered).toBe(false)
      expect(poseOf(model, next).n).toBe(nMax(next))
      expect(stored(model, next)).toBe(0)
    }))

  test("the drawn hands do not jump when set: they start their sweep from where they were", () =>
    property((tc) => {
      const s = drawReachable(tc, model)
      const before = poseOf(model, s)
      const after = poseOf(model, setHands(model, s, tc.draw(handTargets, "target"))[1])
      // apart from what the train itself ran in between
      const ranDeg = (after.E - before.E) * model.U2DEG
      const jump = mod(after.ang.hour - before.ang.hour - ranDeg + 180, 360) - 180
      expect(Math.abs(jump)).toBeLessThan(1e-6)
    }))
})

describe("restarting", () => {
  /**
   * Leave a watch until its spring is spent. One long step is not always enough: a stopped watch that has
   * been wound spends its next step, however long, on starting again.
   */
  const runDown = (start: SimState): SimState => {
    let s: SimState = { ...start, paused: false }
    for (let i = 0; i < 40 && (s.powered || stored(model, s) >= 2); i++) s = step(model, s, 100_000.37 + 0.11 * i)
    expect(s.powered).toBe(false)
    expect(stored(model, s)).toBeLessThan(2)
    return s
  }

  test("a stopped watch that is wound again is counting beats within two seconds, at any frame rate up to half a beat a frame", () =>
    property((tc) => {
      // run right down, by whatever history, then wound by at least one beat's worth
      const down = runDown(drawReachable(tc, model, 6))
      const [accepted, wound] = wind(model, down, tc.draw(gs.integers({ minValue: 2, maxValue: 3 * REV }), "du"))
      expect(accepted).toBeGreaterThanOrEqual(2)
      const dts = tc.draw(gs.arrays(gs.floats({ minValue: 0.001, maxValue: 0.1 }), { minSize: 1, maxSize: 20 }), "frames")
      let s = wound
      let t = 0
      for (let i = 0; t < 2; i++) {
        s = step(model, s, dts[i % dts.length])
        t += dts[i % dts.length]
      }
      expect(poseOf(model, s).n).toBeGreaterThan(poseOf(model, down).n)
    }))

  test("it restarts on the beat it stopped on: no beat is lost or gained while stopped", () =>
    property((tc) => {
      const down = runDown(drawReachable(tc, model, 6))
      const [, wound] = wind(model, down, 3600)
      const dts = tc.draw(gs.arrays(gs.floats({ minValue: 0.001, maxValue: 0.1 }), { minSize: 1, maxSize: 20 }), "frames")
      let s = wound
      for (let i = 0; !s.powered && i < 2000; i++) s = step(model, s, dts[i % dts.length])
      expect(s.powered).toBe(true)
      expect(poseOf(model, s).E).toBe(poseOf(model, down).E)
    }))
})

describe("the pose against the Lean definitions", () => {
  test("a stopped train is at rest on a whole beat", () =>
    property((tc) => {
      const s = drawReachable(tc, model, 30)
      tc.assume(!s.powered)
      const p = poseOf(model, s)
      expect(p.g).toBe(0)
      expect(p.n).toBe(s.frozenE)
      expect(p.E).toBe(s.frozenE)
    }))

  test("exactly_one_pallet: the wheel is held on the entry stone at even beats and on the exit stone at odd ones", () =>
    property((tc) => {
      const p = poseOf(model, drawReachable(tc, model))
      expect(p.lockedOnEntry).toBe(L.toothAtEntry(BigInt(p.n)))
      expect(p.lockedOnEntry).toBe(!L.toothAtExit(BigInt(p.n)))
    }))

  test("stored: the spring as drawn is the barrel's angle less the arbor's", () =>
    property((tc) => {
      const p = poseOf(model, drawReachable(tc, model))
      const off = mod(p.ang.barrel - p.arborDeg - p.storedTurns * 360 + 180, 360) - 180
      expect(Math.abs(off)).toBeLessThan(1e-6)
    }))

  test("the beats the spring can still pay for are half its stored u", () =>
    property((tc) => {
      const s = drawReachable(tc, model, 30)
      const p = poseOf(model, s)
      expect(nMax(s) - p.n).toBe(Math.floor(p.storedU / 2))
    }))

  test("positions_mesh: in every pose, slipped or sweeping, each pair of meshing gears has turned tooth for tooth", () =>
    property((tc) => {
      const p = poseOf(model, drawReachable(tc, model))
      const turnsWith = {
        barrel: "barrel", centrePinion: "centre", centreWheel: "centre", thirdPinion: "third", thirdWheel: "third",
        fourthPinion: "fourth", fourthWheel: "fourth", escapePinion: "escape", cannonPinion: "cannon",
        minuteWheel: "minuteWheel", minutePinion: "minuteWheel", hourWheel: "hour"
      } as const
      for (const [a, b] of model.meshes) {
        const teethPast = model.gears[a].N * p.ang[turnsWith[a]] + model.gears[b].N * p.ang[turnsWith[b]]
        expect(Math.abs(mod(teethPast + 180, 360) - 180), `${a} and ${b}`).toBeLessThan(1e-6)
      }
    }))

  test("the count does not change where the rounding of the beat phase does, half-way between crossings", () =>
    property((tc) => {
      const k = tc.draw(gs.integers({ minValue: 0, maxValue: 3 * REV }), "k")
      const eps = tc.draw(gs.floats({ minValue: 1e-9, maxValue: 1e-3 }), "eps")
      const amp = tc.draw(gs.floats({ minValue: model.thetaLdeg + 4, maxValue: model.AMP }), "amp")
      const offset = 2 * tc.draw(gs.integers({ minValue: 0, maxValue: 50 }), "offset/2")
      const at = (b: number) => poseOf(model, { ...initialState(model, 0.3, 5), b, amp, offset })
      const before = at(k + 0.5 - eps)
      const after = at(k + 0.5 + eps)
      expect(after.n).toBe(before.n)
      expect(after.E).toBe(before.E)
    }))
})

describe("the dial side", () => {
  test("hourWheelSet: the hour wheel is at n + s", () =>
    property((tc) => {
      const s = drawReachable(tc, model)
      const p = poseOf(model, s)
      expect(BigInt(p.dialU.hour)).toBe(L.emod(L.hourWheelSet(BigInt(p.n), BigInt(s.slipH)), L.rev))
    }))

  test("hands_stay_in_step: the minute hand is at 12 × the hour hand, however the watch got there", () =>
    property((tc) => {
      const p = poseOf(model, drawReachable(tc, model, 30))
      expect(p.dialU.cannon).toBe(mod(12 * p.dialU.hour, REV))
    }))

  test("set_keeps_mesh: the minute wheel is at −4 × the hour wheel", () =>
    property((tc) => {
      const p = poseOf(model, drawReachable(tc, model, 30))
      expect(p.dialU.minuteWheel).toBe(mod(-4 * p.dialU.hour, REV))
    }))

  test("set_slips_clutch: slipping the hands moves nothing in the train", () =>
    property((tc) => {
      const s = drawReachable(tc, model)
      const slipped = {
        ...s,
        slipH: 300 * tc.draw(gs.integers({ minValue: 0, maxValue: 719 }), "minutes"),
        slipAnim: tc.draw(gs.floats({ minValue: -REV / 2, maxValue: REV / 2 }), "slipAnim")
      }
      const a = poseOf(model, s)
      const b = poseOf(model, slipped)
      for (const id of TRAIN) expect(b.ang[id]).toBe(a.ang[id])
      expect(b.n).toBe(a.n)
      expect(b.storedU).toBe(a.storedU)
      expect(b.phi).toBe(a.phi)
    }))

  test("what the hands show is the beat count plus the slip, on a twelve-hour dial", () =>
    property((tc) => {
      const s = drawReachable(tc, model)
      const p = poseOf(model, s)
      expect(p.shownBeats).toBeGreaterThanOrEqual(0)
      expect(p.shownBeats).toBeLessThan(REV)
      expect(circular(p.shownBeats, p.dialU.hour, REV)).toBeLessThanOrEqual(1 + 1e-9)
    }))
})

describe("escapement in the running watch", () => {
  test("fork_bounded: the fork stays between its banking pins", () =>
    property((tc) => {
      const p = poseOf(model, drawReachable(tc, model))
      expect(Math.abs(p.phi)).toBeLessThanOrEqual(model.phiMaxDeg)
    }))

  test("Esc.beat_locked: between beats of a running watch the wheel is locked on the stone that is in it", () =>
    property((tc) => {
      const s = drawReachable(tc, model)
      const p = poseOf(model, s)
      tc.assume(s.powered && p.phase === "locked")
      // Lean's `fork`: false = entry stone is in the wheel (fork swung positive), true = exit stone is
      expect(L.escLocked({ steps: BigInt(p.n), fork: p.phi < 0 })).toBe(true)
      expect(p.lockedOnEntry).toBe(p.phi > 0)
    }))

  test("positions_forced: between beats every train wheel is where Lean puts it after n beats", () =>
    property((tc) => {
      const s = drawReachable(tc, model)
      const p = poseOf(model, s)
      tc.assume(p.phase === "locked" || p.phase === "stopped")
      const n = BigInt(p.n)
      const lean = {
        escape: L.escapeWheel(n),
        fourth: L.fourthWheel(n),
        third: L.thirdWheel(n),
        centre: L.centreWheel(n),
        barrel: L.barrel(n)
      }
      for (const id of TRAIN) {
        const expected = Number(L.emod(lean[id], L.rev)) * 360 / REV
        expect(circular(p.ang[id], expected, 360), id).toBeLessThan(1e-9)
      }
    }))

  test("the wheel is never ahead of the beat it is in, and recoils only a hair", () =>
    property((tc) => {
      const p = poseOf(model, drawReachable(tc, model))
      expect(p.g).toBeLessThanOrEqual(1)
      expect(p.g).toBeGreaterThan(-0.05)
      expect(p.E).toBe(p.Eint + p.g)
    }))

  test("a watch is stopped exactly when it has no power", () =>
    property((tc) => {
      const s = drawReachable(tc, model, 30)
      const p = poseOf(model, s)
      expect(p.phase === "stopped").toBe(!s.powered)
      expect(p.powered).toBe(s.powered)
    }))

  test("the balance swings within its amplitude", () =>
    property((tc) => {
      const s = drawReachable(tc, model)
      expect(Math.abs(poseOf(model, s).theta)).toBeLessThanOrEqual(s.amp)
    }))
})

describe("settleSlip", () => {
  const sweeping = (tc: Parameters<typeof drawReachable>[0]): SimState => ({
    ...drawReachable(tc, model, 4),
    slipAnim: tc.draw(gs.floats({ minValue: -REV / 2, maxValue: REV / 2 }), "slipAnim")
  })

  test("what is left of a sweep never grows and never changes side", () =>
    property((tc) => {
      const s = sweeping(tc)
      const dt = tc.draw(gs.oneOf(gs.floats({ minValue: 0, maxValue: 10 }), gs.sampledFrom([0, -0, -1, NaN, Infinity, -Infinity])), "dt")
      const next = settleSlip(s, dt, tc.draw(gs.booleans(), "instant"))
      expect(Math.abs(next.slipAnim)).toBeLessThanOrEqual(Math.abs(s.slipAnim))
      expect(next.slipAnim * s.slipAnim).toBeGreaterThanOrEqual(0)
      expect({ ...next, slipAnim: 0 }).toEqual({ ...s, slipAnim: 0 })
    }))

  test("the longest sweep, half a turn, is over within three seconds, in frames of any size", () =>
    property((tc) => {
      let s = sweeping(tc)
      let t = 0
      const dts = tc.draw(gs.arrays(gs.floats({ minValue: 0.001, maxValue: 0.1 }), { minSize: 1, maxSize: 60 }), "frames")
      // 108 000 u × e^(−5 × 3) is under the 0.6 u at which the sweep is dropped
      for (let i = 0; t < 3; i++) {
        const dt = dts[i % dts.length]
        s = settleSlip(s, dt, false)
        t += dt
      }
      expect(Math.abs(s.slipAnim)).toBe(0)
    }))

  test("with reduced motion a sweep is over at once", () =>
    property((tc) => {
      expect(Math.abs(settleSlip(sweeping(tc), tc.draw(gs.floats({ minValue: 0, maxValue: 1 }), "dt"), true).slipAnim)).toBe(0)
    }))
})

describe("initialState", () => {
  test("is unslipped, not paused, at full amplitude, and wound by an even number of u within the spring's capacity", () =>
    property((tc) => {
      const bStart = tc.draw(beatPhases, "bStart")
      const turns = tc.draw(
        gs.oneOf(gs.floats({ allowNan: true, allowInfinity: true }), gs.floats({ minValue: -1, maxValue: 8 })),
        "turns"
      )
      const s = initialState(model, bStart, turns)
      expect(s.wound).toBeGreaterThanOrEqual(0)
      expect(s.wound).toBeLessThanOrEqual(FULL)
      expect(s.wound % 2).toBe(0)
      expect({ b: s.b, amp: s.amp, offset: s.offset, slipH: s.slipH, slipAnim: s.slipAnim, paused: s.paused }).toEqual({
        b: bStart, amp: model.AMP, offset: 0, slipH: 0, slipAnim: 0, paused: false
      })
      expect(stored(model, s)).toBe(s.wound)
    }))

  test("stops_when_run_down: runs exactly when the spring can pay for a beat; otherwise it starts stopped, at rest", () =>
    property((tc) => {
      const { bStart, woundTurns } = drawStart(tc)
      const s = initialState(model, bStart, woundTurns)
      const p = poseOf(model, s)
      expect(s.powered).toBe(s.wound >= 2)
      expect(p.n).toBe(s.nInit)
      if (!s.powered) {
        expect(p.phase).toBe("stopped")
        expect(p.E).toBe(s.nInit)
        // and it stays exactly there until it is wound
        expect(poseOf(model, step(model, s, tc.draw(stepSizes, "dt"))).E).toBe(s.nInit)
      }
    }))

  test("winds what was asked, to the nearest beat's worth", () =>
    property((tc) => {
      const turns = tc.draw(gs.floats({ minValue: 0, maxValue: 7 }), "turns")
      const s = initialState(model, tc.draw(beatPhases, "bStart"), turns)
      expect(Math.abs(s.wound - turns * REV)).toBeLessThanOrEqual(1)
    }))
})
