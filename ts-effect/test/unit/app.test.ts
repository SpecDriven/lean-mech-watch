// @vitest-environment jsdom
/** The page as a whole, in jsdom: real index.html, real model and simulation, frames fed by hand. */
import { DateTime, Effect, Exit, Fiber, Layer } from "effect"
import { readFileSync } from "node:fs"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { app } from "../../src/app/app.ts"
import { AnimationFrame } from "../../src/app/frames.ts"
import { WatchModel } from "../../src/model.ts"
import { Simulation } from "../../src/simulation.ts"

const html = readFileSync("index.html", "utf8")
// 15:04:05.250 UTC; the tests read the clock in UTC, so the dial starts at 3:04:05
const START = Date.UTC(2026, 11, 25, 15, 4, 5, 250)
const START_BEATS = Math.floor((3 * 3600 + 4 * 60 + 5.25) * 5)

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0))
const $ = (id: string) => document.getElementById(id)!
const text = (id: string) => $(id).textContent
/** A mouse-like event; jsdom has no PointerEvent, so `pointerType` is added by hand. */
const pointer = (type: string, init: MouseEventInit & { pointerType?: string } = {}) => {
  const { pointerType, ...mouse } = init
  const ev = new MouseEvent(type, { bubbles: true, cancelable: true, ...mouse })
  if (pointerType !== undefined) Object.defineProperty(ev, "pointerType", { value: pointerType })
  return ev
}
const click = (target: Element, init: MouseEventInit & { pointerType?: string } = {}) => {
  target.dispatchEvent(pointer("click", init))
}
const stageBox = (left: number, top: number, width: number, height: number) => {
  $("stage").getBoundingClientRect = () => ({ left, top, width, height }) as DOMRect
}
const button = (container: string, label: string) =>
  Array.from($(container).querySelectorAll("button")).find((b) => b.textContent === label)!

interface Running {
  readonly fiber: Fiber.Fiber<never, unknown>
  /**
   * Let the app draw at timestamp `t` (milliseconds). The readouts are refreshed on every second
   * frame only, so this delivers two frames with the same timestamp: one of them refreshes.
   */
  frame(t: number): Promise<void>
  /** Deliver exactly one animation frame. */
  oneFrame(t: number): Promise<void>
  readonly framesWaiting: () => number
}

const start = async (): Promise<Running> => {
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
    Layer.provideMerge(DateTime.layerCurrentZoneOffset(0)),
    Layer.merge(frames)
  )
  const fiber = Effect.runFork(app.pipe(Effect.scoped, Effect.provide(layer)))
  await flush()
  const oneFrame = async (t: number) => {
    for (const deliver of waiting.splice(0)) deliver(t)
    await flush()
  }
  const frame = async (t: number) => {
    await oneFrame(t)
    await oneFrame(t)
  }
  return { fiber, frame, oneFrame, framesWaiting: () => waiting.length }
}

