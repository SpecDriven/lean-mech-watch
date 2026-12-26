import { DateTime, Effect, Layer } from "effect"
import { WatchModel } from "../model.ts"
import { Simulation } from "../simulation.ts"
import { app } from "./app.ts"
import { AnimationFrame } from "./frames.ts"

/** Everything the page needs: the model from the Lean constants, a running watch, the local time zone, frames. */
const AppLayer = Simulation.layer.pipe(
  Layer.provideMerge(WatchModel.layer),
  Layer.provideMerge(DateTime.layerCurrentZoneLocal),
  Layer.merge(AnimationFrame.layerBrowser)
)

const reportFailure = (error: { readonly _tag: string; readonly message?: string; readonly id?: string }) =>
  Effect.sync(() => {
    const p = document.createElement("p")
    p.setAttribute("role", "alert")
    p.textContent = "The watch could not start (" + error._tag + "): " + (error.message ?? "missing #" + error.id)
    document.body.prepend(p)
  })

Effect.runFork(app.pipe(
  Effect.scoped,
  Effect.provide(AppLayer),
  Effect.tapError(reportFailure)
))
