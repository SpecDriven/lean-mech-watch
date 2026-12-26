/**
 * Every theorem of watch.lean that has a variable in it, as a property of
 * src/lean.ts. Lean proved these for all integers; here they are checked on
 * generated ones, which is what ties the TypeScript transcription to the proof.
 *
 * (The closed theorems are unit tests in test/unit/lean.test.ts.)
 */
import type { TestCase } from "@hegeldev/hegel"
import * as gs from "@hegeldev/hegel/generators"
import { describe, expect, test } from "vitest"
import * as L from "../../src/lean.ts"
import { property } from "../support/property.ts"

const int = gs.bigIntegers()
const nonZero = int.filter((x) => x !== 0n)
const positive = gs.bigIntegers({ minValue: 1n })
const abs = (x: bigint) => (x < 0n ? -x : x)
const gcd = (a: bigint, b: bigint): bigint => (b === 0n ? abs(a) : gcd(b, a % b))

/** Tooth counts and positions that satisfy the mesh law: every solution of a·x + b·y = 0 has this form. */
const drawMeshed = (tc: TestCase, a: bigint, b: bigint): readonly [x: bigint, y: bigint] => {
  if (a === 0n && b === 0n) return [tc.draw(int, "x"), tc.draw(int, "y")]
  const g = gcd(a, b)
  const t = tc.draw(int, "t")
  return [(b / g) * t, -(a / g) * t]
}

describe("0. the mesh law", () => {
  test("constructed positions are in mesh", () =>
    property((tc) => {
      const a = tc.draw(int, "a")
      const b = tc.draw(int, "b")
      const [x, y] = drawMeshed(tc, a, b)
      expect(L.meshed(a, b, x, y)).toBe(true)
    }))

  test("Meshed.symm: meshing is mutual", () =>
    property((tc) => {
      const [a, b, x, y] = [tc.draw(int, "a"), tc.draw(int, "b"), tc.draw(int, "x"), tc.draw(int, "y")]
      expect(L.meshed(b, a, y, x)).toBe(L.meshed(a, b, x, y))
    }))

  test("Meshed.symm on positions that are in mesh", () =>
    property((tc) => {
      const a = tc.draw(int, "a")
      const b = tc.draw(int, "b")
      const [x, y] = drawMeshed(tc, a, b)
      expect(L.meshed(b, a, y, x)).toBe(true)
    }))

  test("Meshed.add: motions add", () =>
    property((tc) => {
      const a = tc.draw(int, "a")
      const b = tc.draw(int, "b")
      const [x, y] = drawMeshed(tc, a, b)
      const [x2, y2] = drawMeshed(tc, a, b)
      expect(L.meshed(a, b, x + x2, y + y2)).toBe(true)
    }))

  test("Meshed.reverses: a mesh reverses the direction of rotation", () =>
    property((tc) => {
      const a = tc.draw(positive, "a")
      const b = tc.draw(positive, "b")
      const [x, y] = drawMeshed(tc, a, b)
      tc.assume(x !== 0n)
      expect(y < 0n).toBe(x > 0n)
    }))

  test("Meshed.unique: the driver's position fixes the driven gear's position", () =>
    property((tc) => {
      const a = tc.draw(int, "a")
      const b = tc.draw(nonZero, "b")
      const [x, y] = drawMeshed(tc, a, b)
      const other = y + tc.draw(nonZero, "slip")
      expect(L.meshed(a, b, x, other)).toBe(false)
    }))
})

describe("1. mainspring and barrel", () => {
  test("barrel_drives_centre: in mesh exactly when the centre is at −6 × the barrel", () =>
    property((tc) => {
      const b = tc.draw(int, "b")
      const c = tc.draw(gs.oneOf(int, gs.just(-6n * b)), "c")
      expect(L.meshed(L.barrelTeeth, L.centrePinion, b, c)).toBe(c === -6n * b)
    }))

  test("stored_bookkeeping: winding adds exactly w, running removes exactly d", () =>
    property((tc) => {
      const [arbor, barrel, w, d] = [tc.draw(int), tc.draw(int), tc.draw(int), tc.draw(int)]
      expect(L.stored(arbor - w, barrel - d)).toBe(L.stored(arbor, barrel) + w - d)
    }))

  test("power_reserve: after seven barrel turns the centre wheel is at 42 turns and nowhere else", () =>
    property((tc) => {
      const c = tc.draw(gs.oneOf(int, gs.just(42n * L.rev)), "c")
      expect(L.meshed(L.barrelTeeth, L.centrePinion, -(L.springTurns * L.rev), c)).toBe(c === 42n * L.rev)
    }))
})

