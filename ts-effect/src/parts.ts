/**
 * The fifteen parts of the movement: what each one is, its equations, its live
 * values, and the Lean definitions and theorems that prove how it works.
 */
import { f, fmtInt, hms, signed, slipText } from "./format.ts"
import { DEG, mod } from "./geometry.ts"
import type { ArborId, DialId, Model, Phase, Pose, SimState, TrainId } from "./model.ts"

export type PartId =
  | "mainspring"
  | "barrel"
  | "ratchet"
  | "centre"
  | "third"
  | "fourth"
  | "escape"
  | "fork"
  | "balance"
  | "hairspring"
  | "cannon"
  | "minuteWheel"
  | "hourWheel"
  | "hands"
  | "plate"

/** Things a live row may show that are not part of the pose. */
export interface LiveExtra {
  /** The time the hands show, as text. */
  readonly time: string
  /** Is the ratchet being wound in this frame? */
  readonly winding: boolean
}

export type LiveRow = readonly [label: string, value: (p: Pose, s: SimState, x: LiveExtra) => string]

export interface Part {
  readonly id: PartId
  readonly name: string
  readonly spec: string
  /** Name of the CSS colour variable of its material. */
  readonly colour: "blue" | "brass" | "steel" | "muted"
  readonly role: string
  /** One-line equation for the tooltip (HTML). */
  readonly tip: string
  /** Equations (HTML). */
  readonly math: ReadonlyArray<string>
  readonly live: ReadonlyArray<LiveRow>
  /** Names of the Lean definitions and theorems about this part. */
  readonly proofs: ReadonlyArray<string>
}

/** The hairspring as drawn. */
export const HAIR_TURNS = 7.5

export const PHASE_TEXT: Readonly<Record<Phase, string>> = {
  locked: "locked: tooth resting on a pallet",
  unlock: "unlocking: the stone slides out, the wheel recoils a hair",
  impulse: "impulse: the tooth pushes the stone",
  drop: "drop: the next tooth lands on the other stone",
  stopped: "stopped: no torque on the wheel"
}

