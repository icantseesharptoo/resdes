// LTI 1.3 tool: login, launch, dynamic registration, deep linking, and grade passback (AGS).
import { calculateJwkThumbprint, createRemoteJWKSet, exportJWK, exportPKCS8, generateKeyPair, importPKCS8, jwtVerify, SignJWT } from 'jose';
import { createPublicKey, timingSafeEqual } from 'node:crypto';
import { hash, secret } from './store.js';
import { readConfig, toCustom } from './config.js';

const CLAIM = 'https://purl.imsglobal.org/spec/lti/claim/';
const DL = 'https://purl.imsglobal.org/spec/lti-dl/claim/';
const AGS = 'https://purl.imsglobal.org/spec/lti-ags/claim/endpoint';
const SCORE_SCOPE = 'https://purl.imsglobal.org/spec/lti-ags/scope/score';
const TOOL = 'https://purl.imsglobal.org/spec/lti-tool-configuration';
// Teachers of this course, or administrators of the site. Being a teacher somewhere else is not enough.
const TEACHER = /\/membership#(Instructor|ContentDeveloper|Administrator)$|\/membership\/Instructor#TeachingAssistant$|\/(institution|system)\/person#(Administrator|SysAdmin)$/;
const SESSION_MS = 8 * 3600e3;
const TIMEOUT_MS = 10e3;

export class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }

const same = (a, b) => timingSafeEqual(Buffer.from(hash(String(a))), Buffer.from(hash(String(b))));

