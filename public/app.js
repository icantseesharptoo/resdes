import { h, num } from './dom.js';
import { costOf } from './shared/cost.js';
import { sketch, resultPlot } from './visuals.js';

const view = document.getElementById('view'), nav = document.getElementById('nav');
const store = { // storage can be blocked inside frames, so keep a copy in memory
  mem: new Map(),
  get(area, k) { try { return window[area].getItem(k) ?? this.mem.get(k); } catch { return this.mem.get(k); } },
  set(area, k, v) { this.mem.set(k, v); try { window[area].setItem(k, v); } catch { /* memory only */ } },
};
let token = null, course = false, me, catalog;

async function api(path, body) {
  const r = await fetch(`/api${path}`, { method: body ? 'POST' : 'GET', headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body && JSON.stringify(body) });
  const data = await r.json().catch(() => ({ error: 'The server sent no answer.' }));
  if (!r.ok) throw Object.assign(new Error(data.error), { status: r.status });
  return data;
}

async function start() {
  const launched = /^#token=([\w-]+)/.exec(location.hash)?.[1];
  if (launched) { store.set('sessionStorage', 'token', launched); history.replaceState(null, '', '/#home'); }
  token = store.get('sessionStorage', 'token') ?? null; course = !!token;
  token ??= store.get('localStorage', 'practice') ?? null;
  catalog = await api('/catalog');
  try { if (!token) throw Object.assign(new Error(), { status: 401 }); me = await api('/me'); } catch (e) {
    if (e.status !== 401) throw e;
    if (course) return show(h('div', { className: 'message' }, h('h1', {}, 'Your session has ended'), h('p', {}, 'Open the activity again in Moodle. Your work is saved.')));
    ({ token } = await api('/practice', {}));
    store.set('localStorage', 'practice', token);
    me = await api('/me');
  }
  addEventListener('hashchange', route);
  return route();
}

const show = (...nodes) => { view.replaceChildren(...nodes); };
const fail = (e) => show(h('div', { className: 'message' }, h('h1', {}, 'That did not work'), h('p', {}, e.message), h('p', {}, h('a', { href: '#home' }, 'Back to the start'))));
const method = (id) => catalog.methods.find((m) => m.id === id);
const STATUS = { open: 'Open', accepted: 'Accepted', closed: 'Not accepted' };
const tag = (s) => h('span', { className: `tag ${s}` }, STATUS[s]);

async function route() {
  const [name, id] = location.hash.slice(1).split('/');
  const links = me.mode === 'setup' ? [] : [['#home', me.mode === 'assignment' ? 'Assignment' : 'Studies'], ...(me.mode === 'assignment' && me.role === 'teacher' ? [['#results', 'Results']] : []), ['/demo/', 'Demo lesson']];
  nav.replaceChildren(...links.map(([href, t]) => h('a', { href, ...(href === `#${name || 'home'}` ? { ariaCurrent: 'page' } : {}), ...(href[0] === '/' && course ? { target: '_blank' } : {}) }, t)));
  try {
    if (me.mode === 'setup') setup();
    else if (name === 'study' && id) renderStudy(await api(`/studies/${id}`));
    else if (name === 'results') await results();
    else { me = await api('/me'); if (me.mode === 'assignment') assignment(); else home(); }
    window.scrollTo(0, 0); view.focus({ preventScroll: true });
  } catch (e) { fail(e); }
}

async function open(body, button) {
  if (button) button.disabled = true;
  try { const s = await api('/studies', body); location.hash = `#study/${s.id}`; } catch (e) { fail(e); }
}

