/** A clock for tests that are not effects themselves (property tests run synchronously). */
import { type Clock, Effect } from "effect"

/** A clock stopped at `ms` since the epoch. */
export const stoppedAt = (ms: number): Clock.Clock => {
  const nanos = BigInt(ms) * 1_000_000n
  return {
    currentTimeMillisUnsafe: () => ms,
    currentTimeMillis: Effect.succeed(ms),
    currentTimeNanosUnsafe: () => nanos,
    currentTimeNanos: Effect.succeed(nanos),
    monotonicTimeNanosUnsafe: () => nanos,
    monotonicTimeNanos: Effect.succeed(nanos),
    sleep: () => Effect.void
  }
}
