// Local only. Start qa/map-community-serve.mjs with V42_QA_PORT=43430 after npm run build.
async page => {
  const base = 'http://127.0.0.1:43430/';
  const results = [];
  for (const [width, lang, theme] of [[320, 'ru', 'dark'], [390, 'en', 'light'], [1280, 'ru', 'light']]) {
    const ctx = await page.context().browser().newContext({
      viewport: { width, height: 828 }, isMobile: width < 600, hasTouch: width < 600,
      colorScheme: theme, timezoneId: 'Europe/Moscow', reducedMotion: 'reduce',
    });
    try {
      await ctx.route('**/*', route => route.request().url().startsWith(base) ? route.continue() : route.abort());
      const p = await ctx.newPage(), errors = [];
      p.on('pageerror', e => errors.push(e.message));
      p.setDefaultTimeout(7000);
      const check = (v, label) => { if (!v) throw Error(width + ' ' + lang + ' ' + label); };
      const open = path => p.goto(base + path + '?lang=' + lang);
      const click = selector => p.locator(selector).first().click();
      const fits = selector => p.locator(selector).evaluate(el => el.scrollWidth <= el.clientWidth + 1);
      await open('');
      await p.locator('.race-preview .trend-line').first().waitFor();
      check(await fits('.welcome-page'), 'entry overflow');
      check(await p.locator('.welcome-layout .install-download').isVisible(), 'download');
      const title = await p.locator('.preview-heading').innerText();
      await click('.race-preview');
      await p.locator('.challenge-report h2').filter({hasText:title}).first().waitFor();
      await open('');
      await click('a.preview-tile');
      await click('.event-map-marker');
      await p.locator('dialog[open]').waitFor();
      await open('');
      await click('button.preview-tile');
      for (const name of ['COROS', 'Suunto', 'Huawei', 'Amazfit', 'Strava', 'Health Connect', 'Apple Health', 'Polar']) {
        await p.locator('.source-grid button').filter({hasText:name}).click();
        check(await p.locator('.watch-description h3').innerText() === name, name);
      }
      await click('.watch-guide .button');
      check((await p.locator('.pending-source').innerText()).includes('Polar'), 'selected provider');
      await p.locator('.auth-card [autocomplete=username]').fill('local-runner-a');
      await p.locator('.auth-card [type=password]').fill('Local-map-42-only');
      await click('.auth-card form .button-primary');
      const active = p.locator('.source-grid [aria-pressed=true]');
      check(await active.innerText() === 'Polar', 'login handoff');
      await p.keyboard.press('Escape');
      await p.reload();
      await p.locator('.club-actions').waitFor();
      check(!await p.locator('dialog[open]').count(), 'import reopened');
      check(await fits('.club-actions'), 'actions overflow');
      const label = p.locator('.board-top h2').first();
      check(await label.evaluate(el => el.clientHeight < 30), 'distance label wrap');
      await click('.club-actions > button:nth-child(3)');
      check(await active.innerText() === 'COROS', 'default source');
      await p.keyboard.press('Escape');
      await click('.club-actions > button:nth-child(2)');
      await p.locator('.map-start-sheet').waitFor();
      await p.locator('.leaflet-container').first().click({position:{x:165,y:284}});
      await click('.map-start-sheet .button-primary');
      await p.locator('.start-form').waitFor();
      await p.keyboard.press('Escape');
      await click('.bottom-nav [data-page=home]');
      await click('.bottom-nav [data-page=map]');
      await p.locator('.leaflet-container').first().waitFor();
      check(!await p.locator('.map-start-sheet').count(), 'picker persisted');
      await click('.bottom-nav [data-page=home]');
      await click('.club-actions > button:first-child');
      await p.locator('.bottom-nav [data-page=competitions][aria-current]').waitFor();
      check(!errors.length, errors.join(', '));
      results.push({width,lang,theme,title});
    } finally {
      await ctx.close();
    }
  }
  return results;
}
