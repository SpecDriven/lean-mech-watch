import { Option } from "effect"
import { describe, expect, test } from "vitest"
import { clock, escapeHtml, f, fmtInt, hms, leanHTML, parseTimeInput, signed, slipText } from "../../src/format.ts"

describe("f", () => {
  test("rounds to three decimals and drops trailing zeros", () => {
    expect(f(1)).toBe("1")
    expect(f(1.5)).toBe("1.5")
    expect(f(1.23456)).toBe("1.235")
    expect(f(-0.0004)).toBe("0")
    expect(f(2.0004)).toBe("2")
    expect(f(-7.1299)).toBe("-7.13")
  })
})

describe("escapeHtml", () => {
  test("escapes the three characters that matter in element content", () => {
    expect(escapeHtml("a < b && c > d")).toBe("a &lt; b &amp;&amp; c &gt; d")
  })

  test("escapes & first, so entities are not double-made", () => {
    expect(escapeHtml("&lt;")).toBe("&amp;lt;")
  })

  test("leaves everything else alone", () => {
    expect(escapeHtml("θ → 12·n \"u\"")).toBe("θ → 12·n \"u\"")
  })
})

describe("fmtInt", () => {
  test("groups thousands with thin spaces", () => {
    expect(fmtInt(0)).toBe("0")
    expect(fmtInt(999)).toBe("999")
    expect(fmtInt(1000)).toBe("1\u2009000")
    expect(fmtInt(216000)).toBe("216\u2009000")
    expect(fmtInt(1234567)).toBe("1\u2009234\u2009567")
  })

  test("rounds to the nearest integer", () => {
    expect(fmtInt(1999.5)).toBe("2\u2009000")
    expect(fmtInt(0.4)).toBe("0")
  })

  test("keeps the sign", () => {
    expect(fmtInt(-1234)).toBe("-1\u2009234")
  })
})

describe("signed", () => {
  test("always shows a sign, with a true minus", () => {
    expect(signed(1.234, 2)).toBe("+1.23")
    expect(signed(-1.234, 2)).toBe("\u22121.23")
    expect(signed(0, 1)).toBe("+0.0")
    expect(signed(-6, 0)).toBe("\u22126")
  })
})

describe("clock", () => {
  test("reads seconds since 12:00 as h:mm:ss", () => {
    expect(clock(3 * 3600 + 4 * 60 + 5)).toBe("3:04:05")
    expect(clock(10 * 3600 + 10 * 60)).toBe("10:10:00")
    expect(clock(11 * 3600 + 59 * 60 + 59)).toBe("11:59:59")
  })

  test("the first hour is 12, never 0", () => {
    expect(clock(0)).toBe("12:00:00")
    expect(clock(59 * 60 + 59)).toBe("12:59:59")
    expect(clock(3600)).toBe("1:00:00")
  })

  test("wraps every twelve hours, in both directions", () => {
    expect(clock(43200)).toBe("12:00:00")
    expect(clock(43200 + 3661)).toBe("1:01:01")
    expect(clock(-1)).toBe("11:59:59")
  })

  test("drops fractions of a second", () => {
    expect(clock(59.999)).toBe("12:00:59")
  })
})

describe("hms", () => {
  test("shows whole hours and minutes", () => {
    expect(hms(0)).toBe("0 h 00 min")
    expect(hms(59)).toBe("0 h 00 min")
    expect(hms(60)).toBe("0 h 01 min")
    expect(hms(3599)).toBe("0 h 59 min")
    expect(hms(3600)).toBe("1 h 00 min")
    expect(hms(42 * 3600)).toBe("42 h 00 min")
    expect(hms(30 * 3600 + 5 * 60 + 30)).toBe("30 h 05 min")
  })
})