export const makeParts = (W: Model): ReadonlyArray<Part> => {
    const K = W.K, E = W.esc
    const { BPS, PER, REV } = W
    const HAIR = { turns: HAIR_TURNS }
    const PHASE = PHASE_TEXT
    const v = (s: string) => '<i>' + s + '</i>';
    const num = (s: string) => '<span class="n">' + s + '</span>';
    const theta = (sub: string) => 'θ<sub>' + sub + '</sub>';
    const angleRow = (id: ArborId) => (p: Pose) => signed(mod(p.ang[id] + 180, 360) - 180, 2) + '°';
    const uRow = (id: TrainId) => (p: Pose) => fmtInt(mod(PER[id] * p.n, REV)) + ' u';
    const dialRow = (id: DialId) => (p: Pose) => fmtInt(p.dialU[id]) + ' u';
    const slipRow = (p: Pose) => slipText(p.slipH, BPS);
    const dist = (label: string, m: number, a: number, b: number): LiveRow => [label, () => m + ' × (' + a + ' + ' + b + ') / 2 = ' + f(m * (a + b) / 2)];

    const PARTS: ReadonlyArray<Part> = [
        { id: 'mainspring', name: 'Mainspring', spec: 'blued steel strip · ' + K.springTurns + ' turns', colour: 'blue',
            role: 'The energy store. Its inner end hooks onto the arbor and its outer end onto the barrel wall. Winding turns the arbor, and the spring pays those turns back out by turning the barrel.',
            tip: 'stored = barrel − arbor',
            math: ['stored = ' + theta('barrel') + ' − ' + theta('arbor'), 'each beat spends ' + num('2 u') + ' of it', 'full wind: ' + num(K.springTurns + ' turns × 6 h = 42 h') + '<small>The watch runs while at least 2 u are stored, then stops.</small>'],
            live: [['Stored', (p) => p.storedTurns.toFixed(3) + ' turns'], ['Stored, exact', (p) => fmtInt(p.storedU) + ' u'], ['Runs for another', (p) => hms(p.storedU / 2 / BPS)], ['State', (p) => p.powered ? 'running' : (p.storedU >= 2 ? 'starting' : 'run down: wind it')]],
            proofs: ['stored', 'stored_bookkeeping', 'tick', 'runs_while_wound', 'stops_when_run_down', 'full_wind_runs_42_hours'] },
        { id: 'barrel', name: 'Barrel', spec: K.barrelTeeth + ' teeth', colour: 'brass',
            role: 'A toothed drum around the mainspring. It is the first wheel of the train and turns the centre pinion.',
            tip: theta('barrel') + ' = −2·n u',
            math: [theta('barrel') + '(' + v('n') + ') = ' + num('−2·') + v('n') + num(' u'), num('72·') + theta('barrel') + num(' + 12·') + theta('centre') + num(' = 0') + '<small>So the centre wheel makes 6 turns for each turn of the barrel: one barrel turn lasts 6 hours.</small>'],
            live: [['Angle now', angleRow('barrel')], ['θ(n) mod one turn', uRow('barrel')], ['Rate', () => '1 turn in 6 h, anticlockwise']],
            proofs: ['Meshed', 'barrel_drives_centre', 'power_reserve'] },
        { id: 'ratchet', name: 'Ratchet wheel and click', spec: K.ratchetTeeth + ' saw teeth · one pawl', colour: 'steel',
            role: 'The ratchet wheel sits on the square of the barrel arbor, where the key or crown turns it. The click is a sprung pawl that lets it turn one way only, so the wound spring cannot escape backwards.',
            tip: 'teeth ≤ foldl click teeth twists',
            math: ['click(' + v('t') + ', wind) = ' + v('t') + num(' + 1'), 'click(' + v('t') + ', back) = ' + v('t'), v('t') + ' ≤ foldl click ' + v('t') + ' twists<small>Whatever is done to it, the tooth count never goes down. One click is 1/60 turn = 3600 u.</small>'],
            live: [['Wound since page opened', (_p, s) => Math.floor(s.wound / 3600) + ' clicks = ' + (s.wound / REV).toFixed(2) + ' turns'], ['Arbor angle', (p) => p.arborDeg.toFixed(2) + '°'], ['Pawl', (_p, _s, x) => x.winding ? 'riding up a tooth' : 'seated against a tooth']],
            proofs: ['click', 'click_never_unwinds', 'ratchet_step'] },
        { id: 'centre', name: 'Centre wheel and pinion', spec: K.centreWheelTeeth + ' teeth · ' + K.centrePinion + ' leaves', colour: 'brass',
            role: 'Driven by the barrel, it turns once an hour. Its arbor passes through the plate to the dial side, where it carries the cannon pinion and the minute hand.',
            tip: theta('centre') + ' = +12·n u',
            math: [theta('centre') + '(' + v('n') + ') = ' + num('+12·') + v('n') + num(' u'), theta('centre') + '(' + v('n') + num(' + 18 000) = ') + theta('centre') + '(' + v('n') + ') + ' + num('1 turn') + '<small>18 000 beats is one hour.</small>'],
            live: [['Angle now', angleRow('centre')], ['θ(n) mod one turn', uRow('centre')], ['Rate', () => '1 turn per hour, clockwise']],
            proofs: ['going_train', 'minute_hand'] },
        { id: 'third', name: 'Third wheel and pinion', spec: K.thirdWheelTeeth + ' teeth · ' + K.thirdPinion + ' leaves', colour: 'brass',
            role: 'An intermediate wheel. It steps the speed up between the centre wheel and the fourth wheel and reverses direction twice so the seconds hand turns clockwise.',
            tip: theta('third') + ' = −96·n u',
            math: [theta('third') + '(' + v('n') + ') = ' + num('−96·') + v('n') + num(' u'), num('64·') + theta('centre') + num(' + 8·') + theta('third') + num(' = 0 ⟹ ') + theta('third') + num(' = −8·') + theta('centre')],
            live: [['Angle now', angleRow('third')], ['θ(n) mod one turn', uRow('third')], ['Rate', () => '8 turns per hour, anticlockwise']],
            proofs: ['Meshed', 'going_train'] },
        { id: 'fourth', name: 'Fourth wheel and pinion', spec: K.fourthWheelTeeth + ' teeth · ' + K.fourthPinion + ' leaves', colour: 'brass',
            role: 'Turns once a minute, so the seconds hand is simply pressed onto its arbor. It drives the escape pinion.',
            tip: theta('fourth') + ' = +720·n u',
            math: [theta('fourth') + '(' + v('n') + ') = ' + num('+720·') + v('n') + num(' u = 1.2°·') + v('n'), theta('fourth') + num(' = 60·') + theta('centre') + '<small>60 turns for each turn of the centre wheel, in the same direction.</small>'],
            live: [['Angle now', angleRow('fourth')], ['θ(n) mod one turn', uRow('fourth')], ['Rate', () => '1 turn per minute, clockwise']],
            proofs: ['fourth_is_seconds', 'seconds_hand'] },
        { id: 'escape', name: 'Escape wheel and pinion', spec: K.escapeTeeth + ' teeth · ' + K.escapePinion + ' leaves', colour: 'brass',
            role: 'The last wheel of the train. The pallets hold it still and let it through half a tooth at each beat, so the whole train moves in steps that the balance counts out.',
            tip: theta('escape') + ' = −7200·n u = −12°·n',
            math: [theta('escape') + '(' + v('n') + ') = ' + num('−7200·') + v('n') + num(' u = −12°·') + v('n'), 'steps after ' + v('n') + ' beats = ' + v('n') + '<small>15 teeth, so 30 half-teeth per turn. A tooth stands at the entry pallet on even steps and at the exit pallet on odd steps, never both.</small>'],
            live: [['Angle now', angleRow('escape')], ['Step, n mod 30', (p) => String(mod(p.n, 30))], ['Held by', (p) => p.lockedOnEntry ? 'entry pallet' : 'exit pallet'], ['Rate', () => '10 turns per minute, anticlockwise']],
            proofs: ['escape_step', 'Esc.beats_count', 'toothAtExit', 'exactly_one_pallet'] },
        { id: 'fork', name: 'Pallet fork', spec: 'two ruby pallets · swings ±' + f(W.phiMaxDeg) + '°', colour: 'steel',
            role: 'A lever with a pallet stone at each side and a slot at its tail. The balance’s impulse pin flicks the slot across at each beat. One stone lifts out and releases a tooth, which gives the fork (and through it the balance) a push before the other stone catches the next tooth.',
            tip: 'φ = clamp(pin position, ±' + f(W.phiMaxDeg) + '°)',
            math: ['φ(θ) = −atan( ' + v('r') + '·sin θ / (' + v('d') + ' − ' + v('r') + '·cos θ) ) for |θ| ≤ ' + num(f(W.thetaLdeg) + '°'), 'φ = ' + num('∓' + f(W.phiMaxDeg) + '°') + ' for |θ| ≥ ' + num(f(W.thetaLdeg) + '°') + '<small>Pin in slot, then a banking pin. ' + v('r') + ' = ' + E.rp.toFixed(2) + ' is the impulse-pin radius, ' + v('d') + ' = ' + E.Dfb + ' the fork-to-balance distance. In Lean: forkPos L θ = max(−L, min(L, θ)).</small>'],
            live: [['Fork angle φ', (p) => signed(p.phi, 2) + '°'], ['Stone in the wheel', (p) => p.phi > 0 ? 'entry' : 'exit'], ['Now', (p) => PHASE[p.phase]]],
            proofs: ['Esc', 'Esc.Locked', 'Esc.beat', 'Esc.beat_locked', 'forkPos', 'fork_follows_pin', 'fork_rests_on_banking', 'fork_bounded'] },
        { id: 'balance', name: 'Balance wheel', spec: '2.5 Hz · swings ±' + W.AMP + '°', colour: 'brass',
            role: 'The timekeeper: a rim with inertia that swings back and forth on the hairspring. Its roller carries the ruby impulse pin. Every pass through the centre is one beat.',
            tip: 'I·θ̈ = −k·θ, θ(t) = ' + W.AMP + '°·sin(2π·2.5·t)',
            math: [v('I') + '·θ̈ = −' + v('k') + '·θ', 'θ(' + v('t') + ') = ' + num(W.AMP + '°') + '·sin(2π·' + num('2.5') + '·' + v('t') + ')', 'd/d' + v('t') + ' (½' + v('I') + 'ω² + ½' + v('k') + 'θ²) = ' + v('I') + 'ωα + ' + v('k') + 'θω = ' + num('0') + '<small>Two beats per swing, 5 per second, 18 000 per hour.</small>'],
            live: [['Angle θ', (p) => signed(p.theta, 1) + '°'], ['Amplitude', (p) => p.amp.toFixed(0) + '°'], ['Impulse pin', (p) => Math.abs(p.theta) < W.thetaLdeg ? 'in the fork slot' : 'clear of the fork (free swing)'], ['Beats completed, n', (p) => fmtInt(p.n)]],
            proofs: ['Oscillates', 'energy_conserved', 'beats_per_hour'] },
        { id: 'hairspring', name: 'Hairspring', spec: 'spiral spring · ' + HAIR.turns + ' coils', colour: 'blue',
            role: 'A fine spiral fixed to the balance staff at its centre and to the plate at its outer end. Twist it and it pushes back in proportion. That proportionality is what makes the swing take the same time whether it is wide or narrow.',
            tip: 'τ = −k·θ',
            math: ['τ = −' + v('k') + '·θ', v('I') + '·(' + v('c') + 'α) = −' + v('k') + '·(' + v('c') + 'θ) for every ' + v('c') + '<small>Isochronism: scale a valid swing by any factor and it is still valid, with the same timing.</small>'],
            live: [['Twist θ', (p) => signed(p.theta, 1) + '°'], ['Restoring torque', (p) => signed(-p.theta * DEG, 3) + ' × k'], ['Coils right now', (p) => (HAIR.turns - p.theta / 360).toFixed(3)]],
            proofs: ['Oscillates', 'isochronous'] },
        { id: 'cannon', name: 'Cannon pinion', spec: K.cannonPinion + ' leaves · friction clutch', colour: 'steel',
            role: 'A tube pressed friction-tight onto the centre arbor on the dial side. It carries the minute hand and drives the minute wheel. In running it turns with the arbor. Push the hands round and it slips on the arbor instead, which is how the time is set without disturbing the train.',
            tip: theta('cannon') + ' = 12·(n + s) u',
            math: [theta('cannon') + ' = ' + theta('centre') + num(' + 12·') + v('s') + ' = ' + num('12·(') + v('n') + ' + ' + v('s') + num(') u') + '<small>' + v('s') + ' is how far the hands have been slipped, in u of hour-hand travel. Setting changes ' + v('s') + ' and nothing else.</small>', num('12·') + theta('cannon') + num(' + 36·') + theta('minute wheel') + num(' = 0') + '<small>The mesh holds for every ' + v('s') + '.</small>', 'for every ' + v('h') + ' there is an ' + v('s') + ' with ' + theta('hour') + ' = ' + v('h') + '<small>Any time can be set.</small>'],
            live: [['Angle now', angleRow('cannon')], ['θ mod one turn', dialRow('cannon')], ['Slipped on the arbor, s', slipRow], ['Rate', () => '1 turn per hour, clockwise']],
            proofs: ['cannonSet', 'set_slips_clutch', 'set_keeps_mesh', 'set_reaches_any_time', 'motion_works'] },
        { id: 'minuteWheel', name: 'Minute wheel and pinion', spec: K.minuteWheelTeeth + ' teeth · ' + K.minutePinion + ' leaves', colour: 'brass',
            role: 'The idler of the motion works. Its wheel takes the motion from the cannon pinion and its pinion passes it to the hour wheel, slowing it down by 3 and then by 4. It follows the cannon pinion in running and in setting alike.',
            tip: theta('minute wheel') + ' = −4·(n + s) u',
            math: [theta('minute wheel') + ' = ' + num('−4·(') + v('n') + ' + ' + v('s') + num(') u'), theta('cannon') + num(' = −3·') + theta('minute wheel') + ',  ' + theta('minute wheel') + num(' = −4·') + theta('hour')],
            live: [['Angle now', angleRow('minuteWheel')], ['θ mod one turn', dialRow('minuteWheel')], ['Rate', () => '1 turn in 3 h, anticlockwise']],
            proofs: ['motion_works', 'set_keeps_mesh'] },
        { id: 'hourWheel', name: 'Hour wheel', spec: K.hourWheelTeeth + ' teeth', colour: 'brass',
            role: 'Rides loosely on the cannon pinion and carries the hour hand. Two meshes bring it back to the same direction as the minute hand at one twelfth of the speed, so the two hands can never be set out of step with each other.',
            tip: theta('hour') + ' = (n + s) u',
            math: [theta('hour') + ' = ' + v('n') + ' + ' + v('s') + num(' u'), theta('cannon') + num(' = 12·') + theta('hour') + '<small>3 × 4 = 12, and two reversals cancel. One unit u is defined as this wheel’s movement per beat.</small>'],
            live: [['Angle now', angleRow('hour')], ['θ mod one turn', dialRow('hour')], ['Rate', () => '1 turn in 12 h, clockwise']],
            proofs: ['motion_works', 'hands_stay_in_step', 'hour_hand'] },
        { id: 'hands', name: 'Hands', spec: 'hour · minute · small seconds', colour: 'blue',
            role: 'Three pointers pressed onto three arbors: the hour wheel, the cannon pinion and the fourth wheel. Hour and minute hands are set together through the cannon-pinion clutch. The seconds hand sits on the train itself, so it can only be brought round by letting the watch run.',
            tip: 'seconds = 720·n, minutes = 12·(n + s), hours = (n + s) u',
            math: ['seconds hand = ' + theta('fourth') + ' = ' + num('720·') + v('n') + num(' u') + '<small>one turn per 300 beats; cannot be set, but any reading comes round within 300 beats</small>', 'minute hand = ' + theta('cannon') + ' = ' + num('12·(') + v('n') + ' + ' + v('s') + num(') u') + '<small>one turn per 18 000 beats</small>', 'hour hand = ' + theta('hour') + ' = ' + v('n') + ' + ' + v('s') + num(' u') + '<small>one turn per 216 000 beats</small>'],
            live: [['Time shown', (_p, _s, x) => x.time], ['Hour hand', (p) => p.ang.hour.toFixed(3) + '°'], ['Minute hand', (p) => p.ang.cannon.toFixed(2) + '°'], ['Seconds hand', (p) => p.ang.fourth.toFixed(1) + '°'], ['Hands slipped, s', slipRow]],
            proofs: ['hands_stay_in_step', 'running_keeps_setting', 'seconds_by_running', 'escapeWheel', 'positions_forced', 'seconds_hand', 'minute_hand', 'hour_hand'] },
        { id: 'plate', name: 'Mainplate', spec: 'frame · 8 pivots · 2 banking pins', colour: 'muted',
            role: 'The frame that holds every pivot at a fixed distance from its neighbours, plus the banking pins and the hairspring stud. Gears only obey the mesh law if their centres are the right distance apart.',
            tip: 'centre distance = m·(a + b) / 2',
            math: ['centre distance = ' + v('m') + '·(' + v('a') + ' + ' + v('b') + ') / 2<small>' + v('m') + ' is the module (tooth size), ' + v('a') + ' and ' + v('b') + ' the tooth counts.</small>', v('m') + '₁·(12 + 36) = ' + v('m') + '₂·(10 + 40)  ⟺  24·' + v('m') + '₁ = 25·' + v('m') + '₂<small>The hour wheel shares a centre with the cannon pinion, so the two dial-side meshes need modules in the ratio 25 : 24. Here 2.5 and 2.4.</small>'],
            live: [dist('Barrel to centre', W.M.barrel, K.barrelTeeth, K.centrePinion), dist('Centre to third', W.M.centre, K.centreWheelTeeth, K.thirdPinion), dist('Third to fourth', W.M.third, K.thirdWheelTeeth, K.fourthPinion), dist('Fourth to escape', W.M.fourth, K.fourthWheelTeeth, K.escapePinion), dist('Cannon to minute wheel', W.M.cannon, K.cannonPinion, K.minuteWheelTeeth), dist('Minute pinion to hour wheel', W.M.minute, K.minutePinion, K.hourWheelTeeth)],
            proofs: ['Meshed.unique', 'Meshed.reverses', 'coaxial_hour_wheel'] },
    ];
    return PARTS
}