export async function createLti(db, { baseUrl, registrationKey, log = console }) {
  // ---- our signing key, created once and kept in the database ----
  if (!db.get("SELECT 1 FROM settings WHERE key = 'private_key'")) {
    const { privateKey } = await generateKeyPair('RS256', { extractable: true });
    const pem = await exportPKCS8(privateKey);
    db.setting('private_key', () => pem);
  }
  const pem = db.setting('private_key', () => { throw new Error('missing key'); });
  const signingKey = await importPKCS8(pem, 'RS256');
  const publicJwk = await exportJWK(createPublicKey(pem));
  const kid = await calculateJwkThumbprint(publicJwk);
  const sign = (claims, { issuer, audience, subject }) => {
    const jwt = new SignJWT(claims).setProtectedHeader({ alg: 'RS256', kid, typ: 'JWT' })
      .setIssuer(issuer).setAudience(audience).setIssuedAt().setExpirationTime('5m').setJti(secret(16));
    return (subject ? jwt.setSubject(subject) : jwt).sign(signingKey);
  };

  const keySets = new Map(), tokens = new Map();
  const keySet = (url) => { if (!keySets.has(url)) keySets.set(url, createRemoteJWKSet(new URL(url))); return keySets.get(url); };

  function savePlatform({ issuer, client_id, auth_url, token_url, jwks_url, audience = null }) {
    for (const [k, v] of Object.entries({ issuer, client_id, auth_url, token_url, jwks_url })) if (!v || typeof v !== 'string') throw new HttpError(400, `The platform settings have no ${k}.`);
    for (const u of [auth_url, token_url, jwks_url]) if (!/^https?:$/.test(new URL(u).protocol)) throw new HttpError(400, 'Platform addresses must start with http or https.');
    db.run(`INSERT INTO platforms (issuer, client_id, auth_url, token_url, jwks_url, audience) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT (issuer, client_id) DO UPDATE SET auth_url = excluded.auth_url, token_url = excluded.token_url, jwks_url = excluded.jwks_url, audience = excluded.audience`,
    issuer, client_id, auth_url, token_url, jwks_url, audience);
  }

  /** Addresses that may show this tool inside a frame. */
  const platformOrigins = () => [...new Set(db.all('SELECT auth_url FROM platforms').map((p) => new URL(p.auth_url).origin))];

  // ---- step 1: the platform asks us to start a login ----
  function login(q) {
    if (!q.iss || !q.login_hint) throw new HttpError(400, 'This address is for a learning platform such as Moodle.');
    const found = db.all('SELECT * FROM platforms WHERE issuer = ? AND (? IS NULL OR client_id = ?)', String(q.iss), q.client_id ?? null, q.client_id ?? null);
    if (found.length !== 1) log.warn('Login from an unknown platform:', String(q.iss).slice(0, 200), String(q.client_id ?? '').slice(0, 100));
    if (found.length !== 1) throw new HttpError(403, 'This learning platform is not registered with the tool.');
    const p = found[0], state = secret(), nonce = secret();
    db.run('INSERT INTO states (state, nonce, platform_id, expires) VALUES (?, ?, ?, ?)', hash(state), nonce, p.id, Date.now() + 10 * 60e3);
    const url = new URL(p.auth_url);
    const params = {
      scope: 'openid', response_type: 'id_token', response_mode: 'form_post', prompt: 'none', client_id: p.client_id,
      redirect_uri: `${baseUrl}/lti/launch`, login_hint: String(q.login_hint), state, nonce,
      ...(q.lti_message_hint ? { lti_message_hint: String(q.lti_message_hint) } : {}),
    };
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    return url.href;
  }

  // ---- step 2: the platform sends the signed launch ----
  // The state is kept on the server and not in a cookie, because browsers block cookies inside frames.
  async function launch(body) {
    if (body.error) throw new HttpError(400, `The platform refused the login: ${body.error_description || body.error}`);
    const st = body.state && db.get('DELETE FROM states WHERE state = ? RETURNING *', hash(String(body.state)));
    if (!st || st.expires < Date.now()) throw new HttpError(400, 'This launch has expired or was already used. Open the activity again in Moodle.');
    const p = db.get('SELECT * FROM platforms WHERE id = ?', st.platform_id);
    let c;
    try {
      ({ payload: c } = await jwtVerify(String(body.id_token ?? ''), keySet(p.jwks_url), {
        issuer: p.issuer, audience: p.client_id, algorithms: ['RS256'], clockTolerance: 60, requiredClaims: ['sub', 'exp', 'iat', 'nonce'],
      }));
    } catch (e) {
      log.warn('Launch rejected:', e.code ?? e.message);
      throw new HttpError(401, 'The signature of the learning platform could not be checked.');
    }
    if (c.nonce !== st.nonce) throw new HttpError(401, 'The launch does not match its login.');
    if (Array.isArray(c.aud) && c.aud.length > 1 && c.azp !== p.client_id) throw new HttpError(401, 'The launch is meant for another tool.');
    if (c[`${CLAIM}version`] !== '1.3.0') throw new HttpError(400, 'Only LTI 1.3 is supported.');
    const deployment = c[`${CLAIM}deployment_id`], type = c[`${CLAIM}message_type`];
    if (!deployment) throw new HttpError(400, 'The launch has no deployment.');
    const teacher = (c[`${CLAIM}roles`] ?? []).some((r) => TEACHER.test(r));
    const name = String(c.name || [c.given_name, c.family_name].filter(Boolean).join(' ') || `Student ${c.sub}`).slice(0, 200);

    return db.tx(() => {
      const user = db.get(`INSERT INTO users (platform_id, sub, name, created) VALUES (?, ?, ?, ?)
        ON CONFLICT (platform_id, sub) DO UPDATE SET name = excluded.name RETURNING id`, p.id, c.sub, name, Date.now());
      let assignmentId = null, deeplink = null;
      if (type === 'LtiDeepLinkingRequest') {
        if (!teacher) throw new HttpError(403, 'Only teachers can set up an assignment.');
        const s = c[`${DL}deep_linking_settings`];
        if (!s?.deep_link_return_url) throw new HttpError(400, 'The platform sent no return address.');
        deeplink = JSON.stringify({ platform: p.id, deployment, url: s.deep_link_return_url, data: s.data });
      } else if (type === 'LtiResourceLinkRequest') {
        const link = c[`${CLAIM}resource_link`];
        if (!link?.id) throw new HttpError(400, 'The launch has no activity.');
        const ags = c[AGS], config = JSON.stringify(readConfig(c[`${CLAIM}custom`] ?? {}));
        const lineitem = ags?.lineitem && ags.scope?.includes(SCORE_SCOPE) ? ags.lineitem : null;
        assignmentId = db.get(`INSERT INTO assignments (platform_id, deployment, link, title, course, config, lineitem) VALUES (?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT (platform_id, deployment, link) DO UPDATE SET title = excluded.title, course = excluded.course, config = excluded.config, lineitem = excluded.lineitem RETURNING id`,
        p.id, String(deployment), String(link.id), link.title ?? null, c[`${CLAIM}context`]?.title ?? null, config, lineitem).id;
      } else throw new HttpError(400, 'This kind of launch is not supported.');
      const token = secret();
      db.run('INSERT INTO sessions (token, user_id, assignment_id, role, deeplink, expires) VALUES (?, ?, ?, ?, ?, ?)',
        hash(token), user.id, assignmentId, teacher ? 'teacher' : 'student', deeplink, Date.now() + SESSION_MS);
      return token;
    });
  }

  // ---- registration: the administrator pastes one address into Moodle ----
  const checkKey = (key) => { if (!same(key, registrationKey)) throw new HttpError(403, 'The registration address is wrong.'); };

  /** A teacher who added the tool to one course enters the Moodle address and the client ID by hand. */
  function connectMoodle(key, { site, client_id }) {
    checkKey(key);
    let url;
    try { url = new URL(String(site ?? '').trim()); } catch { throw new HttpError(400, 'The Moodle address is not complete. It looks like https://moodle.example.edu'); }
    // A copied page address also works: cut it at the first folder that belongs to Moodle itself.
    const root = url.origin + url.pathname.replace(/\/(course|mod|my|admin|login|grade|user)(\/.*)?$/, '').replace(/\/(index\.php)?$/, '');
    const id = String(client_id ?? '').trim();
    if (!/^[\w.-]{1,255}$/.test(id)) throw new HttpError(400, 'The client ID is missing or has spaces in it. Copy it from the tool settings in Moodle.');
    savePlatform({ issuer: root, client_id: id, auth_url: `${root}/mod/lti/auth.php`, token_url: `${root}/mod/lti/token.php`, jwks_url: `${root}/mod/lti/certs.php` });
    return root;
  }

  async function register(key, q) {
    checkKey(key);
    if (!q.openid_configuration) throw new HttpError(400, 'Paste this address into Moodle: Site administration, Plugins, External tool, Manage tools.');
    const configUrl = new URL(String(q.openid_configuration));
    const r = await fetch(configUrl, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!r.ok) throw new HttpError(502, `The platform did not send its settings (${r.status}).`);
    const o = await r.json();
    if (new URL(o.issuer).host !== configUrl.host) throw new HttpError(400, 'The platform settings come from another address.');
    const launchUrl = `${baseUrl}/lti/launch`;
    const res = await fetch(o.registration_endpoint, {
      method: 'POST', signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { 'Content-Type': 'application/json', ...(q.registration_token ? { Authorization: `Bearer ${q.registration_token}` } : {}) },
      body: JSON.stringify({
        application_type: 'web', response_types: ['id_token'], grant_types: ['implicit', 'client_credentials'],
        initiate_login_uri: `${baseUrl}/lti/login`, redirect_uris: [launchUrl], client_name: 'Design Desk', jwks_uri: `${baseUrl}/lti/jwks`,
        token_endpoint_auth_method: 'private_key_jwt', scope: SCORE_SCOPE,
        [TOOL]: {
          domain: new URL(baseUrl).host, target_link_uri: launchUrl, description: 'Research design exercises with automatic grading',
          claims: ['iss', 'sub', 'name', 'given_name', 'family_name'],
          messages: [{ type: 'LtiResourceLinkRequest', target_link_uri: launchUrl, label: 'Design Desk' }, { type: 'LtiDeepLinkingRequest', target_link_uri: launchUrl, label: 'Choose design exercises' }],
        },
      }),
    });
    if (!res.ok) throw new HttpError(502, `The platform refused the registration (${res.status}).`);
    const reg = await res.json();
    savePlatform({ issuer: o.issuer, client_id: String(reg.client_id ?? ''), auth_url: o.authorization_endpoint, token_url: o.token_endpoint, jwks_url: o.jwks_uri, audience: o.authorization_server ?? null });
  }

  // ---- deep linking: send the teacher's choice back to the platform ----
  async function deepLink(session, config, title) {
    const d = JSON.parse(session.deeplink), p = db.get('SELECT * FROM platforms WHERE id = ?', d.platform);
    const item = { type: 'ltiResourceLink', title, url: `${baseUrl}/lti/launch`, custom: toCustom(config), lineItem: { scoreMaximum: 100, label: title } };
    const jwt = await sign({
      nonce: secret(), [`${CLAIM}deployment_id`]: d.deployment, [`${CLAIM}message_type`]: 'LtiDeepLinkingResponse', [`${CLAIM}version`]: '1.3.0',
      [`${DL}content_items`]: [item], ...(d.data !== undefined ? { [`${DL}data`]: d.data } : {}),
    }, { issuer: p.client_id, audience: p.issuer });
    return { url: d.url, jwt };
  }

  // ---- grades ----
  async function accessToken(p) {
    const hit = tokens.get(p.id);
    if (hit && hit.expires > Date.now() + 30e3) return hit.token;
    const assertion = await sign({}, { issuer: p.client_id, subject: p.client_id, audience: p.audience || p.token_url });
    const r = await fetch(p.token_url, {
      method: 'POST', signal: AbortSignal.timeout(TIMEOUT_MS),
      body: new URLSearchParams({ grant_type: 'client_credentials', client_assertion_type: 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer', client_assertion: assertion, scope: SCORE_SCOPE }),
    });
    if (!r.ok) throw new Error(`access token: HTTP ${r.status}`);
    const t = await r.json();
    tokens.set(p.id, { token: t.access_token, expires: Date.now() + (Number(t.expires_in) || 3600) * 1000 });
    return t.access_token;
  }

  const busy = new Map();
  /** Send the stored grade of one student. Never throws: a failed grade stays in the queue. */
  function sendGrade(userId, assignmentId) {
    const id = `${userId}/${assignmentId}`;
    const run = (busy.get(id) ?? Promise.resolve()).then(async () => {
      const g = db.get(`SELECT g.*, u.sub, a.lineitem, a.platform_id FROM grades g JOIN users u ON u.id = g.user_id JOIN assignments a ON a.id = g.assignment_id
        WHERE g.user_id = ? AND g.assignment_id = ?`, userId, assignmentId);
      if (!g) return 'none';
      if (g.sent === g.value) return 'sent';
      if (!g.lineitem) return 'nogradebook';
      const p = db.get('SELECT * FROM platforms WHERE id = ?', g.platform_id);
      try {
        const url = new URL(g.lineitem); // the line item may carry a query, so extend the path only
        url.pathname = `${url.pathname.replace(/\/$/, '')}/scores`;
        const post = async () => fetch(url, {
          method: 'POST', signal: AbortSignal.timeout(TIMEOUT_MS),
          headers: { 'Content-Type': 'application/vnd.ims.lis.v1.score+json', Authorization: `Bearer ${await accessToken(p)}` },
          body: JSON.stringify({ userId: g.sub, scoreGiven: g.value, scoreMaximum: 100, activityProgress: g.value === 100 ? 'Completed' : 'InProgress', gradingProgress: 'FullyGraded', timestamp: new Date().toISOString() }),
        });
        let r = await post();
        if (r.status === 401) { tokens.delete(p.id); r = await post(); }
        if (!r.ok) {
          const said = (await r.text().catch(() => '')).replace(/\s+/g, ' ').slice(0, 160);
          // Moodle answers 400 "Incorrect score received" when the person cannot be graded in the course.
          if (r.status === 400 && /incorrect score/i.test(said)) throw new Error('Moodle refused the grade: this person is not enrolled as a student in the course (a teacher who uses "Switch role to" cannot get grades).');
          throw new Error(`Moodle answered HTTP ${r.status}${said ? `: ${said}` : ''}`);
        }
        db.run('UPDATE grades SET sent = ?, error = NULL, tries = 0 WHERE user_id = ? AND assignment_id = ?', g.value, userId, assignmentId);
        return 'sent';
      } catch (e) {
        log.warn('Grade not sent:', e.message);
        db.run('UPDATE grades SET error = ?, tries = tries + 1 WHERE user_id = ? AND assignment_id = ?', String(e.message).slice(0, 300), userId, assignmentId);
        return 'queued';
      }
    });
    busy.set(id, run);
    run.finally(() => { if (busy.get(id) === run) busy.delete(id); });
    return run;
  }

  /** Try again for grades that could not be sent. */
  async function retryGrades(assignmentId = null) {
    const rows = db.all(`SELECT g.user_id, g.assignment_id FROM grades g JOIN assignments a ON a.id = g.assignment_id
      WHERE g.sent IS NOT g.value AND a.lineitem IS NOT NULL AND (g.assignment_id = ? OR (? IS NULL AND g.tries < 200)) ORDER BY g.tries LIMIT 200`, assignmentId, assignmentId);
    for (const r of rows) await sendGrade(r.user_id, r.assignment_id);
    return rows.length;
  }

  return { jwks: { keys: [{ ...publicJwk, kid, alg: 'RS256', use: 'sig' }] }, login, launch, register, checkKey, connectMoodle, deepLink, sendGrade, retryGrades, savePlatform, platformOrigins };
}
