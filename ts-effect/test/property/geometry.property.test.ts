/** Properties of the plane geometry: modulo, angle wrapping, rotation and point-in-polygon. */
import * as gs from "@hegeldev/hegel/generators"
import type { TestCase } from "@hegeldev/hegel"
import { describe, expect, test } from "vitest"
import { add, dir, inConvex, mod, mul, rotAbout, sub, type Vec2, wrapNear } from "../../src/geometry.ts"
import { emod } from "../../src/lean.ts"
import { property } from "../support/property.ts"

const coords = gs.floats({ minValue: -1000, maxValue: 1000 })
const points: gs.PrintableGenerator<Vec2> = gs.tuples(coords, coords)
const angles = gs.floats({ minValue: -50, maxValue: 50 })
const dist = (p: Vec2, q: Vec2) => Math.hypot(p[0] - q[0], p[1] - q[1])

describe("mod", () => {
  test("is Lean's Int.emod on integers with a positive modulus", () =>
    property((tc) => {
      const x = tc.draw(gs.integers({ minValue: -(2 ** 50), maxValue: 2 ** 50 }), "x")
      const m = tc.draw(gs.integers({ minValue: 1, maxValue: 2 ** 31 }), "m")
      expect(mod(x, m)).toBe(Number(emod(BigInt(x), BigInt(m))))
    }))

  test("lands in [0, m) for any finite number and positive modulus", () =>
    property((tc) => {
      const x = tc.draw(gs.floats({ allowNan: false, allowInfinity: false }), "x")
      const m = tc.draw(gs.floats({ minValue: 1e-6, maxValue: 1e9 }), "m")
      const r = mod(x, m)
      expect(r).toBeGreaterThanOrEqual(0)
      expect(r).toBeLessThan(m)
    }))

  test("has the sign of a negative modulus", () =>
    property((tc) => {
      const x = tc.draw(gs.integers({ minValue: -(2 ** 40), maxValue: 2 ** 40 }), "x")
      const m = tc.draw(gs.integers({ minValue: 1, maxValue: 2 ** 20 }), "m")
      expect(mod(x, -m) + 0).toBe(-mod(-x, m) + 0)
    }))

  test("leaves a whole number already in range alone", () =>
    property((tc) => {
      const m = tc.draw(gs.integers({ minValue: 1, maxValue: 2 ** 31 }), "m")
      const r = mod(tc.draw(gs.integers({ minValue: -(2 ** 50), maxValue: 2 ** 50 }), "x"), m)
      expect(mod(r, m)).toBe(r)
    }))

  test("leaves any number already in range where it is on the circle, to the last bits", () =>
    property((tc) => {
      const m = tc.draw(gs.floats({ minValue: 1e-6, maxValue: 1e9 }), "m")
      const r = mod(tc.draw(gs.floats({ minValue: -1e12, maxValue: 1e12 }), "x"), m)
      // (r + m) is rounded once more, so the answer may move by an ulp of 2m, also across the seam at m
      const moved = Math.abs(mod(r, m) - r)
      expect(Math.min(moved, m - moved)).toBeLessThanOrEqual(m * 2 ** -51)
    }))

  test("does not see whole turns", () =>
    property((tc) => {
      const x = tc.draw(gs.integers({ minValue: -(2 ** 40), maxValue: 2 ** 40 }), "x")
      const m = tc.draw(gs.integers({ minValue: 1, maxValue: 2 ** 20 }), "m")
      const k = tc.draw(gs.integers({ minValue: -1000, maxValue: 1000 }), "k")
      expect(mod(x + k * m, m)).toBe(mod(x, m))
    }))
})

