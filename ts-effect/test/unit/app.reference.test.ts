// @vitest-environment jsdom
/**
 * The ported page against the original, side by side.
 *
 * Both run in jsdom from the same index.html, with the clock stopped at the
 * same instant; both are fed the same animation frames and the same clicks.
 * After every step the two documents must be the same markup, character for
 * character: every path of the drawing, every transform, every readout.
 *
 * The one place the port means to differ is the `viewBox` while the view
 * eases: the original stops up to 0.05 units short of its target.
 */
import { DateTime, Effect, Fiber, Layer } from "effect"
import { readFileSync } from "node:fs"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { app } from "../../src/app/app.ts"
import { AnimationFrame } from "../../src/app/frames.ts"
import { WatchModel } from "../../src/model.ts"
import { Simulation } from "../../src/simulation.ts"
import { openOriginalPage, type OriginalPage } from "../support/original-page.ts"

const html = readFileSync("index.html", "utf8")
const START = Date.UTC(2026, 11, 25, 15, 4, 5, 250)
/** The original reads local time; the port is given the same zone. */
const LOCAL_OFFSET = -new Date(START).getTimezoneOffset() * 60_000

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

interface Pair {
  readonly original: OriginalPage
  readonly fiber: Fiber.Fiber<never, unknown>
  /** One animation frame at timestamp `t`, in both pages. */
  frame(t: number): Promise<void>
  /** Dispatch the same event on the element with this selector, in both pages. */
  fire(selector: string, type: string, init?: MouseEventInit & { pointerType?: string }): Promise<void>
  /** Set the value of an input, in both pages. */
  fill(selector: string, value: string): void
}

const start = async (): Promise<Pair> => {
  document.body.innerHTML = new DOMParser().parseFromString(html, "text/html").body.innerHTML
  const waiting: Array<(t: number) => void> = []
  const frames = Layer.succeed(
    AnimationFrame,
    AnimationFrame.of({
      next: Effect.callback<number>((resume) => {
        waiting.push((t) => resume(Effect.succeed(t)))
      })
    })
  )
  const layer = Simulation.layer.pipe(
    Layer.provideMerge(WatchModel.layer),
    Layer.provideMerge(DateTime.layerCurrentZoneOffset(LOCAL_OFFSET)),
    Layer.merge(frames)
  )
  const fiber = Effect.runFork(app.pipe(Effect.scoped, Effect.provide(layer)))
  await flush()
  const original = openOriginalPage(START)
  const event = (view: Window & typeof globalThis, type: string, init: MouseEventInit & { pointerType?: string }) => {
    const { pointerType, ...mouse } = init
    const ev = new view.MouseEvent(type, { bubbles: true, cancelable: true, ...mouse })
    if (pointerType !== undefined) Object.defineProperty(ev, "pointerType", { value: pointerType })
    return ev
  }
  return {
    original,
    fiber,
    frame: async (t) => {
      for (const deliver of waiting.splice(0)) deliver(t)
      original.frame(t)
      await flush()
    },
    fire: async (selector, type, init = {}) => {
      const ported = document.querySelector(selector)
      const theirs = original.document.querySelector(selector)
      if (ported === null || theirs === null) throw new Error("no element " + selector)
      ported.dispatchEvent(event(window, type, init))
      theirs.dispatchEvent(event(original.window, type, init))
      await flush()
    },
    fill: (selector, value) => {
      ;(document.querySelector(selector) as HTMLInputElement).value = value
      ;(original.document.querySelector(selector) as HTMLInputElement).value = value
    }
  }
}

/** A page's markup without what is allowed to differ: the script tags, and the view box (compared apart). */
const markup = (doc: Document): string => {
  const body = doc.body.cloneNode(true) as HTMLElement
  for (const script of Array.from(body.querySelectorAll("script"))) script.remove()
  body.querySelector("#mv")?.removeAttribute("viewBox")
  // the scripts are the last thing in the body: without them, what is left of their lines is blank space
  return body.innerHTML.trimEnd()
}

const viewBox = (doc: Document): Array<number> => (doc.querySelector("#mv")?.getAttribute("viewBox") ?? "").split(" ").map(Number)

