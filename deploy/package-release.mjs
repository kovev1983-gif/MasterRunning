import { mkdir, mkdtemp, cp, readFile, readdir } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const releases = join(root, '.cache', 'releases');
await mkdir(releases, { recursive: true });
const target = await mkdtemp(join(releases, 'virgin42-'));
const copy = async (path) => {
  const dest = join(target, path);
  await mkdir(resolve(dest, '..'), { recursive: true });
  await cp(join(root, path), dest, { recursive: true });
};
const deploy = [
  'Dockerfile',
  'compose.yaml',
  'configure-strava.py',
  'nginx-account.location.conf',
  'vergin42-http.conf',
  'vergin42-https.conf',
  'enable-https.sh',
  'install-release.sh',
  'publish-android.py',
  'set-panel-owner.sh',
  'virgin42-domain.service',
  'virgin42-domain.timer',
];
for (const name of deploy) await copy('deploy/' + name);
for (const name of await readdir(join(root, 'server'))) {
  if (
    name === 'migrations' ||
    name === 'schema.sql' ||
    name === 'release.json' || name === 'race-cities.json' || name === 'calendar-seed.json' ||
    (name.endsWith('.mjs') && !name.endsWith('.test.mjs'))
  )
    await copy('server/' + name);
}
await copy('dist');
for (const name of await readdir(join(root, 'src/domain')))
  if ((name.endsWith('.ts') || name.endsWith('.json')) && !name.endsWith('.test.ts'))
    await copy('src/domain/' + name);
// Runtime dependencies from the installed lockfile. The PostgreSQL driver and mailer are pure JS.
const { packages } = JSON.parse(await readFile(join(root, 'package-lock.json'), 'utf8'));
const copied = new Set();
async function add(name) {
  if (copied.has(name)) return;
  const path = 'node_modules/' + name;
  const pkg = packages[path];
  if (!pkg) throw new Error('Locked package missing: ' + name);
  copied.add(name);
  await copy(path);
  for (const dep of Object.keys(pkg.dependencies ?? {})) await add(dep);
  for (const dep of Object.keys(pkg.optionalDependencies ?? {}))
    if (packages['node_modules/' + dep]) await add(dep);
}
for (const name of ['jose', 'pg', 'nodemailer', 'fit-file-parser','web-push','linkedom']) await add(name);
if(process.argv.includes('--android')){
  const release=JSON.parse(await readFile(join(root,'server/release.json'),'utf8'));
  const androidVersion=release.androidVersion??release.version;
  const source=join(root,'artifacts','update-'+androidVersion);
  const updates=JSON.parse(await readFile(join(source,'updates.json'),'utf8'));
  if(updates.build!==release.build || updates.version!==androidVersion || !/^Virgin42-[0-9]+-[a-f0-9]{12}\.apk$/.test(updates.file))throw Error('Android metadata mismatch');
  const {createHash}=await import('node:crypto');
  const bytes=await readFile(join(source,updates.file));
  if(createHash('sha256').update(bytes).digest('hex')!==updates.sha256 || bytes.length!==updates.bytes)throw Error('Android checksum mismatch');
  await mkdir(join(target,'android'));
  await cp(join(source,'updates.json'),join(target,'android/updates.json'));
  await cp(join(source,updates.file),join(target,'android',updates.file));
}
console.log(target);