describe("2. ratchet wheel and click", () => {
  const twists = gs.arrays(gs.sampledFrom<L.Twist>(["wind", "back"]), { maxSize: 200 })

  test("click_never_unwinds: whatever is done to it, the ratchet never goes backwards", () =>
    property((tc) => {
      const teeth = tc.draw(int, "teeth")
      const ts = tc.draw(twists, "twists")
      expect(ts.reduce(L.click, teeth) >= teeth).toBe(true)
    }))

  test("the ratchet advances by exactly the number of winds", () =>
    property((tc) => {
      const teeth = tc.draw(int, "teeth")
      const ts = tc.draw(twists, "twists")
      expect(ts.reduce(L.click, teeth)).toBe(teeth + BigInt(ts.filter((t) => t === "wind").length))
    }))
})

describe("3. the going train", () => {
  test("going_train: third = −8 × centre, fourth = 60 × centre, escape = −600 × centre", () =>
    property((tc) => {
      const c = tc.draw(int, "c")
      const [t, f, e] = [-8n * c, 60n * c, -600n * c]
      expect(L.meshed(L.centreWheelTeeth, L.thirdPinion, c, t)).toBe(true)
      expect(L.meshed(L.thirdWheelTeeth, L.fourthPinion, t, f)).toBe(true)
      expect(L.meshed(L.fourthWheelTeeth, L.escapePinion, f, e)).toBe(true)
    }))

  test("going_train: no other positions respect the three meshes", () =>
    property((tc) => {
      const c = tc.draw(int, "c")
      const wrong = tc.draw(gs.sampledFrom(["t", "f", "e"] as const), "which")
      const slip = tc.draw(nonZero, "slip")
      const t = -8n * c + (wrong === "t" ? slip : 0n)
      const f = 60n * c + (wrong === "f" ? slip : 0n)
      const e = -600n * c + (wrong === "e" ? slip : 0n)
      const all = L.meshed(L.centreWheelTeeth, L.thirdPinion, c, t) &&
        L.meshed(L.thirdWheelTeeth, L.fourthPinion, t, f) &&
        L.meshed(L.fourthWheelTeeth, L.escapePinion, f, e)
      expect(all).toBe(false)
    }))

  test("fourth_is_seconds: the fourth wheel turns 60 times per turn of the centre wheel", () =>
    property((tc) => {
      const c = tc.draw(int, "c")
      const t = -8n * c
      const f = tc.draw(gs.oneOf(int, gs.just(60n * c)), "f")
      const meshes = L.meshed(L.centreWheelTeeth, L.thirdPinion, c, t) && L.meshed(L.thirdWheelTeeth, L.fourthPinion, t, f)
      expect(meshes).toBe(f === 60n * c)
    }))
})

