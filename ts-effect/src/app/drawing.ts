/** The line drawing: built once as SVG, then moved every frame from a `Pose`. */
import { f } from "../format.ts"
import { DEG, mod, rotAbout, type Vec2 } from "../geometry.ts"
import type { ArborId, GearId, Model, Pose } from "../model.ts"
import { HAIR_TURNS, type PartId } from "../parts.ts"
import { circleD, gearOutline, pt, spiral, windows, xy } from "../shapes.ts"
import { el } from "./dom.ts"

export interface Drawing {
  /** The SVG groups of each part, for highlighting. */
  readonly partNodes: Readonly<Record<string, ReadonlyArray<SVGElement>>>
  /** Move everything to a pose. */
  draw(p: Pose): void
}

export const buildDrawing = (svg: SVGSVGElement, W: Model): Drawing => {
  const { esc: E, gears, K, pos } = W
  const dyn: Array<{ node: SVGElement; key: ArborId }> = [] // rotated by the arbor angle each frame
  const partNodes: Record<string, Array<SVGElement>> = {}

  const partGroup = (part: PartId, at?: Vec2): SVGElement => {
    const g = el("g", { "data-part": part, transform: at ? "translate(" + pt(at) + ")" : "" }, svg)
    ;(partNodes[part] ??= []).push(g)
    return g
  }
  const turning = (g: SVGElement, key: ArborId): SVGElement => {
    const d = el("g", {}, g)
    dyn.push({ node: d, key })
    return d
  }
  const gearPath = (parent: SVGElement, id: GearId, cls: string, extra = ""): SVGElement => {
    const G = gears[id]
    return el("path", {
      d: gearOutline(G.N, G.m) + extra,
      class: "ln " + cls,
      "fill-rule": "evenodd",
      transform: "rotate(" + f(G.phase) + ")"
    }, parent)
  }
  const wheel = (parent: SVGElement, id: GearId, hub: number, spokes: number, sw: number): void => {
    const G = gears[id]
    const rim = G.rp - 1.2 * G.m - 1.9 * G.m
    gearPath(parent, id, "brass", windows(hub, rim, spokes, sw, 0.3))
  }
  const pivot = (parent: SVGElement): SVGElement => el("circle", { r: 2.1, class: "ln steel np" }, parent)

  // 15 mainplate: dial ring, minute track, seconds track, banking pins, stud
  const gPlate = partGroup("plate")
  el("circle", { r: 254, class: "ln plate" }, gPlate)
  el("circle", { r: 254, class: "hit" }, gPlate)
  for (let i = 0; i < 60; i++) {
    const a = i * 6 * DEG
    const long = i % 5 === 0
    el("path", {
      d: "M" + xy(long ? 236 : 244, a) + "L" + xy(250, a),
      class: "tick np",
      "stroke-width": long ? 1.6 : 1
    }, gPlate)
  }
  {
    const s = el("g", { transform: "translate(" + pt(pos.fourth) + ")", class: "np" }, gPlate)
    for (let i = 0; i < 12; i++) {
      el("path", { d: "M" + xy(i % 3 === 0 ? 41 : 44, i * 30 * DEG) + "L" + xy(47, i * 30 * DEG), class: "tick" }, s)
    }
  }

  // 02 barrel, 01 mainspring, 03 ratchet + click
  const barrelWall = gears.barrel.rp - 1.2 * gears.barrel.m - 4.5
  const arborR = 15
  {
    const g = turning(partGroup("barrel", pos.barrel), "barrel")
    gearPath(g, "barrel", "brass")
    el("circle", { r: barrelWall, class: "ln brass wire" }, g)
  }
  const gSpring = turning(partGroup("mainspring", pos.barrel), "barrel")
  const springPath = [
    el("path", { class: "ln blue wire", style: "stroke-width:1.5" }, gSpring),
    el("path", { class: "hit", style: "stroke-width:4" }, gSpring)
  ]
  const RAT = { ro: 30, ri: 27, N: K.ratchetTeeth, clickAt: 118 }
  const gRatchet = partGroup("ratchet", pos.barrel)
  const ratchetNode = el("g", {}, gRatchet)
  {
    const p = 2 * Math.PI / RAT.N
    let d = "M" + xy(RAT.ri, 0)
    for (let k = 0; k < RAT.N; k++) d += "L" + xy(RAT.ro, (k + 1) * p) + "L" + xy(RAT.ri, (k + 1) * p)
    el("path", { d: d + "Z" + windows(10, 22, 3, 2.4, 0), class: "ln steel", "fill-rule": "evenodd" }, ratchetNode)
    el("rect", { x: -4, y: -4, width: 8, height: 8, class: "ln steel" }, ratchetNode) // winding square
  }
  // click (pawl) pivoted on the plate, pressing against a tooth face
  const clickA = RAT.clickAt * DEG
  const pawlQ: Vec2 = [(RAT.ro + 5) * Math.cos(clickA + 26 * DEG), (RAT.ro + 5) * Math.sin(clickA + 26 * DEG)]
  const tip0: Vec2 = [RAT.ri * Math.cos(clickA), RAT.ri * Math.sin(clickA)]
  const pawlL = Math.hypot(tip0[0] - pawlQ[0], tip0[1] - pawlQ[1])
  const pawlDQ = Math.hypot(pawlQ[0], pawlQ[1])
  const toC = Math.atan2(-pawlQ[1], -pawlQ[0])
  const b0 = Math.atan2(tip0[1] - pawlQ[1], tip0[0] - pawlQ[0])
  const om0 = Math.acos((pawlDQ * pawlDQ + pawlL * pawlL - RAT.ri * RAT.ri) / (2 * pawlDQ * pawlL))
  const pawlSign = Math.abs(mod(b0 - (toC + om0) + Math.PI, 2 * Math.PI) - Math.PI) < 1e-6 ? 1 : -1
  const pawlNode = el("g", {}, gRatchet)
  el("path", { d: "M0,-2.6L" + f(pawlL) + ",-0.5L" + f(pawlL + 0.5) + ",1.3L0,2.6Z", class: "ln steel" }, pawlNode)
  el("circle", { r: 1.5, class: "ln steel" }, pawlNode)
  el("path", {
    d: "M" + pt(pawlQ) + "q8,10 -2,22",
    class: "ln steel wire np",
    transform: "rotate(" + f((clickA / DEG) - 118) + " " + pt(pawlQ) + ")"
  }, gRatchet) // click spring

  // 04–07 going train
  {
    const g = turning(partGroup("centre", pos.centre), "centre")
    wheel(g, "centreWheel", 25, 5, 3)
    gearPath(g, "centrePinion", "steel")
    pivot(g)
  }
  {
    const g = turning(partGroup("third", pos.third), "third")
    wheel(g, "thirdWheel", 14, 5, 2.5)
    gearPath(g, "thirdPinion", "steel")
    pivot(g)
  }
  {
    const g = turning(partGroup("fourth", pos.fourth), "fourth")
    wheel(g, "fourthWheel", 13, 5, 2.4)
    gearPath(g, "fourthPinion", "steel")
    pivot(g)
  }
  {
    const g = turning(partGroup("escape", pos.escape), "escape")
    const R = E.R
    const rr = 0.70 * R
    const p = E.pitch
    let d = ""
    for (let j = 0; j < K.escapeTeeth; j++) {
      const a = E.psi0 + j * p // tip; the tooth body trails behind it (larger angles)
      d += (j ? "L" : "M") + xy(rr, a + 12 * DEG) + "L" + xy(R, a) + "L" + xy(rr, a + 21 * DEG) +
        "A" + f(rr) + " " + f(rr) + " 0 0 1 " + xy(rr, a + p + 12 * DEG)
    }
    el("path", { d: d + "Z" + windows(10.5, 0.58 * R, 4, 1.9, E.psi0), class: "ln brass", "fill-rule": "evenodd" }, g)
    gearPath(g, "escapePinion", "steel")
    pivot(g)
  }

  // 08 pallet fork (local frame: x toward the balance, origin at the pivot)
  const forkNode = el("g", {}, partGroup("fork", E.P))
  {
    const hw = 1.85
    const x0 = E.Dfb - E.rp - 2.1
    const x1 = E.Dfb - E.rp + 1.0
    // anchor: two arms from the pivot, each gripping the upper part of its stone
    let d = ""
    const lerp = (p: Vec2, q: Vec2, t: number): Vec2 => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]
    for (const st of [E.stoneELocal, E.stoneXLocal]) {
      const g1 = lerp(st[3], st[0], 0.45)
      const g2 = lerp(st[2], st[1], 0.45)
      const c = lerp(st[2], st[3], 0.5)
      const len = Math.hypot(c[0], c[1])
      const n: Vec2 = [-c[1] / len * 3.1, c[0] / len * 3.1]
      const side = (g1[0] * n[0] + g1[1] * n[1]) > (g2[0] * n[0] + g2[1] * n[1])
      const a = side ? g1 : g2
      const b = side ? g2 : g1
      const a2 = side ? st[3] : st[2]
      const b2 = side ? st[2] : st[3]
      const e2: Vec2 = [(a2[0] + b2[0]) / 2 + c[0] / len * 1.6, (a2[1] + b2[1]) / 2 + c[1] / len * 1.6]
      d += "M" + pt(n) + "L" + pt(a) + "L" + pt(a2) + "L" + pt(e2) + "L" + pt(b2) + "L" + pt(b) + "L" +
        pt([-n[0], -n[1]]) + "Z"
    }
    el("path", { d, class: "ln steel" }, forkNode)
    el("path", {
      d: "M0,-2.6L" + f(x0 - 5) + ",-2L" + f(x0 - 1) + ",-4.7L" + f(x1) + ",-5L" + f(x1) + "," + f(-hw) + "L" + f(x0) +
        "," + f(-hw) + "L" + f(x0) + "," + f(hw) + "L" + f(x1) + "," + f(hw) + "L" + f(x1) + ",5L" + f(x0 - 1) +
        ",4.7L" + f(x0 - 5) + ",2L0,2.6Z",
      class: "ln steel"
    }, forkNode)
    for (const st of [E.stoneELocal, E.stoneXLocal]) {
      el("path", { d: "M" + st.map(pt).join("L") + "Z", class: "ln ruby" }, forkNode)
    }
    el("circle", { r: 2.1, class: "ln steel np" }, forkNode)
    // banking pins belong to the plate
    const bx = 21
    const by = 2.1 + 1.2 + bx * Math.tan(E.phiMax)
    for (const s of [-1, 1]) {
      const c = rotAbout([E.P[0] + bx, E.P[1] + s * by], E.P, E.gamma)
      el("circle", { cx: f(c[0]), cy: f(c[1]), r: 1.2, class: "ln plate np", style: "fill:var(--muted)" }, gPlate)
    }
  }

  // 09 balance wheel (with roller and impulse pin), 10 hairspring
  const HAIR = { turns: HAIR_TURNS, rin: 6.5, rout: 31, stud: E.gamma + 100 * DEG }
  const balanceNode = el("g", {}, partGroup("balance", E.Bc))
  {
    const ro = 48
    const ri = 43.5
    el("path", {
      d: circleD(ro) + windows(5.5, ri, 2, 2.3, E.gamma + 90 * DEG),
      class: "ln brass",
      "fill-rule": "evenodd"
    }, balanceNode)
    el("circle", { r: E.rp + 2.6, class: "ln steel" }, balanceNode) // roller
    const pin: Vec2 = [E.rp * Math.cos(E.gamma + Math.PI), E.rp * Math.sin(E.gamma + Math.PI)]
    el("circle", { cx: f(pin[0]), cy: f(pin[1]), r: 1.6, class: "ln ruby" }, balanceNode) // impulse pin
    el("circle", { r: 2.1, class: "ln steel np" }, balanceNode)
  }
  const gHair = partGroup("hairspring", E.Bc)
  const hairPath = [
    el("path", { class: "ln blue wire", style: "stroke-width:1.2" }, gHair),
    el("path", { class: "hit", style: "stroke-width:6" }, gHair)
  ]
  {
    // hairspring stud, on the plate
    const st: Vec2 = [
      E.Bc[0] + (HAIR.rout + 1.5) * Math.cos(HAIR.stud),
      E.Bc[1] + (HAIR.rout + 1.5) * Math.sin(HAIR.stud)
    ]
    el("rect", {
      x: f(st[0] - 2.2),
      y: f(st[1] - 2.2),
      width: 4.4,
      height: 4.4,
      class: "ln plate np",
      style: "fill:var(--muted)"
    }, gPlate)
  }

  // 12 minute wheel, 13 hour wheel, 11 cannon pinion (dial side)
  {
    const g = turning(partGroup("minuteWheel", pos.minuteWheel), "minuteWheel")
    wheel(g, "minuteWheel", 16.5, 4, 2.4)
    gearPath(g, "minutePinion", "steel")
    pivot(g)
  }
  {
    const g = turning(partGroup("hourWheel", pos.hour), "hour")
    wheel(g, "hourWheel", 20.5, 4, 2.6)
  }
  {
    const g = turning(partGroup("cannon", pos.centre), "cannon")
    gearPath(g, "cannonPinion", "steel")
    pivot(g)
  }

  // 14 hands
  {
    const gh = turning(partGroup("hands", pos.hour), "hour")
    el("path", { d: "M-3.4,13L-2.3,-96L0,-108L2.3,-96L3.4,13Z", class: "ln blue hand" }, gh)
    const gm = turning(partGroup("hands", pos.centre), "cannon")
    el("path", { d: "M-2.4,16L-1.5,-196L0,-208L1.5,-196L2.4,16Z", class: "ln blue hand" }, gm)
    el("circle", { r: 4.2, class: "ln blue hand" }, gm)
    const gs = turning(partGroup("hands", pos.fourth), "fourth")
    el("path", { d: "M-0.9,11L-0.5,-40L0.5,-40L0.9,11Z", class: "ln blue hand" }, gs)
    el("circle", { r: 2.2, class: "ln blue hand" }, gs)
  }

  /* ---------------- per-frame drawing ---------------- */
  const gamDeg = E.gamma / DEG
  let lastSpring = -1
  let ratchetPhase: number | null = null

  const draw = (p: Pose): void => {
    for (const d of dyn) d.node.setAttribute("transform", "rotate(" + f(p.ang[d.key]) + ")")
    forkNode.setAttribute("transform", "rotate(" + f(gamDeg + p.phi) + ")")
    balanceNode.setAttribute("transform", "rotate(" + f(p.theta) + ")")
    // hairspring: outer end fixed at the stud, inner end turns with the balance
    const tw = HAIR.turns * 2 * Math.PI - p.theta * DEG
    const hd = spiral(330, (s) => [HAIR.rin + (HAIR.rout - HAIR.rin) * s, HAIR.stud - tw * (1 - s)])
    for (const path of hairPath) path.setAttribute("d", hd)
    // mainspring, drawn in the barrel's frame: stored + dead coils between arbor and wall
    if (Math.abs(p.storedTurns - lastSpring) > 0.002) {
      lastSpring = p.storedTurns
      const coils = W.DEAD_COILS + Math.max(0, p.storedTurns)
      const gammaExp = 0.6 + 1.2 * Math.max(0, p.storedTurns) / K.springTurns
      const sd = spiral(
        Math.ceil(coils * 44),
        (s) => [arborR + (barrelWall - 2 - arborR) * Math.pow(s, gammaExp), -coils * 2 * Math.PI * (1 - s)]
      )
      for (const path of springPath) path.setAttribute("d", sd)
    }
    // ratchet turns with the arbor; the click rides the teeth
    ratchetPhase ??= RAT.clickAt - p.arborDeg - 0.35
    ratchetNode.setAttribute("transform", "rotate(" + f(p.arborDeg + ratchetPhase) + ")")
    const x = mod(RAT.clickAt - p.arborDeg - ratchetPhase, 360 / RAT.N) / (360 / RAT.N)
    const rt = RAT.ri + (RAT.ro - RAT.ri) * x
    const om = Math.acos((pawlDQ * pawlDQ + pawlL * pawlL - rt * rt) / (2 * pawlDQ * pawlL))
    pawlNode.setAttribute(
      "transform",
      "translate(" + pt(pawlQ) + ") rotate(" + f((toC + pawlSign * om) / DEG) + ")"
    )
  }

  return { partNodes, draw }
}
