/**
 * Plane geometry used by the drawing and the escapement solver.
 * Screen convention: y points down, positive rotation is clockwise.
 */

export type Vec2 = readonly [number, number]

export const DEG = Math.PI / 180

/** Unit vector at angle `a` (radians). */
export const dir = (a: number): Vec2 => [Math.cos(a), Math.sin(a)]
export const add = (p: Vec2, q: Vec2): Vec2 => [p[0] + q[0], p[1] + q[1]]
export const sub = (p: Vec2, q: Vec2): Vec2 => [p[0] - q[0], p[1] - q[1]]
export const mul = (p: Vec2, s: number): Vec2 => [p[0] * s, p[1] * s]

/** `p` rotated by `a` radians about `c`. */
export const rotAbout = (p: Vec2, c: Vec2, a: number): Vec2 => {
  const x = p[0] - c[0]
  const y = p[1] - c[1]
  const cs = Math.cos(a)
  const sn = Math.sin(a)
  return [c[0] + x * cs - y * sn, c[1] + x * sn + y * cs]
}

/** Mathematical modulo: the result has the sign of `m` (in `[0, m)` for positive `m`). */
export const mod = (x: number, m: number): number => ((x % m) + m) % m

/** `a` moved by whole turns into `[centre − π, centre + π)`. */
export const wrapNear = (a: number, centre: number): number =>
  centre + (mod(a - centre + Math.PI, 2 * Math.PI) - Math.PI)

/**
 * Is `p` inside (or on the boundary of) the convex polygon `poly`: at least three corners, not all in line?
 * Works for either winding. A point counts as on an edge line when its cross product with the edge is
 * below 1e-12, which at the size of a pallet stone means on it to the last bits, no more.
 */
export const inConvex = (p: Vec2, poly: ReadonlyArray<Vec2>): boolean => {
  let sign = 0
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]
    const b = poly[(i + 1) % poly.length]
    const c = (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])
    if (Math.abs(c) < 1e-12) continue
    const s = c > 0 ? 1 : -1
    if (sign === 0) sign = s
    else if (s !== sign) return false
  }
  return true
}
