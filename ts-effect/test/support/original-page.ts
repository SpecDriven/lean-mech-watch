/**
 * The original page (../js/index.html with proofs.js, model.js and app.js, as
 * shipped) running in a jsdom window of its own: the reference the ported
 * page is compared with, element for element.
 */
import { JSDOM } from "jsdom"
import { readFileSync } from "node:fs"
import { findJs } from "./reference.ts"

export interface OriginalPage {
  readonly window: Window & typeof globalThis
  readonly document: Document
  /** Run the animation-frame callbacks that are waiting, with timestamp `t` (milliseconds). */
  frame(t: number): void
}

/** Open the original page with its clock stopped at `now` (milliseconds since the epoch, read in local time). */
export const openOriginalPage = (now: number): OriginalPage => {
  const dom = new JSDOM(readFileSync(findJs("index.html"), "utf8"), { runScripts: "outside-only" })
  const { window } = dom
  const waiting: Array<FrameRequestCallback> = []
  window.requestAnimationFrame = (callback) => waiting.push(callback)
  window.eval(`{
    const Real = Date
    globalThis.Date = class extends Real {
      constructor(...args) { if (args.length === 0) super(${now}); else super(...args) }
      static now() { return ${now} }
    }
  }`)
  for (const script of ["proofs.js", "model.js", "app.js"]) window.eval(readFileSync(findJs(script), "utf8"))
  return {
    window,
    document: window.document,
    frame: (t) => {
      for (const callback of waiting.splice(0)) callback(t)
    }
  }
}
