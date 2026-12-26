import { Option, Result } from "effect"
import { describe, expect, test } from "vitest"
import {
  arcOf,
  buildEscapement,
  dropInfo,
  type EscFrame,
  settle,
  type Stones,
  STEPS,
  sweep,
  tableAt,
  toBeats
} from "../../src/escapement.ts"
import { DEG, dir, mul, rotAbout, sub, type Vec2 } from "../../src/geometry.ts"
import { model } from "../support/model.ts"

const E = model.esc
const frame: EscFrame = E
const stones: Stones = [E.stoneE, E.stoneX]
const ok = <A, X>(r: Result.Result<A, X>): A => {
  if (Result.isFailure(r)) throw new Error("unexpected failure: " + String(r.failure))
  return r.success
}

describe("arcOf", () => {
  const O: Vec2 = [0, 0]
  // a box straddling the circle of radius 10 around angle 0
  const box = (y0: number, y1: number): ReadonlyArray<Vec2> => [[8, y0], [12, y0], [12, y1], [8, y1]]

  test("is the stretch of the circle inside the polygon", () => {
    const arc = Option.getOrThrow(arcOf(box(-1, 2), 0, O, 10))
    expect(arc.hi).toBeCloseTo(Math.asin(0.2), 12)
    expect(arc.lo).toBeCloseTo(-Math.asin(0.1), 12)
  })

  test("angles are reported near the reference angle", () => {
    const arc = Option.getOrThrow(arcOf(box(-1, 2), 4 * Math.PI, O, 10))
    expect(arc.hi).toBeCloseTo(4 * Math.PI + Math.asin(0.2), 10)
    expect(arc.lo).toBeCloseTo(4 * Math.PI - Math.asin(0.1), 10)
  })

  test("is relative to the centre of the circle", () => {
    const moved = box(-1, 2).map((p): Vec2 => [p[0] + 100, p[1] - 50])
    const arc = Option.getOrThrow(arcOf(moved, 0, [100, -50], 10))
    expect(arc.hi).toBeCloseTo(Math.asin(0.2), 12)
    expect(arc.lo).toBeCloseTo(-Math.asin(0.1), 12)
  })

  test("finds an arc that straddles the far side from the reference angle", () => {
    // seen from angle π the box is half a turn away: its arc crosses the seam of the wrap
    const arc = Option.getOrThrow(arcOf(box(-1, 2), Math.PI, O, 10))
    expect(arc.lo).toBeCloseTo(2 * Math.PI - Math.asin(0.1), 12)
    expect(arc.hi).toBeCloseTo(2 * Math.PI + Math.asin(0.2), 12)
  })

  test("a sliver of an arc across the seam is no arc", () => {
    // a wedge whose point reaches 1e-12 inside the circle, exactly opposite the reference angle:
    // the circle is inside it for 2e-13 rad, less than the 1e-12 that counts as an arc
    const wedge: ReadonlyArray<Vec2> = [[10 - 1e-12, 0], [12, 2], [12, -2]]
    expect(Option.isNone(arcOf(wedge, Math.PI, O, 10))).toBe(true)
    // the same wedge pushed in a little further is an arc across the seam
    const deeper = Option.getOrThrow(arcOf([[10 - 1e-9, 0], [12, 2], [12, -2]], Math.PI, O, 10))
    expect(deeper.hi - deeper.lo).toBeGreaterThan(1e-12)
    expect(deeper.hi - deeper.lo).toBeLessThan(1e-9)
    expect((deeper.hi + deeper.lo) / 2).toBeCloseTo(2 * Math.PI, 12)
  })

  test("a polygon that only touches the circle with a corner gives no arc", () => {
    // the corner (3, 4) is on the circle of radius 5; the rest of the square is outside it.
    // Both edges at the corner cross the circle there, at the same angle: no stretch between them.
    const square: ReadonlyArray<Vec2> = [[3, 4], [7, 4], [7, 8], [3, 8]]
    expect(Option.isNone(arcOf(square, 0, O, 5))).toBe(true)
    expect(Option.isNone(arcOf(square, Math.PI, O, 5))).toBe(true)
  })

  test("is none when the circle misses the polygon", () => {
    expect(Option.isNone(arcOf(box(-1, 2), 0, O, 5))).toBe(true)
    expect(Option.isNone(arcOf(box(-1, 2), 0, O, 20))).toBe(true)
  })

  test("is none when the polygon lies wholly inside the circle's edge crossings", () => {
    // the circle passes left of the whole box: no edge is crossed
    expect(Option.isNone(arcOf([[11, -1], [12, -1], [12, 1], [11, 1]], 0, O, 10))).toBe(true)
  })

  test("a circle that only touches a corner region from outside gives no arc", () => {
    // tangent to the left edge x = 10: discriminant is zero, no crossing
    expect(Option.isNone(arcOf([[10, -1], [12, -1], [12, 1], [10, 1]], 0, O, 10))).toBe(true)
  })

  test("crossings beyond the ends of an edge do not count", () => {
    // the line of the bottom edge crosses the circle, the edge itself does not reach it
    const arc = arcOf([[9.5, -1], [9.6, -1], [9.6, 1], [9.5, 1]], 0, O, 10)
    expect(Option.isNone(arc)).toBe(true)
  })

  test("the stones of the watch both reach into the tip circle", () => {
    const e = Option.getOrThrow(arcOf(E.stoneE, E.aE, E.O, E.R))
    const x = Option.getOrThrow(arcOf(E.stoneX, E.aX, E.O, E.R))
    expect(e.hi).toBeGreaterThan(e.lo)
    expect(x.hi).toBeGreaterThan(x.lo)
    expect(Math.abs(e.hi - E.aE)).toBeLessThan(10 * DEG)
    expect(Math.abs(x.hi - E.aX)).toBeLessThan(10 * DEG)
  })
})

