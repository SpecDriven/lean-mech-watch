/**
 * Kinematic model of the watch.
 *
 * Every number that sets a speed or a ratio comes from the Lean constants.
 * Angles are kept as exact integers in u (216000 u = 1 turn) wherever the Lean
 * model is exact, and only turned into degrees at the last step.
 */
import { Context, Effect, Layer } from "effect"
import { type PerBeat, type WatchConst, watchConst } from "./constants.ts"
import { type EscapementGeometryError, type InvalidConstants, TrainLayoutError } from "./errors.ts"
import { buildEscapement, type Escapement, tableAt } from "./escapement.ts"
import { add, DEG, dir, mod, mul, sub, type Vec2 } from "./geometry.ts"

/** Arbors of the train, as named in the Lean constants. */
export type TrainId = keyof PerBeat
/** Dial-side parts that carry the hand-setting slip. */
export type DialId = "cannon" | "minuteWheel" | "hour"
/** Everything that turns and has an angle in a pose. */
export type ArborId = TrainId | "cannon"

export type GearId =
  | "barrel"
  | "centrePinion"
  | "centreWheel"
  | "thirdPinion"
  | "thirdWheel"
  | "fourthPinion"
  | "fourthWheel"
  | "escapePinion"
  | "cannonPinion"
  | "minuteWheel"
  | "minutePinion"
  | "hourWheel"

export type PivotId =
  | "centre"
  | "barrel"
  | "third"
  | "fourth"
  | "escape"
  | "minuteWheel"
  | "hour"
  | "fork"
  | "balance"

export interface Gear {
  readonly id: GearId
  /** The pivot it turns on. */
  readonly arbor: PivotId
  /** Number of teeth. */
  readonly N: number
  /** Module (tooth size). */
  readonly m: number
  readonly kind: "wheel" | "pinion"
  /** Pitch radius, `m·N/2`. */
  readonly rp: number
  /** Static angle (degrees) of one tooth centre when the beat count is 0. */
  readonly phase: number
}

export type ModuleId = "barrel" | "centre" | "third" | "fourth" | "cannon" | "minute"
export type MeshId =
  | "barrelCentre"
  | "centreThird"
  | "thirdFourth"
  | "fourthEscape"
  | "cannonMinute"
  | "minuteHour"

export interface Model {
  readonly K: WatchConst
  /** u per turn. */
  readonly REV: number
  readonly U2DEG: number
  /** Beats per second. */
  readonly BPS: number
  /** u per beat for each arbor, from Lean. */
  readonly PER: PerBeat
  /** Mainspring capacity, u of barrel turn. */
  readonly FULL: number
  /** Balance amplitude, degrees. */
  readonly AMP: number
  /** Mainspring coils left when run down (drawing only). */
  readonly DEAD_COILS: number
  readonly M: Readonly<Record<ModuleId, number>>
  /** Centre distances: every one is `m·(a+b)/2`. */
  readonly D: Readonly<Record<MeshId, number>>
  readonly pos: Readonly<Record<PivotId, Vec2>>
  readonly gears: Readonly<Record<GearId, Gear>>
  /** Driver and driven gear of every mesh. */
  readonly meshes: ReadonlyArray<readonly [GearId, GearId]>
  readonly esc: Escapement
  readonly thetaLdeg: number
  readonly phiMaxDeg: number
}

/** The state the kinematics are a function of. Advanced by the functions of simulation.ts. */
export interface SimState {
  /** Beat phase: the balance passes its centre at every integer. */
  readonly b: number
  /** Balance amplitude now, degrees. */
  readonly amp: number
  readonly powered: boolean
  /** Beats the balance made while the watch was stopped (always even). */
  readonly offset: number
  /** Beat count the train froze at when the spring ran out. */
  readonly frozenE: number
  /** Beat count when the simulation started. */
  readonly nInit: number
  /** u wound into the arbor since the start. */
  readonly wound: number
  /** Hands slipped on the cannon-pinion clutch, in u of hour-hand travel (Lean `s`). */
  readonly slipH: number
  /** Display only: what is left of a setting sweep, same unit. */
  readonly slipAnim: number
  readonly paused: boolean
}

