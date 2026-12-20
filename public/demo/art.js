// Drawings for the lesson. Every function returns an element; `step` is the number of the spoken sentence.
import { g, h } from '../dom.js';
const N = '#1f4e79', B = '#2e75b6', O = '#b44f0c', L = '#b9d3ea', S = '#51637a';
const svg = (w, hh, ...kids) => g('svg', { viewBox: `0 0 ${w} ${hh}`, 'aria-hidden': 'true' }, kids);
const c = (cx, cy, r, fill, o = {}) => g('circle', { cx, cy, r, fill, ...o });
const p = (d, stroke = N, o = {}) => g('path', { d, stroke, fill: 'none', 'stroke-width': 4, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', ...o });
const e = (cx, cy, rx, ry, fill, o = {}) => g('ellipse', { cx, cy, rx, ry, fill, ...o });
const r = (x, y, width, height, fill, o = {}) => g('rect', { x, y, width, height, rx: 6, fill, ...o });
const t = (x, y, s, o = {}) => g('text', { x, y, 'font-size': 15, fill: N, 'font-weight': 600, ...o }, s);
const arrow = (x1, y1, x2, y2, col = O) => {
  const a = Math.atan2(y2 - y1, x2 - x1), q = (s) => `${x2 - 13 * Math.cos(a + s)} ${y2 - 13 * Math.sin(a + s)}`;
  return p(`M${x1} ${y1}L${x2} ${y2}M${q(0.5)}L${x2} ${y2}L${q(-0.5)}`, col);
};
const pic = (...kids) => svg(200, 120, ...kids);

const cards = {
  scales: [
    () => pic(e(100, 60, 72, 46, L, { stroke: B, 'stroke-width': 4 }), c(116, 56, 18, B), c(116, 56, 7, N), e(66, 46, 14, 7, O, { transform: 'rotate(-25 66 46)' }), e(72, 80, 14, 7, O, { transform: 'rotate(20 72 80)' }), c(146, 84, 5, N), c(98, 90, 4, N)),
    () => pic(g('g', { transform: 'rotate(-14 100 60)' }, e(100, 60, 86, 20, 'none', { stroke: B, 'stroke-width': 7 }), c(100, 60, 34, '#e9b27c'), p('M14 60A86 20 0 0 0 186 60', B, { 'stroke-width': 7 })), c(30, 20, 2.5, N), c(172, 98, 2.5, N), c(160, 16, 2, N)),
    () => pic(p('M108 8L72 64H98L84 112L134 50H106L122 8Z', O, { fill: '#f6c49b' }), p('M30 40L46 48M26 66H44M170 40L154 48M174 70H156', B)),
    () => pic(p('M14 112L76 42H124L186 112Z', N, { fill: L }), p('M76 42C90 54 108 54 124 42', O, { 'stroke-width': 7 }), p('M98 52L90 78L102 112', O, { 'stroke-width': 7 }), c(84, 22, 7, O), c(112, 14, 9, O), c(130, 28, 5, O)),
  ],
  tools: [
    () => pic(r(34, 18, 132, 84, N), p('M86 40L124 60L86 80Z', '#fff', { fill: '#fff' }), p('M50 30V31M50 50V51M50 70V71M50 90V91M150 30V31M150 50V51M150 70V71M150 90V91', '#fff', { 'stroke-width': 7 })),
    () => pic(p('M50 12H150', N), p('M100 12L100 92', L, { 'stroke-dasharray': '5 8' }), g('g', { class: 'swing' }, p('M100 12L100 84', S), c(100, 88, 13, O)), p('M140 88H184', S), c(156, 88, 7, B)),
    () => pic(c(68, 60, 40, L, { stroke: B, 'stroke-width': 4 }), c(68, 60, 14, O), p('M82 60H130M96 32H130', N, { 'stroke-width': 2.5 }), t(136, 37, 'shell'), t(136, 65, 'core')),
    () => pic(p('M84 12V46L52 100A8 8 0 0 0 60 110H140A8 8 0 0 0 148 100L116 46V12M76 12H124', N, { fill: '#fff' }), p('M72 74H128L142 102A4 4 0 0 1 138 106H62A4 4 0 0 1 58 102Z', O, { fill: '#f0a35e' }), c(92, 88, 5, '#fff'), c(112, 94, 4, '#fff'), c(102, 60, 4, O)),
  ],
  check: [
    () => pic(p('M74 58L44 30M72 64H36M76 74L46 100M112 52L124 22M108 72L120 104M96 74L92 106', N), c(64, 62, 16, B), e(98, 62, 22, 14, B), e(140, 62, 30, 18, N), t(6, 116, 'six legs?', { 'font-size': 13 })),
    () => pic(c(70, 34, 16, O), arrow(70, 58, 70, 104), r(118, 24, 26, 70, O), r(156, 24, 26, 70, L), arrow(134, 60, 166, 60, N)),
    () => pic(c(100, 60, 18, O), e(100, 60, 82, 44, 'none', { stroke: B, 'stroke-width': 3, 'stroke-dasharray': '6 7' }), c(180, 60, 4, N), c(38, 31, 4, N)),
    () => pic(p('M62 12L36 60H58L46 104L84 48H62L74 12Z', O, { fill: '#f6c49b' }), arrow(94, 60, 124, 60, S), p('M142 40A28 28 0 0 1 142 80M156 28A46 46 0 0 1 156 92M170 16A64 64 0 0 1 170 104', B)),
  ],
  shield: [
    () => pic(c(64, 36, 18, N), p('M34 104C34 70 94 70 94 104Z', N, { fill: N }), r(110, 36, 64, 46, L, { stroke: B, 'stroke-width': 4 }), p('M134 48L152 59L134 70Z', O, { fill: O })),
    () => pic(c(100, 46, 24, L, { stroke: B, 'stroke-width': 4 }), p('M62 112C62 78 138 78 138 112', B), p('M46 18L154 108', O, { 'stroke-width': 8 })),
    () => pic(r(30, 14, 140, 92, N), r(84, 72, 78, 26, '#fff'), t(123, 90, 'made with AI', { 'text-anchor': 'middle', 'font-size': 12 }), c(64, 46, 16, '#e9b27c')),
    () => pic(p('M54 10H124L148 34V110H54Z', N, { fill: '#fff' }), p('M70 48L77 55L90 40M70 78L77 85L90 70', O), p('M102 50H132M102 80H132', B)),
  ],
};

const ease = (x) => Math.max(0, Math.min(1, x));
/** A canvas that turns noise into a picture of Saturn. */
function denoise() {
  const W = 120, H = 84, out = h('canvas', { width: W, height: H, role: 'img' }), q = document.createElement('canvas');
  out.setAttribute('aria-label', 'Random noise turns into a picture of a planet with rings');
  q.width = W; q.height = H;
  const x = q.getContext('2d');
  x.fillStyle = '#0f2740'; x.fillRect(0, 0, W, H);
  x.fillStyle = '#fff'; for (let i = 0; i < 40; i++) x.fillRect((i * i * 31 + 7) % W, (i * 59 + i * i * 13) % H, 1, 1);
  const ring = (a, b) => { x.beginPath(); x.ellipse(60, 42, 46, 12, -0.25, a, b); x.strokeStyle = '#cfa271'; x.lineWidth = 5; x.stroke(); };
  ring(Math.PI, 2 * Math.PI);
  const f = x.createLinearGradient(40, 24, 80, 60); f.addColorStop(0, '#ffe2b8'); f.addColorStop(1, '#b8743a');
  x.fillStyle = f; x.beginPath(); x.arc(60, 42, 22, 0, 7); x.fill();
  ring(0, Math.PI);
  const clean = x.getImageData(0, 0, W, H).data, y = out.getContext('2d'), img = y.createImageData(W, H);
  const label = h('p', { className: 'soft' });
  const paint = (k) => {
    for (let i = 0; i < clean.length; i += 4) {
      for (let j = 0; j < 3; j++) img.data[i + j] = clean[i + j] * k + Math.random() * 255 * (1 - k);
      img.data[i + 3] = 255;
    }
    y.putImageData(img, 0, 0);
  };
  let level = 0, goal = 0, live = true;
  const loop = () => { if (!live) return; if (Math.abs(goal - level) > 0.004) { level += (goal - level) * 0.02; paint(level); } requestAnimationFrame(loop); };
  paint(0); loop();
  return { el: h('div', { className: 'noise' }, out, label), step: (n) => { goal = [0, 0.08, 0.9, 1][Math.min(n, 3)] ?? 1; label.textContent = n < 2 ? 'It starts as random noise' : 'It ends as a likely picture'; }, stop: () => { live = false; } };
}

const PROMPT = [['Subject', 'A red blood cell'], ['Action', 'squeezes through a narrow blood vessel.'], ['Camera', 'The camera follows slowly from behind.'], ['Style', 'Clean scientific animation.'], ['Must be true', 'The cell is a flat disc without a nucleus.'], ['Text', 'No text in the picture.']];

/** Returns { el, step(n), stop() } for a slide. */
export function visual(slide) {
  const reveal = (items, at) => (n) => items.forEach((x, i) => { x.classList.toggle('on', n >= at(i)); x.classList.toggle('now', n === at(i)); });
  if (cards[slide.visual]) {
    const items = slide.points.map(([, text], i) => h('li', {}, cards[slide.visual][i](), h('span', {}, text)));
    return { el: h('ul', { className: 'cards' }, items), step: reveal(items, (i) => slide.points[i][0]) };
  }
  const list = slide.points?.map(([, text]) => h('li', {}, text)) ?? [], step = reveal(list, (i) => slide.points[i][0]);
  if (slide.visual === 'denoise') {
    const d = denoise();
    return { el: h('div', { className: 'two' }, h('ul', { className: 'points' }, list), d.el), step: (n) => { step(n); d.step(n); }, stop: d.stop };
  }
  if (slide.visual === 'prompt') {
    const rows = PROMPT.map(([a, b], i) => h('div', { className: i === 4 ? 'key' : '' }, h('dt', {}, a), h('dd', {}, b)));
    return { el: h('dl', { className: 'prompt' }, rows), step: reveal(rows, (i) => i + 1) };
  }
  if (slide.visual === 'cycle') {
    const at = [[150, 44], [256, 150], [150, 256], [44, 150]], names = ['Predict', 'Watch', 'Compare', 'Test'];
    const nodes = at.map(([x, y], i) => g('g', {}, c(x, y, 42, N), t(x, y + 5, names[i], { 'text-anchor': 'middle', fill: '#fff' })));
    const arcs = [0, 1, 2, 3].map((i) => g('g', { transform: `rotate(${i * 90} 150 150)` }, p('M200 58A105 105 0 0 1 240 96', B), p('M240 80L241 97L225 94', B)));
    const show = reveal(nodes, (i) => i + 1);
    return { el: h('div', { className: 'two' }, h('ul', { className: 'points' }, list), h('div', { className: 'ring' }, svg(300, 300, arcs, nodes))), step: (n) => { step(n); show(n); } };
  }
  if (slide.visual === 'cover') {
    const orbit = (a) => g('g', { transform: `rotate(${a} 200 130)` }, e(200, 130, 84, 30, 'none', { stroke: '#9cc4e8', 'stroke-width': 4 }), g('g', { class: 'electron' }, c(284, 130, 7, '#f0a35e')));
    const holes = []; for (let i = 0; i < 9; i++) holes.push(r(24 + i * 41, 18, 22, 14, '#eef3f8'), r(24 + i * 41, 228, 22, 14, '#eef3f8'));
    return { el: h('div', { className: 'film' }, svg(400, 260, r(6, 6, 388, 248, N, { rx: 14 }), holes, orbit(0), orbit(60), orbit(120), c(200, 130, 14, '#f0a35e'))), step() {} };
  }
  return { el: h('div'), step() {} };
}

/** A ball that leaves a table, along one of three paths. Returns { el, play() }. */
export function ballClip(kind) {
  const ball = c(0, 0, 9, O), trail = g('g', { fill: '#eaa877' }), edge = 92, floor = 148, top = 41;
  const at = (s) => { // s runs from 0 to 1; the ball leaves the table at s = 0.3
    if (s < 0.3) return [20 + ((edge - 20) * s) / 0.3, top];
    const u = (s - 0.3) / 0.7, fall = floor - top;
    if (kind === 'line') return [edge + 92 * u, top + fall * u];
    if (kind === 'curve') return [edge + 92 * u, top + fall * u * u];
    return u < 0.35 ? [edge + 46 * (u / 0.35), top] : u < 0.5 ? [edge + 46, top] : [edge + 46, top + fall * ((u - 0.5) / 0.5) ** 2];
  };
  const put = (s) => { const [x, y] = at(s); ball.setAttribute('cx', x); ball.setAttribute('cy', y); };
  let run = 0;
  put(0);
  return {
    el: svg(210, 164, p('M8 52H90M22 52V156M76 52V156', N), p('M4 158H206', L), trail, ball),
    play() {
      const me = ++run, t0 = performance.now(); let dots = 0;
      trail.replaceChildren();
      const tick = (now) => {
        if (me !== run) return;
        const s = ease((now - t0) / 1900);
        put(s);
        while (dots <= s * 18) trail.append(c(...at(dots++ / 18), 3));
        if (s < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    },
  };
}