describe("settle", () => {
  const solve = settle(frame, stones)
  const tips = (psi: number) => Array.from({ length: E.teeth }, (_, j) => psi + j * E.pitch)
  const strictlyInside = (psi: number, phi: number) =>
    stones.some((stone, s) => {
      const arc = arcOf(stone.map((p) => rotAbout(p, E.P, phi)), s === 0 ? E.aE : E.aX, E.O, E.R)
      return Option.isSome(arc) && tips(psi).some((t) => {
        const w = arc.value.hi + ((((t - arc.value.hi + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) - Math.PI)
        return w < arc.value.hi - 1e-9 && w > arc.value.lo + 1e-9
      })
    })

  test("with the fork on the entry banking pin a tooth rests on the entry stone", () => {
    const psi = ok(solve(E.aE + 40 * DEG, E.phiMax))
    expect(psi).toBe(E.psi0)
    const arc = Option.getOrThrow(arcOf(E.stoneE.map((p) => rotAbout(p, E.P, E.phiMax)), E.aE, E.O, E.R))
    const nearest = Math.min(...tips(psi).map((t) => Math.abs(((t - arc.hi) % E.pitch + E.pitch) % E.pitch)))
    expect(Math.min(nearest, E.pitch - nearest)).toBeLessThan(1e-9)
  })

  test("a settled wheel stays where it is", () => {
    const psi = ok(solve(E.psi0, E.phiMax))
    expect(psi).toBeCloseTo(E.psi0, 12)
  })

  test("the wheel only ever runs toward smaller angles when nothing pushes it back", () => {
    const from = E.psi0 + 5 * DEG
    const psi = ok(solve(from, E.phiMax))
    expect(psi).toBeLessThanOrEqual(from)
    expect(from - psi).toBeLessThan(E.pitch)
  })

  test("no tooth tip is left inside a stone", () => {
    for (const phi of [E.phiMax, E.phiMax / 2, 0, -E.phiMax / 2, -E.phiMax]) {
      const psi = ok(solve(E.psi0, phi))
      expect(strictlyInside(psi, phi)).toBe(false)
    }
  })

  test("a stone swung into a tooth pushes the wheel back (recoil)", () => {
    // unlocking: as the entry stone starts to lift out, draw makes the wheel recoil
    const psi = ok(solve(E.psi0, E.phiMax * 0.8))
    expect(psi).toBeGreaterThan(E.psi0)
    expect(psi - E.psi0).toBeLessThan(1 * DEG)
  })

  test("fails with WheelFree when no stone is in the path of the teeth", () => {
    const away: Stones = [
      E.stoneE.map((p) => sub(p, mul(dir(E.aE), -20))),
      E.stoneX.map((p) => sub(p, mul(dir(E.aX), -20)))
    ]
    const r = settle(frame, away)(E.psi0, 0)
    expect(Result.isFailure(r)).toBe(true)
    if (Result.isFailure(r)) {
      expect(r.failure._tag).toBe("EscapementGeometryError")
      expect(r.failure.reason).toBe("WheelFree")
      expect(r.failure.message).toBe("escape wheel is free: bad escapement geometry")
    }
  })

  test("one stone alone still stops the wheel", () => {
    const entryOnly: Stones = [E.stoneE, E.stoneX.map((p) => sub(p, mul(dir(E.aX), -20)))]
    const r = settle(frame, entryOnly)(E.psi0, E.phiMax)
    expect(ok(r)).toBeCloseTo(E.psi0, 12)
  })
})

describe("sweep", () => {
  const sw = ok(sweep(frame, stones, 120))

  test("has one sample per fork position, both ways", () => {
    expect(sw.even.length).toBe(121)
    expect(sw.odd.length).toBe(121)
  })

  test("each beat lets the wheel through half a tooth (12°)", () => {
    expect(sw.even[120]).toBeCloseTo(12, 6)
    expect(sw.odd[120]).toBeCloseTo(12, 6)
  })

  test("two beats are one tooth: the wheel is back in an equivalent position", () => {
    expect((sw.psi0 - sw.psiEnd) / DEG).toBeCloseTo(24, 6)
  })

  test("starts at rest", () => {
    expect(sw.psi0).toBe(E.psi0)
    expect(sw.even[0]).toBe(0)
    expect(sw.odd[0]).toBeCloseTo(0, 9)
  })

  test("reports a free wheel as a failure, not an exception", () => {
    const away: Stones = [
      E.stoneE.map((p) => sub(p, mul(dir(E.aE), -20))),
      E.stoneX.map((p) => sub(p, mul(dir(E.aX), -20)))
    ]
    const r = sweep(frame, away, 10)
    expect(Result.isFailure(r) && r.failure.reason).toBe("WheelFree")
  })
})

describe("tables", () => {
  test("toBeats rescales so the table runs from exactly 0 to exactly 1", () => {
    const t = toBeats(Float64Array.of(1e-17, 3, 6, 11.999999))
    expect(t[0]).toBe(0)
    expect(t[1]).toBeCloseTo(3 / 11.999999, 12)
    expect(t[2]).toBeCloseTo(6 / 11.999999, 12)
    expect(t[3]).toBe(1)
    expect(t.length).toBe(4)
  })

  test("dropInfo finds the largest single jump", () => {
    expect(dropInfo(Float64Array.of(0, 0.1, 0.2, 0.7, 0.8, 1))).toEqual({ index: 3, jump: expect.closeTo(0.5, 12) })
  })

  test("dropInfo takes the first of equal jumps, and index 1 for a flat table", () => {
    expect(dropInfo(Float64Array.of(0, 0.5, 1)).index).toBe(1)
    expect(dropInfo(Float64Array.of(0, 0, 0))).toEqual({ index: 1, jump: 0 })
  })

  test("dropInfo ignores backward movement", () => {
    expect(dropInfo(Float64Array.of(0, -0.5, 0.1, 1)).index).toBe(3)
  })

  test("tableAt interpolates linearly between samples", () => {
    const tab = Float64Array.of(0, 10, 30)
    expect(tableAt(tab, 0, 2)).toBe(0)
    expect(tableAt(tab, 0.25, 2)).toBe(5)
    expect(tableAt(tab, 0.5, 2)).toBe(10)
    expect(tableAt(tab, 0.75, 2)).toBe(20)
    expect(tableAt(tab, 1, 2)).toBe(30)
  })

  test("tableAt clamps outside [0, 1]", () => {
    const tab = Float64Array.of(0, 10, 30)
    expect(tableAt(tab, -0.5, 2)).toBe(0)
    expect(tableAt(tab, 1.5, 2)).toBe(30)
  })
})

describe("buildEscapement", () => {
  test("lays out the fork and balance along the 222° line", () => {
    expect(E.gamma).toBe(222 * DEG)
    const toFork = sub(E.P, E.O)
    expect(Math.atan2(toFork[1], toFork[0])).toBeCloseTo(222 * DEG - 2 * Math.PI, 12)
    expect(Math.hypot(toFork[0], toFork[1])).toBeCloseTo(40 / Math.cos(30 * DEG), 12)
    const toBalance = sub(E.Bc, E.P)
    expect(Math.hypot(toBalance[0], toBalance[1])).toBeCloseTo(42, 12)
    expect(Math.atan2(toBalance[1], toBalance[0])).toBeCloseTo(222 * DEG - 2 * Math.PI, 12)
  })

  test("has the proportions of the design", () => {
    expect(E.teeth).toBe(15)
    expect(E.R).toBe(40)
    expect(E.Dfb).toBe(42)
    expect(E.pitch).toBeCloseTo(24 * DEG, 15)
    expect(E.phiMax).toBe(6 * DEG)
    expect(E.thetaL).toBe(26 * DEG)
    expect(E.aE).toBe(E.gamma + 30 * DEG)
    expect(E.aX).toBe(E.gamma - 30 * DEG)
    expect(E.w).toBeCloseTo(6.6, 12)
    expect(E.dA).toBeCloseTo(1.2, 12)
    expect(E.travel).toBeCloseTo(40 * Math.tan(30 * DEG) * 12 * DEG, 12)
    expect(E.H).toBeCloseTo(E.travel - 2.4 + 0.72, 12)
    expect(E.STEPS).toBe(STEPS)
    expect(STEPS).toBe(720)
  })

  test("the impulse pin leaves the fork slot exactly as the fork reaches the banking pin", () => {
    // at balance angle thetaL the pin is at fork angle phiMax
    const phi = Math.atan2(E.rp * Math.sin(E.thetaL), E.Dfb - E.rp * Math.cos(E.thetaL))
    expect(phi).toBeCloseTo(E.phiMax, 12)
    expect(E.rp).toBeCloseTo(8.284649669405914, 12)
  })

  test("the exit stone is calibrated: both half-steps are half a tooth", () => {
    expect(E.rawEven[STEPS]).toBeCloseTo(12, 9)
    expect(E.rawOdd[STEPS]).toBeCloseTo(12, 9)
    expect((E.psi0 - E.psiEnd) / DEG).toBeCloseTo(24, 9)
  })

  test("the beat tables run from 0 to 1 with a small recoil before the impulse", () => {
    for (const tab of [E.tabEven, E.tabOdd]) {
      expect(tab.length).toBe(STEPS + 1)
      expect(tab[0]).toBe(0)
      expect(tab[STEPS]).toBe(1)
      const min = Math.min(...tab)
      expect(min).toBeLessThan(0)
      expect(min).toBeGreaterThan(-0.05)
      expect(Math.max(...tab)).toBe(1)
    }
  })

  test("the drop is a jump of about a quarter beat, late in the fork's travel", () => {
    expect(E.dropEven).toEqual(dropInfo(E.tabEven))
    expect(E.dropOdd).toEqual(dropInfo(E.tabOdd))
    for (const drop of [E.dropEven, E.dropOdd]) {
      expect(drop.jump).toBeGreaterThan(0.15)
      expect(drop.jump).toBeLessThan(0.35)
      expect(drop.index).toBeGreaterThan(STEPS / 2)
    }
  })

  test("after the drop the wheel only moves forward, and is past 90% of the beat", () => {
    for (const [tab, drop] of [[E.tabEven, E.dropEven], [E.tabOdd, E.dropOdd]] as const) {
      expect(tab[drop.index]).toBeGreaterThanOrEqual(0.9)
      expect(tab[drop.index - 1]).toBeLessThan(0.9)
      for (let i = drop.index + 1; i <= STEPS; i++) expect(tab[i]).toBeGreaterThanOrEqual(tab[i - 1] - 1e-12)
    }
  })

  test("each stone is a quadrilateral, and its fork-frame copy has the pivot at the origin", () => {
    expect(E.stoneE.length).toBe(4)
    expect(E.stoneX.length).toBe(4)
    for (const [world, local] of [[E.stoneE, E.stoneELocal], [E.stoneX, E.stoneXLocal]] as const) {
      world.forEach((p, i) => {
        const back = rotAbout([local[i][0] + E.P[0], local[i][1] + E.P[1]], E.P, E.gamma)
        expect(back[0]).toBeCloseTo(p[0], 9)
        expect(back[1]).toBeCloseTo(p[1], 9)
      })
    }
  })

  test("the stones sit on opposite sides of the fork", () => {
    const side = (poly: ReadonlyArray<Vec2>) => Math.sign(poly.reduce((a, p) => a + p[1], 0))
    expect(side(E.stoneELocal)).toBe(-side(E.stoneXLocal))
  })

  test("moving the wheel moves the whole escapement with it", () => {
    const moved = ok(buildEscapement(15, [E.O[0] + 10, E.O[1] - 20]))
    expect(moved.P[0]).toBeCloseTo(E.P[0] + 10, 9)
    expect(moved.P[1]).toBeCloseTo(E.P[1] - 20, 9)
    expect(moved.Bc[0]).toBeCloseTo(E.Bc[0] + 10, 9)
    expect(moved.rawEven[STEPS]).toBeCloseTo(12, 6)
    expect(moved.stoneELocal[0][0]).toBeCloseTo(E.stoneELocal[0][0], 6)
  })

  test.each([4, 14, 16])("a %d-tooth wheel the stones do not fit cannot be calibrated", (teeth) => {
    // the stones are placed 2½ teeth of a 15-tooth wheel apart
    const r = buildEscapement(teeth, [0, 0])
    expect(Result.isFailure(r)).toBe(true)
    if (Result.isFailure(r)) {
      expect(r.failure._tag).toBe("EscapementGeometryError")
      expect(r.failure.reason).toBe("CannotCalibrate")
      expect(r.failure.message).toBe("cannot calibrate exit stone")
    }
  })

  test("a one-tooth wheel is never held: the failure of the solver is passed on", () => {
    const r = buildEscapement(1, [0, 0])
    expect(Result.isFailure(r) && r.failure.reason).toBe("WheelFree")
  })
})
