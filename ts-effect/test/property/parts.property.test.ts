/** Properties of the inspector's live values: whatever the watch is doing, every row is a sensible reading of it. */
import * as gs from "@hegeldev/hegel/generators"
import { describe, expect, test } from "vitest"
import { clock, fmtInt, hms } from "../../src/format.ts"
import { poseOf } from "../../src/model.ts"
import { type LiveExtra, makeParts, type Part, PHASE_TEXT } from "../../src/parts.ts"
import { initialState } from "../../src/simulation.ts"
import { drawReachable } from "../support/generators.ts"
import { model } from "../support/model.ts"
import { property } from "../support/property.ts"

const PARTS = makeParts(model)
const part = (id: string): Part => PARTS.find((p) => p.id === id)!

const drawReading = (tc: Parameters<Parameters<typeof property>[0]>[0]) => {
  const s = drawReachable(tc, model, 20)
  const p = poseOf(model, s)
  const extra: LiveExtra = { time: clock(p.shownBeats / model.BPS), winding: tc.draw(gs.booleans(), "winding") }
  const live = (id: string): Record<string, string> =>
    Object.fromEntries(part(id).live.map(([label, value]) => [label, value(p, s, extra)]))
  return { s, p, extra, live }
}

/** A signed reading like "+12.50°" or "−3.1°" as a number. */
const signedNumber = (text: string): number => {
  const m = /^([+\u2212])(\d+(?:\.\d+)?)/.exec(text)
  if (m === null) throw new Error("not a signed number: " + text)
  return (m[1] === "\u2212" ? -1 : 1) * Number(m[2])
}
const plainInt = (text: string): number => Number(text.replace(/\u2009/g, "").replace(/ u$/, ""))

