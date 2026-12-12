import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (name) => readFileSync(new URL('../' + name, import.meta.url));
const text = (name) => read(name).toString('utf8');

test('the regular, seasonal and watch marks share the approved MasterRunning artwork', () => {
  const svg = text('public/favicon.svg');
  assert.equal(text('public/favicon-winter.svg'), svg);
  assert.equal(text('mobile/garmin/resources/icon.svg').replace(' width="64" height="64"', ''), svg);
  const res = 'mobile/android/app/src/main/res/';
  const foreground = text(res + 'drawable/virgin42_icon.xml');
  assert.equal(text(res + 'drawable/mr_winter.xml'), foreground);
  assert.equal(foreground.match(/<path /g).length, svg.match(/<path /g).length);
  for (const accent of ['#FF8C65', '#FF6D4F', '#E75247']) {
    assert.ok(svg.includes(accent) && foreground.includes(accent));
  }
  assert.ok(svg.includes('#12204C') && text(res + 'values/winter.xml').includes('#12204C'));
});

test('icons for iOS, web notifications and the adaptive Android foreground keep their export size', () => {
  const assets = [
    ['mobile/ios/Virgin42/Assets.xcassets/AppIcon.appiconset/AppIcon.png', 1024, 2],
    ['public/v42-winter.png', 192, 6],
    ['mobile/android/app/src/main/res/drawable-nodpi/winter_v42_foreground.png', 432, 6],
  ];
  for (const [path, size, colorType] of assets) {
    const png = read(path);
    assert.equal(png.toString('ascii', 1, 4), 'PNG', path);
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20), png[25]], [size, size, colorType], path);
  }
});
