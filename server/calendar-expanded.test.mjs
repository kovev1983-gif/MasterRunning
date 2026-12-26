import test from 'node:test';
import assert from 'node:assert/strict';
import { gather, combine, seedCalendar, saveRows } from './race-calendar.mjs';
import { openDatabase } from './database.mjs';

const today = '2026-12-26';
const ticket = code => 'https://reg.russiarunning.com/event/' + code;
const slot = (name, distanceKm, price, extra={}) => ({name,type:'road',distanceKm,price,date:'2027-04-18T09:00:00',
  registrationOpen:true,registrationDateState:2,registrationOpenDate:'2026-12-01T00:00:00',registrationCloseDate:'2027-04-16T23:59:00',...extra});
const event = (code, city, place, address, races, extra={}) => ({code,title:'Забег '+code,city,place,address,races,
  beginDate:'2027-04-17T10:00:00',endDate:'2027-04-18T18:00:00',link:ticket(code),organizer:'Клуб',...extra});

test('RunList uses visible cards, scheduled running distances and current open prices nationwide',async()=>{
  const events=[event('omsk','Омск','Омск','Омская обл, г Омск',[slot('10 км',10,2200),slot('5 км',5,100,{registrationDateState:3,registrationCloseDate:'2026-12-20'})]),
    event('istanbul','Стамбул','Турция, Стамбул','Турция, г Стамбул',[slot('21 км',21,6500)]),
    event('doha','Доха','Катар','Катар, г Доха',[slot('10 км',10,1000,{registrationDateState:3})]),
    event('tour','Прага','Чехия','Чехия, г Прага',[slot('Пакет Спортсмен',21,10000)],{title:'Тур на марафон'}),
    event('hidden','Москва','Москва','Москва',[slot('5 км',5,700)])];
  const frame=JSON.stringify([1,'11:'+JSON.stringify({events})+'\n']);
  const html=events.slice(0,4).map(x=>`<a href="/event/${x.code}">${x.title}</a>`).join('')+`<script>self.__next_f.push(${frame})</script>`;
  const rows=await gather('runlist',async()=>new Response(html),today);
  assert.equal(rows.length,2);
  const omsk=rows.find(x=>x.city==='Омск');assert.equal(omsk.region,'Омская область');assert.equal(omsk.day,'2027-04-18');assert.equal(omsk.price,2200);assert.deepEqual(omsk.distances,[5000,10000]);
  const istanbul=rows.find(x=>x.international);assert.equal(istanbul.country,'Турция');assert.equal(istanbul.price,6500);assert.equal(istanbul.registrationUrl,ticket('istanbul'));
});

test('RunRadar follows the published pagination and regional day groups',async()=>{
  const region='https://runradar.ru/regions/omskaya-oblast',json=JSON.stringify({'@type':'CollectionPage',mainEntity:{itemListElement:[{name:'Омская область',url:region}]}});
  const card=(url,title,date)=>`<div><div data-slot="race-date-group-header"><h2>${date}</h2></div><div><article data-testid="race-card"><div><span data-slot="distance-chip">10 км</span></div><a data-slot="race-card-link" href="${url}">${title}</a><div><span><svg class="lucide-map-pin"></svg><span>Омск</span></span><span>ПроБЕГ</span></div></article></div></div>`;
  const html=await gather('runradar',async url=>new Response(url.endsWith('/regions')?`<script type="application/ld+json">${json}</script>`:url.includes('page=2')?card('/races/evening-2027-2','Вечерний бег','Сб, 17 апреля 2027'):card('/races/winter-2026-1','Зимний бег','Сб, 26 декабря')+`<a href="${region}?page=2">Следующая</a>`),today);
  assert.equal(html.length,2);assert.deepEqual(html.map(x=>x.day),['2026-12-26','2027-04-17']);assert.ok(html.every(x=>x.region==='Омская область'&&x.distances[0]===10000));
});

test('individual registration links merge alternative localities, but not a nationwide event in two cities',()=>{
  const base={id:'a',source:'begy',url:'https://begy.app/events/mile',title:'Севан Ультра Армения',day:'2027-06-12',city:'Дилижан',region:'',country:'Армения',kind:'race',distances:[200000],registrationUrl:ticket('SevanUtraArmeniya'),checkedAt:today,price:3000,regStatus:'open'};
  const updated={...base,id:'b',source:'runlist',url:'https://www.runlist.ru/event/SevanUtraArmeniya',city:'Цовагюх',price:1000,distances:[5000,200000]};
  const rows=combine([base,updated]);assert.equal(rows.length,1);assert.equal(rows[0].city,'Цовагюх');assert.equal(rows[0].price,1000);assert.equal(rows[0].sourceIds.length,2);
  const nationwide={...base,title:'Всероссийский полумарафон ЗаБег.РФ',registrationUrl:ticket('ZaBegRF2027'),country:'Россия',city:'Москва'};
  assert.equal(combine([nationwide,{...nationwide,id:'z',city:'Тюмень'}]).length,2);
});

test('regional filters use a consistent name and running excursions belong to the training calendar',()=>{
  const row={id:'excursion',source:'runlist',url:'https://www.runlist.ru/event/excursion',title:'Бегущий экскурсовод: беговая экскурсия',day:'2027-04-18',country:'Россия',city:'Ижевск',region:'Республика Удмуртская',kind:'race',distances:[5000]};
  const [result]=combine([row]);assert.equal(result.region,'Удмуртская Республика');assert.equal(result.kind,'training');
});

test('an older cached snapshot cannot replace a fresher race observation',async t=>{
  const db=await openDatabase();t.after(()=>db.close());
  await db.query("INSERT INTO race_sources(id) VALUES('runlist') ON CONFLICT DO NOTHING");
  const row={id:'test-dated-race',source:'runlist',title:'Забег',day:'2027-04-18',city:'Омск',url:'https://www.runlist.ru/event/test',international:false,checkedAt:'2026-12-26',price:2200};
  await saveRows(db,[row]);await saveRows(db,[{...row,checkedAt:'2026-12-06',price:1000}]);
  assert.equal((await db.query('SELECT details FROM external_races WHERE id=$1',[row.id])).rows[0].details.price,2200);
  await seedCalendar(db);
  assert.ok((await db.query("SELECT 1 FROM race_sources WHERE id='trailone'")).rows.length);
});
