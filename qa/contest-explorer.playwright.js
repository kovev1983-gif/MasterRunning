// Local demo only. Start qa/map-community-serve.mjs with V42_QA_PORT=43430.
async page => {
  const result=[];
  for (const [width,lang] of [[390,'ru'],[1280,'ru'],[390,'en'],[320,'en']]) {
    const ctx = await page.context().browser().newContext({viewport:{width,height:width===1280?910:845},isMobile:width<600,hasTouch:width<600,reducedMotion:'reduce',timezoneId:'Europe/Moscow'});
    try{
      const p=await ctx.newPage(), errors=[];
      p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(5500);
      await p.clock.setFixedTime(new Date('2026-12-12T12:00:00+03:00'));
      const check=(val,context)=>{if(!val)throw Error(width+' '+lang+' '+context)};
      await p.goto('http://127.0.0.1:43430/?demo=1&lang='+lang+'&view=competitions');
      await p.locator('.hub-picks button').last().click();
      const report=p.locator('.challenge-report'),strip=p.locator('.challenge-strip');
      await report.locator('.projected-line').first().waitFor();
      const rows=report.locator('.forecast-table button'),tiles=strip.locator('button');
      check(await tiles.count()===3,'challenge count');
      const initial=await report.locator('h2').innerText();
      const columns=await rows.first().innerText();
      await p.locator('.challenge-explorer').evaluate(e=>e.scrollIntoView({block:'start',behavior:'instant'}));
      await p.screenshot({path:'.cache/mr/forecast-'+width+'-'+lang+'.png',animations:'disabled'});
      if(!columns.includes(lang==='en'?'640.2 km':'640,2 км'))throw Error('Forecast calculation: '+columns);
      if(width<600) {
        await strip.dispatchEvent('touchstart',{touches:[{identifier:1,clientX:215,clientY:40}]});
        await strip.dispatchEvent('touchend',{changedTouches:[{identifier:1,clientX:35,clientY:40}]});
        check(initial!==(await report.locator('h2').innerText()),'swipe');
        await tiles.first().click();
      }
      await rows.last().click();
      check(await rows.last().getAttribute('aria-pressed')==='true','select last');
      await report.locator('.chart-switch button').first().click();
      await report.locator('rect.day-fill').first().waitFor();
      await report.locator('.chart-switch button').last().click();
      await report.locator('.metric-plot').press('End');
      check((await report.locator('.project-caption b').innerText()).includes(lang==='en'?'Forecast':'Прогноз'),'select forecast');
      await tiles.first().press('ArrowRight');
      check(initial!==(await report.locator('h2').innerText()),'switch');
      await tiles.first().click();
      check(initial===(await report.locator('h2').innerText()),'restore');
      const overflow=await p.locator('#app-main').evaluate(e=>e.scrollWidth-e.clientWidth);
      check(overflow<=1,'horizontal overflow');
      await report.locator('.challenge-details').click();
      await p.getByRole('dialog').waitFor();
      await p.keyboard.press('Escape');
      const modal=p.getByRole('dialog');
      if(await modal.count())await modal.locator('button').first().click();
      await p.getByText(lang==='en'?'Between groups':'Между группами',{exact:true}).first().click();
      await report.locator('.team-drivers').waitFor();
      check(await report.locator('.projected-line').count()===2,'intergroup');
      await p.locator('.challenge-explorer').evaluate(e=>e.scrollIntoView({block:'start',behavior:'instant'}));
      await p.screenshot({path:'.cache/mr/inter-'+width+'-'+lang+'.png',animations:'disabled'});
      await p.getByText(lang==='en'?'Within a group':'Внутри группы',{exact:true}).first().click();
      await p.locator('.contest-status-tabs button').nth(1).click();
      await report.locator('.forecast-table').waitFor();
      check(await report.locator('.projected-line').count()===0,'no finished forecast');
      check(!errors.length,errors.join(','));
      result.push({width,lang,initial,columns,overflow});
    } finally {await ctx.close()}
  }
  return result;
}