describe("slipText", () => {
  test("shows the slip in u and as hours and minutes", () => {
    expect(slipText(0, 5)).toBe("0 u = 0 h 00 min ahead of the train")
    expect(slipText(300, 5)).toBe("300 u = 0 h 01 min ahead of the train")
    expect(slipText(181800, 5)).toBe("181\u2009800 u = 10 h 06 min ahead of the train")
  })

  test("uses the beat rate it is given", () => {
    expect(slipText(18000, 10)).toBe("18\u2009000 u = 0 h 30 min ahead of the train")
  })
})

describe("parseTimeInput", () => {
  const parsed = (v: string) => Option.getOrNull(parseTimeInput(v))

  test("reads h:mm and h:mm:ss as seconds on a 12-hour dial", () => {
    expect(parsed("10:10:00")).toBe(36600)
    expect(parsed("10:10")).toBe(36600)
    expect(parsed("3:04:05")).toBe(11045)
    expect(parsed("03:04:05")).toBe(11045)
    expect(parsed("00:00")).toBe(0)
  })

  test("afternoon times land on the same dial position", () => {
    expect(parsed("22:10:00")).toBe(36600)
    expect(parsed("12:00:00")).toBe(0)
    expect(parsed("23:59:59")).toBe(43199)
  })

  test("ignores fractions of a second", () => {
    expect(parsed("10:10:00.500")).toBe(36600)
  })

  test.each(["", "10", "1010", "10:1", "abc", "10:10:0", "a10:10", "10:10x", " 10:10", "10:10:00:00", "100:10", "-1:10"])(
    "rejects %j",
    (v) => {
      expect(Option.isNone(parseTimeInput(v))).toBe(true)
    }
  )

  test.each(["24:00", "10:60", "10:10:60", "99:99:99"])("rejects the out-of-range time %j", (v) => {
    expect(Option.isNone(parseTimeInput(v))).toBe(true)
  })
})

describe("leanHTML", () => {
  test("marks keywords, tactics and comments", () => {
    expect(leanHTML("theorem t : 1 = 1 := by decide -- easy")).toBe(
      '<span class="k">theorem</span> t : 1 = 1 := <span class="t">by</span> <span class="t">decide</span> <span class="c">-- easy</span>'
    )
  })

  test("a doc comment is one comment, across lines, and keywords inside it are not marked", () => {
    expect(leanHTML("/-- the def\nof by -/\ndef x := 1")).toBe(
      '<span class="c">/-- the def\nof by -/</span>\n<span class="k">def</span> x := 1'
    )
  })

  test("a line comment ends at the end of the line", () => {
    expect(leanHTML("-- a\ndef")).toBe('<span class="c">-- a</span>\n<span class="k">def</span>')
  })

  test("only whole words are keywords", () => {
    expect(leanHTML("define bypass endure")).toBe("define bypass endure")
  })

  test("escapes the source, inside and outside spans", () => {
    expect(leanHTML("a < b ∧ c > d & e")).toBe("a &lt; b ∧ c &gt; d &amp; e")
    expect(leanHTML("-- <x>")).toBe('<span class="c">-- &lt;x&gt;</span>')
  })

  test("is the empty string for empty source, and plain text passes through", () => {
    expect(leanHTML("")).toBe("")
    expect(leanHTML("x + y")).toBe("x + y")
  })

  test("can be called repeatedly", () => {
    expect(leanHTML("def a")).toBe(leanHTML("def a"))
  })

  test.each(
    ["theorem", "def", "abbrev", "structure", "inductive", "macro", "namespace", "end", "deriving", "where", "open", "in"]
  )("%s is a keyword", (w) => {
    expect(leanHTML(w)).toBe('<span class="k">' + w + "</span>")
  })

  test.each([
    "by", "at", "with", "fun", "if", "then", "else", "have", "intro", "cases", "induction", "generalizing", "unfold",
    "simp", "only", "omega", "decide", "grind", "exact", "apply", "rw", "rfl", "gears"
  ])("%s is a tactic word", (w) => {
    expect(leanHTML(w)).toBe('<span class="t">' + w + "</span>")
  })
})
