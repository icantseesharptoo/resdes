// What both databases share: the tables, and the helpers on top of get, all, run and tx.
import { createHash, randomBytes } from 'node:crypto';

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS platforms (
  id INTEGER PRIMARY KEY, issuer TEXT NOT NULL, client_id TEXT NOT NULL, auth_url TEXT NOT NULL,
  token_url TEXT NOT NULL, jwks_url TEXT NOT NULL, audience TEXT, UNIQUE (issuer, client_id));
CREATE TABLE IF NOT EXISTS states (
  state TEXT PRIMARY KEY, nonce TEXT NOT NULL, platform_id INTEGER NOT NULL REFERENCES platforms(id), expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY, platform_id INTEGER REFERENCES platforms(id), sub TEXT, name TEXT, created INTEGER NOT NULL,
  UNIQUE (platform_id, sub));
CREATE TABLE IF NOT EXISTS assignments (
  id INTEGER PRIMARY KEY, platform_id INTEGER NOT NULL REFERENCES platforms(id), deployment TEXT NOT NULL, link TEXT NOT NULL,
  title TEXT, course TEXT, config TEXT NOT NULL, lineitem TEXT, UNIQUE (platform_id, deployment, link));
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), assignment_id INTEGER REFERENCES assignments(id),
  role TEXT NOT NULL, deeplink TEXT, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS studies (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), assignment_id INTEGER REFERENCES assignments(id),
  case_id TEXT, method TEXT NOT NULL, field TEXT NOT NULL, scenario TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'open',
  best INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS studies_owner ON studies (user_id, assignment_id);
CREATE TABLE IF NOT EXISTS attempts (
  id INTEGER PRIMARY KEY, study_id INTEGER NOT NULL REFERENCES studies(id), params TEXT NOT NULL, score INTEGER NOT NULL,
  accepted INTEGER NOT NULL, created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS attempts_study ON attempts (study_id);
CREATE TABLE IF NOT EXISTS grades (
  user_id INTEGER NOT NULL REFERENCES users(id), assignment_id INTEGER NOT NULL REFERENCES assignments(id),
  value INTEGER NOT NULL, sent INTEGER, error TEXT, tries INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user_id, assignment_id));
`;

export const hash = (s) => createHash('sha256').update(s).digest('hex');
export const secret = (n = 32) => randomBytes(n).toString('base64url');

/** Add the helpers to a driver { get, all, run, tx, close }. */
export function withHelpers(driver) {
  const db = {
    ...driver,
    setting(key, make) {
      const row = db.get('SELECT value FROM settings WHERE key = ?', key);
      if (row) return row.value;
      const value = make();
      db.run('INSERT INTO settings (key, value) VALUES (?, ?)', key, value);
      return value;
    },
    /** Remove expired logins, and practice visitors whose session is over. */
    clean(now = Date.now()) {
      db.tx(() => {
        db.run('DELETE FROM states WHERE expires < ?', now);
        db.run('DELETE FROM sessions WHERE expires < ?', now);
        const gone = 'SELECT id FROM users WHERE platform_id IS NULL AND id NOT IN (SELECT user_id FROM sessions)';
        db.run(`DELETE FROM attempts WHERE study_id IN (SELECT id FROM studies WHERE user_id IN (${gone}))`);
        db.run(`DELETE FROM studies WHERE user_id IN (${gone})`);
        db.run(`DELETE FROM users WHERE id IN (${gone})`);
      });
    },
  };
  return db;
}
