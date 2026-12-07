import { openDb } from './db.js';
import { buildApp } from './app.js';

const port = Number(process.env.PORT) || 3000;
const host = process.env.HOST || '127.0.0.1'; // local-only by default
const db = openDb(process.env.TNHH_DB);
const app = buildApp(db, { logger: { level: process.env.LOG_LEVEL || 'info' } });

const close = async () => {
  await app.close();
  db.close();
  process.exit(0);
};
process.on('SIGINT', close);
process.on('SIGTERM', close);

try {
  await app.listen({ port, host });
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
