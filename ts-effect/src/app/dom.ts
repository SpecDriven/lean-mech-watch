/** The few DOM operations the app needs, as effects. */
import { Effect, type Scope } from "effect"
import { MissingElement } from "../errors.ts"

const SVG_NS = "http://www.w3.org/2000/svg"

/** The element with this id, or a `MissingElement` failure. */
export const byId = <T extends Element = HTMLElement>(id: string): Effect.Effect<T, MissingElement> =>
  Effect.suspend(() => {
    const e = document.getElementById(id)
    return e === null ? Effect.fail(new MissingElement({ id })) : Effect.succeed(e as unknown as T)
  })

/** Create an SVG element with attributes, optionally appended to `parent`. */
export const el = (
  name: string,
  attrs: Readonly<Record<string, string | number>>,
  parent?: Element
): SVGElement => {
  const e = document.createElementNS(SVG_NS, name)
  for (const k in attrs) e.setAttribute(k, String(attrs[k]))
  if (parent) parent.appendChild(e)
  return e
}

/**
 * Listen for an event until the enclosing scope closes. The handler runs synchronously in the listener.
 * Every call is a listener of its own, even for the same handler: closing one scope leaves the others listening.
 */
export const listen = <E extends Event = Event>(
  target: EventTarget,
  type: string,
  handler: (ev: E) => void
): Effect.Effect<void, never, Scope.Scope> =>
  Effect.acquireRelease(
    Effect.sync(() => {
      const listener: EventListener = (ev) => handler(ev as E)
      target.addEventListener(type, listener)
      return listener
    }),
    (listener) => Effect.sync(() => target.removeEventListener(type, listener))
  ).pipe(Effect.asVoid)
