/** Text shown on the page: numbers, times, and Lean source as HTML. */
import { Option } from "effect"
import { mod } from "./geometry.ts"

/** A number for an SVG attribute: at most three decimals, no trailing zeros. */
export const f = (x: number): string => String(Math.round(x * 1000) / 1000)

export const escapeHtml = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")

/** A rounded integer with thin spaces between groups of three digits. */
export const fmtInt = (n: number): string => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, "\u2009")

/** A number with an explicit sign (a true minus sign, not a hyphen) and `d` decimals. */
export const signed = (x: number, d: number): string => (x < 0 ? "\u2212" : "+") + Math.abs(x).toFixed(d)

const two = (n: number): string => String(n).padStart(2, "0")

/** Seconds since 12:00 as a 12-hour clock reading `h:mm:ss` (the hour is 12, never 0). */
export const clock = (sec: number): string => {
  const t = mod(sec, 43200)
  return (Math.floor(t / 3600) || 12) + ":" + two(Math.floor(t % 3600 / 60)) + ":" + two(Math.floor(t % 60))
}

/** A duration in seconds as `h h mm min`. */
export const hms = (sec: number): string => Math.floor(sec / 3600) + " h " + two(Math.floor(sec % 3600 / 60)) + " min"

/** How far the hands have been slipped: exact u, and the hours and minutes that is. */
export const slipText = (slipH: number, beatsPerSecond: number): string => {
  const m = Math.round(slipH / beatsPerSecond / 60)
  return fmtInt(slipH) + " u = " + Math.floor(m / 60) + " h " + two(m % 60) + " min ahead of the train"
}

/**
 * The value of an `<input type="time">` (`h:mm` or `h:mm:ss`, 24-hour) as
 * seconds since the hands last stood at 12:00. `None` if it is not a time.
 */
export const parseTimeInput = (value: string): Option.Option<number> => {
  const m = /^(\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?$/.exec(value)
  if (m === null) return Option.none()
  const hour = Number(m[1])
  const minute = Number(m[2])
  const second = m[3] === undefined ? 0 : Number(m[3])
  if (hour > 23 || minute > 59 || second > 59) return Option.none()
  return Option.some((hour % 12) * 3600 + minute * 60 + second)
}

const LEAN_TOKEN =
  /(\/-[\s\S]*?-\/|--[^\n]*)|\b(theorem|def|abbrev|structure|inductive|macro|namespace|end|deriving|where|open|in)\b|\b(by|at|with|fun|if|then|else|have|intro|cases|induction|generalizing|unfold|simp|only|omega|decide|grind|exact|apply|rw|rfl|gears)\b/g

/** Lean source as HTML, with comments (`c`), keywords (`k`) and tactics (`t`) wrapped in spans. */
export const leanHTML = (src: string): string => {
  let out = ""
  let last = 0
  for (const m of src.matchAll(LEAN_TOKEN)) {
    out += escapeHtml(src.slice(last, m.index))
    out += '<span class="' + (m[1] ? "c" : m[2] ? "k" : "t") + '">' + escapeHtml(m[0]) + "</span>"
    last = m.index + m[0].length
  }
  return out + escapeHtml(src.slice(last))
}