export type Phase = "locked" | "unlock" | "impulse" | "drop" | "stopped"

export interface Pose {
  readonly b: number
  /** Balance angle, degrees. */
  readonly theta: number
  /** Fork angle, degrees. */
  readonly phi: number
  /** Whole beats behind the current balance crossing. */
  readonly Eint: number
  /** Fraction of the current beat's wheel travel already done: up to 1, and a hair below 0 while unlocking (recoil). */
  readonly g: number
  /** Beats completed (the Lean `n`). */
  readonly n: number
  /** Continuous version of `n`, for drawing. */
  readonly E: number
  readonly phase: Phase
  /** Angle of every arbor, degrees. */
  readonly ang: Readonly<Record<ArborId, number>>
  readonly powered: boolean
  readonly amp: number
  /** Mainspring left, exact, in u. */
  readonly storedU: number
  readonly storedTurns: number
  readonly arborDeg: number
  readonly escapeDeg: number
  readonly lockedOnEntry: boolean
  readonly slipH: number
  /** Exact dial-side positions mod one turn, in u (Lean `cannonSet`, `minuteWheelSet`, `hourWheelSet`). */
  readonly dialU: Readonly<Record<DialId, number>>
  /** What the hands show, in beats since 12:00. */
  readonly shownBeats: number
}

const AMP = 270
const DEAD_COILS = 4
/** The drop carries the wheel past this fraction of the beat. */
const DROP_LEVEL = 0.9

const centreDistance = (m: number, a: number, b: number): number => m * (a + b) / 2

/**
 * Build the model for a set of constants. Fails if the going train or the escapement cannot be laid out
 * (the JavaScript original went on with positions that were not numbers).
 */