describe("wrapNear", () => {
  test("lands within half a turn of the centre", () =>
    property((tc) => {
      const a = tc.draw(angles, "a")
      const centre = tc.draw(angles, "centre")
      const w = wrapNear(a, centre)
      expect(w).toBeGreaterThanOrEqual(centre - Math.PI - 1e-12)
      expect(w).toBeLessThanOrEqual(centre + Math.PI + 1e-12)
    }))

  test("moves the angle by whole turns only", () =>
    property((tc) => {
      const a = tc.draw(angles, "a")
      const turns = (wrapNear(a, tc.draw(angles, "centre")) - a) / (2 * Math.PI)
      expect(Math.abs(turns - Math.round(turns))).toBeLessThan(1e-12)
    }))

  test("leaves an angle that is already near the centre where it is", () =>
    property((tc) => {
      const centre = tc.draw(angles, "centre")
      const a = centre + tc.draw(gs.floats({ minValue: -3.14, maxValue: 3.14 }), "offset")
      expect(Math.abs(wrapNear(a, centre) - a)).toBeLessThan(1e-12)
    }))
})

describe("rotAbout", () => {
  test("keeps the distance from the centre", () =>
    property((tc) => {
      const p = tc.draw(points, "p")
      const c = tc.draw(points, "c")
      expect(Math.abs(dist(rotAbout(p, c, tc.draw(angles, "a")), c) - dist(p, c))).toBeLessThan(1e-9)
    }))

  test("is undone by the opposite rotation", () =>
    property((tc) => {
      const p = tc.draw(points, "p")
      const c = tc.draw(points, "c")
      const a = tc.draw(angles, "a")
      expect(dist(rotAbout(rotAbout(p, c, a), c, -a), p)).toBeLessThan(1e-9)
    }))

  test("two rotations are one rotation by the sum", () =>
    property((tc) => {
      const p = tc.draw(points, "p")
      const c = tc.draw(points, "c")
      const a = tc.draw(angles, "a")
      const b = tc.draw(angles, "b")
      expect(dist(rotAbout(rotAbout(p, c, a), c, b), rotAbout(p, c, a + b))).toBeLessThan(1e-9)
    }))

  test("turns a direction by the angle: positive is clockwise on a screen with y down", () =>
    property((tc) => {
      const c = tc.draw(points, "c")
      const from = tc.draw(angles, "from")
      const a = tc.draw(angles, "a")
      const r = tc.draw(gs.floats({ minValue: 0, maxValue: 1000 }), "r")
      expect(dist(rotAbout(add(c, mul(dir(from), r)), c, a), add(c, mul(dir(from + a), r)))).toBeLessThan(1e-9)
    }))

  test("leaves the centre where it is", () =>
    property((tc) => {
      const c = tc.draw(points, "c")
      expect(dist(rotAbout(c, c, tc.draw(angles, "a")), c)).toBe(0)
    }))
})

describe("vectors", () => {
  // on a grid of whole numbers every sum is exact
  const whole = gs.integers({ minValue: -1_000_000, maxValue: 1_000_000 })
  const wholePoints = gs.tuples(whole, whole) as gs.PrintableGenerator<[number, number]>

  test("sub undoes add", () =>
    property((tc) => {
      const p = tc.draw(wholePoints, "p")
      const q = tc.draw(wholePoints, "q")
      expect(sub(add(p, q), q)).toEqual(p)
    }))

  test("add does not care about order", () =>
    property((tc) => {
      const p = tc.draw(wholePoints, "p")
      const q = tc.draw(wholePoints, "q")
      expect(add(p, q)).toEqual(add(q, p))
    }))

  test("mul by a whole number is repeated add", () =>
    property((tc) => {
      const p = tc.draw(wholePoints, "p")
      const k = tc.draw(gs.integers({ minValue: 0, maxValue: 20 }), "k")
      let sum: Vec2 = [0, 0]
      for (let i = 0; i < k; i++) sum = add(sum, p)
      // + 0: nought times a negative number is negative zero, which is the same point
      expect(mul(p, k).map((x) => x + 0)).toEqual(sum)
    }))

  test("dir is a unit vector", () =>
    property((tc) => {
      const d = dir(tc.draw(angles, "a"))
      expect(Math.abs(Math.hypot(d[0], d[1]) - 1)).toBeLessThan(1e-12)
    }))
})

/**
 * Polygons on an integer grid, so that every cross product is exact and the
 * oracle below can be trusted to the last bit.
 */
const grid = gs.integers({ minValue: -1000, maxValue: 1000 })
const gridPoints = gs.tuples(grid, grid) as gs.PrintableGenerator<[number, number]>
const cross = (o: Vec2, a: Vec2, b: Vec2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])