let running: Running | undefined
const boot = async () => {
  running = await start()
  // the first frame only sets the time base
  await running.oneFrame(0)
  return running
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] })
  vi.setSystemTime(START)
})
afterEach(async () => {
  if (running) await Effect.runPromise(Fiber.interrupt(running.fiber))
  running = undefined
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe("on load", () => {
  test("lists the fifteen parts and draws each of them", async () => {
    await boot()
    const buttons = Array.from($("parts").querySelectorAll("button"))
    expect(buttons).toHaveLength(15)
    expect(buttons[0].textContent).toBe("Mainspring")
    expect(buttons[14].textContent).toBe("Mainplate")
    for (const b of buttons) {
      expect($("mv").querySelectorAll(`[data-part="${b.dataset["part"]}"]`).length, b.dataset["part"]).toBeGreaterThan(0)
    }
    expect($("mv").querySelectorAll('[data-part="hands"]')).toHaveLength(3)
  })

  test("the hands show the time of day and the watch is partly wound", async () => {
    await boot()
    expect(text("rTime")).toBe("3:04:05")
    expect(text("rBeats")).toBe((START_BEATS + 1).toLocaleString("en").replace(/,/g, "\u2009"))
    expect(text("rReserve")).toBe("30 h 00 min")
    expect($("rMeter").style.width).toBe("71.4%")
    expect(($("windBtn") as HTMLButtonElement).disabled).toBe(false)
    expect(text("pauseBtn")).toBe("Pause")
  })

  test("the escape wheel is selected, with its maths, live values and proofs", async () => {
    await boot()
    expect($("detail").querySelector("h3")!.textContent).toBe("Escape wheel and pinion")
    expect($("detail").querySelector(".spec")!.textContent).toBe("15 teeth · 7 leaves")
    expect($("detail").querySelectorAll(".eqs li")).toHaveLength(2)
    const labels = Array.from($("detail").querySelectorAll(".live dt"), (e) => e.textContent)
    expect(labels).toEqual(["Angle now", "Step, n mod 30", "Held by", "Rate"])
    const values = Array.from($("detail").querySelectorAll(".live dd"), (e) => e.textContent)
    expect(values[1]).toBe(String((START_BEATS + 1) % 30))
    expect(values[3]).toBe("10 turns per minute, anticlockwise")
    const proofs = Array.from($("detail").querySelectorAll(".proof header b"), (e) => e.textContent)
    expect(proofs).toEqual(["escape_step", "Esc.beats_count", "toothAtExit", "exactly_one_pallet"])
    expect($("detail").querySelector(".proof header span")!.textContent).toBe("✓ checked by Lean 4.37.1")
    expect($("detail").innerHTML).not.toContain("-- missing")
    expect($("detail").querySelector("pre.lean .k")!.textContent).toBe("theorem")
    expect(button("parts", "Escape wheel and pinion").getAttribute("aria-pressed")).toBe("true")
    expect($("parts").querySelectorAll('[aria-pressed="true"]')).toHaveLength(1)
    expect($("mv").querySelector('[data-part="escape"]')!.classList.contains("sel")).toBe(true)
    expect($("mv").querySelectorAll(".sel")).toHaveLength(1)
  })

  test("shows the Lean source and how many theorems it proves", async () => {
    await boot()
    expect(text("leanBadge")).toBe("✓ 39 theorems checked by Lean 4.37.1")
    expect(text("srcMeta")).toMatch(/^\d+ lines · Lean 4\.37\.1 core, no Mathlib, no sorry$/)
    expect(text("srcPre")).toContain("namespace Watch")
    expect($("srcPre").querySelectorAll("span.k").length).toBeGreaterThan(50)
  })

  test("every moving part has been placed", async () => {
    await boot()
    const turned = Array.from($("mv").querySelectorAll("g[transform^='rotate(']"))
    expect(turned.length).toBeGreaterThanOrEqual(15)
    for (const g of turned) expect(g.getAttribute("transform")).toMatch(/^rotate\(-?[\d.]+\)$/)
    for (const path of $("mv").querySelectorAll("path")) {
      expect(path.getAttribute("d") ?? "", path.parentElement!.outerHTML.slice(0, 80)).not.toMatch(/NaN|undefined/)
    }
    expect($("mv").querySelector('[data-part="hairspring"] path')!.getAttribute("d")!.length).toBeGreaterThan(1000)
    expect($("mv").querySelector('[data-part="mainspring"] path')!.getAttribute("d")!.length).toBeGreaterThan(1000)
  })

  test("fails with MissingElement, naming it, when the page lacks an element", async () => {
    document.body.innerHTML = new DOMParser().parseFromString(html, "text/html").body.innerHTML
    $("tip").remove()
    const layer = Simulation.layer.pipe(
      Layer.provideMerge(WatchModel.layer),
      Layer.provideMerge(DateTime.layerCurrentZoneOffset(0)),
      Layer.merge(Layer.succeed(AnimationFrame, AnimationFrame.of({ next: Effect.never })))
    )
    const exit = await Effect.runPromiseExit(Effect.flip(app.pipe(Effect.scoped, Effect.provide(layer))))
    expect(Exit.isSuccess(exit)).toBe(true)
    if (Exit.isSuccess(exit)) {
      expect(exit.value).toMatchObject({ _tag: "MissingElement", id: "tip" })
    }
  })
})

describe("running", () => {
  test("a second of frames is five beats and one second on the dial", async () => {
    const { frame } = await boot()
    for (let t = 100; t <= 1000; t += 100) await frame(t)
    expect(text("rTime")).toBe("3:04:06")
    expect(text("rBeats")).toBe((START_BEATS + 1 + 5).toLocaleString("en").replace(/,/g, "\u2009"))
  })

  test("asks for the next frame after each one", async () => {
    const { framesWaiting, oneFrame } = await boot()
    expect(framesWaiting()).toBe(1)
    await oneFrame(16)
    expect(framesWaiting()).toBe(1)
  })

  test("refreshes the readouts on every second frame", async () => {
    const { oneFrame } = await boot()
    await oneFrame(1000)
    expect(text("rTime")).toBe("3:04:06")
    await oneFrame(2000)
    expect(text("rTime")).toBe("3:04:06")
    await oneFrame(3000)
    expect(text("rTime")).toBe("3:04:08")
  })

  test("catches up with real time after a long gap between frames", async () => {
    const { frame } = await boot()
    await frame(60_000)
    expect(text("rTime")).toBe("3:05:05")
  })

  test("but by no more than a day per frame", async () => {
    const { frame } = await boot()
    click(button("speedSeg", "1/50×"))
    // 100 days between frames: counted as one day, which at 1/50× is 28 min 48 s
    await frame(100 * 86_400_000)
    expect(text("rTime")).toBe("3:32:53")
  })

  test("pause stops the watch; play starts it again", async () => {
    const { frame } = await boot()
    click($("pauseBtn"))
    expect(text("pauseBtn")).toBe("Play")
    await frame(5000)
    expect(text("rTime")).toBe("3:04:05")
    click($("pauseBtn"))
    expect(text("pauseBtn")).toBe("Pause")
    await frame(6000)
    expect(text("rTime")).toBe("3:04:06")
  })

  test("speed buttons scale time", async () => {
    const { frame } = await boot()
    click(button("speedSeg", "60×"))
    expect(button("speedSeg", "60×").getAttribute("aria-pressed")).toBe("true")
    expect(button("speedSeg", "1×").getAttribute("aria-pressed")).toBe("false")
    await frame(1000)
    expect(text("rTime")).toBe("3:05:05")
    click(button("speedSeg", "3600×"))
    expect(button("speedSeg", "60×").getAttribute("aria-pressed")).toBe("false")
    await frame(2000)
    expect(text("rTime")).toBe("4:05:05")
    click(button("speedSeg", "1/50×"))
    const before = text("rBeats")
    // a second at 1/50× is a tenth of a beat
    await frame(3000)
    expect(text("rBeats")).toBe(before)
    click(button("speedSeg", "1×"))
    await frame(4000)
    expect(text("rTime")).toBe("4:05:06")
  })

  test("winding one turn adds six hours of reserve, at 1.2 turns per second", async () => {
    const { frame } = await boot()
    click(button("speedSeg", "1/50×"))
    click($("windBtn"))
    // slow motion, so that the watch does not use up a countable amount while it is wound
    await frame(100)
    // 0.1 s at 1.2 turns/s: 0.12 turns of a spring that gives 6 h per turn = 43 min
    expect(text("rReserve")).toBe("30 h 43 min")
    for (let t = 200; t <= 900; t += 100) await frame(t)
    expect(text("rReserve")).toBe("36 h 00 min")
    await frame(1000)
    await frame(1100)
    expect(text("rReserve")).toBe("36 h 00 min")
    expect($("rMeter").style.width).toBe("85.7%")
  })

  test("the ratchet row shows the pawl riding while winding", async () => {
    const { frame } = await boot()
    click(button("parts", "Ratchet wheel and click"))
    const pawl = () => Array.from($("detail").querySelectorAll(".live dd"), (e) => e.textContent)[2]
    await frame(16)
    expect(pawl()).toBe("seated against a tooth")
    click($("windBtn"))
    await frame(32)
    expect(pawl()).toBe("riding up a tooth")
    for (let t = 100; t <= 1200; t += 100) await frame(t)
    expect(pawl()).toBe("seated against a tooth")
  })

  test("the spring cannot be overwound: the button is disabled when full", async () => {
    const { frame } = await boot()
    click(button("speedSeg", "1/50×"))
    for (let i = 0; i < 3; i++) click($("windBtn"))
    for (let t = 100; t <= 4000; t += 100) await frame(t)
    expect(text("rReserve")).toBe("42 h 00 min")
    expect($("rMeter").style.width).toBe("100%")
    expect(($("windBtn") as HTMLButtonElement).disabled).toBe(true)
    // what could not be wound in is not kept for later
    click(button("speedSeg", "3600×"))
    await frame(5000)
    expect(text("rReserve")).toBe("41 h 00 min")
    expect(($("windBtn") as HTMLButtonElement).disabled).toBe(false)
  })
})

describe("setting the hands", () => {
  const submit = (value: string) => {
    ;($("setTime") as HTMLInputElement).value = value
    const ev = new Event("submit", { bubbles: true, cancelable: true })
    $("setForm").dispatchEvent(ev)
    return ev
  }

  test("to a chosen time: the train runs on, then the cannon pinion slips", async () => {
    await boot()
    const ev = submit("10:10:00")
    expect(ev.defaultPrevented).toBe(true)
    expect(text("rTime")).toBe("10:10:00")
    // the watch is at beat phase …226.8 of 300 in its minute; the seconds hand reaches :00 273.2 beats on
    expect(text("setMsg")).toBe(
      "The train ran 273 beats to bring the seconds hand round, then the cannon pinion slipped on its arbor until the hands showed 10:10:00."
    )
  })

  test("the hands sweep round over the next frames rather than jumping", async () => {
    const { frame } = await boot()
    const hour = () => $("mv").querySelector('[data-part="hands"] g')!.getAttribute("transform")
    submit("10:10:00")
    const atOnce = hour()
    await frame(16)
    const moving = hour()
    for (let t = 100; t <= 4000; t += 100) await frame(t)
    const settled = hour()
    expect(moving).not.toBe(atOnce)
    expect(settled).not.toBe(moving)
    // hour hand at 10:10 is 305° round
    expect(Number(/rotate\((.*)\)/.exec(settled!)![1])).toBeCloseTo(305.1, 0)
  })

  test("with reduced motion the hands are at the new time at once", async () => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q === "(prefers-reduced-motion: reduce)" }))
    const { frame } = await boot()
    const hour = () => $("mv").querySelector('[data-part="hands"] g')!.getAttribute("transform")
    submit("10:10:00")
    const atOnce = hour()
    expect(Number(/rotate\((.*)\)/.exec(atOnce!)![1])).toBeCloseTo(305.1, 0)
    await frame(16)
    await frame(500)
    expect(hour()).toBe(atOnce)
  })

  test("to the time the seconds hand already shows: the train does not run, only the pinion slips", async () => {
    await boot()
    submit("10:10:00")
    submit("07:25:00")
    expect(text("rTime")).toBe("7:25:00")
    expect(text("setMsg")).toBe("The cannon pinion slipped on its arbor until the hands showed 7:25:00.")
  })

  test("to the device's time", async () => {
    const { frame } = await boot()
    submit("10:10:00")
    vi.setSystemTime(START + 3_600_000)
    await frame(16)
    click($("setNow"))
    expect(text("rTime")).toBe("4:04:05")
    expect(text("setMsg")).toContain("until the hands showed 4:04:05.")
  })

  test("an empty time is asked for again and nothing moves", async () => {
    await boot()
    const ev = submit("")
    expect(ev.defaultPrevented).toBe(true)
    expect(text("setMsg")).toBe("Enter a time first, for example 10:10:00.")
    expect(text("rTime")).toBe("3:04:05")
  })

  test("a run-down watch can only have its hour and minute hands set", async () => {
    const { frame } = await boot()
    click(button("speedSeg", "3600×"))
    // 30 h of reserve: run 31 h in frames of at most a day
    await frame(31_000)
    await frame(31_016)
    expect(text("rReserve")).toBe("run down")
    submit("10:10:00")
    expect(text("setMsg")).toMatch(
      /^Hour and minute hands set to 10:(09|10):\d\d\. The spring is run down, so the seconds hand cannot be brought round: wind the watch\.$/
    )
  })
})

