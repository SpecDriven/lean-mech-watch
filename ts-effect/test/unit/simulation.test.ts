import { assert, describe, expect, it } from "@effect/vitest"
import { DateTime, Effect, Layer } from "effect"
import { TestClock } from "effect/testing"
import { poseOf, type SimState, WatchModel } from "../../src/model.ts"
import {
  advance,
  INITIAL_WIND_TURNS,
  initialState,
  nMax,
  setHands,
  settleSlip,
  Simulation,
  step,
  stored,
  wind
} from "../../src/simulation.ts"
import { model } from "../support/model.ts"
import { reference } from "../support/reference.ts"

const REV = 216000
const HOUR = 18000

/** Run for `seconds` in frames of `dt`. */
const run = (s: SimState, seconds: number, dt = 0.01): SimState => {
  let out = s
  for (let t = 0; t < seconds - 1e-9; t += dt) out = step(model, out, dt)
  return out
}

describe("initialState", () => {
  it("starts running at full amplitude with nothing slipped", () => {
    expect(initialState(model, 1000.3, 5)).toEqual({
      b: 1000.3,
      amp: 270,
      powered: true,
      offset: 0,
      frozenE: 0,
      nInit: 1001,
      wound: 5 * REV,
      slipH: 0,
      slipAnim: 0,
      paused: false
    })
  })

  it("counts beats from the pose it starts in", () => {
    expect(initialState(model, 1000.7, 5).nInit).toBe(1001)
    expect(initialState(model, 1001.3, 5).nInit).toBe(1002)
    expect(initialState(model, 0.3, 5).nInit).toBe(1)
  })

  it("winds a whole number of beats' worth (an even number of u)", () => {
    expect(initialState(model, 0.3, 0.9 / REV).wound).toBe(0)
    expect(initialState(model, 0.3, 1.1 / REV).wound).toBe(2)
    expect(initialState(model, 0.3, 2.9 / REV).wound).toBe(2)
    expect(initialState(model, 0.3, 3.1 / REV).wound).toBe(4)
    expect(initialState(model, 0.3, 2.5).wound).toBe(540000)
  })

  it("the spring holds between 0 and 7 turns", () => {
    expect(initialState(model, 0.3, 7).wound).toBe(7 * REV)
    expect(initialState(model, 0.3, 8).wound).toBe(7 * REV)
    expect(initialState(model, 0.3, Infinity).wound).toBe(7 * REV)
    expect(initialState(model, 0.3, -1).wound).toBe(0)
    expect(initialState(model, 0.3, -Infinity).wound).toBe(0)
    expect(initialState(model, 0.3, NaN).wound).toBe(0)
  })

  it("a spring with at least one beat in it starts the watch running", () => {
    const s = initialState(model, 0, 1.1 / REV)
    expect(s.wound).toBe(2)
    expect(s.powered).toBe(true)
    expect(s.frozenE).toBe(0)
  })

  it("an empty spring starts the watch stopped, at rest on the beat it had reached", () => {
    // 0.3 is after the drop of the first beat: one beat counted
    expect(initialState(model, 0.3, 0)).toEqual({
      b: 0.3, amp: model.AMP, powered: false, offset: 0, frozenE: 1, nInit: 1, wound: 0, slipH: 0, slipAnim: 0, paused: false
    })
    // exactly on a crossing the tooth has not dropped yet: no beat counted, and the wheel is not part-way into one
    const mid = initialState(model, 10, 0)
    expect(mid).toMatchObject({ powered: false, frozenE: 10, nInit: 10, wound: 0 })
    expect(poseOf(model, mid)).toMatchObject({ E: 10, n: 10, g: 0, phase: "stopped", storedU: 0, storedTurns: 0 })
  })

  it("a watch started empty starts running once it is wound", () => {
    const [accepted, wound] = wind(model, initialState(model, 10, 0), 3600)
    expect(accepted).toBe(3600)
    let s = wound
    for (let i = 0; i < 200 && !s.powered; i++) s = step(model, s, 0.02)
    expect(s.powered).toBe(true)
    expect(poseOf(model, step(model, s, 10)).n).toBe(10 + 50)
  })
})

