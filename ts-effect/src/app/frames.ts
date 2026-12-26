/** Animation frames, and the arithmetic done once per frame. */
import { Context, Effect, Layer } from "effect"

/** A source of animation frames: `next` completes at the next frame with its timestamp in milliseconds. */
export class AnimationFrame extends Context.Service<AnimationFrame, {
  readonly next: Effect.Effect<number>
}>()("lean-mech-watch/app/AnimationFrame") {
  /** The browser's `requestAnimationFrame`. An interrupted wait cancels its request. */
  static readonly layerBrowser: Layer.Layer<AnimationFrame> = Layer.succeed(
    AnimationFrame,
    AnimationFrame.of({
      next: Effect.callback<number>((resume) => {
        const id = requestAnimationFrame((t) => resume(Effect.succeed(t)))
        return Effect.sync(() => cancelAnimationFrame(id))
      })
    })
  )
}

/** Winding speed of the "wind one turn" button, in turns of the arbor per second. */
export const WIND_TURNS_PER_SECOND = 1.2

/**
 * How much of the queued winding to hand to the ratchet in a frame of `dt`
 * seconds: never more than is queued, and otherwise an even number of u (a
 * whole number of beats' worth), at least 2. The queue is whole turns less
 * what was already handed over, so it is even too, and so is the answer.
 */
export const windRequest = (queue: number, dt: number, rev: number): number =>
  Math.min(queue, Math.max(2, Math.round(WIND_TURNS_PER_SECOND * rev * dt / 2) * 2))

export type ViewBox = readonly [x: number, y: number, width: number, height: number]

/**
 * Move a view box toward `target`, exponentially, for a frame of `dt >= 0` seconds; components within
 * 0.05 snap onto the target. `moved` says whether anything changed, the final snap included.
 */
export const easeViewBox = (
  vb: ViewBox,
  target: ViewBox,
  dt: number
): { readonly vb: ViewBox; readonly moved: boolean } => {
  const next = vb.map((v, i) => {
    const d = target[i] - v
    return Math.abs(d) > 0.05 ? v + d * Math.min(1, dt * 7) : target[i]
  }) as unknown as ViewBox
  return { vb: next, moved: next.some((v, i) => v !== vb[i]) }
}
