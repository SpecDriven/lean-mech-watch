/** Properties of the SVG path data: every outline is well-formed and stays where the gear is. */
import * as gs from "@hegeldev/hegel/generators"
import { describe, expect, test } from "vitest"
import { f } from "../../src/format.ts"
import { circleD, gearOutline, pt, spiral, windows, xy } from "../../src/shapes.ts"
import { property } from "../support/property.ts"

const NUMBER = "-?\\d+(?:\\.\\d+)?"
/** Every `x,y` pair in a path. */
const pairs = (d: string): Array<[number, number]> =>
  Array.from(d.matchAll(new RegExp(`(${NUMBER}),(${NUMBER})`, "g")), (m) => [Number(m[1]), Number(m[2])])
const radius = (p: readonly [number, number]) => Math.hypot(p[0], p[1])
const count = (d: string, command: string) => d.split(command).length - 1
/** Rounding each coordinate to a thousandth moves a point by at most this. */
const ROUNDING = 0.0005 * Math.SQRT2 + 1e-9

const teeth = gs.integers({ minValue: 3, maxValue: 200 })
const modules = gs.floats({ minValue: 0.05, maxValue: 5 })
const angles = gs.floats({ minValue: -20, maxValue: 20 })
const radii = gs.floats({ minValue: 0, maxValue: 500 })

describe("xy and pt", () => {
  test("xy is the point at that radius and angle, to a thousandth", () =>
    property((tc) => {
      const r = tc.draw(radii, "r")
      const a = tc.draw(angles, "a")
      const [p] = pairs(xy(r, a))
      expect(Math.hypot(p[0] - r * Math.cos(a), p[1] - r * Math.sin(a))).toBeLessThanOrEqual(ROUNDING)
    }))

  test("pt writes a point as its two formatted coordinates", () =>
    property((tc) => {
      const x = tc.draw(gs.floats({ minValue: -1000, maxValue: 1000 }), "x")
      const y = tc.draw(gs.floats({ minValue: -1000, maxValue: 1000 }), "y")
      expect(pt([x, y])).toBe(f(x) + "," + f(y))
    }))
})

describe("gearOutline", () => {
  test("is one closed path with one tip curve and one root arc per tooth", () =>
    property((tc) => {
      const N = tc.draw(teeth, "N")
      const d = gearOutline(N, tc.draw(modules, "m"))
      expect(d).toMatch(/^M[^M]*Z$/)
      expect(count(d, "Q")).toBe(N)
      expect(count(d, "A")).toBe(N)
      expect(count(d, "L")).toBe(N * 5 - 1)
      expect(d).not.toMatch(/NaN|Infinity|e[+-]?\d/)
    }))

  test("stays between the root circle and just outside the tip circle", () =>
    property((tc) => {
      const N = tc.draw(teeth, "N")
      const m = tc.draw(modules, "m")
      const rp = m * N / 2
      // the arc command's own radius pair is "rr rr", not a point, so it is not among the pairs
      for (const p of pairs(gearOutline(N, m))) {
        expect(radius(p)).toBeGreaterThanOrEqual(rp - 1.2 * m - ROUNDING)
        expect(radius(p)).toBeLessThanOrEqual(rp + 1.25 * m + ROUNDING)
      }
    }))

  test("has a tooth centred on angle 0: the first tip curve is steered through the x axis", () =>
    property((tc) => {
      const N = tc.draw(teeth, "N")
      const m = tc.draw(modules, "m")
      const control = pairs(gearOutline(N, m).split("Q")[1])[0]
      expect(Math.abs(control[1])).toBeLessThanOrEqual(ROUNDING)
      expect(Math.abs(control[0] - (m * N / 2 + 1.25 * m))).toBeLessThanOrEqual(ROUNDING)
    }))

  test("a pitch point of every tooth is on the pitch circle", () =>
    property((tc) => {
      const N = tc.draw(teeth, "N")
      const m = tc.draw(modules, "m")
      const onPitch = pairs(gearOutline(N, m)).filter((p) => Math.abs(radius(p) - m * N / 2) <= ROUNDING)
      expect(onPitch.length).toBeGreaterThanOrEqual(2 * N)
    }))
})

