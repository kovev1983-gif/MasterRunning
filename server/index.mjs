import {seedCalendar} from './race-calendar.mjs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { openDatabase } from './database.mjs';
import { makeServer } from './http.mjs';
const root = fileURLToPath(new URL('../', import.meta.url));
const host = process.env.VIRGIN42_HOST || '127.0.0.1';
const port = Number(process.env.VIRGIN42_PORT || 4187);
const url = new URL(process.env.VIRGIN42_PUBLIC_URL || 'http://127.0.0.1:' + port + '/');
if (!url.pathname.endsWith('/')) url.pathname += '/';
if (
  url.protocol !== 'https:' &&
  (!['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) ||
    !['127.0.0.1', 'localhost', '::1'].includes(host))
)
  throw new Error('Для внешнего адреса нужен HTTPS');
const jwtSecret = process.env.VIRGIN42_JWT_SECRET;
if (url.protocol === 'https:' && !jwtSecret)
  throw new Error('Укажи VIRGIN42_JWT_SECRET для публичного сервера');
const db = await openDatabase({
  connectionString: process.env.VIRGIN42_DATABASE_URL,
  directory: process.env.VIRGIN42_DATA_DIR || resolve(root, '.data', 'account-db'),
});
let deliverMail = null;
if (process.env.VIRGIN42_SMTP_URL && process.env.VIRGIN42_MAIL_FROM) {
  const { default: mailer } = await import('nodemailer');
  const transport = mailer.createTransport(process.env.VIRGIN42_SMTP_URL);
  deliverMail = (message) =>
    transport.sendMail({ from: process.env.VIRGIN42_MAIL_FROM, ...message });
}
await seedCalendar(db);
const app = makeServer({
  db,
  dist: resolve(root, 'dist'),
  publicUrl: url.href,
  deliverMail,
  jwtSecret,
  trustedProxyIp: process.env.VIRGIN42_TRUSTED_PROXY_IP,
  trustLocalProxy: process.env.VIRGIN42_TRUST_LOCAL_PROXY === '1',
});
app.listen(port, host, () => console.log('MasterRunning: ' + url.href));
for (const name of ['SIGINT', 'SIGTERM'])
  process.once(name, () =>
    app.close(async () => {
      await db.close();
    }),
  );