describe("live values", () => {
  test("every row of every part is a finished piece of text", () =>
    property((tc) => {
      const { live } = drawReading(tc)
      for (const { id } of PARTS) {
        for (const [label, text] of Object.entries(live(id))) {
          expect(text.length, `${id} / ${label}`).toBeGreaterThan(0)
          expect(text, `${id} / ${label}`).not.toMatch(/NaN|undefined|Infinity|null|\[object/)
        }
      }
    }))

  test("angles are shown within half a turn either way", () =>
    property((tc) => {
      const { live } = drawReading(tc)
      for (const id of ["barrel", "centre", "third", "fourth", "escape", "cannon", "minuteWheel", "hourWheel"]) {
        const shown = signedNumber(live(id)["Angle now"])
        expect(Math.abs(shown), id).toBeLessThanOrEqual(180)
      }
    }))

  test("the angle shown is the arbor's angle, to the hundredth of a degree shown", () =>
    property((tc) => {
      const { live, p } = drawReading(tc)
      const arbor = { barrel: "barrel", centre: "centre", third: "third", fourth: "fourth", escape: "escape", cannon: "cannon", minuteWheel: "minuteWheel", hourWheel: "hour" } as const
      for (const [id, a] of Object.entries(arbor)) {
        const off = Math.abs(signedNumber(live(id)["Angle now"]) - p.ang[a]) % 360
        expect(Math.min(off, 360 - off), id).toBeLessThanOrEqual(0.005 + 1e-6)
      }
    }))

  test("exact positions are whole u within one turn", () =>
    property((tc) => {
      const { live } = drawReading(tc)
      const rows = [
        ...["barrel", "centre", "third", "fourth"].map((id) => live(id)["θ(n) mod one turn"]),
        ...["cannon", "minuteWheel", "hourWheel"].map((id) => live(id)["θ mod one turn"])
      ]
      for (const row of rows) {
        expect(row).toMatch(/^\d{1,3}(\u2009\d{3})* u$/)
        expect(plainInt(row)).toBeLessThan(model.REV)
      }
    }))

  test("the mainspring's readings are the pose's spring, said three ways", () =>
    property((tc) => {
      const { live, p } = drawReading(tc)
      const rows = live("mainspring")
      expect(rows["Stored, exact"]).toBe(fmtInt(p.storedU) + " u")
      expect(rows["Stored"]).toMatch(/^\d\.\d{3} turns$/)
      expect(Math.abs(Number(rows["Stored"].split(" ")[0]) - p.storedU / model.REV)).toBeLessThanOrEqual(0.0005 + 2 / model.REV)
      expect(rows["Runs for another"]).toBe(hms(p.storedU / 2 / model.BPS))
    }))

  test("the mainspring says running, starting or run down, and which is decided by power and spring alone", () =>
    property((tc) => {
      const { live, p } = drawReading(tc)
      expect(live("mainspring")["State"]).toBe(p.powered ? "running" : p.storedU >= 2 ? "starting" : "run down: wind it")
    }))

  test("the escape wheel's step counts half-teeth round the wheel", () =>
    property((tc) => {
      const { live, p } = drawReading(tc)
      const step = Number(live("escape")["Step, n mod 30"])
      expect(step).toBe(p.n % (2 * model.K.escapeTeeth))
      expect(live("escape")["Held by"]).toBe(p.lockedOnEntry ? "entry pallet" : "exit pallet")
    }))

  test("the fork names the phase of the beat and the stone that is in the wheel", () =>
    property((tc) => {
      const { live, p } = drawReading(tc)
      const rows = live("fork")
      expect(rows["Now"]).toBe(PHASE_TEXT[p.phase])
      expect(rows["Stone in the wheel"]).toBe(p.phi > 0 ? "entry" : "exit")
      expect(Math.abs(signedNumber(rows["Fork angle φ"]) - p.phi)).toBeLessThanOrEqual(0.005 + 1e-9)
    }))

  test("the balance counts the beats and says whether the pin is in the slot", () =>
    property((tc) => {
      const { live, p } = drawReading(tc)
      const rows = live("balance")
      expect(rows["Beats completed, n"]).toBe(fmtInt(p.n))
      expect(rows["Impulse pin"]).toBe(Math.abs(p.theta) < model.thetaLdeg ? "in the fork slot" : "clear of the fork (free swing)")
    }))

  test("the ratchet counts whole clicks wound, and the pawl rides only while winding", () =>
    property((tc) => {
      const { live, s, extra } = drawReading(tc)
      const rows = live("ratchet")
      const click = model.REV / model.K.ratchetTeeth
      expect(rows["Wound since page opened"]).toMatch(new RegExp(`^${Math.floor(s.wound / click)} clicks = \\d+\\.\\d\\d turns$`))
      expect(rows["Pawl"]).toBe(extra.winding ? "riding up a tooth" : "seated against a tooth")
    }))

  test("the hands show the time they were given, and the slip in whole minutes", () =>
    property((tc) => {
      const { live, p, extra } = drawReading(tc)
      const rows = live("hands")
      expect(rows["Time shown"]).toBe(extra.time)
      const m = /= (\d+) h (\d\d) min ahead of the train$/.exec(rows["Hands slipped, s"])
      expect(m).not.toBeNull()
      expect((Number(m![1]) * 60 + Number(m![2])) * 60 * model.BPS).toBe(p.slipH)
      expect(live("cannon")["Slipped on the arbor, s"]).toBe(rows["Hands slipped, s"])
    }))
})

describe("the plate", () => {
  test("every centre distance shown is m × (a + b) / 2, worked out", () => {
    const s = initialState(model, 0.3, 5)
    for (const [label, value] of part("plate").live) {
      const m = /^(\S+) × \((\d+) \+ (\d+)\) \/ 2 = (\S+)$/.exec(value(poseOf(model, s), s, { time: "", winding: false }))
      expect(m, label).not.toBeNull()
      expect(Number(m![4])).toBeCloseTo(Number(m![1]) * (Number(m![2]) + Number(m![3])) / 2, 3)
    }
  })
})
