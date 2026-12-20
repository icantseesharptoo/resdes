// The lesson player: narration, captions, slides that follow the voice, and questions that stop the lesson.
import { h } from '../dom.js';
import { visual, ballClip } from './art.js';

const $ = document.getElementById('player'), KEY = 'demo-genai';
const json = (u) => fetch(u).then((x) => (x.ok ? x.json() : Promise.reject(new Error(u))));
const [deck, cues] = await Promise.all([json('/demo/deck.json'), json('/demo/audio/cues.json').catch(() => ({}))]);
const slides = deck.slides, questions = slides.filter((s) => s.question);
const lines = (s) => (s.question ? [s.say] : s.text);
// Without a recording the captions still run, at reading speed.
const timing = (s) => cues[s.id] ?? lines(s).reduce((a, x) => { const t = a.length ? a.at(-1)[1] + 0.3 : 0; return [...a, [t, t + 0.6 + x.split(' ').length * 0.36]]; }, []);
const length = (s) => timing(s).at(-1)[1];
const clockText = (x) => `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, '0')}`;

let saved = {};
try { saved = JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { /* a private window */ }
const state = { i: 0, started: false, playing: false, answers: saved.answers ?? {} };
const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ i: state.i, answers: state.answers })); } catch { /* a private window */ } };

/* ---------- sound ---------- */
const audio = new Audio(), extra = new Audio();
audio.preload = 'auto';
let ctx, meter, samples, silent = null; // silent: { t, from } when a slide has no recording
function openSound() {
  if (ctx) return ctx.resume();
  ctx = new AudioContext();
  meter = ctx.createAnalyser();
  meter.fftSize = 512;
  samples = new Float32Array(meter.fftSize);
  for (const a of [audio, extra]) ctx.createMediaElementSource(a).connect(meter);
  meter.connect(ctx.destination);
}
function loudness() {
  if (!meter || (audio.paused && extra.paused)) return 0;
  meter.getFloatTimeDomainData(samples);
  let s = 0;
  for (const x of samples) s += x * x;
  return Math.min(1, Math.max(0, Math.sqrt(s / samples.length) - 0.012) * 6.5);
}
const position = () => (silent ? silent.t + (silent.from ? (performance.now() - silent.from) / 1000 : 0) : pending ? pending.at : audio.currentTime);

// Clips are downloaded whole, because a browser can only jump inside a file if the host supports partial requests.
const ready = new Map(), asked = new Map();
let pending = null; // { at } while a clip is on its way
function fetchClip(id) {
  if (!cues[id]) return Promise.resolve(null);
  if (!asked.has(id)) {
    asked.set(id, fetch(`/demo/audio/${id}.m4a`).then((r) => (r.ok ? r.blob() : Promise.reject(new Error(id)))).then((b) => { ready.set(id, URL.createObjectURL(b)); return ready.get(id); }));
    asked.get(id).catch(() => asked.delete(id));
  }
  return asked.get(id);
}
function load(s, at) {
  const me = pending = { at };
  silent = null;
  const use = (url) => { if (pending !== me) return; pending = null; audio.src = url; audio.currentTime = me.at; if (state.playing) sound(); };
  if (!cues[s.id]) { pending = null; silent = { t: at, from: 0 }; }
  else if (ready.has(s.id)) use(ready.get(s.id));
  else fetchClip(s.id).then(use, () => { if (pending !== me) return; pending = null; silent = { t: at, from: state.playing ? performance.now() : 0 }; });
  fetchClip(slides[slides.indexOf(s) + 1]?.id).catch(() => {});
}
function sound() {
  audio.playbackRate = Number(speed.value);
  audio.play().catch((e) => { if (e.name !== 'AbortError') pause(); });
}

