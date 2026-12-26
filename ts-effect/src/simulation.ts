/**
 * The running watch.
 *
 * The transitions are pure functions `(model, state, input) → state`, so they
 * can be tested exhaustively; the `Simulation` service holds the current state
 * in a `Ref` and exposes the transitions as effects.
 */
import { Context, type DateTime, Effect, Layer, Ref } from "effect"
import { mod } from "./geometry.ts"
import { type Model, type Pose, poseOf, type SimState, WatchModel } from "./model.ts"
import { secondsOnDialNow } from "./time.ts"

/**
 * A watch at beat phase `bStart` with `woundTurns` turns of mainspring wound in.
 * The spring holds between 0 and `springTurns` turns: anything outside is clamped (not a number counts as 0).
 *
 * A spring that cannot pay for one beat (less than 2 u) starts the watch
 * stopped, with the train at rest on a whole beat (Lean: `stops_when_run_down`).
 * The JavaScript original started it running, part-way into a beat nothing paid for.
 */
export const initialState = (model: Model, bStart: number, woundTurns: number): SimState => {
  const turns = Number.isNaN(woundTurns) ? 0 : Math.max(0, Math.min(model.K.springTurns, woundTurns))
  const blank: SimState = {
    b: bStart,
    amp: model.AMP,
    powered: true,
    offset: 0,
    frozenE: 0,
    nInit: 0,
    wound: 0,
    slipH: 0,
    slipAnim: 0,
    paused: false
  }
  const nInit = poseOf(model, blank).n
  const wound = Math.round(turns * model.REV / 2) * 2
  return wound >= 2
    ? { ...blank, nInit, wound }
    : { ...blank, nInit, wound, powered: false, frozenE: nInit }
}

/** The last beat the mainspring can pay for (each beat costs 2 u). */
export const nMax = (s: SimState): number => s.nInit + Math.floor(s.wound / 2)

/** Mainspring left, exact, in u. */
export const stored = (model: Model, s: SimState): number => s.wound - 2 * (poseOf(model, s).n - s.nInit)

/** How quickly the balance amplitude recovers once the train pushes it again, seconds. */
const AMP_RISE = 0.6
/** How quickly the balance rings down with no impulse, seconds (illustrative). */
const AMP_DECAY = 3

/**
 * Let `dt` seconds of watch time pass. A paused watch, or a `dt` that is not a positive finite number
 * (or so large that the beat phase would no longer be one), changes nothing.
 */
export const step = (model: Model, s: SimState, dt: number): SimState => {
  if (s.paused || !(dt > 0)) return s
  const b = s.b + model.BPS * dt
  if (!Number.isFinite(b)) return s
  const rise = s.amp + (model.AMP - s.amp) * (1 - Math.exp(-dt / AMP_RISE))
  if (s.powered) {
    const kLast = nMax(s) + s.offset - 1 // last crossing the spring can pay for
    return b >= kLast + 0.5
      ? { ...s, b, amp: rise, powered: false, frozenE: nMax(s) }
      : { ...s, b, amp: rise }
  }
  if (nMax(s) - s.frozenE >= 1) {
    // spring has been wound again: the balance picks up and the count resumes
    const k = Math.round(b)
    const done = b > k ? 1 : 0
    const th = rise * Math.sin(Math.PI * b)
    if (rise > model.thetaLdeg + 4 && Math.abs(th) >= model.thetaLdeg) {
      const off = k + done - s.frozenE
      if (mod(off, 2) === 0) return { ...s, b, amp: rise, offset: off, powered: true }
    }
    return { ...s, b, amp: rise }
  }
  return { ...s, b, amp: s.amp * Math.exp(-dt / AMP_DECAY) } // run down: the balance rings down
}

/** `step`, even when paused. */
export const advance = (model: Model, s: SimState, dt: number): SimState => ({
  ...step(model, { ...s, paused: false }, dt),
  paused: s.paused
})

/**
 * Wind the arbor by `du` u. The spring takes only what it has room for; returns what was accepted.
 * The click lets the arbor turn one way only (Lean: `click_never_unwinds`), so a negative `du`
 * (or one that is not a number) winds nothing.
 */
export const wind = (model: Model, s: SimState, du: number): readonly [accepted: number, state: SimState] => {
  const room = model.FULL - stored(model, s)
  const accepted = Number.isNaN(du) ? 0 : Math.max(0, Math.min(du, room))
  return accepted === 0 ? [0, s] : [accepted, { ...s, wound: s.wound + accepted }]
}

export interface SetHandsResult {
  /** Beats the train ran to bring the seconds hand round. */
  readonly ran: number
  /** Could the seconds hand be brought to the target? Only a running watch can. */
  readonly secondsSynced: boolean
  readonly slipH: number
}

