import { beforeEach, describe, expect, test } from "vitest"
import { WATCH_PROOFS, WATCH_SOURCE } from "../../src/generated/lean.ts"
import { poseOf, type SimState } from "../../src/model.ts"
import { HAIR_TURNS, type LiveExtra, makeParts, type Part, PHASE_TEXT } from "../../src/parts.ts"
import { initialState, setHands } from "../../src/simulation.ts"
import { model } from "../support/model.ts"

// rebuilt for every test: the table is then code these tests run, which is what mutation testing judges them on
let PARTS = makeParts(model)
beforeEach(() => {
  PARTS = makeParts(model)
})
const part = (id: string): Part => {
  const p = PARTS.find((x) => x.id === id)
  if (p === undefined) throw new Error("no part " + id)
  return p
}
const s0 = initialState(model, 1000.3, 5)
const extra: LiveExtra = { time: "12:03:20", winding: false }
const live = (id: string, s: SimState = s0, x: LiveExtra = extra): Record<string, string> =>
  Object.fromEntries(part(id).live.map(([label, value]) => [label, value(poseOf(model, s), s, x)]))

describe("the parts list", () => {
  test("has the fifteen parts in the order power flows", () => {
    expect(PARTS.map((p) => p.id)).toEqual([
      "mainspring",
      "barrel",
      "ratchet",
      "centre",
      "third",
      "fourth",
      "escape",
      "fork",
      "balance",
      "hairspring",
      "cannon",
      "minuteWheel",
      "hourWheel",
      "hands",
      "plate"
    ])
  })

  test("every part has a name, a spec, a role, a tooltip equation, maths, live rows and proofs", () => {
    for (const p of PARTS) {
      expect(p.name.length, p.id).toBeGreaterThan(0)
      expect(p.spec.length, p.id).toBeGreaterThan(0)
      expect(p.role.length, p.id).toBeGreaterThan(40)
      expect(p.tip.length, p.id).toBeGreaterThan(0)
      expect(p.math.length, p.id).toBeGreaterThan(0)
      expect(p.live.length, p.id).toBeGreaterThan(0)
      expect(p.proofs.length, p.id).toBeGreaterThan(0)
      expect(["blue", "brass", "steel", "muted"]).toContain(p.colour)
    }
  })

  test("every proof a part cites exists in watch.lean", () => {
    for (const p of PARTS) {
      for (const name of p.proofs) {
        expect(WATCH_PROOFS[name], p.id + " cites " + name).toBeTypeOf("string")
        expect(WATCH_SOURCE).toContain(WATCH_PROOFS[name])
      }
    }
  })

  test("specs quote the tooth counts from Lean", () => {
    expect(part("mainspring").spec).toBe("blued steel strip · 7 turns")
    expect(part("barrel").spec).toBe("72 teeth")
    expect(part("ratchet").spec).toBe("60 saw teeth · one pawl")
    expect(part("centre").spec).toBe("64 teeth · 12 leaves")
    expect(part("third").spec).toBe("60 teeth · 8 leaves")
    expect(part("fourth").spec).toBe("70 teeth · 8 leaves")
    expect(part("escape").spec).toBe("15 teeth · 7 leaves")
    expect(part("fork").spec).toBe("two ruby pallets · swings ±6°")
    expect(part("balance").spec).toBe("2.5 Hz · swings ±270°")
    expect(part("hairspring").spec).toBe("spiral spring · 7.5 coils")
    expect(part("cannon").spec).toBe("12 leaves · friction clutch")
    expect(part("minuteWheel").spec).toBe("36 teeth · 10 leaves")
    expect(part("hourWheel").spec).toBe("40 teeth")
    expect(HAIR_TURNS).toBe(7.5)
  })

  test("the fork's maths quotes the geometry of the escapement", () => {
    expect(part("fork").tip).toBe("φ = clamp(pin position, ±6°)")
    expect(part("fork").math[0]).toContain('<span class="n">26°</span>')
    expect(part("fork").math[1]).toContain('<span class="n">∓6°</span>')
    expect(part("fork").math[1]).toContain("<i>r</i> = 8.28 is the impulse-pin radius, <i>d</i> = 42 the fork-to-balance distance")
  })

  test("there is a description of every phase of the escapement", () => {
    expect(Object.keys(PHASE_TEXT).sort()).toEqual(["drop", "impulse", "locked", "stopped", "unlock"])
  })
})

