// Run against qa/map-community-serve.mjs with V42_QA_PORT=43430.
async page => {
  const base = 'http://127.0.0.1:43430/';
  const browser = page.context().browser();
  const checks = [];
  for (const theme of ['dark', 'light']) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: theme });
    try {
      const login = await context.request.post(base + 'api/auth/login', {
        data: { login: 'local-runner-a', password: 'Local-map-42-only' },
      });
      if (!login.ok()) throw Error('Local fixture login failed');
      const session = await (await context.request.get(base + 'api/auth/session')).json();
      const group = session.state.groups.find(g => g.name === 'Набережная');
      const me = session.viewer.id;
      const ids = [group.memberIds.find(id => id !== me), me, 'qa-third', 'qa-fourth'];
      const names = ['Владимир Петров', 'Женя К.', 'Анна', 'Четвёртый участник'];
      const distances = [31100, 6300, 0, 0];
      const user = session.state.users.find(u => u.id === me);
      session.state.users = ids.map((id, i) => ({ ...user, id, name: names[i] }));
      session.state.groups = [{ ...group, name: 'Страна', memberIds: ids }];
      session.state.theme = theme;
      session.stats.week = session.stats.month = Object.fromEntries(ids.map((id, i) => [id, {
        runs: Number(distances[i] > 0), distance: distances[i], duration: 0, timedDistance: 0,
      }]));
      const p = await context.newPage();
      await p.route('**/api/auth/session', route => route.fulfill({ json: session }));
      await p.goto(base);
      const card = p.locator('.ranking-panel');
      await card.getByText('Владимир Петров', { exact: true }).waitFor();
      for (const width of [390, 320, 360, 412, 768, 1024, 1366]) {
        await p.setViewportSize({ width, height: width >= 768 ? 768 : 844 });
        await card.scrollIntoViewIfNeeded();
        const layout = await card.evaluate(panel => {
          const px = n => Math.round(n * 10) / 10;
          const list = panel.querySelector('.podium-list');
          const ranking = panel.querySelector('.activity-ranking');
          const style = getComputedStyle(ranking);
          const content = ranking.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
          const rows = [...list.querySelectorAll('button')].map(button => {
            const field = button.querySelector('.podium-name');
            const text = (field.querySelector('.podium-runner') || field).firstChild;
            const range = document.createRange();
            range.selectNodeContents(text);
            const km = button.querySelector('b');
            return {
              lines: new Set([...range.getClientRects()].map(r => Math.round(r.top))).size,
              rowHeight: px(button.getBoundingClientRect().height),
              fits: button.getBoundingClientRect().right <= list.getBoundingClientRect().right + 1 &&
                field.getBoundingClientRect().right <= km.getBoundingClientRect().left + 1 &&
                km.getBoundingClientRect().right <= button.getBoundingClientRect().right + 1,
            };
          });
          return { content: px(content), list: px(list.getBoundingClientRect().width), rows,
            count: panel.querySelector('.turnout-summary strong').textContent,
            me: list.querySelector('.podium-self .podium-name small')?.textContent };
        });
        if (Math.abs(layout.list - layout.content) > 2 || layout.rows.some(r => r.lines !== 1 || !r.fits || r.rowHeight > 58)
            || layout.count !== '2 из 4' || layout.me !== 'ты') {
          throw Error(theme + ' ' + width + 'px ' + JSON.stringify(layout));
        }
        if (width === 390 && theme === 'dark') {
          await card.screenshot({ path: '.cache/mr/ranking-mobile.png', animations: 'disabled' });
        }
        checks.push(theme+' '+width+'px');
      }
      // Long profile names must keep the distance, own badge and complete accessible name.
      session.state.users[1].name = 'Александра-Екатерина Константинопольская-Соколова';
      await p.setViewportSize({ width: 320, height: 667 });
      await p.reload();
      const own = card.locator('.podium-self button');
      await own.getByText(session.state.users[1].name, { exact: true }).waitFor();
      const long = await own.evaluate(b => {
        const label = b.querySelector('.podium-runner'), badge = b.querySelector('small'), km = b.querySelector('b');
        return { textWidth: label.scrollWidth, space: label.clientWidth, ellipsis: getComputedStyle(label).textOverflow,
          title: label.title === label.textContent, overlapsBadge: label.getBoundingClientRect().right > badge.getBoundingClientRect().left + 1,
          overlapsKm: badge.getBoundingClientRect().right > km.getBoundingClientRect().left + 1 };
      });
      if (long.textWidth <= long.space || long.ellipsis !== 'ellipsis' || !long.title || long.overlapsBadge || long.overlapsKm) {
        throw Error('Long name layout '+JSON.stringify(long));
      }
      await own.click();
      await p.getByRole('dialog').waitFor();
    } finally {
      await context.close();
    }
  }
  return checks;
}