/** Fail with the first place the two pages differ, in context. */
const expectSamePage = (pair: Pair, when: string): void => {
  const ours = markup(document)
  const theirs = markup(pair.original.document)
  if (ours !== theirs) {
    let i = 0
    while (i < ours.length && ours[i] === theirs[i]) i++
    const around = (s: string) => JSON.stringify(s.slice(Math.max(0, i - 160), i + 160))
    throw new Error(`${when}: the pages differ at character ${i}\n  port:     ${around(ours)}\n  original: ${around(theirs)}`)
  }
  const a = viewBox(document)
  const b = viewBox(pair.original.document)
  expect(a.length, when + ": viewBox").toBe(b.length)
  a.forEach((v, i) => expect(Math.abs(v - b[i]), when + ": viewBox").toBeLessThanOrEqual(0.05 + 1e-9))
}

let pair: Pair | undefined
const boot = async (): Promise<Pair> => {
  pair = await start()
  return pair
}
/** Run `count` frames `ms` apart starting after `from`; returns the last timestamp. */
const run = async (p: Pair, from: number, count: number, ms: number, when: string): Promise<number> => {
  let t = from
  for (let i = 0; i < count; i++) {
    t += ms
    await p.frame(t)
    expectSamePage(p, `${when}, frame ${i + 1}`)
  }
  return t
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] })
  vi.setSystemTime(START)
})
afterEach(async () => {
  if (pair) await Effect.runPromise(Fiber.interrupt(pair.fiber))
  pair = undefined
  vi.useRealTimers()
})

