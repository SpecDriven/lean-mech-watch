/** Properties of the per-frame arithmetic: how much to wind, and how the view eases. */
import * as gs from "@hegeldev/hegel/generators"
import { describe, expect, test } from "vitest"
import { easeViewBox, type ViewBox, WIND_TURNS_PER_SECOND, windRequest } from "../../src/app/frames.ts"
import { property } from "../support/property.ts"

describe("windRequest", () => {
  /** u per turn: this watch's, and other sizes of turn. */
  const revs = gs.oneOf(gs.just(216000), gs.integers({ minValue: 1, maxValue: 1_000_000 }))
  /** Queued winding is always a whole number of clicks' worth, so an even number of u. */
  const queues = gs.oneOf(
    gs.integers({ minValue: 0, maxValue: 1_080_000 }).map((n) => 2 * n),
    gs.sampledFrom([0, 2, 4, 3600, 216000])
  )
  const frames = gs.oneOf(gs.floats({ minValue: 0, maxValue: 0.1 }), gs.floats({ minValue: 0, maxValue: 5 }), gs.sampledFrom([0, 1 / 60, 0.1]))

  test("never asks for more than is queued", () =>
    property((tc) => {
      const queue = tc.draw(queues, "queue")
      expect(windRequest(queue, tc.draw(frames, "dt"), tc.draw(revs, "rev"))).toBeLessThanOrEqual(queue)
    }))

  test("asks for an even number of u, so the spring stays a whole number of beats", () =>
    property((tc) => {
      const r = windRequest(tc.draw(queues, "queue"), tc.draw(frames, "dt"), tc.draw(revs, "rev"))
      expect(Number.isInteger(r)).toBe(true)
      expect(r % 2).toBe(0)
    }))

  test("makes progress on every frame while anything is queued, however short the frame", () =>
    property((tc) => {
      const queue = tc.draw(queues, "queue")
      expect(windRequest(queue, tc.draw(frames, "dt"), tc.draw(revs, "rev"))).toBeGreaterThanOrEqual(Math.min(queue, 2))
    }))

  test("winds at 1.2 turns a second, to the nearest beat's worth", () =>
    property((tc) => {
      const dt = tc.draw(frames, "dt")
      const rev = tc.draw(revs, "rev")
      const asked = WIND_TURNS_PER_SECOND * rev * dt
      // with plenty queued: the nearest even number of u, and never less than one beat's worth
      expect(windRequest(100 * rev, dt, rev)).toBe(Math.max(2, 2 * Math.round(asked / 2)))
      expect(Math.abs(Math.max(2, asked) - windRequest(100 * rev, dt, rev))).toBeLessThanOrEqual(1 + 1e-6)
    }))

  test("a longer frame never winds less", () =>
    property((tc) => {
      const queue = tc.draw(queues, "queue")
      const rev = tc.draw(revs, "rev")
      const a = tc.draw(frames, "a")
      const b = tc.draw(frames, "b")
      expect(windRequest(queue, Math.min(a, b), rev)).toBeLessThanOrEqual(windRequest(queue, Math.max(a, b), rev))
    }))

  /** Wind a queue down frame by frame; returns what was asked for in all and how long it took. */
  const drain = (total: number, dts: ReadonlyArray<number>, rev: number) => {
    let queue = total
    let asked = 0
    let time = 0
    for (let i = 0; queue > 0; i++) {
      const r = windRequest(queue, dts[i % dts.length], rev)
      asked += r
      queue -= r
      time += dts[i % dts.length]
    }
    return { asked, time }
  }
  const frameRuns = gs.arrays(gs.floats({ minValue: 0.001, maxValue: 0.1 }), { minSize: 1, maxSize: 20 })

  test("empties the queue exactly: frame after frame the requests add up to what was queued", () =>
    property((tc) => {
      const total = tc.draw(gs.integers({ minValue: 0, maxValue: 216000 }).map((n) => 2 * n), "queue")
      expect(drain(total, tc.draw(frameRuns, "frames"), 216000).asked).toBe(total)
    }))

  test("takes as long as winding at 1.2 turns a second takes, give or take a frame and the rounding to whole beats", () =>
    property((tc) => {
      const total = tc.draw(gs.integers({ minValue: 0, maxValue: 216000 }).map((n) => 2 * n), "queue")
      const dts = tc.draw(frameRuns, "frames")
      const { time } = drain(total, dts, 216000)
      const ideal = total / (WIND_TURNS_PER_SECOND * 216000)
      // each frame's request is rounded by at most 1 u, of the 259 u or more a frame of a millisecond winds
      expect(time).toBeLessThanOrEqual(ideal * (1 + 1 / 258) + 0.1)
      expect(time).toBeGreaterThanOrEqual(ideal * (1 - 1 / 258) - 0.1)
    }))
})