/** Convex hull (Andrew's monotone chain), collinear points dropped. */
const hull = (pts: ReadonlyArray<Vec2>): Array<Vec2> => {
  const sorted = [...pts].sort((p, q) => p[0] - q[0] || p[1] - q[1])
  const half = (input: ReadonlyArray<Vec2>) => {
    const out: Array<Vec2> = []
    for (const p of input) {
      while (out.length >= 2 && cross(out[out.length - 2], out[out.length - 1], p) <= 0) out.pop()
      out.push(p)
    }
    out.pop()
    return out
  }
  return [...half(sorted), ...half([...sorted].reverse())]
}

const key = (poly: ReadonlyArray<Vec2>) => poly.map((p) => p.join(",")).sort().join(" ")

/** A convex polygon with at least three corners, and the points it was built from. */
const drawConvex = (tc: TestCase) => {
  const cloud = tc.draw(gs.arrays(gridPoints, { minSize: 3, maxSize: 12 }), "cloud")
  const poly = hull(cloud)
  tc.assume(poly.length >= 3)
  return { cloud, poly }
}

describe("inConvex", () => {
  test("a polygon contains every point of the cloud it is the hull of", () =>
    property((tc) => {
      const { cloud, poly } = drawConvex(tc)
      for (const p of cloud) expect(inConvex(p, poly), p.join(",")).toBe(true)
    }))

  test("a point is inside exactly when adding it to the cloud leaves the hull unchanged", () =>
    property((tc) => {
      const { cloud, poly } = drawConvex(tc)
      // near the polygon as often as far from it: a corner or a cloud point, nudged
      const p = tc.draw(
        gs.oneOf(
          gridPoints,
          gs.tuples(gs.sampledFrom(cloud), gs.integers({ minValue: -2, maxValue: 2 }), gs.integers({ minValue: -2, maxValue: 2 }))
            .map(([q, dx, dy]): [number, number] => [q[0] + dx, q[1] + dy])
        ),
        "p"
      )
      expect(inConvex(p, poly)).toBe(key(hull([...cloud, p])) === key(poly))
    }))

  /** A point on the grid, as often next to the polygon as anywhere. */
  const drawProbe = (tc: TestCase, cloud: ReadonlyArray<Vec2>): Vec2 =>
    tc.draw(
      gs.oneOf(
        gridPoints,
        gs.tuples(gs.sampledFrom(cloud), gs.integers({ minValue: -2, maxValue: 2 }), gs.integers({ minValue: -2, maxValue: 2 }))
          .map(([q, dx, dy]): [number, number] => [q[0] + dx, q[1] + dy])
      ),
      "p"
    )

  test("does not care which way round the corners are listed", () =>
    property((tc) => {
      const { cloud, poly } = drawConvex(tc)
      const p = drawProbe(tc, cloud)
      expect(inConvex(p, [...poly].reverse())).toBe(inConvex(p, poly))
    }))

  test("does not care at which corner the list starts", () =>
    property((tc) => {
      const { cloud, poly } = drawConvex(tc)
      const p = drawProbe(tc, cloud)
      const k = tc.draw(gs.integers({ minValue: 0, maxValue: poly.length - 1 }), "start")
      expect(inConvex(p, [...poly.slice(k), ...poly.slice(0, k)])).toBe(inConvex(p, poly))
    }))

  test("moves with the polygon", () =>
    property((tc) => {
      const { cloud, poly } = drawConvex(tc)
      const p = drawProbe(tc, cloud)
      const shift = tc.draw(gridPoints, "shift")
      expect(inConvex(add(p, shift), poly.map((q) => add(q, shift)))).toBe(inConvex(p, poly))
    }))

  test("anything between two points inside is inside", () =>
    property((tc) => {
      const { cloud, poly } = drawConvex(tc)
      const a = tc.draw(gs.sampledFrom(cloud), "a")
      const b = tc.draw(gs.sampledFrom(cloud), "b")
      // the midpoint of the doubled figure stays on the grid
      const doubled = poly.map((q) => mul(q, 2))
      expect(inConvex(add(a, b), doubled)).toBe(true)
    }))
})