describe("4. escape wheel and pallet fork", () => {
  const esc = (tc: TestCase): L.Esc => ({ steps: tc.draw(int, "steps"), fork: tc.draw(gs.booleans(), "fork") })

  test("exactly_one_pallet: at every step exactly one pallet has a tooth in front of it", () =>
    property((tc) => {
      const s = tc.draw(int, "s")
      expect(L.toothAtEntry(s)).toBe(!L.toothAtExit(s))
    }))

  test("Esc.beat_locked: after a beat the wheel is locked again", () =>
    property((tc) => {
      const s = esc(tc)
      tc.assume(L.escLocked(s))
      expect(L.escLocked(L.escBeat(s))).toBe(true)
    }))

  test("an escapement that is not locked does not become locked by beating", () =>
    property((tc) => {
      const s = esc(tc)
      tc.assume(!L.escLocked(s))
      expect(L.escLocked(L.escBeat(s))).toBe(false)
    }))

  test("Esc.beats_count: n beats release exactly n half-teeth", () =>
    property((tc) => {
      const s = esc(tc)
      const n = tc.draw(gs.integers({ minValue: 0, maxValue: 2000 }), "n")
      expect(L.iter(L.escBeat, n, s).steps).toBe(s.steps + BigInt(n))
    }))

  test("Esc.fork_period: the fork is back on the same banking pin after two beats", () =>
    property((tc) => {
      const s = esc(tc)
      expect(L.escBeat(L.escBeat(s)).fork).toBe(s.fork)
      expect(L.escBeat(s).fork).toBe(!s.fork)
    }))

  test("fork_follows_pin: inside the lift window the fork follows the impulse pin", () =>
    property((tc) => {
      const limit = tc.draw(gs.bigIntegers({ minValue: 0n }), "L")
      const theta = tc.draw(gs.bigIntegers({ minValue: -limit, maxValue: limit }), "theta")
      expect(L.forkPos(limit, theta)).toBe(theta)
    }))

  test("fork_rests_on_banking: beyond the window the fork sits on the banking pin, whatever the balance does", () =>
    property((tc) => {
      const limit = tc.draw(gs.bigIntegers({ minValue: 0n }), "L")
      const theta = limit + tc.draw(gs.bigIntegers({ minValue: 0n }), "beyond")
      const theta2 = limit + tc.draw(gs.bigIntegers({ minValue: 0n }), "beyond'")
      expect(L.forkPos(limit, theta)).toBe(limit)
      expect(L.forkPos(limit, theta2)).toBe(L.forkPos(limit, theta))
    }))

  test("the fork rests on the other banking pin on the other side", () =>
    property((tc) => {
      const limit = tc.draw(gs.bigIntegers({ minValue: 0n }), "L")
      const theta = -limit - tc.draw(gs.bigIntegers({ minValue: 0n }), "beyond")
      expect(L.forkPos(limit, theta)).toBe(-limit)
    }))

  test("fork_bounded: the banking pins bound the fork", () =>
    property((tc) => {
      const limit = tc.draw(gs.bigIntegers({ minValue: 0n }), "L")
      const pos = L.forkPos(limit, tc.draw(int, "theta"))
      expect(-limit <= pos && pos <= limit).toBe(true)
    }))
})

describe("5. balance wheel and hairspring", () => {
  /** A motion obeying I·α = −k·θ: every integer solution has this form. */
  const drawOscillation = (tc: TestCase) => {
    const I = tc.draw(int, "I")
    const k = tc.draw(int, "k")
    if (I === 0n && k === 0n) return { I, k, theta: tc.draw(int, "theta"), alpha: tc.draw(int, "alpha") }
    const g = gcd(I, k)
    const t = tc.draw(int, "t")
    return { I, k, theta: (I / g) * t, alpha: -(k / g) * t }
  }

  test("constructed motions obey the hairspring law", () =>
    property((tc) => {
      const { alpha, I, k, theta } = drawOscillation(tc)
      expect(L.oscillates(I, k, theta, alpha)).toBe(true)
    }))

  test("isochronous: a swing scaled by any factor is still a valid motion", () =>
    property((tc) => {
      const { alpha, I, k, theta } = drawOscillation(tc)
      const c = tc.draw(int, "c")
      expect(L.oscillates(I, k, c * theta, c * alpha)).toBe(true)
    }))

  test("energy_conserved: I·ω·α + k·θ·ω = 0", () =>
    property((tc) => {
      const { alpha, I, k, theta } = drawOscillation(tc)
      const omega = tc.draw(int, "omega")
      expect(I * omega * alpha + k * theta * omega).toBe(0n)
    }))

  test("a motion that breaks the law does not conserve energy while it moves", () =>
    property((tc) => {
      const { alpha, I, k, theta } = drawOscillation(tc)
      tc.assume(I !== 0n)
      const omega = tc.draw(nonZero, "omega")
      const wrong = alpha + tc.draw(nonZero, "error")
      expect(L.oscillates(I, k, theta, wrong)).toBe(false)
      expect(I * omega * wrong + k * theta * omega).not.toBe(0n)
    }))
})

