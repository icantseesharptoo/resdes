// Sketches of a design. They show what the student has chosen, never whether it is right.
import { g, num } from './dom.js';
import { solve } from './shared/solve.js';

const C = { ink: '#17263a', soft: '#51637a', navy: '#1f4e79', blue: '#2e75b6', orange: '#c55a11', pale: '#a9bccf', line: '#cfd9e4' };
const text = (x, y, s, o = {}) => g('text', { x, y, 'font-size': 14, fill: C.ink, ...o }, s);
const svg = (w, ht, label, ...kids) => g('svg', { viewBox: `0 0 ${w} ${ht}`, role: 'img', 'aria-label': label }, ...kids);
const path = (pts) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join('');
const ticks = (lo, hi, n = 5) => {
  const raw = (hi - lo) / n, mag = 10 ** Math.floor(Math.log10(raw)), st = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw);
  const out = []; for (let v = Math.ceil(lo / st) * st; v <= hi + st * 1e-6; v += st) out.push(+v.toPrecision(10));
  return out;
};
const wrap = (s, n) => s.split(' ').reduce((a, w) => { const l = a.length - 1; if ((a[l] + ' ' + w).trim().length > n && a[l]) a.push(w); else a[l] = `${a[l]} ${w}`.trim(); return a; }, ['']);
const label = (x, y, s, n, o = {}) => wrap(s, n).map((l, i, a) => text(x, y + (i - (a.length - 1) / 2) * 16, l, { 'text-anchor': 'middle', 'dominant-baseline': 'middle', ...o }));

