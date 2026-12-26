import { assert, describe, expect, it } from "@effect/vitest"
import { DateTime, Effect } from "effect"
import { TestClock } from "effect/testing"
import { secondsOnDial, secondsOnDialNow } from "../../src/time.ts"

describe("secondsOnDial", () => {
  it("is zero at midnight and at noon", () => {
    expect(secondsOnDial({ hour: 0, minute: 0, second: 0, millisecond: 0 })).toBe(0)
    expect(secondsOnDial({ hour: 12, minute: 0, second: 0, millisecond: 0 })).toBe(0)
  })

  it("counts hours, minutes, seconds and milliseconds on a 12-hour dial", () => {
    expect(secondsOnDial({ hour: 3, minute: 4, second: 5, millisecond: 250 })).toBe(3 * 3600 + 4 * 60 + 5.25)
    expect(secondsOnDial({ hour: 15, minute: 4, second: 5, millisecond: 250 })).toBe(3 * 3600 + 4 * 60 + 5.25)
    expect(secondsOnDial({ hour: 23, minute: 59, second: 59, millisecond: 999 })).toBe(43199.999)
  })
})

describe("secondsOnDialNow", () => {
  const at = Date.UTC(2026, 11, 25, 15, 4, 5, 250)

  it.effect("reads the clock in the current time zone", () =>
    Effect.gen(function*() {
      yield* TestClock.setTime(at)
      const utc = yield* secondsOnDialNow.pipe(Effect.provide(DateTime.layerCurrentZoneOffset(0)))
      assert.strictEqual(utc, 3 * 3600 + 4 * 60 + 5.25)
      const tokyo = yield* secondsOnDialNow.pipe(Effect.provide(DateTime.layerCurrentZoneOffset(9 * 3600 * 1000)))
      assert.strictEqual(tokyo, 0 * 3600 + 4 * 60 + 5.25)
      const india = yield* secondsOnDialNow.pipe(Effect.provide(DateTime.layerCurrentZoneOffset(5.5 * 3600 * 1000)))
      assert.strictEqual(india, 8 * 3600 + 34 * 60 + 5.25)
    }))

  it.effect("follows the clock", () =>
    Effect.gen(function*() {
      yield* TestClock.setTime(at)
      const zone = DateTime.layerCurrentZoneOffset(0)
      const before = yield* secondsOnDialNow.pipe(Effect.provide(zone))
      yield* TestClock.adjust("90 seconds")
      const after = yield* secondsOnDialNow.pipe(Effect.provide(zone))
      assert.strictEqual(after - before, 90)
    }))
})