describe("nMax and stored", () => {
  it("each beat costs 2 u", () => {
    const s = initialState(model, 1000.3, 5)
    expect(nMax(s)).toBe(1001 + 540000)
    expect(nMax({ ...s, wound: 7 })).toBe(1004)
    expect(stored(model, s)).toBe(5 * REV)
    expect(stored(model, { ...s, b: 1010.3 })).toBe(5 * REV - 20)
  })
})

describe("step", () => {
  const s0 = initialState(model, 1000.3, 5)

  it("moves the beat phase by 5 beats per second", () => {
    expect(step(model, s0, 0.1).b).toBe(1000.3 + 0.5)
    expect(step(model, s0, 2).b).toBe(1010.3)
  })

  it("does nothing when paused", () => {
    const paused = { ...s0, paused: true }
    expect(step(model, paused, 1)).toBe(paused)
  })

  it("does nothing for a time so long that the beat phase would overflow", () => {
    expect(step(model, s0, 1e308)).toBe(s0)
    expect(step(model, s0, Number.MAX_VALUE)).toBe(s0)
    // the longest time that still fits is still a step
    expect(Number.isFinite(step(model, s0, 1e300).b)).toBe(true)
  })

  it.each([0, -1, NaN, Infinity, -Infinity])("does nothing for dt = %s", (dt) => {
    expect(step(model, s0, dt)).toBe(s0)
  })

  it("changes nothing but the phase while running at full amplitude", () => {
    expect(step(model, s0, 0.1)).toEqual({ ...s0, b: 1000.8 })
  })

  it("a running watch counts five beats a second", () => {
    const later = run(s0, 60)
    expect(poseOf(model, later).n - s0.nInit).toBe(300)
    expect(stored(model, later)).toBe(5 * REV - 600)
  })

  it("the balance amplitude recovers toward 270° with a time constant of 0.6 s", () => {
    const weak = { ...s0, amp: 100 }
    expect(step(model, weak, 0.6).amp).toBeCloseTo(270 - 170 / Math.E, 9)
    expect(step(model, weak, 60).amp).toBeCloseTo(270, 6)
  })

  describe("running down", () => {
    // 10 beats of spring
    const low = { ...s0, wound: 20 }

    it("runs exactly as many beats as the spring pays for, then stops (runs_while_wound, stops_when_run_down)", () => {
      expect(nMax(low)).toBe(1011)
      const before = run(low, 1.8)
      expect(before.powered).toBe(true)
      const after = run(low, 2.1)
      expect(after.powered).toBe(false)
      expect(after.frozenE).toBe(1011)
      const p = poseOf(model, after)
      expect(p.n).toBe(1011)
      expect(p.n - low.nInit).toBe(10)
      expect(p.storedU).toBe(0)
      expect(p.phase).toBe("stopped")
    })

    it("stops halfway between the last paid crossing and the next, however large the step", () => {
      // last paid crossing is at b = 1010; the watch stops at 1010.5
      const justBefore = step(model, low, (1010.49 - 1000.3) / 5)
      expect(justBefore.powered).toBe(true)
      const justAfter = step(model, low, (1010.5 - 1000.3) / 5 + 1e-9)
      expect(justAfter.powered).toBe(false)
      const far = step(model, low, 3600)
      expect(far.powered).toBe(false)
      expect(far.frozenE).toBe(1011)
      expect(poseOf(model, far).n).toBe(1011)
    })

    it("an odd u left over cannot pay for a beat", () => {
      const odd = run({ ...s0, wound: 21 }, 4)
      expect(poseOf(model, odd).n - s0.nInit).toBe(10)
      expect(stored(model, odd)).toBe(1)
    })

    it("a stopped watch stays stopped, and its balance rings down with a time constant of 3 s", () => {
      const stopped = run(low, 2.1)
      const later = step(model, stopped, 3)
      expect(later.powered).toBe(false)
      expect(later.frozenE).toBe(stopped.frozenE)
      expect(later.amp).toBeCloseTo(stopped.amp / Math.E, 9)
      expect(later.b).toBe(stopped.b + 15)
      expect(poseOf(model, run(stopped, 30)).n).toBe(1011)
    })

    it("a full wind runs for exactly 42 hours (full_wind_runs_42_hours)", () => {
      const full = initialState(model, 0.3, 7)
      const almost = step(model, full, 42 * 3600 - 1)
      expect(almost.powered).toBe(true)
      expect(poseOf(model, almost).n - full.nInit).toBe(42 * HOUR - 5)
      const done = step(model, almost, 2)
      expect(done.powered).toBe(false)
      expect(poseOf(model, done).n - full.nInit).toBe(42 * HOUR)
      expect(stored(model, done)).toBe(0)
    })
  })

  describe("starting again after winding", () => {
    const stopped = run({ ...s0, wound: 20 }, 60)

    it("the balance has rung down", () => {
      expect(stopped.powered).toBe(false)
      expect(stopped.amp).toBeLessThan(1)
    })

    it("does not restart without at least one beat's worth of spring", () => {
      const [, oneU] = wind(model, stopped, 1)
      expect(run(oneU, 5).powered).toBe(false)
    })

    it("picks up within a few seconds once wound, and the count resumes where it stopped", () => {
      const [, wound] = wind(model, stopped, 3600)
      expect(wound.powered).toBe(false)
      const restarted = run(wound, 5)
      expect(restarted.powered).toBe(true)
      expect(restarted.offset % 2).toBe(0)
      expect(restarted.amp).toBeGreaterThan(model.thetaLdeg + 4)
      const n = poseOf(model, restarted).n
      expect(n).toBeGreaterThanOrEqual(1011)
      expect(n).toBeLessThanOrEqual(1011 + 25)
      expect(stored(model, restarted)).toBe(3600 - 2 * (n - 1011))
    })

    it("no beat is counted at the moment it restarts", () => {
      const [, wound] = wind(model, stopped, 3600)
      let s = wound
      while (!s.powered) {
        const next = step(model, s, 0.01)
        if (next.powered) expect(poseOf(model, next).n).toBe(1011)
        s = next
      }
      expect(s.offset).toBe(Math.round(s.b) + (s.b > Math.round(s.b) ? 1 : 0) - 1011)
    })

    it("needs the balance to be swinging wide enough to clear the fork", () => {
      const [, wound] = wind(model, stopped, 3600)
      // one tiny step: the amplitude has hardly risen
      expect(step(model, wound, 0.001).powered).toBe(false)
    })
  })
})

