// Local demo only. Start qa/map-community-serve.mjs with V42_QA_PORT=43430.
async page => {
  const rows = [];
  for(const [w,lang] of [[390,'ru'],[1280,'ru'],[390,'en'],[1366,'en']]){
    const ctx=await page.context().browser().newContext({viewport:{width:w,height:w>480?880:850},isMobile:w<480,hasTouch:w<480,locale:lang==='ru'?'ru-RU':'en-GB',timezoneId:'Europe/Moscow', reducedMotion:'reduce'});
    try {
      const p=await ctx.newPage();p.setDefaultTimeout(6500);
      await p.clock.setFixedTime(new Date('2026-12-12T12:00:00+03:00'));
      const errors=[];p.on('pageerror',e=>errors.push(e.message));
      await p.goto('http://127.0.0.1:43430/?demo=1&view=home&lang='+lang);
      const card=p.locator('.ranking-panel');
      await card.locator('li').first().waitFor();
      await p.evaluate(()=>document.fonts.ready);
      await card.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
      await card.screenshot({path:'.cache/mr/summary-'+w+'-'+lang+'.png',animations:'disabled'});
      const first=await card.locator('.turnout-summary').innerText();
      const d=await card.locator('.activity-body dd').nth(1).innerText();
      if(await card.locator('.activity-spark i').count()!==28)throw Error('Weekly bars');
      await card.locator('.activity-period select').selectOption('month');
      await card.locator('.activity-dial').getByText(lang==='en'?'This month':'За месяц').waitFor();
      const month=await card.locator('.activity-body dd').nth(1).innerText();
      const bins=await card.locator('.activity-spark').first().locator('i').count();
      if(d===month||bins<4||bins>5)throw Error('Monthly results: '+month+' '+bins);
      if(w===390)await card.screenshot({path:'.cache/mr/month-'+lang+'.png',animations:'disabled'});
      const overflow=await card.evaluate(el=>[el.scrollWidth-el.clientWidth, [...el.querySelectorAll('.podium-list b, .podium-list strong, .activity-head span')].filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>e.textContent)]);
      if (overflow[0]>1 || overflow[1].length) throw Error('Ranking overflow '+JSON.stringify(overflow));
      await card.locator('.activity-ranking footer button').click();
      await p.locator('.leaderboard').waitFor();
      const shared=await p.locator('select').evaluateAll(list=>list.some(s=>s.value==='month'));
      if(!shared||errors.length)throw Error('Groups: '+JSON.stringify(errors));
      rows.push([w,lang,first,d,month,bins,overflow]);
    } finally{await ctx.close()}
  }
  return rows;
}