describe("inspecting parts", () => {
  test("clicking a part in the list pins it", async () => {
    await boot()
    click(button("parts", "Pallet fork"))
    expect($("detail").querySelector("h3")!.textContent).toBe("Pallet fork")
    expect(button("parts", "Pallet fork").getAttribute("aria-pressed")).toBe("true")
    expect(button("parts", "Escape wheel and pinion").getAttribute("aria-pressed")).toBe("false")
    expect($("mv").querySelector('[data-part="fork"]')!.classList.contains("sel")).toBe(true)
    expect($("mv").querySelector('[data-part="escape"]')!.classList.contains("sel")).toBe(false)
  })

  test("clicking a part in the drawing pins it", async () => {
    await boot()
    click($("mv").querySelector('[data-part="balance"] circle')!)
    expect($("detail").querySelector("h3")!.textContent).toBe("Balance wheel")
    expect(button("parts", "Balance wheel").getAttribute("aria-pressed")).toBe("true")
  })

  test("live values keep up with the watch", async () => {
    const { frame } = await boot()
    click(button("parts", "Balance wheel"))
    const beats = () => Array.from($("detail").querySelectorAll(".live dd"), (e) => e.textContent)[3]
    await frame(16)
    const before = beats()
    await frame(1016)
    expect(Number(beats()!.replace(/\u2009/g, "")) - Number(before!.replace(/\u2009/g, ""))).toBe(5)
  })

  test("focusing a list entry previews that part without unpinning the selection", async () => {
    await boot()
    const b = button("parts", "Hairspring")
    b.dispatchEvent(new FocusEvent("focus"))
    expect($("detail").querySelector("h3")!.textContent).toBe("Hairspring")
    expect($("mv").classList.contains("has-hot")).toBe(true)
    expect($("mv").querySelector('[data-part="hairspring"]')!.classList.contains("hot")).toBe(true)
    expect($("mv").querySelectorAll(".hot")).toHaveLength(1)
    expect(button("parts", "Escape wheel and pinion").getAttribute("aria-pressed")).toBe("true")
    b.dispatchEvent(new FocusEvent("blur"))
    expect($("detail").querySelector("h3")!.textContent).toBe("Escape wheel and pinion")
    expect($("mv").classList.contains("has-hot")).toBe(false)
    expect($("mv").querySelectorAll(".hot")).toHaveLength(0)
  })

  test("pointing at a part with the mouse shows its tooltip with a live value; leaving hides it", async () => {
    const { frame } = await boot()
    const target = $("mv").querySelector('[data-part="fourth"] path')!
    stageBox(10, 20, 500, 400)
    target.dispatchEvent(pointer("pointermove", { pointerType: "mouse", clientX: 50, clientY: 60 }))
    expect($("tip").classList.contains("on")).toBe(true)
    expect($("tip").querySelector("b")!.textContent).toBe("Fourth wheel and pinion")
    expect($("tip").querySelector(".eq")!.innerHTML).toBe("θ<sub>fourth</sub> = +720·n u")
    // 16 px right of and below the pointer, in the stage's coordinates
    expect($("tip").style.transform).toBe("translate(56px, 56px)")
    expect($("detail").querySelector("h3")!.textContent).toBe("Fourth wheel and pinion")
    await frame(16)
    expect($("tip").querySelector(".now")!.textContent).toMatch(/^Angle now: [+\u2212]\d+\.\d\d°$/)
    target.dispatchEvent(pointer("pointermove", { pointerType: "pen", clientX: 70, clientY: 60 }))
    expect($("tip").style.transform).toBe("translate(76px, 56px)")
    $("mv").dispatchEvent(new MouseEvent("pointerleave"))
    expect($("tip").classList.contains("on")).toBe(false)
    expect($("detail").querySelector("h3")!.textContent).toBe("Escape wheel and pinion")
  })

  test("the tooltip flips to the other side of the pointer near the right and bottom edges, and stays on the stage", async () => {
    await boot()
    stageBox(0, 0, 500, 400)
    Object.defineProperty($("tip"), "offsetWidth", { value: 200, configurable: true })
    Object.defineProperty($("tip"), "offsetHeight", { value: 50 })
    const target = $("mv").querySelector('[data-part="fourth"] path')!
    const at = (clientX: number, clientY: number) => {
      target.dispatchEvent(pointer("pointermove", { pointerType: "mouse", clientX, clientY }))
      return $("tip").style.transform
    }
    expect(at(100, 100)).toBe("translate(116px, 116px)")
    // 278 + 16 + 200 = 494 = 500 − 6: just fits; one pixel further and it flips
    expect(at(278, 100)).toBe("translate(294px, 116px)")
    expect(at(279, 100)).toBe("translate(67px, 116px)")
    expect(at(100, 328)).toBe("translate(116px, 344px)")
    expect(at(100, 329)).toBe("translate(116px, 267px)")
    // flipped past the left edge: held 6 px in
    Object.defineProperty($("tip"), "offsetWidth", { value: 480 })
    expect(at(100, 100)).toBe("translate(6px, 116px)")
  })

  test("pointing at the drawing but at no part hovers nothing", async () => {
    await boot()
    $("mv").dispatchEvent(pointer("pointermove", { pointerType: "mouse" }))
    expect($("tip").classList.contains("on")).toBe(false)
    expect($("mv").classList.contains("has-hot")).toBe(false)
  })

  test("touch movement over the drawing does not hover", async () => {
    await boot()
    const move = pointer("pointermove", { pointerType: "touch" })
    $("mv").querySelector('[data-part="fourth"] path')!.dispatchEvent(move)
    expect($("tip").classList.contains("on")).toBe(false)
    expect($("detail").querySelector("h3")!.textContent).toBe("Escape wheel and pinion")
  })

  test("a mouse hover on a list entry previews it; a touch does not", async () => {
    await boot()
    const b = button("parts", "Barrel")
    b.dispatchEvent(pointer("pointerenter", { pointerType: "touch" }))
    expect($("detail").querySelector("h3")!.textContent).toBe("Escape wheel and pinion")
    b.dispatchEvent(pointer("pointerenter", { pointerType: "mouse" }))
    expect($("detail").querySelector("h3")!.textContent).toBe("Barrel")
    b.dispatchEvent(new MouseEvent("pointerleave"))
    expect($("detail").querySelector("h3")!.textContent).toBe("Escape wheel and pinion")
  })

  test("a mouse click on the drawing pins the part without putting up a label", async () => {
    await boot()
    click($("mv").querySelector('[data-part="balance"] circle')!, { pointerType: "mouse", clientX: 10, clientY: 10 })
    expect(button("parts", "Balance wheel").getAttribute("aria-pressed")).toBe("true")
    expect($("tip").classList.contains("on")).toBe(false)
    expect($("mv").classList.contains("has-hot")).toBe(false)
  })

  test("a click on the drawing but on no part leaves the selection alone", async () => {
    await boot()
    click($("mv"), { pointerType: "touch", clientX: 10, clientY: 10 })
    expect($("detail").querySelector("h3")!.textContent).toBe("Escape wheel and pinion")
    expect(button("parts", "Escape wheel and pinion").getAttribute("aria-pressed")).toBe("true")
    expect($("mv").querySelectorAll(".sel").length).toBeGreaterThan(0)
    expect($("tip").classList.contains("on")).toBe(false)
  })

  test("moving on within the same part keeps the live value in its tooltip", async () => {
    const { frame } = await boot()
    const target = $("mv").querySelector('[data-part="fourth"] path')!
    target.dispatchEvent(pointer("pointermove", { pointerType: "mouse", clientX: 50, clientY: 60 }))
    await frame(16)
    const now = $("tip").querySelector(".now")!
    expect(now.textContent).toMatch(/^Angle now: /)
    target.dispatchEvent(pointer("pointermove", { pointerType: "mouse", clientX: 52, clientY: 60 }))
    expect($("tip").querySelector(".now")).toBe(now)
    expect(now.textContent).toMatch(/^Angle now: /)
  })

  test("the tooltip is placed, and flipped, in the stage's own coordinates", async () => {
    await boot()
    stageBox(10, 20, 500, 400)
    Object.defineProperty($("tip"), "offsetWidth", { value: 200 })
    Object.defineProperty($("tip"), "offsetHeight", { value: 50 })
    const target = $("mv").querySelector('[data-part="fourth"] path')!
    const at = (clientX: number, clientY: number) => {
      target.dispatchEvent(pointer("pointermove", { pointerType: "mouse", clientX, clientY }))
      return $("tip").style.transform
    }
    // 288 − 10 + 16 + 200 = 494 just fits; one pixel further flips to 289 − 10 − 200 − 12
    expect(at(288, 100)).toBe("translate(294px, 96px)")
    expect(at(289, 100)).toBe("translate(67px, 96px)")
    // 348 − 20 + 16 + 50 = 394 just fits; one pixel further flips to 349 − 20 − 50 − 12
    expect(at(100, 348)).toBe("translate(106px, 344px)")
    expect(at(100, 349)).toBe("translate(106px, 267px)")
  })

  test("a tap lights the part up while its label shows", async () => {
    await boot()
    click($("mv").querySelector('[data-part="barrel"] path')!, { pointerType: "touch", clientX: 10, clientY: 10 })
    expect($("mv").classList.contains("has-hot")).toBe(true)
    expect($("mv").querySelector('[data-part="barrel"]')!.classList.contains("hot")).toBe(true)
  })

  test("a second tap keeps its label for a full moment of its own", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] })
    vi.setSystemTime(START)
    document.body.innerHTML = ""
    const pending = start()
    await vi.advanceTimersByTimeAsync(1)
    running = await pending
    click($("mv").querySelector('[data-part="barrel"] path')!, { pointerType: "touch", clientX: 10, clientY: 10 })
    await vi.advanceTimersByTimeAsync(2000)
    click($("mv").querySelector('[data-part="fourth"] path')!, { pointerType: "touch", clientX: 10, clientY: 10 })
    // the first tap's moment runs out here; the second tap's has 1.6 s to go
    await vi.advanceTimersByTimeAsync(1000)
    expect($("tip").classList.contains("on")).toBe(true)
    expect($("tip").querySelector("b")!.textContent).toBe("Fourth wheel and pinion")
    await vi.advanceTimersByTimeAsync(1700)
    expect($("tip").classList.contains("on")).toBe(false)
  })

  test("a tap on the drawing pins the part and shows its label for a moment", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] })
    vi.setSystemTime(START)
    document.body.innerHTML = ""
    const pending = start()
    await vi.advanceTimersByTimeAsync(1)
    running = await pending
    click($("mv").querySelector('[data-part="barrel"] path')!, { pointerType: "touch", clientX: 10, clientY: 10 })
    expect($("detail").querySelector("h3")!.textContent).toBe("Barrel")
    expect($("tip").classList.contains("on")).toBe(true)
    await vi.advanceTimersByTimeAsync(2500)
    expect($("tip").classList.contains("on")).toBe(true)
    await vi.advanceTimersByTimeAsync(200)
    expect($("tip").classList.contains("on")).toBe(false)
    expect(button("parts", "Barrel").getAttribute("aria-pressed")).toBe("true")
  })
})