describe("advance", () => {
  it("steps even a paused watch, and leaves it paused", () => {
    const paused = { ...initialState(model, 1000.3, 5), paused: true }
    const out = advance(model, paused, 2)
    expect(out.b).toBe(1010.3)
    expect(out.paused).toBe(true)
  })

  it("is step for a running watch", () => {
    const s = initialState(model, 1000.3, 5)
    expect(advance(model, s, 0.37)).toEqual(step(model, s, 0.37))
  })
})

describe("wind", () => {
  const s0 = initialState(model, 1000.3, 5)

  it("adds what was asked when there is room", () => {
    const [accepted, s] = wind(model, s0, 3600)
    expect(accepted).toBe(3600)
    expect(s.wound).toBe(5 * REV + 3600)
    expect(s).toEqual({ ...s0, wound: 5 * REV + 3600 })
  })

  it("takes only what the spring has room for", () => {
    const [accepted, s] = wind(model, s0, 3 * REV)
    expect(accepted).toBe(2 * REV)
    expect(stored(model, s)).toBe(7 * REV)
    expect(wind(model, s, 3600)).toEqual([0, s])
  })

  it("room comes back as the watch runs", () => {
    const [, full] = wind(model, s0, 3 * REV)
    const later = step(model, full, 60)
    expect(wind(model, later, 10000)[0]).toBe(600)
  })

  it.each([0, -3600, -Infinity, NaN])("winds nothing for du = %s (the click never lets go)", (du) => {
    expect(wind(model, s0, du)).toEqual([0, s0])
    expect(wind(model, s0, du)[1]).toBe(s0)
  })

  it("an unbounded wind fills the spring", () => {
    const [accepted, s] = wind(model, s0, Infinity)
    expect(accepted).toBe(2 * REV)
    expect(stored(model, s)).toBe(7 * REV)
  })
})

