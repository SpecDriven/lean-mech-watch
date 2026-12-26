/** Properties of the text the page shows: numbers, clock readings, parsed times and highlighted Lean. */
import * as gs from "@hegeldev/hegel/generators"
import { Option } from "effect"
import { describe, expect, test } from "vitest"
import { clock, escapeHtml, f, fmtInt, hms, leanHTML, parseTimeInput, signed, slipText } from "../../src/format.ts"
import { mod } from "../../src/geometry.ts"
import { secondsOnDial } from "../../src/time.ts"
import { property } from "../support/property.ts"

const unescapeHtml = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&")
const two = (n: number) => String(n).padStart(2, "0")

/** Text likely to upset an HTML escaper: markup characters and ready-made entities among anything else. */
const markup = gs.arrays(
  gs.oneOf(gs.text({ maxSize: 6 }), gs.sampledFrom(["<", ">", "&", "&amp;", "&lt;", "&gt;", "&amp;lt;", "<span class=\"k\">", "</span>", "\"", "'"])),
  { maxSize: 12 }
).map((parts) => parts.join(""))

describe("f", () => {
  test("is within half a thousandth of the number", () =>
    property((tc) => {
      const x = tc.draw(gs.floats({ minValue: -1e9, maxValue: 1e9 }), "x")
      expect(Math.abs(Number(f(x)) - x)).toBeLessThanOrEqual(0.0005 + 1e-7)
    }))

  test("writes plain decimals with at most three places and no trailing zeros", () =>
    property((tc) => {
      const s = f(tc.draw(gs.floats({ minValue: -1e9, maxValue: 1e9 }), "x"))
      expect(s).toMatch(/^-?\d+(\.\d{0,2}[1-9])?$/)
      expect(s).not.toBe("-0")
    }))

  test("formatting what it wrote changes nothing", () =>
    property((tc) => {
      const s = f(tc.draw(gs.floats({ minValue: -1e9, maxValue: 1e9 }), "x"))
      expect(f(Number(s))).toBe(s)
    }))
})

describe("escapeHtml", () => {
  test("can be undone", () =>
    property((tc) => {
      const s = tc.draw(markup, "s")
      expect(unescapeHtml(escapeHtml(s))).toBe(s)
    }))

  test("leaves no markup: no angle brackets, and every ampersand starts one of its own entities", () =>
    property((tc) => {
      const out = escapeHtml(tc.draw(markup, "s"))
      expect(out).not.toMatch(/[<>]/)
      expect(out.replace(/&(amp|lt|gt);/g, "")).not.toContain("&")
    }))

  test("leaves text without markup characters alone", () =>
    property((tc) => {
      const s = tc.draw(gs.text({ maxSize: 40 }), "s")
      tc.assume(!/[<>&]/.test(s))
      expect(escapeHtml(s)).toBe(s)
    }))
})

describe("fmtInt", () => {
  const numbers = gs.oneOf(
    gs.integers({ minValue: -(2 ** 53) + 1, maxValue: 2 ** 53 - 1 }),
    gs.floats({ minValue: -1e15, maxValue: 1e15 }),
    gs.integers({ minValue: -1_000_000, maxValue: 1_000_000 })
  )

  test("is the rounded number once the thin spaces are taken out", () =>
    property((tc) => {
      const n = tc.draw(numbers, "n")
      expect(fmtInt(n).replace(/\u2009/g, "")).toBe(String(Math.round(n)))
    }))

  test("groups the digits in threes from the right", () =>
    property((tc) => {
      expect(fmtInt(tc.draw(numbers, "n"))).toMatch(/^-?\d{1,3}(\u2009\d{3})*$/)
    }))
})

describe("signed", () => {
  test("always shows a sign, never an ASCII hyphen, and exactly d decimals", () =>
    property((tc) => {
      const d = tc.draw(gs.integers({ minValue: 0, maxValue: 6 }), "d")
      const s = signed(tc.draw(gs.floats({ minValue: -1e6, maxValue: 1e6 }), "x"), d)
      expect(s).toMatch(d === 0 ? /^[+\u2212]\d+$/ : new RegExp(`^[+\u2212]\\d+\\.\\d{${d}}$`))
    }))

  test("reads back as the number, to the last decimal shown", () =>
    property((tc) => {
      const d = tc.draw(gs.integers({ minValue: 0, maxValue: 6 }), "d")
      const x = tc.draw(gs.floats({ minValue: -1e6, maxValue: 1e6 }), "x")
      const s = signed(x, d)
      const back = (s[0] === "\u2212" ? -1 : 1) * Number(s.slice(1))
      expect(Math.abs(back - x)).toBeLessThanOrEqual(0.5 * 10 ** -d + 1e-9)
    }))
})

