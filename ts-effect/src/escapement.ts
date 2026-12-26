/**
 * Lever escapement: contact geometry between the pointed escape-wheel teeth
 * and the two pallet stones, solved numerically.
 *
 * Lean proves the count (one half-tooth per beat, always locked on exactly one
 * stone); this file works out where the wheel is *inside* a beat. It is pure:
 * a layout that cannot work is reported as an `EscapementGeometryError` value.
 */
import { Option, Result } from "effect"
import { EscapementGeometryError } from "./errors.ts"
import { add, DEG, dir, inConvex, mul, rotAbout, sub, type Vec2, wrapNear } from "./geometry.ts"

export type Polygon = ReadonlyArray<Vec2>
/** Entry stone, exit stone: polygons with the fork in mid-position. */
export type Stones = readonly [entry: Polygon, exit: Polygon]

/** A stretch of the tip circle, as angles in radians with `hi > lo`. */
export interface Arc {
  readonly hi: number
  readonly lo: number
}

/** The fixed part of the escapement: wheel, fork pivot and how far the fork swings. */
export interface EscFrame {
  /** Number of escape-wheel teeth. */
  readonly teeth: number
  /** Radius of the tip circle of the escape wheel. */
  readonly R: number
  /** Centre of the escape wheel. */
  readonly O: Vec2
  /** Fork pivot. */
  readonly P: Vec2
  /** Direction escape wheel → fork pivot → balance, radians. */
  readonly gamma: number
  /** Angle between neighbouring teeth, radians. */
  readonly pitch: number
  /** The fork swings ±phiMax between the banking pins, radians. */
  readonly phiMax: number
  /** Direction of the entry stone seen from the wheel centre, radians. */
  readonly aE: number
  /** Direction of the exit stone seen from the wheel centre, radians. */
  readonly aX: number
}

/**
 * The arc of the tip circle (centre `O`, radius `R`) that lies inside the
 * convex polygon `poly`. `lo` is within half a turn of `a0`, and `hi` is the
 * other end of the same arc, above it. `None` if the circle misses the polygon
 * (or lies wholly inside it).
 *
 * Unlike the JavaScript original, an arc that straddles the seam at `a0 ± π`
 * is found too; arcs away from the seam are computed exactly as before.
 */
export const arcOf = (poly: Polygon, a0: number, O: Vec2, R: number): Option.Option<Arc> => {
  // exact: intersect the circle with each edge of the convex stone
  const hits: Array<number> = []
  for (let i = 0; i < poly.length; i++) {
    const p = sub(poly[i], O)
    const q = sub(poly[(i + 1) % poly.length], O)
    const d = sub(q, p)
    const A = d[0] * d[0] + d[1] * d[1]
    const B = 2 * (p[0] * d[0] + p[1] * d[1])
    const C = p[0] * p[0] + p[1] * p[1] - R * R
    const disc = B * B - 4 * A * C
    if (disc <= 0) continue
    const sq = Math.sqrt(disc)
    for (const t of [(-B - sq) / (2 * A), (-B + sq) / (2 * A)]) {
      if (t < 0 || t > 1) continue
      hits.push(wrapNear(Math.atan2(p[1] + t * d[1], p[0] + t * d[0]), a0))
    }
  }
  if (hits.length < 2) return Option.none()
  hits.sort((x, y) => y - x)
  for (let i = 0; i + 1 < hits.length; i++) {
    const mid = (hits[i] + hits[i + 1]) / 2
    if (hits[i] - hits[i + 1] > 1e-12 && inConvex(add(O, mul(dir(mid), R)), poly)) {
      return Option.some({ hi: hits[i], lo: hits[i + 1] })
    }
  }
  // the arc may cross the seam of the wrap: it then runs from the highest hit up to the lowest, one turn on
  const lo = hits[0]
  const hi = hits[hits.length - 1] + 2 * Math.PI
  if (hi - lo > 1e-12 && inConvex(add(O, mul(dir((lo + hi) / 2), R)), poly)) return Option.some({ hi, lo })
  return Option.none()
}

const wheelFree = () =>
  new EscapementGeometryError({ reason: "WheelFree", message: "escape wheel is free: bad escapement geometry" })

/**
 * Where the escape wheel comes to rest for a given fork angle.
 *
 * `psi` is the wheel orientation (tips at `psi + j·pitch`); the train drives
 * the wheel toward smaller angles. A stone that has moved into a tooth pushes
 * the wheel back first (recoil); then the wheel runs on until a tip meets the
 * leading face of a stone. Fails with `WheelFree` when nothing stops it.
 */
