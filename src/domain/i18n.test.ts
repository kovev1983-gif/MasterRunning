import assert from 'node:assert/strict';
import { test } from 'node:test';

// Node runs each test file in its own process. Import the UI after installing
// the small browser surface needed by the language store.
const location = { href: 'https://app.example/?view=profile#details' };
const root = { lang: '' };
let stored: string | null = null;
let restricted = false;
const storage = {
  getItem(key: string) {
    assert.equal(key, 'masterrunning.language');
    if (restricted) throw Error('Storage blocked');
    return stored;
  },
  setItem(key: string, value: string) {
    assert.equal(key, 'masterrunning.language');
    if (restricted) throw Error('Storage blocked');
    stored = value;
  },
};
const history = {
  state: { page: 'profile' },
  replaceState(state: unknown, _: string, url: URL) {
    assert.equal(state, this.state);
    location.href = url.href;
  },
};
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
Object.assign(globalThis, { window: {}, document: { documentElement: root, querySelector: () => null }, location, history });
const ui = await import('./i18n.ts');
const labels = await import('./analytics.ts');

test('switching keeps the current screen, updates formatting and persists a device preference', () => {
  assert.equal(ui.getLanguage(), 'ru');
  assert.equal(labels.contestMetricLabels.distance, 'Дистанция');
  let events = 0;
  const stop = ui.subscribeLanguage(() => events++);
  ui.setLanguage('en');
  ui.setLanguage('en');
  assert.equal(events, 1);
  assert.equal(root.lang, 'en');
  assert.equal(stored, 'en');
  assert.equal(location.href, 'https://app.example/?view=profile#details');
  assert.equal(ui.tr('  Войти '), '  Sign in ');
  assert.equal(ui.tr('Северная команда №17'), 'Северная команда №17');
  assert.equal(ui.tr('constructor'), 'constructor');
  assert.equal(labels.periodLabels.week, 'Week');
  assert.equal(labels.contestMetricLabels.distance, 'Distance');
  assert.equal(labels.valueLabel('distance', 4250), '4.3 km');
  assert.equal(labels.displayDate('2026-01-01'), '1 Jan');
  assert.equal(labels.pluralRuns(1), 'run');
  assert.equal(labels.pluralRuns(11), 'runs');
  stop();
  ui.setLanguage('ru');
  assert.equal(events, 1);
  assert.equal(labels.contestMetricLabels.distance, 'Дистанция');
  assert.equal(labels.valueLabel('distance', 4250), '4,3 км');
  assert.equal(labels.pluralRuns(21), 'пробежка');
});

test('shared language links take priority and retain all other URL parameters', async () => {
  stored = 'ru';
  location.href = 'https://app.example/?view=profile&lang=en#details';
  const page = await import('./i18n.ts?shared');
  assert.equal(page.language, 'en');
  assert.equal(stored, 'ru');
  page.setLanguage('ru');
  assert.equal(location.href, 'https://app.example/?view=profile&lang=ru#details');
});

test('browsers that block local storage can still change language and reload', async () => {
  restricted = true;
  location.href = 'https://app.example/?view=calendar';
  const page = await import('./i18n.ts?private');
  assert.equal(page.language, 'ru');
  page.setLanguage('en');
  assert.equal(location.href, 'https://app.example/?view=calendar&lang=en');
  assert.equal((await import('./i18n.ts?refresh')).language, 'en');
});

test('English catalogue contains no blank entries or untranslated Russian copy', async () => {
  const { default: messages } = await import('./en.json', { with: { type: 'json' } });
  for (const [key, value] of Object.entries(messages)) {
    assert.ok(value.trim(), key);
    assert.doesNotMatch(value, /[а-яё]/i, key);
  }
});