describe("view", () => {
  test("eases to the escapement and back", async () => {
    const { frame, oneFrame } = await boot()
    expect($("mv").getAttribute("viewBox")).toBe("-268 -268 536 536")
    click(button("viewSeg", "Escapement"))
    expect(button("viewSeg", "Escapement").getAttribute("aria-pressed")).toBe("true")
    expect(button("viewSeg", "Whole movement").getAttribute("aria-pressed")).toBe("false")
    await oneFrame(16)
    const partway = $("mv").getAttribute("viewBox")!.split(" ").map(Number)
    expect(partway[2]).toBeLessThan(536)
    expect(partway[2]).toBeGreaterThan(172)
    for (let t = 100; t <= 3000; t += 100) await frame(t)
    expect($("mv").getAttribute("viewBox")).toBe("-199.474 1.094 172 172")
    click(button("viewSeg", "Whole movement"))
    for (let t = 3100; t <= 6000; t += 100) await frame(t)
    expect($("mv").getAttribute("viewBox")).toBe("-268 -268 536 536")
  })

  test("a click between the view buttons changes nothing", async () => {
    const { frame } = await boot()
    click($("viewSeg"))
    expect(button("viewSeg", "Whole movement").getAttribute("aria-pressed")).toBe("true")
    expect(button("viewSeg", "Escapement").getAttribute("aria-pressed")).toBe("false")
    for (let t = 100; t <= 500; t += 100) await frame(t)
    expect($("mv").getAttribute("viewBox")).toBe("-268 -268 536 536")
  })

  test("with reduced motion the view jumps and the watch starts paused", async () => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q === "(prefers-reduced-motion: reduce)" }))
    await boot()
    expect(text("pauseBtn")).toBe("Play")
    click(button("viewSeg", "Escapement"))
    expect($("mv").getAttribute("viewBox")).toBe("-199.474 1.094 172 172")
    click(button("viewSeg", "Whole movement"))
    expect($("mv").getAttribute("viewBox")).toBe("-268 -268 536 536")
  })
})

