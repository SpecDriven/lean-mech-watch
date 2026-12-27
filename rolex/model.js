/* Kinematic model of the calibre 3230 movement.
 *
 * Every number that sets a speed or a ratio comes from WATCH_CONST, which is
 * printed by rolex.lean (`#eval`) after Lean has checked the proofs.
 * Angles are kept as exact integers in u (16 934 400 u = 1 turn) wherever the
 * Lean model is exact, and only turned into degrees at the last step.
 * Screen convention: seen from the dial, crown at 3 o'clock, y points down,
 * positive rotation is clockwise.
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
    const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);

    // the point at r1 from c1 and r2 from c2 that lies nearer to `hint`
    function circleX(c1, r1, c2, r2, hint) {
        const d = dist(c1, c2);
        if (d > r1 + r2 || d < Math.abs(r1 - r2)) throw new Error('layout: wheels cannot reach each other');
        const a = (r1 * r1 - r2 * r2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, r1 * r1 - a * a));
        const ux = (c2[0] - c1[0]) / d, uy = (c2[1] - c1[1]) / d;
        const p = [c1[0] + a * ux - h * uy, c1[1] + a * uy + h * ux], q = [c1[0] + a * ux + h * uy, c1[1] + a * uy - h * ux];
        return dist(p, hint) < dist(q, hint) ? p : q;
    }

    // do two convex polygons overlap by more than `tol`? (separating-axis test)
    function overlap(A, B, tol) {
        for (const poly of [A, B]) {
            for (let i = 0; i < poly.length; i++) {
                const p = poly[i], q = poly[(i + 1) % poly.length];
                let nx = q[1] - p[1], ny = p[0] - q[0]; const len = Math.hypot(nx, ny); nx /= len; ny /= len;
                let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
                for (const v of A) { const d = v[0] * nx + v[1] * ny; if (d < a0) a0 = d; if (d > a1) a1 = d; }
                for (const v of B) { const d = v[0] * nx + v[1] * ny; if (d < b0) b0 = d; if (d > b1) b1 = d; }
                if (Math.min(a1, b1) - Math.max(a0, b0) <= tol) return false;
            }
        }
        return true;
    }

    function create(K) {
        const REV = K.rev, U2DEG = 360 / REV, BPS = K.beatsPerSecond;
        const PER = K.perBeat;                       // u per beat, from Lean
        const SLIP = K.perSlip;                      // u per u of hand slip, from Lean
        const DRAIN = K.drain;                       // u of barrel turn per beat
        const FULL = K.springCap;                    // mainspring capacity, u of barrel turn
        const HOUR = PER.hour;                       // hour-hand travel per beat
        const DIAL_BEATS = REV / HOUR;               // beats in 12 h
        const MINUTE_BEATS = 60 * BPS;
        const AMP = 280;                             // balance amplitude, degrees (typical, fully wound)
        const DEAD_COILS = 4;                        // mainspring coils left when run down (drawing)
        // rotor → arbor and crown → arbor, as exact fractions of the tooth counts (Lean: rotor_winds_both_ways, winding_works)
        const ROTOR_NUM = K.rotorPinion * K.reverserPinion * K.intermediatePinion * K.drivingPinion;
        const ROTOR_DEN = K.reverserTeeth * K.intermediateTeeth * K.drivingTeeth * K.ratchetTeeth;
        const CROWN_NUM = K.windingPinion, CROWN_DEN = K.ratchetTeeth;
        // the wrist: while worn the rotor swings ±90° about hanging straight down, once every 1.2 s (an assumption)
        const WEAR = { ampU: REV / 4, period: 1.2 };

        /* ---------- layout: every centre distance is m·(a+b)/2 ---------- */
        const M = { barrel: 2.25, great: 1.5, third: 1.5, second: 1.4, cannon: 2.5, minute: 2.4, ratchet: 1.5, rev: 1.15, inter: 1.7, driving: 1.6 };
        const cd = (m, a, b) => m * (a + b) / 2;
        const D = {
            barrelCentre: cd(M.barrel, K.barrelTeeth, K.minutePinion),
            barrelGreat: cd(M.barrel, K.barrelTeeth, K.greatPinion),
            greatThird: cd(M.great, K.greatWheelTeeth, K.thirdPinion),
            thirdSecond: cd(M.third, K.thirdWheelTeeth, K.secondPinion),
            secondEscape: cd(M.second, K.secondWheelTeeth, K.escapePinion),
            cannonMinute: cd(M.cannon, K.cannonPinion, K.minuteWheelTeeth),
            minuteHour: cd(M.minute, K.minuteWheelPinion, K.hourWheelTeeth),
            settingMinute: cd(M.cannon, K.settingWheelTeeth, K.minuteWheelTeeth),
            settingSetting: cd(M.cannon, K.settingWheelTeeth, K.settingWheelTeeth),
            crownInter: cd(M.ratchet, K.crownWheelTeeth, K.intermediateCrownTeeth),
            interRatchet: cd(M.ratchet, K.intermediateCrownTeeth, K.ratchetTeeth),
            drivingRatchet: cd(M.ratchet, K.drivingPinion, K.ratchetTeeth),
            interDriving: cd(M.driving, K.intermediatePinion, K.drivingTeeth),
            reverserInter: cd(M.inter, K.reverserPinion, K.intermediateTeeth),
            rotorReverser: cd(M.rev, K.rotorPinion, K.reverserTeeth),
            reverserReverser: cd(M.rev, K.reverserTeeth, K.reverserTeeth),
        };
        const pos = {};
        pos.centre = [0, 0];                                         // second wheel, minute pinion, cannon pinion, hour wheel, rotor
        pos.hour = [0, 0];
        pos.barrel = mul(dir(-50 * DEG), D.barrelCentre);
        pos.great = add(pos.barrel, mul(dir(188 * DEG), D.barrelGreat));   // same distance from the barrel as the centre is
        pos.third = circleX(pos.great, D.greatThird, pos.centre, D.thirdSecond, [-80, -40]);
        pos.escape = mul(dir(125 * DEG), D.secondEscape);
        pos.minuteWheel = mul(dir(18 * DEG), D.cannonMinute);
        // crown works: the stem lies along the x axis
        const STEM = { plate: 254, crown0: 262, crownW: 30, crownR: 21, r: 3.2, inner: 128, wp: [185, 201], sp: 20, spIn: [164.3, 157.3], pull: [0, 5, 12] };
        pos.setting1 = [140, 10];
        pos.setting2 = circleX(pos.setting1, D.settingSetting, pos.minuteWheel, D.settingMinute, [120, 60]);
        pos.crownWheel = [193, -24];
        pos.interCrown = circleX(pos.crownWheel, D.crownInter, pos.barrel, D.interRatchet, [190, -90]);
        // self-winding train
        pos.reverser1 = mul(dir(10 * DEG), D.rotorReverser);
        pos.reverser2 = add(pos.reverser1, mul(dir(50 * DEG), D.reverserReverser));
        pos.inter = circleX(pos.reverser1, D.reverserInter, pos.reverser2, D.reverserInter, [120, 0]);
        pos.driving = circleX(pos.inter, D.interDriving, pos.barrel, D.drivingRatchet, [110, -20]);

        /* ---------- gear elements ---------- */
        // phase = static angle (deg) of one tooth centre when every arbor angle is 0
        const gears = {};
        function gear(id, arbor, at, N, m, kind) {
            gears[id] = { id, arbor, at, N, m, kind, rp: m * N / 2, phase: null };
        }
        gear('barrel', 'barrel', 'barrel', K.barrelTeeth, M.barrel, 'wheel');
        gear('greatPinion', 'great', 'great', K.greatPinion, M.barrel, 'pinion');
        gear('minutePinion', 'centre', 'centre', K.minutePinion, M.barrel, 'pinion');
        gear('greatWheel', 'great', 'great', K.greatWheelTeeth, M.great, 'wheel');
        gear('thirdPinion', 'third', 'third', K.thirdPinion, M.great, 'pinion');
        gear('thirdWheel', 'third', 'third', K.thirdWheelTeeth, M.third, 'wheel');
        gear('secondPinion', 'second', 'centre', K.secondPinion, M.third, 'pinion');
        gear('secondWheel', 'second', 'centre', K.secondWheelTeeth, M.second, 'wheel');
        gear('escapePinion', 'escape', 'escape', K.escapePinion, M.second, 'pinion');
        gear('cannonPinion', 'cannon', 'centre', K.cannonPinion, M.cannon, 'pinion');
        gear('minuteWheel', 'minuteWheel', 'minuteWheel', K.minuteWheelTeeth, M.cannon, 'wheel');
        gear('minuteWheelPinion', 'minuteWheel', 'minuteWheel', K.minuteWheelPinion, M.minute, 'pinion');
        gear('hourWheel', 'hour', 'hour', K.hourWheelTeeth, M.minute, 'wheel');
        gear('setting2', 'setting2', 'setting2', K.settingWheelTeeth, M.cannon, 'wheel');
        gear('setting1', 'setting1', 'setting1', K.settingWheelTeeth, M.cannon, 'wheel');
        gear('drivingPinion', 'driving', 'driving', K.drivingPinion, M.ratchet, 'pinion');
        gear('ratchet', 'ratchet', 'barrel', K.ratchetTeeth, M.ratchet, 'wheel');
        gear('interCrown', 'interCrown', 'interCrown', K.intermediateCrownTeeth, M.ratchet, 'wheel');
        gear('crownWheel', 'crownWheel', 'crownWheel', K.crownWheelTeeth, M.ratchet, 'wheel');
        gear('drivingWheel', 'driving', 'driving', K.drivingTeeth, M.driving, 'wheel');
        gear('interPinion', 'inter', 'inter', K.intermediatePinion, M.driving, 'pinion');
        gear('interWheel', 'inter', 'inter', K.intermediateTeeth, M.inter, 'wheel');
        gear('reverserPinion1', 'reverserPinion', 'reverser1', K.reverserPinion, M.inter, 'pinion');
        gear('reverserPinion2', 'reverserPinion', 'reverser2', K.reverserPinion, M.inter, 'pinion');
        gear('rotorPinion', 'rotor', 'centre', K.rotorPinion, M.rev, 'pinion');
        gear('reverser1', 'reverser1', 'reverser1', K.reverserTeeth, M.rev, 'wheel');
        gear('reverser2', 'reverser2', 'reverser2', K.reverserTeeth, M.rev, 'wheel');

        // Mesh two gears: the first keeps (or is given) its phase, the second is phased so its gaps take the first one's teeth.
        const meshes = [
            ['barrel', 'greatPinion'], ['barrel', 'minutePinion'], ['greatWheel', 'thirdPinion'], ['thirdWheel', 'secondPinion'],
            ['secondWheel', 'escapePinion'], ['cannonPinion', 'minuteWheel'], ['minuteWheelPinion', 'hourWheel'],
            ['minuteWheel', 'setting2'], ['setting2', 'setting1'],
            ['drivingPinion', 'ratchet'], ['ratchet', 'interCrown'], ['interCrown', 'crownWheel'],
            ['interPinion', 'drivingWheel'], ['reverserPinion1', 'interWheel'], ['interWheel', 'reverserPinion2'],
            ['rotorPinion', 'reverser1'], ['reverser1', 'reverser2'],
        ];
        for (const [a, b] of meshes) {
            const A = gears[a], B = gears[b];
            const v = sub(pos[B.at], pos[A.at]);
            const dAB = Math.atan2(v[1], v[0]) / DEG, pA = 360 / A.N, pB = 360 / B.N;
            if (A.phase === null) A.phase = dAB;                 // a tooth of the driver points at the driven gear
            if (B.phase !== null) throw new Error('mesh order: ' + b + ' phased twice');
            const fA = mod(dAB - A.phase, pA) / pA;               // where the line of centres falls between two teeth of A
            B.phase = dAB + 180 - mod(0.5 - fA, 1) * pB;          // fA + fB = ½ at every moment of a true mesh
        }
        for (const id in gears) if (gears[id].phase === null) gears[id].phase = 0;

        /* ---------- Chronergy lever escapement: club teeth, thin stones, fork set off the line of centres ---------- */
        const esc = (function buildEscapement() {
            const Z = K.escapeTeeth, pitch = 2 * Math.PI / Z, half = pitch / 2;
            const R = 40;                              // heel circle of the escape wheel
            const hT = 2.0;                            // radial rise of a tooth's impulse face
            const RL = R - hT;                         // circle of the teeth's locking corners
            const span = K.palletSpanHalfTeeth * half / 2;        // half the angle the pallets embrace
            const O = pos.escape;
            const gamma = 95 * DEG;                    // direction escape wheel → fork pivot
            const offset = -14 * DEG;                  // the fork's tail is turned off that line toward the balance
            const P = add(O, mul(dir(gamma), RL / Math.cos(span)));   // tangential lock
            const thetaL = 26.5 * DEG;                 // impulse pin is in the fork for ±26.5° of balance (lift angle 53°)
            const phiMax = thetaL / 4.5;               // fork swings ±5.9° between its bankings (lift ratio 4.5)
            const Dfb = 44;                            // fork pivot → balance staff
            const rp = Dfb / (Math.sin(thetaL) / Math.tan(phiMax) + Math.cos(thetaL));  // impulse-pin radius
            const tail = gamma + offset, Bc = add(P, mul(dir(tail), Dfb));
            const arm = RL * Math.tan(span);
            const travel = arm * 2 * phiMax;           // radial travel of a stone
            const dA = 0.030 * R, lock = 0.018 * R;
            const Hs = travel - 2 * dA + lock - hT;    // radial height of a stone's impulse face: the tooth supplies the rest
            const w = 2.0, hTop = 0.30 * R, eps = Math.tan(12 * DEG);   // thin stones, 12° of draw
            const delta = 5.0 * DEG;                   // angular width of a tooth's impulse face
            const rake = 24 * DEG, headDepth = 0.09 * R;
            if (Hs <= 0) throw new Error('no lift left for the stones');

            function stoneAt(a, tL, dr) {              // parallel-sided stone at fork mid-position
                const T = add(O, mul(dir(a), RL)), rh = dir(a), th = [Math.sin(a), -Math.cos(a)];
                const rA = -dA + travel / 2 + (dr || 0);
                const pt = (t, r) => [T[0] + th[0] * t + rh[0] * r, T[1] + th[1] * t + rh[1] * r];
                return [pt(tL, rA), pt(tL + w, rA - Hs), pt(tL + w + eps * (hTop + Hs), rA + hTop), pt(tL + eps * hTop, rA + hTop)];
            }
            // club head of the tooth whose locking corner is at angle a: locking corner, heel, and the raked body behind them
            function toothAt(a, centre) {
                const L = mul(dir(a), RL), H = mul(dir(a + delta), R);
                const back = (p, ang) => { const rh = dir(ang), tr = [-Math.sin(ang), Math.cos(ang)], k = headDepth * Math.tan(rake); return [p[0] - rh[0] * headDepth + tr[0] * k, p[1] - rh[1] * headDepth + tr[1] * k]; };
                const c = centre || O;
                return [L, H, back(H, a + delta), back(L, a)].map((p) => add(c, p));
            }
            const aE = gamma + span, aX = gamma - span;

            function makeSolver(stones) {
                // wheel orientation psi: locking corners at psi + j·pitch; the wheel is driven toward smaller angles
                const TOL = 1e-9, STEP = 0.04 * DEG;
                function hit(psi, placed) {
                    for (let s = 0; s < 2; s++) {
                        const j0 = Math.round(((s === 0 ? aE : aX) - psi) / pitch);
                        for (let j = j0 - 1; j <= j0 + 1; j++) if (overlap(toothAt(psi + j * pitch), placed[s], TOL)) return true;
                    }
                    return false;
                }
                return function settle(psi, phi) {
                    const placed = stones.map((st) => st.map((p) => rotAbout(p, P, phi)));
                    if (hit(psi, placed)) {                    // a stone has pushed into the wheel: recoil
                        let lo = psi, hi = psi, n = 0;
                        do { lo = hi; hi += STEP; if (++n > 600) throw new Error('escape wheel is jammed'); } while (hit(hi, placed));
                        for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (hit(m, placed)) lo = m; else hi = m; }
                        psi = hi;
                    }
                    let free = psi, blocked = psi, n = 0;
                    do { free = blocked; blocked -= STEP; if (++n > 1200) throw new Error('escape wheel is free: bad escapement geometry'); } while (!hit(blocked, placed));
                    for (let i = 0; i < 40; i++) { const m = (free + blocked) / 2; if (hit(m, placed)) blocked = m; else free = m; }
                    return free;
                };
            }

            const STEPS = 720;
            function sweep(stones, STEPS) {
                const settle = makeSolver(stones);
                let psi = settle(aE + 1.6 * pitch, phiMax);      // fork on entry side: entry stone in the wheel
                const psi0 = psi, even = new Float64Array(STEPS + 1), odd = new Float64Array(STEPS + 1);
                for (let i = 0; i <= STEPS; i++) { psi = settle(psi, phiMax - 2 * phiMax * i / STEPS); even[i] = (psi0 - psi) / DEG; }
                const psi1 = psi;
                for (let i = 0; i <= STEPS; i++) { psi = settle(psi, -phiMax + 2 * phiMax * i / STEPS); odd[i] = (psi1 - psi) / DEG; }
                return { psi0, even, odd, psiEnd: psi };
            }

            // place the exit stone so that both half-steps are exactly 9° (half a tooth)
            const stoneE = stoneAt(aE, -w / 2);
            const halfDeg = 180 / Z, cal = 0.05 * R;
            const err = (tX) => sweep([stoneE, stoneAt(aX, tX, 0)], 60).even[60] - halfDeg;
            let lo = NaN, hi = NaN, flo = 0, prev = NaN, prevX = 0;
            for (let x = -w / 2 - cal; x <= -w / 2 + cal + 1e-9; x += cal / 20) {       // the error rises smoothly through zero where the geometry is sound
                let e; try { e = err(x); } catch (_) { e = NaN; }
                if (prev < 0 && e >= 0 && e - prev < 1) { lo = prevX; hi = x; flo = prev; break; }
                prev = e; prevX = x;
            }
            if (!(lo === lo)) throw new Error('cannot calibrate exit stone');
            for (let i = 0; i < 50; i++) { const mid = (lo + hi) / 2, fm = err(mid); if (fm * flo > 0) { lo = mid; flo = fm; } else { hi = mid; } }
            const stoneX = stoneAt(aX, (lo + hi) / 2, 0);
            const sw = sweep([stoneE, stoneX], STEPS);
            const toBeats = (arr) => { const o = new Float64Array(arr.length); const end = arr[arr.length - 1]; for (let i = 0; i < arr.length; i++) o[i] = arr[i] / end; o[0] = 0; o[arr.length - 1] = 1; return o; };
            const tabEven = toBeats(sw.even), tabOdd = toBeats(sw.odd);
            const dropInfo = (t) => { let bi = 1, bj = 0; for (let i = 1; i < t.length; i++) if (t[i] - t[i - 1] > bj) { bj = t[i] - t[i - 1]; bi = i; } return { index: bi, jump: bj }; };

            // fork-local frame: x along the fork's tail toward the balance, origin at the pivot
            const toLocal = (p) => rotAbout(p, P, -tail).map((v, i) => v - P[i]);
            return {
                R, RL, hT, O, P, Bc, gamma, tail, offset, pitch, span, phiMax, thetaL, Dfb, rp, w, Hs, dA, travel, delta,
                stoneE, stoneX, stoneELocal: stoneE.map(toLocal), stoneXLocal: stoneX.map(toLocal), toothAt,
                psi0: sw.psi0, tabEven, tabOdd, STEPS, rawEven: sw.even, rawOdd: sw.odd, psiEnd: sw.psiEnd,
                dropEven: dropInfo(tabEven), dropOdd: dropInfo(tabOdd), sweep, makeSolver,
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

        /* ---------- the wrist: how far the rotor has travelled after t seconds of wear ---------- */
        function rotorAt(t) { return WEAR.ampU * Math.sin(2 * Math.PI * t / WEAR.period); }
        function rotorTravel(t) {                    // total variation of rotorAt over [0, t], exact
            const q = 4 * t / WEAR.period, whole = Math.floor(q), x = (q - whole) * Math.PI / 2;
            return WEAR.ampU * (whole + (whole % 2 === 0 ? Math.sin(x) : 1 - Math.cos(x)));
        }

        /* ---------- the running watch ---------- */
        function newSim(bStart, storedHours) {
            const s = {
                b: bStart,            // beat phase: the balance passes its centre at every integer
                amp: AMP,
                powered: true,
                offset: 0,            // beats the balance made while the watch was stopped (always even)
                frozenE: 0,
                nInit: 0,
                wound: 0,             // u the mainspring has accepted since the start (Lean: what `bridle` keeps)
                arborF: 0,            // u the ratchet wheel has been turned since the start, kept or slipped
                inAcc: 0,             // fraction of a u of winding not yet booked
                slipped: 0,           // u that slipped past the bridle
                handF: 0,             // u of arbor turn that came from the crown
                crown: 0,             // 0 screwed down, 1 winding, 2 setting (Lean `Crown`)
                crownCW: 0,           // u the crown has been turned clockwise in the winding position
                worn: false, wearT: 0, wearStop: 0, travel: 0,
                slipH: 0,             // hands slipped on the cannon-pinion clutch, in u of hour-hand travel (Lean `s`), mod one turn
                slipCum: 0,           // the same, not reduced: what the crown has actually turned through
                slipAnim: 0,          // display only: what is left of a setting sweep, same unit
                paused: false,
            };
            s.nInit = poseOf(s).n;
            s.wound = Math.min(FULL, Math.round(storedHours * 3600 * BPS) * DRAIN);

            function nMax() { return s.nInit + Math.floor(s.wound / DRAIN); }
            function stored() { return s.wound - DRAIN * (poseOf(s).n - s.nInit); }

            // turn the ratchet wheel by du (u, may be fractional); the bridle keeps what fits
            function turnArbor(du) {
                s.arborF += du; s.inAcc += du;
                const whole = Math.floor(s.inAcc); s.inAcc -= whole;
                const kept = Math.max(0, Math.min(whole, FULL - stored()));   // Lean: bridle s w = min cap (s + w)
                s.wound += kept; s.slipped += whole - kept;
                return kept;
            }
            function step(dt) {                        // dt in seconds of watch time
                if (s.paused || dt <= 0) return;
                if (s.worn || s.wearT < s.wearStop) {  // the rotor swings; every bit of travel winds, either way
                    s.wearT = s.worn ? s.wearT + dt : Math.min(s.wearStop, s.wearT + dt);
                    const v = rotorTravel(s.wearT);
                    turnArbor((v - s.travel) * ROTOR_NUM / ROTOR_DEN); s.travel = v;
                }
                if (s.crown === 2) return;             // stop-seconds: the balance is held (Lean: stop_seconds)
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
            // turn the crown clockwise by du u in the winding position; returns the u the spring kept
            function windCrown(du) {
                if (s.crown !== 1 || du <= 0) return 0;    // Lean: winds_only_in_winding_position, breguet_slips
                s.crownCW += du;
                const da = du * CROWN_NUM / CROWN_DEN;     // Lean: winding_works, 2·p = −7·a
                s.handF += da;
                return turnArbor(da);
            }
            function setCrown(c) {
                if (c === s.crown) return;
                const hold = 8;                            // degrees clear of the fork before the stop spring is let onto the rim
                if (c === 2 && s.powered) {
                    // the stop spring lands on the rim; if the pin is in the fork the beat in hand is let through first
                    const k = Math.round(s.b), th = s.amp * Math.sin(Math.PI * s.b);
                    if (Math.abs(th) < thetaLdeg + hold && s.amp > thetaLdeg + hold) s.b = k + Math.asin((thetaLdeg + hold) / s.amp) / Math.PI;
                } else if (s.crown === 2 && s.powered) {
                    // released: the balance starts from rest where it was held, at the end of that half-swing
                    const k = Math.round(s.b), th = s.amp * Math.sin(Math.PI * s.b);
                    s.amp = Math.max(Math.abs(th), thetaLdeg + hold);
                    s.b = s.b > k ? k + 0.5 : k - 0.5;
                }
                s.crown = c;
            }
            function setWorn(on) {
                if (on === s.worn) return;
                s.worn = on;
                if (!on) s.wearStop = Math.ceil(s.wearT / (WEAR.period / 2) - 1e-9) * (WEAR.period / 2);   // swing down to rest
            }
            function advance(dt) { const was = s.paused; s.paused = false; step(dt); s.paused = was; }
            // Set the hands to show `targetBeats` (beats since 12:00, may be fractional).
            // 1. the seconds hand is fixed to the second wheel, so with the crown in the train runs on (< 480 beats) until it reads right;
            // 2. the crown is pulled (stop-seconds) and turned: the cannon pinion slips a whole number of minutes.
            // The crown is left pulled out; the caller pushes it back.
            function setHands(targetBeats) {
                const n0 = poseOf(s).n, running = s.powered && s.crown !== 2;
                if (running) {
                    let delta = mod(targetBeats - (s.b - s.offset + 0.5), MINUTE_BEATS);
                    if (delta > MINUTE_BEATS - 0.5) delta = 0;
                    advance(delta / BPS);
                }
                const ran = poseOf(s).n - n0;
                const before = s.crown;
                setCrown(2);
                const phase = poseOf(s).n;
                const old = s.slipH;
                s.slipH = mod(Math.round((targetBeats - phase) / MINUTE_BEATS) * MINUTE_BEATS * HOUR, REV);
                const d = mod(old - s.slipH + REV / 2, REV) - REV / 2;          // sweep the short way round
                s.slipAnim += d; s.slipCum -= d;
                return { ran, secondsSynced: running && s.powered, crownWas: before, slipH: s.slipH };
            }
            return { s, step, windCrown, setCrown, setWorn, stored, nMax, advance, setHands, pose: () => poseOf(s) };
        }

        // movement of each dial-side part per beat (base) and per u of slip, both from Lean
        const DIAL = {
            cannon: { base: PER.centre, slip: SLIP.cannon },
            minuteWheel: { base: PER.minuteWheel, slip: SLIP.minuteWheel },
            hour: { base: PER.hour, slip: SLIP.hour },
        };
        function poseOf(s) {
            const theta = s.amp * Math.sin(Math.PI * s.b);           // balance angle, degrees
            const phi = forkAngle(theta);
            const held = s.crown === 2;
            let Eint, g, phase;
            if (s.powered) {
                const k = Math.round(s.b);
                Eint = k - s.offset;
                if (Math.abs(theta) >= thetaLdeg) { g = s.b > k ? 1 : 0; phase = held ? 'held' : 'locked'; }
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
            const storedU = s.wound - DRAIN * (n - s.nInit);
            const barrelCont = PER.barrel * E;                        // u (may be large; only differences used)
            const arborU = PER.barrel * s.nInit - s.wound;            // arbor end of the mainspring, as far as the spring is concerned
            const storedCont = barrelCont - arborU;                   // = barrel − arbor (Lean `stored`)
            // winding side, in degrees, not reduced: the ratchet wheel and everything geared to it
            const ratchet = -s.arborF * U2DEG;                        // tightening is negative
            const driving = -ratchet * K.ratchetTeeth / K.drivingPinion;
            const inter = -driving * K.drivingTeeth / K.intermediatePinion;
            const reverserPinion = -inter * K.intermediateTeeth / K.reverserPinion;
            const rotorU = rotorAt(s.wearT), rotor = rotorU * U2DEG;
            const reverser1 = -rotor * K.rotorPinion / K.reverserTeeth, reverser2 = -reverser1;
            const stem = (s.crownCW + K.cannonPinion * (s.slipCum + s.slipAnim)) * U2DEG;   // Lean: crown_sets_hands, 12·s = c
            const wind = { ratchet, driving, inter, reverserPinion, rotor, reverser1, reverser2, stem };
            for (const id in wind) ang[id] = mod(wind[id], 360);
            return {
                b: s.b, theta, phi, Eint, g, n, E, phase, ang, wind, powered: s.powered, held, amp: s.amp, crown: s.crown,
                storedU, storedTurns: storedCont / REV, arborDeg: ang.ratchet,
                escapeDeg: ang.escape, lockedOnEntry: mod(n, 2) === 0,
                slipH: s.slipH, dialU, shownBeats: mod(E + (s.slipH + s.slipAnim) / HOUR, DIAL_BEATS),
                rotorU, rotorDir: (s.worn || s.wearT < s.wearStop) ? (Math.cos(2 * Math.PI * s.wearT / WEAR.period) >= 0 ? 1 : -1) : 0,   // which way the rotor is swinging
            };
        }

        return { K, REV, U2DEG, BPS, PER, SLIP, DRAIN, FULL, HOUR, DIAL_BEATS, MINUTE_BEATS, AMP, DEAD_COILS, WEAR, STEM, M, D, pos, gears, meshes, esc,
            ROTOR_NUM, ROTOR_DEN, CROWN_NUM, CROWN_DEN,
            forkAngle, thetaLdeg, phiMaxDeg, rotorAt, rotorTravel, newSim, poseOf, DEG, util: { dir, add, sub, mul, rotAbout, mod, dist, circleX, overlap } };
    }

    const api = { create };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    root.WatchModel = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
