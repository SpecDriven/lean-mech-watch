/* Drawing and interaction. All motion comes from model.js; all ratios come from Lean (proofs.js). */
(function () {
    'use strict';
    const K = window.WATCH_CONST, PROOFS = window.WATCH_PROOFS;
    const W = window.WatchModel.create(K), E = W.esc, DEG = Math.PI / 180;
    const { REV, PER, U2DEG, BPS, DRAIN, pos, gears, STEM } = W;
    const mod = W.util.mod, rotAbout = W.util.rotAbout;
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
    const clamp01 = (x) => Math.max(0, Math.min(1, x));
    const mix = (u, v, t) => [u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t];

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
    // a toothed cylinder lying along x and seen from the side: the teeth on the near half, as lines
    function drum(x0, x1, r, N, deg) {
        let d = '';
        for (let k = 0; k < N; k++) {
            const a = (deg + k * 360 / N) * DEG;
            if (Math.cos(a) > 0.08) d += 'M' + f(x0) + ',' + f(r * Math.sin(a)) + 'L' + f(x1) + ',' + f(r * Math.sin(a));
        }
        return d;
    }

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
    function wheel(parent, id, hub, spokes, sw, cls) {
        const G = gears[id], rim = G.rp - 1.2 * G.m - 1.9 * G.m;
        gearPath(parent, id, cls || 'brass', windows(hub, rim, spokes, sw, 0.3));
    }
    const pivot = (parent) => el('circle', { r: 2.1, class: 'ln steel np' }, parent);

    // 24 mainplate: dial ring, minute track, case tube; banking pins and stud are added further down
    const gPlate = partGroup('plate');
    el('circle', { r: 254, class: 'ln plate' }, gPlate);
    el('circle', { r: 254, class: 'hit' }, gPlate);
    for (let i = 0; i < 60; i++) {
        const a = i * 6 * DEG, long = i % 5 === 0;
        el('path', { d: 'M' + xy(long ? 236 : 244, a) + 'L' + xy(250, a), class: 'tick np', 'stroke-width': long ? 1.6 : 1 }, gPlate);
    }
    el('path', { d: 'M254,-7H' + STEM.crown0 + 'V7H254', class: 'ln plate np' }, gPlate);                 // case tube

    // 01 rotor: a half-disc on a ball bearing at the centre; at rest its heavy side hangs down
    {
        const g = turning(partGroup('rotor', pos.centre), 'rotor');
        el('path', { d: 'M250,0A250 250 0 0 1 -250,0L-188,0A188 188 0 0 0 188,0Z', class: 'ln steel faint' }, g);
        let web = 'M188,0L25,0M-188,0L-25,0';
        for (const a of [52, 90, 128]) web += 'M' + xy(25, a * DEG) + 'L' + xy(188, a * DEG);
        el('path', { d: web, class: 'ln steel wire np' }, g);
        el('circle', { r: 25, class: 'ln steel faint' }, g);
        el('circle', { r: 15.5, class: 'ln steel wire np' }, g);
        for (let i = 0; i < 7; i++) { const c = xy(20.2, i * 2 * Math.PI / 7).split(','); el('circle', { cx: c[0], cy: c[1], r: 3.1, class: 'ln steel wire np' }, g); }
        gearPath(g, 'rotorPinion', 'steel');
    }

    // 09 barrel, 08 mainspring with its bridle (drawn in the arbor's frame, so the outer end can slip), 07 ratchet + click
    const barrelWall = gears.barrel.rp - 1.2 * gears.barrel.m - 4.5, arborR = 15;
    {
        const g = turning(partGroup('barrel', pos.barrel), 'barrel');
        gearPath(g, 'barrel', 'brass');
        el('circle', { r: barrelWall, class: 'ln brass wire' }, g);
    }
    const springPath = [];
    {
        const g = turning(partGroup('mainspring', pos.barrel), 'ratchet');
        springPath.push(el('path', { class: 'ln blue wire', style: 'stroke-width:1.5' }, g), el('path', { class: 'ln blue wire np', style: 'stroke-width:3.4' }, g), el('path', { class: 'hit', style: 'stroke-width:4' }, g));
    }
    const RAT = { G: gears.ratchet, clickAt: 196 };
    RAT.ro = RAT.G.rp + 0.8 * RAT.G.m; RAT.ri = RAT.G.rp - 1.1 * RAT.G.m;
    let pawlNode, pawlGeom;
    {
        const g = partGroup('ratchet', pos.barrel);
        const t = turning(g, 'ratchet');
        gearPath(t, 'ratchet', 'steel', windows(22, RAT.G.rp - 10, 5, 4, 0.2));
        el('rect', { x: -5, y: -5, width: 10, height: 10, class: 'ln steel' }, t);                          // square of the barrel arbor
        // click (pawl) pivoted on the bridge, sprung into the teeth
        const a = RAT.clickAt * DEG, Q = [(RAT.ro + 7) * Math.cos(a + 13 * DEG), (RAT.ro + 7) * Math.sin(a + 13 * DEG)];
        const tip0 = [RAT.ri * Math.cos(a), RAT.ri * Math.sin(a)];
        const L = Math.hypot(tip0[0] - Q[0], tip0[1] - Q[1]), dQ = Math.hypot(Q[0], Q[1]);
        const toC = Math.atan2(-Q[1], -Q[0]), b0 = Math.atan2(tip0[1] - Q[1], tip0[0] - Q[0]);
        const om0 = Math.acos((dQ * dQ + L * L - RAT.ri * RAT.ri) / (2 * dQ * L));
        const sgn = Math.abs(mod(b0 - (toC + om0) + Math.PI, 2 * Math.PI) - Math.PI) < 1e-6 ? 1 : -1;
        pawlGeom = { Q, L, dQ, toC, sgn };
        pawlNode = el('g', {}, g);
        el('path', { d: 'M0,-3.2L' + f(L) + ',-0.6L' + f(L + 0.6) + ',1.5L0,3.2Z', class: 'ln steel' }, pawlNode);
        el('circle', { r: 1.8, class: 'ln steel' }, pawlNode);
        el('path', { d: 'M' + pt(Q) + 'q-10,8 -4,24', class: 'ln steel wire np' }, g);                      // click spring
    }

    // 06 crown wheel and intermediate crown wheel (the latter on a yoke that rocks it into the ratchet wheel)
    let interCrownNode;
    {
        const g = partGroup('crownWheels', pos.crownWheel);
        const t = turning(g, 'crownWheel'); wheel(t, 'crownWheel', 8, 4, 2, 'steel'); pivot(t);
        const g2 = partGroup('crownWheels');
        interCrownNode = el('g', {}, g2);
        const t2 = turning(interCrownNode, 'interCrown'); wheel(t2, 'interCrown', 7, 3, 2, 'steel'); pivot(t2);
    }
    const interCrownOut = (() => { const v = W.util.sub(pos.interCrown, pos.barrel), l = Math.hypot(v[0], v[1]); return [v[0] / l * 4.2, v[1] / l * 4.2]; })();

    // 02 reversing wheels, 03 intermediate wheel and driving wheel for the ratchet wheel
    for (const k of ['1', '2']) {
        const g = partGroup('reversers', pos['reverser' + k]);
        const t = turning(g, 'reverser' + k); wheel(t, 'reverser' + k, 14, 5, 2, 'steel');
        const t2 = turning(g, 'reverserPinion'); gearPath(t2, 'reverserPinion' + k, 'steel'); pivot(t2);
    }
    { const g = turning(partGroup('reduction', pos.inter), 'inter'); wheel(g, 'interWheel', 13.5, 4, 2); gearPath(g, 'interPinion', 'steel'); pivot(g); }
    { const g = turning(partGroup('reduction', pos.driving), 'driving'); wheel(g, 'drivingWheel', 15.5, 4, 1.8); gearPath(g, 'drivingPinion', 'steel'); pivot(g); }

    // 10–13 going train
    { const g = turning(partGroup('great', pos.great), 'great'); wheel(g, 'greatWheel', 23, 5, 3); gearPath(g, 'greatPinion', 'steel'); pivot(g); }
    { const g = turning(partGroup('third', pos.third), 'third'); wheel(g, 'thirdWheel', 12.5, 5, 2.5); gearPath(g, 'thirdPinion', 'steel'); pivot(g); }
    { const g = turning(partGroup('second', pos.centre), 'second'); wheel(g, 'secondWheel', 28, 5, 2.4); gearPath(g, 'secondPinion', 'steel'); }
    {
        // escape wheel: a skeleton with club teeth, each a raked stem ending in a head with a sloping impulse face
        const g = turning(partGroup('escape', pos.escape), 'escape');
        const rimR = 0.68 * E.R, p = E.pitch;
        const foot = (q) => { const r = Math.hypot(q[0], q[1]), a = Math.atan2(q[1], q[0]) + (r - rimR) * Math.tan(24 * DEG) / ((r + rimR) / 2); return [rimR * Math.cos(a), rimR * Math.sin(a)]; };
        let d = '', first = null;
        for (let j = 0; j < K.escapeTeeth; j++) {
            const [L, H, bH, bL] = E.toothAt(E.psi0 + j * p, [0, 0]);
            const sL = mix(bL, bH, 0.2), sH = mix(bH, bL, 0.2), rL = foot(sL), rH = foot(sH);
            if (!first) first = rL;
            d += (j ? 'A' + f(rimR) + ' ' + f(rimR) + ' 0 0 1 ' + pt(rL) : 'M' + pt(rL)) + 'L' + pt(sL) + 'L' + pt(bL) + 'L' + pt(L) + 'L' + pt(H) + 'L' + pt(bH) + 'L' + pt(sH) + 'L' + pt(rH);
        }
        d += 'A' + f(rimR) + ' ' + f(rimR) + ' 0 0 1 ' + pt(first) + 'Z';
        el('path', { d: d + windows(9.5, rimR - 3.6, 4, 1.8, E.psi0), class: 'ln nip', 'fill-rule': 'evenodd' }, g);
        gearPath(g, 'escapePinion', 'steel'); pivot(g);
    }

    // 14 pallet fork (local frame: x along its tail toward the balance, origin at the pivot)
    let forkNode;
    {
        const g = partGroup('fork', E.P);
        forkNode = el('g', {}, g);
        const hw = 1.85, x0 = E.Dfb - E.rp - 2.1, x1 = E.Dfb - E.rp + 1.0;
        {
            // anchor: two arms from the pivot, each gripping the upper part of its stone
            let d = '';
            for (const st of [E.stoneELocal, E.stoneXLocal]) {
                const g1 = mix(st[3], st[0], 0.45), g2 = mix(st[2], st[1], 0.45);
                const c = mix(st[2], st[3], 0.5), len = Math.hypot(c[0], c[1]), n = [-c[1] / len * 2.7, c[0] / len * 2.7];
                const side = (g1[0] * n[0] + g1[1] * n[1]) > (g2[0] * n[0] + g2[1] * n[1]);
                const a = side ? g1 : g2, b = side ? g2 : g1, a2 = side ? st[3] : st[2], b2 = side ? st[2] : st[3];
                const e2 = [(a2[0] + b2[0]) / 2 + c[0] / len * 1.6, (a2[1] + b2[1]) / 2 + c[1] / len * 1.6];
                d += 'M' + pt(n) + 'L' + pt(a) + 'L' + pt(a2) + 'L' + pt(e2) + 'L' + pt(b2) + 'L' + pt(b) + 'L' + pt([-n[0], -n[1]]) + 'Z';
            }
            el('path', { d, class: 'ln nip' }, forkNode);
        }
        // tail with the slot for the impulse pin, two horns and the guard pin between them
        el('path', { d: 'M0,-2.6L' + f(x0 - 5) + ',-2L' + f(x0 - 1) + ',-4.7L' + f(x1 + 1.6) + ',-5.4L' + f(x1) + ',' + f(-hw) + 'L' + f(x0) + ',' + f(-hw) + 'L' + f(x0) + ',' + f(hw) + 'L' + f(x1) + ',' + f(hw) + 'L' + f(x1 + 1.6) + ',5.4L' + f(x0 - 1) + ',4.7L' + f(x0 - 5) + ',2L0,2.6Z', class: 'ln nip' }, forkNode);
        for (const st of [E.stoneELocal, E.stoneXLocal]) el('path', { d: 'M' + st.map(pt).join('L') + 'Z', class: 'ln ruby' }, forkNode);
        el('circle', { r: 2.1, class: 'ln steel np' }, forkNode);
        // bankings and hairspring stud belong to the plate
        const bx = 21, by = 2.1 + 1.2 + bx * Math.tan(E.phiMax);
        for (const s of [-1, 1]) {
            const c = rotAbout([E.P[0] + bx, E.P[1] + s * by], E.P, E.tail);
            el('circle', { cx: f(c[0]), cy: f(c[1]), r: 1.2, class: 'ln plate np', style: 'fill:var(--muted)' }, gPlate);
        }
    }

    // 15 balance wheel (rim, four arms, Microstella nuts, roller and impulse pin), 16 hairspring
    let balanceNode; const hairPath = [];
    const BAL = { ro: 62, ri: 57 };
    const HAIR = { turns: 11.5, rin: 7.5, rout: 38, stud: E.tail + 100 * DEG };
    {
        const g = partGroup('balance', E.Bc);
        balanceNode = el('g', {}, g);
        const a0 = E.tail + 45 * DEG;
        el('path', { d: circleD(BAL.ro) + windows(6, BAL.ri, 4, 2.4, a0), class: 'ln brass', 'fill-rule': 'evenodd' }, balanceNode);
        for (let i = 0; i < 4; i++) {
            // gold nuts on studs inside the rim: a large pair and a small pair
            const a = a0 + (i + 0.5) * 90 * DEG, r = BAL.ri - 5.2, big = i % 2 === 0, ro = big ? 4.2 : 3.3;
            let d = '';
            for (let k = 0; k < 12; k++) d += (k ? 'L' : 'M') + f(r * Math.cos(a) + (k % 2 ? ro * 0.62 : ro) * Math.cos(k * 30 * DEG + a)) + ',' + f(r * Math.sin(a) + (k % 2 ? ro * 0.62 : ro) * Math.sin(k * 30 * DEG + a));
            el('path', { d: d + 'Z', class: 'ln gold' }, balanceNode);
            el('path', { d: 'M' + xy(r + ro * 0.6, a) + 'L' + xy(BAL.ri, a), class: 'ln brass wire np' }, balanceNode);
        }
        el('circle', { r: E.rp + 2.6, class: 'ln steel' }, balanceNode);                               // roller
        const pin = [E.rp * Math.cos(E.tail + Math.PI), E.rp * Math.sin(E.tail + Math.PI)];
        el('circle', { cx: f(pin[0]), cy: f(pin[1]), r: 1.6, class: 'ln ruby' }, balanceNode);          // impulse pin
        el('circle', { r: 2.1, class: 'ln steel np' }, balanceNode);
        const gh = partGroup('hairspring', E.Bc);
        hairPath.push(el('path', { class: 'ln blue wire', style: 'stroke-width:1.2' }, gh), el('path', { class: 'hit', style: 'stroke-width:6' }, gh));
        const st = [E.Bc[0] + (HAIR.rout + 1.5) * Math.cos(HAIR.stud), E.Bc[1] + (HAIR.rout + 1.5) * Math.sin(HAIR.stud)];
        el('rect', { x: f(st[0] - 2.2), y: f(st[1] - 2.2), width: 4.4, height: 4.4, class: 'ln plate np', style: 'fill:var(--muted)' }, gPlate);
    }

    // 17 stop-seconds spring: a blade from the setting lever to the rim of the balance
    const stopPath = [];
    const STOP = { from: [172, 44] };
    STOP.dir = Math.atan2(STOP.from[1] - E.Bc[1], STOP.from[0] - E.Bc[0]) + 14 * DEG;
    { const g = partGroup('stop'); stopPath.push(el('path', { class: 'ln steel wire', style: 'stroke-width:1.6' }, g), el('path', { class: 'hit' }, g)); }

    // 04 crown and winding stem, 05 winding pinion and sliding pinion (seen from the side: they turn about the stem)
    const KW = {};
    {
        const g = partGroup('crown');
        KW.stem = el('rect', { y: -STEM.r, height: 2 * STEM.r, class: 'ln steel' }, g);
        KW.crown = el('g', {}, g);
        el('rect', { x: 0, y: -STEM.crownR, width: STEM.crownW, height: 2 * STEM.crownR, rx: 5, class: 'ln steel' }, KW.crown);
        KW.knurl = el('path', { class: 'ln steel wire np' }, KW.crown);
        const c = partGroup('clutch');
        KW.wp = el('g', { transform: 'translate(' + STEM.wp[0] + ',0)' }, c);
        const wl = STEM.wp[1] - STEM.wp[0];
        el('path', { d: 'M0,-9.5H' + wl + 'V9.5H0Z', class: 'ln steel' }, KW.wp);
        KW.wpTeeth = el('path', { class: 'ln steel wire np' }, KW.wp);
        el('path', { d: 'M0,-9.5l-2.2,3.2l2.2,0l-2.2,3.2l2.2,0l-2.2,3.1l2.2,0l-2.2,3.2l2.2,0l-2.2,3.2l2.2,0l-2.2,3.1l2.2,0', class: 'ln steel wire np' }, KW.wp);   // saw teeth facing the sliding pinion
        KW.sp = el('g', {}, c);
        el('path', { d: 'M0,-7.5H7V-5H13V-7.5H' + STEM.sp + 'V7.5H13V5H7V7.5H0Z', class: 'ln steel' }, KW.sp);
        KW.spTeeth = el('path', { class: 'ln steel wire np' }, KW.sp);
    }

    // 22 setting wheels on their yoke, setting lever, yoke for the sliding pinion
    let setting2Node; const LEV = {};
    const setting2Out = (() => {            // where the second setting wheel rests when the yoke has rocked it clear of the minute wheel
        const a = rotAbout(pos.setting2, pos.setting1, 7 * DEG), b = rotAbout(pos.setting2, pos.setting1, -7 * DEG);
        return W.util.dist(a, pos.minuteWheel) > W.util.dist(b, pos.minuteWheel) ? 7 * DEG : -7 * DEG;
    })();
    {
        const g = partGroup('setting');
        LEV.yoke2 = el('path', { class: 'ln steel faint' }, g);
        LEV.lever = el('path', { d: 'M222,3L229,9L221,36L176,45L174,39L212,27Z', class: 'ln steel' }, g);
        el('circle', { cx: 216, cy: 30, r: 2, class: 'ln steel np' }, g);
        LEV.yoke = el('path', { class: 'ln steel' }, g);
        el('circle', { cx: 150, cy: 44, r: 2, class: 'ln steel np' }, g);
        const g1 = el('g', { transform: 'translate(' + pt(pos.setting1) + ')' }, g);
        const t1 = turning(g1, 'setting1'); wheel(t1, 'setting1', 5, 3, 1.8); pivot(t1);
        setting2Node = el('g', {}, g);
        const t2 = turning(setting2Node, 'setting2'); wheel(t2, 'setting2', 5, 3, 1.8); pivot(t2);
    }

    // 18 minute pinion, 20 minute wheel, 21 hour wheel, 19 cannon pinion (dial side)
    { const g = turning(partGroup('minutePinion', pos.centre), 'centre'); gearPath(g, 'minutePinion', 'steel'); }
    { const g = turning(partGroup('minuteWheel', pos.minuteWheel), 'minuteWheel'); wheel(g, 'minuteWheel', 16.5, 4, 2.4); gearPath(g, 'minuteWheelPinion', 'steel'); pivot(g); }
    { const g = turning(partGroup('hourWheel', pos.hour), 'hour'); wheel(g, 'hourWheel', 22, 4, 2.6); }
    { const g = turning(partGroup('cannon', pos.centre), 'cannon'); gearPath(g, 'cannonPinion', 'steel'); pivot(g); }

    // 23 hands: all three on the centre
    {
        const gh = turning(partGroup('hands', pos.hour), 'hour');
        el('path', { d: 'M-4,15L-3,-128L0,-140L3,-128L4,15Z', class: 'ln blue hand' }, gh);
        const gm = turning(partGroup('hands', pos.centre), 'cannon');
        el('path', { d: 'M-2.8,18L-1.8,-196L0,-208L1.8,-196L2.8,18Z', class: 'ln blue hand' }, gm);
        el('circle', { r: 5, class: 'ln blue hand' }, gm);
        const gs = turning(partGroup('hands', pos.centre), 'second');
        el('path', { d: 'M-1.3,46L-0.5,-228L0.5,-228L1.3,46Z', class: 'ln blue hand' }, gs);
        el('circle', { cy: 36, r: 3.6, class: 'ln blue hand' }, gs);
        el('circle', { r: 2.6, class: 'ln blue hand' }, gs);
    }

    /* ---------------- parts: name, maths, live values, proofs ---------------- */
    const v = (s) => '<i>' + s + '</i>';
    const num = (s) => '<span class="n">' + s + '</span>';
    const theta = (sub) => 'θ<sub>' + sub + '</sub>';
    const deg180 = (a) => signed(mod(a + 180, 360) - 180, 2) + '°';
    const angleRow = (id) => (p) => deg180(p.ang[id]);
    const uRow = (id) => (p) => fmtInt(mod(PER[id] * p.n, REV)) + ' u';
    const dialRow = (id) => (p) => fmtInt(p.dialU[id]) + ' u';
    const turns = (u, d) => (u / REV).toFixed(d == null ? 2 : d) + ' turns';
    const clock = (sec) => { const t = mod(sec, 43200); return (Math.floor(t / 3600) || 12) + ':' + String(Math.floor(t % 3600 / 60)).padStart(2, '0') + ':' + String(Math.floor(t % 60)).padStart(2, '0'); };
    const slipRow = (p) => { const m = Math.round(p.slipH / W.HOUR / W.MINUTE_BEATS); return fmtInt(p.slipH) + ' u = ' + Math.floor(m / 60) + ' h ' + String(m % 60).padStart(2, '0') + ' min ahead of the train'; };
    const hms = (sec) => { const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60); return h + ' h ' + String(m).padStart(2, '0') + ' min'; };
    const CROWN = ['screwed down', 'unscrewed: winding', 'pulled out: setting, seconds stopped'];
    const PHASE = { locked: 'locked: tooth resting on a pallet', held: 'locked, and the balance is held by the stop spring', unlock: 'unlocking: the stone slides out, the wheel recoils a hair', impulse: 'impulse: tooth and stone push each other along', drop: 'drop: the next tooth lands on the other stone', stopped: 'stopped: no torque on the wheel' };
    const distRow = (label, m, a, b) => [label, () => m + ' × (' + a + ' + ' + b + ') / 2 = ' + f(m * (a + b) / 2)];
    const phiTxt = W.phiMaxDeg.toFixed(1), rotorRatio = W.ROTOR_DEN / W.ROTOR_NUM;

    const PARTS = [
        { id: 'rotor', name: 'Oscillating weight (rotor)', spec: 'monobloc · ball bearing · pinion of ' + K.rotorPinion, colour: 'steel',
            role: 'A half-disc that hangs toward the ground from a ball bearing at the centre of the movement. Every movement of the wrist makes it swing, and its pinion passes each swing, in either direction, to the reversing wheels.',
            basis: 'From Rolex: self-winding in both directions by a rotor, monobloc on a ball bearing in the 32xx. Assumed here: a walking wrist swings it ±90° every ' + W.WEAR.period + ' s, and the reduction of ' + rotorRatio + ' : 1.',
            tip: num('1323·') + theta('arbor') + num(' = −8·|') + theta('rotor') + num('|'),
            math: [num('1323·') + theta('arbor') + num(' = −8·|') + theta('rotor') + num('|') + '<small>165⅜ turns of the rotor wind the barrel arbor one turn, whichever way it swings.</small>', num('27 turns = 1 hour of running,  648 turns = 1 day'), 'travel ≤ travel + |' + v('r') + '|<small>Rotor travel only ever adds up. No movement of the wrist can unwind the watch.</small>'],
            live: [['Angle from hanging down', (p) => deg180(p.ang.rotor)], ['Swinging', (p) => p.rotorDir === 0 ? 'at rest: put the watch on the wrist' : p.rotorDir > 0 ? 'clockwise' : 'anticlockwise'], ['Travelled since page opened', (p, s) => turns(s.travel, 1)], ['Worth', (p, s) => hms(s.travel / REV / 27 * 3600) + ' of running']],
            proofs: ['rotor_winds_both_ways', 'swing', 'rotor_never_unwinds', 'rotor_turns_per_hour'] },
        { id: 'reversers', name: 'Reversing wheels', spec: '2 × ' + K.reverserTeeth + ' teeth · pinions of ' + K.reverserPinion + ' · one-way clutches', colour: 'steel',
            role: 'Two identical wheels in mesh with each other, so they always turn opposite ways. Inside each, a click couples the wheel to its pinion in one direction only. Whichever wheel is turning the driving way carries the load while the other runs free, so the two pinions always turn the same way.',
            basis: 'From Rolex: two reversing wheels (one part number, used twice) with clicks, driven by the rotor’s pinion. How the two mesh is the standard arrangement and is inferred. Tooth counts reconstructed.',
            tip: 'out = max(0, u₁) + max(0, u₂)',
            math: [num('20·') + theta('rotor') + num(' + 60·') + v('u') + '₁' + num(' = 0') + ',  ' + v('u') + '₂ = −' + v('u') + '₁', 'out = max(' + num('0') + ', ' + v('u') + '₁) + max(' + num('0') + ', ' + v('u') + '₂)', num('3·') + 'out = |' + theta('rotor') + '|<small>Exactly one clutch is engaged at a time, and the output is never negative.</small>'],
            live: [['Wheel 1, turned by the rotor', angleRow('reverser1')], ['Wheel 2, turned by wheel 1', angleRow('reverser2')], ['Carrying the load', (p) => p.rotorDir === 0 ? 'neither: the rotor is at rest' : p.rotorDir > 0 ? 'wheel 2; wheel 1 runs free' : 'wheel 1; wheel 2 runs free'], ['Both pinions', angleRow('reverserPinion')]],
            proofs: ['oneWay', 'reverserOut', 'one_reverser_drives', 'reversers_rectify'] },
        { id: 'reduction', name: 'Intermediate wheel and driving wheel', spec: K.intermediateTeeth + ' teeth · ' + K.intermediatePinion + ' leaves,  ' + K.drivingTeeth + ' teeth · ' + K.drivingPinion + ' leaves', colour: 'brass',
            role: 'Two reduction wheels between the reversing wheels and the ratchet wheel. They trade the rotor’s long, weak travel for a short, strong turn of the barrel arbor. When the crown winds the watch they are turned from the ratchet wheel instead, and the reversing-wheel clutches let them run without moving the rotor.',
            basis: 'Rolex part names: intermediate wheel (520, new in the 32xx) and driving wheel for ratchet wheel (510). Tooth counts reconstructed.',
            tip: num('8·') + 'out' + num(' = −441·') + theta('arbor'),
            math: [num('12·') + 'out' + num(' + 36·') + theta('i') + num(' = 0') + ',  ' + num('12·') + theta('i') + num(' + 36·') + theta('d') + num(' = 0') + ',  ' + num('16·') + theta('d') + num(' + 98·') + theta('arbor') + num(' = 0'), num('8·') + 'out' + num(' = −441·') + theta('arbor') + '<small>3 × 3 × 6⅛ = 55⅛ to one, delivered in the tightening direction.</small>'],
            live: [['Intermediate wheel', angleRow('inter')], ['Driving wheel', angleRow('driving')], ['Turned by', (p, s, x) => x.winding ? 'the ratchet wheel (crown winding)' : p.rotorDir !== 0 ? 'the reversing wheels (rotor)' : 'nothing: at rest']],
            proofs: ['reduction_train', 'rotor_winds_both_ways'] },
        { id: 'crown', name: 'Crown and winding stem', spec: 'screw-down crown · three positions', colour: 'steel',
            role: 'The only control. Screwed down, it seals the case and does nothing. Unscrewed, turning it clockwise winds the mainspring. Pulled out one notch, it stops the seconds hand and turns the hands.',
            basis: 'From Rolex’s user guide for the Oyster Perpetual: position 0 screwed down; position 1 manual winding, clockwise only; position 2 time setting with the seconds hand stopped.',
            tip: 'position ∈ {screwed, winding, setting}',
            math: ['winding-pinion turn = max(' + num('0') + ', ' + v('c') + ') in <span class="n">winding</span>, ' + num('0') + ' otherwise', 'setting-wheel turn = ' + v('c') + ' in <span class="n">setting</span>, ' + num('0') + ' otherwise<small>' + v('c') + ' is how far the crown is turned, clockwise positive as you face it.</small>'],
            live: [['Position', (p) => CROWN[p.crown]], ['Turned clockwise to wind', (p, s) => turns(s.crownCW, 1)], ['Turned to set the hands', (p, s) => turns(K.cannonPinion * s.slipCum, 2)], ['Stem angle', (p) => deg180(p.ang.stem)]],
            proofs: ['Crown', 'windingPinionTurn', 'winds_only_in_winding_position', 'settingPinionTurn', 'sets_only_when_pulled'] },
        { id: 'clutch', name: 'Winding pinion and sliding pinion', spec: 'saw-tooth (Breguet) clutch on the stem', colour: 'steel',
            role: 'Both sit on the stem. The sliding pinion turns with the stem and can slide along it; the winding pinion spins freely on it. Saw-shaped teeth on their facing ends carry a clockwise turn across and click over each other anticlockwise. Pulling the crown slides the sliding pinion away from the winding pinion and into the first setting wheel.',
            basis: 'Rolex part names: winding pinion (204), sliding pinion (205). The saw-tooth clutch is the standard construction and fits the user guide: winding is clockwise only.',
            tip: 'breguet(c) = max(0, c)',
            math: ['breguet(' + v('c') + ') = max(' + num('0') + ', ' + v('c') + ')', v('c') + num(' ≥ 0') + ' ⟹ breguet(' + v('c') + ') = ' + v('c') + ',   ' + v('c') + num(' ≤ 0') + ' ⟹ breguet(' + v('c') + ') = ' + num('0') + '<small>Clockwise it carries everything, anticlockwise nothing.</small>'],
            live: [['Sliding pinion is against', (p) => p.crown === 2 ? 'the first setting wheel' : 'the winding pinion'], ['Sliding pinion', (p) => deg180(p.ang.stem)], ['Winding pinion', (p, s, x) => deg180(x.windingPinion)]],
            proofs: ['breguet', 'breguet_carries', 'breguet_slips', 'backwards_winds_nothing'] },
        { id: 'crownWheels', name: 'Crown wheel and intermediate crown wheel', spec: K.crownWheelTeeth + ' teeth,  ' + K.intermediateCrownTeeth + ' teeth on a rocking yoke', colour: 'steel',
            role: 'The crown wheel turns the stem’s motion through a right angle. The intermediate crown wheel passes it on to the ratchet wheel. It sits on a yoke: winding by hand pulls it into the ratchet wheel, and when the rotor turns the ratchet wheel instead, the teeth push it out again, so the crown is not dragged round.',
            basis: 'Rolex part names: crown wheel (210), intermediate crown wheel (213) on the yoke for sliding gear (217). Tooth counts reconstructed; about 40 turns for a full wind is the commonly quoted figure, not a Rolex one.',
            tip: num('2·') + theta('pinion') + num(' = −7·') + theta('arbor'),
            math: [num('28·') + v('p') + num(' + 36·') + v('k') + num(' = 0') + ',  ' + num('36·') + v('k') + num(' + 30·') + v('j') + num(' = 0') + ',  ' + num('30·') + v('j') + num(' + 98·') + v('a') + num(' = 0'), num('2·') + v('p') + num(' = −7·') + v('a') + '<small>Both wheels are idlers. 3½ turns of the crown turn the arbor once; 40 turns fill a run-down spring.</small>'],
            live: [['Crown wheel', (p, s, x) => deg180(x.crownWheel)], ['Intermediate crown wheel', (p, s, x) => deg180(x.interCrown)], ['Yoke', (p, s, x) => x.winding ? 'pulled into the ratchet wheel' : 'rocked clear of the ratchet wheel']],
            proofs: ['winding_works', 'forty_turns_fill_the_spring'] },
        { id: 'ratchet', name: 'Ratchet wheel and click', spec: K.ratchetTeeth + ' teeth · one sprung click', colour: 'steel',
            role: 'Fixed to the barrel arbor: turning it winds the mainspring from the inside. Both winding trains end here. The click is a sprung pawl that lets it turn the winding way only, so the spring cannot escape backwards through either of them.',
            basis: 'Rolex part names: ratchet wheel (305), click (300), click spring (301). Tooth count reconstructed.',
            tip: 'teeth ≤ foldl click teeth twists',
            math: ['click(' + v('t') + ', wind) = ' + v('t') + num(' + 1'), 'click(' + v('t') + ', back) = ' + v('t'), v('t') + ' ≤ foldl click ' + v('t') + ' twists<small>Whatever is done to it, the tooth count never goes down. One tooth is 1/98 turn = 172 800 u.</small>'],
            live: [['Turned since page opened', (p, s) => turns(s.arborF)], ['of which by the crown', (p, s) => turns(s.handF)], ['Arbor angle', (p) => deg180(p.ang.ratchet)], ['Click', (p, s, x) => x.clickUp ? 'riding over a tooth' : 'seated between two teeth']],
            proofs: ['Twist', 'click', 'click_never_unwinds', 'ratchet_step'] },
        { id: 'mainspring', name: 'Mainspring and slipping bridle', spec: 'holds ' + K.reserveHours + ' h · 11 3/7 turns', colour: 'blue',
            role: 'The energy store. Its inner end hooks onto the arbor. Its outer end is not fixed: a sprung bridle presses it against the barrel wall and grips by friction. Winding tightens the spring until it is full, and from then on the bridle slips round the wall. That is why a self-winding watch cannot be overwound.',
            basis: 'From Rolex: about 70 hours. A slipping bridle is what every self-winding watch uses; Rolex does not describe its own. The number of turns follows from the estimated barrel ratio.',
            tip: 'stored′ = min(cap, stored + w)',
            math: ['stored = ' + theta('barrel') + ' − ' + theta('arbor'), 'stored′ = min(cap, stored + ' + v('w') + ')<small>Winding ' + v('w') + ' into the spring. Past full, the rest slips.</small>', 'each beat spends ' + num(DRAIN + ' u') + ';  cap = ' + num('70 h × 28 800 × 96 u')],
            live: [['Stored', (p) => p.storedTurns.toFixed(3) + ' turns'], ['Stored, exact', (p) => fmtInt(p.storedU) + ' u'], ['Runs for another', (p) => hms(p.storedU / DRAIN / BPS)], ['Slipped past the bridle', (p, s) => turns(s.slipped)], ['State', (p) => p.storedU >= W.FULL - DRAIN ? 'full: further winding slips' : p.held ? 'held by the stop spring' : p.powered ? 'running' : (p.storedU >= DRAIN ? 'starting' : 'run down: wind it')]],
            proofs: ['stored', 'stored_bookkeeping', 'bridle', 'bridle_never_overwinds', 'bridle_keeps_what_fits', 'bridle_slips_when_full', 'bridle_never_loses', 'spring_turns', 'wind', 'wind_keeps_time'] },
        { id: 'barrel', name: 'Barrel', spec: K.barrelTeeth + ' teeth', colour: 'brass',
            role: 'A toothed drum around the mainspring, and the first wheel of the watch. It drives two pinions at once: the great wheel’s, which feeds the going train, and the minute pinion at the centre, which carries the minute hand.',
            basis: 'The ratio 98 : 16 is an estimate published by SJX, not a Rolex figure. From Rolex: in the 32xx the barrel walls are half as thick, which makes room for a longer spring.',
            tip: theta('barrel') + ' = −96·n u',
            math: [theta('barrel') + '(' + v('n') + ') = ' + num('−96·') + v('n') + num(' u'), num('98·') + theta('barrel') + num(' + 16·') + theta('centre') + num(' = 0') + '<small>The minute pinion makes 6⅛ turns for each turn of the barrel: one barrel turn lasts 6 h 7½ min.</small>'],
            live: [['Angle now', angleRow('barrel')], ['θ(n) mod one turn', uRow('barrel')], ['Rate', () => '1 turn in 6 h 7½ min, anticlockwise']],
            proofs: ['Meshed', 'barrel_drives_centre', 'power_reserve', 'barrel_reaches_both', 'full_wind_runs_70_hours', 'runs_while_wound', 'stops_when_run_down'] },
        { id: 'great', name: 'Great wheel', spec: K.greatWheelTeeth + ' teeth · ' + K.greatPinion + ' leaves', colour: 'brass',
            role: 'Rolex’s name for what older watches call the centre wheel. Here it is off-centre, because the centre is taken by the second wheel. It turns once an hour and drives the third wheel.',
            basis: 'Rolex’s technical information for calibre 3135: great wheel (330), off-centre. Tooth counts reconstructed.',
            tip: theta('great') + ' = +588·n u',
            math: [theta('great') + '(' + v('n') + ') = ' + num('+588·') + v('n') + num(' u'), theta('great') + ' = ' + theta('centre') + '<small>The barrel drives both through 16-leaf pinions. They never touch, yet they turn exactly together.</small>'],
            live: [['Angle now', angleRow('great')], ['θ(n) mod one turn', uRow('great')], ['Rate', () => '1 turn per hour, clockwise']],
            proofs: ['going_train', 'great_wheel_keeps_pace'] },
        { id: 'third', name: 'Third wheel', spec: K.thirdWheelTeeth + ' teeth · ' + K.thirdPinion + ' leaves', colour: 'brass',
            role: 'The intermediate wheel of the train. It steps the speed up between the great wheel and the second wheel, and reaches in to the pinion at the centre of the movement.',
            basis: 'Rolex part name: third wheel (340). Tooth counts reconstructed.',
            tip: theta('third') + ' = −4704·n u',
            math: [theta('third') + '(' + v('n') + ') = ' + num('−4704·') + v('n') + num(' u'), num('80·') + theta('great') + num(' + 10·') + theta('third') + num(' = 0 ⟹ ') + theta('third') + num(' = −8·') + theta('great')],
            live: [['Angle now', angleRow('third')], ['θ(n) mod one turn', uRow('third')], ['Rate', () => '8 turns per hour, anticlockwise']],
            proofs: ['Meshed', 'going_train'] },
        { id: 'second', name: 'Second wheel', spec: K.secondWheelTeeth + ' teeth · ' + K.secondPinion + ' leaves · carries the seconds hand', colour: 'brass',
            role: 'Rolex’s name for the seconds (fourth) wheel. It sits at the centre of the movement and turns once a minute. Its long arbor runs up through the hollow minute pinion and carries the seconds hand directly: no extra pinion, no friction spring.',
            basis: 'Rolex’s technical information for calibre 3135: second wheel (360) at the centre, its pivot running in the shank of the minute pinion. Tooth counts reconstructed.',
            tip: theta('second') + ' = +35 280·n u',
            math: [theta('second') + '(' + v('n') + ') = ' + num('+35 280·') + v('n') + num(' u = 0.75°·') + v('n'), theta('second') + num(' = 60·') + theta('centre') + '<small>On different branches from the barrel, and still exactly 60 to 1 in the same direction.</small>'],
            live: [['Angle now', angleRow('second')], ['θ(n) mod one turn', uRow('second')], ['Rate', () => '1 turn per minute, clockwise']],
            proofs: ['second_wheel_is_seconds', 'seconds_hand'] },
        { id: 'escape', name: 'Escape wheel', spec: K.escapeTeeth + ' teeth · ' + K.escapePinion + ' leaves · nickel-phosphorus', colour: 'nip',
            role: 'The last wheel of the train. The pallets hold it still and let it through half a tooth at each beat. In the Chronergy escapement it is a skeleton cut from nickel-phosphorus, which a magnet cannot disturb, and each tooth ends in a broad sloping face that does much of the pushing.',
            basis: 'From Rolex: Chronergy escapement in nickel-phosphorus, about 15% more efficient. From Rolex’s patent EP 2 336 832: 20 teeth, with impulse planes on tooth and pallet. The tooth shape drawn is schematic.',
            tip: theta('escape') + ' = −423 360·n u = −9°·n',
            math: [theta('escape') + '(' + v('n') + ') = ' + num('−423 360·') + v('n') + num(' u = −9°·') + v('n'), 'steps after ' + v('n') + ' beats = ' + v('n') + '<small>20 teeth, so 40 half-teeth per turn. A tooth stands at the entry pallet on even steps and at the exit pallet on odd steps, never both.</small>'],
            live: [['Angle now', angleRow('escape')], ['Step, n mod 40', (p) => String(mod(p.n, 40))], ['Held by', (p) => p.lockedOnEntry ? 'entry pallet' : 'exit pallet'], ['Rate', () => '12 turns per minute, anticlockwise']],
            proofs: ['escape_step', 'Esc.beats_count', 'toothAtEntry', 'toothAtExit', 'exactly_one_pallet'] },
        { id: 'fork', name: 'Pallet fork', spec: 'two thin ruby pallets · swings ±' + phiTxt + '°', colour: 'nip',
            role: 'A lever with a ruby pallet at each side and a slot at its tail. The balance’s impulse pin flicks the slot across at each beat. One stone lifts out and releases a tooth, which pushes first on the stone’s face and then with its own, before the other stone catches the next tooth. In the Chronergy the stones are half the usual thickness and the fork is bent, so escape wheel, fork and balance are not in line.',
            basis: 'From Rolex’s patent: pallets about half as wide as usual and a balance-to-fork lift ratio near 4.5. The 53° lift angle is the figure quoted for timing machines and is not confirmed by Rolex.',
            tip: 'φ = clamp(pin position, ±' + phiTxt + '°)',
            math: ['φ(θ) = −atan( ' + v('r') + '·sin θ / (' + v('d') + ' − ' + v('r') + '·cos θ) ) for |θ| ≤ ' + num(W.thetaLdeg + '°'), 'φ = ' + num('∓' + phiTxt + '°') + ' for |θ| ≥ ' + num(W.thetaLdeg + '°') + '<small>Pin in slot, then a banking. ' + v('r') + ' = ' + E.rp.toFixed(2) + ' is the impulse-pin radius, ' + v('d') + ' = ' + E.Dfb + ' the fork-to-balance distance. In Lean: forkPos L θ = max(−L, min(L, θ)).</small>'],
            live: [['Fork angle φ', (p) => signed(p.phi, 2) + '°'], ['Stone in the wheel', (p) => p.phi > 0 ? 'entry' : 'exit'], ['Now', (p) => PHASE[p.phase]]],
            proofs: ['Esc', 'Esc.Locked', 'Esc.beat', 'Esc.beat_locked', 'Esc.fork_period', 'forkPos', 'fork_follows_pin', 'fork_rests_on_banking', 'fork_bounded'] },
        { id: 'balance', name: 'Balance wheel and Microstella nuts', spec: '4 Hz · swings ±' + W.AMP + '° · four gold nuts', colour: 'brass',
            role: 'The timekeeper: a rim with inertia that swings back and forth on the hairspring. Every pass through the centre is one beat. Nothing touches the hairspring to regulate it. Instead the watchmaker turns four gold nuts on the rim: inward makes the balance easier to turn and the watch faster.',
            basis: 'From Rolex: 28 800 beats per hour, a variable-inertia balance regulated by gold Microstella nuts, −2/+2 seconds a day after casing. The ' + W.AMP + '° amplitude is a typical figure for a fully wound watch.',
            tip: 'I·θ̈ = −k·θ, θ(t) = ' + W.AMP + '°·sin(2π·4·t)',
            math: [v('I') + '·θ̈ = −' + v('k') + '·θ', 'θ(' + v('t') + ') = ' + num(W.AMP + '°') + '·sin(2π·' + num('4') + '·' + v('t') + ')', v('I') + '·ω² = ' + v('k') + '<small>The rate is set by inertia and stiffness alone.</small>', v('I') + '′ &lt; ' + v('I') + '  ⟹  ω′² &gt; ω²<small>Nuts turned in: less inertia, so the watch gains.</small>', 'd/d' + v('t') + ' (½' + v('I') + 'ω² + ½' + v('k') + 'θ²) = ' + num('0') + '<small>Two beats per swing, 8 per second, 28 800 per hour.</small>'],
            live: [['Angle θ', (p) => signed(p.theta, 1) + '°'], ['Amplitude', (p) => p.amp.toFixed(0) + '°'], ['Impulse pin', (p) => Math.abs(p.theta) < W.thetaLdeg ? 'in the fork slot' : 'clear of the fork (free swing)'], ['Beats completed, n', (p) => fmtInt(p.n)], ['Stop spring', (p) => p.held ? 'on the rim: balance held' : 'clear']],
            proofs: ['Oscillates', 'rate_set_by_inertia', 'microstella_inward_gains', 'energy_conserved', 'beats_per_hour', 'two_seconds_a_day'] },
        { id: 'hairspring', name: 'Parachrom hairspring', spec: 'niobium-zirconium alloy · ' + HAIR.turns + ' coils', colour: 'blue',
            role: 'A fine spiral fixed to the balance staff at its centre and to the balance bridge at its outer end. Twist it and it pushes back in proportion, which is what makes a wide swing take the same time as a narrow one. Rolex makes it from a niobium-zirconium alloy that magnets do not affect, and bends its last coil up and inward (the overcoil) so that it opens and closes evenly.',
            basis: 'From Rolex: blue Parachrom hairspring, paramagnetic, with a Rolex overcoil. The overcoil is not drawn: the spiral here is flat, and the coil count is for the drawing.',
            tip: 'τ = −k·θ',
            math: ['τ = −' + v('k') + '·θ', v('I') + '·(' + v('c') + 'α) = −' + v('k') + '·(' + v('c') + 'θ) for every ' + v('c') + '<small>Isochronism: scale a valid swing by any factor and it is still valid, with the same timing.</small>'],
            live: [['Twist θ', (p) => signed(p.theta, 1) + '°'], ['Restoring torque', (p) => signed(-p.theta * DEG, 3) + ' × k'], ['Coils right now', (p) => (HAIR.turns - p.theta / 360).toFixed(3)]],
            proofs: ['Oscillates', 'isochronous'] },
        { id: 'stop', name: 'Stop-seconds spring', spec: 'steel blade worked by the setting lever', colour: 'steel',
            role: 'Pulling the crown swings the setting lever, and a pin on it lets this blade down onto the rim of the balance. The balance stops, so the train and the seconds hand stop with it. Push the crown in and the balance is released from wherever it was held and starts by itself.',
            basis: 'Rolex’s technical information for calibre 3135: spring for balance stop (245), moved by a pin on the setting lever. That it bears on the rim is inferred from the name. Its shape here is schematic.',
            tip: 'crown = setting ⟹ tick(s) = s',
            math: ['tick(' + v('s') + ') = ' + v('s') + ' while the crown is out', 'tick<sup>' + v('k') + '</sup>(' + v('s') + ') = ' + v('s') + ' for every ' + v('k') + '<small>No beats are counted and no mainspring is spent, however long it is held.</small>'],
            live: [['Blade', (p) => p.held ? 'on the rim: balance held' : 'clear of the rim'], ['Balance held at', (p) => p.held ? signed(p.theta, 1) + '°' : 'not held'], ['Beats counted, n', (p) => fmtInt(p.n)]],
            proofs: ['State', 'tick', 'stop_seconds', 'seconds_hand_held'] },
        { id: 'minutePinion', name: 'Minute pinion', spec: K.minutePinion + ' leaves · hollow', colour: 'steel',
            role: 'A hollow pinion at the centre of the dial side, turned once an hour by the barrel. It carries the cannon pinion and so the minute hand. The second wheel’s arbor passes through it.',
            basis: 'Rolex’s technical information for calibre 3135: minute pinion with cannon pinion (335), under its own bridge. What drives it is not stated; the barrel is the natural candidate and is assumed here.',
            tip: theta('centre') + ' = +588·n u',
            math: [theta('centre') + '(' + v('n') + ') = ' + num('+588·') + v('n') + num(' u'), theta('centre') + '(' + v('n') + num(' + 28 800) = ') + theta('centre') + '(' + v('n') + ') + ' + num('1 turn') + '<small>28 800 beats is one hour.</small>'],
            live: [['Angle now', angleRow('centre')], ['θ(n) mod one turn', uRow('centre')], ['Rate', () => '1 turn per hour, clockwise']],
            proofs: ['barrel_drives_centre', 'great_wheel_keeps_pace', 'minute_hand'] },
        { id: 'cannon', name: 'Cannon pinion', spec: K.cannonPinion + ' leaves · friction clutch', colour: 'steel',
            role: 'A tube pressed friction-tight onto the minute pinion. It carries the minute hand and drives the minute wheel. In running it turns with the minute pinion. Turn the pulled-out crown and it slips instead, which is how the hands are set without disturbing the train.',
            basis: 'Rolex part name: cannon pinion (270), a friction fit on the minute pinion. Tooth count reconstructed.',
            tip: theta('cannon') + ' = 588·n + 12·s u',
            math: [theta('cannon') + ' = ' + theta('centre') + num(' + 12·') + v('s') + ' = ' + num('588·') + v('n') + num(' + 12·') + v('s') + num(' u') + '<small>' + v('s') + ' is how far the hands have been slipped, in u of hour-hand travel. Setting changes ' + v('s') + ' and nothing else.</small>', num('12·') + theta('cannon') + num(' + 36·') + theta('minute wheel') + num(' = 0') + '<small>The mesh holds for every ' + v('s') + '.</small>', 'for every ' + v('h') + ' there is an ' + v('s') + ' with ' + theta('hour') + ' = ' + v('h') + '<small>Any time can be set.</small>'],
            live: [['Angle now', angleRow('cannon')], ['θ mod one turn', dialRow('cannon')], ['Slipped on the minute pinion, s', slipRow], ['Rate', () => '1 turn per hour, clockwise']],
            proofs: ['cannonSet', 'unset_is_original', 'set_slips_clutch', 'set_keeps_mesh', 'set_reaches_any_time', 'motion_works'] },
        { id: 'minuteWheel', name: 'Minute wheel', spec: K.minuteWheelTeeth + ' teeth · ' + K.minuteWheelPinion + ' leaves', colour: 'brass',
            role: 'The idler of the motion works. Its wheel takes the motion from the cannon pinion and its pinion passes it to the hour wheel, slowing it down by 3 and then by 4. With the crown pulled out, the second setting wheel meshes with it too and turns it directly.',
            basis: 'Rolex part name: minute wheel (260). Tooth counts reconstructed; only the overall 12 : 1 is fixed.',
            tip: theta('minute wheel') + ' = −196·n − 4·s u',
            math: [theta('minute wheel') + ' = ' + num('−196·') + v('n') + num(' − 4·') + v('s') + num(' u'), theta('cannon') + num(' = −3·') + theta('minute wheel') + ',  ' + theta('minute wheel') + num(' = −4·') + theta('hour')],
            live: [['Angle now', angleRow('minuteWheel')], ['θ mod one turn', dialRow('minuteWheel')], ['Rate', () => '1 turn in 3 h, anticlockwise']],
            proofs: ['motion_works', 'set_keeps_mesh'] },
        { id: 'hourWheel', name: 'Hour wheel', spec: K.hourWheelTeeth + ' teeth', colour: 'brass',
            role: 'Rides loosely on the cannon pinion and carries the hour hand. Two meshes bring it back to the same direction as the minute hand at one twelfth of the speed, so the two hands can never be set out of step with each other.',
            basis: 'Rolex part name: hour wheel (280). Tooth count reconstructed.',
            tip: theta('hour') + ' = 49·n + s u',
            math: [theta('hour') + ' = ' + num('49·') + v('n') + ' + ' + v('s') + num(' u'), theta('cannon') + num(' = 12·') + theta('hour') + '<small>3 × 4 = 12, and two reversals cancel.</small>'],
            live: [['Angle now', angleRow('hour')], ['θ mod one turn', dialRow('hour')], ['Rate', () => '1 turn in 12 h, clockwise']],
            proofs: ['motion_works', 'hands_stay_in_step', 'hour_hand', 'coaxial_hour_wheel'] },
        { id: 'setting', name: 'Setting wheels, setting lever and yokes', spec: '2 × ' + K.settingWheelTeeth + ' teeth', colour: 'brass',
            role: 'Pulling the crown swings the setting lever. One yoke slides the sliding pinion into the first setting wheel, and another rocks the second setting wheel into the minute wheel. Now the crown turns the hands: one turn of the crown is one turn of the minute hand. Pushed back, the setting wheels swing clear and stand still while the watch runs.',
            basis: 'Rolex’s technical information for calibre 3135: setting lever (220), yoke for sliding pinion (240), two setting wheels (250) on their own yoke (266). Levers are drawn schematically. Tooth counts reconstructed.',
            tip: num('12·') + v('s') + ' = ' + v('c'),
            math: [num('12·') + v('p') + num(' + 16·') + v('w') + '₁' + num(' = 0') + ',  ' + v('w') + '₂ = −' + v('w') + '₁,  ' + num('16·') + v('w') + '₂' + num(' + 36·') + v('m') + num(' = 0'), theta('cannon') + ' = ' + v('p') + '<small>12 teeth at each end of the chain: the minute hand turns exactly with the crown.</small>', num('12·') + v('s') + ' = ' + v('c') + '<small>Turning the crown by ' + v('c') + ' slips the hands by ' + v('s') + ' u of hour-hand travel.</small>'],
            live: [['Second setting wheel', (p) => p.crown === 2 ? 'in mesh with the minute wheel' : 'rocked clear of the minute wheel'], ['First setting wheel', (p, s, x) => deg180(x.setting1)], ['Second setting wheel', (p, s, x) => deg180(x.setting2)], ['Crown turned to set', (p, s) => turns(K.cannonPinion * s.slipCum, 2)]],
            proofs: ['setting_train', 'crown_sets_hands'] },
        { id: 'hands', name: 'Hands', spec: 'hour · minute · centre seconds', colour: 'blue',
            role: 'Three hands on one centre: on the hour wheel, the cannon pinion and the second wheel. Hour and minute hands are set together through the cannon-pinion clutch. The seconds hand is fixed to the train, so it cannot be turned, only stopped: you pull the crown when it reads what you want.',
            basis: 'From Rolex: centre hour, minute and seconds hands, stop-seconds for precise time setting.',
            tip: 'seconds = 35 280·n, minutes = 588·n + 12·s, hours = 49·n + s u',
            math: ['seconds hand = ' + theta('second') + ' = ' + num('35 280·') + v('n') + num(' u') + '<small>one turn per 480 beats; cannot be turned, but any reading comes round within 480 beats</small>', 'minute hand = ' + theta('cannon') + ' = ' + num('588·') + v('n') + num(' + 12·') + v('s') + num(' u') + '<small>one turn per 28 800 beats</small>', 'hour hand = ' + theta('hour') + ' = ' + num('49·') + v('n') + ' + ' + v('s') + num(' u') + '<small>one turn per 345 600 beats</small>'],
            live: [['Time shown', (p, s, x) => x.time], ['Hour hand', (p) => p.ang.hour.toFixed(3) + '°'], ['Minute hand', (p) => p.ang.cannon.toFixed(2) + '°'], ['Seconds hand', (p) => p.ang.second.toFixed(2) + '°'], ['Hands slipped, s', slipRow]],
            proofs: ['hands_stay_in_step', 'running_keeps_setting', 'seconds_by_running', 'seconds_hand_held', 'escapeWheel', 'positions_mesh', 'positions_forced', 'seconds_hand', 'minute_hand', 'hour_hand'] },
        { id: 'plate', name: 'Mainplate and bridges', spec: 'frame · 31 jewels', colour: 'muted',
            role: 'The frame that holds every pivot at a fixed distance from its neighbours. Gears only obey the mesh law if their centres are the right distance apart, and five parts share the centre of this movement, so several distances have to agree at once.',
            basis: '31 jewels is the count given by third-party references; where each one sits is not published. The layout drawn is a schematic that respects every centre distance. It is not a survey of the real plate.',
            tip: 'centre distance = m·(a + b) / 2',
            math: ['centre distance = ' + v('m') + '·(' + v('a') + ' + ' + v('b') + ') / 2<small>' + v('m') + ' is the module (tooth size), ' + v('a') + ' and ' + v('b') + ' the tooth counts.</small>', v('m') + '₁·(12 + 36) = ' + v('m') + '₂·(10 + 40)  ⟺  24·' + v('m') + '₁ = 25·' + v('m') + '₂<small>The hour wheel shares a centre with the cannon pinion, so the two dial-side meshes need modules in the ratio 25 : 24. Here 2.5 and 2.4.</small>', v('m') + '·(98 + 16) = ' + v('m') + '·(98 + 16)<small>The great wheel’s pivot and the centre are the same distance from the barrel.</small>'],
            live: [distRow('Barrel to centre', W.M.barrel, K.barrelTeeth, K.minutePinion), distRow('Barrel to great wheel', W.M.barrel, K.barrelTeeth, K.greatPinion), distRow('Great wheel to third', W.M.great, K.greatWheelTeeth, K.thirdPinion), distRow('Third to centre', W.M.third, K.thirdWheelTeeth, K.secondPinion), distRow('Centre to escape', W.M.second, K.secondWheelTeeth, K.escapePinion), distRow('Cannon to minute wheel', W.M.cannon, K.cannonPinion, K.minuteWheelTeeth), distRow('Minute wheel to hour wheel', W.M.minute, K.minuteWheelPinion, K.hourWheelTeeth)],
            proofs: ['Meshed.unique', 'Meshed.reverses', 'Meshed.symm', 'Meshed.add', 'coaxial_hour_wheel', 'barrel_reaches_both'] },
    ];
    const BY_ID = Object.fromEntries(PARTS.map((p) => [p.id, p]));

    /* Part numbers. Rolex numbers a part as calibre-position. `true` = a number listed for calibre 3230 itself (some are shared
       with the 3235). `false` = the same part's number in Rolex's document for the predecessor, calibre 3135: it shows where
       the part sits in Rolex's numbering, and it is NOT the number to order a 3230 part by. */
    const PN = {
        rotor: [['3235-570', 'oscillating weight', true], ['3135-550', 'pinion for oscillating weight', false]],
        reversers: [['3135-540', 'reversing wheel (two used)', false]],
        reduction: [['3230-520', 'intermediate wheel', true], ['3135-510', 'driving wheel for ratchet wheel', false]],
        crown: [['3230-201', 'winding stem', true]],
        clutch: [['3230-204', 'winding pinion', true], ['3230-205', 'sliding pinion', true]],
        crownWheels: [['3230-210', 'crown wheel', true], ['3135-213', 'intermediate crown wheel', false], ['3135-217', 'yoke for sliding gear', false]],
        ratchet: [['3135-305', 'ratchet wheel', false], ['3135-300', 'click', false], ['3135-301', 'click spring', false]],
        mainspring: [['3235-311', 'mainspring', true]],
        barrel: [['3135-310', 'barrel', false]],
        great: [['3135-330', 'great wheel', false]],
        third: [['3135-340', 'third wheel', false]],
        second: [['3135-360', 'second wheel', false]],
        escape: [['3135-410', 'escape wheel', false]],
        fork: [['3135-421', 'pallet fork', false]],
        balance: [['3135-432', 'balance', false]],
        stop: [['3135-245', 'spring for balance stop', false]],
        minutePinion: [['3135-335', 'minute pinion with cannon pinion', false]],
        cannon: [['3135-270', 'cannon pinion', false]],
        minuteWheel: [['3135-260', 'minute wheel', false]],
        hourWheel: [['3135-280', 'hour wheel', false]],
        setting: [['3230-250', 'setting wheel', true], ['3230-249', 'setting wheel core', true], ['3135-220', 'setting lever', false], ['3135-230', 'setting lever jumper', false], ['3135-240', 'yoke for sliding pinion', false], ['3135-266', 'yoke for setting wheel', false]],
    };
    // short form for the list: the 3230 numbers if there are any, otherwise the predecessor's, marked as such
    function pnShort(id) {
        const all = PN[id] || [], own = all.filter((r) => r[2]);
        if (own.length) return esc(own.map((r) => r[0]).join(' · '));
        return all.length ? '<i>cf. ' + esc(all[0][0]) + '</i>' : '';
    }

    /* ---------------- Lean highlighting ---------------- */
    const KWRE = /(\/-[\s\S]*?-\/|--[^\n]*)|\b(theorem|def|abbrev|structure|inductive|macro|namespace|end|deriving|where|open|in)\b|\b(by|at|with|fun|if|then|else|have|intro|cases|induction|generalizing|unfold|simp|only|omega|decide|grind|exact|apply|refine|subst|trivial|constructor|rw|rfl|gears)\b/g;
    function leanHTML(src) {
        let out = '', last = 0, m;
        KWRE.lastIndex = 0;
        while ((m = KWRE.exec(src))) {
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
        const pn = pnShort(p.id);
        b.innerHTML = '<span class="nm">' + esc(p.name) + (pn ? '<small>' + pn + '</small>' : '') + '</span><span class="dot" style="background:var(--' + p.colour + ')"></span>';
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
        let h = '<h3>' + esc(p.name) + '</h3><div class="spec">' + esc(p.spec) + '</div><p class="role">' + esc(p.role) + '</p><p class="srcnote">' + esc(p.basis) + '</p>';
        const pn = PN[id] || [];
        h += '<div class="sub">Part numbers</div>' + (pn.length
            ? '<dl class="pn">' + pn.map((r) => '<dt' + (r[2] ? '' : ' class="cf"') + '>' + esc(r[0]) + '</dt><dd>' + esc(r[1]) + (r[2] ? '' : ' <span>calibre 3135 number; the 3230 number is not confirmed</span>') + '</dd>').join('') + '</dl>'
            : '<p class="srcnote" style="margin:0">No part number found for this in the sources used.</p>');
        h += '<div class="sub">Mathematical representation</div><ul class="eqs">' + p.math.map((m) => '<li>' + m + '</li>').join('') + '</ul>';
        h += '<div class="sub">Right now</div><dl class="live">' + p.live.map((r) => '<dt>' + esc(r[0]) + '</dt><dd></dd>').join('') + '</dl>';
        h += '<div class="sub">Lean proof</div>' + p.proofs.map((n) => '<div class="proof"><header><b>' + esc(n) + '</b><span>✓ checked by Lean ' + window.WATCH_LEAN_VERSION + '</span></header><pre class="lean">' + leanHTML(PROOFS[n] || '-- missing') + '</pre></div>').join('');
        detail.innerHTML = h;
        liveNodes = Array.from(detail.querySelectorAll('.live dd'));
    }
    // which parts each view keeps lit; the rest are dimmed
    const LIT = {
        whole: null,
        train: ['mainspring', 'barrel', 'great', 'third', 'second', 'escape', 'fork', 'balance', 'hairspring', 'minutePinion', 'hands', 'plate'],
        esc: ['second', 'escape', 'fork', 'balance', 'hairspring', 'stop', 'plate'],
        keyless: ['crown', 'clutch', 'crownWheels', 'ratchet', 'setting', 'stop', 'cannon', 'minuteWheel', 'hourWheel', 'plate'],
        auto: ['rotor', 'reversers', 'reduction', 'ratchet', 'mainspring', 'barrel', 'plate'],
    };
    let view = 'whole';
    function refresh() {
        const hot = hovered, lit = LIT[view];
        svg.classList.toggle('has-hot', !!hot);
        for (const id in partNodes) for (const g of partNodes[id]) {
            g.classList.toggle('hot', id === hot); g.classList.toggle('sel', id === pinned);
            g.classList.toggle('dim', !!lit && lit.indexOf(id) < 0 && id !== pinned);
        }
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
    const sim = W.newSim(Math.floor(secs * BPS) + 0.3, 30);
    let speed = 1, windQueue = 0, winding = false, proc = null;
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const WHOLE = [-268, -268, 574, 536];
    const VIEWS = { whole: WHOLE, train: [-222, -268, 482, 450], esc: [E.P[0] - 86, E.P[1] - 82, 180, 168], keyless: [88, -118, 220, 205], auto: WHOLE };
    let vb = VIEWS.whole.slice();
    function setSpeed(s) { speed = s; for (const b of $('speedSeg').children) b.setAttribute('aria-pressed', String(+b.dataset.speed === s)); }
    function setView(vw) { view = vw; for (const b of $('viewSeg').children) b.setAttribute('aria-pressed', String(b.dataset.view === vw)); refresh(); if (reduce) { vb = VIEWS[vw].slice(); svg.setAttribute('viewBox', vb.join(' ')); } }
    function setPaused(pz) { sim.s.paused = pz; $('pauseBtn').textContent = pz ? 'Play' : 'Pause'; }
    function setCrown(c) { if (c !== 1) windQueue = 0; proc = null; sim.setCrown(c); syncCrown(); }
    function syncCrown() { for (const b of $('crownSeg').children) b.setAttribute('aria-pressed', String(+b.dataset.crown === sim.s.crown)); }
    $('speedSeg').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setSpeed(+b.dataset.speed); });
    $('viewSeg').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setView(b.dataset.view); });
    $('pauseBtn').addEventListener('click', () => setPaused(!sim.s.paused));
    $('crownSeg').addEventListener('click', (e) => {
        const b = e.target.closest('button'); if (!b) return;
        setCrown(+b.dataset.crown);
        $('setMsg').textContent = ['Crown screwed down against the case. It cannot wind or set.', 'Crown unscrewed. Turning it clockwise winds the mainspring; anticlockwise it clicks freely.', 'Crown pulled out. The stop spring is on the balance, the seconds hand is stopped, and the crown now turns the hands.'][sim.s.crown];
    });
    $('windBtn').addEventListener('click', () => {
        if (sim.s.crown !== 1) setCrown(1);
        windQueue += 5 * REV;
        $('setMsg').textContent = sim.stored() >= W.FULL - DRAIN ? 'The spring is already full, so the bridle slips along the barrel wall and nothing more is stored.' : 'Five clockwise turns of the crown: 1 3/7 turns of the barrel arbor, 8 h 45 min of running.';
    });
    $('wearBtn').addEventListener('click', () => {
        sim.setWorn(!sim.s.worn);
        $('wearBtn').setAttribute('aria-pressed', String(sim.s.worn));
        $('setMsg').textContent = sim.s.worn ? 'On a walking wrist: the rotor swings ±90° every ' + W.WEAR.period + ' s and winds on both strokes. 27 turns of it pay for an hour.' : 'Off the wrist: the rotor swings down and comes to rest.';
    });
    // Setting the hands. With the crown in, the watch first runs on (< 1 min) until the seconds hand reads right; then the crown
    // is pulled, which stops it there, and turned, which slips the cannon pinion; a moment later it is pushed back.
    function setHandsTo(secAt) {
        const hold = reduce ? 0 : 1.6, wasOut = sim.s.crown === 2, back = proc ? proc.back : sim.s.crown;
        proc = null; windQueue = 0;
        const r = sim.setHands(secAt(wasOut ? 0 : hold) * BPS);
        if (reduce) sim.s.slipAnim = 0;
        const p = sim.pose(), shownNow = clock((p.n + sim.s.slipH / W.HOUR) / BPS);
        if (wasOut) $('setMsg').textContent = 'The crown is out, so the seconds hand stays where it stopped. Turning the crown slipped the cannon pinion until the hands showed ' + shownNow + '.';
        else {
            $('setMsg').textContent = (r.secondsSynced
                ? (r.ran ? 'The watch ran ' + r.ran + ' beats until the seconds hand read right. Then the' : 'The') + ' crown was pulled, which stopped the balance, and turned until the hands showed ' + shownNow + '.'
                : 'The spring is run down, so the seconds hand cannot be brought round. Hour and minute hands set to ' + shownNow + ': wind the watch.') + (hold ? ' It is pushed back in a moment.' : '');
            if (hold) proc = { until: performance.now() + hold * 1000, back }; else sim.setCrown(back);
        }
        syncCrown(); draw(p); readouts(p);
    }
    $('setNow').addEventListener('click', () => {
        setHandsTo((hold) => { const d = new Date(); return (d.getHours() % 12) * 3600 + d.getMinutes() * 60 + d.getSeconds() + d.getMilliseconds() / 1000 + hold * speed; });
    });
    $('setForm').addEventListener('submit', (e) => {
        e.preventDefault();
        const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec($('setTime').value || '');
        if (!m) { $('setMsg').textContent = 'Enter a time first, for example 10:10:00.'; return; }
        setHandsTo(() => (+m[1] % 12) * 3600 + +m[2] * 60 + (+m[3] || 0));
    });
    $('copyBtn').addEventListener('click', () => {
        const b = $('copyBtn');
        (navigator.clipboard ? navigator.clipboard.writeText(window.WATCH_SOURCE) : Promise.reject()).then(() => { b.textContent = 'Copied'; }, () => { b.textContent = 'Copy failed: select the text below'; });
        setTimeout(() => { b.textContent = 'Copy rolex.lean'; }, 2500);
    });
    $('srcPre').innerHTML = leanHTML(window.WATCH_SOURCE);
    $('srcMeta').textContent = window.WATCH_SOURCE.split('\n').length + ' lines · Lean ' + window.WATCH_LEAN_VERSION + ' core, no Mathlib, no sorry';
    $('leanBadge').textContent = '✓ ' + (window.WATCH_SOURCE.match(/^theorem /gm) || []).length + ' theorems checked by Lean ' + window.WATCH_LEAN_VERSION;

    /* ---------------- per-frame drawing ---------------- */
    const tailDeg = E.tail / DEG;
    const fol = { interCrown: 0, setting2: 0 };      // wheels on yokes: they follow their partner only while in mesh
    const ext = { crownWheel: 0, interCrown: 0, setting1: 0, setting2: 0, windingPinion: 0, clickUp: false };
    let lastSpring = -1, crownShow = 0, jIn = 0, lastCrownShow = -1;
    const lerp3 = (a, c) => c <= 1 ? a[0] + (a[1] - a[0]) * c : a[1] + (a[2] - a[1]) * (c - 1);
    function spiral(n, fn) { let d = ''; for (let i = 0; i <= n; i++) { const q = fn(i / n); d += (i ? 'L' : 'M') + xy(q[0], q[1]); } return d; }
    // a wheel that has just been rocked into mesh takes up the nearest tooth position, then follows exactly
    function follow(key, engaged, exact, pitch) { if (engaged) fol[key] = exact + pitch * Math.round((fol[key] - exact) / pitch); return fol[key]; }
    function draw(p) {
        ext.interCrown = follow('interCrown', winding, -p.wind.ratchet * K.ratchetTeeth / K.intermediateCrownTeeth, 360 / K.intermediateCrownTeeth);
        ext.crownWheel = -ext.interCrown * K.intermediateCrownTeeth / K.crownWheelTeeth;
        ext.windingPinion = -ext.crownWheel * K.crownWheelTeeth / K.windingPinion;
        ext.setting2 = follow('setting2', p.crown === 2, -p.ang.minuteWheel * K.minuteWheelTeeth / K.settingWheelTeeth, 360 / K.settingWheelTeeth);
        ext.setting1 = -ext.setting2;
        for (const d of dyn) d.node.setAttribute('transform', 'rotate(' + f(d.key in ext ? mod(ext[d.key], 360) : p.ang[d.key]) + ')');
        forkNode.setAttribute('transform', 'rotate(' + f(tailDeg + p.phi) + ')');
        balanceNode.setAttribute('transform', 'rotate(' + f(p.theta) + ')');
        // hairspring: outer end fixed at the stud, inner end turns with the balance
        const tw = HAIR.turns * 2 * Math.PI - p.theta * DEG;
        const hd = spiral(420, (s) => [HAIR.rin + (HAIR.rout - HAIR.rin) * s, HAIR.stud - tw * (1 - s)]);
        hairPath[0].setAttribute('d', hd); hairPath[1].setAttribute('d', hd);
        // mainspring, drawn in the arbor's frame: stored + dead coils from the arbor out to the bridle on the wall
        if (Math.abs(p.storedTurns - lastSpring) > 0.002) {
            lastSpring = p.storedTurns;
            const coils = W.DEAD_COILS + Math.max(0, p.storedTurns), gammaExp = 0.6 + 1.2 * Math.max(0, p.storedTurns) / (W.FULL / REV);
            const at = (s) => [arborR + (barrelWall - 2 - arborR) * Math.pow(s, gammaExp), coils * 2 * Math.PI * s];
            const sd = spiral(Math.ceil(coils * 44), at);
            springPath[0].setAttribute('d', sd); springPath[2].setAttribute('d', sd);
            springPath[1].setAttribute('d', spiral(14, (s) => at(1 - 0.4 / coils * (1 - s))));           // the bridle: the last part of the outer coil
        }
        // click: its tip rides the ratchet teeth
        const pitch = 360 / RAT.G.N, x = mod(RAT.clickAt - RAT.G.phase - p.ang.ratchet, pitch) / pitch;
        const up = Math.pow(0.5 + 0.5 * Math.cos(2 * Math.PI * x), 1.6), rt = RAT.ri + (RAT.ro - RAT.ri) * up, g = pawlGeom;
        ext.clickUp = up > 0.5;
        const om = Math.acos((g.dQ * g.dQ + g.L * g.L - rt * rt) / (2 * g.dQ * g.L));
        pawlNode.setAttribute('transform', 'translate(' + pt(g.Q) + ') rotate(' + f((g.toC + g.sgn * om) / DEG) + ')');
        // intermediate crown wheel on its yoke: in mesh with the ratchet wheel only while the crown winds
        interCrownNode.setAttribute('transform', 'translate(' + f(pos.interCrown[0] + interCrownOut[0] * (1 - jIn)) + ',' + f(pos.interCrown[1] + interCrownOut[1] * (1 - jIn)) + ')');
        // crown works
        KW.knurl.setAttribute('d', drum(4, STEM.crownW - 2, STEM.crownR, 26, p.ang.stem));
        KW.spTeeth.setAttribute('d', drum(0, 7, 7.5, 12, p.ang.stem) + drum(13, STEM.sp, 7.5, 12, p.ang.stem));
        KW.wpTeeth.setAttribute('d', drum(0, STEM.wp[1] - STEM.wp[0], 9.5, 14, mod(ext.windingPinion, 360)));
        if (crownShow !== lastCrownShow) {
            lastCrownShow = crownShow;
            const e = clamp01(crownShow - 1), stemX = STEM.inner + 7 * e, crownX = STEM.crown0 + lerp3(STEM.pull, crownShow), spX = STEM.spIn[0] + (STEM.spIn[1] - STEM.spIn[0]) * e;
            KW.stem.setAttribute('x', f(stemX)); KW.stem.setAttribute('width', f(crownX - stemX));
            KW.crown.setAttribute('transform', 'translate(' + f(crownX) + ',0)');
            KW.sp.setAttribute('transform', 'translate(' + f(spX) + ',0)');
            LEV.lever.setAttribute('transform', 'rotate(' + f(13 * e) + ' 216 30)');
            LEV.yoke.setAttribute('d', 'M148,42L' + f(spX + 8) + ',9L' + f(spX + 8) + ',5.5L' + f(spX + 12) + ',5.5L' + f(spX + 12) + ',10L153,46Z');
            const s2 = rotAbout(pos.setting2, pos.setting1, setting2Out * (1 - e));
            setting2Node.setAttribute('transform', 'translate(' + pt(s2) + ')');
            LEV.yoke2.setAttribute('d', 'M' + pt(pos.setting1) + 'L' + pt(s2));
            // stop spring: 5 units clear of the rim until the setting lever lets it down
            const tipAt = [E.Bc[0] + (BAL.ro + 5 * (1 - e)) * Math.cos(STOP.dir), E.Bc[1] + (BAL.ro + 5 * (1 - e)) * Math.sin(STOP.dir)];
            const lever = rotAbout(STOP.from, [216, 30], 13 * e * DEG), mid = [(lever[0] + tipAt[0]) / 2 + 10, (lever[1] + tipAt[1]) / 2 - 16];
            const sd = 'M' + pt(lever) + 'Q' + pt(mid) + ' ' + pt(tipAt);
            stopPath[0].setAttribute('d', sd); stopPath[1].setAttribute('d', sd);
        }
    }
    function readouts(p) {
        const time = clock(p.shownBeats / BPS);
        $('rTime').textContent = time;
        $('rBeats').textContent = fmtInt(p.n);
        $('rReserve').textContent = p.storedU >= DRAIN ? hms(p.storedU / DRAIN / BPS) : 'run down';
        $('rMeter').style.width = (100 * p.storedU / W.FULL).toFixed(1) + '%';
        const cur = BY_ID[shown], extra = Object.assign({ time, winding }, ext);
        if (cur) for (let i = 0; i < cur.live.length; i++) { const tx = cur.live[i][1](p, sim.s, extra); if (liveNodes[i] && liveNodes[i].textContent !== tx) liveNodes[i].textContent = tx; }
        if (hovered && tipPart === hovered) { const n = tip.querySelector('.now'), l = BY_ID[hovered].live[0]; if (n) n.textContent = l[0] + ': ' + l[1](p, sim.s, extra); }
    }
    let lastT = performance.now(), frameNo = 0;
    function frame(t) {
        const dtRaw = Math.max(0, (t - lastT) / 1000), dt = Math.min(0.5, dtRaw); lastT = t;   // dt: for easing and the winding fingers only
        if (proc && t >= proc.until) { sim.setCrown(proc.back); proc = null; syncCrown(); $('setMsg').textContent += ' Crown pushed back: the balance is free and the watch is running from the time set.'; }
        winding = false;
        if (windQueue > 0 && sim.s.crown === 1) {                 // the fingers turn the crown about two turns a second
            const want = Math.min(windQueue, 2.2 * REV * dt);
            sim.windCrown(want); windQueue -= want; winding = want > 0;
        }
        sim.step(Math.min(86400, dtRaw) * speed);                 // real elapsed time, so 1× stays on the clock after a pause in drawing
        if (sim.s.slipAnim) { sim.s.slipAnim *= Math.exp(-dt * 5); if (reduce || Math.abs(sim.s.slipAnim) < 30) sim.s.slipAnim = 0; }
        const k = reduce ? 1 : Math.min(1, dt * 9);
        crownShow += (sim.s.crown - crownShow) * k; if (Math.abs(sim.s.crown - crownShow) < 0.004) crownShow = sim.s.crown;
        jIn += ((winding ? 1 : 0) - jIn) * k;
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
        if (saved.view && VIEWS[saved.view]) setView(saved.view);
        vb = VIEWS[view].slice(); svg.setAttribute('viewBox', vb.join(' '));
        setPaused(saved.paused != null ? !!saved.paused : reduce);
        syncCrown(); refresh();
        const p = sim.pose(); draw(p); readouts(p);
        requestAnimationFrame((t) => { lastT = t; requestAnimationFrame(frame); });
    }
    const hot = window.claude && window.claude.hot;
    if (hot && hot.snapshot) hot.snapshot(() => ({ pinned, speed, view, paused: sim.s.paused, setTime: $('setTime').value }));
    if (hot && hot.ready) hot.ready(start); else start((hot && hot.data) || {});
    window.__watch = { sim, W, draw, readouts, setView, setSpeed, setPaused, setCrown, pin: (id) => { pinned = id; refresh(); }, hover: (id) => { hovered = id; refresh(); } };
})();