describe("windows", () => {
  /** Spokes narrower than the hub they leave: the only windows that can be cut. */
  const drawWindows = (tc: Parameters<Parameters<typeof property>[0]>[0]) => {
    const rIn = tc.draw(gs.floats({ minValue: 1, maxValue: 100 }), "rIn")
    const rOut = rIn + tc.draw(gs.floats({ minValue: 0.5, maxValue: 100 }), "rim")
    const S = tc.draw(gs.integers({ minValue: 2, maxValue: 12 }), "S")
    // narrow enough that a window is left between two spokes on the hub circle
    const sw = rIn * Math.sin(Math.PI / S) * tc.draw(gs.floats({ minValue: 0.01, maxValue: 0.95 }), "spoke")
    return { rIn, rOut, S, sw, a0: tc.draw(angles, "a0") }
  }

  test("cuts one closed window per spoke", () =>
    property((tc) => {
      const { rIn, rOut, S, sw, a0 } = drawWindows(tc)
      const d = windows(rIn, rOut, S, sw, a0)
      expect(count(d, "M")).toBe(S)
      expect(count(d, "Z")).toBe(S)
      expect(count(d, "A")).toBe(2 * S)
      expect(d).not.toMatch(/NaN|Infinity/)
    }))

  test("every corner of a window is on the hub circle or the rim circle", () =>
    property((tc) => {
      const { rIn, rOut, S, sw, a0 } = drawWindows(tc)
      const corners = pairs(windows(rIn, rOut, S, sw, a0))
      expect(corners.length).toBe(4 * S)
      for (const p of corners) {
        expect(Math.min(Math.abs(radius(p) - rIn), Math.abs(radius(p) - rOut))).toBeLessThanOrEqual(ROUNDING)
      }
    }))

  test("leaves a spoke of the asked half-width between neighbouring windows", () =>
    property((tc) => {
      const { rIn, rOut, S, sw } = drawWindows(tc)
      // first window starts at angle 0: its first corner is on the rim, sw above the spoke's centre line
      const first = pairs(windows(rIn, rOut, S, sw))[0]
      expect(Math.abs(first[1] - sw)).toBeLessThanOrEqual(ROUNDING)
    }))

  test("with no starting angle given, the first spoke is along the x axis", () =>
    property((tc) => {
      const { rIn, rOut, S, sw } = drawWindows(tc)
      expect(windows(rIn, rOut, S, sw)).toBe(windows(rIn, rOut, S, sw, 0))
    }))
})

describe("circleD", () => {
  test("is two half-circle arcs of that radius through (r, 0) and (−r, 0), closed", () =>
    property((tc) => {
      const r = tc.draw(radii, "r")
      const R = f(r)
      expect(circleD(r)).toBe(`M${R},0A${R} ${R} 0 1 0 ${f(-r)},0A${R} ${R} 0 1 0 ${R},0Z`)
    }))
})

describe("spiral", () => {
  test("is a polyline through fn(0), fn(1/n) … fn(1)", () =>
    property((tc) => {
      const n = tc.draw(gs.integers({ minValue: 1, maxValue: 60 }), "n")
      const r0 = tc.draw(radii, "r0")
      const growth = tc.draw(gs.floats({ minValue: -100, maxValue: 100 }), "growth")
      const turns = tc.draw(gs.floats({ minValue: -10, maxValue: 10 }), "turns")
      const fn = (s: number) => [r0 + growth * s, turns * 2 * Math.PI * s] as const
      const d = spiral(n, fn)
      const expected = Array.from({ length: n + 1 }, (_, i) => xy(...fn(i / n)))
      expect(d).toBe("M" + expected.join("L"))
    }))

  test("asks for the curve only at the n + 1 sample points, ends included", () =>
    property((tc) => {
      const n = tc.draw(gs.integers({ minValue: 1, maxValue: 60 }), "n")
      const asked: Array<number> = []
      spiral(n, (s) => {
        asked.push(s)
        return [1, s]
      })
      expect(asked).toEqual(Array.from({ length: n + 1 }, (_, i) => i / n))
      expect(asked[0]).toBe(0)
      expect(asked[n]).toBe(1)
    }))
})
