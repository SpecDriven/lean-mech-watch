import { Effect, Schema } from "effect"
import { InvalidConstants } from "./errors.ts"
import { WATCH_CONST_RAW } from "./generated/lean.ts"
import { meshed } from "./lean.ts"

const Count = Schema.Int.check(Schema.isGreaterThan(0))

/** How far each arbor turns per beat, in u (signed: positive is clockwise). */
export const PerBeat = Schema.Struct({
  escape: Schema.Int,
  fourth: Schema.Int,
  third: Schema.Int,
  centre: Schema.Int,
  barrel: Schema.Int,
  minuteWheel: Schema.Int,
  hour: Schema.Int
})
export type PerBeat = typeof PerBeat.Type

/** Every number that sets a speed or a ratio. Printed by watch.lean after the proofs check. */
export const WatchConst = Schema.Struct({
  rev: Count,
  barrelTeeth: Count,
  centrePinion: Count,
  centreWheelTeeth: Count,
  thirdPinion: Count,
  thirdWheelTeeth: Count,
  fourthPinion: Count,
  fourthWheelTeeth: Count,
  escapePinion: Count,
  escapeTeeth: Count,
  cannonPinion: Count,
  minuteWheelTeeth: Count,
  minutePinion: Count,
  hourWheelTeeth: Count,
  ratchetTeeth: Count,
  springTurns: Count,
  beatsPerSecond: Count,
  perBeat: PerBeat
})
export type WatchConst = typeof WatchConst.Type

const decode = Schema.decodeUnknownEffect(WatchConst)

/**
 * The laws of watch.lean that tie the constants to one another. Each entry is
 * a Lean theorem restated on the decoded numbers; a set of constants that
 * breaks one of them is not the watch Lean proved things about.
 */
export const constantLaws = (K: WatchConst): ReadonlyArray<readonly [name: string, holds: boolean]> => {
  const P = K.perBeat
  const mesh = (a: number, b: number, x: number, y: number) => meshed(BigInt(a), BigInt(b), BigInt(x), BigInt(y))
  return [
    ["positions_mesh: barrel and centre pinion", mesh(K.barrelTeeth, K.centrePinion, P.barrel, P.centre)],
    ["positions_mesh: centre wheel and third pinion", mesh(K.centreWheelTeeth, K.thirdPinion, P.centre, P.third)],
    ["positions_mesh: third wheel and fourth pinion", mesh(K.thirdWheelTeeth, K.fourthPinion, P.third, P.fourth)],
    ["positions_mesh: fourth wheel and escape pinion", mesh(K.fourthWheelTeeth, K.escapePinion, P.fourth, P.escape)],
    ["positions_mesh: cannon pinion and minute wheel", mesh(K.cannonPinion, K.minuteWheelTeeth, P.centre, P.minuteWheel)],
    ["positions_mesh: minute pinion and hour wheel", mesh(K.minutePinion, K.hourWheelTeeth, P.minuteWheel, P.hour)],
    ["hourWheel: one u is the hour hand's movement per beat", P.hour === 1],
    ["escape_step: one beat is half an escape tooth", 2 * K.escapeTeeth * Math.abs(P.escape) === K.rev],
    ["seconds_hand: one turn of the fourth wheel per minute", P.fourth * 60 * K.beatsPerSecond === K.rev],
    ["minute_hand: one turn of the centre wheel per hour", P.centre * 3600 * K.beatsPerSecond === K.rev],
    ["hour_hand: one turn of the hour wheel per 12 hours", P.hour * 12 * 3600 * K.beatsPerSecond === K.rev],
    ["ratchet_step: one click of the ratchet is 3600 u", K.ratchetTeeth * 3600 === K.rev],
    [
      "power_reserve: a full wind turns the centre wheel 42 times",
      mesh(K.barrelTeeth, K.centrePinion, -(K.springTurns * K.rev), 42 * K.rev)
    ],
    [
      "full_wind_runs_42_hours: a full wind pays for exactly 42 hours of beats",
      K.springTurns * K.rev === 2 * 42 * 3600 * K.beatsPerSecond
    ]
  ]
}

/** Decode untrusted constants and check them against the Lean laws. */
export const decodeWatchConst = Effect.fn("decodeWatchConst")(function*(input: unknown) {
  const K = yield* decode(input).pipe(
    Effect.mapError((error) => new InvalidConstants({ message: error.message }))
  )
  const broken = constantLaws(K).filter(([, holds]) => !holds).map(([name]) => name)
  if (broken.length > 0) {
    return yield* new InvalidConstants({ message: `constants break ${broken.join("; ")}` })
  }
  return K
})

/** The constants of this watch. */
export const watchConst: Effect.Effect<WatchConst, InvalidConstants> = decodeWatchConst(WATCH_CONST_RAW)