describe("setHands", () => {
  const s0 = initialState(model, 1000.3, 5)
  const shown = (s: SimState) => poseOf(model, s).shownBeats

  it("runs the train on to bring the seconds hand round, then slips the cannon pinion", () => {
    // 10:10:00 is 36 600 s = 183 000 beats after 12:00
    const [r, s] = setHands(model, s0, 183000)
    // the seconds hand must show :00, i.e. beat phase ≡ 0 (mod 300): from 1000.8 that is 199.2 beats on
    expect(s.b).toBeCloseTo(1199.5, 9)
    expect(r.ran).toBe(199)
    expect(r.secondsSynced).toBe(true)
    expect(r.slipH).toBe(183000 - 1200)
    expect(s.slipH).toBe(r.slipH)
    expect(shown(s)).toBeCloseTo(183000, 0)
    expect(poseOf(model, s).dialU.hour % 300).toBe(0)
  })

  it("never runs the train a whole minute", () => {
    // target a hair behind the current phase: almost 300 beats on
    const [r] = setHands(model, s0, 1000.8 - 1)
    expect(r.ran).toBe(299)
  })

  it("does not run the train when the seconds hand is already there", () => {
    const [r, s] = setHands(model, s0, 1000.8)
    expect(r.ran).toBe(0)
    expect(s.b).toBe(1000.3)
    expect(r.slipH).toBe(0)
    const [r2, s2] = setHands(model, s0, 1000.8 + 300 * 7)
    expect(r2.ran).toBe(0)
    expect(s2.b).toBe(1000.3)
    expect(r2.slipH).toBe(2100)
  })

  it("skips the run when it would be within half a beat of a whole minute", () => {
    const [r, s] = setHands(model, s0, 1000.8 - 0.4)
    expect(r.ran).toBe(0)
    expect(s.b).toBe(1000.3)
    const [r2, s2] = setHands(model, s0, 1000.8 - 0.6)
    expect(s2.b).toBeCloseTo(1000.3 + 299.4, 9)
    expect(r2.ran).toBe(299)
  })

  describe("asked for the beat the seconds hand already shows", () => {
    // just past its centre, before the tooth drops: the count still reads 1000, the balance is 0.51 of a beat on
    const mid = initialState(model, 1000.01, 5)

    it("nothing runs, where the original went round a whole minute", () => {
      expect(poseOf(model, mid).n).toBe(1000)
      const [r, s] = setHands(model, mid, 1000)
      expect(r).toEqual({ ran: 0, secondsSynced: true, slipH: 0 })
      expect(s.b).toBe(1000.01)
      expect(stored(model, s)).toBe(stored(model, mid))
      expect(poseOf(model, s).dialU.hour).toBe(1000)
      const original = reference.newSim(1000.01, 5)
      expect(original.setHands(1000)).toEqual({ ran: 300, secondsSynced: true, slipH: REV - 300 })
      expect(original.stored()).toBe(stored(model, mid) - 600)
    })

    it("in another minute or hour, only the cannon pinion slips", () => {
      const [r, s] = setHands(model, mid, 1000 + 300 * 7)
      expect(r).toEqual({ ran: 0, secondsSynced: true, slipH: 2100 })
      expect(s.b).toBe(1000.01)
      expect(poseOf(model, s).dialU.hour).toBe(3100)
    })

    it("a watch with less than a minute of spring left is not run down over it", () => {
      const low = initialState(model, 1000.01, 22 / REV)
      expect(stored(model, low)).toBe(22)
      const [r, s] = setHands(model, low, 1000)
      expect(r).toEqual({ ran: 0, secondsSynced: true, slipH: 0 })
      expect(s.powered).toBe(true)
      expect(stored(model, s)).toBe(22)
    })

    it("one beat behind what it shows is still a run of 299", () => {
      const [r, s] = setHands(model, mid, 999)
      expect(r.ran).toBe(299)
      expect(poseOf(model, s).dialU.hour).toBe(999)
    })
  })

  it("the slip is a whole number of minutes, less than twelve hours", () => {
    const [r] = setHands(model, s0, 500)
    // phase after running is 1100; 500 is 600 behind: slip back two minutes
    expect(r.slipH).toBe(REV - 600)
    expect(r.slipH % 300).toBe(0)
  })

  it("setting the same time again changes nothing more", () => {
    const [, once] = setHands(model, s0, 183000)
    const [r, twice] = setHands(model, once, 183000)
    expect(r.ran).toBe(0)
    expect(twice.slipH).toBe(once.slipH)
    expect(twice.b).toBeCloseTo(once.b, 6)
  })

  it("the display sweeps the short way round to the new setting", () => {
    const [, forward] = setHands(model, s0, 1000.8 + 3000)
    expect(forward.slipH).toBe(3000)
    expect(forward.slipAnim).toBe(-3000)
    const [, back] = setHands(model, s0, 1000.8 - 3000)
    expect(back.slipH).toBe(REV - 3000)
    expect(back.slipAnim).toBe(3000)
    const [, half] = setHands(model, s0, 1000.8 + REV / 2)
    expect(Math.abs(half.slipAnim)).toBe(REV / 2)
  })

  it("a sweep in progress carries over into the next setting", () => {
    const [, a] = setHands(model, { ...s0, slipAnim: 100 }, 1000.8 + 3000)
    expect(a.slipAnim).toBe(100 - 3000)
  })

  it("keeps running from where it was set (running_keeps_setting)", () => {
    const [, s] = setHands(model, s0, 183000)
    const later = run(s, 60)
    expect(shown(later)).toBeCloseTo(183000 + 300, 0)
    expect(later.slipH).toBe(s.slipH)
  })

  it("is not stopped by pause, and stays paused", () => {
    const [r, s] = setHands(model, { ...s0, paused: true }, 183000)
    expect(r.ran).toBe(199)
    expect(s.paused).toBe(true)
  })

  describe("a stopped watch", () => {
    const stopped = run({ ...s0, wound: 20 }, 4)

    it("cannot bring its seconds hand round; hour and minute hands are set to the nearest minute", () => {
      const [r, s] = setHands(model, stopped, 183000)
      expect(r).toEqual({ ran: 0, secondsSynced: false, slipH: 183000 - 900 })
      expect(s.b).toBe(stopped.b)
      // frozen at beat 1011: the seconds hand stays 111 beats past the minute
      expect(shown(s)).toBe(183111)
    })

    it("rounds to the nearest minute", () => {
      expect(setHands(model, stopped, 1011 + 149)[0].slipH).toBe(0)
      expect(setHands(model, stopped, 1011 + 151)[0].slipH).toBe(300)
    })
  })

  it("reports that the seconds could not be set when the spring runs out on the way", () => {
    const [r, s] = setHands(model, { ...s0, wound: 20 }, 1000.8 + 100)
    expect(s.powered).toBe(false)
    expect(r.secondsSynced).toBe(false)
    expect(r.ran).toBe(10)
  })

  it.each([NaN, Infinity, -Infinity])("sets nothing for a target of %s", (target) => {
    expect(setHands(model, s0, target)).toEqual([{ ran: 0, secondsSynced: false, slipH: 0 }, s0])
    expect(setHands(model, s0, target)[1]).toBe(s0)
  })
})