/* ---------- page ---------- */
const stage = h('section', { className: 'stage', 'aria-live': 'off' }), face = h('div', { className: 'face' });
const caption = h('p', { className: 'caption' }), time = h('span', { className: 'time' });
const icon = { play: 'Play', pause: 'Pause' };
const playBtn = h('button', { type: 'button', className: 'btn play', onclick: () => toggle() }, icon.play);
const prevBtn = h('button', { type: 'button', className: 'btn plain', onclick: () => go(state.i - 1) }, 'Back');
const nextBtn = h('button', { type: 'button', className: 'btn plain', onclick: () => go(state.i + 1) }, 'Next');
const capBtn = h('button', { type: 'button', className: 'btn plain', 'aria-pressed': 'true', onclick: () => { const on = caption.classList.toggle('off'); capBtn.setAttribute('aria-pressed', String(!on)); } }, 'Captions');
const speed = h('select', { 'aria-label': 'Speed', onchange: () => { audio.playbackRate = Number(speed.value); } }, [0.8, 1, 1.2, 1.5].map((x) => h('option', { value: x, selected: x === 1 }, `${x}×`)));
const parts = slides.map((s, i) => h('button', {
  type: 'button', className: s.question ? 'part ask' : 'part', style: `flex-grow:${s.question ? 4 : length(s)}`,
  'aria-label': `${i + 1}. ${s.question ? `Question: ${s.ask}` : s.title}`, title: s.question ? s.ask : s.title,
  onclick: (ev) => { const b = ev.currentTarget.getBoundingClientRect(); go(i, s.question || !ev.detail ? 0 : ((ev.clientX - b.left) / b.width) * length(s)); },
}, h('i')));
$.replaceChildren(
  h('div', { className: 'screen' }, stage, h('aside', {}, face, caption)),
  h('div', { className: 'timeline', role: 'group', 'aria-label': 'Parts of the lesson' }, parts),
  h('div', { className: 'controls' }, playBtn, prevBtn, nextBtn, time, h('span', { className: 'gap' }), capBtn, speed),
);

let avatar = null, pic = null, shown = -2;
import('./avatar.js').then((m) => m.createAvatar(face, loudness)).then((a) => { avatar = a; if (state.playing) a.gesture(slides[state.i].gesture); })
  .catch((err) => { console.warn('3D speaker is not available:', err.message); $.classList.add('no-face'); });

const correct = () => questions.filter((q) => state.answers[q.id]?.first).length;

function show(s) {
  pic?.stop?.();
  pic = null; shown = -2;
  stage.className = `stage ${s.question ? 'asking' : `v-${s.visual}`}`;
  if (s.question) return stage.replaceChildren(...question(s));
  pic = visual(s);
  const body = [h(s.visual === 'cover' ? 'h1' : 'h2', {}, s.title)];
  if (s.sub) body.push(h('p', { className: 'sub' }, s.sub));
  if (s.visual === 'cover') body.push(h('div', { className: 'row start' }, startButtons()));
  if (s.visual === 'end') body.push(summary());
  else body.push(h('div', { className: 'art' }, pic.el));
  if (s.source) body.push(h('p', { className: 'source' }, h('a', { href: s.href, target: '_blank', rel: 'noopener' }, s.source)));
  stage.replaceChildren(...body);
}

function startButtons() {
  if (state.started) return [];
  const later = saved.i > 0 && saved.i < slides.length;
  return [
    h('button', { type: 'button', className: 'btn big', onclick: () => { if (later) state.answers = {}; go(0); play(); } }, later ? 'Start again' : 'Start the lesson'),
    later && h('button', { type: 'button', className: 'btn plain big', onclick: () => { go(saved.i); play(); } }, `Continue from part ${saved.i + 1}`),
  ].filter(Boolean);
}

function summary() {
  const row = (q) => {
    const a = state.answers[q.id], text = !a ? 'Not answered' : a.first ? 'Right at once' : a.done ? 'Right after another try' : 'Not solved yet';
    return h('li', { className: a?.first ? 'good' : '' }, h('button', { type: 'button', onclick: () => { go(slides.indexOf(q)); play(); } }, h('span', {}, q.ask), h('b', {}, text)));
  };
  return h('div', { className: 'summary' }, h('p', { className: 'score' }, h('b', {}, `${correct()} of ${questions.length}`), ' right on the first try'), h('ol', {}, questions.map(row)),
    h('div', { className: 'row' }, h('button', { type: 'button', className: 'btn plain', onclick: () => { state.answers = {}; go(0); play(); } }, 'Watch again')));
}

