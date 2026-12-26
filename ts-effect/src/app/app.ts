/**
 * The page: inspector, controls and the frame loop.
 *
 * All motion comes from the `Simulation` service; all ratios come from Lean.
 * The program is scoped: closing its scope removes every listener and stops
 * the loop.
 */
import { DateTime, Effect, Fiber, Option } from "effect"
import { clock, escapeHtml, f, fmtInt, hms, leanHTML, parseTimeInput } from "../format.ts"
import { LEAN_VERSION, WATCH_PROOFS, WATCH_SOURCE } from "../generated/lean.ts"
import { type Pose, WatchModel } from "../model.ts"
import { type LiveExtra, makeParts, type Part } from "../parts.ts"
import { Simulation } from "../simulation.ts"
import { secondsOnDialNow } from "../time.ts"
import { byId, listen } from "./dom.ts"
import { buildDrawing } from "./drawing.ts"
import { AnimationFrame, easeViewBox, type ViewBox, windRequest } from "./frames.ts"

type ViewId = "whole" | "esc"

/** How long a touch label stays up. */
const TOUCH_TIP = "2600 millis"
/** How long the copy button reports its result. */
const COPY_NOTICE = "2500 millis"

export const app = Effect.gen(function*() {
  const W = yield* WatchModel
  const sim = yield* Simulation
  const frames = yield* AnimationFrame
  const zone = yield* DateTime.CurrentTimeZone
  const { BPS, esc: E, REV } = W

  const svg = yield* byId<SVGSVGElement>("mv")
  const detail = yield* byId("detail")
  const list = yield* byId("parts")
  const tip = yield* byId("tip")
  const stage = yield* byId("stage")
  const speedSeg = yield* byId("speedSeg")
  const viewSeg = yield* byId("viewSeg")
  const pauseBtn = yield* byId<HTMLButtonElement>("pauseBtn")
  const windBtn = yield* byId<HTMLButtonElement>("windBtn")
  const setNow = yield* byId("setNow")
  const setForm = yield* byId<HTMLFormElement>("setForm")
  const setTime = yield* byId<HTMLInputElement>("setTime")
  const setMsg = yield* byId("setMsg")
  const copyBtn = yield* byId("copyBtn")
  const srcPre = yield* byId("srcPre")
  const srcMeta = yield* byId("srcMeta")
  const leanBadge = yield* byId("leanBadge")
  const rTime = yield* byId("rTime")
  const rBeats = yield* byId("rBeats")
  const rReserve = yield* byId("rReserve")
  const rMeter = yield* byId("rMeter")

  const drawing = buildDrawing(svg, W)
  const PARTS = makeParts(W)
  const BY_ID = new Map<string, Part>(PARTS.map((p) => [p.id, p]))
  const reduce = typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches

  /* ---------------- inspector ---------------- */
  let pinned = "escape"
  let hovered: string | null = null
  let shown: string | null = null
  let liveNodes: Array<Element> = []

  const showDetail = (id: string): void => {
    if (shown === id) return
    const p = BY_ID.get(id)
    if (p === undefined) return
    shown = id
    let h = "<h3>" + escapeHtml(p.name) + '</h3><div class="spec">' + escapeHtml(p.spec) + '</div><p class="role">' +
      escapeHtml(p.role) + "</p>"
    h += '<div class="sub">Mathematical representation</div><ul class="eqs">' +
      p.math.map((m) => "<li>" + m + "</li>").join("") + "</ul>"
    h += '<div class="sub">Right now</div><dl class="live">' +
      p.live.map((r) => "<dt>" + escapeHtml(r[0]) + "</dt><dd></dd>").join("") + "</dl>"
    h += '<div class="sub">Lean proof</div>' + p.proofs.map((n) =>
      '<div class="proof"><header><b>' + escapeHtml(n) + "</b><span>✓ checked by Lean " + LEAN_VERSION +
      '</span></header><pre class="lean">' + leanHTML(WATCH_PROOFS[n] ?? "-- missing") + "</pre></div>"
    ).join("")
    detail.innerHTML = h
    liveNodes = Array.from(detail.querySelectorAll(".live dd"))
  }
  const refresh = (): void => {
    const hot = hovered
    svg.classList.toggle("has-hot", hot !== null)
    for (const id in drawing.partNodes) {
      for (const g of drawing.partNodes[id]) {
        g.classList.toggle("hot", id === hot)
        g.classList.toggle("sel", id === pinned)
      }
    }
    for (const b of list.querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.dataset.part === pinned))
    showDetail(hot ?? pinned)
    if (hot === null) tip.classList.remove("on")
  }
  const setHovered = (id: string | null): void => {
    hovered = id
    refresh()
  }
  const setPinned = (id: string): void => {
    pinned = id
    refresh()
  }

  for (const p of PARTS) {
    const li = document.createElement("li")
    const b = document.createElement("button")
    b.type = "button"
    b.dataset.part = p.id
    b.setAttribute("aria-pressed", "false")
    b.innerHTML = "<span>" + escapeHtml(p.name) + '</span><span class="dot" style="background:var(--' + p.colour +
      ')"></span>'
    li.appendChild(b)
    list.appendChild(li)
    yield* listen(b, "click", () => setPinned(p.id))
    yield* listen<PointerEvent>(b, "pointerenter", (e) => {
      if (e.pointerType === "mouse") setHovered(p.id)
    })
    yield* listen(b, "pointerleave", () => setHovered(null))
    yield* listen(b, "focus", () => setHovered(p.id))
    yield* listen(b, "blur", () => setHovered(null))
  }

  let tipPart: string | null = null
  const placeTip = (ev: MouseEvent, id: string): void => {
    const p = BY_ID.get(id)
    if (p === undefined) return
    const box = stage.getBoundingClientRect()
    if (tipPart !== id) {
      tip.innerHTML = "<b>" + escapeHtml(p.name) + '</b><span class="eq">' + p.tip + '</span><span class="now"></span>'
      tipPart = id
    }
    tip.classList.add("on")
    const tw = tip.offsetWidth
    const th = tip.offsetHeight
    let x = ev.clientX - box.left + 16
    let y = ev.clientY - box.top + 16
    if (x + tw > box.width - 6) x = ev.clientX - box.left - tw - 12
    if (y + th > box.height - 6) y = ev.clientY - box.top - th - 12
    tip.style.transform = "translate(" + Math.max(6, x) + "px," + Math.max(6, y) + "px)"
  }
  const partOf = (ev: Event): string | null => {
    const t = ev.target instanceof Element ? ev.target.closest<HTMLElement | SVGElement>("[data-part]") : null
    return t?.dataset.part ?? null
  }
  yield* listen<PointerEvent>(svg, "pointermove", (ev) => {
    if (ev.pointerType !== "mouse" && ev.pointerType !== "pen") return
    const id = partOf(ev)
    if (id !== hovered) setHovered(id)
    if (id !== null) placeTip(ev, id)
  })
  yield* listen(svg, "pointerleave", () => setHovered(null))
  let touchTip: Fiber.Fiber<void> | null = null
  yield* listen<PointerEvent>(svg, "click", (ev) => {
    const id = partOf(ev)
    if (id === null) return
    setPinned(id)
    if (ev.pointerType && ev.pointerType !== "mouse") {
      // touch: show the label where the finger was, for a moment
      setHovered(id)
      placeTip(ev, id)
      if (touchTip !== null) Effect.runFork(Fiber.interrupt(touchTip))
      touchTip = Effect.runFork(Effect.andThen(Effect.sleep(TOUCH_TIP), Effect.sync(() => setHovered(null))))
    }
  })
  yield* Effect.addFinalizer(() => touchTip === null ? Effect.void : Fiber.interrupt(touchTip))

  /* ---------------- simulation state and controls ---------------- */
  let speed = 1
  let view: ViewId = "whole"
  let windQueue = 0
  let winding = false
  let paused = false
  const VIEWS: Readonly<Record<ViewId, ViewBox>> = {
    whole: [-268, -268, 536, 536],
    esc: [E.P[0] - 92, E.P[1] - 86, 172, 172]
  }
  let vb: ViewBox = VIEWS.whole

  const setSpeed = (s: number): void => {
    speed = s
    for (const b of speedSeg.querySelectorAll("button")) b.setAttribute("aria-pressed", String(Number(b.dataset.speed) === s))
  }
  const setView = (vw: ViewId): void => {
    view = vw
    for (const b of viewSeg.querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.dataset.view === vw))
    if (reduce) {
      vb = VIEWS[vw]
      svg.setAttribute("viewBox", vb.map(f).join(" "))
    }
  }
  const setPaused = (pz: boolean): void => {
    paused = pz
    Effect.runSync(sim.setPaused(pz))
    pauseBtn.textContent = pz ? "Play" : "Pause"
  }

  const readouts = (p: Pose): void => {
    const time = clock(p.shownBeats / BPS)
    rTime.textContent = time
    rBeats.textContent = fmtInt(p.n)
    rReserve.textContent = p.storedU >= 2 ? hms(p.storedU / 2 / BPS) : "run down"
    rMeter.style.width = (100 * p.storedU / W.FULL).toFixed(1) + "%"
    windBtn.disabled = p.storedU >= W.FULL - 1 && windQueue === 0
    const extra: LiveExtra = { time, winding }
    const s = Effect.runSync(sim.state)
    const cur = shown === null ? undefined : BY_ID.get(shown)
    if (cur !== undefined) {
      cur.live.forEach((row, i) => {
        const tx = row[1](p, s, extra)
        const node = liveNodes[i]
        if (node !== undefined && node.textContent !== tx) node.textContent = tx
      })
    }
    if (hovered !== null && tipPart === hovered) {
      const now = tip.querySelector(".now")
      const row = BY_ID.get(hovered)?.live[0]
      if (now !== null && row !== undefined) now.textContent = row[0] + ": " + row[1](p, s, extra)
    }
  }
  const render = (): void => {
    const p = Effect.runSync(sim.pose)
    drawing.draw(p)
    readouts(p)
  }

  // setting the hands: the train runs on (< 1 min) to bring the seconds hand round, then the cannon pinion slips
  const setHandsTo = (sec: number): void => {
    const r = Effect.runSync(sim.setHands(sec * BPS))
    if (reduce) Effect.runSync(sim.settleSlip(0, true))
    const now = clock(Effect.runSync(sim.pose).shownBeats / BPS)
    setMsg.textContent = r.secondsSynced
      ? (r.ran ? "The train ran " + r.ran + " beats to bring the seconds hand round, then the" : "The") +
        " cannon pinion slipped on its arbor until the hands showed " + now + "."
      : "Hour and minute hands set to " + now +
        ". The spring is run down, so the seconds hand cannot be brought round: wind the watch."
    render()
  }

  yield* listen(speedSeg, "click", (e) => {
    const b = e.target instanceof Element ? e.target.closest("button") : null
    if (b) setSpeed(Number(b.dataset.speed))
  })
  yield* listen(viewSeg, "click", (e) => {
    const b = e.target instanceof Element ? e.target.closest("button") : null
    const vw = b?.dataset.view
    if (vw === "whole" || vw === "esc") setView(vw)
  })
  yield* listen(pauseBtn, "click", () => setPaused(!paused))
  yield* listen(windBtn, "click", () => {
    windQueue += REV
  })
  yield* listen(setNow, "click", () => {
    setHandsTo(Effect.runSync(Effect.provideService(secondsOnDialNow, DateTime.CurrentTimeZone, zone)))
  })
  yield* listen(setForm, "submit", (e) => {
    e.preventDefault()
    Option.match(parseTimeInput(setTime.value), {
      onNone: () => {
        setMsg.textContent = "Enter a time first, for example 10:10:00."
      },
      onSome: setHandsTo
    })
  })
  let copyNotice: Fiber.Fiber<void> | null = null
  yield* listen(copyBtn, "click", () => {
    if (copyNotice !== null) Effect.runFork(Fiber.interrupt(copyNotice))
    copyNotice = Effect.runFork(
      Effect.tryPromise(() => navigator.clipboard.writeText(WATCH_SOURCE)).pipe(
        Effect.match({
          onSuccess: () => "Copied",
          onFailure: () => "Copy failed: select the text below"
        }),
        Effect.tap((text) => Effect.sync(() => (copyBtn.textContent = text))),
        Effect.andThen(Effect.sleep(COPY_NOTICE)),
        Effect.andThen(Effect.sync(() => {
          copyBtn.textContent = "Copy Watch.lean"
        }))
      )
    )
  })
  yield* Effect.addFinalizer(() => copyNotice === null ? Effect.void : Fiber.interrupt(copyNotice))

  srcPre.innerHTML = leanHTML(WATCH_SOURCE)
  srcMeta.textContent = WATCH_SOURCE.split("\n").length + " lines · Lean " + LEAN_VERSION + " core, no Mathlib, no sorry"
  leanBadge.textContent = "✓ " + (WATCH_SOURCE.match(/^theorem /gm) ?? []).length + " theorems checked by Lean " +
    LEAN_VERSION

  /* ---------------- the frame loop ---------------- */
  let frameNo = 0
  const frame = Effect.fnUntraced(function*(dtRaw: number) {
    const dt = Math.min(0.1, dtRaw)
    winding = false
    if (windQueue > 0) {
      const want = windRequest(windQueue, dt, REV)
      const got = yield* sim.wind(want)
      windQueue -= want
      winding = got > 0
      if (got < want) windQueue = 0
    }
    // real elapsed time, so 1× stays on the clock after a pause in drawing
    yield* sim.step(Math.min(86400, dtRaw) * speed)
    yield* sim.settleSlip(dt, reduce)
    const eased = easeViewBox(vb, VIEWS[view], dt)
    vb = eased.vb
    if (eased.moved) svg.setAttribute("viewBox", vb.map(f).join(" "))
    const p = yield* sim.pose
    drawing.draw(p)
    if (frameNo++ % 2 === 0) readouts(p)
  })

  setPaused(reduce)
  refresh()
  render()

  let lastT = yield* frames.next
  return yield* Effect.forever(Effect.gen(function*() {
    const t = yield* frames.next
    const dtRaw = Math.max(0, (t - lastT) / 1000)
    lastT = t
    yield* frame(dtRaw)
  }))
})
