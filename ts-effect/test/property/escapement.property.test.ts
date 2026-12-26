/**
 * Properties of the escapement solver: what "the wheel comes to rest on a
 * stone" means geometrically, checked for wheel and fork positions the
 * running watch never samples.
 */
import * as gs from "@hegeldev/hegel/generators"
import type { TestCase } from "@hegeldev/hegel"
import { Option, Result } from "effect"
import { describe, expect, test } from "vitest"
import {
  arcOf,
  buildEscapement,
  dropInfo,
  type Polygon,
  settle,
  STEPS,
  type Stones,
  sweep,
  tableAt,
  toBeats
} from "../../src/escapement.ts"
import { add, DEG, dir, mul, rotAbout, type Vec2 } from "../../src/geometry.ts"
import * as L from "../../src/lean.ts"
import { forkAngle } from "../../src/model.ts"
import { model } from "../support/model.ts"
import { property } from "../support/property.ts"

const esc = model.esc
const stones: Stones = [esc.stoneE, esc.stoneX]
const solve = settle(esc, stones)

/** How deep `p` is inside a convex polygon: distance to the nearest edge line, negative outside. */
const depth = (p: Vec2, poly: Polygon): number => {
  let area = 0
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]
    const b = poly[(i + 1) % poly.length]
    area += a[0] * b[1] - a[1] * b[0]
  }
  let least = Infinity
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]
    const b = poly[(i + 1) % poly.length]
    const c = ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / Math.hypot(b[0] - a[0], b[1] - a[1])
    least = Math.min(least, area > 0 ? c : -c)
  }
  return least
}

const tips = (psi: number): Array<Vec2> =>
  Array.from({ length: esc.teeth }, (_, j) => add(esc.O, mul(dir(psi + j * esc.pitch), esc.R)))

const stonesAt = (phi: number): ReadonlyArray<Polygon> => stones.map((s) => s.map((p) => rotAbout(p, esc.P, phi)))

const wheelAngles = gs.floats({ minValue: -20, maxValue: 20 })
/** The fork anywhere between its banking pins, the pins themselves included. */
const forkAngles = gs.oneOf(
  gs.floats({ minValue: -esc.phiMax, maxValue: esc.phiMax }),
  gs.sampledFrom([-esc.phiMax, 0, esc.phiMax])
)

const rest = (tc: TestCase) => {
  const psi = tc.draw(wheelAngles, "psi")
  const phi = tc.draw(forkAngles, "phi")
  const r = solve(psi, phi)
  if (Result.isFailure(r)) throw new Error(`wheel free at psi=${psi}, phi=${phi}`)
  return { psi, phi, at: r.success }
}