// ---- practice start page ----
let field = 'all';
function home() {
  const m = h('select', {}, h('option', { value: '' }, 'Any method'), catalog.methods.map((x) => h('option', { value: x.id }, `${x.title} (week ${x.week})`)));
  const f = h('select', {}, h('option', { value: '' }, 'Any field'), Object.entries(catalog.fields).map(([k, v]) => h('option', { value: k }, v)));
  const cards = h('ul', { className: 'cases' }), seg = h('div', { className: 'seg' });
  const paint = () => {
    seg.replaceChildren(...[['all', 'All fields'], ...Object.entries(catalog.fields)].map(([k, v]) => h('button', { type: 'button', ariaPressed: String(field === k), onclick: () => { field = k; paint(); } }, v)));
    cards.replaceChildren(...catalog.cases.filter((c) => field === 'all' || c.field === field).map((c) => h('li', {}, h('button', { className: 'case', type: 'button', onclick: (e) => open({ caseId: c.id }, e.currentTarget) },
      h('span', { className: 'kind' }, method(c.method).title), h('b', {}, c.title), h('span', { className: 'soft' }, `${catalog.fields[c.field]}. Inspired by: ${c.inspired}`)))));
  };
  paint();
  show(h('section', { className: 'intro' }, h('h1', {}, 'Plan the study, then find out if it holds'),
    h('p', {}, `Read a case, set the parameters of the design, and submit it. A design needs ${me.rules.threshold} points to be accepted, and you have ${me.rules.attempts} attempts.`)),
  h('div', { className: 'stack' },
    h('form', { className: 'sheet generator', onsubmit: (e) => { e.preventDefault(); open({ ...(m.value ? { method: m.value } : {}), ...(f.value ? { field: f.value } : {}) }, e.submitter); } },
      h('h2', {}, 'Random study'), h('p', { className: 'wide soft' }, 'You get a new situation with new numbers each time.'),
      h('label', { className: 'field' }, 'Method', m), h('label', { className: 'field' }, 'Field', f), h('button', { className: 'btn' }, 'Create a study')),
    h('section', {}, h('div', { className: 'filter' }, h('h2', {}, 'Cases'), seg), cards),
    me.studies.length ? h('section', {}, h('h2', {}, 'Your studies'), h('p', { className: 'soft' }, 'Practice work stays in this browser for seven days.'), studyList(me.studies)) : null));
}
const studyList = (list) => h('ul', { className: 'list' }, list.map((s) => h('li', {}, h('a', { href: `#study/${s.id}` }, s.title), h('span', { className: 'soft' }, `${method(s.method).title}, ${catalog.fields[s.field]}`), h('span', { className: 'soft' }, s.attempts ? `best ${s.best}` : 'not submitted'), tag(s.status))));

// ---- assignment in Moodle ----
function assignment() {
  const a = me.assignment, c = a.config, random = me.studies.filter((s) => !s.case_id), done = random.filter((s) => s.status === 'accepted').length, openOne = random.find((s) => s.status === 'open');
  const sent = me.role === 'teacher' ? 'You are a teacher here, so your own work is not graded.' : !a.gradebook ? 'This activity has no column in the Moodle gradebook.' : a.sent ? 'Moodle has this grade.' : me.studies.some((s) => s.attempts) ? 'The grade is waiting to be sent to Moodle.' : 'Your grade goes to Moodle after each submission.';
  show(h('section', { className: 'intro' }, h('h1', {}, a.title || 'Research design'), h('p', {}, `A design needs ${c.threshold} points to be accepted, and you have ${c.attempts} attempts for each study.`)),
    h('div', { className: 'stack' },
      h('section', { className: 'sheet total' }, h('div', {}, h('strong', {}, `${a.grade}%`), h('div', { className: 'soft' }, c.grading === 'score' ? 'average score' : 'of the studies accepted')), h('div', { className: 'bar' }, h('i', { style: `width:${a.grade}%` })), h('p', { className: 'soft' }, sent)),
      c.cases.length ? h('section', {}, h('h2', {}, 'Cases'), h('ul', { className: 'list' }, c.cases.map((id) => {
        const k = catalog.cases.find((x) => x.id === id), s = me.studies.find((x) => x.case_id === id);
        return h('li', {}, h('b', {}, k.title), h('span', { className: 'soft' }, `${method(k.method).title}, ${catalog.fields[k.field]}`), s ? tag(s.status) : null,
          h('button', { className: 'btn plain', type: 'button', onclick: (e) => open({ caseId: id }, e.currentTarget) }, !s ? 'Start' : s.status === 'open' ? 'Continue' : 'View'));
      }))) : null,
      c.random ? h('section', {}, h('h2', {}, 'Random studies'), h('p', { className: 'soft' }, `${Math.min(done, c.random)} of ${c.random} accepted. If a study is not accepted, you get a new one.`),
        random.length ? studyList(random) : null,
        done < c.random ? h('p', { style: 'margin-top:1rem' }, h('button', { className: 'btn', type: 'button', onclick: (e) => open({}, e.currentTarget) }, openOne ? 'Continue' : random.length ? 'Next study' : 'Start')) : null) : null));
}