export const makeModel = Effect.fn("makeModel")(
  function*(K: WatchConst): Effect.fn.Return<Model, EscapementGeometryError | TrainLayoutError> {
    const REV = K.rev

    /* ---------- layout: every centre distance is m·(a+b)/2 ---------- */
    const M: Model["M"] = { barrel: 3.2, centre: 2.6, third: 2.3, fourth: 1.9, cannon: 2.5, minute: 2.4 }
    const D: Model["D"] = {
      barrelCentre: centreDistance(M.barrel, K.barrelTeeth, K.centrePinion),
      centreThird: centreDistance(M.centre, K.centreWheelTeeth, K.thirdPinion),
      thirdFourth: centreDistance(M.third, K.thirdWheelTeeth, K.fourthPinion),
      fourthEscape: centreDistance(M.fourth, K.fourthWheelTeeth, K.escapePinion),
      cannonMinute: centreDistance(M.cannon, K.cannonPinion, K.minuteWheelTeeth),
      minuteHour: centreDistance(M.minute, K.minutePinion, K.hourWheelTeeth)
    }
    // motion work: the hour wheel turns about the cannon pinion, so the minute wheel is one distance from both
    if (Math.abs(D.cannonMinute - D.minuteHour) > 1e-9) {
      return yield* new TrainLayoutError({
        message: `the minute wheel cannot be ${D.cannonMinute} from the cannon pinion and ${D.minuteHour} from the ` +
          `hour wheel: those two share an axis`
      })
    }
    const centre: Vec2 = [0, 0]
    const fourth: Vec2 = [0, 118]
    // third arbor: at centreThird from the centre and thirdFourth from the fourth
    const thirdY = (fourth[1] * fourth[1] + D.centreThird * D.centreThird - D.thirdFourth * D.thirdFourth) /
      (2 * fourth[1])
    const thirdX2 = D.centreThird * D.centreThird - thirdY * thirdY
    if (!(thirdX2 >= 0)) {
      return yield* new TrainLayoutError({
        message: `the third wheel cannot be ${D.centreThird} from the centre wheel and ${D.thirdFourth} from the ` +
          `fourth wheel: those two are ${fourth[1]} apart`
      })
    }
    const third: Vec2 = [Math.sqrt(thirdX2), thirdY]
    const escape = add(fourth, mul(dir(180 * DEG), D.fourthEscape))

    const esc = yield* Effect.fromResult(buildEscapement(K.escapeTeeth, escape))

    const pos: Model["pos"] = {
      centre,
      barrel: mul(dir(-60 * DEG), D.barrelCentre),
      fourth,
      third,
      escape,
      minuteWheel: mul(dir(180 * DEG), D.cannonMinute),
      hour: [0, 0],
      fork: esc.P,
      balance: esc.Bc
    }

    /* ---------- gear elements ---------- */
    const meshes: Model["meshes"] = [
      ["barrel", "centrePinion"],
      ["centreWheel", "thirdPinion"],
      ["thirdWheel", "fourthPinion"],
      ["fourthWheel", "escapePinion"],
      ["cannonPinion", "minuteWheel"],
      ["minutePinion", "hourWheel"]
    ]
    const blank = (id: GearId, arbor: PivotId, N: number, m: number, kind: Gear["kind"]): Gear => ({
      id,
      arbor,
      N,
      m,
      kind,
      rp: m * N / 2,
      phase: 0
    })
    const gears: Record<GearId, Gear> = {
      barrel: blank("barrel", "barrel", K.barrelTeeth, M.barrel, "wheel"),
      centrePinion: blank("centrePinion", "centre", K.centrePinion, M.barrel, "pinion"),
      centreWheel: blank("centreWheel", "centre", K.centreWheelTeeth, M.centre, "wheel"),
      thirdPinion: blank("thirdPinion", "third", K.thirdPinion, M.centre, "pinion"),
      thirdWheel: blank("thirdWheel", "third", K.thirdWheelTeeth, M.third, "wheel"),
      fourthPinion: blank("fourthPinion", "fourth", K.fourthPinion, M.third, "pinion"),
      fourthWheel: blank("fourthWheel", "fourth", K.fourthWheelTeeth, M.fourth, "wheel"),
      escapePinion: blank("escapePinion", "escape", K.escapePinion, M.fourth, "pinion"),
      cannonPinion: blank("cannonPinion", "centre", K.cannonPinion, M.cannon, "pinion"),
      minuteWheel: blank("minuteWheel", "minuteWheel", K.minuteWheelTeeth, M.cannon, "wheel"),
      minutePinion: blank("minutePinion", "minuteWheel", K.minutePinion, M.minute, "pinion"),
      hourWheel: blank("hourWheel", "hour", K.hourWheelTeeth, M.minute, "wheel")
    }
    for (const [a, b] of meshes) {
      const v = sub(pos[gears[b].arbor], pos[gears[a].arbor])
      const dAB = Math.atan2(v[1], v[0]) / DEG
      gears[a] = { ...gears[a], phase: dAB } // a tooth of the driver points at the driven gear
      gears[b] = { ...gears[b], phase: dAB + 180 + 180 / gears[b].N } // a gap of the driven gear faces it
    }

    return {
      K,
      REV,
      U2DEG: 360 / REV,
      BPS: K.beatsPerSecond,
      PER: K.perBeat,
      FULL: K.springTurns * REV,
      AMP,
      DEAD_COILS,
      M,
      D,
      pos,
      gears,
      meshes,
      esc,
      thetaLdeg: esc.thetaL / DEG,
      phiMaxDeg: esc.phiMax / DEG
    }
  }
)

/**
 * Balance → fork: the impulse pin in the fork slot. Degrees in, degrees out.
 * Inside ±thetaL the fork follows the pin; outside it rests on a banking pin
 * (Lean: `forkPos`, `fork_follows_pin`, `fork_rests_on_banking`).
 */
export const forkAngle = (model: Model, thetaDeg: number): number => {
  const { esc, phiMaxDeg, thetaLdeg } = model
  if (thetaDeg >= thetaLdeg) return -phiMaxDeg
  if (thetaDeg <= -thetaLdeg) return phiMaxDeg
  const t = thetaDeg * DEG
  return -Math.atan2(esc.rp * Math.sin(t), esc.Dfb - esc.rp * Math.cos(t)) / DEG
}

