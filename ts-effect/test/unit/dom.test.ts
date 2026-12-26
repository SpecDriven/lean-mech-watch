// @vitest-environment jsdom
import { assert, describe, it } from "@effect/vitest"
import { Effect, Exit, Scope } from "effect"
import { byId, el, listen } from "../../src/app/dom.ts"

describe("byId", () => {
  it.effect("finds an element by its id", () =>
    Effect.gen(function*() {
      document.body.innerHTML = '<p id="here">x</p>'
      const p = yield* byId("here")
      assert.strictEqual(p.textContent, "x")
    }))

  it.effect("fails with MissingElement, naming the id, when there is none", () =>
    Effect.gen(function*() {
      document.body.innerHTML = ""
      const error = yield* Effect.flip(byId("gone"))
      assert.strictEqual(error._tag, "MissingElement")
      assert.strictEqual(error.id, "gone")
    }))

  it.effect("looks when it is run, not when it is made", () =>
    Effect.gen(function*() {
      document.body.innerHTML = ""
      const later = byId("late")
      document.body.innerHTML = '<p id="late"></p>'
      assert.strictEqual((yield* later).id, "late")
    }))
})

describe("el", () => {
  it("creates an SVG element with its attributes as text", () => {
    const c = el("circle", { r: 4.5, class: "pivot" })
    assert.strictEqual(c.namespaceURI, "http://www.w3.org/2000/svg")
    assert.strictEqual(c.tagName, "circle")
    assert.strictEqual(c.getAttribute("r"), "4.5")
    assert.strictEqual(c.getAttribute("class"), "pivot")
    assert.strictEqual(c.parentNode, null)
  })

  it("appends to a parent when given one, after what is already there", () => {
    const g = el("g", {})
    const first = el("path", { d: "M0,0" }, g)
    const second = el("path", { d: "M1,1" }, g)
    assert.deepStrictEqual(Array.from(g.children), [first, second])
  })
})

describe("listen", () => {
  it.effect("hears events until its scope closes", () =>
    Effect.gen(function*() {
      const target = new EventTarget()
      const heard: Array<string> = []
      const scope = yield* Scope.make()
      yield* listen(target, "tick", (ev) => heard.push(ev.type)).pipe(Scope.provide(scope))
      target.dispatchEvent(new Event("tick"))
      target.dispatchEvent(new Event("tock"))
      target.dispatchEvent(new Event("tick"))
      assert.deepStrictEqual(heard, ["tick", "tick"])
      yield* Scope.close(scope, Exit.void)
      target.dispatchEvent(new Event("tick"))
      assert.deepStrictEqual(heard, ["tick", "tick"])
    }))

  it.effect("does not listen before it is run", () =>
    Effect.gen(function*() {
      const target = new EventTarget()
      let heard = 0
      const listening = listen(target, "tick", () => heard++)
      target.dispatchEvent(new Event("tick"))
      assert.strictEqual(heard, 0)
      yield* Effect.scoped(Effect.andThen(listening, Effect.sync(() => target.dispatchEvent(new Event("tick")))))
      assert.strictEqual(heard, 1)
    }))

  it.effect("the same handler in two scopes is two listeners: closing one leaves the other", () =>
    Effect.gen(function*() {
      const target = new EventTarget()
      let heard = 0
      const handler = () => heard++
      const outer = yield* Scope.make()
      const inner = yield* Scope.make()
      yield* listen(target, "tick", handler).pipe(Scope.provide(outer))
      yield* listen(target, "tick", handler).pipe(Scope.provide(inner))
      target.dispatchEvent(new Event("tick"))
      assert.strictEqual(heard, 2)
      yield* Scope.close(inner, Exit.void)
      target.dispatchEvent(new Event("tick"))
      assert.strictEqual(heard, 3)
      yield* Scope.close(outer, Exit.void)
      target.dispatchEvent(new Event("tick"))
      assert.strictEqual(heard, 3)
    }))
})