describe("copying the source", () => {
  test("reports success", async () => {
    const writeText = vi.fn(() => Promise.resolve())
    vi.stubGlobal("navigator", { clipboard: { writeText } })
    await boot()
    click($("copyBtn"))
    await flush()
    expect(writeText).toHaveBeenCalledOnce()
    expect((writeText.mock.calls[0] as unknown as [string])[0]).toContain("namespace Watch")
    expect(text("copyBtn")).toBe("Copied")
  })

  test("reports failure when the clipboard is unavailable", async () => {
    vi.stubGlobal("navigator", {})
    await boot()
    click($("copyBtn"))
    await flush()
    expect(text("copyBtn")).toBe("Copy failed: select the text below")
  })

  test("the button text returns after two and a half seconds", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] })
    vi.setSystemTime(START)
    vi.stubGlobal("navigator", { clipboard: { writeText: () => Promise.resolve() } })
    const pending = start()
    await vi.advanceTimersByTimeAsync(1)
    running = await pending
    click($("copyBtn"))
    await vi.advanceTimersByTimeAsync(2400)
    expect(text("copyBtn")).toBe("Copied")
    await vi.advanceTimersByTimeAsync(200)
    expect(text("copyBtn")).toBe("Copy Watch.lean")
  })

  test("copying again starts the two and a half seconds afresh", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] })
    vi.setSystemTime(START)
    vi.stubGlobal("navigator", { clipboard: { writeText: () => Promise.resolve() } })
    const pending = start()
    await vi.advanceTimersByTimeAsync(1)
    running = await pending
    click($("copyBtn"))
    await vi.advanceTimersByTimeAsync(2000)
    click($("copyBtn"))
    // the first copy's notice would end here; the second has 1.5 s to go
    await vi.advanceTimersByTimeAsync(1000)
    expect(text("copyBtn")).toBe("Copied")
    await vi.advanceTimersByTimeAsync(1600)
    expect(text("copyBtn")).toBe("Copy Watch.lean")
  })
})