describe("clock", () => {
  const seconds = gs.oneOf(gs.floats({ minValue: -1e7, maxValue: 1e7 }), gs.integers({ minValue: -200_000, maxValue: 200_000 }))

  test("is a 12-hour reading: hours 1 to 12, minutes and seconds 00 to 59", () =>
    property((tc) => {
      expect(clock(tc.draw(seconds, "sec"))).toMatch(/^(1[0-2]|[1-9]):[0-5]\d:[0-5]\d$/)
    }))

  test("parses back to the whole second it shows", () =>
    property((tc) => {
      const sec = tc.draw(seconds, "sec")
      expect(parseTimeInput(clock(sec))).toEqual(Option.some(Math.floor(mod(sec, 43200))))
    }))

  test("repeats every twelve hours", () =>
    property((tc) => {
      const sec = tc.draw(gs.integers({ minValue: -200_000, maxValue: 200_000 }), "sec")
      expect(clock(sec + 43200 * tc.draw(gs.integers({ minValue: -5, maxValue: 5 }), "turns"))).toBe(clock(sec))
    }))

  test("goes forward one second at a time", () =>
    property((tc) => {
      const sec = tc.draw(gs.integers({ minValue: -200_000, maxValue: 200_000 }), "sec")
      const now = Option.getOrThrow(parseTimeInput(clock(sec)))
      const next = Option.getOrThrow(parseTimeInput(clock(sec + 1)))
      expect(mod(next - now, 43200)).toBe(1)
    }))
})

describe("parseTimeInput", () => {
  const hours = gs.integers({ minValue: 0, maxValue: 23 })
  const sixty = gs.integers({ minValue: 0, maxValue: 59 })

  test("reads every time a time input can produce, in each of its spellings", () =>
    property((tc) => {
      const h = tc.draw(hours, "h")
      const m = tc.draw(sixty, "m")
      const s = tc.draw(sixty, "s")
      const hourText = tc.draw(gs.booleans(), "padded hour") ? two(h) : String(h)
      const tail = tc.draw(gs.sampledFrom(["none", "seconds", "fraction"] as const), "tail")
      const fraction = tc.draw(gs.integers({ minValue: 0, maxValue: 999 }), "fraction")
      const text = hourText + ":" + two(m) +
        (tail === "none" ? "" : ":" + two(s) + (tail === "fraction" ? "." + String(fraction).padStart(3, "0") : ""))
      expect(parseTimeInput(text)).toEqual(Option.some((h % 12) * 3600 + m * 60 + (tail === "none" ? 0 : s)))
    }))

  test("agrees with the dial reading of the same time of day", () =>
    property((tc) => {
      const hour = tc.draw(hours, "h")
      const minute = tc.draw(sixty, "m")
      const second = tc.draw(sixty, "s")
      expect(parseTimeInput(`${two(hour)}:${two(minute)}:${two(second)}`)).toEqual(
        Option.some(secondsOnDial({ hour, minute, second, millisecond: 0 }))
      )
    }))

  test("rejects an hour, minute or second that is out of range", () =>
    property((tc) => {
      const h = tc.draw(gs.integers({ minValue: 0, maxValue: 99 }), "h")
      const m = tc.draw(gs.integers({ minValue: 0, maxValue: 99 }), "m")
      const s = tc.draw(gs.integers({ minValue: 0, maxValue: 99 }), "s")
      tc.assume(h > 23 || m > 59 || s > 59)
      expect(parseTimeInput(`${two(h)}:${two(m)}:${two(s)}`)).toEqual(Option.none())
    }))

  test("rejects a time with anything before, after or inside it", () =>
    property((tc) => {
      const time = `${two(tc.draw(hours, "h"))}:${two(tc.draw(sixty, "m"))}:${two(tc.draw(sixty, "s"))}`
      const junk = tc.draw(
        gs.oneOf(
          gs.sampledFrom([" ", "\n", "\t", "-", "+", ":", ".", "a", "\u0661", "pm", " PM", "Z", "0x", "e3", "T"]),
          gs.text({ minSize: 1, maxSize: 3 }).filter((s) => !/^[\d.]*$/.test(s))
        ),
        "junk"
      )
      const at = tc.draw(gs.integers({ minValue: 0, maxValue: time.length }), "at")
      const text = time.slice(0, at) + junk + time.slice(at)
      // "12:34:56" + ".5"-like junk is excluded above; a colon inserted next to a colon is still not a time
      expect(parseTimeInput(text), JSON.stringify(text)).toEqual(Option.none())
    }))

  test("whatever the text, the answer is nothing or a whole second on the dial", () =>
    property((tc) => {
      const text = tc.draw(
        gs.oneOf(gs.text({ maxSize: 12 }), gs.fromRegex("[0-9]{0,3}:[0-9]{0,3}(:[0-9]{0,3})?(\\.[0-9]{0,3})?", { fullmatch: true })),
        "text"
      )
      const r = parseTimeInput(text)
      if (Option.isSome(r)) {
        expect(Number.isInteger(r.value)).toBe(true)
        expect(r.value).toBeGreaterThanOrEqual(0)
        expect(r.value).toBeLessThan(43200)
        expect(text).toMatch(/^[0-9:.]+$/)
      }
    }))
})

