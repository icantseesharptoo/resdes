import express from 'express';
import { randomInt } from 'node:crypto';
import { buildCase, buildRandom, catalog, grade, publicView, reference, CASES, METHOD_IDS, FIELD_IDS } from '../engine/index.js';
import { hash, secret } from './store.js';
import { createLti, HttpError } from './lti.js';
import { gradeOf, PRACTICE, readConfig } from './config.js';

const PRACTICE_MS = 7 * 24 * 3600e3;

const escape = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const page = (title, text, script = '') => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escape(title)}</title>
<link rel="stylesheet" href="/style.css"></head><body><main class="message"><h1>${escape(title)}</h1><p>${escape(text)}</p>${script}</main></body></html>`;

/** `frames` are the learning platforms that may show the site inside a frame. */
export const securityHeaders = (frames) => ({
  'Content-Security-Policy': `default-src 'self'; img-src 'self' data: blob:; connect-src 'self' blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'self' ${frames.join(' ')}; frame-ancestors 'self' ${frames.join(' ')}`,
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin',
});

/** options: baseUrl, registrationKey, log, and publicDir if this app also serves the static files. */
export async function createApp(db, options) {
  const lti = await createLti(db, options);
  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.set(securityHeaders(lti.platformOrigins()));
    next();
  });
  app.get('/healthz', (req, res) => { db.get('SELECT 1'); res.json({ ok: true }); });

  // ---- LTI ----
  const form = express.urlencoded({ extended: false, limit: '200kb' });
  app.get('/lti/jwks', (req, res) => res.json(lti.jwks));
  app.get('/lti/login', (req, res) => res.redirect(lti.login(req.query)));
  app.post('/lti/login', form, (req, res) => res.redirect(303, lti.login(req.body ?? {})));
  app.post('/lti/launch', form, async (req, res) => {
    const token = await lti.launch(req.body ?? {});
    // The token travels in the fragment, so it never reaches a server log.
    res.redirect(303, `/#token=${token}`);
  });
  app.get('/lti/register/:key', async (req, res) => {
    await lti.register(req.params.key, req.query);
    res.send(page('Design Desk is connected', 'Close this window, then activate the tool in Moodle.', '<script src="/registered.js"></script>'));
  });

  // By hand, for a tool that a teacher adds to one course.
  app.get('/lti/connect/:key', (req, res) => {
    lti.checkKey(req.params.key);
    const copy = [['Tool URL', '/lti/launch'], ['Public keyset', '/lti/jwks'], ['Initiate login URL', '/lti/login'], ['Redirection URI(s)', '/lti/launch']];
    res.send(page('Connect a Moodle course', 'Add the tool in Moodle with these addresses. Then enter the address of Moodle and the client ID that Moodle shows in the tool settings.', `<dl class="facts">${copy.map(([a, b]) => `<div><dt>${a}</dt><dd>${escape(options.baseUrl + b)}</dd></div>`).join('')}</dl>
<form method="post" class="stack"><label class="field">Address of Moodle<input type="text" name="site" required placeholder="https://moodle.example.edu"></label>
<label class="field">Client ID<input type="text" name="client_id" required autocomplete="off"></label><div><button class="btn">Connect</button></div></form>`));
  });
  app.post('/lti/connect/:key', form, (req, res) => {
    const root = lti.connectMoodle(req.params.key, req.body ?? {});
    res.send(page('Moodle is connected', `${root} can now open Design Desk. Go back to your course and add the activity.`));
  });

  // ---- API ----
  const api = express.Router();
  api.use(express.json({ limit: '20kb' }));
  api.get('/catalog', (req, res) => res.json(catalog()));
  api.post('/practice', (req, res) => {
    const token = secret();
    db.tx(() => {
      const { id } = db.get('INSERT INTO users (name, created) VALUES (?, ?) RETURNING id', 'Visitor', Date.now());
      db.run('INSERT INTO sessions (token, user_id, role, expires) VALUES (?, ?, ?, ?)', hash(token), id, 'student', Date.now() + PRACTICE_MS);
    });
    res.status(201).json({ token });
  });

  api.use((req, res, next) => {
    const token = /^Bearer (.+)$/.exec(req.get('authorization') ?? '')?.[1];
    const s = token && db.get('SELECT s.*, u.name FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ? AND s.expires > ?', hash(token), Date.now());
    if (!s) throw new HttpError(401, 'Your session has ended.');
    req.session = s;
    if (s.assignment_id) {
      req.assignment = db.get('SELECT * FROM assignments WHERE id = ?', s.assignment_id);
      req.config = JSON.parse(req.assignment.config);
    }
    next();
  });

  const rules = (req) => req.config ?? PRACTICE;
  const mine = (req) => db.all(`SELECT id, case_id, method, field, status, best, json_extract(scenario, '$.title') AS title,
    (SELECT COUNT(*) FROM attempts WHERE study_id = studies.id) AS attempts FROM studies WHERE user_id = ? AND assignment_id IS ? ORDER BY id DESC LIMIT 200`, req.session.user_id, req.session.assignment_id);

  api.get('/me', (req, res) => {
    const s = req.session, studies = mine(req);
    const g = req.assignment && db.get('SELECT value, sent FROM grades WHERE user_id = ? AND assignment_id = ?', s.user_id, s.assignment_id);
    res.json({
      mode: s.deeplink ? 'setup' : s.assignment_id ? 'assignment' : 'practice', role: s.role, name: s.name, studies,
      rules: { threshold: rules(req).threshold, attempts: rules(req).attempts },
      assignment: req.assignment ? { title: req.assignment.title, course: req.assignment.course, config: req.config, gradebook: !!req.assignment.lineitem,
        grade: gradeOf(req.config, studies), sent: !!g && g.sent === g.value } : null,
    });
  });

  function studyView(req, row, extra = {}) {
    const s = JSON.parse(row.scenario), { threshold, attempts: max } = rules(req);
    const tries = db.all('SELECT params, score, accepted FROM attempts WHERE study_id = ? ORDER BY id', row.id)
      .map((a) => { const params = JSON.parse(a.params); return { params, score: a.score, accepted: !!a.accepted, result: grade(s, params).result }; });
    return { id: row.id, status: row.status, best: row.best, threshold, left: Math.max(0, max - tries.length), study: publicView(s), attempts: tries,
      reference: row.status === 'open' ? null : reference(s), ...extra };
  }
  const own = (req) => {
    const row = /^\d{1,12}$/.test(req.params.id) && db.get('SELECT * FROM studies WHERE id = ? AND user_id = ? AND assignment_id IS ?', Number(req.params.id), req.session.user_id, req.session.assignment_id);
    if (!row) throw new HttpError(404, 'This study was not found.');
    return row;
  };
  const create = (req, scenario, caseId) => db.get(`INSERT INTO studies (user_id, assignment_id, case_id, method, field, scenario, created) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING *`,
    req.session.user_id, req.session.assignment_id, caseId, scenario.method, scenario.field, JSON.stringify(scenario), Date.now());
  const noSetup = (req) => { if (req.session.deeplink) throw new HttpError(403, 'Finish the set-up first.'); };

  api.post('/studies', (req, res) => {
    noSetup(req);
    const { caseId, method, field } = req.body ?? {}, cfg = req.config, studies = mine(req);
    if (caseId !== undefined) {
      if (!CASES.some((c) => c.id === caseId) || (cfg && !cfg.cases.includes(caseId))) throw new HttpError(404, 'This case is not part of the assignment.');
      const old = cfg ? studies.find((s) => s.case_id === caseId) : studies.find((s) => s.case_id === caseId && s.status === 'open');
      const row = old ? db.get('SELECT * FROM studies WHERE id = ?', old.id) : create(req, buildCase(caseId), caseId);
      return res.json(studyView(req, row));
    }
    let m = method, f = field;
    if (cfg) {
      const random = studies.filter((s) => !s.case_id), open = random.find((s) => s.status === 'open');
      if (open) return res.json(studyView(req, db.get('SELECT * FROM studies WHERE id = ?', open.id))); // no shopping for an easy study
      if (random.filter((s) => s.status === 'accepted').length >= cfg.random) throw new HttpError(409, 'You have finished the random studies of this assignment.');
      const rarest = (ids, key) => { // rotate through methods and fields
        const n = (id) => random.filter((s) => s[key] === id).length, low = Math.min(...ids.map(n)), pool = ids.filter((id) => n(id) === low);
        return pool[randomInt(pool.length)];
      };
      m = rarest(cfg.methods, 'method'); f = rarest(cfg.fields, 'field');
    } else {
      m ??= METHOD_IDS[randomInt(METHOD_IDS.length)]; f ??= FIELD_IDS[randomInt(FIELD_IDS.length)];
      if (!METHOD_IDS.includes(m) || !FIELD_IDS.includes(f)) throw new HttpError(400, 'Unknown method or field.');
    }
    return res.status(201).json(studyView(req, create(req, buildRandom(m, f, randomInt(2 ** 32)), null)));
  });
  api.get('/studies/:id', (req, res) => res.json(studyView(req, own(req))));

  /** Store the grade and tell the platform about it. */
  async function saveGrade(req) {
    if (!req.assignment || req.session.role === 'teacher') return null;
    const value = gradeOf(req.config, mine(req)), { user_id: u, assignment_id: a } = req.session;
    db.run('INSERT INTO grades (user_id, assignment_id, value) VALUES (?, ?, ?) ON CONFLICT (user_id, assignment_id) DO UPDATE SET value = excluded.value', u, a, value);
    return { value, state: await lti.sendGrade(u, a) };
  }

  api.post('/studies/:id/attempts', async (req, res) => {
    const { threshold, attempts: max } = rules(req);
    const row = db.tx(() => {
      const r = own(req);
      if (r.status !== 'open') throw new HttpError(409, 'This study is already finished.');
      let out;
      try { out = grade(JSON.parse(r.scenario), req.body?.params); } catch (e) { throw new HttpError(400, e.message); }
      const { score } = out.result, accepted = score >= threshold;
      db.run('INSERT INTO attempts (study_id, params, score, accepted, created) VALUES (?, ?, ?, ?, ?)', r.id, JSON.stringify(out.params), score, accepted ? 1 : 0, Date.now());
      const { n } = db.get('SELECT COUNT(*) AS n FROM attempts WHERE study_id = ?', r.id);
      return db.get('UPDATE studies SET best = MAX(best, ?), status = ? WHERE id = ? RETURNING *', score, accepted ? 'accepted' : n >= max ? 'closed' : 'open', r.id);
    });
    res.json(studyView(req, row, { grade: await saveGrade(req) }));
  });
  api.post('/studies/:id/giveup', async (req, res) => {
    const r = own(req);
    if (r.status !== 'open') throw new HttpError(409, 'This study is already finished.');
    const row = db.get("UPDATE studies SET status = 'closed' WHERE id = ? RETURNING *", r.id);
    res.json(studyView(req, row, { grade: await saveGrade(req) }));
  });

  // ---- teachers ----
  const teacher = (req, res, next) => { if (req.session.role !== 'teacher' || !req.assignment) throw new HttpError(403, 'This page is for teachers.'); next(); };
  api.get('/results', teacher, (req, res) => {
    const rows = db.all(`SELECT u.id, u.name, s.case_id, s.status, s.best, (SELECT COUNT(*) FROM attempts WHERE study_id = s.id) AS attempts
      FROM studies s JOIN users u ON u.id = s.user_id WHERE s.assignment_id = ? AND u.id NOT IN (SELECT user_id FROM sessions WHERE assignment_id = ? AND role = 'teacher') ORDER BY u.name`, req.assignment.id, req.assignment.id);
    const grades = new Map(db.all('SELECT * FROM grades WHERE assignment_id = ?', req.assignment.id).map((g) => [g.user_id, g]));
    const people = new Map();
    for (const r of rows) { if (!people.has(r.id)) people.set(r.id, { name: r.name, studies: [] }); people.get(r.id).studies.push(r); }
    res.json([...people].map(([id, p]) => ({
      name: p.name, accepted: p.studies.filter((s) => s.status === 'accepted').length, started: p.studies.length,
      attempts: p.studies.reduce((a, s) => a + s.attempts, 0), grade: gradeOf(req.config, p.studies),
      sent: grades.get(id)?.sent === gradeOf(req.config, p.studies), error: grades.get(id)?.error ?? null,
    })));
  });
  api.post('/results/resend', teacher, async (req, res) => { // also applies changed assignment settings
    const ids = db.all('SELECT user_id FROM grades WHERE assignment_id = ?', req.assignment.id).map((g) => g.user_id);
    for (const u of ids) {
      const studies = db.all('SELECT case_id, status, best FROM studies WHERE user_id = ? AND assignment_id = ?', u, req.assignment.id);
      db.run('UPDATE grades SET value = ? WHERE user_id = ? AND assignment_id = ?', gradeOf(req.config, studies), u, req.assignment.id);
    }
    res.json({ tried: await lti.retryGrades(req.assignment.id) });
  });
  api.post('/deeplink', async (req, res) => {
    if (!req.session.deeplink) throw new HttpError(403, 'Open this page from “Select content” in Moodle.');
    const title = String(req.body?.title ?? '').trim().slice(0, 200) || 'Research design exercises';
    res.json(await lti.deepLink(req.session, readConfig(req.body?.config ?? {}), title));
  });
  api.use((req, res) => res.status(404).json({ error: 'Not found.' }));
  app.use('/api', api);

  if (options.publicDir) app.use(express.static(options.publicDir, { extensions: ['html'] }));
  app.use((req, res) => res.status(404).send(page('Page not found', 'Check the address, or go back to the start page.')));
  app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
    const status = err.status ?? err.statusCode ?? 500;
    if (status >= 500) (options.log ?? console).error(err);
    const message = err instanceof HttpError ? err.message : status < 500 ? 'The request could not be read.' : 'Something went wrong on the server. Try again in a moment.';
    if (req.originalUrl.startsWith('/api')) res.status(status).json({ error: message });
    else res.status(status).send(page('That did not work', message));
  });
  return { app, lti };
}