// ---- one study ----
function renderStudy(d, fresh = false) {
  const s = d.study, last = d.attempts.at(-1), done = d.status !== 'open';
  const p = Object.fromEntries(s.params.map((q) => [q.id, last ? last.params[q.id] : q.type === 'range' ? q.start : q.type === 'multi' ? [] : null]));
  const message = h('p', { className: 'error', role: 'alert' }), cost = s.cost ? h('div', { className: 'cost' }) : null;
  const inputs = {};
  const pic = sketch(s.visual, (id, value) => { if (done) return; p[id] = p[id].includes(value) ? p[id].filter((x) => x !== value) : [...p[id], value]; changed(); });
  function changed() {
    pic?.update(p);
    for (const q of s.params) if (q.type === 'multi') for (const el of inputs[q.id]) el.checked = p[q.id].includes(el.value);
    if (cost) {
      const c = costOf(s.method, s.cost, p), b = s.cost.budget, f = (x) => (s.cost.unit === 'hours' ? `${num(x, 0)} hours` : `$${num(x, 0)}`);
      cost.className = `cost${c > b ? ' over' : ''}`;
      cost.replaceChildren(h('div', {}, h('b', {}, f(c)), ` of ${f(b)}${c > b ? ', over budget' : ''}`), h('div', { className: 'bar' }, h('i', { style: `width:${Math.min(100, (100 * c) / b)}%` })));
    }
  }
  const control = (q) => {
    if (q.type === 'range') {
      const snap = (v) => +(q.min + Math.round((Math.min(q.max, Math.max(q.min, v)) - q.min) / q.step) * q.step).toFixed(6);
      const slide = h('input', { type: 'range', min: q.min, max: q.max, step: q.step, value: p[q.id], disabled: done, ariaLabel: q.label, oninput: () => { p[q.id] = Number(slide.value); box.value = slide.value; changed(); } });
      const box = h('input', { type: 'number', min: q.min, max: q.max, step: 'any', value: p[q.id], disabled: done, ariaLabel: `${q.label}, exact value`, onchange: () => { const v = Number.parseFloat(box.value); p[q.id] = snap(Number.isFinite(v) ? v : q.min); slide.value = box.value = p[q.id]; changed(); } });
      slide.value = p[q.id];
      return h('div', { className: 'slider' }, h('div', { className: 'plabel' }, q.label, h('span', { className: 'soft', style: 'font-weight:400' }, ` (${q.unit})`)), h('div', {}, slide, h('div', { className: 'ends' }, h('span', {}, num(q.min)), h('span', {}, num(q.max)))), box);
    }
    inputs[q.id] = q.options.map((o) => h('input', { type: q.type === 'multi' ? 'checkbox' : 'radio', name: q.id, value: o.value, disabled: done, checked: q.type === 'multi' ? p[q.id].includes(o.value) : p[q.id] === o.value,
      onchange: (e) => { if (q.type === 'multi') p[q.id] = e.target.checked ? [...p[q.id], o.value] : p[q.id].filter((x) => x !== o.value); else p[q.id] = o.value; changed(); } }));
    return h('fieldset', {}, h('legend', {}, q.label), h('div', { className: `options${q.options.every((o) => o.label.length < 30) ? ' two' : ''}` }, q.options.map((o, i) => h('label', {}, inputs[q.id][i], h('span', {}, o.label)))));
  };
  async function submit(e) {
    e.preventDefault();
    const missing = s.params.find((q) => q.type === 'choice' && p[q.id] === null);
    if (missing) { message.textContent = `Choose an option for “${missing.label}”.`; inputs[missing.id][0].focus(); return; }
    message.textContent = ''; e.submitter.disabled = true;
    try {
      renderStudy(await api(`/studies/${d.id}/attempts`, { params: p }), true);
      document.getElementById('result').scrollIntoView({ block: 'start' });
    } catch (err) { message.textContent = err.message; e.submitter.disabled = false; }
  }
  const giveUp = async (e) => {
    const b = e.currentTarget;
    if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'Finish without acceptance?'; return; }
    b.disabled = true;
    try { renderStudy(await api(`/studies/${d.id}/giveup`, {}), true); } catch (err) { message.textContent = err.message; }
  };
  show(h('div', { className: 'study' },
    h('section', { className: 'brief' }, h('div', {}, h('p', { className: 'soft' }, `${s.methodTitle}, ${catalog.fields[s.field]}`), h('h1', {}, s.title)), h('p', {}, s.story), h('p', { className: 'question' }, s.question),
      s.facts.length ? h('dl', { className: 'facts' }, s.facts.map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, v)))) : null,
      h('details', {}, h('summary', {}, 'Help with this method'), h('p', {}, s.help)),
      s.inspired ? h('p', { className: 'soft' }, `Inspired by: ${s.inspired}. The numbers are simplified for teaching.`) : null),
    h('div', { className: 'board' },
      last || done ? result(d, last, fresh) : null,
      h('form', { className: 'sheet params', onsubmit: submit }, h('h2', {}, done ? 'Your last design' : last ? 'Improve your design' : 'Your design'), pic?.node, s.params.map(control), cost,
        done ? null : h('div', { className: 'submit' }, h('button', { className: 'btn' }, 'Submit design'), h('span', { className: 'soft' }, `${d.left} ${d.left === 1 ? 'attempt' : 'attempts'} left`), last ? h('button', { className: 'btn plain', type: 'button', onclick: giveUp }, 'Show a good design') : null, message)))));
  changed();
}