const draw = {
  arms(v, p) {
    const share = Math.round(p.share), dots = [];
    for (let i = 0; i < 100; i++) {
      const on = i < share, j = on ? i : i - share, cols = 10;
      dots.push(g('circle', { cx: (on ? 60 : 350) + (j % cols) * 20, cy: 50 + Math.floor(j / cols) * 18, r: 6, fill: on ? C.orange : C.blue }));
    }
    const t = Math.round((p.n * share) / 100);
    return [svg(600, 240, 'People in both groups', text(54, 28, `Treatment: ${num(t)}`, { 'font-weight': 600 }), text(344, 28, `Control: ${num(p.n - t)}`, { 'font-weight': 600 }), dots),
      p.n === 100 ? 'One dot stands for one person.' : `One dot stands for ${num(p.n / 100, 1)} ${v.people}.`];
  },

  clusters(v, p) {
    const show = Math.min(p.k, 24), cols = 8, size = 30, kids = [];
    [['Treatment', C.orange, 12], ['Control', C.blue, 312]].forEach(([name, col, x0]) => {
      kids.push(text(x0, 22, `${name}: ${num(p.k)} ${v.groups}`, { 'font-weight': 600 }));
      for (let i = 0; i < show; i++) {
        const x = x0 + (i % cols) * 34, y = 36 + Math.floor(i / cols) * 34, n = Math.min(p.m, 25), side = Math.ceil(Math.sqrt(n));
        kids.push(g('rect', { x, y, width: size, height: size, rx: 4, fill: '#fff', stroke: col, 'stroke-width': 1.5 }));
        for (let j = 0; j < n; j++) kids.push(g('circle', { cx: x + 4 + ((j % side) + 0.5) * (22 / side), cy: y + 4 + (Math.floor(j / side) + 0.5) * (22 / side), r: Math.min(3, 9 / side), fill: col }));
      }
      if (p.k > show) kids.push(text(x0, 156, `and ${num(p.k - show)} more`, { fill: C.soft }));
    });
    return [svg(600, 168, 'Groups in both arms', kids), `${num(2 * p.k * p.m)} people in total. A box is one ${v.group}.`];
  },

  instruments(v, p) {
    const kids = [], chosen = v.items.find((i) => i.value === p.instrument);
    v.items.forEach((it, i) => {
      const y = 46 + i * 34, on = it === chosen;
      kids.push(text(14, y, it.value, { 'font-weight': 700, 'dominant-baseline': 'middle' }), g('rect', { x: 36, y: y - 9, width: Math.max(2, it.r * 260), height: 18, fill: on ? C.orange : C.pale }),
        text(44 + it.r * 260, y, `r = ${it.r.toFixed(2)}`, { 'dominant-baseline': 'middle', 'font-size': 13 }));
    });
    const node = (x, y, s, w) => [g('rect', { x: x - w / 2, y: y - 24, width: w, height: 48, rx: 6, fill: '#fff', stroke: C.navy, 'stroke-width': 1.5 }), label(x, y, s, 15, { 'font-size': 13 })];
    const arrow = (x1, x2, w, col) => [g('line', { x1, y1: 95, x2: x2 - 7, y2: 95, stroke: col, 'stroke-width': w }), g('path', { d: `M${x2} 95l-10-6v12z`, fill: col })];
    kids.push(node(292, 95, p.instrument ?? '?', 40), arrow(312, 358, chosen ? Math.max(1, chosen.r * 14) : 1, C.orange), node(411, 95, v.x, 106), arrow(464, 490, 2, C.navy), node(543, 95, v.y, 106));
    return [svg(600, 180, 'Strength of the four possible instruments', text(14, 20, 'Link with the treatment', { 'font-weight': 600 }), kids), 'Bars show how strongly each instrument moves the treatment in an earlier sample.'];
  },

  series(v, p) {
    const W = 600, H = 290, L = 46, R = 150, T = 14, B = 34, all = v.series.flatMap((s) => s.data), lo = Math.min(...all), hi = Math.max(...all), pad = (hi - lo) * 0.06;
    const x = (t) => L + ((t + v.back) / (v.back + 10)) * (W - L - R), y = (q) => T + ((hi + pad - q) / (hi - lo + 2 * pad)) * (H - T - B);
    const kids = [g('rect', { x: x(-p.pre - 0.5), y: T, width: x(-0.5) - x(-p.pre - 0.5), height: H - T - B, fill: '#dbe8f5' }),
      g('rect', { x: x(-0.5), y: T, width: x(p.post - 0.5) - x(-0.5), height: H - T - B, fill: '#fbe3d1' }),
      ...ticks(lo, hi, 4).flatMap((q) => [g('line', { x1: L, x2: W - R, y1: y(q), y2: y(q), stroke: C.line }), text(L - 6, y(q), num(q), { 'text-anchor': 'end', 'dominant-baseline': 'middle', 'font-size': 12, fill: C.soft })]),
      g('line', { x1: x(-0.5), x2: x(-0.5), y1: T, y2: H - B, stroke: C.ink, 'stroke-dasharray': '4 3' }),
      ...[-12, -9, -6, -3].map((t) => text(x(t), H - B + 16, t, { 'text-anchor': 'middle', 'font-size': 12, fill: C.soft })),
      ...[1, 4, 7, 10].map((t) => text(x(t - 1), H - B + 16, `+${t}`, { 'text-anchor': 'middle', 'font-size': 12, fill: C.soft })),
      text((x(-12) + x(9)) / 2, H - 3, `${v.unit}s before (−) and after (+) the change`, { 'text-anchor': 'middle', 'font-size': 12, fill: C.soft })];
    const ends = v.series.map((s) => ({ s, at: y(s.data.at(-1)) })).sort((a, b) => a.at - b.at);
    ends.forEach((e, i) => { e.ly = Math.max(e.at, i ? ends[i - 1].ly + 17 : T + 8); });
    for (let i = ends.length - 1, max = H - B - 4; i >= 0; i--, max -= 17) ends[i].ly = Math.min(ends[i].ly, max);
    for (const { s, at, ly } of ends) {
      const main = s.value === 'treated', on = s.value === p.group, col = main ? C.orange : on ? C.blue : '#8197ad';
      kids.push(g('path', { d: path(s.data.map((q, i) => [x(i - v.back), y(q)])), fill: 'none', stroke: col, 'stroke-width': main || on ? 3 : 1.6, 'stroke-linejoin': 'round' }),
        g('path', { d: `M${x(-1) + 3} ${at}L${W - R + 6} ${ly}`, stroke: col, 'stroke-width': 0.8, 'stroke-dasharray': '2 3', fill: 'none' }),
        text(W - R + 10, ly, s.name, { fill: main || on ? col : C.soft, 'font-weight': main || on ? 700 : 400, 'font-size': 13, 'dominant-baseline': 'middle' }));
    }
    return [svg(W, H, `Development of ${v.outcome} before the change`, kids), `Vertical axis: ${v.outcome}. Data after the change do not exist yet. The shaded areas are your window.`];
  },

  scatter(v, p) {
    const W = 600, H = 320, L = 48, R = 12, T = 12, mid = 226, B = 286, lo = v.cutoff - v.half, hi = v.cutoff + v.half;
    const ys = v.bins.map((b) => b.y), y0 = Math.min(...ys), y1 = Math.max(...ys), pad = (y1 - y0) * 0.08, top = Math.max(...v.bins.map((b) => b.n));
    const x = (q) => L + ((q - lo) / (hi - lo)) * (W - L - R), y = (q) => T + ((y1 + pad - q) / (y1 - y0 + 2 * pad)) * (mid - T);
    const order = Number(p.order) || 1, donut = p.density === 'donut';
    const inside = (b) => Math.abs(b.x - v.cutoff) <= p.h && !(donut && Math.abs(b.x - v.cutoff) < v.binWidth);
    const fits = [-1, 1].map((side) => {
      const bs = v.bins.filter((b) => inside(b) && Math.sign(b.x - v.cutoff) === side);
      if (bs.length <= order) return null;
      const u = (b) => (b.x - v.cutoff) / p.h, k = order + 1;
      const beta = solve(Array.from({ length: k }, (_, a) => Array.from({ length: k }, (_, c) => bs.reduce((t, b) => t + b.n * u(b) ** (a + c), 0))), Array.from({ length: k }, (_, a) => bs.reduce((t, b) => t + b.n * u(b) ** a * b.y, 0)));
      return beta && Array.from({ length: 41 }, (_, i) => { const q = (side * i) / 40; return [x(v.cutoff + q * p.h), y(beta.reduce((t, c, a) => t + c * q ** a, 0))]; });
    });
    const id = 'clip-scatter';
    const kids = [g('clipPath', { id }, g('rect', { x: L, y: T, width: W - L - R, height: mid - T })),
      g('rect', { x: x(Math.max(lo, v.cutoff - p.h)), y: T, width: x(Math.min(hi, v.cutoff + p.h)) - x(Math.max(lo, v.cutoff - p.h)), height: B - T, fill: '#dbe8f5' }),
      ...ticks(y0, y1, 4).map((q) => text(L - 6, y(q), num(q), { 'text-anchor': 'end', 'dominant-baseline': 'middle', 'font-size': 12, fill: C.soft })),
      ...ticks(lo, hi, 5).map((q) => text(x(q), B + 15, num(q), { 'text-anchor': 'middle', 'font-size': 12, fill: C.soft })),
      ...v.bins.flatMap((b) => [g('rect', { x: x(b.x) - 5, y: B - (b.n / top) * 48, width: 10, height: (b.n / top) * 48, fill: inside(b) ? C.blue : C.pale }), g('circle', { cx: x(b.x), cy: y(b.y), r: 3.6, fill: inside(b) ? C.navy : C.pale })]),
      g('line', { x1: x(v.cutoff), x2: x(v.cutoff), y1: T, y2: B, stroke: C.ink, 'stroke-dasharray': '4 3' }),
      ...fits.filter(Boolean).map((f) => g('path', { d: path(f), fill: 'none', stroke: C.orange, 'stroke-width': 3, 'clip-path': `url(#${id})` })),
      text(L + 4, B - 54, 'Number of cases', { 'font-size': 12, fill: C.soft }), text((L + W - R) / 2, H - 4, v.running, { 'text-anchor': 'middle', 'font-size': 12, fill: C.soft })];
    return [svg(W, H, `${v.outcome} by ${v.running}`, kids), `Dots: average ${v.outcome}. The shaded area is your window, and the orange lines are your fit.`];
  },

  strata(v, p) {
    const rr = v.r0 * (1 + v.gain[p.reminders]), n = p.invites * rr, random = p.method === 'srs' || p.method === 'strat';
    const kids = [text(14, 20, 'Group', { fill: C.soft, 'font-size': 13 }), text(230, 20, 'Share of population', { fill: C.soft, 'font-size': 13 }), text(420, 20, 'Share of your sample', { fill: C.soft, 'font-size': 13 })];
    v.groups.forEach((q, i) => {
      const y = 46 + i * 34, s = p.method === 'strat' ? 1 / v.groups.length : q.share;
      kids.push(text(14, y, q.name, { 'dominant-baseline': 'middle' }), g('rect', { x: 230, y: y - 9, width: q.share * 190, height: 18, fill: C.pale }), text(236 + q.share * 190, y, `${Math.round(q.share * 100)}%`, { 'dominant-baseline': 'middle', 'font-size': 13 }));
      kids.push(random ? [g('rect', { x: 420, y: y - 9, width: s * 190, height: 18, fill: C.orange }), text(426 + s * 190, y, `${Math.round(s * 100)}%`, { 'dominant-baseline': 'middle', 'font-size': 13 })] : text(420, y, p.method ? 'unknown' : 'choose a method', { 'dominant-baseline': 'middle', fill: C.soft, 'font-size': 13 }));
    });
    return [svg(600, 180, 'Groups in the population and in the sample', kids), `About ${num(n, 0)} answers from ${num(p.invites)} invitations.`];
  },

  groups(v, p) {
    const w = 580 / v.groups.length, kids = v.groups.map((name, i) => [label(10 + w * (i + 0.5), 24, name, Math.floor(w / 8), { 'font-weight': 600 }),
      Array.from({ length: p.perGroup }, (_, j) => g('circle', { cx: 10 + w * (i + 0.5) - 45 + (j % 10) * 10, cy: 56 + Math.floor(j / 10) * 13, r: 4, fill: p.coders > 1 && j < Math.round((p.perGroup * p.double) / 100) ? C.orange : C.blue }))]);
    return [svg(600, 112, 'Interviews in each group', kids), `${num(p.perGroup * v.groups.length)} interviews in total. Orange dots are transcripts read by every coder.`];
  },

  dag(v, p, set) {
    const has = (a, b) => v.edges.some((e) => e[0] === a && e[1] === b), pos = { X: [130, 170], Y: [470, 170] }, W = 600;
    const rows = { top: [], mid: [], low: [], left: [], right: [] };
    for (const n of v.nodes) {
      const toX = has(n.id, 'X'), toY = has(n.id, 'Y'), fromX = has('X', n.id), fromY = has('Y', n.id);
      rows[toX && toY ? 'top' : fromX && toY ? 'mid' : fromX && fromY ? 'low' : toX ? 'left' : 'right'].push(n);
    }
    rows.top.forEach((n, i) => { const m = rows.top.length; pos[n.id] = [300 + (i - (m - 1) / 2) * (m > 2 ? 160 : 190), m > 2 && i === 1 ? 34 : 56]; });
    rows.mid.forEach((n) => { pos[n.id] = [300, 228]; });
    rows.low.forEach((n) => { pos[n.id] = [300, 304]; });
    rows.left.forEach((n) => { pos[n.id] = [78, 290]; });
    rows.right.forEach((n) => { pos[n.id] = [522, 290]; });
    const bw = 128, bh = 44;
    const edge = ([a, b]) => {
      const [x1, y1] = pos[a], [x2, y2] = pos[b], dx = x2 - x1, dy = y2 - y1;
      const cut = Math.min((bw / 2 + 3) / Math.abs(dx || 1e-9), (bh / 2 + 3) / Math.abs(dy || 1e-9)), ux = dx / Math.hypot(dx, dy), uy = dy / Math.hypot(dx, dy);
      const ex = x2 - dx * cut, ey = y2 - dy * cut, main = a === 'X' && b === 'Y', col = main ? C.navy : C.soft;
      return [g('line', { x1: x1 + dx * cut, y1: y1 + dy * cut, x2: ex - ux * 8, y2: ey - uy * 8, stroke: col, 'stroke-width': main ? 3 : 1.6 }),
        g('path', { d: `M${ex} ${ey}L${ex - ux * 11 - uy * 5} ${ey - uy * 11 + ux * 5}L${ex - ux * 11 + uy * 5} ${ey - uy * 11 - ux * 5}z`, fill: col })];
    };
    const box = (id, name, on, fixed) => {
      const [x, y] = pos[id];
      return g('g', fixed ? {} : { style: 'cursor:pointer', onclick: () => set('controls', id) },
        g('rect', { x: x - bw / 2, y: y - bh / 2, width: bw, height: bh, rx: 6, fill: fixed ? C.navy : on ? '#fbe3d1' : '#fff', stroke: on ? C.orange : C.navy, 'stroke-width': on ? 3 : 1.4 }),
        label(x, y, name, 18, { 'font-size': 13, fill: fixed ? '#fff' : C.ink, 'font-weight': fixed || on ? 600 : 400 }));
    };
    return [svg(W, 334, 'Causal diagram', v.edges.map(edge), box('X', v.x, false, true), box('Y', v.y, false, true), v.nodes.map((n) => box(n.id, n.name, p.controls.includes(n.id), false))),
      'Click a variable to control for it. Controlled variables are orange.'];
  },
};