describe("settleSlip", () => {
  const s0 = { ...initialState(model, 1000.3, 5), slipAnim: -3000 }

  it("decays the sweep by e⁻⁵ per second", () => {
    expect(settleSlip(s0, 0.2, false).slipAnim).toBeCloseTo(-3000 / Math.E, 9)
    expect(settleSlip(s0, 0, false).slipAnim).toBe(-3000)
  })

  it("time that is negative or not a number leaves the sweep as it is", () => {
    const sweeping = { ...s0, slipAnim: 100 }
    expect(settleSlip(sweeping, -1, false)).toBe(sweeping)
    expect(settleSlip(sweeping, NaN, false)).toBe(sweeping)
    expect(settleSlip(sweeping, -Infinity, false)).toBe(sweeping)
  })

  it("an endless frame finishes the sweep", () => {
    expect(settleSlip({ ...s0, slipAnim: 100 }, Infinity, false).slipAnim).toBe(0)
  })

  it("instantly is instantly, whatever the frame", () => {
    for (const dt of [0, -1, NaN, 0.016]) expect(settleSlip({ ...s0, slipAnim: 5000 }, dt, true).slipAnim).toBe(0)
  })

  it("snaps to nothing below 0.6 u", () => {
    expect(settleSlip({ ...s0, slipAnim: 0.61 }, 0, false).slipAnim).toBe(0.61)
    expect(settleSlip({ ...s0, slipAnim: 0.59 }, 0, false).slipAnim).toBe(0)
    expect(settleSlip({ ...s0, slipAnim: -0.59 }, 0, false).slipAnim).toBe(0)
    expect(settleSlip({ ...s0, slipAnim: -0.61 }, 0, false).slipAnim).toBe(-0.61)
  })

  it("finishes at once when motion is reduced", () => {
    expect(settleSlip(s0, 0.016, true).slipAnim).toBe(0)
  })

  it("changes only slipAnim, and nothing when there is no sweep", () => {
    expect(settleSlip(s0, 0.2, false)).toEqual({ ...s0, slipAnim: expect.any(Number) })
    const still = { ...s0, slipAnim: 0 }
    expect(settleSlip(still, 0.2, false)).toBe(still)
    expect(settleSlip(still, 0.2, true)).toBe(still)
  })
})

