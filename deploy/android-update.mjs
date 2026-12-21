import { createHash } from 'node:crypto';
import { readFile, writeFile, copyFile, mkdir } from 'node:fs/promises';
import { resolve, join } from 'node:path';
const release = JSON.parse(
  await readFile(new URL('../server/release.json', import.meta.url), 'utf8'),
);
const [apk, out] = process.argv.slice(2);
if (!apk || !out) throw Error('node deploy/android-update.mjs <publicTest.apk> <output directory>');
const bytes = await readFile(apk);
if (bytes.readUInt32LE(0) !== 0x04034b50) throw Error('Ожидается APK');
const sha256 = createHash('sha256').update(bytes).digest('hex'),
  name = 'Virgin42-' + release.build + '-' + sha256.slice(0, 12) + '.apk';
await mkdir(out, { recursive: true });
await copyFile(apk, join(out, name));
await writeFile(
  join(out, 'updates.json'),
  JSON.stringify(
    { ...release, version: release.androidVersion ?? release.version, packageId: 'ru.vergin42.sport', file: name, bytes: bytes.length, sha256 },
    null,
    2,
  ) + '\n',
);
console.log(resolve(out, name));
