/** Generators shared by the property tests. */
import type { TestCase } from "@hegeldev/hegel"
import * as gs from "@hegeldev/hegel/generators"
import type { Model, SimState } from "../../src/model.ts"
import { initialState, setHands, step, wind } from "../../src/simulation.ts"

const REV = 216000

/** A beat phase anywhere in the first days of running, with integers, half-integers and their neighbours well represented. */
export const beatPhases: gs.PrintableGenerator<number> = gs.oneOf(
  gs.floats({ minValue: 0, maxValue: 3 * REV }),
  gs.composite((tc) => {
    const k = tc.draw(gs.integers({ minValue: 0, maxValue: 3 * REV }))
    const frac = tc.draw(gs.sampledFrom([0, 0.5, 1e-9, -1e-9, 0.5 + 1e-9, 0.5 - 1e-9, 0.048, -0.048, 0.03, -0.03]))
    return k + frac
  })
)

/** Seconds of watch time for one step: from nothing to days, weighted toward frame-sized steps. */
export const stepSizes: gs.PrintableGenerator<number> = gs.oneOf(
  gs.floats({ minValue: 0, maxValue: 0.1 }),
  gs.floats({ minValue: 0, maxValue: 60 }),
  gs.floats({ minValue: 0, maxValue: 200_000 }),
  gs.sampledFrom([0, 1e-9, 1 / 60, 0.1, 0.2, 1, 60, 3600, 86400])
)

/** Winding amounts in u: whole clicks, odd amounts, nothing, more than the spring holds, backwards. */
export const windAmounts: gs.PrintableGenerator<number> = gs.oneOf(
  gs.integers({ minValue: 0, maxValue: 2 * REV }),
  gs.integers({ minValue: -REV, maxValue: 10 * REV }),
  gs.sampledFrom([0, 1, 2, 3600, REV, 7 * REV, -1])
)

/** Targets for setting the hands, in beats since 12:00: any time, also beyond one turn and before zero. */
export const handTargets: gs.PrintableGenerator<number> = gs.oneOf(
  gs.floats({ minValue: 0, maxValue: REV }),
  gs.integers({ minValue: 0, maxValue: REV / 5 }).map((sec) => sec * 5),
  gs.floats({ minValue: -3 * REV, maxValue: 6 * REV })
)

export type Op =
  | { readonly op: "step"; readonly dt: number }
  | { readonly op: "wind"; readonly du: number }
  | { readonly op: "setHands"; readonly target: number }
  | { readonly op: "pause"; readonly paused: boolean }

export const ops: gs.PrintableGenerator<Op> = gs.oneOf<Op>(
  stepSizes.map((dt) => ({ op: "step", dt })),
  stepSizes.map((dt) => ({ op: "step", dt })),
  windAmounts.map((du) => ({ op: "wind", du })),
  handTargets.map((target) => ({ op: "setHands", target })),
  gs.booleans().map((paused) => ({ op: "pause", paused }))
)

export const applyOp = (model: Model, s: SimState, o: Op): SimState => {
  switch (o.op) {
    case "step":
      return step(model, s, o.dt)
    case "wind":
      return wind(model, s, o.du)[1]
    case "setHands":
      return setHands(model, s, o.target)[1]
    case "pause":
      return { ...s, paused: o.paused }
  }
}

/** How a watch starts: any beat phase, and anything from an empty to a full spring (often nearly empty, so it runs down). */
export const drawStart = (tc: TestCase): { readonly bStart: number; readonly woundTurns: number } => ({
  bStart: tc.draw(beatPhases, "bStart"),
  woundTurns: tc.draw(
    gs.oneOf(gs.floats({ minValue: 0, maxValue: 7 }), gs.floats({ minValue: 0, maxValue: 0.001 }), gs.sampledFrom([0, 7])),
    "woundTurns"
  )
})

/**
 * A start with at least one beat's worth of spring (2 u is just under 1e-5 turns).
 * This is where the port and the JavaScript original agree; an empty spring starts stopped here.
 */
export const drawWoundStart = (tc: TestCase): { readonly bStart: number; readonly woundTurns: number } => ({
  bStart: tc.draw(beatPhases, "bStart"),
  woundTurns: tc.draw(
    gs.oneOf(gs.floats({ minValue: 1e-5, maxValue: 7 }), gs.floats({ minValue: 1e-5, maxValue: 0.001 }), gs.sampledFrom([1e-5, 7])),
    "woundTurns"
  )
})

/** A state the watch can actually get into: a start followed by a generated history of operations. */
export const drawReachable = (tc: TestCase, model: Model, maxOps = 12): SimState => {
  const { bStart, woundTurns } = drawStart(tc)
  let s = initialState(model, bStart, woundTurns)
  for (const o of tc.draw(gs.arrays(ops, { maxSize: maxOps }), "history")) s = applyOp(model, s, o)
  return s
}
