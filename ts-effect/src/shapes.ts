/** SVG path data for the line drawing. Tooth outlines are schematic. */
import { f } from "./format.ts"
import type { Vec2 } from "./geometry.ts"

/** The point at radius `r` and angle `a` (radians), as `x,y`. */
export const xy = (r: number, a: number): string => f(r * Math.cos(a)) + "," + f(r * Math.sin(a))

export const pt = (p: Vec2): string => f(p[0]) + "," + f(p[1])

/** Outline of a gear with `N >= 1` teeth of module `m`, one tooth centred on angle 0. */
export const gearOutline = (N: number, m: number): string => {
  const rp = m * N / 2
  const ra = rp + 0.95 * m
  const rr = rp - 1.2 * m
  const p = 2 * Math.PI / N
  let d = ""
  for (let i = 0; i < N; i++) {
    const c = i * p
    d += (i ? "L" : "M") + xy(rr, c - 0.30 * p) + "L" + xy(rp, c - 0.25 * p) + "L" + xy(ra - 0.15 * m, c - 0.11 * p) +
      "Q" + xy(ra + 0.3 * m, c) + " " + xy(ra - 0.15 * m, c + 0.11 * p) + "L" + xy(rp, c + 0.25 * p) + "L" +
      xy(rr, c + 0.30 * p) + "A" + f(rr) + " " + f(rr) + " 0 0 1 " + xy(rr, c + 0.70 * p)
  }
  return d + "Z"
}

/**
 * `S >= 2` windows between radii `rIn` and `rOut`, leaving spokes of half-width `sw` (less than `rIn`, or
 * there is no window to cut); the first starts at `a0`.
 */
export const windows = (rIn: number, rOut: number, S: number, sw: number, a0 = 0): string => {
  let d = ""
  for (let i = 0; i < S; i++) {
    const c0 = a0 + i * 2 * Math.PI / S
    const c1 = c0 + 2 * Math.PI / S
    const dO = Math.asin(sw / rOut)
    const dI = Math.asin(sw / rIn)
    d += "M" + xy(rOut, c0 + dO) + "A" + f(rOut) + " " + f(rOut) + " 0 0 1 " + xy(rOut, c1 - dO) +
      "L" + xy(rIn, c1 - dI) + "A" + f(rIn) + " " + f(rIn) + " 0 0 0 " + xy(rIn, c0 + dI) + "Z"
  }
  return d
}

/** A full circle of radius `r` as a closed path (so it can be combined with windows under `evenodd`). */
export const circleD = (r: number): string =>
  "M" + f(r) + ",0A" + f(r) + " " + f(r) + " 0 1 0 " + f(-r) + ",0A" + f(r) + " " + f(r) + " 0 1 0 " + f(r) + ",0Z"

/** A polyline through `n + 1` points `fn(i/n) = [radius, angle]`, for `n >= 1`. */
export const spiral = (n: number, fn: (s: number) => readonly [radius: number, angle: number]): string => {
  let d = ""
  for (let i = 0; i <= n; i++) {
    const q = fn(i / n)
    d += (i ? "L" : "M") + xy(q[0], q[1])
  }
  return d
}