function result(d, last, fresh) {
  const r = last?.result, yes = d.status === 'accepted', label = (q, v) => (q.type === 'range' ? `${num(v)} ${q.unit}` : q.type === 'multi' ? v.map((x) => q.options.find((o) => o.value === x).label).join(', ') : q.options.find((o) => o.value === v).label);
  const random = !d.study.caseId, again = () => (course ? open({}) : open({ method: d.study.method, field: d.study.field }));
  return h('section', { className: 'sheet result', id: 'result', ariaLive: 'polite' },
    r ? [h('div', { className: 'stamp-row' }, h('div', { className: `stamp${yes ? ' yes' : ''}${fresh ? ' fresh' : ''}` }, yes ? 'Accepted' : 'Not accepted'), h('div', { className: 'points' }, h('b', {}, last.score), ` of 100 points, ${d.threshold} needed`)),
      r.fatal.length ? h('div', { className: 'fatal' }, h('b', {}, 'A serious problem limits your score'), r.fatal.map((t) => h('p', {}, t))) : null,
      h('ul', { className: 'crits' }, r.criteria.map((c) => h('li', { className: c.score >= 0.99 ? 'full' : c.score < 0.5 ? 'low' : '' }, h('h3', {}, c.label), h('span', { className: 'soft' }, `${Math.round(c.score * c.weight)} of ${c.weight}`), h('div', { className: 'bar' }, h('i', { style: `width:${c.score * 100}%` })), h('p', {}, c.message)))),
      r.plot ? h('figure', { className: 'plot' }, h('h3', {}, r.plot.title), resultPlot(r.plot), h('figcaption', { className: 'soft' }, 'The orange dot is your design.')) : null,
      d.attempts.length > 1 ? h('p', { className: 'past' }, 'Your attempts:', d.attempts.map((a) => h('span', { className: `tag${a.accepted ? ' accepted' : ''}` }, a.score))) : null] : h('h2', {}, 'You finished without submitting a design'),
    d.grade?.state === 'queued' ? h('p', { className: 'soft' }, 'Your work is saved. Moodle did not answer, so the grade will be sent again in a few minutes.') : null,
    d.reference ? h('details', { open: !yes }, h('summary', {}, 'One good design'), h('dl', { className: 'facts' }, d.study.params.map((q) => h('div', {}, h('dt', {}, q.label), h('dd', {}, label(q, d.reference[q.id])))))) : null,
    d.status !== 'open' ? h('div', { className: 'row' }, random && !course ? h('button', { className: 'btn', type: 'button', onclick: again }, 'New study of this kind') : null, h('a', { className: random && !course ? 'btn plain' : 'btn', href: '#home' }, course ? 'Back to the assignment' : 'All studies')) : null);
}