/**
 * Set the hands to show `targetBeats` (beats since 12:00, may be fractional).
 *
 * 1. The seconds hand is fixed to the fourth wheel, so the train runs forward,
 *    by less than a minute, to bring it round (Lean: `seconds_by_running`).
 *    Counted in whole beats the run is the `k < 300` of the theorem. A target
 *    less than half a beat behind the balance is treated as reached. So is one
 *    the seconds hand already shows: going round to it would take the count a
 *    whole 300 beats on and bring the hand back to where it is, so nothing
 *    runs. (The JavaScript original ran that whole minute and slipped the
 *    other hands back by it.)
 * 2. The cannon pinion is slipped a whole number of minutes so hour and minute
 *    hands agree with it (Lean: `set_reaches_any_time`, `hands_stay_in_step`).
 *
 * A stopped watch cannot bring its seconds hand round (`secondsSynced: false`);
 * its hour and minute hands are still set, to the nearest whole minute.
 * A target that is not a finite number sets nothing.
 */
export const setHands = (
  model: Model,
  s: SimState,
  targetBeats: number
): readonly [result: SetHandsResult, state: SimState] => {
  const { BPS, REV } = model
  if (!Number.isFinite(targetBeats)) return [{ ran: 0, secondsSynced: false, slipH: s.slipH }, s]
  const n0 = poseOf(model, s).n
  let run = s
  if (s.powered) {
    let delta = mod(targetBeats - (s.b - s.offset + 0.5), 300)
    if (delta > 299.5) delta = 0
    const dt = delta / BPS
    // Going round to a reading the hand already shows would take the count a whole 300 beats on (were the
    // spring to pay for them all) and end where it started: the hand is there already, and nothing runs.
    const wholeTurn = poseOf(model, advance(model, { ...s, wound: s.wound + 2 * 300 }, dt)).n - n0 >= 300
    if (!wholeTurn) run = advance(model, s, dt)
  }
  const ran = poseOf(model, run).n - n0
  const phase = run.powered ? run.b - run.offset + 0.5 : run.frozenE
  const slipH = mod(Math.round((targetBeats - phase) / 300) * 300, REV)
  const slipAnim = run.slipAnim + mod(run.slipH - slipH + REV / 2, REV) - REV / 2 // sweep the short way round
  return [{ ran, secondsSynced: s.powered && run.powered, slipH }, { ...run, slipH, slipAnim }]
}

/**
 * Let the display catch up with a setting sweep: `slipAnim` decays with a time constant of 0.2 s and is
 * dropped once less than 0.6 u is left. A correction of one minute takes about 1.2 s, the longest sweep
 * (half a turn) about 2.4 s. With `instant` it is over at once. A `dt` that is negative or not a
 * number changes nothing.
 */
export const settleSlip = (s: SimState, dt: number, instant: boolean): SimState => {
  if (s.slipAnim === 0) return s
  if (instant) return { ...s, slipAnim: 0 }
  if (!(dt >= 0)) return s
  const left = s.slipAnim * Math.exp(-dt * 5)
  return { ...s, slipAnim: Math.abs(left) < 0.6 ? 0 : left }
}

/** Turns of mainspring a freshly started watch has. */
export const INITIAL_WIND_TURNS = 5

/** The one running watch of the app. */
export class Simulation extends Context.Service<Simulation, {
  readonly state: Effect.Effect<SimState>
  readonly pose: Effect.Effect<Pose>
  /** Let `dt` seconds of watch time pass. */
  step(dt: number): Effect.Effect<void>
  /** Wind the arbor by `du` u; returns what the spring accepted. */
  wind(du: number): Effect.Effect<number>
  /** Set the hands to `targetBeats` since 12:00. */
  setHands(targetBeats: number): Effect.Effect<SetHandsResult>
  setPaused(paused: boolean): Effect.Effect<void>
  /** Let the display catch up with a setting sweep. */
  settleSlip(dt: number, instant: boolean): Effect.Effect<void>
}>()("lean-mech-watch/Simulation") {
  /** A watch started at the current time of day, in the current time zone, partly wound. */
  static readonly layer: Layer.Layer<Simulation, never, WatchModel | DateTime.CurrentTimeZone> = Layer.effect(
    Simulation,
    Effect.gen(function*() {
      const model = yield* WatchModel
      const secs = yield* secondsOnDialNow
      const ref = yield* Ref.make(initialState(model, Math.floor(secs * model.BPS) + 0.3, INITIAL_WIND_TURNS))
      return Simulation.of({
        state: Ref.get(ref),
        pose: Effect.map(Ref.get(ref), (s) => poseOf(model, s)),
        step: (dt) => Ref.update(ref, (s) => step(model, s, dt)),
        wind: (du) => Ref.modify(ref, (s) => wind(model, s, du)),
        setHands: (targetBeats) => Ref.modify(ref, (s) => setHands(model, s, targetBeats)),
        setPaused: (paused) => Ref.update(ref, (s) => ({ ...s, paused })),
        settleSlip: (dt, instant) => Ref.update(ref, (s) => settleSlip(s, dt, instant))
      })
    })
  )
}