describe("shutting down", () => {
  test("interrupting the program removes its listeners and stops asking for frames", async () => {
    const { fiber, frame, framesWaiting } = await boot()
    await Effect.runPromise(Fiber.interrupt(fiber))
    running = undefined
    click($("pauseBtn"))
    expect(text("pauseBtn")).toBe("Pause")
    click(button("parts", "Pallet fork"))
    expect($("detail").querySelector("h3")!.textContent).toBe("Escape wheel and pinion")
    const waiting = framesWaiting()
    await frame(1000)
    expect(framesWaiting()).toBeLessThanOrEqual(waiting)
    expect(text("rTime")).toBe("3:04:05")
  })

  test("a label put up by a tap is left alone once the program has stopped", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] })
    vi.setSystemTime(START)
    document.body.innerHTML = ""
    const pending = start()
    await vi.advanceTimersByTimeAsync(1)
    const { fiber } = await pending
    click($("mv").querySelector('[data-part="barrel"] path')!, { pointerType: "touch", clientX: 10, clientY: 10 })
    expect($("tip").classList.contains("on")).toBe(true)
    const stopping = Effect.runPromise(Fiber.interrupt(fiber))
    await vi.advanceTimersByTimeAsync(1)
    await stopping
    await vi.advanceTimersByTimeAsync(5000)
    expect($("tip").classList.contains("on")).toBe(true)
    expect($("mv").classList.contains("has-hot")).toBe(true)
  })

  test("the copy button's text is left alone once the program has stopped", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] })
    vi.setSystemTime(START)
    vi.stubGlobal("navigator", { clipboard: { writeText: () => Promise.resolve() } })
    document.body.innerHTML = ""
    const pending = start()
    await vi.advanceTimersByTimeAsync(1)
    const { fiber } = await pending
    click($("copyBtn"))
    await vi.advanceTimersByTimeAsync(100)
    expect(text("copyBtn")).toBe("Copied")
    const stopping = Effect.runPromise(Fiber.interrupt(fiber))
    await vi.advanceTimersByTimeAsync(1)
    await stopping
    await vi.advanceTimersByTimeAsync(5000)
    expect(text("copyBtn")).toBe("Copied")
  })
})