// ---- teachers ----
async function results() {
  const rows = await api('/results');
  const csv = () => {
    const cell = (x) => { const t = String(x); return `"${(/^[=+\-@\t\r]/.test(t) ? `'${t}` : t).replaceAll('"', '""')}"`; };
    const body = [['Name', 'Grade', 'Accepted', 'Started', 'Attempts'], ...rows.map((r) => [r.name, r.grade, r.accepted, r.started, r.attempts])].map((r) => r.map(cell).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['\ufeff', body], { type: 'text/csv' }));
    h('a', { href: url, download: 'design-desk-results.csv' }).click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  show(h('section', { className: 'intro' }, h('h1', {}, 'Results'), h('p', {}, me.assignment.gradebook ? 'Grades go to Moodle after each submission. If one is missing there, send all waiting grades again.' : 'This activity has no gradebook column. In Moodle, allow the tool to send grades, and open the activity again.')),
    rows.length ? h('div', { className: 'sheet scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ['Student', 'Grade', 'Accepted', 'Started', 'Attempts', 'Moodle'].map((t) => h('th', { scope: 'col' }, t)))),
      h('tbody', {}, rows.map((r) => h('tr', {}, h('td', {}, r.name), h('td', {}, `${r.grade}%`), h('td', {}, r.accepted), h('td', {}, r.started), h('td', {}, r.attempts), h('td', {}, r.sent ? 'sent' : r.error ? `waiting (${r.error})` : 'waiting')))))) : h('p', {}, 'No student has started yet.'),
    h('div', { className: 'row', style: 'margin-top:1rem' }, h('button', { className: 'btn', type: 'button', onclick: async (e) => { e.currentTarget.disabled = true; try { await api('/results/resend', {}); await results(); } catch (x) { fail(x); } } }, 'Send waiting grades'), h('button', { className: 'btn plain', type: 'button', onclick: csv }, 'Download as CSV')));
}

function setup() {
  const title = h('input', { type: 'text', value: 'Research design exercises', maxLength: 200 });
  const nums = { random: [0, 12, 3], threshold: [50, 95, 70], attempts: [1, 10, 4] };
  const n = Object.fromEntries(Object.entries(nums).map(([k, [min, max, value]]) => [k, h('input', { type: 'number', min, max, value, required: true })]));
  const grading = h('select', {}, h('option', { value: 'accepted' }, 'Share of accepted studies'), h('option', { value: 'score' }, 'Average score'));
  const checks = (items, on) => { const els = items.map(([value]) => h('input', { type: 'checkbox', value, checked: on })); return { els, node: h('div', { className: 'options two' }, items.map(([, t], i) => h('label', {}, els[i], h('span', {}, t)))), get value() { return els.filter((e) => e.checked).map((e) => e.value).join(','); } }; };
  const cases = checks(catalog.cases.map((c) => [c.id, `${c.title} (${method(c.method).title})`]), false), methods = checks(catalog.methods.map((m) => [m.id, `${m.title}, week ${m.week}`]), true), fields = checks(Object.entries(catalog.fields), true);
  const message = h('p', { className: 'error', role: 'alert' });
  const save = async (e) => {
    e.preventDefault(); message.textContent = '';
    if (!cases.value && Number(n.random.value) === 0) { message.textContent = 'Choose at least one case or one random study.'; return; }
    if (Number(n.random.value) > 0 && (!methods.value || !fields.value)) { message.textContent = 'Choose at least one method and one field for the random studies.'; return; }
    try {
      const { url, jwt } = await api('/deeplink', { title: title.value, config: { cases: cases.value, methods: methods.value, fields: fields.value, grading: grading.value, ...Object.fromEntries(Object.entries(n).map(([k, el]) => [k, el.value])) } });
      const f = h('form', { method: 'post', action: url }, h('input', { type: 'hidden', name: 'JWT', value: jwt })); document.body.append(f); f.submit();
    } catch (x) { message.textContent = x.message; }
  };
  show(h('form', { className: 'setup', onsubmit: save }, h('h1', {}, 'Set up an assignment'), h('label', { className: 'field' }, 'Title', title),
    h('fieldset', {}, h('legend', {}, 'Cases: the same numbers for every student'), cases.node),
    h('label', { className: 'field', style: 'max-width:16rem' }, 'Random studies for each student', n.random),
    h('fieldset', {}, h('legend', {}, 'Methods for the random studies'), methods.node), h('fieldset', {}, h('legend', {}, 'Fields for the random studies'), fields.node),
    h('div', { className: 'pair' }, h('label', { className: 'field' }, 'Points needed for acceptance', n.threshold), h('label', { className: 'field' }, 'Attempts per study', n.attempts), h('label', { className: 'field' }, 'Grade', grading)),
    h('div', { className: 'row' }, h('button', { className: 'btn' }, 'Save in Moodle'), message)));
}

start().catch(fail);
