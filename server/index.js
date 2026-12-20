import { createApp } from './app.js';
import { fileURLToPath } from 'node:url';
import { openDb } from './db.js';
import { secret } from './store.js';

const port = Number(process.env.PORT) || 3000;
const baseUrl = (process.env.PUBLIC_URL || (process.env.RAILWAY_PUBLIC_DOMAIN && `https://${process.env.RAILWAY_PUBLIC_DOMAIN}`) || `http://localhost:${port}`).replace(/\/$/, '');
const db = openDb(process.env.DB_FILE || (process.env.RAILWAY_VOLUME_MOUNT_PATH ? `${process.env.RAILWAY_VOLUME_MOUNT_PATH}/resdes.db` : 'data/resdes.db'));
const registrationKey = process.env.REGISTRATION_KEY || db.setting('registration_key', () => secret(18));

const { app, lti } = await createApp(db, { baseUrl, registrationKey, publicDir: fileURLToPath(new URL('../public', import.meta.url)) });

// Optional: platforms registered by hand, as a JSON list (see README).
for (const p of JSON.parse(process.env.LTI_PLATFORMS || '[]')) lti.savePlatform(p);

const server = app.listen(port, (err) => {
  if (err) throw err;
  console.log(`Design Desk runs at ${baseUrl}`);
  console.log(`Moodle registration address (keep it private): ${baseUrl}/lti/register/${registrationKey}`);
});
db.clean();
const timers = [setInterval(() => db.clean(), 3600e3), setInterval(() => lti.retryGrades().catch(console.error), 5 * 60e3)];

for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => {
  timers.forEach(clearInterval);
  server.close(() => { db.close(); process.exit(0); });
  setTimeout(() => process.exit(0), 5000).unref();
});
