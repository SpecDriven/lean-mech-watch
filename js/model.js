/* Kinematic model of the watch.
 *
 * Every number that sets a speed or a ratio comes from WATCH_CONST, which is
 * printed by Watch.lean (`#eval`) after Lean has checked the proofs.
 * Angles are kept as exact integers in u (216000 u = 1 turn) wherever the
 * Lean model is exact, and only turned into degrees at the last step.
 * Screen convention: y points down, positive rotation is clockwise.
 */
(function (root) {
    'use strict';
    const DEG = Math.PI / 180;
    const dir = (a) => [Math.cos(a), Math.sin(a)];
    const add = (p, q) => [p[0] + q[0], p[1] + q[1]];
    const sub = (p, q) => [p[0] - q[0], p[1] - q[1]];
    const mul = (p, s) => [p[0] * s, p[1] * s];
    const rotAbout = (p, c, a) => {
        const x = p[0] - c[0], y = p[1] - c[1], cs = Math.cos(a), sn = Math.sin(a);
        return [c[0] + x * cs - y * sn, c[1] + x * sn + y * cs];
    };
    const mod = (x, m) => ((x % m) + m) % m;

    function inConvex(p, poly) {
        let sign = 0;
        for (let i = 0; i < poly.length; i++) {
            const a = poly[i], b = poly[(i + 1) % poly.length];
            const c = (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
            if (Math.abs(c) < 1e-12) continue;
            const s = c > 0 ? 1 : -1;
            if (sign === 0) sign = s; else if (s !== sign) return false;
        }
        return true;
    }

    function create(K) {
        const REV = K.rev, U2DEG = 360 / REV, BPS = K.beatsPerSecond;
        const PER = K.perBeat;                       // u per beat, from Lean
        const FULL = K.springTurns * REV;            // mainspring capacity, u of barrel turn
        const AMP = 270;                             // balance amplitude, degrees
        const DEAD_COILS = 4;                        // mainspring coils left when run down (drawing)

        /* ---------- layout: every centre distance is m·(a+b)/2 ---------- */
        const M = { barrel: 3.2, centre: 2.6, third: 2.3, fourth: 1.9, cannon: 2.5, minute: 2.4 };
        const cd = (m, a, b) => m * (a + b) / 2;
        const D = {
            barrelCentre: cd(M.barrel, K.barrelTeeth, K.centrePinion),
            centreThird: cd(M.centre, K.centreWheelTeeth, K.thirdPinion),
            thirdFourth: cd(M.third, K.thirdWheelTeeth, K.fourthPinion),
            fourthEscape: cd(M.fourth, K.fourthWheelTeeth, K.escapePinion),
            cannonMinute: cd(M.cannon, K.cannonPinion, K.minuteWheelTeeth),
            minuteHour: cd(M.minute, K.minutePinion, K.hourWheelTeeth),
        };
        const pos = {};
        pos.centre = [0, 0];
        pos.barrel = mul(dir(-60 * DEG), D.barrelCentre);
        pos.fourth = [0, 118];
        {
            // third arbor: at centreThird from the centre and thirdFourth from the fourth
            const d = pos.fourth[1], r1 = D.centreThird, r2 = D.thirdFourth;
            const y = (d * d + r1 * r1 - r2 * r2) / (2 * d);
            pos.third = [Math.sqrt(r1 * r1 - y * y), y];
        }
        pos.escape = add(pos.fourth, mul(dir(180 * DEG), D.fourthEscape));
        pos.minuteWheel = mul(dir(180 * DEG), D.cannonMinute);
        pos.hour = [0, 0];

        /* ---------- gear elements ---------- */
        // phase = static angle (deg) of one tooth centre when the beat count is 0
        const gears = {};
        function gear(id, arbor, N, m, kind) {
            gears[id] = { id, arbor, N, m, kind, rp: m * N / 2, phase: 0 };
        }
        gear('barrel', 'barrel', K.barrelTeeth, M.barrel, 'wheel');
        gear('centrePinion', 'centre', K.centrePinion, M.barrel, 'pinion');
        gear('centreWheel', 'centre', K.centreWheelTeeth, M.centre, 'wheel');
        gear('thirdPinion', 'third', K.thirdPinion, M.centre, 'pinion');
        gear('thirdWheel', 'third', K.thirdWheelTeeth, M.third, 'wheel');
        gear('fourthPinion', 'fourth', K.fourthPinion, M.third, 'pinion');
        gear('fourthWheel', 'fourth', K.fourthWheelTeeth, M.fourth, 'wheel');
        gear('escapePinion', 'escape', K.escapePinion, M.fourth, 'pinion');
        gear('cannonPinion', 'centre', K.cannonPinion, M.cannon, 'pinion');
        gear('minuteWheel', 'minuteWheel', K.minuteWheelTeeth, M.cannon, 'wheel');
        gear('minutePinion', 'minuteWheel', K.minutePinion, M.minute, 'pinion');
        gear('hourWheel', 'hour', K.hourWheelTeeth, M.minute, 'wheel');

        const meshes = [
            ['barrel', 'centrePinion'], ['centreWheel', 'thirdPinion'], ['thirdWheel', 'fourthPinion'],
            ['fourthWheel', 'escapePinion'], ['cannonPinion', 'minuteWheel'], ['minutePinion', 'hourWheel'],
        ];
        for (const [a, b] of meshes) {
            const A = gears[a], B = gears[b];
            const v = sub(pos[B.arbor], pos[A.arbor]);
            const dAB = Math.atan2(v[1], v[0]) / DEG;
            A.phase = dAB;                         // a tooth of the driver points at the driven gear
            B.phase = dAB + 180 + 180 / B.N;       // a gap of the driven gear faces it
        }

        /* ---------- lever escapement geometry ---------- */
        const esc = (function buildEscapement() {
            const R = 40;                              // tip circle of the escape wheel
            const O = pos.escape;
            const gamma = 222 * DEG;                   // direction escape wheel → fork pivot → balance
            const pitch = 360 / K.escapeTeeth * DEG;   // 24°
            const P = add(O, mul(dir(gamma), R / Math.cos(30 * DEG)));   // tangential lock
            const phiMax = 6 * DEG;                    // fork swings ±6° between the banking pins
            const thetaL = 26 * DEG;                   // impulse pin is in the fork for ±26° of balance
            const Dfb = 42;                            // fork pivot → balance staff
            const rp = Dfb / (Math.sin(thetaL) / Math.tan(phiMax) + Math.cos(thetaL));  // impulse-pin radius
            const Bc = add(P, mul(dir(gamma), Dfb));
            const arm = R * Math.tan(30 * DEG);
            const travel = arm * 2 * phiMax;           // radial travel of a stone
            const dA = 0.030 * R, lock = 0.018 * R;
            const H = travel - 2 * dA + lock;          // radial height of the impulse face
            const w = 0.165 * R, hTop = 0.34 * R, eps = Math.tan(12 * DEG);   // 12° of draw

            function stoneAt(a, tL, dr) {              // polygon at fork mid-position
                const T = add(O, mul(dir(a), R)), rh = dir(a), th = [Math.sin(a), -Math.cos(a)];
                const rA = -dA + travel / 2 + (dr || 0);
                const pt = (t, r) => [T[0] + th[0] * t + rh[0] * r, T[1] + th[1] * t + rh[1] * r];
                return [pt(tL, rA), pt(tL + w, rA - H), pt(tL + w, rA + hTop), pt(tL + eps * hTop, rA + hTop)];
            }
            const aE = gamma + 30 * DEG, aX = gamma - 30 * DEG;

            // arc of the tip circle that lies inside a stone: {hi, lo} (rad) or null
            function arcOf(poly, a0) {
                // exact: intersect the circle with each edge of the convex stone
                const hits = [];
                for (let i = 0; i < poly.length; i++) {
                    const p = sub(poly[i], O), q = sub(poly[(i + 1) % poly.length], O), d = sub(q, p);
                    const A = d[0] * d[0] + d[1] * d[1], B = 2 * (p[0] * d[0] + p[1] * d[1]), C = p[0] * p[0] + p[1] * p[1] - R * R;
                    const disc = B * B - 4 * A * C;
                    if (disc <= 0) continue;
                    const sq = Math.sqrt(disc);
                    for (const t of [(-B - sq) / (2 * A), (-B + sq) / (2 * A)]) {
                        if (t < 0 || t > 1) continue;
                        const ang = Math.atan2(p[1] + t * d[1], p[0] + t * d[0]);
                        hits.push(a0 + (mod(ang - a0 + Math.PI, 2 * Math.PI) - Math.PI));
                    }
                }
                if (hits.length < 2) return null;
                hits.sort((x, y) => y - x);
                for (let i = 0; i + 1 < hits.length; i++) {
                    const mid = (hits[i] + hits[i + 1]) / 2;
                    if (hits[i] - hits[i + 1] > 1e-12 && inConvex(add(O, mul(dir(mid), R)), poly)) return { hi: hits[i], lo: hits[i + 1] };
                }
                return null;
            }

            function makeSolver(stones) {
                // wheel orientation psi: tips at psi + j·pitch; the wheel is driven toward smaller angles
                return function settle(psi, phi) {
                    const arcs = [];
                    for (let s = 0; s < 2; s++) {
                        const poly = stones[s].map((p) => rotAbout(p, P, phi));
                        const arc = arcOf(poly, s === 0 ? aE : aX);
                        if (arc) arcs.push(arc);
                    }
                    const tipsNear = (arc) => {
                        const out = [];
                        for (let j = 0; j < K.escapeTeeth; j++) {
                            let t = psi + j * pitch;
                            t = arc.hi + (mod(t - arc.hi + Math.PI, 2 * Math.PI) - Math.PI);
                            out.push(t);
                        }
                        return out;
                    };
                    let recoil = 0;
                    for (const arc of arcs) for (const t of tipsNear(arc)) {
                        if (t < arc.hi - 1e-10 && t > arc.lo + 1e-10) recoil = Math.max(recoil, arc.hi - t);
                    }
                    psi += recoil;
                    let adv = Infinity;
                    for (const arc of arcs) for (const t of tipsNear(arc)) {
                        if (t >= arc.hi - 1e-10) adv = Math.min(adv, t - arc.hi);
                    }
                    if (!isFinite(adv)) throw new Error('escape wheel is free: bad escapement geometry');
                    return psi - adv;
                };
            }

            const STEPS = 720;
            function sweep(stones, STEPS) {
                const settle = makeSolver(stones);
                let psi = settle(aE + 40 * DEG, phiMax);         // fork on entry side: entry stone in the wheel
                const psi0 = psi, even = new Float64Array(STEPS + 1), odd = new Float64Array(STEPS + 1);
                for (let i = 0; i <= STEPS; i++) { psi = settle(psi, phiMax - 2 * phiMax * i / STEPS); even[i] = (psi0 - psi) / DEG; }
                const psi1 = psi;
                for (let i = 0; i <= STEPS; i++) { psi = settle(psi, -phiMax + 2 * phiMax * i / STEPS); odd[i] = (psi1 - psi) / DEG; }
                return { psi0, even, odd, psiEnd: psi };
            }

            // place the exit stone so that both half-steps are exactly 12° (half a tooth)
            const stoneE = stoneAt(aE, -w / 2);
            const half = 180 / K.escapeTeeth;
            const drX = -0.35;                         // exit stone sits a touch deeper so both locks match
            const err = (tX) => sweep([stoneE, stoneAt(aX, tX, drX)], 60).even[60] - half;
            let lo = -w / 2 - 0.035 * R, hi = -w / 2 + 0.035 * R, flo = err(lo), fhi = err(hi);
            if (flo * fhi > 0) throw new Error('cannot calibrate exit stone');
            for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2, fm = err(mid); if (fm * flo > 0) { lo = mid; flo = fm; } else { hi = mid; } }
            const stoneX = stoneAt(aX, (lo + hi) / 2, drX);
            const sw = sweep([stoneE, stoneX], STEPS);
            const toBeats = (arr) => { const o = new Float64Array(arr.length); const end = arr[arr.length - 1]; for (let i = 0; i < arr.length; i++) o[i] = arr[i] / end; o[0] = 0; o[arr.length - 1] = 1; return o; };
            const tabEven = toBeats(sw.even), tabOdd = toBeats(sw.odd);
            const dropInfo = (t) => { let bi = 1, bj = 0; for (let i = 1; i < t.length; i++) if (t[i] - t[i - 1] > bj) { bj = t[i] - t[i - 1]; bi = i; } return { index: bi, jump: bj }; };

            // fork-local frame: x along the fork toward the balance, origin at the pivot
            const toLocal = (p) => rotAbout(p, P, -gamma).map((v, i) => v - P[i]);
            return {
                R, O, P, Bc, gamma, pitch, phiMax, thetaL, Dfb, rp, w, H, dA, travel,
                stoneE, stoneX, stoneELocal: stoneE.map(toLocal), stoneXLocal: stoneX.map(toLocal),
                psi0: sw.psi0, tabEven, tabOdd, STEPS, rawEven: sw.even, rawOdd: sw.odd, psiEnd: sw.psiEnd,
                dropEven: dropInfo(tabEven), dropOdd: dropInfo(tabOdd), sweep, makeSolver, arcOf,
            };
        })();
        pos.fork = esc.P; pos.balance = esc.Bc;

        /* ---------- balance → fork (impulse pin in the fork slot) ---------- */
        const thetaLdeg = esc.thetaL / DEG, phiMaxDeg = esc.phiMax / DEG;
        function forkAngle(thetaDeg) {              // degrees in, degrees out
            if (thetaDeg >= thetaLdeg) return -phiMaxDeg;
            if (thetaDeg <= -thetaLdeg) return phiMaxDeg;
            const t = thetaDeg * DEG;
            return -Math.atan2(esc.rp * Math.sin(t), esc.Dfb - esc.rp * Math.cos(t)) / DEG;
        }
        function tableAt(tab, s) {                   // s in [0,1]
            const x = Math.min(1, Math.max(0, s)) * esc.STEPS, i = Math.min(esc.STEPS - 1, Math.floor(x));
            return tab[i] + (tab[i + 1] - tab[i]) * (x - i);
        }

        /* ---------- the running watch ---------- */
        function newSim(bStart, woundTurns) {
            const s = {
                b: bStart,            // beat phase: the balance passes its centre at every integer
                amp: AMP,
                powered: true,
                offset: 0,            // beats the balance made while the watch was stopped (always even)
                frozenE: 0,
                nInit: 0,
                wound: 0,             // u wound into the arbor since the start
                slipH: 0,             // hands slipped on the cannon-pinion clutch, in u of hour-hand travel (Lean `s`)
                slipAnim: 0,          // display only: what is left of a setting sweep, same unit
                paused: false,
            };
            s.nInit = poseOf(s).n;
            s.wound = Math.round(woundTurns * REV / 2) * 2;

            function nMax() { return s.nInit + Math.floor(s.wound / 2); }
            function stored() { return s.wound - 2 * (poseOf(s).n - s.nInit); }

            function step(dt) {                        // dt in seconds of watch time
                if (s.paused || dt <= 0) return;
                s.b += BPS * dt;
                if (s.powered) {
                    s.amp += (AMP - s.amp) * (1 - Math.exp(-dt / 0.6));
                    const kLast = nMax() + s.offset - 1;   // last crossing the spring can pay for
                    if (s.b >= kLast + 0.5) { s.powered = false; s.frozenE = nMax(); }
                } else if (nMax() - s.frozenE >= 1) {
                    // spring has been wound again: the balance picks up and the count resumes
                    s.amp += (AMP - s.amp) * (1 - Math.exp(-dt / 0.6));
                    const k = Math.round(s.b), done = s.b > k ? 1 : 0;
                    const th = s.amp * Math.sin(Math.PI * s.b);
                    if (s.amp > thetaLdeg + 4 && Math.abs(th) >= thetaLdeg) {
                        const off = k + done - s.frozenE;
                        if (mod(off, 2) === 0) { s.offset = off; s.powered = true; }
                    }
                } else {
                    s.amp *= Math.exp(-dt / 3);            // run down: the balance rings down (illustrative)
                }
            }
            function wind(du) {                        // wind the arbor by du u; returns what was accepted
                const room = FULL - stored();
                const acc = Math.max(0, Math.min(du, room));
                s.wound += acc;
                return acc;
            }
            function advance(dt) { const was = s.paused; s.paused = false; step(dt); s.paused = was; }
            // Set the hands to show `targetBeats` (beats since 12:00, may be fractional).
            // 1. the seconds hand is fixed to the fourth wheel, so the train runs forward (< 300 beats) to bring it round;
            // 2. the cannon pinion is slipped a whole number of minutes so hour and minute hands agree with it.
            function setHands(targetBeats) {
                const n0 = poseOf(s).n, wasPowered = s.powered;
                if (s.powered) {
                    let delta = mod(targetBeats - (s.b - s.offset + 0.5), 300);
                    if (delta > 299.5) delta = 0;
                    advance(delta / BPS);
                }
                const ran = poseOf(s).n - n0;
                const phase = s.powered ? s.b - s.offset + 0.5 : s.frozenE;
                const old = s.slipH;
                s.slipH = mod(Math.round((targetBeats - phase) / 300) * 300, REV);
                s.slipAnim += mod(old - s.slipH + REV / 2, REV) - REV / 2;      // sweep the short way round
                return { ran, secondsSynced: wasPowered && s.powered, slipH: s.slipH };
            }
            return { s, step, wind, stored, nMax, advance, setHands, pose: () => poseOf(s) };
        }

        // movement of each dial-side part per beat (base) and per u of slip, both from Lean's ratios
        const DIAL = {
            cannon: { base: PER.centre, slip: PER.centre / PER.hour },
            minuteWheel: { base: PER.minuteWheel, slip: PER.minuteWheel / PER.hour },
            hour: { base: PER.hour, slip: 1 },
        };
        function poseOf(s) {
            const theta = s.amp * Math.sin(Math.PI * s.b);           // balance angle, degrees
            const phi = forkAngle(theta);
            let Eint, g, phase;
            if (s.powered) {
                const k = Math.round(s.b);
                Eint = k - s.offset;
                if (Math.abs(theta) >= thetaLdeg) { g = s.b > k ? 1 : 0; phase = g ? 'locked' : 'locked'; }
                else {
                    const even = mod(k, 2) === 0;
                    const prog = even ? (phiMaxDeg - phi) / (2 * phiMaxDeg) : (phi + phiMaxDeg) / (2 * phiMaxDeg);
                    g = tableAt(even ? esc.tabEven : esc.tabOdd, prog);
                    const drop = even ? esc.dropEven : esc.dropOdd;
                    const x = prog * esc.STEPS;
                    phase = x >= drop.index ? 'drop' : (g > 0.004 ? 'impulse' : 'unlock');
                }
            } else { Eint = s.frozenE; g = 0; phase = 'stopped'; }
            const dropLevel = 0.9;                                    // the drop carries g past 0.9
            const n = Eint + (g >= dropLevel ? 1 : 0);                // beats completed (the Lean `n`)
            const E = Eint + g;                                       // continuous version, for drawing
            const ang = {};                                           // degrees, reduced mod 360
            for (const id in PER) ang[id] = (mod(PER[id] * Eint, REV) + PER[id] * g) * U2DEG;
            // dial side: cannon pinion, minute wheel and hour wheel carry the slip (Lean: cannonSet, minuteWheelSet, hourWheelSet)
            const dialU = {};
            for (const id in DIAL) {
                const d = DIAL[id];
                ang[id] = (mod(d.base * Eint + d.slip * s.slipH, REV) + d.base * g + d.slip * s.slipAnim) * U2DEG;
                dialU[id] = mod(d.base * n + d.slip * s.slipH, REV);
            }
            const storedU = s.wound - 2 * (n - s.nInit);
            const barrelCont = PER.barrel * E;                        // u (may be large; only differences used)
            const arborU = PER.barrel * s.nInit - s.wound;            // arbor end of the mainspring
            const storedCont = barrelCont - arborU;                   // = barrel − arbor (Lean `stored`)
            return {
                b: s.b, theta, phi, Eint, g, n, E, phase, ang, powered: s.powered, amp: s.amp,
                storedU, storedTurns: storedCont / REV, arborDeg: mod(arborU, REV) * U2DEG,
                escapeDeg: ang.escape, lockedOnEntry: mod(n, 2) === 0,
                slipH: s.slipH, dialU, shownBeats: mod(E + s.slipH, REV),
            };
        }

        return { K, REV, U2DEG, BPS, PER, FULL, AMP, DEAD_COILS, M, D, pos, gears, meshes, esc,
            forkAngle, thetaLdeg, phiMaxDeg, newSim, poseOf, DEG, util: { dir, add, sub, mul, rotAbout, mod, inConvex } };
    }

    const api = { create };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    root.WatchModel = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