describe("Simulation service", () => {
  // 15:04:05.250 UTC, read in a zone two hours ahead: the dial shows 5:04:05.25
  const at = Date.UTC(2026, 11, 25, 15, 4, 5, 250)
  const TestLayer = Simulation.layer.pipe(
    Layer.provideMerge(WatchModel.layer),
    Layer.provide(DateTime.layerCurrentZoneOffset(2 * 3600 * 1000)),
    Layer.provide(Layer.effectDiscard(TestClock.setTime(at)))
  )
  const dialBeats = (5 * 3600 + 4 * 60 + 5.25) * 5

  it("is wound five turns to begin with", () => {
    expect(INITIAL_WIND_TURNS).toBe(5)
  })

  it.effect("starts at the time of day in the current zone, just after a beat", () =>
    Effect.gen(function*() {
      const sim = yield* Simulation
      const s = yield* sim.state
      assert.strictEqual(s.b, Math.floor(dialBeats) + 0.3)
      assert.strictEqual(s.wound, 5 * REV)
      assert.strictEqual(s.paused, false)
      const p = yield* sim.pose
      assert.strictEqual(p.n, Math.floor(dialBeats) + 1)
      assert.deepStrictEqual(p, poseOf(model, s))
    }).pipe(Effect.provide(TestLayer)))

  it.effect("step, wind and setHands apply the pure transitions to the held state", () =>
    Effect.gen(function*() {
      const sim = yield* Simulation
      const s0 = yield* sim.state
      yield* sim.step(2)
      assert.deepStrictEqual(yield* sim.state, step(model, s0, 2))
      const s1 = yield* sim.state
      assert.strictEqual(yield* sim.wind(3600), 3600)
      assert.deepStrictEqual(yield* sim.state, wind(model, s1, 3600)[1])
      assert.strictEqual(yield* sim.wind(10 * REV), 2 * REV - 3600 + 20)
      const s2 = yield* sim.state
      const result = yield* sim.setHands(183000)
      const [expected, s3] = setHands(model, s2, 183000)
      assert.deepStrictEqual(result, expected)
      assert.deepStrictEqual(yield* sim.state, s3)
    }).pipe(Effect.provide(TestLayer)))

  it.effect("setPaused stops time; settleSlip finishes a sweep", () =>
    Effect.gen(function*() {
      const sim = yield* Simulation
      yield* sim.setPaused(true)
      const paused = yield* sim.state
      assert.strictEqual(paused.paused, true)
      yield* sim.step(10)
      assert.deepStrictEqual(yield* sim.state, paused)
      yield* sim.setPaused(false)
      yield* sim.step(1)
      assert.strictEqual((yield* sim.state).b, paused.b + 5)
      yield* sim.setHands(183000)
      assert.notStrictEqual((yield* sim.state).slipAnim, 0)
      yield* sim.settleSlip(0.2, false)
      assert.notStrictEqual((yield* sim.state).slipAnim, 0)
      yield* sim.settleSlip(0, true)
      assert.strictEqual((yield* sim.state).slipAnim, 0)
    }).pipe(Effect.provide(TestLayer)))

  it.effect("each build of the layer is its own watch", () =>
    Effect.gen(function*() {
      const a = yield* Simulation.use((sim) => Effect.andThen(sim.step(5), sim.state)).pipe(Effect.provide(TestLayer))
      const b = yield* Simulation.use((sim) => sim.state).pipe(Effect.provide(TestLayer))
      assert.strictEqual(a.b, b.b + 25)
    }))
})
