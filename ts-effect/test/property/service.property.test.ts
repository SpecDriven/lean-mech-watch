/**
 * The `Simulation` service is the pure transitions held in a `Ref`: whatever
 * is asked of it, in whatever order, it answers and ends up exactly as folding
 * the pure functions over the same requests does.
 */
import * as gs from "@hegeldev/hegel/generators"
import { Clock, DateTime, Effect, Layer } from "effect"
import { describe, expect, test } from "vitest"
import { mod } from "../../src/geometry.ts"
import { poseOf, type SimState, WatchModel } from "../../src/model.ts"
import { initialState, INITIAL_WIND_TURNS, setHands, settleSlip, Simulation, step, wind } from "../../src/simulation.ts"
import { stoppedAt } from "../support/clock.ts"
import { handTargets, stepSizes, windAmounts } from "../support/generators.ts"
import { model } from "../support/model.ts"
import { property } from "../support/property.ts"

type Request =
  | { readonly ask: "step"; readonly dt: number }
  | { readonly ask: "wind"; readonly du: number }
  | { readonly ask: "setHands"; readonly target: number }
  | { readonly ask: "setPaused"; readonly paused: boolean }
  | { readonly ask: "settleSlip"; readonly dt: number; readonly instant: boolean }

const requests: gs.PrintableGenerator<Request> = gs.oneOf<Request>(
  stepSizes.map((dt) => ({ ask: "step", dt })),
  windAmounts.map((du) => ({ ask: "wind", du })),
  handTargets.map((target) => ({ ask: "setHands", target })),
  gs.booleans().map((paused) => ({ ask: "setPaused", paused })),
  gs.tuples(gs.floats({ minValue: 0, maxValue: 1 }), gs.booleans()).map(([dt, instant]) => ({ ask: "settleSlip", dt, instant }))
)

/** What the pure functions say a request answers and leaves behind. */
const pure = (s: SimState, r: Request): readonly [answer: unknown, state: SimState] => {
  switch (r.ask) {
    case "step":
      return [undefined, step(model, s, r.dt)]
    case "wind":
      return wind(model, s, r.du)
    case "setHands":
      return setHands(model, s, r.target)
    case "setPaused":
      return [undefined, { ...s, paused: r.paused }]
    case "settleSlip":
      return [undefined, settleSlip(s, r.dt, r.instant)]
  }
}

const ask = (sim: Simulation["Service"], r: Request): Effect.Effect<unknown> => {
  switch (r.ask) {
    case "step":
      return sim.step(r.dt)
    case "wind":
      return sim.wind(r.du)
    case "setHands":
      return sim.setHands(r.target)
    case "setPaused":
      return sim.setPaused(r.paused)
    case "settleSlip":
      return sim.settleSlip(r.dt, r.instant)
  }
}

/** The model is the same for every case: build it once, not once per service. */
const ModelLayer = Layer.succeed(WatchModel, model)

/** Run `program` against a fresh service started at instant `ms` in a zone `offset` ms from UTC. */
const withService = <A>(ms: number, offset: number, program: (sim: Simulation["Service"]) => Effect.Effect<A>): A =>
  Effect.runSync(
    Simulation.use(program).pipe(
      Effect.provide(Simulation.layer.pipe(Layer.provide(ModelLayer), Layer.provide(DateTime.layerCurrentZoneOffset(offset)))),
      Effect.provideService(Clock.Clock, stoppedAt(ms))
    )
  )

const instants = gs.integers({ minValue: Date.UTC(1970, 0, 1), maxValue: Date.UTC(2100, 0, 1) })
const offsets = gs.integers({ minValue: -48, maxValue: 56 }).map((q) => q * 900_000)

describe("Simulation service", () => {
  test("starts five turns wound, just after the beat that the time of day in the current zone falls in", () =>
    property((tc) => {
      const ms = tc.draw(instants, "instant")
      const offset = tc.draw(offsets, "offset")
      const s = withService(ms, offset, (sim) => sim.state)
      const beatsOnDial = Math.floor(mod(ms + offset, 43_200_000) / 200)
      expect(s).toEqual(initialState(model, beatsOnDial + 0.3, INITIAL_WIND_TURNS))
    }))

  test("its hands show the time it was started at, to the beat", () =>
    property((tc) => {
      const ms = tc.draw(instants, "instant")
      const offset = tc.draw(offsets, "offset")
      const p = withService(ms, offset, (sim) => sim.pose)
      const beats = mod(ms + offset, 43_200_000) / 200
      // ahead by the beat it has just completed, at most; in the last beat before 12:00 that is already 0 again
      const ahead = mod(p.shownBeats - beats + 0.5, model.REV) - 0.5
      expect(ahead).toBeGreaterThan(-1e-6)
      expect(ahead).toBeLessThanOrEqual(1 + 1e-6)
    }))

  test("started in the last beat before twelve, its hands show twelve", () => {
    expect(withService(Date.UTC(2002, 6, 2, 11, 59, 59, 800), 0, (sim) => sim.pose).shownBeats).toBe(0)
  })

  test("answers every request, and is left in the state, that the pure transitions give", () =>
    property((tc) => {
      const ms = tc.draw(instants, "instant")
      const offset = tc.draw(offsets, "offset")
      const asked = tc.draw(gs.arrays(requests, { maxSize: 25 }), "requests")
      const seen = withService(ms, offset, (sim) =>
        Effect.gen(function*() {
          const out: Array<{ readonly answer: unknown; readonly state: SimState }> = []
          for (const r of asked) {
            const answer = yield* ask(sim, r)
            out.push({ answer, state: yield* sim.state })
          }
          return { first: yield* Effect.succeed(out), pose: yield* sim.pose, last: yield* sim.state }
        }))
      let s = withService(ms, offset, (sim) => sim.state)
      asked.forEach((r, i) => {
        const [answer, next] = pure(s, r)
        expect(seen.first[i], `request ${i}: ${r.ask}`).toEqual({ answer, state: next })
        s = next
      })
      expect(seen.pose).toEqual(poseOf(model, seen.last))
    }, 300))

  test("two services do not share a watch", () =>
    property((tc) => {
      const ms = tc.draw(instants, "instant")
      const asked = tc.draw(gs.arrays(requests, { minSize: 1, maxSize: 10 }), "requests")
      const untouched = withService(ms, 0, (sim) => sim.state)
      withService(ms, 0, (sim) => Effect.forEach(asked, (r) => ask(sim, r), { discard: true }))
      expect(withService(ms, 0, (sim) => sim.state)).toEqual(untouched)
    }, 100))
})
