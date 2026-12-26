import { assert, describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"
import { watchConst } from "../../src/constants.ts"
import { DEG, type Vec2 } from "../../src/geometry.ts"
import { forkAngle, type GearId, makeModel, type PivotId, poseOf, type SimState, WatchModel } from "../../src/model.ts"
import { model } from "../support/model.ts"

const dist = (a: PivotId, b: PivotId) => {
  const p: Vec2 = model.pos[a]
  const q: Vec2 = model.pos[b]
  return Math.hypot(p[0] - q[0], p[1] - q[1])
}

const state = (over: Partial<SimState> = {}): SimState => ({
  b: 1000.3,
  amp: 270,
  powered: true,
  offset: 0,
  frozenE: 0,
  nInit: 1001,
  wound: 1080000,
  slipH: 0,
  slipAnim: 0,
  paused: false,
  ...over
})

describe("constants of the model", () => {
  it("come straight from Lean", () => {
    expect(model.REV).toBe(216000)
    expect(model.U2DEG).toBe(360 / 216000)
    expect(model.BPS).toBe(5)
    expect(model.PER).toEqual({ escape: -7200, fourth: 720, third: -96, centre: 12, barrel: -2, minuteWheel: -4, hour: 1 })
    expect(model.FULL).toBe(7 * 216000)
    expect(model.AMP).toBe(270)
    expect(model.DEAD_COILS).toBe(4)
    expect(model.thetaLdeg).toBeCloseTo(26, 12)
    expect(model.phiMaxDeg).toBeCloseTo(6, 12)
  })

  it("the modules of the two dial-side meshes are in the ratio 25 : 24 (coaxial_hour_wheel)", () => {
    expect(24 * model.M.cannon).toBeCloseTo(25 * model.M.minute, 12)
    expect(model.M).toEqual({ barrel: 3.2, centre: 2.6, third: 2.3, fourth: 1.9, cannon: 2.5, minute: 2.4 })
  })
})

describe("layout", () => {
  it("every centre distance is m·(a+b)/2", () => {
    expect(model.D.barrelCentre).toBeCloseTo(3.2 * (72 + 12) / 2, 12)
    expect(model.D.centreThird).toBeCloseTo(2.6 * (64 + 8) / 2, 12)
    expect(model.D.thirdFourth).toBeCloseTo(2.3 * (60 + 8) / 2, 12)
    expect(model.D.fourthEscape).toBeCloseTo(1.9 * (70 + 7) / 2, 12)
    expect(model.D.cannonMinute).toBeCloseTo(2.5 * (12 + 36) / 2, 12)
    expect(model.D.minuteHour).toBeCloseTo(2.4 * (10 + 40) / 2, 12)
  })

  it("meshing arbors are exactly their centre distance apart", () => {
    expect(dist("barrel", "centre")).toBeCloseTo(model.D.barrelCentre, 9)
    expect(dist("centre", "third")).toBeCloseTo(model.D.centreThird, 9)
    expect(dist("third", "fourth")).toBeCloseTo(model.D.thirdFourth, 9)
    expect(dist("fourth", "escape")).toBeCloseTo(model.D.fourthEscape, 9)
    expect(dist("centre", "minuteWheel")).toBeCloseTo(model.D.cannonMinute, 9)
    expect(dist("minuteWheel", "hour")).toBeCloseTo(model.D.minuteHour, 9)
  })

  it("places the arbors where the drawing expects them", () => {
    expect(model.pos.centre).toEqual([0, 0])
    expect(model.pos.hour).toEqual([0, 0])
    expect(model.pos.fourth).toEqual([0, 118])
    expect(model.pos.barrel[0]).toBeCloseTo(67.2, 9)
    expect(model.pos.barrel[1]).toBeCloseTo(-116.39381426862855, 9)
    expect(model.pos.third[0]).toBeCloseTo(61.89847089824079, 9)
    expect(model.pos.third[1]).toBeCloseTo(70.2106779661017, 9)
    expect(model.pos.escape[0]).toBeCloseTo(-73.15, 9)
    expect(model.pos.escape[1]).toBeCloseTo(118, 9)
    expect(model.pos.minuteWheel[0]).toBeCloseTo(-60, 9)
    expect(model.pos.minuteWheel[1]).toBeCloseTo(0, 9)
    expect(model.pos.fork).toBe(model.esc.P)
    expect(model.pos.balance).toBe(model.esc.Bc)
    expect(model.esc.O).toBe(model.pos.escape)
  })
})

describe("gears", () => {
  it("there are twelve, on the right arbors with the right tooth counts", () => {
    const rows = Object.values(model.gears).map((g) => [g.id, g.arbor, g.N, g.m, g.kind])
    expect(rows).toEqual([
      ["barrel", "barrel", 72, 3.2, "wheel"],
      ["centrePinion", "centre", 12, 3.2, "pinion"],
      ["centreWheel", "centre", 64, 2.6, "wheel"],
      ["thirdPinion", "third", 8, 2.6, "pinion"],
      ["thirdWheel", "third", 60, 2.3, "wheel"],
      ["fourthPinion", "fourth", 8, 2.3, "pinion"],
      ["fourthWheel", "fourth", 70, 1.9, "wheel"],
      ["escapePinion", "escape", 7, 1.9, "pinion"],
      ["cannonPinion", "centre", 12, 2.5, "pinion"],
      ["minuteWheel", "minuteWheel", 36, 2.5, "wheel"],
      ["minutePinion", "minuteWheel", 10, 2.4, "pinion"],
      ["hourWheel", "hour", 40, 2.4, "wheel"]
    ])
  })

  it("the key of each gear is its id", () => {
    for (const [key, gear] of Object.entries(model.gears)) expect(gear.id).toBe(key)
  })

  it("the pitch radius is m·N/2, and meshing pitch circles touch", () => {
    for (const g of Object.values(model.gears)) expect(g.rp).toBeCloseTo(g.m * g.N / 2, 12)
    for (const [a, b] of model.meshes) {
      const A = model.gears[a]
      const B = model.gears[b]
      expect(A.m).toBe(B.m)
      expect(A.rp + B.rp).toBeCloseTo(dist(A.arbor, B.arbor), 9)
    }
  })

  it("the six meshes are driver → driven in the order power flows", () => {
    expect(model.meshes).toEqual([
      ["barrel", "centrePinion"],
      ["centreWheel", "thirdPinion"],
      ["thirdWheel", "fourthPinion"],
      ["fourthWheel", "escapePinion"],
      ["cannonPinion", "minuteWheel"],
      ["minutePinion", "hourWheel"]
    ])
  })

  it("at rest a tooth of each driver points at its driven gear, which presents a gap", () => {
    for (const [a, b] of model.meshes) {
      const A = model.gears[a]
      const B = model.gears[b]
      const pa = model.pos[A.arbor]
      const pb = model.pos[B.arbor]
      const towards = Math.atan2(pb[1] - pa[1], pb[0] - pa[0]) / DEG
      expect(A.phase).toBeCloseTo(towards, 9)
      // seen from the driven gear, the driver is at towards + 180°; half a tooth pitch away from a tooth centre
      expect(B.phase).toBeCloseTo(towards + 180 + 180 / B.N, 9)
    }
  })

  it("has the phases the drawing was made with", () => {
    const phases = Object.fromEntries(Object.values(model.gears).map((g) => [g.id, g.phase])) as Record<GearId, number>
    expect(phases.barrel).toBeCloseTo(120, 9)
    expect(phases.centrePinion).toBeCloseTo(315, 9)
    expect(phases.centreWheel).toBeCloseTo(48.6003, 3)
    expect(phases.thirdPinion).toBeCloseTo(251.1003, 3)
    expect(phases.thirdWheel).toBeCloseTo(142.3297, 3)
    expect(phases.fourthPinion).toBeCloseTo(344.8297, 3)
    expect(phases.fourthWheel).toBeCloseTo(180, 9)
    expect(phases.escapePinion).toBeCloseTo(360 + 180 / 7, 9)
    expect(phases.cannonPinion).toBeCloseTo(180, 9)
    expect(phases.minuteWheel).toBeCloseTo(365, 9)
    expect(phases.minutePinion).toBeCloseTo(0, 9)
    expect(phases.hourWheel).toBeCloseTo(184.5, 9)
  })
})

describe("forkAngle", () => {
  it("is zero with the balance at its centre", () => {
    expect(forkAngle(model, 0)).toBeCloseTo(0, 12)
  })

  it("rests on a banking pin outside ±26° (fork_rests_on_banking)", () => {
    expect(forkAngle(model, 26)).toBe(-model.phiMaxDeg)
    expect(forkAngle(model, 100)).toBe(-model.phiMaxDeg)
    expect(forkAngle(model, 270)).toBe(-model.phiMaxDeg)
    expect(forkAngle(model, -26)).toBe(model.phiMaxDeg)
    expect(forkAngle(model, -270)).toBe(model.phiMaxDeg)
  })

  it("follows the pin inside the window, the other way (fork_follows_pin)", () => {
    const r = model.esc.rp
    const d = model.esc.Dfb
    expect(forkAngle(model, 10)).toBeCloseTo(-Math.atan2(r * Math.sin(10 * DEG), d - r * Math.cos(10 * DEG)) / DEG, 12)
    expect(forkAngle(model, 10)).toBeLessThan(0)
    expect(forkAngle(model, -10)).toBeCloseTo(-forkAngle(model, 10), 12)
  })

  it("is continuous where the pin leaves the slot", () => {
    expect(forkAngle(model, 25.999999)).toBeCloseTo(-6, 5)
    expect(forkAngle(model, -25.999999)).toBeCloseTo(6, 5)
  })
})

describe("poseOf", () => {
  it("a running watch between beats: locked, with exact wheel positions", () => {
    const p = poseOf(model, state())
    expect(p.b).toBe(1000.3)
    expect(p.theta).toBeCloseTo(270 * Math.sin(Math.PI * 1000.3), 9)
    expect(p.phi).toBe(-model.phiMaxDeg)
    expect(p.Eint).toBe(1000)
    expect(p.g).toBe(1)
    expect(p.n).toBe(1001)
    expect(p.E).toBe(1001)
    expect(p.phase).toBe("locked")
    expect(p.powered).toBe(true)
    expect(p.amp).toBe(270)
    // 1001 beats: escape −12° each, fourth 1.2°, centre 0.02°, hour 1/600°
    expect(p.ang.escape).toBeCloseTo(360 - (1001 * 12) % 360, 9)
    expect(p.ang.fourth).toBeCloseTo((1001 * 1.2) % 360, 9)
    expect(p.ang.third).toBeCloseTo(360 - (1001 * 0.16) % 360, 9)
    expect(p.ang.centre).toBeCloseTo(1001 * 0.02, 9)
    expect(p.ang.barrel).toBeCloseTo(360 - 1001 / 300, 9)
    expect(p.ang.minuteWheel).toBeCloseTo(360 - 1001 / 150, 9)
    expect(p.ang.hour).toBeCloseTo(1001 / 600, 9)
    expect(p.ang.cannon).toBeCloseTo(1001 * 0.02, 9)
    expect(p.escapeDeg).toBe(p.ang.escape)
    expect(p.dialU).toEqual({ cannon: 12012, minuteWheel: 216000 - 4004, hour: 1001 })
    expect(p.shownBeats).toBe(1001)
    expect(p.lockedOnEntry).toBe(false)
    expect(p.slipH).toBe(0)
  })

  it("before the balance reaches the centre the beat has not happened yet", () => {
    const p = poseOf(model, state({ b: 1000.7 }))
    expect(p.Eint).toBe(1001)
    expect(p.g).toBe(0)
    expect(p.n).toBe(1001)
    expect(p.phase).toBe("locked")
  })

  it("at the centre crossing the tooth is on the impulse face, partway through the beat", () => {
    const even = poseOf(model, state({ b: 1002 }))
    expect(even.theta).toBeCloseTo(0, 6)
    expect(even.phi).toBeCloseTo(0, 6)
    expect(even.phase).toBe("impulse")
    expect(even.g).toBeCloseTo(0.2862, 3)
    expect(even.Eint).toBe(1002)
    expect(even.n).toBe(1002)
    expect(even.E).toBeCloseTo(1002.2862, 3)
    const odd = poseOf(model, state({ b: 1001 }))
    expect(odd.phase).toBe("impulse")
    expect(odd.g).toBeCloseTo(0.1855, 3)
  })

  it("goes through unlock, impulse and drop as the fork crosses", () => {
    // even beat k = 1002: the balance comes down from +26° through 0 to −26°
    const at = (theta: number) => {
      const b = 1002 - Math.asin(theta / 270) / Math.PI
      return poseOf(model, state({ b }))
    }
    expect(at(25).phase).toBe("unlock")
    expect(at(25).g).toBeLessThanOrEqual(0.004)
    expect(at(25).n).toBe(1002)
    expect(at(5).phase).toBe("impulse")
    expect(at(-25).phase).toBe("drop")
    expect(at(-25).g).toBeGreaterThanOrEqual(0.9)
    expect(at(-25).n).toBe(1003)
    expect(at(-27).phase).toBe("locked")
    expect(at(-27).g).toBe(1)
  })

  it("the escape wheel is held on the entry pallet after even beats and on the exit pallet after odd ones", () => {
    expect(poseOf(model, state({ b: 1001.3 })).n).toBe(1002)
    expect(poseOf(model, state({ b: 1001.3 })).lockedOnEntry).toBe(true)
    expect(poseOf(model, state({ b: 1000.3 })).lockedOnEntry).toBe(false)
  })

  it("an offset (beats swung while stopped) is not counted", () => {
    const p = poseOf(model, state({ offset: 400 }))
    expect(p.Eint).toBe(600)
    expect(p.n).toBe(601)
  })

  it("a stopped watch holds the frozen count whatever the balance does", () => {
    const p = poseOf(model, state({ powered: false, frozenE: 777, b: 5000.2, amp: 30 }))
    expect(p.phase).toBe("stopped")
    expect(p.powered).toBe(false)
    expect(p.Eint).toBe(777)
    expect(p.g).toBe(0)
    expect(p.n).toBe(777)
    expect(p.E).toBe(777)
    expect(p.theta).toBeCloseTo(30 * Math.sin(Math.PI * 5000.2), 9)
    expect(p.amp).toBe(30)
  })

  it("mainspring: stored = wound − 2 u per beat since the start", () => {
    const p = poseOf(model, state({ b: 1100.3 }))
    expect(p.n).toBe(1101)
    expect(p.storedU).toBe(1080000 - 2 * 100)
    expect(p.storedTurns).toBeCloseTo((1080000 - 200) / 216000, 12)
  })

  it("the arbor end of the mainspring turns only when wound", () => {
    const a = poseOf(model, state({ wound: 0 }))
    const b = poseOf(model, state({ wound: 3600 }))
    const later = poseOf(model, state({ wound: 3600, b: 5000.3 }))
    expect(a.arborDeg).toBeCloseTo(360 - 2002 * 360 / 216000, 9)
    expect((a.arborDeg - b.arborDeg + 360) % 360).toBeCloseTo(6, 9)
    expect(later.arborDeg).toBe(b.arborDeg)
  })

  it("slipping the hands moves the dial side only (set_slips_clutch)", () => {
    const plain = poseOf(model, state())
    const set = poseOf(model, state({ slipH: 18000 }))
    for (const id of ["escape", "fourth", "third", "centre", "barrel"] as const) expect(set.ang[id]).toBe(plain.ang[id])
    expect(set.dialU).toEqual({ cannon: 12012, minuteWheel: 216000 - 4004 - 72000, hour: 19001 })
    expect(set.ang.hour).toBeCloseTo(plain.ang.hour + 30, 9)
    expect(set.ang.cannon).toBeCloseTo(plain.ang.cannon, 9)
    expect(set.ang.minuteWheel).toBeCloseTo(plain.ang.minuteWheel - 120, 9)
    expect(set.shownBeats).toBe(19001)
    expect(set.slipH).toBe(18000)
  })

  it("slipAnim offsets the drawn hands but not the exact positions", () => {
    const set = poseOf(model, state({ slipH: 18000, slipAnim: 600 }))
    const done = poseOf(model, state({ slipH: 18000 }))
    expect(set.dialU).toEqual(done.dialU)
    expect(set.ang.hour).toBeCloseTo(done.ang.hour + 1, 9)
    expect(set.ang.cannon).toBeCloseTo(done.ang.cannon + 12, 9)
    expect(set.ang.minuteWheel).toBeCloseTo(done.ang.minuteWheel - 4, 9)
    expect(set.ang.fourth).toBe(done.ang.fourth)
  })

  it("what the hands show wraps at twelve hours", () => {
    expect(poseOf(model, state({ slipH: 215000 })).shownBeats).toBe(1)
  })
})

describe("makeModel and the WatchModel service", () => {
  it.effect("builds the same model every time", () =>
    Effect.gen(function*() {
      const again = yield* Effect.flatMap(watchConst, makeModel)
      assert.deepStrictEqual(again.pos, model.pos)
      assert.deepStrictEqual(again.gears, model.gears)
      assert.deepStrictEqual(Array.from(again.esc.tabEven), Array.from(model.esc.tabEven))
    }))

  it.effect("fails with a typed error when the escapement cannot be laid out", () =>
    Effect.gen(function*() {
      const K = yield* watchConst
      const error = yield* Effect.flip(makeModel({ ...K, escapeTeeth: 16 }))
      assert.strictEqual(error._tag, "EscapementGeometryError")
      assert.strictEqual(error._tag === "EscapementGeometryError" && error.reason, "CannotCalibrate")
    }))

  it.effect("fails with a typed error when the third wheel is too big to fit between its neighbours", () =>
    Effect.gen(function*() {
      const K = yield* watchConst
      // the same ratio with three times the teeth: 2.6 × (192 + 24) / 2 = 280.8 from the centre,
      // which the 59.8 to the fourth wheel cannot bring back to the 118 between them
      const error = yield* Effect.flip(makeModel({ ...K, centreWheelTeeth: K.centreWheelTeeth * 3, thirdPinion: K.thirdPinion * 3 }))
      assert.strictEqual(error._tag, "TrainLayoutError")
      assert.strictEqual(
        error.message,
        `the third wheel cannot be ${model.D.centreThird * 3} from the centre wheel and ${model.D.thirdFourth} from the fourth wheel: those two are 118 apart`
      )
    }))

  it.effect("fails the same way when the third wheel is too small to reach both neighbours", () =>
    Effect.gen(function*() {
      const K = yield* watchConst
      const reach = model.D.centreThird + model.D.thirdFourth
      assert.isAbove(reach, 118)
      // a centre wheel and third pinion of an eighth the teeth would leave a gap
      const small = { ...K, centreWheelTeeth: K.centreWheelTeeth / 8, thirdPinion: K.thirdPinion / 8 }
      assert.isBelow(model.M.centre * (small.centreWheelTeeth + small.thirdPinion) / 2 + model.D.thirdFourth, 118)
      const error = yield* Effect.flip(makeModel(small))
      assert.strictEqual(error._tag, "TrainLayoutError")
    }))

  it.effect("fails with a typed error when the hour wheel would not sit on the cannon pinion's axis", () =>
    Effect.gen(function*() {
      const K = yield* watchConst
      assert.strictEqual(model.D.cannonMinute, 60)
      assert.strictEqual(model.D.minuteHour, 60)
      const error = yield* Effect.flip(makeModel({ ...K, minutePinion: K.minutePinion * 2, hourWheelTeeth: K.hourWheelTeeth * 2 }))
      assert.strictEqual(error._tag, "TrainLayoutError")
      assert.strictEqual(
        error.message,
        "the minute wheel cannot be 60 from the cannon pinion and 120 from the hour wheel: those two share an axis"
      )
    }))

  it.effect("builds when both meshes of the motion work are cut finer together", () =>
    Effect.gen(function*() {
      const K = yield* watchConst
      const finer = yield* makeModel({
        ...K,
        cannonPinion: K.cannonPinion * 2,
        minuteWheelTeeth: K.minuteWheelTeeth * 2,
        minutePinion: K.minutePinion * 2,
        hourWheelTeeth: K.hourWheelTeeth * 2
      })
      assert.strictEqual(finer.D.cannonMinute, 120)
      assert.deepStrictEqual(finer.pos.minuteWheel.map((x) => Math.round(x * 1e9) / 1e9 + 0), [-120, 0])
    }))

  it.effect("the layer provides the model of this watch", () =>
    Effect.gen(function*() {
      const W = yield* WatchModel
      assert.strictEqual(W.REV, 216000)
      assert.strictEqual(W.K.escapeTeeth, 15)
      assert.deepStrictEqual(W.pos, model.pos)
    }).pipe(Effect.provide(WatchModel.layer)))
})