describe("arcOf", () => {
  /** A rectangular stone somewhere around the tip circle, too small to swallow the circle whole. */
  const drawStone = (tc: TestCase, R: number, O: Vec2): Polygon => {
    const centre = add(O, mul(dir(tc.draw(gs.floats({ minValue: -4, maxValue: 4 }), "bearing")), R * tc.draw(gs.floats({ minValue: 0.4, maxValue: 1.6 }), "distance")))
    const w = R * tc.draw(gs.floats({ minValue: 0.02, maxValue: 0.9 }), "w") / 2
    const h = R * tc.draw(gs.floats({ minValue: 0.02, maxValue: 0.9 }), "h") / 2
    const turn = tc.draw(gs.floats({ minValue: -4, maxValue: 4 }), "turn")
    const corners: Array<Vec2> = [[-w, -h], [w, -h], [w, h], [-w, h]]
    const poly = corners.map((c) => rotAbout(add(centre, c), centre, turn))
    return tc.draw(gs.booleans(), "reversed") ? poly.reverse() : poly
  }

  const drawCircle = (tc: TestCase) => ({
    R: tc.draw(gs.floats({ minValue: 1, maxValue: 100 }), "R"),
    O: [tc.draw(gs.floats({ minValue: -500, maxValue: 500 }), "Ox"), tc.draw(gs.floats({ minValue: -500, maxValue: 500 }), "Oy")] as Vec2,
    a0: tc.draw(gs.floats({ minValue: -10, maxValue: 10 }), "a0")
  })

  test("everything strictly between the ends of the arc is inside the stone", () =>
    property((tc) => {
      const { R, O, a0 } = drawCircle(tc)
      const poly = drawStone(tc, R, O)
      const arc = arcOf(poly, a0, O, R)
      tc.assume(Option.isSome(arc))
      const { hi, lo } = Option.getOrThrow(arc)
      const t = tc.draw(gs.floats({ minValue: 0, maxValue: 1 }), "t")
      expect(depth(add(O, mul(dir(lo + t * (hi - lo)), R)), poly)).toBeGreaterThan(-1e-7 * R)
    }))

  test("both ends of the arc are on the edge of the stone", () =>
    property((tc) => {
      const { R, O, a0 } = drawCircle(tc)
      const poly = drawStone(tc, R, O)
      const arc = arcOf(poly, a0, O, R)
      tc.assume(Option.isSome(arc))
      const { hi, lo } = Option.getOrThrow(arc)
      expect(hi).toBeGreaterThan(lo)
      for (const a of [hi, lo]) expect(Math.abs(depth(add(O, mul(dir(a), R)), poly))).toBeLessThan(1e-7 * R)
    }))

  test("the arc starts within half a turn of the angle asked for and is less than a turn long", () =>
    property((tc) => {
      const { R, O, a0 } = drawCircle(tc)
      const arc = arcOf(drawStone(tc, R, O), a0, O, R)
      tc.assume(Option.isSome(arc))
      const { hi, lo } = Option.getOrThrow(arc)
      expect(Math.abs(lo - a0)).toBeLessThanOrEqual(Math.PI + 1e-9)
      expect(hi - lo).toBeLessThan(2 * Math.PI)
    }))

  test("which angle the arc is asked near only moves it by whole turns", () =>
    property((tc) => {
      const { R, O, a0 } = drawCircle(tc)
      const poly = drawStone(tc, R, O)
      const here = arcOf(poly, a0, O, R)
      const there = arcOf(poly, tc.draw(gs.floats({ minValue: -10, maxValue: 10 }), "other a0"), O, R)
      expect(Option.isSome(there)).toBe(Option.isSome(here))
      if (Option.isSome(here) && Option.isSome(there)) {
        // a stone can cut the circle in two places; asked near another angle, the other arc may be the one named
        const turns = (there.value.lo - here.value.lo) / (2 * Math.PI)
        const sameArc = Math.abs(turns - Math.round(turns)) < 1e-9
        if (sameArc) expect(Math.abs((there.value.hi - there.value.lo) - (here.value.hi - here.value.lo))).toBeLessThan(1e-9)
      }
    }))

  test("a stone that sits on the circle has an arc", () =>
    property((tc) => {
      const { R, O, a0 } = drawCircle(tc)
      // a rectangle centred on a point of the circle: that point is well inside it
      const on = add(O, mul(dir(tc.draw(gs.floats({ minValue: -4, maxValue: 4 }), "bearing")), R))
      const w = R * tc.draw(gs.floats({ minValue: 0.02, maxValue: 0.9 }), "w") / 2
      const h = R * tc.draw(gs.floats({ minValue: 0.02, maxValue: 0.9 }), "h") / 2
      const turn = tc.draw(gs.floats({ minValue: -4, maxValue: 4 }), "turn")
      const corners: Array<Vec2> = [[-w, -h], [w, -h], [w, h], [-w, h]]
      const poly = corners.map((c) => rotAbout(add(on, c), on, turn))
      expect(Option.isSome(arcOf(poly, a0, O, R))).toBe(true)
    }))

  test("a stone clear of the circle has no arc", () =>
    property((tc) => {
      const { R, O, a0 } = drawCircle(tc)
      const poly = drawStone(tc, R, O)
      const radii = poly.map((p) => Math.hypot(p[0] - O[0], p[1] - O[1]))
      // all four corners inside the circle: by convexity the whole stone is
      tc.assume(Math.max(...radii) < R * (1 - 1e-9))
      expect(arcOf(poly, a0, O, R)).toEqual(Option.none())
    }))
})