describe("the ported page is the original page", () => {
  test("as first drawn", async () => {
    const p = await boot()
    expect(markup(document).length).toBeGreaterThan(50_000)
    expectSamePage(p, "on load")
  })

  test("frame after frame, at a steady 60 a second and at uneven rates", async () => {
    const p = await boot()
    let t = await run(p, 0, 1, 0, "time base")
    t = await run(p, t, 40, 1000 / 60, "60 fps")
    t = await run(p, t, 12, 7.3, "fast frames")
    t = await run(p, t, 6, 250, "slow frames")
    await run(p, t, 2, 5 * 60_000, "after the tab was away")
  })

  test("with each part pinned in the inspector", async () => {
    const p = await boot()
    let t = await run(p, 0, 1, 0, "time base")
    const ids = Array.from(document.querySelectorAll<HTMLElement>("#parts button")).map((b) => b.dataset["part"])
    expect(ids).toHaveLength(15)
    for (const id of ids) {
      await p.fire(`#parts button[data-part="${id}"]`, "click")
      expectSamePage(p, `pinned ${id}`)
      t = await run(p, t, 3, 40, `pinned ${id}`)
    }
  })

  test("with a part clicked in the drawing", async () => {
    const p = await boot()
    const t = await run(p, 0, 1, 0, "time base")
    for (const id of ["barrel", "fork", "balance", "hands"]) {
      await p.fire(`#mv [data-part="${id}"]`, "click")
      expectSamePage(p, `clicked ${id}`)
    }
    await run(p, t, 3, 40, "after clicking parts")
  })

  test("with a part pointed at, in the list and in the drawing, and left again", async () => {
    const p = await boot()
    let t = await run(p, 0, 1, 0, "time base")
    await p.fire('#parts button[data-part="escape"]', "pointerenter", { pointerType: "mouse" })
    expectSamePage(p, "pointing at a list entry")
    t = await run(p, t, 3, 40, "pointing at a list entry")
    await p.fire('#parts button[data-part="escape"]', "pointerleave")
    expectSamePage(p, "left the list entry")
    await p.fire('#parts button[data-part="fork"]', "pointerenter", { pointerType: "touch" })
    expectSamePage(p, "touching a list entry")
    await p.fire('#mv [data-part="balance"]', "pointermove", { clientX: 120, clientY: 80 })
    expectSamePage(p, "pointing at the balance")
    t = await run(p, t, 4, 40, "pointing at the balance")
    await p.fire("#mv", "pointermove", { clientX: 2, clientY: 2 })
    expectSamePage(p, "pointing at the plate")
    await p.fire("#mv", "pointerleave")
    expectSamePage(p, "left the drawing")
    await p.fire('#parts button[data-part="third"]', "focus")
    expectSamePage(p, "focus on a list entry")
    await p.fire('#parts button[data-part="third"]', "blur")
    expectSamePage(p, "focus gone")
    await run(p, t, 2, 40, "afterwards")
  })

  test("with each part pointed at in the drawing in turn, by mouse", async () => {
    const p = await boot()
    let t = await run(p, 0, 1, 0, "time base")
    const ids = Array.from(document.querySelectorAll<HTMLElement>("#parts button"), (b) => b.dataset.part!)
    expect(ids).toHaveLength(15)
    for (const id of ids) {
      await p.fire(`#mv [data-part="${id}"]`, "pointermove", { pointerType: "mouse", clientX: 120, clientY: 80 })
      expect(document.querySelector("#tip b")?.textContent, id).toBe(
        document.querySelector(`#parts button[data-part="${id}"] span`)?.textContent
      )
      expectSamePage(p, "pointing at " + id)
      t = await run(p, t, 2, 40, "pointing at " + id)
      await p.fire(`#mv [data-part="${id}"]`, "pointermove", { pointerType: "pen", clientX: 124, clientY: 84 })
      expectSamePage(p, "moving on over " + id)
    }
    // the label of the last part stays behind, hidden, while another part is previewed from the list
    await p.fire("#mv", "pointerleave")
    await p.fire('#parts button[data-part="third"]', "focus")
    await run(p, t, 4, 40, "previewing from the list after pointing at the drawing")
  })

  test("at every speed", async () => {
    const p = await boot()
    let t = await run(p, 0, 1, 0, "time base")
    for (const speed of ["0.02", "60", "3600", "1"]) {
      await p.fire(`#speedSeg button[data-speed="${speed}"]`, "click")
      expectSamePage(p, `speed ${speed}`)
      t = await run(p, t, 12, 1000 / 60, `speed ${speed}`)
    }
  })

  test("paused, and playing again", async () => {
    const p = await boot()
    let t = await run(p, 0, 3, 20, "running")
    await p.fire("#pauseBtn", "click")
    expectSamePage(p, "paused")
    t = await run(p, t, 5, 20, "paused")
    await p.fire("#pauseBtn", "click")
    expectSamePage(p, "playing")
    await run(p, t, 5, 20, "playing")
  })

  test("while winding, one turn and then right up to full", async () => {
    const p = await boot()
    let t = await run(p, 0, 2, 20, "running")
    await p.fire("#windBtn", "click")
    t = await run(p, t, 60, 1000 / 60, "winding one turn")
    await p.fire("#windBtn", "click")
    await p.fire("#windBtn", "click")
    await p.fire("#windBtn", "click")
    await run(p, t, 40, 100, "winding to full")
    // three more turns were asked for and the spring had room for one: it took that and dropped the rest
    expect(document.querySelector("#rReserve")?.textContent).toMatch(/^41 h \d\d min/)
  })

  test("while the hands are set from the time field and sweep round", async () => {
    const p = await boot()
    let t = await run(p, 0, 2, 20, "running")
    for (const time of ["10:10:00", "03:04", "23:59:59", "00:00:00"]) {
      p.fill("#setTime", time)
      await p.fire("#setForm", "submit")
      expectSamePage(p, `set to ${time}`)
      t = await run(p, t, 25, 1000 / 60, `set to ${time}`)
    }
  })

  test("when the hands are set to now", async () => {
    const p = await boot()
    let t = await run(p, 0, 2, 20, "running")
    await p.fire('#speedSeg button[data-speed="3600"]', "click")
    t = await run(p, t, 5, 50, "running fast")
    await p.fire('#speedSeg button[data-speed="1"]', "click")
    await p.fire("#setNow", "click")
    expectSamePage(p, "set to now")
    await run(p, t, 30, 1000 / 60, "set to now")
  })

  test("while the view eases to the escapement and back", async () => {
    const p = await boot()
    let t = await run(p, 0, 2, 20, "running")
    await p.fire('#viewSeg button[data-view="esc"]', "click")
    expectSamePage(p, "escapement view")
    t = await run(p, t, 90, 1000 / 60, "easing to the escapement")
    await p.fire('#viewSeg button[data-view="whole"]', "click")
    await run(p, t, 90, 1000 / 60, "easing back")
  })

  test("as the watch runs down, stops, is wound again and restarts", async () => {
    const p = await boot()
    let t = await run(p, 0, 2, 20, "running")
    await p.fire('#speedSeg button[data-speed="3600"]', "click")
    // 30 hours of spring at an hour a second, in frames a tenth of a second apart
    t = await run(p, t, 330, 100, "running down")
    expect(document.querySelector("#rReserve")?.textContent).toBe("run down")
    await p.fire('#speedSeg button[data-speed="1"]', "click")
    t = await run(p, t, 10, 1000 / 60, "stopped")
    p.fill("#setTime", "06:30:00")
    await p.fire("#setForm", "submit")
    expectSamePage(p, "set while stopped")
    await p.fire("#windBtn", "click")
    await run(p, t, 120, 1000 / 60, "wound again")
  })

  test("after the source is copied, or cannot be", async () => {
    const p = await boot()
    await p.fire("#copyBtn", "click")
    await flush()
    await flush()
    expectSamePage(p, "after copying")
  })
})
