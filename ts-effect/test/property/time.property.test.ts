/** Properties of reading the time of day off a 12-hour dial, with the clock and the time zone supplied by Effect. */
import * as gs from "@hegeldev/hegel/generators"
import { Clock, DateTime, Effect, type Layer } from "effect"
import { describe, expect, test } from "vitest"
import { clock } from "../../src/format.ts"
import { mod } from "../../src/geometry.ts"
import { secondsOnDial, secondsOnDialNow } from "../../src/time.ts"
import { stoppedAt } from "../support/clock.ts"
import { property } from "../support/property.ts"

const HALF_DAY = 43_200

const dialAt = <E>(ms: number, zone: Layer.Layer<DateTime.CurrentTimeZone, E>): number =>
  Effect.runSync(secondsOnDialNow.pipe(Effect.provide(zone), Effect.provideService(Clock.Clock, stoppedAt(ms))))

/** Any instant from 1900 to 2200, to the millisecond. */
const instants = gs.integers({ minValue: Date.UTC(1900, 0, 1), maxValue: Date.UTC(2200, 0, 1) })

describe("secondsOnDial", () => {
  const timesOfDay = gs.record({
    hour: gs.integers({ minValue: 0, maxValue: 23 }),
    minute: gs.integers({ minValue: 0, maxValue: 59 }),
    second: gs.integers({ minValue: 0, maxValue: 59 }),
    millisecond: gs.integers({ minValue: 0, maxValue: 999 })
  })

  test("is on the dial: from 0 up to, not including, twelve hours", () =>
    property((tc) => {
      const s = secondsOnDial(tc.draw(timesOfDay, "t"))
      expect(s).toBeGreaterThanOrEqual(0)
      expect(s).toBeLessThan(HALF_DAY)
    }))

  test("morning and afternoon read the same", () =>
    property((tc) => {
      const t = tc.draw(timesOfDay, "t")
      expect(secondsOnDial({ ...t, hour: (t.hour + 12) % 24 })).toBe(secondsOnDial(t))
    }))

  test("is the time of day in milliseconds, twelve hours at a time", () =>
    property((tc) => {
      const t = tc.draw(timesOfDay, "t")
      const ms = ((t.hour * 60 + t.minute) * 60 + t.second) * 1000 + t.millisecond
      expect(Math.round(secondsOnDial(t) * 1000)).toBe(ms % (HALF_DAY * 1000))
    }))

  test("a later time of day in the same half of the day reads later", () =>
    property((tc) => {
      const a = tc.draw(timesOfDay, "a")
      const b = tc.draw(timesOfDay, "b")
      tc.assume(a.hour < 12 === b.hour < 12)
      const order = (t: typeof a) => ((t.hour * 60 + t.minute) * 60 + t.second) * 1000 + t.millisecond
      expect(Math.sign(secondsOnDial(a) - secondsOnDial(b))).toBe(Math.sign(order(a) - order(b)))
    }))

  test("shows as the clock reading of that time", () =>
    property((tc) => {
      const t = tc.draw(timesOfDay, "t")
      const two = (n: number) => String(n).padStart(2, "0")
      expect(clock(secondsOnDial(t))).toBe(`${t.hour % 12 || 12}:${two(t.minute)}:${two(t.second)}`)
    }))
})

describe("secondsOnDialNow", () => {
  test("at a fixed offset from UTC it is the shifted instant, twelve hours at a time", () =>
    property((tc) => {
      const ms = tc.draw(instants, "instant")
      // real offsets are quarter hours between −12 h and +14 h
      const offset = tc.draw(gs.integers({ minValue: -48, maxValue: 56 }), "quarter hours") * 900_000
      expect(Math.round(dialAt(ms, DateTime.layerCurrentZoneOffset(offset)) * 1000)).toBe(mod(ms + offset, HALF_DAY * 1000))
    }))

  test("in a named zone it agrees with the wall clock there, daylight saving included", () =>
    property((tc) => {
      const ms = tc.draw(instants, "instant")
      const zone = tc.draw(
        gs.sampledFrom(["UTC", "Europe/Berlin", "America/New_York", "Asia/Kolkata", "Australia/Lord_Howe", "Pacific/Chatham", "America/St_Johns", "Asia/Kathmandu", "Pacific/Apia"]),
        "zone"
      )
      const parts = new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" })
        .formatToParts(new Date(ms))
      const part = (type: string) => Number(parts.find((p) => p.type === type)!.value)
      const wall = (part("hour") % 12) * 3600 + part("minute") * 60 + part("second")
      expect(Math.floor(dialAt(ms, DateTime.layerCurrentZoneNamed(zone)) + 1e-9)).toBe(wall)
    }, 500))

  test("a second later it reads a second later", () =>
    property((tc) => {
      const ms = tc.draw(instants, "instant")
      const zone = DateTime.layerCurrentZoneOffset(tc.draw(gs.integers({ minValue: -48, maxValue: 56 }), "quarter hours") * 900_000)
      const later = Math.round(dialAt(ms + 1000, zone) * 1000)
      expect(mod(later - Math.round(dialAt(ms, zone) * 1000), HALF_DAY * 1000)).toBe(1000)
    }))
})