describe("settle", () => {
  test("the wheel always finds a stone: it is never free with the fork between its banking pins", () =>
    property((tc) => {
      expect(Result.isSuccess(solve(tc.draw(wheelAngles, "psi"), tc.draw(forkAngles, "phi")))).toBe(true)
    }))

  test("at rest no tooth is inside a stone", () =>
    property((tc) => {
      const { phi, at } = rest(tc)
      for (const stone of stonesAt(phi)) {
        for (const tip of tips(at)) expect(depth(tip, stone)).toBeLessThan(1e-7)
      }
    }))

  test("at rest a tooth is touching a stone", () =>
    property((tc) => {
      const { phi, at } = rest(tc)
      const gaps = stonesAt(phi).flatMap((stone) => tips(at).map((tip) => Math.abs(depth(tip, stone))))
      expect(Math.min(...gaps)).toBeLessThan(1e-7)
    }))

  test("a wheel at rest stays where it is", () =>
    property((tc) => {
      const { phi, at } = rest(tc)
      expect(Math.abs(Result.getOrThrow(solve(at, phi)) - at)).toBeLessThan(1e-9)
    }))

  test("turning the wheel by one tooth turns the answer by one tooth", () =>
    property((tc) => {
      const { psi, phi, at } = rest(tc)
      const k = tc.draw(gs.integers({ minValue: -30, maxValue: 30 }), "teeth")
      expect(Math.abs(Result.getOrThrow(solve(psi + k * esc.pitch, phi)) - (at + k * esc.pitch))).toBeLessThan(1e-9)
    }))

  test("the wheel never runs on a whole tooth: the next tooth meets a stone first", () =>
    property((tc) => {
      const { psi, at } = rest(tc)
      expect(psi - at).toBeLessThan(esc.pitch)
    }))

  test("a wheel further on never comes to rest further back", () =>
    property((tc) => {
      const { psi, phi, at } = rest(tc)
      const further = psi - tc.draw(gs.floats({ minValue: 0, maxValue: 2 * esc.pitch }), "further")
      expect(Result.getOrThrow(solve(further, phi))).toBeLessThanOrEqual(at + 1e-9)
    }))
})

describe("sweep", () => {
  const stepCounts = gs.integers({ minValue: 1, maxValue: 400 })

  test("Esc.beat: however finely the fork's swing is cut up, over and back lets exactly one tooth through", () =>
    property((tc) => {
      const steps = tc.draw(stepCounts, "steps")
      const s = Result.getOrThrow(sweep(esc, stones, steps))
      expect(Math.abs((s.psi0 - s.psiEnd) - esc.pitch)).toBeLessThan(1e-9)
    }, 200, 12))

  test("escape_step: each swing lets half a tooth through", () =>
    property((tc) => {
      const steps = tc.draw(stepCounts, "steps")
      const s = Result.getOrThrow(sweep(esc, stones, steps))
      // the exit stone was placed by bisection down to the last bit, so only rounding is left
      const half = esc.pitch / 2 / DEG
      expect(Math.abs(s.even[steps] - half)).toBeLessThan(1e-9)
      expect(Math.abs(s.odd[steps] - half)).toBeLessThan(1e-9)
    }, 200, 12))

  test("the tables start at rest and have one entry per fork position", () =>
    property((tc) => {
      const steps = tc.draw(stepCounts, "steps")
      const s = Result.getOrThrow(sweep(esc, stones, steps))
      expect(s.even.length).toBe(steps + 1)
      expect(s.odd.length).toBe(steps + 1)
      expect(Math.abs(s.even[0])).toBeLessThan(1e-9)
      expect(Math.abs(s.odd[0])).toBeLessThan(1e-9)
    }, 200, 12))

  test("within a swing the wheel recoils by a hair at most, and never gets ahead of the beat", () =>
    property((tc) => {
      const steps = tc.draw(stepCounts, "steps")
      const s = Result.getOrThrow(sweep(esc, stones, steps))
      const half = esc.pitch / 2 / DEG
      for (const table of [s.even, s.odd]) {
        for (const travelled of table) {
          expect(travelled).toBeGreaterThan(-0.05 * half)
          expect(travelled).toBeLessThanOrEqual(half + 1e-9)
        }
      }
    }, 200, 12))
})