describe("easeViewBox", () => {
  const component = gs.oneOf(gs.floats({ minValue: -2000, maxValue: 2000 }), gs.integers({ minValue: -500, maxValue: 500 }))
  const boxes = gs.tuples(component, component, component, component) as gs.PrintableGenerator<ViewBox>
  const frames = gs.oneOf(gs.floats({ minValue: 0, maxValue: 0.1 }), gs.floats({ minValue: 0, maxValue: 2 }), gs.sampledFrom([0, 1 / 60, 1 / 7, 1]))

  test("no component ever passes its target or moves away from it", () =>
    property((tc) => {
      const vb = tc.draw(boxes, "vb")
      const target = tc.draw(boxes, "target")
      const next = easeViewBox(vb, target, tc.draw(frames, "dt")).vb
      next.forEach((v, i) => {
        const slack = 1e-9
        expect(v).toBeGreaterThanOrEqual(Math.min(vb[i], target[i]) - slack)
        expect(v).toBeLessThanOrEqual(Math.max(vb[i], target[i]) + slack)
        expect(Math.abs(target[i] - v)).toBeLessThanOrEqual(Math.abs(target[i] - vb[i]))
      })
    }))

  test("says it moved exactly when the box changed", () =>
    property((tc) => {
      const vb = tc.draw(boxes, "vb")
      // often already there, or there in some components
      const target = tc.draw(gs.oneOf(boxes, gs.just(vb), boxes.map((t): ViewBox => [vb[0], t[1], vb[2], t[3]])), "target")
      const r = easeViewBox(vb, target, tc.draw(frames, "dt"))
      expect(r.moved).toBe(r.vb.some((v, i) => !Object.is(v + 0, vb[i] + 0)))
    }))

  test("a box on its target stays there and reports no movement", () =>
    property((tc) => {
      const vb = tc.draw(boxes, "vb")
      expect(easeViewBox(vb, vb, tc.draw(frames, "dt"))).toEqual({ vb, moved: false })
    }))

  test("a component within 0.05 of its target lands on it exactly", () =>
    property((tc) => {
      const target = tc.draw(boxes, "target")
      const near = target.map((t) => t + tc.draw(gs.floats({ minValue: -0.049, maxValue: 0.049 }))) as unknown as ViewBox
      expect(easeViewBox(near, target, tc.draw(frames, "dt")).vb).toEqual(target)
    }))

  test("after two and a half seconds of frames it is exactly on target", () =>
    property((tc) => {
      let vb = tc.draw(boxes, "vb")
      const target = tc.draw(boxes, "target")
      // e^(−7 × 2.5) of the largest distance a box can be from its target, 4000, is far inside the 0.05 that snaps
      const dts = tc.draw(gs.arrays(gs.floats({ minValue: 0.004, maxValue: 0.1 }), { minSize: 1, maxSize: 30 }), "frames")
      let time = 0
      for (let i = 0; time < 2.5; i++) {
        vb = easeViewBox(vb, target, dts[i % dts.length]).vb
        time += dts[i % dts.length]
      }
      expect(vb).toEqual(target)
    }))

  test("eases each component on its own: the others do not matter", () =>
    property((tc) => {
      const vb = tc.draw(boxes, "vb")
      const target = tc.draw(boxes, "target")
      const other = tc.draw(boxes, "other")
      const dt = tc.draw(frames, "dt")
      const i = tc.draw(gs.integers({ minValue: 0, maxValue: 3 }), "i")
      const mixedVb = other.map((v, j) => (j === i ? vb[i] : v)) as unknown as ViewBox
      const mixedTarget = other.map((v, j) => (j === i ? target[i] : v)) as unknown as ViewBox
      expect(easeViewBox(mixedVb, mixedTarget, dt).vb[i]).toBe(easeViewBox(vb, target, dt).vb[i])
    }))
})