/* ---------- questions ---------- */
function question(q) {
  const given = { single: [], multi: [], clip: [], match: q.rows?.map(() => null), order: q.options.map((_, i) => i) }[q.type];
  const out = h('div', { className: 'answer', role: 'status' }), check = h('button', { type: 'button', className: 'btn', disabled: q.type !== 'order', onclick: () => mark() }, 'Check answer');
  const ready = () => { check.disabled = q.type === 'match' ? given.includes(null) : q.type === 'multi' ? given.length !== q.answer.length : !given.length; };
  const clips = q.clips?.map(ballClip);
  let body;
  if (q.type === 'match') {
    body = h('div', { className: 'match' }, q.rows.map((text, i) => h('label', {}, h('span', {}, text), h('select', { onchange: (ev) => { given[i] = ev.target.value === '' ? null : Number(ev.target.value); ready(); } }, h('option', { value: '' }, 'Choose a tool'), q.options.map((o, k) => h('option', { value: k }, o))))));
  } else if (q.type === 'order') {
    body = h('ol', { className: 'order' });
    const move = (at, by) => { [given[at], given[at + by]] = [given[at + by], given[at]]; draw(); body.children[at + by].querySelector(`button:not(:disabled)`)?.focus(); };
    const draw = () => body.replaceChildren(...given.map((k, i) => h('li', {}, h('b', {}, i + 1), h('span', {}, q.options[k]),
      h('button', { type: 'button', disabled: i === 0, 'aria-label': `Move up: ${q.options[k]}`, onclick: () => move(i, -1) }, '↑'),
      h('button', { type: 'button', disabled: i === given.length - 1, 'aria-label': `Move down: ${q.options[k]}`, onclick: () => move(i, 1) }, '↓'))));
    draw();
  } else {
    const many = q.type === 'multi';
    body = h('div', { className: q.type === 'clip' ? 'choices clips' : 'choices', role: many ? 'group' : 'radiogroup', 'aria-label': q.ask }, q.options.map((o, k) => h('label', {}, clips?.[k].el,
      h('span', {}, h('input', { type: many ? 'checkbox' : 'radio', name: q.id, onchange: (ev) => { if (many) { ev.target.checked ? given.push(k) : given.splice(given.indexOf(k), 1); } else given[0] = k; ready(); } }), o))));
  }
  const replay = clips && h('button', { type: 'button', className: 'btn plain', onclick: () => clips.forEach((x) => x.play()) }, 'Play the clips');
  if (clips) pic = { step: (n) => { if (n >= 0) clips.forEach((x) => x.play()); } };
  const form = h('fieldset', {}, h('legend', {}, q.ask), q.type === 'multi' && h('p', { className: 'soft' }, `Choose ${q.answer.length}.`), body);

  function mark() {
    const same = q.type === 'multi' ? q.answer.every((x) => given.includes(x)) : q.answer.every((x, i) => given[i] === x);
    const a = state.answers[q.id] ??= { tries: 0 };
    a.tries += 1;
    if (a.tries === 1) a.first = same;
    if (same) a.done = true;
    save(); paint();
    pause();
    form.disabled = true; check.hidden = true;
    const clip = same ? `right${(a.tries + slides.indexOf(q)) % deck.feedback.right.length}` : `wrong${(a.tries - 1) % deck.feedback.wrong.length}`;
    if (cues[clip]) { extra.src = `/demo/audio/${clip}.m4a`; extra.play().catch(() => {}); }
    if (same) avatar?.gesture('thumb up'); else avatar?.gesture('Head scratch');
    const on = h('button', { type: 'button', className: same ? 'btn' : 'btn plain', onclick: () => { go(state.i + 1); play(); } }, 'Continue the lesson');
    const again = !same && h('button', { type: 'button', className: 'btn', onclick: () => { form.disabled = false; check.hidden = false; out.replaceChildren(); out.className = 'answer'; form.querySelector('input,select,button:not(:disabled)')?.focus(); } }, 'Try again');
    out.className = `answer ${same ? 'good' : 'bad'}`;
    out.replaceChildren(h('b', {}, same ? 'Right' : 'Not quite'), h('p', {}, q.why), h('div', { className: 'row' }, again || null, on));
    (again || on).focus({ preventScroll: true });
    out.scrollIntoView({ block: 'nearest' });
  }
  return [h('p', { className: 'kicker' }, `Question ${questions.indexOf(q) + 1} of ${questions.length}`), form, h('div', { className: 'row' }, check, replay), out];
}

