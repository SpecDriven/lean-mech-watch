/**
 * Exact structural equality across realms (the reference model lives in its
 * own vm context, so its objects and typed arrays have other prototypes).
 * Numbers are compared with Object.is: NaN equals NaN, and +0 is not −0.
 */
const isIndexed = (x: unknown): x is ArrayLike<unknown> => Array.isArray(x) || ArrayBuffer.isView(x) || isForeignArray(x)
const isForeignArray = (x: unknown): boolean =>
  typeof x === "object" && x !== null && /^\[object (Array|Float64Array)\]$/.test(Object.prototype.toString.call(x))

export const firstDifference = (actual: unknown, expected: unknown, path = "value"): string | null => {
  if (typeof actual !== "object" || actual === null || typeof expected !== "object" || expected === null) {
    return Object.is(actual, expected) ? null : `${path}: ${String(actual)} !== ${String(expected)}`
  }
  if (isIndexed(actual) || isIndexed(expected)) {
    if (!isIndexed(actual) || !isIndexed(expected)) return `${path}: one is a list, the other is not`
    if (actual.length !== expected.length) return `${path}.length: ${actual.length} !== ${expected.length}`
    for (let i = 0; i < actual.length; i++) {
      const d = firstDifference(actual[i], expected[i], `${path}[${i}]`)
      if (d !== null) return d
    }
    return null
  }
  const a = actual as Record<string, unknown>
  const e = expected as Record<string, unknown>
  const keys = new Set([...Object.keys(a), ...Object.keys(e)])
  for (const k of keys) {
    if (typeof a[k] === "function" || typeof e[k] === "function") continue
    if (!(k in a) || !(k in e)) return `${path}.${k}: present on one side only`
    const d = firstDifference(a[k], e[k], `${path}.${k}`)
    if (d !== null) return d
  }
  return null
}

/** Throws, naming the first place the two differ. */
export const expectSame = (actual: unknown, expected: unknown, what = "value"): void => {
  const d = firstDifference(actual, expected, what)
  if (d !== null) throw new Error("differs from the reference at " + d)
}