/** Movement of each dial-side part per beat (`base`) and per u of slip, both from Lean's ratios. */
const dialRatios = (PER: PerBeat): Readonly<Record<DialId, { readonly base: number; readonly slip: number }>> => ({
  cannon: { base: PER.centre, slip: PER.centre / PER.hour },
  minuteWheel: { base: PER.minuteWheel, slip: PER.minuteWheel / PER.hour },
  hour: { base: PER.hour, slip: 1 }
})

const TRAIN_IDS: ReadonlyArray<TrainId> = ["escape", "fourth", "third", "centre", "barrel", "minuteWheel", "hour"]
const DIAL_IDS: ReadonlyArray<DialId> = ["cannon", "minuteWheel", "hour"]

/** Where every part is, for a simulation state. */
export const poseOf = (model: Model, s: SimState): Pose => {
  const { esc, PER, phiMaxDeg, REV, thetaLdeg, U2DEG } = model
  const theta = s.amp * Math.sin(Math.PI * s.b)
  const phi = forkAngle(model, theta)
  let Eint: number
  let g: number
  let phase: Phase
  if (s.powered) {
    const k = Math.round(s.b)
    Eint = k - s.offset
    if (Math.abs(theta) >= thetaLdeg) {
      g = s.b > k ? 1 : 0
      phase = "locked"
    } else {
      const even = mod(k, 2) === 0
      const prog = even ? (phiMaxDeg - phi) / (2 * phiMaxDeg) : (phi + phiMaxDeg) / (2 * phiMaxDeg)
      g = tableAt(even ? esc.tabEven : esc.tabOdd, prog, esc.STEPS)
      const drop = even ? esc.dropEven : esc.dropOdd
      const x = prog * esc.STEPS
      phase = x >= drop.index ? "drop" : (g > 0.004 ? "impulse" : "unlock")
    }
  } else {
    Eint = s.frozenE
    g = 0
    phase = "stopped"
  }
  const n = Eint + (g >= DROP_LEVEL ? 1 : 0)
  const E = Eint + g

  const ang = {} as Record<ArborId, number>
  for (const id of TRAIN_IDS) ang[id] = (mod(PER[id] * Eint, REV) + PER[id] * g) * U2DEG
  // dial side: cannon pinion, minute wheel and hour wheel carry the slip
  const DIAL = dialRatios(PER)
  const dialU = {} as Record<DialId, number>
  for (const id of DIAL_IDS) {
    const d = DIAL[id]
    ang[id] = (mod(d.base * Eint + d.slip * s.slipH, REV) + d.base * g + d.slip * s.slipAnim) * U2DEG
    dialU[id] = mod(d.base * n + d.slip * s.slipH, REV)
  }
  const storedU = s.wound - 2 * (n - s.nInit)
  const barrelCont = PER.barrel * E // u (may be large; only differences used)
  const arborU = PER.barrel * s.nInit - s.wound // arbor end of the mainspring
  const storedCont = barrelCont - arborU // = barrel − arbor (Lean `stored`)
  return {
    b: s.b,
    theta,
    phi,
    Eint,
    g,
    n,
    E,
    phase,
    ang,
    powered: s.powered,
    amp: s.amp,
    storedU,
    storedTurns: storedCont / REV,
    arborDeg: mod(arborU, REV) * U2DEG,
    escapeDeg: ang.escape,
    lockedOnEntry: mod(n, 2) === 0,
    slipH: s.slipH,
    dialU,
    shownBeats: mod(E + s.slipH, REV)
  }
}

/** The watch model as a service: built once from the Lean constants. */
export class WatchModel extends Context.Service<WatchModel, Model>()("lean-mech-watch/WatchModel") {
  static readonly layer: Layer.Layer<WatchModel, InvalidConstants | EscapementGeometryError | TrainLayoutError> = Layer
    .effect(
    WatchModel,
    Effect.flatMap(watchConst, makeModel)
  )
}