/* ---------- playing ---------- */
function paint() {
  const s = slides[state.i], t = position(), full = length(s), cue = timing(s);
  let n = -1;
  cue.forEach(([from], i) => { if (t >= from - 0.1) n = i; });
  if (!state.started) n = -1;
  if (n !== shown) { shown = n; pic?.step(s.visual === 'cover' ? 0 : n); caption.textContent = n < 0 ? '' : lines(s)[n].replaceAll('A I', 'AI'); }
  parts.forEach((b, i) => {
    const a = state.answers[slides[i].id];
    b.firstChild.style.width = `${i < state.i ? 100 : i > state.i ? 0 : Math.min(100, (t / full) * 100)}%`;
    b.classList.toggle('done', Boolean(a?.done)); b.classList.toggle('miss', Boolean(a && !a.done));
    i === state.i ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current');
  });
  time.textContent = `Part ${state.i + 1} of ${slides.length}, ${clockText(Math.min(t, full))} / ${clockText(full)}`;
  playBtn.textContent = state.playing ? icon.pause : icon.play;
  prevBtn.disabled = state.i === 0; nextBtn.disabled = state.i === slides.length - 1;
}

function go(i, at = 0) {
  if (i < 0 || i >= slides.length) return;
  extra.pause();
  const was = state.playing, s = slides[i];
  state.i = i; state.started ||= i > 0;
  audio.pause();
  state.playing = false;
  load(s, at);
  show(s); save(); paint();
  stage.scrollTop = 0;
  if (was) play();
}

function play() {
  openSound();
  extra.pause();
  const s = slides[state.i], first = !state.started;
  state.started = true;
  if (first || s.visual === 'cover') stage.querySelector('.start')?.replaceChildren();
  if (position() >= length(s) - 0.05) { if (!s.question && state.i < slides.length - 1) { state.playing = true; return go(state.i + 1); } if (silent) silent.t = 0; else if (pending) pending.at = 0; else audio.currentTime = 0; }
  const fresh = position() < 0.5;
  state.playing = true;
  if (silent) silent.from = performance.now();
  else if (!pending) sound();
  if (fresh && s.gesture) avatar?.gesture(s.gesture);
  paint();
}

function pause() {
  if (silent) silent = { t: position(), from: 0 };
  audio.pause();
  state.playing = false;
  paint();
}
const toggle = () => (state.playing ? pause() : play());

function ended() {
  const s = slides[state.i];
  // A question waits for an answer. Everything else moves on after a short breath.
  if (s.question || state.i === slides.length - 1) return pause();
  const i = state.i;
  setTimeout(() => { if (state.playing && state.i === i) go(i + 1); }, 700);
}
audio.addEventListener('ended', ended);
setInterval(() => {
  if (!state.playing) return;
  if (silent?.from && position() > length(slides[state.i])) { silent = { t: length(slides[state.i]), from: 0 }; ended(); }
  paint();
}, 100);

addEventListener('keydown', (ev) => {
  if (ev.ctrlKey || ev.metaKey || ev.altKey || ev.target.closest('input, select')) return;
  if (ev.key === ' ' && !ev.target.closest('button, a')) { ev.preventDefault(); toggle(); }
  if (ev.key === 'ArrowRight') go(state.i + 1);
  if (ev.key === 'ArrowLeft') go(state.i - 1);
});

show(slides[0]);
load(slides[0], 0);
paint();
