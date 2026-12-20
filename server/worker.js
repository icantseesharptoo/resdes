// Design Desk on Cloudflare Workers. Cloudflare serves the static files; one Durable Object with a SQLite
// database runs the same Express app as the Node.js version.
import { createServer } from 'node:http';
import { DurableObject } from 'cloudflare:workers';
import { handleAsNodeRequest } from 'cloudflare:node';
import { createApp, securityHeaders } from './app.js';
import { SCHEMA, secret, withHelpers } from './store.js';

const PORT = 8080;
let current; // the app that answers; this class has only one object
createServer((req, res) => current(req, res)).listen(PORT);

const openDb = ({ storage }) => {
  const rows = (sql, ...a) => storage.sql.exec(sql, ...a).toArray();
  storage.sql.exec(SCHEMA);
  return withHelpers({ get: (...a) => rows(...a)[0], all: rows, run: (...a) => { rows(...a); }, tx: (fn) => storage.transactionSync(fn), close() {} });
};

export class Desk extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.db = openDb(ctx);
    this.apps = new Map();
  }

  /** The app needs its own public address for the LTI messages, so it starts with the first request. */
  start(baseUrl) {
    if (!this.apps.has(baseUrl)) {
      const registrationKey = this.env.REGISTRATION_KEY || this.db.setting('registration_key', () => secret(18));
      const made = createApp(this.db, { baseUrl, registrationKey }).then((x) => {
        for (const p of JSON.parse(this.env.LTI_PLATFORMS || '[]')) x.lti.savePlatform(p);
        return x;
      });
      made.catch(() => this.apps.delete(baseUrl));
      this.apps.set(baseUrl, made);
    }
    return this.apps.get(baseUrl);
  }

  async fetch(request) {
    const { app } = await this.start(this.env.PUBLIC_URL || new URL(request.url).origin);
    current = app;
    return handleAsNodeRequest(PORT, request);
  }

  frames() {
    return [...new Set(this.db.all('SELECT auth_url FROM platforms').map((p) => new URL(p.auth_url).origin))];
  }

  /** Runs every five minutes. */
  async tidy(hourly) {
    if (hourly) this.db.clean();
    const { lti } = await this.start(this.env.PUBLIC_URL || 'https://localhost');
    await lti.retryGrades();
  }
}

const desk = (env) => env.DESK.getByName('main');

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.protocol === 'http:' && !['localhost', '127.0.0.1'].includes(url.hostname)) {
      url.protocol = 'https:';
      return Response.redirect(url.href, 301);
    }
    if (/^\/(api|lti|healthz)(\/|$)/.test(url.pathname)) return desk(env).fetch(request);
    // Pages need to name the learning platforms that may frame them. Other files never reach this code.
    const [file, frames] = await Promise.all([env.ASSETS.fetch(request), desk(env).frames()]);
    const page = new Response(file.body, file);
    for (const [k, v] of Object.entries(securityHeaders(frames))) page.headers.set(k, v);
    return page;
  },
  async scheduled(event, env) {
    await desk(env).tidy(new Date(event.scheduledTime).getUTCMinutes() < 5);
  },
};
