import { describe, expect, test } from "vitest"
import { circleD, gearOutline, pt, spiral, windows, xy } from "../../src/shapes.ts"

/** All coordinate pairs in a path, in order. */
const points = (d: string): Array<[number, number]> =>
  Array.from(d.matchAll(/(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/g), (m) => [Number(m[1]), Number(m[2])])
const radius = ([x, y]: [number, number]) => Math.hypot(x, y)

describe("xy and pt", () => {
  test("xy is polar to x,y text with y down", () => {
    expect(xy(10, 0)).toBe("10,0")
    expect(xy(10, Math.PI / 2)).toBe("0,10")
    expect(xy(10, Math.PI)).toBe("-10,0")
    expect(xy(2, Math.PI / 6)).toBe("1.732,1")
  })

  test("pt formats a point", () => {
    expect(pt([1.23456, -7])).toBe("1.235,-7")
  })
})

describe("gearOutline", () => {
  const d = gearOutline(12, 2)

  test("is one closed path with one tooth per segment", () => {
    expect(d.startsWith("M")).toBe(true)
    expect(d.endsWith("Z")).toBe(true)
    expect(d.match(/M/g)).toHaveLength(1)
    expect(d.match(/Q/g)).toHaveLength(12)
    expect(d.match(/A/g)).toHaveLength(12)
    // four lines within each tooth, and one joining each tooth to the one before
    expect(d.match(/L/g)).toHaveLength(12 * 4 + 11)
  })

  test("teeth run from the root circle to just past the tip circle", () => {
    const rp = 12
    const radii = points(d).map(radius)
    expect(Math.min(...radii)).toBeCloseTo(rp - 1.2 * 2, 2)
    expect(Math.max(...radii)).toBeCloseTo(rp + 0.95 * 2 + 0.3 * 2, 2)
  })

  test("a tooth is centred on angle 0: the control point of the first tip is on the x axis", () => {
    const q = /Q(-?[\d.]+),(-?[\d.]+)/.exec(d)!
    expect(Number(q[1])).toBeCloseTo(12 + 1.9 + 0.6, 3)
    expect(Number(q[2])).toBe(0)
  })

  test("the first tooth is symmetric about the x axis", () => {
    const p = points(d)
    // root, pitch, tip | control | tip, pitch, root
    expect(p[0][0]).toBeCloseTo(p[6][0], 3)
    expect(p[0][1]).toBeCloseTo(-p[6][1], 3)
    expect(p[1][0]).toBeCloseTo(p[5][0], 3)
    expect(p[1][1]).toBeCloseTo(-p[5][1], 3)
    expect(p[2][1]).toBeCloseTo(-p[4][1], 3)
    expect(radius(p[1])).toBeCloseTo(12, 2)
    expect(radius(p[5])).toBeCloseTo(12, 2)
  })

  test("the root arc has the root radius and sweeps clockwise to the next tooth", () => {
    expect(d).toContain("A9.6 9.6 0 0 1 ")
    const p = points(d)
    // 8 points per tooth: 7 on the tooth, then the end of the root arc
    const end = p[8 - 1]
    expect(radius(end)).toBeCloseTo(9.6, 2)
    expect(Math.atan2(end[1], end[0])).toBeCloseTo(0.7 * 2 * Math.PI / 12, 2)
  })

  test("scales with the module", () => {
    const big = points(gearOutline(12, 4)).map(radius)
    const small = points(d).map(radius)
    expect(Math.max(...big)).toBeCloseTo(2 * Math.max(...small), 2)
  })

  test("the pitch radius is m·N/2", () => {
    const p = points(gearOutline(40, 2.4))
    expect(radius(p[1])).toBeCloseTo(48, 2)
  })
})

describe("windows", () => {
  const d = windows(10, 20, 4, 2, 0)

  test("makes one closed sub-path per window", () => {
    expect(d.match(/M/g)).toHaveLength(4)
    expect(d.match(/Z/g)).toHaveLength(4)
    expect(d.match(/A/g)).toHaveLength(8)
  })

  test("each window lies between the two radii", () => {
    for (const r of points(d).map(radius)) {
      expect(r).toBeGreaterThan(10 - 0.01)
      expect(r).toBeLessThan(20 + 0.01)
    }
  })

  test("outer arcs run clockwise, inner arcs back anticlockwise", () => {
    expect(d).toContain("A20 20 0 0 1 ")
    expect(d).toContain("A10 10 0 0 0 ")
  })

  test("leaves a spoke of half-width sw on each side of every window", () => {
    const p = points(d)
    // first window: outer start, outer end, inner end, inner start
    expect(p[0][1]).toBeCloseTo(2, 2)
    expect(radius(p[0])).toBeCloseTo(20, 2)
    expect(p[1][0]).toBeCloseTo(2, 2)
    expect(radius(p[1])).toBeCloseTo(20, 2)
    expect(p[2][0]).toBeCloseTo(2, 2)
    expect(radius(p[2])).toBeCloseTo(10, 2)
    expect(p[3][1]).toBeCloseTo(2, 2)
    expect(radius(p[3])).toBeCloseTo(10, 2)
  })

  test("a0 turns the whole pattern, and defaults to 0", () => {
    expect(windows(10, 20, 4, 2)).toBe(d)
    const turned = points(windows(10, 20, 4, 2, Math.PI / 2))
    const plain = points(d)
    expect(turned[0][0]).toBeCloseTo(-plain[0][1], 2)
    expect(turned[0][1]).toBeCloseTo(plain[0][0], 2)
  })

  test("no windows, no path", () => {
    expect(windows(10, 20, 0, 2, 0)).toBe("")
  })
})

describe("circleD", () => {
  test("is two half-circle arcs, closed", () => {
    expect(circleD(48)).toBe("M48,0A48 48 0 1 0 -48,0A48 48 0 1 0 48,0Z")
    expect(circleD(1.23456)).toBe("M1.235,0A1.235 1.235 0 1 0 -1.235,0A1.235 1.235 0 1 0 1.235,0Z")
  })
})

describe("spiral", () => {
  test("is a polyline through n + 1 points from s = 0 to s = 1", () => {
    const seen: Array<number> = []
    const d = spiral(4, (s) => {
      seen.push(s)
      return [10 * s, 0]
    })
    expect(seen).toEqual([0, 0.25, 0.5, 0.75, 1])
    expect(d).toBe("M0,0L2.5,0L5,0L7.5,0L10,0")
  })

  test("takes radius then angle", () => {
    expect(spiral(1, (s) => [10, s * Math.PI / 2])).toBe("M10,0L0,10")
  })
})