export const settle = (frame: EscFrame, stones: Stones) =>
(psi: number, phi: number): Result.Result<number, EscapementGeometryError> => {
  const arcs: Array<Arc> = []
  for (let s = 0; s < 2; s++) {
    const poly = stones[s].map((p) => rotAbout(p, frame.P, phi))
    const arc = arcOf(poly, s === 0 ? frame.aE : frame.aX, frame.O, frame.R)
    if (Option.isSome(arc)) arcs.push(arc.value)
  }
  const tipsNear = (from: number, arc: Arc): Array<number> => {
    const out: Array<number> = []
    for (let j = 0; j < frame.teeth; j++) out.push(wrapNear(from + j * frame.pitch, arc.hi))
    return out
  }
  let recoil = 0
  for (const arc of arcs) {
    for (const t of tipsNear(psi, arc)) {
      if (t < arc.hi - 1e-10 && t > arc.lo + 1e-10) recoil = Math.max(recoil, arc.hi - t)
    }
  }
  const pushed = psi + recoil
  let adv = Infinity
  for (const arc of arcs) {
    for (const t of tipsNear(pushed, arc)) {
      if (t >= arc.hi - 1e-10) adv = Math.min(adv, t - arc.hi)
    }
  }
  if (!Number.isFinite(adv)) return Result.fail(wheelFree())
  return Result.succeed(pushed - adv)
}

/** Wheel travel (degrees, cumulative) as the fork crosses from one banking pin to the other and back. */
export interface Sweep {
  /** Wheel orientation with the fork on the entry-side banking pin, radians. */
  readonly psi0: number
  /** Travel during the even beat (fork entry → exit), sampled at `steps + 1` fork positions. */
  readonly even: Float64Array
  /** Travel during the odd beat (fork exit → entry). */
  readonly odd: Float64Array
  /** Wheel orientation after both beats, radians. */
  readonly psiEnd: number
}

/** Carry the fork across and back in `steps` increments each way, letting the wheel settle at each. */
export const sweep = (
  frame: EscFrame,
  stones: Stones,
  steps: number
): Result.Result<Sweep, EscapementGeometryError> =>
  Result.gen(function*() {
    const solve = settle(frame, stones)
    const { phiMax } = frame
    // fork on entry side: entry stone in the wheel
    let psi = yield* solve(frame.aE + 40 * DEG, phiMax)
    const psi0 = psi
    const even = new Float64Array(steps + 1)
    const odd = new Float64Array(steps + 1)
    for (let i = 0; i <= steps; i++) {
      psi = yield* solve(psi, phiMax - 2 * phiMax * i / steps)
      even[i] = (psi0 - psi) / DEG
    }
    const psi1 = psi
    for (let i = 0; i <= steps; i++) {
      psi = yield* solve(psi, -phiMax + 2 * phiMax * i / steps)
      odd[i] = (psi1 - psi) / DEG
    }
    return { psi0, even, odd, psiEnd: psi }
  })

/** Where in a beat the tooth drops onto the other stone: the largest single jump of the table. */
export interface Drop {
  readonly index: number
  readonly jump: number
}

/** A travel table rescaled to fractions of a beat: starts at exactly 0, ends at exactly 1. */
export const toBeats = (arr: Float64Array): Float64Array => {
  const o = new Float64Array(arr.length)
  const end = arr[arr.length - 1]
  for (let i = 0; i < arr.length; i++) o[i] = arr[i] / end
  o[0] = 0
  o[arr.length - 1] = 1
  return o
}

export const dropInfo = (t: Float64Array): Drop => {
  let index = 1
  let jump = 0
  for (let i = 1; i < t.length; i++) {
    if (t[i] - t[i - 1] > jump) {
      jump = t[i] - t[i - 1]
      index = i
    }
  }
  return { index, jump }
}

/** Linear interpolation in a table of `steps + 1` samples; `s` is clamped to `[0, 1]`. */
export const tableAt = (tab: Float64Array, s: number, steps: number): number => {
  const x = Math.min(1, Math.max(0, s)) * steps
  const i = Math.min(steps - 1, Math.floor(x))
  return tab[i] + (tab[i + 1] - tab[i]) * (x - i)
}