describe("hms", () => {
  test("names the whole minutes of a duration", () =>
    property((tc) => {
      const sec = tc.draw(gs.oneOf(gs.floats({ minValue: 0, maxValue: 1e6 }), gs.integers({ minValue: 0, maxValue: 200_000 })), "sec")
      const m = /^(\d+) h ([0-5]\d) min$/.exec(hms(sec))
      expect(m).not.toBeNull()
      const shown = Number(m![1]) * 3600 + Number(m![2]) * 60
      expect(shown).toBeLessThanOrEqual(sec)
      expect(sec - shown).toBeLessThan(60)
    }))
})

describe("slipText", () => {
  test("says the slip in u and the same slip in hours and minutes", () =>
    property((tc) => {
      const minutes = tc.draw(gs.integers({ minValue: 0, maxValue: 719 }), "minutes")
      const bps = tc.draw(gs.integers({ minValue: 1, maxValue: 10 }), "bps")
      const slipH = minutes * 60 * bps
      const m = /^(.*) u = (\d+) h ([0-5]\d) min ahead of the train$/.exec(slipText(slipH, bps))
      expect(m).not.toBeNull()
      expect(m![1]).toBe(fmtInt(slipH))
      expect(Number(m![2]) * 60 + Number(m![3])).toBe(minutes)
    }))
})

describe("leanHTML", () => {
  /** Lean-like text: keywords, tactics, comment markers and markup characters in any order. */
  const lean = gs.arrays(
    gs.oneOf(
      gs.sampledFrom([
        "theorem", "def", "end", "in", "by", "simp", "omega", "at", "rfl", "gears", "--", "/-", "-/", "-", "/", "\n", " ", "  ",
        "<", ">", "&", "&amp;", "x", "_", "'", "thm_by", "define", "rfl'", "ₙ", "→", "∀", ":=", "(", ")"
      ]),
      gs.text({ maxSize: 5 })
    ),
    { maxSize: 30 }
  ).map((parts) => parts.join(""))

  const stripSpans = (html: string) => html.replace(/<span class="[ckt]">|<\/span>/g, "")

  test("adds only spans: without them it is the escaped source", () =>
    property((tc) => {
      const src = tc.draw(lean, "src")
      expect(stripSpans(leanHTML(src))).toBe(escapeHtml(src))
    }))

  test("opens and closes its spans in pairs, never nested", () =>
    property((tc) => {
      const html = leanHTML(tc.draw(lean, "src"))
      const tags = html.match(/<span class="[ckt]">|<\/span>/g) ?? []
      tags.forEach((tag, i) => expect(tag.startsWith("</")).toBe(i % 2 === 1))
      expect(tags.length % 2).toBe(0)
      // every angle bracket in the output belongs to one of those tags
      expect(stripSpans(html)).not.toMatch(/[<>]/)
    }))

  test("marks a line comment whole, to the end of its line", () =>
    property((tc) => {
      const before = tc.draw(gs.sampledFrom(["", "x ", "theorem t : True := ", "\n"]), "before")
      const comment = "--" + tc.draw(lean.filter((s) => !s.includes("\n")), "comment")
      const after = tc.draw(gs.sampledFrom(["", "\nby simp", "\n"]), "after")
      tc.assume(!before.includes("/-"))
      expect(leanHTML(before + comment + after)).toContain('<span class="c">' + escapeHtml(comment) + "</span>")
    }))

  test("marks every keyword and tactic that stands alone as a word", () =>
    property((tc) => {
      const word = tc.draw(
        gs.sampledFrom([["theorem", "k"], ["def", "k"], ["namespace", "k"], ["where", "k"], ["by", "t"], ["omega", "t"], ["decide", "t"], ["gears", "t"]] as const),
        "word"
      )
      const before = tc.draw(gs.sampledFrom(["", " ", "(", "x := ", "\n"]), "before")
      const after = tc.draw(gs.sampledFrom(["", " ", ")", " x", "\n"]), "after")
      expect(leanHTML(before + word[0] + after)).toBe(
        escapeHtml(before) + `<span class="${word[1]}">${word[0]}</span>` + escapeHtml(after)
      )
    }))

  test("leaves text with no Lean words or comments as plain escaped text", () =>
    property((tc) => {
      const src = tc.draw(gs.text({ maxSize: 30 }), "src")
      tc.assume(!/[A-Za-z]|--|\/-/.test(src))
      expect(leanHTML(src)).toBe(escapeHtml(src))
    }))
})
