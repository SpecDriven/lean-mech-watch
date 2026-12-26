import { describe, expect, test } from "vitest"
import { add, DEG, dir, inConvex, mod, mul, rotAbout, sub, type Vec2, wrapNear } from "../../src/geometry.ts"

const close = (p: Vec2, q: Vec2) => {
  expect(p[0]).toBeCloseTo(q[0], 12)
  expect(p[1]).toBeCloseTo(q[1], 12)
}

describe("vectors", () => {
  test("DEG converts degrees to radians", () => {
    expect(180 * DEG).toBe(Math.PI)
  })

  test("dir points along the angle; y is down so 90° is +y", () => {
    close(dir(0), [1, 0])
    close(dir(90 * DEG), [0, 1])
    close(dir(180 * DEG), [-1, 0])
  })

  test("add, sub and mul are componentwise", () => {
    expect(add([1, 2], [10, 20])).toEqual([11, 22])
    expect(sub([1, 2], [10, 20])).toEqual([-9, -18])
    expect(mul([1, -2], 3)).toEqual([3, -6])
  })

  test("rotAbout turns a point about a centre", () => {
    close(rotAbout([2, 1], [1, 1], 90 * DEG), [1, 2])
    close(rotAbout([2, 1], [1, 1], 180 * DEG), [0, 1])
    close(rotAbout([3, 5], [3, 5], 1.234), [3, 5])
  })
})

describe("mod", () => {
  test("agrees with % for non-negative arguments", () => {
    expect(mod(7, 3)).toBe(1)
    expect(mod(6, 3)).toBe(0)
  })

  test("is non-negative for a negative argument", () => {
    expect(mod(-1, 3)).toBe(2)
    expect(mod(-7200, 216000)).toBe(208800)
    expect(mod(-3, 3)).toBe(0)
  })

  test("takes the sign of a negative modulus", () => {
    expect(mod(1, -3)).toBe(-2)
  })
})

describe("wrapNear", () => {
  test("leaves an angle already within half a turn alone", () => {
    expect(wrapNear(1, 1.5)).toBeCloseTo(1, 12)
  })

  test("removes whole turns", () => {
    expect(wrapNear(1 + 4 * Math.PI, 1.5)).toBeCloseTo(1, 12)
    expect(wrapNear(1 - 6 * Math.PI, 1.5)).toBeCloseTo(1, 12)
  })

  test("the window is half open: centre − π is in, centre + π wraps to it", () => {
    expect(wrapNear(-Math.PI, 0)).toBe(-Math.PI)
    expect(wrapNear(Math.PI, 0)).toBe(-Math.PI)
  })
})

describe("inConvex", () => {
  const square: ReadonlyArray<Vec2> = [[0, 0], [2, 0], [2, 2], [0, 2]]

  test("a point inside is in", () => {
    expect(inConvex([1, 1], square)).toBe(true)
  })

  test("a point outside any one edge is out", () => {
    expect(inConvex([3, 1], square)).toBe(false)
    expect(inConvex([-1, 1], square)).toBe(false)
    expect(inConvex([1, 3], square)).toBe(false)
    expect(inConvex([1, -1], square)).toBe(false)
  })

  test("the boundary counts as inside", () => {
    expect(inConvex([2, 1], square)).toBe(true)
    expect(inConvex([0, 0], square)).toBe(true)
  })

  test("winding direction does not matter", () => {
    const reversed = [...square].reverse()
    expect(inConvex([1, 1], reversed)).toBe(true)
    expect(inConvex([3, 1], reversed)).toBe(false)
  })

  test("a point just outside is out, just inside is in (the edge tolerance is tiny)", () => {
    expect(inConvex([2 + 1e-9, 1], square)).toBe(false)
    expect(inConvex([2 - 1e-9, 1], square)).toBe(true)
  })

  test("the first edge that decides fixes the side", () => {
    // on the line of the first edge but beyond the far side
    expect(inConvex([1, 0], [[0, 0], [2, 0], [1, -5]])).toBe(true)
    expect(inConvex([5, 0], [[0, 0], [2, 0], [1, -5]])).toBe(false)
  })
})
