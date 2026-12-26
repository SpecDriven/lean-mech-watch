/**
 * Differential tests: the TypeScript model against the original JavaScript
 * (../js/model.js), which is loaded as shipped. Same Lean constants in, same
 * numbers out, to the last bit.
 */
import * as hegel from "@hegeldev/hegel"
import * as gs from "@hegeldev/hegel/generators"
import { describe, expect, test } from "vitest"
import { mod } from "../../src/geometry.ts"
import { forkAngle, poseOf, type SimState } from "../../src/model.ts"
import { advance, initialState, nMax, setHands, step, stored, wind } from "../../src/simulation.ts"
import { beatPhases, drawWoundStart, handTargets, stepSizes, windAmounts } from "../support/generators.ts"
import { buildModel, model } from "../support/model.ts"
import { property } from "../support/property.ts"
import { reference, type RefSim } from "../support/reference.ts"
import { expectSame } from "../support/same.ts"

describe("the model is built identically", () => {
  // built here, in the test, so that mutation testing holds these two tests answerable for the code that builds it
  test("constants, layout and gears", () => {
    const fresh = buildModel()
    for (const key of ["REV", "U2DEG", "BPS", "PER", "FULL", "AMP", "DEAD_COILS", "M", "D", "pos", "gears", "meshes"] as const) {
      expectSame(fresh[key], reference[key], key)
    }
    expectSame(fresh.thetaLdeg, reference["thetaLdeg"], "thetaLdeg")
    expectSame(fresh.phiMaxDeg, reference["phiMaxDeg"], "phiMaxDeg")
  })

  test("escapement geometry and beat tables", () => {
    const { aE: _aE, aX: _aX, teeth: _teeth, ...shared } = buildModel().esc
    for (const [key, value] of Object.entries(shared)) expectSame(value, reference["esc"][key], "esc." + key)
  })

  test("building it twice gives the same model", () => {
    expectSame(buildModel(), buildModel(), "model")
  })
})

describe("kinematics agree with the reference", () => {
  test("forkAngle, for any balance angle", () =>
    property((tc) => {
      const theta = tc.draw(
        gs.oneOf(gs.floats({ minValue: -400, maxValue: 400 }), gs.floats({ minValue: -27, maxValue: 27 }), gs.sampledFrom([26, -26, 0])),
        "theta"
      )
      expectSame(forkAngle(model, theta), reference.forkAngle(theta), "forkAngle")
    }))

  test("poseOf, for any state at all (not only reachable ones)", () =>
    property((tc) => {
      const s: SimState = {
        b: tc.draw(beatPhases, "b"),
        amp: tc.draw(gs.oneOf(gs.floats({ minValue: 0, maxValue: 270 }), gs.sampledFrom([270, 26, 30, 0])), "amp"),
        powered: tc.draw(gs.booleans(), "powered"),
        offset: 2 * tc.draw(gs.integers({ minValue: 0, maxValue: 100_000 }), "offset/2"),
        frozenE: tc.draw(gs.integers({ minValue: 0, maxValue: 3 * 216000 }), "frozenE"),
        nInit: tc.draw(gs.integers({ minValue: 0, maxValue: 3 * 216000 }), "nInit"),
        wound: tc.draw(gs.integers({ minValue: 0, maxValue: 7 * 216000 }), "wound"),
        slipH: 300 * tc.draw(gs.integers({ minValue: 0, maxValue: 719 }), "slip minutes"),
        slipAnim: tc.draw(gs.oneOf(gs.just(0), gs.floats({ minValue: -108000, maxValue: 108000 })), "slipAnim"),
        paused: tc.draw(gs.booleans(), "paused")
      }
      expectSame(poseOf(model, s), reference.poseOf({ ...s }), "pose")
    }, 5000))

  test("a new simulation starts in the same state", () =>
    property((tc) => {
      const { bStart, woundTurns } = drawWoundStart(tc)
      expectSame(initialState(model, bStart, woundTurns), reference.newSim(bStart, woundTurns).s, "state")
    }))
})

describe("the simulation agrees with the reference, operation by operation", () => {
  interface Pair {
    ts: SimState
    readonly ref: RefSim
  }
  const check = (pair: Pair) => {
    expectSame(pair.ts, pair.ref.s, "state")
    expectSame(poseOf(model, pair.ts), pair.ref.pose(), "pose")
  }
  const machine: hegel.stateful.StateMachine<Pair> = {
    rules: {
      step: {
        weight: 4,
        apply: (tc: hegel.TestCase, pair: Pair) => {
          const dt = tc.draw(gs.oneOf(stepSizes, gs.floats({ minValue: -1, maxValue: 0 })), "dt")
          pair.ref.step(dt)
          pair.ts = step(model, pair.ts, dt)
        }
      },
      advance: (tc, pair) => {
        const dt = tc.draw(stepSizes, "dt")
        pair.ref.advance(dt)
        pair.ts = advance(model, pair.ts, dt)
      },
      wind: (tc, pair) => {
        const du = tc.draw(windAmounts, "du")
        const expected = pair.ref.wind(du)
        const [accepted, next] = wind(model, pair.ts, du)
        pair.ts = next
        expectSame(accepted, expected, "accepted")
      },
      setHands: (tc, pair) => {
        const target = tc.draw(handTargets, "target")
        const before = pair.ts
        const expected = pair.ref.setHands(target)
        const [result, next] = setHands(model, before, target)
        if (next.b === before.b && pair.ref.s.b !== before.b) {
          // The one place the port means to differ: asked for the beat its seconds hand already shows, the
          // original goes round a whole minute to it (or runs down trying); the port leaves the train alone.
          expect(expected.ran === 300 || !pair.ref.s.powered, "the original ran a whole minute").toBe(true)
          expect(pair.ref.s.b - before.b).toBeGreaterThan(299)
          expect(result.ran).toBe(0)
          // the seconds hand is within a beat of the target as it stands
          expect(Math.abs(mod(poseOf(model, next).dialU.hour - target + 150, 300) - 150)).toBeLessThan(1)
          pair.ts = { ...pair.ref.s } // carry on from where the original is
          return
        }
        pair.ts = next
        expectSame(result, expected, "setHands result")
      },
      pause: (tc, pair) => {
        const paused = tc.draw(gs.booleans(), "paused")
        pair.ref.s.paused = paused
        pair.ts = { ...pair.ts, paused }
      }
    },
    invariants: {
      sameState: (_tc, pair) => check(pair),
      sameBookkeeping: (_tc, pair) => {
        expect(nMax(pair.ts)).toBe(pair.ref.nMax())
        expect(stored(model, pair.ts)).toBe(pair.ref.stored())
      }
    }
  }

  test("any sequence of steps, winds, hand settings and pauses", () =>
    property((tc) => {
      const { bStart, woundTurns } = drawWoundStart(tc)
      const pair: Pair = { ts: initialState(model, bStart, woundTurns), ref: reference.newSim(bStart, woundTurns) }
      hegel.stateful.run(tc, machine, pair)
    }, 1000))
})
