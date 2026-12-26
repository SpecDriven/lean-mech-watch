/* Drawing and interaction. All motion comes from model.js; all ratios come from Lean (proofs.js). */
(function () {
    'use strict';
    const K = window.WATCH_CONST, PROOFS = window.WATCH_PROOFS;
    const W = window.WatchModel.create(K), E = W.esc, DEG = Math.PI / 180;
    const { REV, PER, U2DEG, BPS, pos, gears } = W;
    const mod = W.util.mod;
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.getElementById('mv');
    const $ = (id) => document.getElementById(id);
    const f = (x) => String(Math.round(x * 1000) / 1000);
    const xy = (r, a) => f(r * Math.cos(a)) + ',' + f(r * Math.sin(a));
    const pt = (p) => f(p[0]) + ',' + f(p[1]);
    function el(name, attrs, parent) {
        const e = document.createElementNS(NS, name);
        for (const k in attrs) e.setAttribute(k, attrs[k]);
        if (parent) parent.appendChild(e);
        return e;
    }
    const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const fmtInt = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u2009');
    const signed = (x, d) => (x < 0 ? '\u2212' : '+') + Math.abs(x).toFixed(d);

    /* ---------------- shapes ---------------- */
    function gearOutline(N, m) {
        const rp = m * N / 2, ra = rp + 0.95 * m, rr = rp - 1.2 * m, p = 2 * Math.PI / N;
        let d = '';
        for (let i = 0; i < N; i++) {
            const c = i * p;
            d += (i ? 'L' : 'M') + xy(rr, c - 0.30 * p) + 'L' + xy(rp, c - 0.25 * p) + 'L' + xy(ra - 0.15 * m, c - 0.11 * p) +
                'Q' + xy(ra + 0.3 * m, c) + ' ' + xy(ra - 0.15 * m, c + 0.11 * p) + 'L' + xy(rp, c + 0.25 * p) + 'L' + xy(rr, c + 0.30 * p) +
                'A' + f(rr) + ' ' + f(rr) + ' 0 0 1 ' + xy(rr, c + 0.70 * p);
        }
        return d + 'Z';
    }
    function windows(rIn, rOut, S, sw, a0) {
        let d = '';
        for (let i = 0; i < S; i++) {
            const c0 = (a0 || 0) + i * 2 * Math.PI / S, c1 = c0 + 2 * Math.PI / S;
            const dO = Math.asin(sw / rOut), dI = Math.asin(sw / rIn);
            d += 'M' + xy(rOut, c0 + dO) + 'A' + f(rOut) + ' ' + f(rOut) + ' 0 0 1 ' + xy(rOut, c1 - dO) +
                'L' + xy(rIn, c1 - dI) + 'A' + f(rIn) + ' ' + f(rIn) + ' 0 0 0 ' + xy(rIn, c0 + dI) + 'Z';
        }
        return d;
    }
    const circleD = (r) => 'M' + f(r) + ',0A' + f(r) + ' ' + f(r) + ' 0 1 0 ' + f(-r) + ',0A' + f(r) + ' ' + f(r) + ' 0 1 0 ' + f(r) + ',0Z';

    /* ---------------- build the drawing ---------------- */
    const dyn = [];            // {node, key} rotated by the arbor angle each frame
    const partNodes = {};      // part id → [svg groups]
    function partGroup(part, at) {
        const g = el('g', { 'data-part': part, transform: at ? 'translate(' + pt(at) + ')' : '' }, svg);
        (partNodes[part] = partNodes[part] || []).push(g);
        return g;
    }
    function turning(g, key) { const d = el('g', {}, g); dyn.push({ node: d, key }); return d; }
    function gearPath(parent, id, cls, extra) {
        const G = gears[id];
        return el('path', { d: gearOutline(G.N, G.m) + (extra || ''), class: 'ln ' + cls, 'fill-rule': 'evenodd', transform: 'rotate(' + f(G.phase) + ')' }, parent);
    }
    function wheel(parent, id, hub, spokes, sw) {
        const G = gears[id], rim = G.rp - 1.2 * G.m - 1.9 * G.m;
        gearPath(parent, id, 'brass', windows(hub, rim, spokes, sw, 0.3));
    }
    const pivot = (parent) => el('circle', { r: 2.1, class: 'ln steel np' }, parent);

    // 15 mainplate: dial ring, minute track, seconds track, banking pins, stud
    const gPlate = partGroup('plate');
    el('circle', { r: 254, class: 'ln plate' }, gPlate);
    el('circle', { r: 254, class: 'hit' }, gPlate);
    for (let i = 0; i < 60; i++) {
        const a = i * 6 * DEG, long = i % 5 === 0;
        el('path', { d: 'M' + xy(long ? 236 : 244, a) + 'L' + xy(250, a), class: 'tick np', 'stroke-width': long ? 1.6 : 1 }, gPlate);
    }
    {
        const s = el('g', { transform: 'translate(' + pt(pos.fourth) + ')', class: 'np' }, gPlate);
        for (let i = 0; i < 12; i++) el('path', { d: 'M' + xy(i % 3 === 0 ? 41 : 44, i * 30 * DEG) + 'L' + xy(47, i * 30 * DEG), class: 'tick' }, s);
    }

    // 02 barrel, 01 mainspring, 03 ratchet + click
    const barrelWall = gears.barrel.rp - 1.2 * gears.barrel.m - 4.5, arborR = 15;
    {
        const g = turning(partGroup('barrel', pos.barrel), 'barrel');
        gearPath(g, 'barrel', 'brass');
        el('circle', { r: barrelWall, class: 'ln brass wire' }, g);
    }
    const springPath = [], gSpring = partGroup('mainspring', pos.barrel);
    {
        const g = turning(gSpring, 'barrel');
        springPath.push(el('path', { class: 'ln blue wire', style: 'stroke-width:1.5' }, g), el('path', { class: 'hit', style: 'stroke-width:4' }, g));
    }
    const RAT = { ro: 30, ri: 27, N: K.ratchetTeeth, clickAt: 118 };
    let ratchetNode, pawlNode, pawlGeom;
    {
        const g = partGroup('ratchet', pos.barrel);
        ratchetNode = el('g', {}, g);
        const p = 2 * Math.PI / RAT.N; let d = 'M' + xy(RAT.ri, 0);
        for (let k = 0; k < RAT.N; k++) d += 'L' + xy(RAT.ro, (k + 1) * p) + 'L' + xy(RAT.ri, (k + 1) * p);
        el('path', { d: d + 'Z' + windows(10, 22, 3, 2.4, 0), class: 'ln steel', 'fill-rule': 'evenodd' }, ratchetNode);
        el('rect', { x: -4, y: -4, width: 8, height: 8, class: 'ln steel' }, ratchetNode);   // winding square
        // click (pawl) pivoted on the plate, pressing against a tooth face
        const a = RAT.clickAt * DEG, Q = [(RAT.ro + 5) * Math.cos(a + 26 * DEG), (RAT.ro + 5) * Math.sin(a + 26 * DEG)];
        const tip0 = [RAT.ri * Math.cos(a), RAT.ri * Math.sin(a)];
        const L = Math.hypot(tip0[0] - Q[0], tip0[1] - Q[1]), dQ = Math.hypot(Q[0], Q[1]);
        const toC = Math.atan2(-Q[1], -Q[0]), b0 = Math.atan2(tip0[1] - Q[1], tip0[0] - Q[0]);
        const om0 = Math.acos((dQ * dQ + L * L - RAT.ri * RAT.ri) / (2 * dQ * L));
        const sgn = Math.abs(mod(b0 - (toC + om0) + Math.PI, 2 * Math.PI) - Math.PI) < 1e-6 ? 1 : -1;
        pawlGeom = { Q, L, dQ, toC, sgn };
        pawlNode = el('g', {}, g);
        el('path', { d: 'M0,-2.6L' + f(L) + ',-0.5L' + f(L + 0.5) + ',1.3L0,2.6Z', class: 'ln steel' }, pawlNode);
        el('circle', { r: 1.5, class: 'ln steel' }, pawlNode);
        el('path', { d: 'M' + pt(Q) + 'q8,10 -2,22', class: 'ln steel wire np', transform: 'rotate(' + f((a / DEG) - 118) + ' ' + pt(Q) + ')' }, g);   // click spring
    }

    // 04–07 going train
    { const g = turning(partGroup('centre', pos.centre), 'centre'); wheel(g, 'centreWheel', 25, 5, 3); gearPath(g, 'centrePinion', 'steel'); pivot(g); }
    { const g = turning(partGroup('third', pos.third), 'third'); wheel(g, 'thirdWheel', 14, 5, 2.5); gearPath(g, 'thirdPinion', 'steel'); pivot(g); }
    { const g = turning(partGroup('fourth', pos.fourth), 'fourth'); wheel(g, 'fourthWheel', 13, 5, 2.4); gearPath(g, 'fourthPinion', 'steel'); pivot(g); }
    {
        const g = turning(partGroup('escape', pos.escape), 'escape');
        const R = E.R, rr = 0.70 * R, p = E.pitch;
        let d = '';
        for (let j = 0; j < K.escapeTeeth; j++) {
            const a = E.psi0 + j * p;       // tip; the tooth body trails behind it (larger angles)
            d += (j ? 'L' : 'M') + xy(rr, a + 12 * DEG) + 'L' + xy(R, a) + 'L' + xy(rr, a + 21 * DEG) +
                'A' + f(rr) + ' ' + f(rr) + ' 0 0 1 ' + xy(rr, a + p + 12 * DEG);
        }
        el('path', { d: d + 'Z' + windows(10.5, 0.58 * R, 4, 1.9, E.psi0), class: 'ln brass', 'fill-rule': 'evenodd' }, g);
        gearPath(g, 'escapePinion', 'steel'); pivot(g);
    }

    // 08 pallet fork (local frame: x toward the balance, origin at the pivot)
    let forkNode;
    {
        const g = partGroup('fork', E.P);
        forkNode = el('g', {}, g);
        const hw = 1.85, x0 = E.Dfb - E.rp - 2.1, x1 = E.Dfb - E.rp + 1.0;
        {
            // anchor: two arms from the pivot, each gripping the upper part of its stone
            let d = '';
            for (const st of [E.stoneELocal, E.stoneXLocal]) {
                const lerp = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
                const g1 = lerp(st[3], st[0], 0.45), g2 = lerp(st[2], st[1], 0.45);
                const c = lerp(st[2], st[3], 0.5), len = Math.hypot(c[0], c[1]), n = [-c[1] / len * 3.1, c[0] / len * 3.1];
                const side = (g1[0] * n[0] + g1[1] * n[1]) > (g2[0] * n[0] + g2[1] * n[1]);
                const a = side ? g1 : g2, b = side ? g2 : g1, a2 = side ? st[3] : st[2], b2 = side ? st[2] : st[3];
                const e2 = [(a2[0] + b2[0]) / 2 + c[0] / len * 1.6, (a2[1] + b2[1]) / 2 + c[1] / len * 1.6];
                d += 'M' + pt(n) + 'L' + pt(a) + 'L' + pt(a2) + 'L' + pt(e2) + 'L' + pt(b2) + 'L' + pt(b) + 'L' + pt([-n[0], -n[1]]) + 'Z';
            }
            el('path', { d, class: 'ln steel' }, forkNode);
        }
        el('path', { d: 'M0,-2.6L' + f(x0 - 5) + ',-2L' + f(x0 - 1) + ',-4.7L' + f(x1) + ',-5L' + f(x1) + ',' + f(-hw) + 'L' + f(x0) + ',' + f(-hw) + 'L' + f(x0) + ',' + f(hw) + 'L' + f(x1) + ',' + f(hw) + 'L' + f(x1) + ',5L' + f(x0 - 1) + ',4.7L' + f(x0 - 5) + ',2L0,2.6Z', class: 'ln steel' }, forkNode);
        for (const st of [E.stoneELocal, E.stoneXLocal]) el('path', { d: 'M' + st.map(pt).join('L') + 'Z', class: 'ln ruby' }, forkNode);
        el('circle', { r: 2.1, class: 'ln steel np' }, forkNode);
        // banking pins and hairspring stud belong to the plate
        const gam = E.gamma, bx = 21, by = 2.1 + 1.2 + bx * Math.tan(E.phiMax);
        for (const s of [-1, 1]) {
            const c = W.util.rotAbout([E.P[0] + bx, E.P[1] + s * by], E.P, gam);
            el('circle', { cx: f(c[0]), cy: f(c[1]), r: 1.2, class: 'ln plate np', style: 'fill:var(--muted)' }, gPlate);
        }
    }

    // 09 balance wheel (with roller and impulse pin), 10 hairspring
    let balanceNode; const hairPath = [];
    const HAIR = { turns: 7.5, rin: 6.5, rout: 31, stud: E.gamma + 100 * DEG };
    {
        const g = partGroup('balance', E.Bc);
        balanceNode = el('g', {}, g);
        const ro = 48, ri = 43.5;
        el('path', { d: circleD(ro) + windows(5.5, ri, 2, 2.3, E.gamma + 90 * DEG), class: 'ln brass', 'fill-rule': 'evenodd' }, balanceNode);
        el('circle', { r: E.rp + 2.6, class: 'ln steel' }, balanceNode);                               // roller
        const pin = [E.rp * Math.cos(E.gamma + Math.PI), E.rp * Math.sin(E.gamma + Math.PI)];
        el('circle', { cx: f(pin[0]), cy: f(pin[1]), r: 1.6, class: 'ln ruby' }, balanceNode);          // impulse pin
        el('circle', { r: 2.1, class: 'ln steel np' }, balanceNode);
        const gh = partGroup('hairspring', E.Bc);
        hairPath.push(el('path', { class: 'ln blue wire', style: 'stroke-width:1.2' }, gh), el('path', { class: 'hit', style: 'stroke-width:6' }, gh));
        const st = [E.Bc[0] + (HAIR.rout + 1.5) * Math.cos(HAIR.stud), E.Bc[1] + (HAIR.rout + 1.5) * Math.sin(HAIR.stud)];
        el('rect', { x: f(st[0] - 2.2), y: f(st[1] - 2.2), width: 4.4, height: 4.4, class: 'ln plate np', style: 'fill:var(--muted)' }, gPlate);
    }

    // 12 minute wheel, 13 hour wheel, 11 cannon pinion (dial side)
    { const g = turning(partGroup('minuteWheel', pos.minuteWheel), 'minuteWheel'); wheel(g, 'minuteWheel', 16.5, 4, 2.4); gearPath(g, 'minutePinion', 'steel'); pivot(g); }
    { const g = turning(partGroup('hourWheel', pos.hour), 'hour'); wheel(g, 'hourWheel', 20.5, 4, 2.6); }
    { const g = turning(partGroup('cannon', pos.centre), 'cannon'); gearPath(g, 'cannonPinion', 'steel'); pivot(g); }

    // 14 hands
    {
        const gh = turning(partGroup('hands', pos.hour), 'hour');
        el('path', { d: 'M-3.4,13L-2.3,-96L0,-108L2.3,-96L3.4,13Z', class: 'ln blue hand' }, gh);
        const gm = turning(partGroup('hands', pos.centre), 'cannon');
        el('path', { d: 'M-2.4,16L-1.5,-196L0,-208L1.5,-196L2.4,16Z', class: 'ln blue hand' }, gm);
        el('circle', { r: 4.2, class: 'ln blue hand' }, gm);
        const gs = turning(partGroup('hands', pos.fourth), 'fourth');
        el('path', { d: 'M-0.9,11L-0.5,-40L0.5,-40L0.9,11Z', class: 'ln blue hand' }, gs);
        el('circle', { r: 2.2, class: 'ln blue hand' }, gs);
    }

    /* ---------------- parts: name, maths, live values, proofs ---------------- */
    const v = (s) => '<i>' + s + '</i>';
    const num = (s) => '<span class="n">' + s + '</span>';
    const theta = (sub) => 'θ<sub>' + sub + '</sub>';
    const angleRow = (id) => (p) => signed(mod(p.ang[id] + 180, 360) - 180, 2) + '°';
    const uRow = (id) => (p) => fmtInt(mod(PER[id] * p.n, REV)) + ' u';
    const dialRow = (id) => (p) => fmtInt(p.dialU[id]) + ' u';
    const clock = (sec) => { const t = mod(sec, 43200); return (Math.floor(t / 3600) || 12) + ':' + String(Math.floor(t % 3600 / 60)).padStart(2, '0') + ':' + String(Math.floor(t % 60)).padStart(2, '0'); };
    const slipRow = (p) => { const m = Math.round(p.slipH / BPS / 60); return fmtInt(p.slipH) + ' u = ' + Math.floor(m / 60) + ' h ' + String(m % 60).padStart(2, '0') + ' min ahead of the train'; };
    const hms = (sec) => { const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60); return h + ' h ' + String(m).padStart(2, '0') + ' min'; };
    const PHASE = { locked: 'locked: tooth resting on a pallet', unlock: 'unlocking: the stone slides out, the wheel recoils a hair', impulse: 'impulse: the tooth pushes the stone', drop: 'drop: the next tooth lands on the other stone', stopped: 'stopped: no torque on the wheel' };
    const dist = (label, m, a, b) => [label, m + ' × (' + a + ' + ' + b + ') / 2 = ' + f(m * (a + b) / 2)];

    const PARTS = [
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
            live: [['Wound since page opened', (p, s) => Math.floor(s.wound / 3600) + ' clicks = ' + (s.wound / REV).toFixed(2) + ' turns'], ['Arbor angle', (p) => p.arborDeg.toFixed(2) + '°'], ['Pawl', (p, s, x) => x.winding ? 'riding up a tooth' : 'seated against a tooth']],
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
        { id: 'fork', name: 'Pallet fork', spec: 'two ruby pallets · swings ±' + W.phiMaxDeg + '°', colour: 'steel',
            role: 'A lever with a pallet stone at each side and a slot at its tail. The balance’s impulse pin flicks the slot across at each beat. One stone lifts out and releases a tooth, which gives the fork (and through it the balance) a push before the other stone catches the next tooth.',
            tip: 'φ = clamp(pin position, ±' + W.phiMaxDeg + '°)',
            math: ['φ(θ) = −atan( ' + v('r') + '·sin θ / (' + v('d') + ' − ' + v('r') + '·cos θ) ) for |θ| ≤ ' + num(W.thetaLdeg + '°'), 'φ = ' + num('∓' + W.phiMaxDeg + '°') + ' for |θ| ≥ ' + num(W.thetaLdeg + '°') + '<small>Pin in slot, then a banking pin. ' + v('r') + ' = ' + E.rp.toFixed(2) + ' is the impulse-pin radius, ' + v('d') + ' = ' + E.Dfb + ' the fork-to-balance distance. In Lean: forkPos L θ = max(−L, min(L, θ)).</small>'],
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
            live: [['Time shown', (p, s, x) => x.time], ['Hour hand', (p) => p.ang.hour.toFixed(3) + '°'], ['Minute hand', (p) => p.ang.cannon.toFixed(2) + '°'], ['Seconds hand', (p) => p.ang.fourth.toFixed(1) + '°'], ['Hands slipped, s', slipRow]],
            proofs: ['hands_stay_in_step', 'running_keeps_setting', 'seconds_by_running', 'escapeWheel', 'positions_forced', 'seconds_hand', 'minute_hand', 'hour_hand'] },
        { id: 'plate', name: 'Mainplate', spec: 'frame · 8 pivots · 2 banking pins', colour: 'muted',
            role: 'The frame that holds every pivot at a fixed distance from its neighbours, plus the banking pins and the hairspring stud. Gears only obey the mesh law if their centres are the right distance apart.',
            tip: 'centre distance = m·(a + b) / 2',
            math: ['centre distance = ' + v('m') + '·(' + v('a') + ' + ' + v('b') + ') / 2<small>' + v('m') + ' is the module (tooth size), ' + v('a') + ' and ' + v('b') + ' the tooth counts.</small>', v('m') + '₁·(12 + 36) = ' + v('m') + '₂·(10 + 40)  ⟺  24·' + v('m') + '₁ = 25·' + v('m') + '₂<small>The hour wheel shares a centre with the cannon pinion, so the two dial-side meshes need modules in the ratio 25 : 24. Here 2.5 and 2.4.</small>'],
            live: [dist('Barrel to centre', W.M.barrel, K.barrelTeeth, K.centrePinion), dist('Centre to third', W.M.centre, K.centreWheelTeeth, K.thirdPinion), dist('Third to fourth', W.M.third, K.thirdWheelTeeth, K.fourthPinion), dist('Fourth to escape', W.M.fourth, K.fourthWheelTeeth, K.escapePinion), dist('Cannon to minute wheel', W.M.cannon, K.cannonPinion, K.minuteWheelTeeth), dist('Minute pinion to hour wheel', W.M.minute, K.minutePinion, K.hourWheelTeeth)].map(([a, b]) => [a, () => b]),
            proofs: ['Meshed.unique', 'Meshed.reverses', 'coaxial_hour_wheel'] },
    ];
    const BY_ID = Object.fromEntries(PARTS.map((p) => [p.id, p]));

    /* ---------------- Lean highlighting ---------------- */
    const KW = /(\/-[\s\S]*?-\/|--[^\n]*)|\b(theorem|def|abbrev|structure|inductive|macro|namespace|end|deriving|where|open|in)\b|\b(by|at|with|fun|if|then|else|have|intro|cases|induction|generalizing|unfold|simp|only|omega|decide|grind|exact|apply|rw|rfl|gears)\b/g;
    function leanHTML(src) {
        let out = '', last = 0, m;
        KW.lastIndex = 0;
        while ((m = KW.exec(src))) {
            out += esc(src.slice(last, m.index));
            out += '<span class="' + (m[1] ? 'c' : m[2] ? 'k' : 't') + '">' + esc(m[0]) + '</span>';
            last = m.index + m[0].length;
        }
        return out + esc(src.slice(last));
    }

    /* ---------------- inspector ---------------- */
    let pinned = 'escape', hovered = null, shown = null, liveNodes = [];
    const detail = $('detail'), list = $('parts'), tip = $('tip');
    for (const p of PARTS) {
        const li = document.createElement('li'), b = document.createElement('button');
        b.type = 'button'; b.dataset.part = p.id; b.setAttribute('aria-pressed', 'false');
        b.innerHTML = '<span>' + esc(p.name) + '</span><span class="dot" style="background:var(--' + p.colour + ')"></span>';
        b.addEventListener('click', () => { pinned = p.id; refresh(); });
        b.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') { hovered = p.id; refresh(); } });
        b.addEventListener('pointerleave', () => { hovered = null; refresh(); });
        b.addEventListener('focus', () => { hovered = p.id; refresh(); });
        b.addEventListener('blur', () => { hovered = null; refresh(); });
        li.appendChild(b); list.appendChild(li);
    }
    function showDetail(id) {
        if (shown === id) return;
        shown = id;
        const p = BY_ID[id];
        let h = '<h3>' + esc(p.name) + '</h3><div class="spec">' + esc(p.spec) + '</div><p class="role">' + esc(p.role) + '</p>';
        h += '<div class="sub">Mathematical representation</div><ul class="eqs">' + p.math.map((m) => '<li>' + m + '</li>').join('') + '</ul>';
        h += '<div class="sub">Right now</div><dl class="live">' + p.live.map((r) => '<dt>' + esc(r[0]) + '</dt><dd></dd>').join('') + '</dl>';
        h += '<div class="sub">Lean proof</div>' + p.proofs.map((n) => '<div class="proof"><header><b>' + esc(n) + '</b><span>✓ checked by Lean ' + window.WATCH_LEAN_VERSION + '</span></header><pre class="lean">' + leanHTML(PROOFS[n] || '-- missing') + '</pre></div>').join('');
        detail.innerHTML = h;
        liveNodes = Array.from(detail.querySelectorAll('.live dd'));
    }
    function refresh() {
        const hot = hovered;
        svg.classList.toggle('has-hot', !!hot);
        for (const id in partNodes) for (const g of partNodes[id]) { g.classList.toggle('hot', id === hot); g.classList.toggle('sel', id === pinned); }
        for (const b of list.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.part === pinned));
        showDetail(hot || pinned);
        if (!hot) tip.classList.remove('on');
    }
    let tipPart = null, tipTimer = 0;
    function placeTip(ev, id) {
        const p = BY_ID[id], box = $('stage').getBoundingClientRect();
        if (tipPart !== id) { tip.innerHTML = '<b>' + esc(p.name) + '</b><span class="eq">' + p.tip + '</span><span class="now"></span>'; tipPart = id; }
        tip.classList.add('on');
        const tw = tip.offsetWidth, th = tip.offsetHeight;
        let x = ev.clientX - box.left + 16, y = ev.clientY - box.top + 16;
        if (x + tw > box.width - 6) x = ev.clientX - box.left - tw - 12;
        if (y + th > box.height - 6) y = ev.clientY - box.top - th - 12;
        tip.style.transform = 'translate(' + Math.max(6, x) + 'px,' + Math.max(6, y) + 'px)';
    }
    const partOf = (ev) => { const t = ev.target.closest && ev.target.closest('[data-part]'); return t ? t.dataset.part : null; };
    svg.addEventListener('pointermove', (ev) => {
        if (ev.pointerType !== 'mouse' && ev.pointerType !== 'pen') return;
        const id = partOf(ev);
        if (id !== hovered) { hovered = id; refresh(); }
        if (id) placeTip(ev, id);
    });
    svg.addEventListener('pointerleave', () => { hovered = null; refresh(); });
    svg.addEventListener('click', (ev) => {
        const id = partOf(ev); if (!id) return;
        pinned = id; refresh();
        if (ev.pointerType && ev.pointerType !== 'mouse') {          // touch: show the label where the finger was
            hovered = id; refresh(); placeTip(ev, id);
            clearTimeout(tipTimer); tipTimer = setTimeout(() => { hovered = null; refresh(); }, 2600);
        }
    });

    /* ---------------- simulation state and controls ---------------- */
    const now = new Date();
    const secs = (now.getHours() % 12) * 3600 + now.getMinutes() * 60 + now.getSeconds() + now.getMilliseconds() / 1000;
    const sim = W.newSim(Math.floor(secs * BPS) + 0.3, 5);
    let speed = 1, view = 'whole', windQueue = 0, winding = false;
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const VIEWS = { whole: [-268, -268, 536, 536], esc: [E.P[0] - 92, E.P[1] - 86, 172, 172] };
    let vb = VIEWS.whole.slice();
    function setSpeed(s) { speed = s; for (const b of $('speedSeg').children) b.setAttribute('aria-pressed', String(+b.dataset.speed === s)); }
    function setView(vw) { view = vw; for (const b of $('viewSeg').children) b.setAttribute('aria-pressed', String(b.dataset.view === vw)); if (reduce) { vb = VIEWS[vw].slice(); svg.setAttribute('viewBox', vb.join(' ')); } }
    function setPaused(pz) { sim.s.paused = pz; $('pauseBtn').textContent = pz ? 'Play' : 'Pause'; }
    $('speedSeg').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setSpeed(+b.dataset.speed); });
    $('viewSeg').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setView(b.dataset.view); });
    $('pauseBtn').addEventListener('click', () => setPaused(!sim.s.paused));
    $('windBtn').addEventListener('click', () => { windQueue += REV; });
    // setting the hands: the train runs on (< 1 min) to bring the seconds hand round, then the cannon pinion slips
    function setHandsTo(sec) {
        const r = sim.setHands(sec * BPS);
        if (reduce) sim.s.slipAnim = 0;
        const shown = clock(sim.pose().shownBeats / BPS);
        $('setMsg').textContent = r.secondsSynced
            ? (r.ran ? 'The train ran ' + r.ran + ' beats to bring the seconds hand round, then the' : 'The') + ' cannon pinion slipped on its arbor until the hands showed ' + shown + '.'
            : 'Hour and minute hands set to ' + shown + '. The spring is run down, so the seconds hand cannot be brought round: wind the watch.';
        const p = sim.pose(); draw(p); readouts(p);
    }
    $('setNow').addEventListener('click', () => {
        const d = new Date();
        setHandsTo((d.getHours() % 12) * 3600 + d.getMinutes() * 60 + d.getSeconds() + d.getMilliseconds() / 1000);
    });
    $('setForm').addEventListener('submit', (e) => {
        e.preventDefault();
        const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec($('setTime').value || '');
        if (!m) { $('setMsg').textContent = 'Enter a time first, for example 10:10:00.'; return; }
        setHandsTo((+m[1] % 12) * 3600 + +m[2] * 60 + (+m[3] || 0));
    });
    $('copyBtn').addEventListener('click', () => {
        const b = $('copyBtn');
        (navigator.clipboard ? navigator.clipboard.writeText(window.WATCH_SOURCE) : Promise.reject()).then(() => { b.textContent = 'Copied'; }, () => { b.textContent = 'Copy failed: select the text below'; });
        setTimeout(() => { b.textContent = 'Copy Watch.lean'; }, 2500);
    });
    $('srcPre').innerHTML = leanHTML(window.WATCH_SOURCE);
    $('srcMeta').textContent = window.WATCH_SOURCE.split('\n').length + ' lines · Lean ' + window.WATCH_LEAN_VERSION + ' core, no Mathlib, no sorry';
    $('leanBadge').textContent = '✓ ' + (window.WATCH_SOURCE.match(/^theorem /gm) || []).length + ' theorems checked by Lean ' + window.WATCH_LEAN_VERSION;

    /* ---------------- per-frame drawing ---------------- */
    const gamDeg = E.gamma / DEG;
    let lastSpring = -1, ratchetPhase = null;
    function spiral(n, fn) { let d = ''; for (let i = 0; i <= n; i++) { const q = fn(i / n); d += (i ? 'L' : 'M') + xy(q[0], q[1]); } return d; }
    function draw(p) {
        for (const d of dyn) d.node.setAttribute('transform', 'rotate(' + f(p.ang[d.key]) + ')');
        forkNode.setAttribute('transform', 'rotate(' + f(gamDeg + p.phi) + ')');
        balanceNode.setAttribute('transform', 'rotate(' + f(p.theta) + ')');
        // hairspring: outer end fixed at the stud, inner end turns with the balance
        const tw = HAIR.turns * 2 * Math.PI - p.theta * DEG;
        const hd = spiral(330, (s) => [HAIR.rin + (HAIR.rout - HAIR.rin) * s, HAIR.stud - tw * (1 - s)]);
        hairPath[0].setAttribute('d', hd); hairPath[1].setAttribute('d', hd);
        // mainspring, drawn in the barrel's frame: stored + dead coils between arbor and wall
        if (Math.abs(p.storedTurns - lastSpring) > 0.002) {
            lastSpring = p.storedTurns;
            const coils = W.DEAD_COILS + Math.max(0, p.storedTurns), gammaExp = 0.6 + 1.2 * Math.max(0, p.storedTurns) / K.springTurns;
            const sd = spiral(Math.ceil(coils * 44), (s) => [arborR + (barrelWall - 2 - arborR) * Math.pow(s, gammaExp), -coils * 2 * Math.PI * (1 - s)]);
            springPath[0].setAttribute('d', sd); springPath[1].setAttribute('d', sd);
        }
        // ratchet turns with the arbor; the click rides the teeth
        if (ratchetPhase === null) ratchetPhase = RAT.clickAt - p.arborDeg - 0.35;
        ratchetNode.setAttribute('transform', 'rotate(' + f(p.arborDeg + ratchetPhase) + ')');
        const x = mod(RAT.clickAt - p.arborDeg - ratchetPhase, 360 / RAT.N) / (360 / RAT.N);
        const rt = RAT.ri + (RAT.ro - RAT.ri) * x, g = pawlGeom;
        const om = Math.acos((g.dQ * g.dQ + g.L * g.L - rt * rt) / (2 * g.dQ * g.L));
        pawlNode.setAttribute('transform', 'translate(' + pt(g.Q) + ') rotate(' + f((g.toC + g.sgn * om) / DEG) + ')');
    }
    function readouts(p) {
        const time = clock(p.shownBeats / BPS);
        $('rTime').textContent = time;
        $('rBeats').textContent = fmtInt(p.n);
        $('rReserve').textContent = p.storedU >= 2 ? hms(p.storedU / 2 / BPS) : 'run down';
        $('rMeter').style.width = (100 * p.storedU / W.FULL).toFixed(1) + '%';
        $('windBtn').disabled = p.storedU >= W.FULL - 1 && windQueue === 0;
        const cur = BY_ID[shown], extra = { time, winding };
        if (cur) for (let i = 0; i < cur.live.length; i++) { const tx = cur.live[i][1](p, sim.s, extra); if (liveNodes[i] && liveNodes[i].textContent !== tx) liveNodes[i].textContent = tx; }
        if (hovered && tipPart === hovered) { const n = tip.querySelector('.now'), l = BY_ID[hovered].live[0]; if (n) n.textContent = l[0] + ': ' + l[1](p, sim.s, extra); }
    }
    let lastT = performance.now(), frameNo = 0;
    function frame(t) {
        const dtRaw = Math.max(0, (t - lastT) / 1000), dt = Math.min(0.1, dtRaw); lastT = t;
        winding = false;
        if (windQueue > 0) {
            const want = Math.min(windQueue, Math.max(2, Math.round(1.2 * REV * dt / 2) * 2));
            const got = sim.wind(want); windQueue -= want; winding = got > 0;
            if (got < want) windQueue = 0;
        }
        sim.step(Math.min(86400, dtRaw) * speed);          // real elapsed time, so 1× stays on the clock after a pause in drawing
        if (sim.s.slipAnim) { sim.s.slipAnim *= Math.exp(-dt * 5); if (reduce || Math.abs(sim.s.slipAnim) < 0.6) sim.s.slipAnim = 0; }
        const tgt = VIEWS[view]; let moved = false;
        for (let i = 0; i < 4; i++) { const d = tgt[i] - vb[i]; if (Math.abs(d) > 0.05) { vb[i] += d * Math.min(1, dt * 7); moved = true; } else vb[i] = tgt[i]; }
        if (moved) svg.setAttribute('viewBox', vb.map(f).join(' '));
        const p = sim.pose();
        draw(p);
        if (frameNo++ % 2 === 0) readouts(p);
        requestAnimationFrame(frame);
    }

    function start(saved) {
        saved = saved || {};
        if (saved.pinned && BY_ID[saved.pinned]) pinned = saved.pinned;
        if (saved.speed) setSpeed(saved.speed);
        if (saved.setTime) $('setTime').value = saved.setTime;
        if (saved.view && VIEWS[saved.view]) { setView(saved.view); vb = VIEWS[saved.view].slice(); svg.setAttribute('viewBox', vb.join(' ')); }
        setPaused(saved.paused != null ? !!saved.paused : reduce);
        refresh();
        const p = sim.pose(); draw(p); readouts(p);
        requestAnimationFrame((t) => { lastT = t; requestAnimationFrame(frame); });
    }
    const hot = window.claude && window.claude.hot;
    if (hot && hot.snapshot) hot.snapshot(() => ({ pinned, speed, view, paused: sim.s.paused, setTime: $('setTime').value }));
    if (hot && hot.ready) hot.ready(start); else start((hot && hot.data) || {});
    window.__watch = { sim, W, draw, readouts, setView, setSpeed, setPaused, pin: (id) => { pinned = id; refresh(); }, hover: (id) => { hovered = id; refresh(); } };
})();