describe("travel tables", () => {
  /** Cumulative travel like a sweep produces: mostly forward, with small steps back, ending away from zero. */
  const travels = gs.composite((tc) => {
    const stepsOut = tc.draw(gs.arrays(gs.floats({ minValue: -0.5, maxValue: 5 }), { minSize: 1, maxSize: 40 }))
    const out = new Float64Array(stepsOut.length + 1)
    for (let i = 0; i < stepsOut.length; i++) out[i + 1] = out[i] + stepsOut[i]
    return out
  }).filter((t) => Math.abs(t[t.length - 1]) > 1e-3)

  test("toBeats: starts at exactly 0, ends at exactly 1, and is the same table to scale", () =>
    property((tc) => {
      const t = tc.draw(travels, "table")
      const b = toBeats(t)
      const end = t[t.length - 1]
      expect(b.length).toBe(t.length)
      expect(b[0]).toBe(0)
      expect(b[b.length - 1]).toBe(1)
      for (let i = 1; i + 1 < t.length; i++) expect(b[i]).toBe(t[i] / end)
    }))

  test("toBeats does not depend on the unit the travel was measured in", () =>
    property((tc) => {
      const t = tc.draw(travels, "table")
      // powers of two upward: the rescaled table is the same numbers exactly, with nothing lost to underflow
      const unit = tc.draw(gs.sampledFrom([2, 4, 1024, 2 ** 40]), "unit")
      expect(Array.from(toBeats(t.map((x) => x * unit)))).toEqual(Array.from(toBeats(t)))
    }))

  test("dropInfo: names the largest single step, and the first of them if several are equal", () =>
    property((tc) => {
      const t = toBeats(tc.draw(travels, "table"))
      const { index, jump } = dropInfo(t)
      const stepsOut = Array.from(t).slice(1).map((x, i) => x - t[i])
      const largest = Math.max(0, ...stepsOut)
      expect(jump).toBe(largest)
      expect(index).toBe(largest > 0 ? stepsOut.indexOf(largest) + 1 : 1)
    }))

  test("tableAt: at a sample it is that sample", () =>
    property((tc) => {
      const t = tc.draw(travels, "table")
      const steps = t.length - 1
      const i = tc.draw(gs.integers({ minValue: 0, maxValue: steps }), "i")
      expect(Math.abs(tableAt(t, i / steps, steps) - t[i])).toBeLessThan(1e-9)
    }))

  test("tableAt: between two samples it is between their values", () =>
    property((tc) => {
      const t = tc.draw(travels, "table")
      const steps = t.length - 1
      const s = tc.draw(gs.floats({ minValue: 0, maxValue: 1 }), "s")
      const i = Math.min(steps - 1, Math.floor(s * steps))
      const v = tableAt(t, s, steps)
      expect(v).toBeGreaterThanOrEqual(Math.min(t[i], t[i + 1]) - 1e-12)
      expect(v).toBeLessThanOrEqual(Math.max(t[i], t[i + 1]) + 1e-12)
    }))

  test("tableAt: before the start it is the first sample, past the end the last", () =>
    property((tc) => {
      const t = tc.draw(travels, "table")
      const steps = t.length - 1
      const out = tc.draw(gs.floats({ minValue: 0, maxValue: 1e6 }), "out")
      expect(tableAt(t, -out, steps)).toBe(t[0])
      expect(tableAt(t, 1 + out, steps)).toBe(t[steps])
    }))

  test("tableAt: a table that only rises is read as one that only rises", () =>
    property((tc) => {
      const rises = tc.draw(gs.arrays(gs.floats({ minValue: 0, maxValue: 5 }), { minSize: 1, maxSize: 40 }), "rises")
      const t = new Float64Array(rises.length + 1)
      for (let i = 0; i < rises.length; i++) t[i + 1] = t[i] + rises[i]
      const a = tc.draw(gs.floats({ minValue: 0, maxValue: 1 }), "a")
      const b = tc.draw(gs.floats({ minValue: 0, maxValue: 1 }), "b")
      const lo = tableAt(t, Math.min(a, b), rises.length)
      const hi = tableAt(t, Math.max(a, b), rises.length)
      expect(lo).toBeLessThanOrEqual(hi + 1e-9)
    }))
})

