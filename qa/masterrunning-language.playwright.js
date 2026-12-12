// Run against qa/map-community-serve.mjs with V42_QA_PORT=43430.
async page => {
  const base = 'http://127.0.0.1:43430/';
  const report = [];
  for (const width of [360, 1280]) {
    const context = await page.context().browser().newContext({
      viewport: { width, height: width === 360 ? 780 : 820 },
      isMobile: width === 360, hasTouch: width === 360, colorScheme: width === 360 ? 'dark' : 'light',
    });
    const p = await context.newPage();
    const check = (value, name) => { if(!value) throw Error(name + ' · ' + width) };
    p.setDefaultTimeout(5500);
    const errors = [];
    p.on('pageerror', e => errors.push(e.message));
    const lang = value => p.locator('.locale-select button[lang='+value+']').click();
    const assertLanguage = async value => {
      await p.locator('html[lang='+value+']').waitFor();
      await p.locator('.locale-select button[lang='+value+'][aria-pressed=true]').waitFor();
    };
    try {
      await p.goto(base);
      const login = p.locator('.auth-card input').first();
      await login.fill('Личный текст');
      await lang('en');
      await assertLanguage('en');
      check(await login.inputValue()==='Личный текст','switch cleared login');
      check((await p.locator('.auth-card').innerText()).includes('Sign in'),'English auth');
      await login.fill('');
      await p.screenshot({path:'.cache/mr/auth-'+width+'.png'});
      await p.reload();
      await assertLanguage('en');
      const res=await context.request.post(base+'api/auth/login',{data:{login:'local-runner-a',password:'Local-map-42-only'}});
      check(res.ok(),'login');
      const go=async id=>{
        await p.goto(base+'?view='+id);
        await p.locator('.bottom-nav').waitFor();
        await p.locator('#app-main').waitFor();
        check((await p.locator('html').getAttribute('lang'))==='en','language persistence');
        const reportRow=await p.evaluate(()=>{
          const main = document.querySelector('#app-main');
          const text = document.body.innerText.split('\n').filter(s=>/[а-яё]/i.test(s)&&!/(Аня|Борис|Кира|Набережная|Лесной клуб|Сбор в лесу)/.test(s));
          return [main.scrollWidth-main.clientWidth,text.slice(0,5)];
        });
        check(reportRow[0] <= 1, id + ' overflows horizontally by ' + reportRow[0] + 'px');
        report.push([width,id,...reportRow]);
        if(id==='profile'||id==='home')await p.screenshot({path:'.cache/mr/'+id+'-'+width+'.png'});
      };
      for(const id of ['home','trainings','groups','goals','events','competitions','calendar','profile'])await go(id);
      await p.getByText('Watches & apps',{exact:true}).first().waitFor();
      check((await p.locator('#app-main').innerText()).includes('Аня'),'display name changed');
      await lang('ru');
      await assertLanguage('ru');
      await p.getByText('Часы и приложения',{exact:true}).first().waitFor();
      await p.locator('[data-page=home]').getByText('Главная').waitFor();
      await lang('en');
      await p.locator('[data-page=home]').getByText('Home').waitFor();
      await p.locator('button[aria-label="Add workout"]').click();
      await p.getByText('Save run',{exact:true}).waitFor();
      await p.screenshot({path:'.cache/mr/add-'+width+'.png'});
      await p.goto(base+'?view=profile&lang=ru');
      await assertLanguage('ru');
      await lang('en');
      await p.reload();
      await assertLanguage('en');
      check(errors.length===0,errors.join(', '));
    } finally {await context.close()}
  }
  return report;
}