/** Returns {node, update(params)} or null if this study has no sketch. */
export function sketch(visual, set) {
  if (!draw[visual.type]) return null;
  const caption = document.createElement('figcaption'), node = document.createElement('figure');
  node.className = 'sketch';
  return { node, update(p) { const [picture, words] = draw[visual.type](visual, p, set); caption.textContent = words; node.replaceChildren(picture, caption); } };
}

/** Line chart for the result: where the submitted design lies on the curve. */
export function resultPlot(o) {
  const W = 600, H = 250, L = 52, R = 16, T = 14, B = 40, xs = o.points.map((q) => q[0]), ys = o.points.map((q) => q[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y1 = o.percent && o.target >= 0.5 ? 1 : Math.max(...ys, o.mine[1], o.target ?? 0) * 1.05;
  const x = (q) => L + ((q - x0) / (x1 - x0)) * (W - L - R), y = (q) => T + (1 - Math.min(q, y1) / y1) * (H - T - B), f = (q) => (o.percent ? `${num(q * 100, 1)}%` : num(q));
  return g('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `${o.title}. Your design: ${num(o.mine[0])}, ${f(o.mine[1])}` },
    ticks(0, y1, 4).flatMap((q) => [g('line', { x1: L, x2: W - R, y1: y(q), y2: y(q), stroke: C.line }), text(L - 6, y(q), f(q), { 'text-anchor': 'end', 'dominant-baseline': 'middle', 'font-size': 12, fill: C.soft })]),
    ticks(x0, x1, 6).map((q) => text(x(q), H - B + 16, num(q), { 'text-anchor': 'middle', 'font-size': 12, fill: C.soft })),
    text((L + W - R) / 2, H - 5, o.x, { 'text-anchor': 'middle', 'font-size': 13, fill: C.soft }),
    o.target && [g('line', { x1: L, x2: W - R, y1: y(o.target), y2: y(o.target), stroke: C.navy, 'stroke-dasharray': '6 4' }), text(W - R, y(o.target) - 6, 'goal', { 'text-anchor': 'end', 'font-size': 12, fill: C.navy })],
    g('path', { d: path(o.points.map((q) => [x(q[0]), y(q[1])])), fill: 'none', stroke: C.blue, 'stroke-width': 3, 'stroke-linejoin': 'round' }),
    g('circle', { cx: x(o.mine[0]), cy: y(o.mine[1]), r: 7, fill: C.orange, stroke: '#fff', 'stroke-width': 2 }));
}