describe("6–7. motion works and mainplate", () => {
  test("motion_works: cannon = −3 × minute wheel, minute wheel = −4 × hour, cannon = 12 × hour", () =>
    property((tc) => {
      const h = tc.draw(int, "h")
      const m = tc.draw(gs.oneOf(int, gs.just(-4n * h)), "m")
      const c = tc.draw(gs.oneOf(int, gs.just(-3n * m), gs.just(12n * h)), "c")
      const meshes = L.meshed(L.cannonPinion, L.minuteWheelTeeth, c, m) && L.meshed(L.minutePinion, L.hourWheelTeeth, m, h)
      expect(meshes).toBe(c === -3n * m && m === -4n * h)
      if (meshes) expect(c).toBe(12n * h)
    }))

  test("coaxial_hour_wheel: both dial-side meshes share a centre distance exactly when the modules are 25 : 24", () =>
    property((tc) => {
      const unit = tc.draw(int, "unit")
      const m1 = tc.draw(gs.oneOf(int, gs.just(25n * unit)), "m1")
      const m2 = tc.draw(gs.oneOf(int, gs.just(24n * unit)), "m2")
      const same = m1 * (L.cannonPinion + L.minuteWheelTeeth) === m2 * (L.minutePinion + L.hourWheelTeeth)
      expect(same).toBe(24n * m1 === 25n * m2)
    }))
})

describe("8. the whole watch", () => {
  const positions = (n: bigint) => ({
    b: L.barrel(n),
    c: L.centreWheel(n),
    t: L.thirdWheel(n),
    f: L.fourthWheel(n),
    e: L.escapeWheel(n),
    m: L.minuteWheel(n),
    h: L.hourWheel(n)
  })
  const allMeshed = (p: ReturnType<typeof positions>) =>
    L.meshed(L.barrelTeeth, L.centrePinion, p.b, p.c) &&
    L.meshed(L.centreWheelTeeth, L.thirdPinion, p.c, p.t) &&
    L.meshed(L.thirdWheelTeeth, L.fourthPinion, p.t, p.f) &&
    L.meshed(L.fourthWheelTeeth, L.escapePinion, p.f, p.e) &&
    L.meshed(L.cannonPinion, L.minuteWheelTeeth, p.c, p.m) &&
    L.meshed(L.minutePinion, L.hourWheelTeeth, p.m, p.h)

  test("positions_mesh: the positions after n beats respect every mesh in the watch", () =>
    property((tc) => {
      expect(allMeshed(positions(tc.draw(int, "n")))).toBe(true)
    }))

  test("positions_forced: move any one arbor other than the escape wheel and some mesh is broken", () =>
    property((tc) => {
      const p = positions(tc.draw(int, "n"))
      const which = tc.draw(gs.sampledFrom(["b", "c", "t", "f", "m", "h"] as const), "which")
      expect(allMeshed({ ...p, [which]: p[which] + tc.draw(nonZero, "slip") })).toBe(false)
    }))

  test("seconds_hand: one turn every 300 beats", () =>
    property((tc) => {
      const n = tc.draw(int, "n")
      expect(L.fourthWheel(n + 60n * L.beatsPerSecond)).toBe(L.fourthWheel(n) + L.rev)
    }))

  test("minute_hand: one turn every 18 000 beats", () =>
    property((tc) => {
      const n = tc.draw(int, "n")
      expect(L.centreWheel(n + 3600n * L.beatsPerSecond)).toBe(L.centreWheel(n) + L.rev)
    }))

  test("hour_hand: one turn every 216 000 beats", () =>
    property((tc) => {
      const n = tc.draw(int, "n")
      expect(L.hourWheel(n + 12n * 3600n * L.beatsPerSecond)).toBe(L.hourWheel(n) + L.rev)
    }))

  test("runs_while_wound: with spring left, k ticks are k beats and use 2k u", () =>
    property((tc) => {
      const k = tc.draw(gs.integers({ minValue: 0, maxValue: 3000 }), "k")
      const beats = tc.draw(int, "beats")
      const spring = 2n * BigInt(k) + tc.draw(gs.bigIntegers({ minValue: 0n }), "spare")
      expect(L.iter(L.tick, k, { beats, spring })).toEqual({ beats: beats + BigInt(k), spring: spring - 2n * BigInt(k) })
    }))

  test("stops_when_run_down: a run-down watch stays stopped", () =>
    property((tc) => {
      const k = tc.draw(gs.integers({ minValue: 0, maxValue: 3000 }), "k")
      const s = { beats: tc.draw(int, "beats"), spring: tc.draw(gs.bigIntegers({ maxValue: 1n }), "spring") }
      expect(L.iter(L.tick, k, s)).toEqual(s)
    }))

  test("a watch runs for exactly as many beats as its spring pays for, however long it is left", () =>
    property((tc) => {
      const paid = tc.draw(gs.integers({ minValue: 0, maxValue: 1500 }), "paid beats")
      const odd = tc.draw(gs.sampledFrom([0n, 1n]), "odd u")
      const k = tc.draw(gs.integers({ minValue: 0, maxValue: 3000 }), "k")
      const end = L.iter(L.tick, k, { beats: 0n, spring: 2n * BigInt(paid) + odd })
      expect(end.beats).toBe(BigInt(Math.min(k, paid)))
      expect(end.spring).toBe(2n * BigInt(paid - Math.min(k, paid)) + odd)
    }))
})