describe("live values", () => {
  test("mainspring", () => {
    expect(live("mainspring")).toEqual({
      "Stored": "5.000 turns",
      "Stored, exact": "1\u2009080\u2009000 u",
      "Runs for another": "30 h 00 min",
      "State": "running"
    })
    expect(live("mainspring", { ...s0, powered: false, frozenE: 1001 })["State"]).toBe("starting")
    expect(live("mainspring", { ...s0, powered: false, frozenE: 1001, wound: 0 })["State"]).toBe("run down: wind it")
    expect(live("mainspring", { ...s0, powered: false, frozenE: 1001, wound: 1 })["State"]).toBe("run down: wind it")
    expect(live("mainspring", { ...s0, powered: false, frozenE: 1001, wound: 2 })["State"]).toBe("starting")
  })

  test("going train wheels: angle within ±180°, exact position, rate", () => {
    expect(live("barrel")).toEqual({
      "Angle now": "\u22123.34°",
      "θ(n) mod one turn": "213\u2009998 u",
      "Rate": "1 turn in 6 h, anticlockwise"
    })
    expect(live("centre")).toEqual({
      "Angle now": "+20.02°",
      "θ(n) mod one turn": "12\u2009012 u",
      "Rate": "1 turn per hour, clockwise"
    })
    expect(live("third")).toEqual({
      "Angle now": "\u2212160.16°",
      "θ(n) mod one turn": "119\u2009904 u",
      "Rate": "8 turns per hour, anticlockwise"
    })
    expect(live("fourth")).toEqual({
      "Angle now": "+121.20°",
      "θ(n) mod one turn": "72\u2009720 u",
      "Rate": "1 turn per minute, clockwise"
    })
  })

  test("escape wheel: step and holding pallet", () => {
    expect(live("escape")).toEqual({
      "Angle now": "\u2212132.00°",
      "Step, n mod 30": "11",
      "Held by": "exit pallet",
      "Rate": "10 turns per minute, anticlockwise"
    })
    expect(live("escape", { ...s0, b: 1001.3 })["Held by"]).toBe("entry pallet")
  })

  test("ratchet: clicks wound, arbor angle, pawl", () => {
    expect(live("ratchet")).toEqual({
      "Wound since page opened": "300 clicks = 5.00 turns",
      "Arbor angle": "356.66°",
      "Pawl": "seated against a tooth"
    })
    expect(live("ratchet", { ...s0, wound: 3599 })["Wound since page opened"]).toBe("0 clicks = 0.02 turns")
    expect(live("ratchet", s0, { time: "", winding: true })["Pawl"]).toBe("riding up a tooth")
  })

  test("fork: angle, stone in the wheel, phase", () => {
    expect(live("fork")).toEqual({
      "Fork angle φ": "\u22126.00°",
      "Stone in the wheel": "exit",
      "Now": PHASE_TEXT.locked
    })
    const other = live("fork", { ...s0, b: 1001.3 })
    expect(other["Fork angle φ"]).toBe("+6.00°")
    expect(other["Stone in the wheel"]).toBe("entry")
    expect(live("fork", { ...s0, b: 1002 })["Now"]).toBe(PHASE_TEXT.impulse)
    expect(live("fork", { ...s0, powered: false })["Now"]).toBe(PHASE_TEXT.stopped)
  })

  test("balance and hairspring", () => {
    expect(live("balance")).toEqual({
      "Angle θ": "+218.4°",
      "Amplitude": "270°",
      "Impulse pin": "clear of the fork (free swing)",
      "Beats completed, n": "1\u2009001"
    })
    expect(live("balance", { ...s0, b: 1002.01 })["Impulse pin"]).toBe("in the fork slot")
    expect(live("hairspring")).toEqual({
      "Twist θ": "+218.4°",
      "Restoring torque": "\u22123.812 × k",
      "Coils right now": "6.893"
    })
  })

  test("motion works: dial-side positions carry the slip", () => {
    const [, set] = setHands(model, s0, 1000.8 + 3000)
    expect(live("cannon", set)).toEqual({
      "Angle now": expect.any(String),
      "θ mod one turn": "48\u2009012 u",
      "Slipped on the arbor, s": "3\u2009000 u = 0 h 10 min ahead of the train",
      "Rate": "1 turn per hour, clockwise"
    })
    expect(live("minuteWheel", set)["θ mod one turn"]).toBe("199\u2009996 u")
    expect(live("minuteWheel", set)["Rate"]).toBe("1 turn in 3 h, anticlockwise")
    expect(live("hourWheel", set)["θ mod one turn"]).toBe("4\u2009001 u")
    expect(live("hourWheel", set)["Rate"]).toBe("1 turn in 12 h, clockwise")
    expect(live("cannon")["Angle now"]).toBe("+20.02°")
    expect(live("minuteWheel")["Angle now"]).toBe("\u22126.67°")
    expect(live("hourWheel")["Angle now"]).toBe("+1.67°")
  })

  test("hands", () => {
    expect(live("hands")).toEqual({
      "Time shown": "12:03:20",
      "Hour hand": "1.668°",
      "Minute hand": "20.02°",
      "Seconds hand": "121.2°",
      "Hands slipped, s": "0 u = 0 h 00 min ahead of the train"
    })
  })

  test("mainplate: the six centre distances", () => {
    expect(live("plate")).toEqual({
      "Barrel to centre": "3.2 × (72 + 12) / 2 = 134.4",
      "Centre to third": "2.6 × (64 + 8) / 2 = 93.6",
      "Third to fourth": "2.3 × (60 + 8) / 2 = 78.2",
      "Fourth to escape": "1.9 × (70 + 7) / 2 = 73.15",
      "Cannon to minute wheel": "2.5 × (12 + 36) / 2 = 60",
      "Minute pinion to hour wheel": "2.4 × (10 + 40) / 2 = 60"
    })
  })
})
