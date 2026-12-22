// Full round trip against a small stand-in for Moodle: registration, launch, exercise, grade.
// With TOOL_URL and REGISTRATION_KEY, the tests use a server that is already running with an empty database (see test/worker.mjs).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createRemoteJWKSet, exportJWK, generateKeyPair, jwtVerify, SignJWT } from 'jose';
import { fileURLToPath } from 'node:url';
import { createApp } from '../server/app.js';
import { openDb } from '../server/db.js';
import { buildCase, reference } from '../engine/index.js';

const quiet = { warn() {}, error: console.error, log() {} };
const listen = (handler) => new Promise((ok) => { const s = http.createServer(handler).listen(0, '127.0.0.1', () => ok([s, `http://127.0.0.1:${s.address().port}`])); });
const CL = 'https://purl.imsglobal.org/spec/lti/claim/';
const ROLE = 'http://purl.imsglobal.org/vocab/lis/v2/';
const LEARNER = [`${ROLE}membership#Learner`], TEACHER = [`${ROLE}membership#Instructor`];

const REMOTE = process.env.TOOL_URL, KEY = process.env.REGISTRATION_KEY ?? 'key-1';
let db, tool, base, moodle, mUrl, keys, jwk, lti;
const scores = []; let registration, failScores = false, toolKeys;

before(async () => {
  keys = await generateKeyPair('RS256', { extractable: true });
  jwk = { ...(await exportJWK(keys.publicKey)), kid: 'm1', alg: 'RS256', use: 'sig' };
  [moodle, mUrl] = await listen(async (req, res) => {
    let body = ''; for await (const c of req) body += c;
    const json = (x, status = 200) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(x)); };
    const path = req.url.split('?')[0];
    if (path === '/openid') return json({ issuer: mUrl, authorization_endpoint: `${mUrl}/auth`, token_endpoint: `${mUrl}/token`, jwks_uri: `${mUrl}/certs`, registration_endpoint: `${mUrl}/reg` });
    if (path === '/reg') { registration = { auth: req.headers.authorization, body: JSON.parse(body) }; return json({ ...registration.body, client_id: 'client-1' }); }
    if (path === '/certs') return json({ keys: [jwk] });
    if (path === '/token') {
      const p = new URLSearchParams(body);
      try {
        const { payload } = await jwtVerify(p.get('client_assertion'), toolKeys, { issuer: 'client-1', subject: 'client-1', audience: `${mUrl}/token` });
        assert.ok(payload.jti); assert.equal(p.get('grant_type'), 'client_credentials');
        return json({ access_token: 'good', expires_in: 3600, token_type: 'Bearer' });
      } catch { return json({ error: 'invalid_client' }, 401); }
    }
    if (path === '/lineitems/7/lineitem/scores') {
      if (failScores === 'role') { res.writeHead(400); return res.end('Incorrect score received{}'); }
      if (failScores) return json({}, 503);
      assert.equal(req.headers.authorization, 'Bearer good'); assert.match(req.headers['content-type'], /vnd\.ims\.lis\.v1\.score\+json/);
      scores.push({ url: req.url, ...JSON.parse(body) }); return json({});
    }
    return json({}, 404);
  });
  if (REMOTE) base = REMOTE;
  else {
    db = openDb(':memory:');
    let app;
    [tool, base] = await listen((q, r) => app(q, r));
    ({ app, lti } = await createApp(db, { baseUrl: base, registrationKey: KEY, log: quiet, publicDir: fileURLToPath(new URL('../public', import.meta.url)) }));
  }
  toolKeys = createRemoteJWKSet(new URL(`${base}/lti/jwks`));
  const r = await fetch(`${base}/lti/register/${KEY}?openid_configuration=${encodeURIComponent(`${mUrl}/openid`)}&registration_token=reg-token`);
  assert.equal(r.status, 200);
});
after(() => { for (const s of [tool, moodle]) { s?.close(); s?.closeAllConnections(); } });