describe("9. setting the hands", () => {
  test("unset_is_original: with no slip these are the running positions", () =>
    property((tc) => {
      const n = tc.draw(int, "n")
      expect(L.cannonSet(n, 0n)).toBe(L.centreWheel(n))
      expect(L.minuteWheelSet(n, 0n)).toBe(L.minuteWheel(n))
      expect(L.hourWheelSet(n, 0n)).toBe(L.hourWheel(n))
    }))

  test("set_keeps_mesh: setting keeps the motion works in mesh, whatever the slip", () =>
    property((tc) => {
      const n = tc.draw(int, "n")
      const s = tc.draw(int, "s")
      expect(L.meshed(L.cannonPinion, L.minuteWheelTeeth, L.cannonSet(n, s), L.minuteWheelSet(n, s))).toBe(true)
      expect(L.meshed(L.minutePinion, L.hourWheelTeeth, L.minuteWheelSet(n, s), L.hourWheelSet(n, s))).toBe(true)
    }))

  test("set_slips_clutch: the cannon pinion ends up exactly 12·s ahead of the centre arbor", () =>
    property((tc) => {
      const n = tc.draw(int, "n")
      const s = tc.draw(int, "s")
      expect(L.cannonSet(n, s) - L.centreWheel(n)).toBe(12n * s)
    }))

  test("set_reaches_any_time: the slip h − n puts the hour hand at h", () =>
    property((tc) => {
      const n = tc.draw(int, "n")
      const h = tc.draw(int, "h")
      expect(L.hourWheelSet(n, h - n)).toBe(h)
    }))

  test("hands_stay_in_step: the minute hand is always at 12 × the hour hand", () =>
    property((tc) => {
      const n = tc.draw(int, "n")
      const s = tc.draw(int, "s")
      expect(L.cannonSet(n, s)).toBe(12n * L.hourWheelSet(n, s))
    }))

  test("running_keeps_setting: k more beats move the hour hand k u and the minute hand 12·k u", () =>
    property((tc) => {
      const [n, k, s] = [tc.draw(int, "n"), tc.draw(int, "k"), tc.draw(int, "s")]
      expect(L.hourWheelSet(n + k, s)).toBe(L.hourWheelSet(n, s) + k)
      expect(L.cannonSet(n + k, s)).toBe(L.cannonSet(n, s) + 12n * k)
    }))

  test("seconds_by_running: any seconds reading comes round within 300 beats", () =>
    property((tc) => {
      const n = tc.draw(int, "n")
      const j = tc.draw(int, "j")
      const k = L.emod(j - n, 300n)
      expect(0n <= k && k < 300n).toBe(true)
      expect(L.emod(L.fourthWheel(n + k) - 720n * j, L.rev)).toBe(0n)
    }))

  test("seconds_by_running: and at no earlier beat", () =>
    property((tc) => {
      const n = tc.draw(int, "n")
      const j = tc.draw(int, "j")
      const k = L.emod(j - n, 300n)
      tc.assume(k > 0n)
      const earlier = tc.draw(gs.bigIntegers({ minValue: 0n, maxValue: k - 1n }), "earlier")
      expect(L.emod(L.fourthWheel(n + earlier) - 720n * j, L.rev)).not.toBe(0n)
    }))
})

describe("emod (Lean's % on Int)", () => {
  test("the remainder is in [0, |m|)", () =>
    property((tc) => {
      const x = tc.draw(int, "x")
      const m = tc.draw(nonZero, "m")
      const r = L.emod(x, m)
      expect(0n <= r && r < abs(m)).toBe(true)
    }))

  test("x − emod(x, m) is a multiple of m", () =>
    property((tc) => {
      const x = tc.draw(int, "x")
      const m = tc.draw(nonZero, "m")
      expect((x - L.emod(x, m)) % m).toBe(0n)
    }))
})