export interface Escapement extends EscFrame {
  /** Balance staff. */
  readonly Bc: Vec2
  /** The impulse pin is in the fork for ±thetaL of balance swing, radians. */
  readonly thetaL: number
  /** Fork pivot → balance staff. */
  readonly Dfb: number
  /** Radius of the impulse pin on the roller. */
  readonly rp: number
  /** Width of a pallet stone. */
  readonly w: number
  /** Radial height of the impulse face. */
  readonly H: number
  readonly dA: number
  /** Radial travel of a stone. */
  readonly travel: number
  readonly stoneE: Polygon
  readonly stoneX: Polygon
  /** Stones in the fork's own frame: x along the fork toward the balance, origin at the pivot. */
  readonly stoneELocal: Polygon
  readonly stoneXLocal: Polygon
  readonly psi0: number
  readonly psiEnd: number
  /** Samples per beat in the tables below. */
  readonly STEPS: number
  /** Fraction of the beat's wheel travel done, by fork progress, for even and odd beats. */
  readonly tabEven: Float64Array
  readonly tabOdd: Float64Array
  readonly rawEven: Float64Array
  readonly rawOdd: Float64Array
  readonly dropEven: Drop
  readonly dropOdd: Drop
}

export const STEPS = 720
const CALIBRATION_STEPS = 60

/**
 * Lay out the escapement around an escape wheel of `escapeTeeth` teeth (a
 * whole number) centred at `O`, and place the exit stone so that both
 * half-steps are exactly half a tooth.
 */
export const buildEscapement = (
  escapeTeeth: number,
  O: Vec2
): Result.Result<Escapement, EscapementGeometryError> =>
  Result.gen(function*() {
    const R = 40
    const gamma = 222 * DEG
    const pitch = 360 / escapeTeeth * DEG
    const P = add(O, mul(dir(gamma), R / Math.cos(30 * DEG))) // tangential lock
    const phiMax = 6 * DEG
    const thetaL = 26 * DEG
    const Dfb = 42
    const rp = Dfb / (Math.sin(thetaL) / Math.tan(phiMax) + Math.cos(thetaL))
    const Bc = add(P, mul(dir(gamma), Dfb))
    const arm = R * Math.tan(30 * DEG)
    const travel = arm * 2 * phiMax
    const dA = 0.030 * R
    const lock = 0.018 * R
    const H = travel - 2 * dA + lock
    const w = 0.165 * R
    const hTop = 0.34 * R
    const eps = Math.tan(12 * DEG) // 12° of draw

    // polygon at fork mid-position
    const stoneAt = (a: number, tL: number, dr: number): Polygon => {
      const T = add(O, mul(dir(a), R))
      const rh = dir(a)
      const th: Vec2 = [Math.sin(a), -Math.cos(a)]
      const rA = -dA + travel / 2 + dr
      const pt = (t: number, r: number): Vec2 => [T[0] + th[0] * t + rh[0] * r, T[1] + th[1] * t + rh[1] * r]
      return [pt(tL, rA), pt(tL + w, rA - H), pt(tL + w, rA + hTop), pt(tL + eps * hTop, rA + hTop)]
    }
    const aE = gamma + 30 * DEG
    const aX = gamma - 30 * DEG
    const frame: EscFrame = { teeth: escapeTeeth, R, O, P, gamma, pitch, phiMax, aE, aX }

    const stoneE = stoneAt(aE, -w / 2, 0)
    const half = 180 / escapeTeeth
    const drX = -0.35 // exit stone sits a touch deeper so both locks match
    const err = (tX: number) =>
      Result.map(
        sweep(frame, [stoneE, stoneAt(aX, tX, drX)], CALIBRATION_STEPS),
        (s) => s.even[CALIBRATION_STEPS] - half
      )
    let lo = -w / 2 - 0.035 * R
    let hi = -w / 2 + 0.035 * R
    let flo = yield* err(lo)
    const fhi = yield* err(hi)
    if (flo * fhi > 0) {
      return yield* Result.fail(
        new EscapementGeometryError({ reason: "CannotCalibrate", message: "cannot calibrate exit stone" })
      )
    }
    for (let i = 0; i < 60; i++) {
      const mid = (lo + hi) / 2
      const fm = yield* err(mid)
      if (fm * flo > 0) {
        lo = mid
        flo = fm
      } else {
        hi = mid
      }
    }
    const stoneX = stoneAt(aX, (lo + hi) / 2, drX)
    const sw = yield* sweep(frame, [stoneE, stoneX], STEPS)
    const tabEven = toBeats(sw.even)
    const tabOdd = toBeats(sw.odd)

    const toLocal = (p: Vec2): Vec2 => sub(rotAbout(p, P, -gamma), P)
    return {
      ...frame,
      Bc,
      thetaL,
      Dfb,
      rp,
      w,
      H,
      dA,
      travel,
      stoneE,
      stoneX,
      stoneELocal: stoneE.map(toLocal),
      stoneXLocal: stoneX.map(toLocal),
      psi0: sw.psi0,
      psiEnd: sw.psiEnd,
      STEPS,
      tabEven,
      tabOdd,
      rawEven: sw.even,
      rawOdd: sw.odd,
      dropEven: dropInfo(tabEven),
      dropOdd: dropInfo(tabOdd)
    }
  })
