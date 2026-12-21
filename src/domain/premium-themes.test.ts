import { test } from 'node:test';
import assert from 'node:assert/strict';
import { accentStyle, getPremiumTheme, patternStyle, premiumThemes } from './appearance.ts';

function luminance(hex: string) {
  assert.match(hex, /^#[a-f0-9]{6}$/i);
  return [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
    .reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
}
const ratio = (a: string, b: string) => {
  const x = luminance(a) + 0.05, y = luminance(b) + 0.05;
  return Math.max(x / y, y / x);
};
test('all eight themes supply legible day and night surfaces, highlighted controls and running charts', () => {
  assert.equal(premiumThemes.length, 8);
  assert.equal(new Set(premiumThemes.map(theme => theme.id)).size, 8);
  for (const theme of premiumThemes) for (const dark of [false, true]) {
    const v = accentStyle(theme.id, dark) as Record<string, string>;
    for (const [fg, bg] of [
      ['--text', '--bg'], ['--text', '--surface'], ['--text', '--soft'],
      ['--muted', '--surface'], ['--accent', '--surface'], ['--accent', '--accent-soft'],
      ['--on-accent', '--accent'], ['--premium-message-in-ink', '--premium-message-in'],
      ['--premium-message-out-ink', '--premium-message-out'],
      ['--premium-chat-ink', '--premium-chat-bg'],
    ]) assert.ok(ratio(v[fg], v[bg]) >= 4.5, theme.id + ' ' + dark + ' ' + fg + ' on ' + bg);
    for (const bg of ['--premium-hero-start', '--premium-hero-end']) {
      assert.ok(ratio('#eef3ff', v[bg]) >= 4.5, theme.id + ' chart labels');
      assert.ok(ratio(v['--lime'], v[bg]) >= 4.5, theme.id + ' chart highlight');
      assert.ok(ratio(v['--chart-label'], v[bg]) >= 4.5, theme.id + ' material labels');
      for(let i=1;i<=8;i++)assert.ok(ratio(v['--chart-series-'+i],v[bg])>=3,theme.id+' series '+i);
    }
    assert.notEqual(v['--chart-series-1'],v['--chart-series-2']);
    assert.ok(ratio('#172021', v['--lime']) >= 4.5, theme.id + ' selected button');
    assert.match(v['--premium-hero-art'], /^url\("data:image\/svg\+xml,/);
    assert.match(v['--premium-material-art'], /^url\("data:image\/svg\+xml,/);
  }
});
test('premium chat motif is optional, follows the palette and works with older appearance values', () => {
  assert.equal(getPremiumTheme('premium:unknown'), undefined);
  assert.deepEqual(accentStyle('premium:unknown', false), {});
  assert.deepEqual(accentStyle('brand', true), {});
  assert.ok(accentStyle('#007958', false)['--accent' as keyof ReturnType<typeof accentStyle>]);
  const first = patternStyle({ appAccent: 'premium:atlas42', chatMotif: 'theme', chatOpacity: 18, theme: 'light' });
  const second = patternStyle({ appAccent: 'premium:pearl', chatMotif: 'theme', chatOpacity: 18, theme: 'dark' });
  assert.notEqual(first.backgroundImage, second.backgroundImage);
  assert.equal(first.backgroundColor, 'var(--premium-chat-bg)');
  assert.equal(patternStyle({ appAccent: 'premium:jade', chatMotif: 'theme', chatPattern: false }).backgroundImage, 'none');
  assert.equal(patternStyle({ chatMotif: 'theme' }).backgroundImage, patternStyle({ chatMotif: 'run' }).backgroundImage);
});
