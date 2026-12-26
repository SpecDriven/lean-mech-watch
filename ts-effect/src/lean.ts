/**
 * The definitions of watch.lean, transcribed one for one.
 *
 * Lean's `Int` is unbounded, so these use `bigint`: every theorem Lean proved
 * about them holds here for every input, with no overflow caveat. The property
 * tests in test/property/lean.test.ts check each theorem against this file.
 */

/** One full revolution, in u. */
export const rev = 216000n

/** Lean's `%` on `Int` (`Int.emod`): for a non-zero divisor the result is in `[0, |m|)`. */
export const emod = (x: bigint, m: bigint): bigint => {
  const r = x % m
  return r < 0n ? r + (m < 0n ? -m : m) : r
}

/** Apply `f` to `a`, `n` times. */
export const iter = <A>(f: (a: A) => A, n: number, a: A): A => {
  let out = a
  for (let i = 0; i < n; i++) out = f(out)
  return out
}

/* ---------- 0. the law every pair of meshing gears obeys ---------- */

/** Two gears in mesh: the same number of teeth pass the contact point, in opposite directions. */
export const meshed = (a: bigint, b: bigint, x: bigint, y: bigint): boolean => a * x + b * y === 0n

/* ---------- the design: tooth counts ---------- */

export const barrelTeeth = 72n
export const centrePinion = 12n
export const centreWheelTeeth = 64n
export const thirdPinion = 8n
export const thirdWheelTeeth = 60n
export const fourthPinion = 8n
export const fourthWheelTeeth = 70n
export const escapePinion = 7n
export const escapeTeeth = 15n
export const cannonPinion = 12n
export const minuteWheelTeeth = 36n
export const minutePinion = 10n
export const hourWheelTeeth = 40n
export const ratchetTeeth = 60n
/** Turns of mainspring between fully wound and run down. */
export const springTurns = 7n
export const beatsPerSecond = 5n

/* ---------- 1. mainspring and barrel ---------- */

/** What is stored is what was wound in minus what the barrel has paid out. */
export const stored = (arbor: bigint, barrelPos: bigint): bigint => barrelPos - arbor

/* ---------- 2. ratchet wheel and click ---------- */

export type Twist = "wind" | "back"

/** The click lets the ratchet advance one tooth when wound and blocks it when twisted back. */
export const click = (teeth: bigint, t: Twist): bigint => (t === "wind" ? teeth + 1n : teeth)

/* ---------- 4. escape wheel and pallet fork ---------- */

/** A tooth stands at the entry pallet on even steps. */
export const toothAtEntry = (s: bigint): boolean => emod(s, 2n) === 0n

/** The pallets embrace 2½ teeth = 5 half-teeth, so a tooth stands at the exit pallet when `s + 5` is even. */
export const toothAtExit = (s: bigint): boolean => emod(s + 5n, 2n) === 0n

/** Steps released, and which banking pin the fork rests on (`false` = entry stone is in the wheel). */
export interface Esc {
  readonly steps: bigint
  readonly fork: boolean
}

/** The wheel is held: the stone that is in the wheel has a tooth on it. */
export const escLocked = (s: Esc): boolean => (s.fork ? toothAtExit(s.steps) : toothAtEntry(s.steps))

/** One beat: the fork is thrown across and the wheel advances half a tooth onto the other stone. */
export const escBeat = (s: Esc): Esc => ({ steps: s.steps + 1n, fork: !s.fork })

const max = (a: bigint, b: bigint): bigint => (a >= b ? a : b)
const min = (a: bigint, b: bigint): bigint => (a <= b ? a : b)

/** Fork position for impulse-pin position `theta`, with banking pins at `±L`. */
export const forkPos = (L: bigint, theta: bigint): bigint => max(-L, min(L, theta))

/* ---------- 5. balance wheel and hairspring ---------- */

/** Hooke driving Newton: `I·α = −k·θ` (here over the ring of integers). */
export const oscillates = (I: bigint, k: bigint, theta: bigint, alpha: bigint): boolean =>
  I * alpha === -(k * theta)

/* ---------- 8. the whole watch ---------- */

/** Position of each arbor after `n` beats. */
export const escapeWheel = (n: bigint): bigint => -7200n * n
export const fourthWheel = (n: bigint): bigint => 720n * n
export const thirdWheel = (n: bigint): bigint => -96n * n
export const centreWheel = (n: bigint): bigint => 12n * n
export const barrel = (n: bigint): bigint => -2n * n
export const minuteWheel = (n: bigint): bigint => -4n * n
export const hourWheel = (n: bigint): bigint => n

/** Running state: beats counted, and mainspring left (in u of barrel rotation). */
export interface State {
  readonly beats: bigint
  readonly spring: bigint
}

/** One beat costs 2 u of barrel rotation. With no spring left, nothing moves. */
export const tick = (s: State): State =>
  2n <= s.spring ? { beats: s.beats + 1n, spring: s.spring - 2n } : s

/* ---------- 9. setting the hands ---------- */

/** Dial-side positions after `n` beats with the hands slipped by `s`. */
export const cannonSet = (n: bigint, s: bigint): bigint => 12n * n + 12n * s
export const minuteWheelSet = (n: bigint, s: bigint): bigint => -4n * n - 4n * s
export const hourWheelSet = (n: bigint, s: bigint): bigint => n + s