async function login() {
  const r = await fetch(`${base}/lti/login`, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ iss: mUrl, login_hint: '5', client_id: 'client-1', target_link_uri: `${base}/lti/launch`, lti_message_hint: 'h' }) });
  assert.equal(r.status, 303);
  return new URL(r.headers.get('location')).searchParams;
}
const token = (claims, { key = keys.privateKey, aud = 'client-1', iss = mUrl, exp = '5m' } = {}) => new SignJWT(claims).setProtectedHeader({ alg: 'RS256', kid: 'm1' }).setIssuer(iss).setAudience(aud).setIssuedAt().setExpirationTime(exp).sign(key);
const claims = (nonce, { sub = '5', roles = LEARNER, custom = { cases: 'assistant', threshold: '70' }, link = '7', type = 'LtiResourceLinkRequest', extra = {} } = {}) => ({
  nonce, sub, name: `Person ${sub}`, [`${CL}message_type`]: type, [`${CL}version`]: '1.3.0', [`${CL}deployment_id`]: '1', [`${CL}roles`]: roles,
  ...(type === 'LtiResourceLinkRequest' ? { [`${CL}resource_link`]: { id: link, title: 'Week 6' }, [`${CL}custom`]: custom,
    'https://purl.imsglobal.org/spec/lti-ags/claim/endpoint': { scope: ['https://purl.imsglobal.org/spec/lti-ags/scope/score'], lineitem: `${mUrl}/lineitems/7/lineitem?type_id=1` } } : {}), ...extra,
});
const send = (state, id_token) => fetch(`${base}/lti/launch`, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ state, id_token }) });
async function launch(opts) {
  const q = await login(), r = await send(q.get('state'), await token(claims(q.get('nonce'), opts)));
  assert.equal(r.status, 303, await r.text());
  const t = r.headers.get('location').split('#token=')[1];
  return async (path, body, method = body ? 'POST' : 'GET') => {
    const x = await fetch(`${base}/api${path}`, { method, headers: { Authorization: `Bearer ${t}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body && JSON.stringify(body) });
    return { status: x.status, body: await x.json() };
  };
}
const good = () => ({ ...reference(buildCase('assistant')) });

test('registration sends the tool settings and needs the private key', async () => {
  assert.equal(registration.auth, 'Bearer reg-token');
  assert.equal(registration.body.jwks_uri, `${base}/lti/jwks`);
  assert.equal((await fetch(`${base}/lti/register/wrong?openid_configuration=${mUrl}/openid`)).status, 403);
  assert.match((await fetch(base)).headers.get('content-security-policy'), new RegExp(`frame-ancestors 'self' ${mUrl}`));
  assert.ok(!('d' in (await (await fetch(`${base}/lti/jwks`)).json()).keys[0]), 'the private key must stay private');
});

test('a student launches, is rejected, then accepted, and Moodle gets the grade', async () => {
  const api = await launch();
  const me = (await api('/me')).body;
  assert.equal(me.mode, 'assignment'); assert.equal(me.role, 'student'); assert.equal(me.assignment.config.cases[0], 'assistant');
  const s = (await api('/studies', { caseId: 'assistant' })).body;
  assert.equal(s.reference, null);
  const bad = (await api(`/studies/${s.id}/attempts`, { params: { ...good(), n: 20 } })).body;
  assert.equal(bad.status, 'open'); assert.equal(bad.attempts[0].accepted, false); assert.equal(bad.reference, null); assert.equal(bad.grade.state, 'sent');
  assert.equal(scores.at(-1).scoreGiven, 0);
  const ok = (await api(`/studies/${s.id}/attempts`, { params: good() })).body;
  assert.equal(ok.status, 'accepted'); assert.deepEqual(ok.grade, { value: 100, state: 'sent' }); assert.ok(ok.reference);
  const sent = scores.at(-1);
  assert.equal(sent.userId, '5'); assert.equal(sent.scoreGiven, 100); assert.equal(sent.scoreMaximum, 100); assert.equal(sent.gradingProgress, 'FullyGraded');
  assert.match(sent.url, /\/lineitem\/scores\?type_id=1$/);
  assert.equal((await api(`/studies/${s.id}/attempts`, { params: good() })).status, 409);
  assert.equal((await api('/studies', { caseId: 'merit' })).status, 404);
  assert.equal((await api('/studies', { method: 'rct', field: 'cs' })).status, 409, 'no random study in this assignment');
});

test('attempts run out, and another student cannot open the study', async () => {
  const set = { custom: { cases: 'assistant', attempts: '2' }, link: '8' };
  const a = await launch({ sub: '8', ...set }), b = await launch({ sub: '9', ...set });
  const { id } = (await a('/studies', { caseId: 'assistant' })).body;
  assert.equal((await b(`/studies/${id}`)).status, 404);
  assert.equal((await a(`/studies/${id}/attempts`, { params: { n: 'x' } })).status, 400);
  await a(`/studies/${id}/attempts`, { params: { ...good(), n: 20 } });
  const last = (await a(`/studies/${id}/attempts`, { params: { ...good(), n: 20 } })).body;
  assert.equal(last.status, 'closed'); assert.ok(last.reference);
  assert.equal((await a('/studies', { caseId: 'assistant' })).body.id, id, 'a case cannot be restarted in an assignment');
});

test('random studies cannot be swapped for an easier one', async () => {
  const api = await launch({ sub: '10', custom: { random: '2', methods: 'rct,qual', fields: 'econ' }, link: '10' });
  const a = (await api('/studies', {})).body, b = (await api('/studies', {})).body;
  assert.equal(a.id, b.id); assert.equal(a.study.field, 'econ');
  await api(`/studies/${a.id}/giveup`, {});
  const c = (await api('/studies', {})).body;
  assert.notEqual(c.id, a.id); assert.notEqual(c.study.method, a.study.method, 'methods rotate');
});

test('a failed grade waits in the queue and is sent later', async () => {
  const api = await launch({ sub: '11', link: '11' });
  const s = (await api('/studies', { caseId: 'assistant' })).body;
  failScores = true;
  assert.equal((await api(`/studies/${s.id}/attempts`, { params: good() })).body.grade.state, 'queued');
  failScores = false;
  if (REMOTE) assert.equal((await fetch(`${base}/cdn-cgi/handler/scheduled`)).status, 200);
  else await lti.retryGrades();
  assert.equal(scores.at(-1).userId, '11'); assert.equal((await api('/me')).body.assignment.sent, true);
});

test('a refused grade tells the teacher why', async () => {
  const api = await launch({ sub: '13', link: '13' });
  const s = (await api('/studies', { caseId: 'assistant' })).body;
  failScores = 'role';
  try { assert.equal((await api(`/studies/${s.id}/attempts`, { params: good() })).body.grade.state, 'queued'); } finally { failScores = false; }
  const rows = (await (await launch({ sub: '3', roles: TEACHER, link: '13' }))('/results')).body;
  assert.match(rows[0].error, /not enrolled as a student/);
});

test('teachers see results, students do not', async () => {
  const t = await launch({ sub: '2', roles: TEACHER });
  const rows = (await t('/results')).body;
  assert.deepEqual(rows.map((r) => [r.name, r.grade, r.sent]), [['Person 5', 100, true]]);
  assert.equal((await t('/results/resend', {})).status, 200);
  assert.equal((await (await launch())('/results')).status, 403);
  const elsewhere = await launch({ sub: '12', roles: [...LEARNER, `${ROLE}institution/person#Instructor`] });
  assert.equal((await elsewhere('/me')).body.role, 'student');
});

test('a teacher can connect one Moodle course by hand', async () => {
  const post = (key, body) => fetch(`${base}/lti/connect/${key}`, { method: 'POST', body: new URLSearchParams(body) });
  assert.equal((await fetch(`${base}/lti/connect/wrong`)).status, 403);
  assert.match(await (await fetch(`${base}/lti/connect/${KEY}`)).text(), /\/lti\/jwks/);
  assert.equal((await post('wrong', { site: 'https://m.example', client_id: 'x' })).status, 403);
  assert.equal((await post(KEY, { site: 'moodle', client_id: 'x' })).status, 400);
  assert.equal((await post(KEY, { site: 'https://m.example', client_id: '' })).status, 400);
  for (const [site, root] of [['https://m.example/', 'https://m.example'], ['https://n.example/moodle/course/view.php?id=5', 'https://n.example/moodle']]) {
    assert.equal((await post(KEY, { site, client_id: ' abc ' })).status, 200);
    const r = await fetch(`${base}/lti/login?iss=${encodeURIComponent(root)}&login_hint=1&client_id=abc`, { redirect: 'manual' });
    assert.equal(r.status, 302); assert.ok(r.headers.get('location').startsWith(`${root}/mod/lti/auth.php?`));
  }
});

test('deep linking returns a signed choice', async () => {
  const opts = { type: 'LtiDeepLinkingRequest', roles: TEACHER, extra: { 'https://purl.imsglobal.org/spec/lti-dl/claim/deep_linking_settings': { deep_link_return_url: `${mUrl}/return`, data: 'abc' } } };
  const t = await launch(opts);
  assert.equal((await t('/me')).body.mode, 'setup');
  const { url, jwt } = (await t('/deeplink', { title: 'RD week', config: { cases: 'merit', random: 2, methods: 'rd', fields: 'cs', threshold: 80 } })).body;
  assert.equal(url, `${mUrl}/return`);
  const { payload } = await jwtVerify(jwt, toolKeys, { issuer: 'client-1', audience: mUrl });
  const item = payload['https://purl.imsglobal.org/spec/lti-dl/claim/content_items'][0];
  assert.equal(item.custom.cases, 'merit'); assert.equal(item.custom.threshold, '80'); assert.equal(item.lineItem.scoreMaximum, 100);
  assert.equal(payload['https://purl.imsglobal.org/spec/lti-dl/claim/data'], 'abc');
  const q = await login(), r = await send(q.get('state'), await token(claims(q.get('nonce'), { ...opts, roles: LEARNER })));
  assert.equal(r.status, 403);
});

test('forged, expired and repeated launches are refused', async () => {
  const other = await generateKeyPair('RS256');
  for (const [name, make] of Object.entries({
    'wrong key': (n) => token(claims(n), { key: other.privateKey }), 'wrong audience': (n) => token(claims(n), { aud: 'client-2' }),
    'wrong issuer': (n) => token(claims(n), { iss: 'https://evil.example' }), expired: (n) => token(claims(n), { exp: '-10m' }), 'wrong nonce': () => token(claims('other')),
    unsigned: async (n) => `${Buffer.from('{"alg":"none"}').toString('base64url')}.${Buffer.from(JSON.stringify({ ...claims(n), iss: mUrl, aud: 'client-1', exp: 9e9, iat: 1 })).toString('base64url')}.`,
  })) {
    const q = await login();
    assert.equal((await send(q.get('state'), await make(q.get('nonce')))).status, 401, name);
  }
  const q = await login(), jwt = await token(claims(q.get('nonce')));
  assert.equal((await send(q.get('state'), jwt)).status, 303);
  assert.equal((await send(q.get('state'), jwt)).status, 400, 'replay');
  assert.equal((await fetch(`${base}/lti/login?iss=https://unknown.example&login_hint=1`, { redirect: 'manual' })).status, 403);
});

test('practice works without Moodle, and expired visitors are removed', async () => {
  const { token: t } = await (await fetch(`${base}/api/practice`, { method: 'POST' })).json();
  const h = { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' };
  const s = await (await fetch(`${base}/api/studies`, { method: 'POST', headers: h, body: JSON.stringify({ method: 'did', field: 'ped' }) })).json();
  assert.equal(s.study.method, 'did'); assert.equal(s.threshold, 70);
  assert.equal((await fetch(`${base}/api/studies`, { method: 'POST', headers: h, body: JSON.stringify({ method: '__proto__' }) })).status, 400);
  assert.equal((await fetch(`${base}/api/me`)).status, 401);
  if (REMOTE) return;
  db.clean(Date.now() + 30 * 24 * 3600e3);
  assert.equal(db.get('SELECT COUNT(*) AS n FROM users WHERE platform_id IS NULL').n, 0);
  assert.equal(db.get('SELECT COUNT(*) AS n FROM users WHERE platform_id IS NOT NULL').n > 3, true);
});
