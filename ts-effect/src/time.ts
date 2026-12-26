import { DateTime, Effect } from "effect"

/** Seconds since the hands last stood at 12:00, for a time of day. */
export const secondsOnDial = (t: {
  readonly hour: number
  readonly minute: number
  readonly second: number
  readonly millisecond: number
}): number => (t.hour % 12) * 3600 + t.minute * 60 + t.second + t.millisecond / 1000

/** What a 12-hour dial should show right now, in the current time zone. */
export const secondsOnDialNow: Effect.Effect<number, never, DateTime.CurrentTimeZone> = DateTime.nowInCurrentZone.pipe(
  Effect.map((now) => secondsOnDial(DateTime.toParts(now)))
)
