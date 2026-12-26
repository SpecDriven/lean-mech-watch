import { Effect, Fiber } from "effect"
import { afterEach, describe, expect, test, vi } from "vitest"
import {
  AnimationFrame,
  easeViewBox,
  type ViewBox,
  WIND_TURNS_PER_SECOND,
  windRequest
} from "../../src/app/frames.ts"

const REV = 216000

describe("windRequest", () => {
  test("winds 1.2 turns of the arbor per second", () => {
    expect(WIND_TURNS_PER_SECOND).toBe(1.2)
    expect(windRequest(REV, 1 / 60, REV)).toBe(4320)
    expect(windRequest(10 * REV, 1, REV)).toBe(1.2 * REV)
  })

  test("is an even number of u", () => {
    // 1.2 × 216000 × 0.0101 = 2617.92 → 1308.96 pairs → 1309 pairs
    expect(windRequest(REV, 0.0101, REV)).toBe(2618)
    expect(windRequest(REV, 0.01001, REV) % 2).toBe(0)
  })

  test("is at least one beat's worth, even in a frame of no duration", () => {
    expect(windRequest(REV, 0, REV)).toBe(2)
    expect(windRequest(REV, 1e-7, REV)).toBe(2)
  })

  test("is never more than is queued", () => {
    expect(windRequest(100, 1, REV)).toBe(100)
    expect(windRequest(1, 0, REV)).toBe(1)
    expect(windRequest(0, 1, REV)).toBe(0)
  })
})

describe("easeViewBox", () => {
  const from: ViewBox = [0, 0, 100, 100]
  const to: ViewBox = [10, -20, 50, 50]

  test("moves each component a fraction 7·dt of the way", () => {
    const { vb, moved } = easeViewBox(from, to, 0.1)
    expect(moved).toBe(true)
    expect(vb[0]).toBeCloseTo(7, 12)
    expect(vb[1]).toBeCloseTo(-14, 12)
    expect(vb[2]).toBeCloseTo(65, 12)
    expect(vb[3]).toBeCloseTo(65, 12)
  })

  test("never overshoots in a long frame", () => {
    expect(easeViewBox(from, to, 1)).toEqual({ vb: to, moved: true })
  })

  test("does not move in a frame of no duration", () => {
    expect(easeViewBox(from, to, 0)).toEqual({ vb: from, moved: false })
  })

  test("at the target nothing moves", () => {
    expect(easeViewBox(to, to, 0.1)).toEqual({ vb: to, moved: false })
  })

  test("components within 0.05 snap onto the target", () => {
    // 1/32 is under the threshold, 1/16 is over it (both exact in binary)
    const near: ViewBox = [10.03125, -20.03125, 50, 49.96875]
    // the snap is itself a move: the caller must redraw once more to land exactly on the target
    expect(easeViewBox(near, to, 0.001)).toEqual({ vb: to, moved: true })
    const one: ViewBox = [10.0625, -20, 50, 50]
    const out = easeViewBox(one, to, 0.1)
    expect(out.moved).toBe(true)
    expect(out.vb[0]).toBeCloseTo(10.0625 - 0.0625 * 0.7, 12)
    expect(out.vb.slice(1)).toEqual([-20, 50, 50])
  })
})

describe("AnimationFrame.layerBrowser", () => {
  afterEach(() => vi.unstubAllGlobals())

  const next = AnimationFrame.use((frames) => frames.next).pipe(Effect.provide(AnimationFrame.layerBrowser))
  const browser = () => {
    const requested = new Map<number, (t: number) => void>()
    const cancelled: Array<number> = []
    let ids = 40
    vi.stubGlobal("requestAnimationFrame", (cb: (t: number) => void) => {
      requested.set(++ids, cb)
      return ids
    })
    vi.stubGlobal("cancelAnimationFrame", (id: number) => {
      cancelled.push(id)
    })
    return { cancelled, requested }
  }

  test("next completes with the timestamp of the next animation frame", async () => {
    const { cancelled, requested } = browser()
    const fiber = Effect.runFork(next)
    expect([...requested.keys()]).toEqual([41])
    requested.get(41)!(1234.5)
    expect(await Effect.runPromise(Fiber.join(fiber))).toBe(1234.5)
    expect(cancelled).toEqual([])
  })

  test("an interrupted wait cancels its request", async () => {
    const { cancelled, requested } = browser()
    const fiber = Effect.runFork(next)
    expect([...requested.keys()]).toEqual([41])
    await Effect.runPromise(Fiber.interrupt(fiber))
    expect(cancelled).toEqual([41])
  })
})
