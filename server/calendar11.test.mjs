import test from 'node:test';
import assert from 'node:assert/strict';
import {openDatabase} from './database.mjs';
import {calendarFeed,collectCalendar,combine,verifiedDates,parseDetail,parkSchedule,saveRows} from './race-calendar.mjs';
import {addDays,todayInMoscow} from '../src/domain/analytics.ts';
const today=todayInMoscow(),day=addDays(today,8),link='https://reg.russiarunning.com/event/Belgrade',origin='https://begy.app/events/belgrade';
const markup=(over={})=>'<script type="application/ld+json">'+JSON.stringify({'@type':'SportsEvent',name:'Полумарафон',startDate:day,location:{name:'Белград, Сербия',address:{addressLocality:'Белград',addressCountry:'RU'}},offers:[{name:'10 км',price:2500,priceCurrency:'RUB',url:link,availability:'https://schema.org/InStock'},{name:'21,1 км',price:100,priceCurrency:'RUB',validThrough:addDays(today,-1),url:link}],...over})+'</script>';
test('international calendar requires an open Russian registration and excludes expired prices and unsafe or unsupported offers',()=>{
 const base=parseDetail('begy',markup(),origin,{},today);assert.equal(base.country,'Сербия');assert.equal(base.price,2500);assert.deepEqual(base.distances,[10000,21100]);assert.equal(base.registrationUrl,link);
 for(const offer of [{url:'https://elsewhere.example/pay',priceCurrency:'RUB',availability:'InStock'},{url:link,priceCurrency:'EUR',availability:'InStock'},{url:link,priceCurrency:'RUB',availability:'SoldOut'},{url:'javascript:alert(1)',priceCurrency:'RUB',availability:'InStock'}])assert.equal(parseDetail('begy',markup({offers:offer}),origin,{},today),null);
 assert.equal(parseDetail('begy',markup({eventStatus:'https://schema.org/EventCancelled'}),origin,{},today),null);
});
test('regional cards distinguish unknown price from free; duplicates preserve a closed registration',()=>{
 const a=parseDetail('racelist',markup({location:{address:{addressLocality:'Новосибирск'}},offers:[{name:'5 км',url:link,availability:'InStock'}]}),'https://racelist.ru/event/park',{},today);assert.equal(a.price,null);assert.equal(a.region,'Новосибирская область');
 const b={...a,registrationUrl:null,price:0,regStatus:'closed'};const d=combine([a,b]);assert.equal(d.length,1);assert.equal(d[0].registrationUrl,null);
});
test('park sessions use published editions only and different venues sharing one registration remain distinct',()=>{
 const loc=n=>({name:n+', Москва',address:{addressLocality:'Москва'}}),series={'@type':'SportsEvent',description:'Бесплатные пробежки на 5 км',location:[loc('Парк А'),loc('Парк Б')],offers:{url:'https://5verst.ru/register/'}};
 const mock='<script type="application/ld+json">'+JSON.stringify(series)+'</script><span class="edition-date">12 декабря 2026</span><span class="edition-date">5 декабря 2026</span><div class="places-city"><h3 class="places-city-name">Москва</h3><ul><li><a href="https://5verst.ru/one/">Парк А↗</a></li><li><a href="https://5verst.ru/two/">Парк Б↗</a></li></ul></div>';
 const rows=parkSchedule(mock,'2026-12-06');assert.equal(rows.length,2);assert.equal(combine(rows).length,2);assert.equal(rows[0].price,0);assert.equal(rows[0].kind,'training');assert.equal(rows[0].day,'2026-12-12');
});
test('weekly collector keeps the last good rows after a failed fetch and schedules the next successful check seven days later',async t=>{
 const db=await openDatabase();t.after(()=>db.close());const saved=parseDetail('begy',markup(),origin,{},today);await saveRows(db,[saved]);await db.query("UPDATE race_sources SET next_at=now()+interval '30 days'");await db.query("UPDATE race_sources SET next_at=now()-interval '2 seconds' WHERE id='begy'");
 await collectCalendar(db,async()=>{throw Error('temporary')});assert.equal((await calendarFeed(db)).items.length,1);
 await db.query("UPDATE race_sources SET next_at=now()-interval '2 seconds' WHERE id='begy'");await collectCalendar(db,async url=>new Response(url.endsWith('/events/belgrade')?markup():url.includes('/podborki/')?'<a class="ecard" href="/events/belgrade"><span class="ecard__city">Белград</span></a>':'<main></main>'));
 const row=(await db.query("SELECT status,EXTRACT(EPOCH FROM(next_at-last_success)) AS seconds FROM race_sources WHERE id='begy'")).rows[0];assert.equal(row.status,'ok');assert.ok(Math.abs(Number(row.seconds)-604800)<2);assert.equal((await calendarFeed(db)).items[0].registrationUrl,link);
});

test('published organizer dates take precedence over the known all-day offset, without pinning a rescheduled event',()=>{const r={source:'begy',registrationUrl:'https://reg.russiarunning.com/event/40yBelgradskiymarafon2027',day:'2027-04-18',endDate:'2027-04-19'};assert.equal(verifiedDates(r).day,'2027-04-17');assert.equal(verifiedDates(r).endDate,'2027-04-18');assert.equal(verifiedDates({...r,day:'2027-05-15',endDate:'2027-05-16'}).day,'2027-05-15');assert.equal(verifiedDates({...r,registrationUrl:'https://example.com'}).endDate,null)});