describe("buildEscapement", () => {
  test("either refuses the wheel, or returns an escapement whose two swings each pass exactly half a tooth", () =>
    property((tc) => {
      const teeth = tc.draw(gs.integers({ minValue: 1, maxValue: 60 }), "teeth")
      const built = buildEscapement(teeth, [0, 0])
      if (Result.isFailure(built)) {
        expect(["WheelFree", "CannotCalibrate"]).toContain(built.failure.reason)
        return
      }
      const e = built.success
      expect(Math.abs(e.rawEven[STEPS] - 180 / teeth)).toBeLessThan(1e-9)
      expect(Math.abs(e.rawOdd[STEPS] - 180 / teeth)).toBeLessThan(1e-9)
      expect(Math.abs((e.psi0 - e.psiEnd) - e.pitch)).toBeLessThan(1e-9)
      expect(e.teeth).toBe(teeth)
    }, 120, 40))

  test("the escapement is the same wherever on the plate the escape wheel sits", () => {
    const origin = Result.getOrThrow(buildEscapement(15, [0, 0]))
    property((tc) => {
      const O: Vec2 = [tc.draw(gs.integers({ minValue: -500, maxValue: 500 }), "Ox"), tc.draw(gs.integers({ minValue: -500, maxValue: 500 }), "Oy")]
      const here = Result.getOrThrow(buildEscapement(15, O))
      expect(Math.abs(here.rawEven[STEPS] - origin.rawEven[STEPS])).toBeLessThan(1e-9)
      expect(Math.abs(here.rawOdd[STEPS] - origin.rawOdd[STEPS])).toBeLessThan(1e-9)
      // the drop happens at the same moment of the swing, give or take one sample
      expect(Math.abs(here.dropEven.index - origin.dropEven.index)).toBeLessThanOrEqual(1)
      expect(Math.abs(here.dropOdd.index - origin.dropOdd.index)).toBeLessThanOrEqual(1)
      for (const [p, q] of [[here.P, origin.P], [here.Bc, origin.Bc]] as const) {
        expect(Math.hypot(p[0] - O[0] - q[0], p[1] - O[1] - q[1])).toBeLessThan(1e-9)
      }
    }, 60, 6)
  })

  test("the beat tables of this watch run from 0 to 1 and never leave [−0.05, 1]", () =>
    property((tc) => {
      const table = tc.draw(gs.sampledFrom([esc.tabEven, esc.tabOdd]), "table")
      const v = tableAt(table, tc.draw(gs.floats({ minValue: -1, maxValue: 2 }), "s"), STEPS)
      expect(v).toBeGreaterThan(-0.05)
      expect(v).toBeLessThanOrEqual(1)
    }))
})

describe("forkAngle", () => {
  const swing = gs.oneOf(
    gs.floats({ minValue: -400, maxValue: 400 }),
    gs.floats({ minValue: -model.thetaLdeg - 1e-6, maxValue: -model.thetaLdeg + 1e-6 }),
    gs.floats({ minValue: model.thetaLdeg - 1e-6, maxValue: model.thetaLdeg + 1e-6 }),
    gs.sampledFrom([0, model.thetaLdeg, -model.thetaLdeg, 1e-12, -1e-12])
  )

  test("fork_bounded: the fork never passes its banking pins", () =>
    property((tc) => {
      expect(Math.abs(forkAngle(model, tc.draw(swing, "theta")))).toBeLessThanOrEqual(model.phiMaxDeg)
    }))

  test("fork_rests_on_banking: with the pin out of the slot the fork is on the pin it was thrown to", () =>
    property((tc) => {
      const beyond = tc.draw(gs.floats({ minValue: 0, maxValue: 400 }), "beyond")
      expect(forkAngle(model, model.thetaLdeg + beyond)).toBe(-model.phiMaxDeg)
      expect(forkAngle(model, -model.thetaLdeg - beyond)).toBe(model.phiMaxDeg)
    }))

  test("the two sides of the swing mirror each other", () =>
    property((tc) => {
      const theta = tc.draw(swing, "theta")
      expect(forkAngle(model, -theta) + 0).toBe(-forkAngle(model, theta) + 0)
    }))

  test("fork_follows_pin: the further the balance, the further the fork, the other way", () =>
    property((tc) => {
      const a = tc.draw(swing, "a")
      const b = tc.draw(swing, "b")
      expect(forkAngle(model, Math.max(a, b))).toBeLessThanOrEqual(forkAngle(model, Math.min(a, b)))
    }))

  test("the fork reaches the banking pin just as the pin leaves the slot: no jump there", () =>
    property((tc) => {
      const inside = tc.draw(gs.floats({ minValue: 0, maxValue: 1e-6 }), "inside")
      expect(Math.abs(forkAngle(model, model.thetaLdeg - inside) + model.phiMaxDeg)).toBeLessThan(1e-6)
    }))

  test("has the shape of Lean's forkPos: clamped, and on the side opposite the balance", () =>
    property((tc) => {
      const theta = tc.draw(gs.integers({ minValue: -400, maxValue: 400 }), "theta")
      const lean = L.forkPos(BigInt(Math.ceil(model.thetaLdeg)), BigInt(theta))
      expect(Math.sign(forkAngle(model, theta))).toBe(-Math.sign(Number(lean)))
      // Lean's fork is at its limit exactly when ours is on a banking pin
      const atLimit = Math.abs(Number(lean)) === Math.ceil(model.thetaLdeg)
      expect(Math.abs(forkAngle(model, theta)) === model.phiMaxDeg).toBe(atLimit)
    }))
})
