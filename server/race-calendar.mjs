import {parseHTML} from 'linkedom';
import {gatherCatalog,catalogPage,gatherEurope} from './calendar-catalogs.mjs';
import {readRunlist,gatherRadar,gatherMountain,gatherTrailOne,gatherSportsauce,canonicalCalendarRegion,calendarKind} from './calendar-expanded.mjs';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {todayInMoscow,validDate,addDays} from '../src/domain/analytics.ts';
const cities=JSON.parse(await readFile(new URL('./race-cities.json',import.meta.url),'utf8'));
export const providers={racelist:{name:'racelist',origin:'https://racelist.ru'},begoplan:{name:'БегоПлан',origin:'https://begoplan.ru'},begy:{name:'BEGY',origin:'https://begy.app'},probeg:{name:'ПроБЕГ',origin:'https://probeg.org'},pace:{name:'PaceTrack',origin:'https://pacetrack.ru'},marathonec:{name:'Марафонец',origin:'https://marathonec.ru'},europeasia:{name:'Европа-Азия',origin:'https://ea-m.org'},steel:{name:'Стальной характер',origin:'https://steelcharacter.ru'},runlist:{name:'RunList',origin:'https://www.runlist.ru'},runradar:{name:'RunRadar',origin:'https://runradar.ru'},mountain:{name:'Mountain Race',origin:'https://mountain-race.ru'},trailone:{name:'Trail-1',origin:'https://trail1.ru'},sportsauce:{name:'СпортСоюз',origin:'https://sportsauce.ru'}};
const normalize=s=>String(s??'').trim().replace(/\s+/g,' '),fold=s=>normalize(s).toLowerCase().replaceAll('ё','е'),text=(el,q)=>normalize(el?.querySelector(q)?.textContent),list=s=>Array.isArray(s)?s:s?[s]:[];
const regHosts=['reg.russiarunning.com','russiarunning.com','reg.place','myrace.info','orgeo.ru','topliga.ru','topligasport.ru','iron-star.com','iron-star.ru','grom.club','russiarunning.ru','time4sport.ru','sportvokrug.ru','grom.place','toplist.run'];
const ruReg=url=>{try{const u=new URL(url);return regHosts.some(h=>u.hostname===h||u.hostname.endsWith('.'+h))}catch{return false}};
function safe(href,base){if(!href)return '';try{const u=new URL(href,base);if(u.protocol!=='https:'||u.username||u.password||u.port||!u.hostname.includes('.')||/^\d+[.\d]*$/.test(u.hostname)||/\.(local|internal|localhost)$/.test(u.hostname))return '';u.hash=u.hash==='#new_tab'?'':u.hash;return u.href}catch{return ''}}
function samePage(id,url){try{const u=new URL(url);return u.origin===providers[id].origin&&!u.username&&!u.password&&(id==='racelist'?/^\/event\/[\w%-]+\/?$/.test(u.pathname):id==='begy'?/^\/events\/[\w%-]+\/?$/.test(u.pathname):/^\/[\w%-]+\/?$/.test(u.pathname))}catch{return false}}
export function regionOf(city,region=''){const r=fold(region),c=fold(city);if(c==='москва')return 'Москва';if(c==='екатеринбург'||c==='новосибирск')return cities[c];if(/московск/.test(r))return 'Московская область';if(/^(москва|moskva)$/.test(r))return 'Москва';if(/краснодар|krasnodar/.test(r))return 'Краснодарский край';if(/тюмен|tyumen/.test(r))return 'Тюменская область';if(/ханты|хмао/.test(r))return 'ХМАО — Югра';if(/ямало|янао/.test(r))return 'ЯНАО';return cities[c]??''}
const countries=['Армения','Казахстан','Киргизия','Кыргызстан','Беларусь','Сербия','Турция','Египет','ОАЭ','Катар','Узбекистан','Китай','Грузия','Азербайджан','Монголия','Италия','Япония','Таиланд','Малайзия','Испания','Германия','Франция','Греция','Венгрия','Вьетнам'];
const cityCountries={'белград':'Сербия','шарм эль шейх':'Египет','дилижан':'Армения','онщ':'Монголия','алматы':'Казахстан','шарджа':'ОАЭ','дубай':'ОАЭ','баку':'Азербайджан','стамбул':'Турция','шарм-эль-шейх':'Египет'};
const dms=s=>{const out=[];for(const m of normalize(s).matchAll(/(\d+(?:[.,]\d+)?)\s*(км|километр[а-я]*|km|метр[а-я]*|м)(?=\s|$|[.,;)/+])/gi)){const n=Math.round(Number(m[1].replace(',','.'))*(/^(км|km|кил)/i.test(m[2])?1000:1));if(n>0&&n<=2000000)out.push(n)}for(const word of normalize(s).split(/[·|;]/).map(fold)){if(word==='марафон')out.push(42195);if(word==='полумарафон')out.push(21098)}return [...new Set(out)].sort((a,b)=>a-b)};
const rowKey=(id,sourceUrl,identity='')=>createHash('sha256').update(id+'|'+(identity||sourceUrl)).digest('hex').slice(0,40);
function iso(s){const m=/^(\d{4}-\d{2}-\d{2})/.exec(s??'');return m&&validDate(m[1])?m[1]:null}
function graph(d){let results=[];for(const sc of d.querySelectorAll('script[type="application/ld+json"]'))try{const j=JSON.parse(sc.textContent);results.push(...list(j).flatMap(x=>[x,...list(x['@graph'])]))}catch{}return results.find(v=>list(v['@type']).some(t=>t==='SportsEvent'||t==='Event'))}
function sport(title,category=''){return !/лыж|велосип|велогон|плаван|триатлон|парус|дуатлон|лыжероллер|заплыв|акватлон|спортивная ходьба/i.test(title+' '+category)}
function registrationLink(url,landing){if(!url||url===landing)return false;const u=new URL(url);return u.pathname.replaceAll('/','').length>0&&!/^\/(?:login|signin|sign-up|account|profile|registration|register)(?:\.php)?\/?$/i.test(u.pathname)}
export function organizerNames(value){const seen=new Map();for(const entry of list(value)){const n=normalize(typeof entry==='string'?entry:entry?.name);if(!n||n.length>160||/^(?:https?:|www\.|не указан|организатор$|неизвестно|нет данных|BEGY|racelist|PaceTrack|БегоПлан|ПроБЕГ)$/i.test(n)||/^[\w.-]+\.[a-z]{2,}\/?$/i.test(n)||n.includes('://'))continue;seen.set(fold(n),n)}return [...seen.values()]}
function catalogKit(){return {safe,registrationLink,ruReg,dms,regionOf,sport,rowKey,organizerNames}}
export function readCatalog(id,html,url,today=todayInMoscow()){return catalogPage(id,html,url,today,catalogKit())}
export function parseDetail(id,html,url,hint={},today=todayInMoscow()){
 if(!samePage(id,url))return null;const doc=parseHTML(html).document,e=graph(doc);if(!e)return null;
 const title=normalize(e.name),day=iso(e.startDate);if(!day||day<today||!title||/EventCancelled|EventPostponed/i.test(e.eventStatus??'')||!sport(title,hint.sport))return null;
 const loc=list(e.location)[0]??{},ad=loc.address??{},city=normalize(ad.addressLocality||hint.city||loc.name?.split(',')[0]),intl=id==='begy'&&hint.domestic!==true,region=regionOf(city,ad.addressRegion)||hint.region||'';
 const abroad=countries.find(c=>fold(loc.name+' '+(ad.streetAddress??'')+' '+(ad.addressCountry??'')).includes(fold(c)))??cityCountries[fold(city)];
 if((!intl&&!region)||(intl&&!abroad))return null;
 const allOffers=list(e.offers),offers=allOffers.flatMap(o=>list(o.offers).length?list(o.offers):[o]);
 const eligible=offers.filter(o=>(!o.validFrom||iso(o.validFrom)<=today)&&(!o.priceValidUntil||iso(o.priceValidUntil)>=today)&&(!o.validThrough||iso(o.validThrough)>=today));
 const open=o=>!/SoldOut|Discontinued|OutOfStock|PreSale/i.test(o.availability??''),avail=eligible.filter(open),eventClosed=/EventCancelled|EventPostponed/i.test(e.eventStatus??'')||(/закрыта|закончились/i.test(hint.status??'')&&!avail.some(o=>/InStock/.test(o.availability)));
 const mapped=avail.map(o=>({o,url:safe(o.url,url)}));let chosen=mapped.find(x=>ruReg(x.url)&&registrationLink(x.url,url))??mapped.find(x=>registrationLink(x.url,url))??mapped.find(x=>x.url);
 if(intl&&(!chosen||!ruReg(chosen.url)||!registrationLink(chosen.url,url)||eventClosed||!/InStock|LimitedAvailability/.test(chosen.o.availability??'')||chosen.o.priceCurrency!=='RUB'))return null;
 const currency=chosen?.o.priceCurrency??avail.find(o=>o.priceCurrency)?.priceCurrency??null,fees=avail.filter(o=>o.priceCurrency===currency).map(o=>o.price??o.lowPrice).filter(n=>n!=null&&n!==''&&Number.isFinite(Number(n))&&Number(n)>=0).map(Number);
 const distances=[...new Set([...offers.flatMap(o=>dms(o.name)),...(hint.distances??[])])].sort((a,b)=>a-b);
 const link=chosen?.url??'',direct=!eventClosed&&registrationLink(link,url),closed=eventClosed||(!avail.length&&offers.length>0);
 const regStatus=closed?'closed':direct?'open':'unknown',time=x=>/^\d{4}-\d\d-\d\dT(\d\d:\d\d)/.exec(x??'')?.[1]??null;
 return {id:rowKey(id,url),source:id,title:title.slice(0,220),day,city,region:intl?normalize(ad.addressRegion):region,country:intl?abroad:'Россия',international:intl,kind:hint.kind==='training'||/тренировк|беговая экскурсия|5 [вВ][её]рст|парковая пробежка/i.test(title)?'training':'race',endDate:iso(e.endDate),startTime:time(e.startDate),endTime:time(e.endDate),distances,price:fees.length?Math.min(...fees):null,currency,regStatus,registrationUrl:direct?link:null,organizerUrl:!direct&&link!==url?link:null,url,checkedAt:today,organizers:organizerNames(e.organizer)};
}
const monthNames='января февраля марта апреля мая июня июля августа сентября октября ноября декабря'.split(' ');
export function parkSchedule(html,today=todayInMoscow()){
 const doc=parseHTML(html).document,e=graph(doc),source=providers.begoplan.origin+'/races/5-verst',registration=safe(list(e?.offers)[0]?.url,source);
 if(!e||registration!=='https://5verst.ru/register/'||!/бесплатн/i.test(e.description??'')||!dms(e.description).includes(5000))return [];
 const dates=[...doc.querySelectorAll('.edition-date')].map(el=>normalize(el.textContent).split(' ')).map(([dd,mm,yy])=>yy+'-'+String(monthNames.indexOf(mm)+1).padStart(2,'0')+'-'+String(dd).padStart(2,'0')).filter(d=>validDate(d)&&d>=today);
 const locations=list(e.location),rows=[];for(const part of doc.querySelectorAll('.places-city')){const city=text(part,'.places-city-name'),region=regionOf(city);if(!region)continue;
 for(const a of part.querySelectorAll('li>a[href]')){const name=normalize(a.textContent.replace('↗','')),url=safe(a.getAttribute('href'),source);if(!name||!url||new URL(url).hostname!=='5verst.ru'||!locations.some(l=>fold(l.address?.addressLocality)===fold(city)&&fold(l.name).startsWith(fold(name))))continue;
 for(const day of dates)rows.push({id:rowKey('begoplan',url,day+'|'+url),source:'begoplan',title:'5 вёрст · '+name,day,city,region,country:'Россия',international:false,kind:'training',distances:[5000],price:0,currency:'RUB',regStatus:'open',registrationUrl:registration,organizerUrl:url,url:source,series:true,organizers:['5 вёрст'],checkedAt:today});}}
 return rows;
}
export function candidates(id,html,kind='race',domestic=false){const doc=parseHTML(html).document,out=[];for(const a of doc.querySelectorAll(id==='begy'?'a.ecard':'a.erow')){const url=safe(a.getAttribute('href'),providers[id].origin);if(!samePage(id,url))continue;const meta=text(a,'.erow__meta').split(' · '),city=id==='begy'?text(a,'.ecard__city'):meta[1],sportName=meta[0],region=regionOf(city);
 if(id==='racelist'&&(!/^(Бег|Трейл)$/i.test(sportName)||!region))continue;
 const distances=[...a.querySelectorAll(id==='begy'?'.ecard__d':'.card-dist>span:not(.card-dist__more)')].flatMap(n=>{const s=normalize(n.textContent);return dms(/^\d+(?:[.,]\d+)?$/.test(s)?s+' км':s)});
 out.push({url,kind,domestic,city,region,sport:sportName,status:text(a,'.ecard__meta,.erow__status'),distances});}return out}
const headers={'User-Agent':'Virgin42Calendar/0.12 (+https://master-running.com/sources.html)','Accept':'text/html','Accept-Language':'ru'};
async function page(url,fetcher){const r=await fetcher(url,{headers,redirect:'error',signal:AbortSignal.timeout(13000)});if(!r.ok){const error=Error('HTTP '+r.status);error.status=r.status;throw error};if(Number(r.headers.get('content-length')??0)>5000000)throw Error('Слишком большой ответ');const chunks=[];let bytes=0;for await(const c of r.body){bytes+=c.length;if(bytes>5000000)throw Error('Слишком большой ответ');chunks.push(c)}return Buffer.concat(chunks).toString('utf8')}
export async function gather(id,fetcher=fetch,today=todayInMoscow()){
 if(id==='runlist')return readRunlist(await page(providers[id].origin+'/events',fetcher),providers[id].origin,today,catalogKit());
 if(id==='runradar')return gatherRadar(providers[id].origin,u=>page(u,fetcher),today,catalogKit());
 if(id==='mountain')return gatherMountain(providers[id].origin,u=>page(u,fetcher),today,catalogKit());
 if(id==='trailone')return gatherTrailOne(providers[id].origin,u=>page(u,fetcher),today,catalogKit());
 if(id==='sportsauce')return gatherSportsauce(providers[id].origin,u=>page(u,fetcher),today,catalogKit());
 if(id==='europeasia')return gatherEurope(providers[id].origin,u=>page(u,fetcher),today,catalogKit());
 if(['pace','probeg','marathonec','steel'].includes(id))return gatherCatalog(id,providers[id].origin,u=>page(u,fetcher),today,catalogKit());
 if(id==='begoplan'){const rows=parkSchedule(await page(providers[id].origin+'/races/5-verst',fetcher),today);if(!rows.length)throw Error('Нет событий в календаре');return rows}
 const origin=providers[id].origin,urls=id==='begy'?[['/events/podborki/zarubezhnye-starty','race'],...['tiumen','moskva','novosibirsk','ekaterinburg','krasnodar','sochi'].map(slug=>[slug==='moskva'?'/zabegi-moskva':'/events/'+slug,'race','domestic']),...Object.entries({'moskovskaia-oblast':'Московская область','krasnodarskii-krai':'Краснодарский край','novosibirskaia-oblast':'','sverdlovskaia-oblast':''}).map(([slug,region])=>['/events/region/'+slug,'race','domestic',region])]:[['/calendar?d=run','race'],['/calendar?d=trail','race'],['/calendar?c='+encodeURIComponent('Тюмень'),'race'],['/calendar?c='+encodeURIComponent('Новосибирск'),'race'],['/calendar?c='+encodeURIComponent('Екатеринбург'),'race'],['/calendar?r=krasnodarskiy-kray','race'],['/trainings','training']];
 const found=new Map();let complete=true;
 for(const [path,kind,dom,scopeRegion] of urls){let url=origin+path;const seen=new Set();
  while(url&&!seen.has(url)&&seen.size<15){seen.add(url);
   try{const html=await page(url,fetcher),here=candidates(id,html,kind,dom==='domestic');
    for(const c of here){const d=dom&&c.url.match(/(20\d\d-\d\d-\d\d)\/?$/)?.[1];if(d&&d<today)continue;if(scopeRegion&&!c.region)c.region=scopeRegion;found.set(c.url,c)}
    const doc=parseHTML(html).document,base=new URL(url);let next='';
    for(const a of doc.querySelectorAll('a[href]')){const href=a.getAttribute('href');if(!/(?:[?&])(?:page|upcomingPage)=/i.test(href)||/history|past/i.test(href))continue;const v=safe(href,url);if(!v)continue;const link=new URL(v);if(link.origin!==origin||link.pathname!==base.pathname)continue;
     const k=link.searchParams.has('upcomingPage')?'upcomingPage':'page';if(Number(link.searchParams.get(k))===Number(base.searchParams.get(k)||1)+1){next=v;break}}
    url=next;if(url)await new Promise(r=>setTimeout(r,350));
   }catch{complete=false;break}
  }if(url&&seen.size>=15)complete=false
 }
 const targets=[...found.values()].sort((a,b)=>Number(b.kind==='training')-Number(a.kind==='training')),rows=[];let i=0,loaded=0;
 await Promise.all(Array.from({length:2},async()=>{while(i<targets.length){const c=targets[i++];try{const row=parseDetail(id,await page(c.url,fetcher),c.url,c,today);loaded++;if(row)rows.push(row)}catch{complete=false}await new Promise(r=>setTimeout(r,200))}}));
 if(!rows.length||!loaded)throw Error('Не найдены подтверждённые старты');return Object.assign(rows,{partial:!complete});
}
export async function saveRows(tx,rows){for(const r of rows)await tx.query("INSERT INTO external_races(id,source,title,city,day,url,international,details) VALUES($1,$2,$3,$4,$5,$6,$7,$8::jsonb) ON CONFLICT(id) DO UPDATE SET title=excluded.title,city=excluded.city,day=excluded.day,url=excluded.url,international=excluded.international,details=excluded.details,updated_at=now() WHERE coalesce(left(external_races.details->>'checkedAt',10),'')<=coalesce(left(excluded.details->>'checkedAt',10),'')",[r.id,r.source,r.title,r.city,r.day,r.url,r.international,JSON.stringify(r)]);}
export async function collectCalendar(db,fetcher=fetch){
 const job=(await db.query("UPDATE race_sources SET last_attempt=now(),next_at=now()+interval '60 minutes' WHERE id=(SELECT id FROM race_sources WHERE id=ANY($1::text[]) AND next_at<=now() ORDER BY next_at,id LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING id",[Object.keys(providers)])).rows[0];if(!job)return;
 try{const rows=await gather(job.id,fetcher),status=rows.partial?'Часть источника недоступна':'ok';await db.transaction(async tx=>{await saveRows(tx,rows);await tx.query("UPDATE race_sources SET last_success=now(),next_at=now()+CASE WHEN $2='ok' THEN interval '7 days' ELSE interval '12 hours' END,status=$2 WHERE id=$1",[job.id,status]);await tx.query('INSERT INTO race_audit(source,changes,status) VALUES($1,$2,$3)',[job.id,rows.length,status])});return rows.length}
 catch(e){await db.query("UPDATE race_sources SET next_at=now()+interval '12 hours',status=$2 WHERE id=$1",[job.id,'Не удалось обновить источник']);await db.query("INSERT INTO race_audit(source,changes,status) VALUES($1,0,'Ошибка обновления')",[job.id]);return 0}
}
export async function seedCalendar(db){const data=JSON.parse(await readFile(new URL('./calendar-seed.json',import.meta.url),'utf8'));await db.transaction(async tx=>{for(const id of Object.keys(providers)){await tx.query('INSERT INTO race_sources(id) VALUES($1) ON CONFLICT DO NOTHING',[id]);const lock=await tx.query('SELECT last_success FROM race_sources WHERE id=$1 FOR UPDATE',[id]);const stamp=data.checks?.[id]?.at??data.checkedAt;if(!lock.rows.length||!Number.isFinite(Date.parse(stamp))||(lock.rows[0].last_success&&new Date(lock.rows[0].last_success).getTime()>=Date.parse(stamp)))continue;const rows=data.items.filter(r=>r.source===id);if(!rows.length)continue;await saveRows(tx,rows);await tx.query("UPDATE race_sources SET last_success=$2,next_at=greatest(now(),$2::timestamptz+CASE WHEN $3='ok' THEN interval '7 days' ELSE interval '12 hours' END),status=$3 WHERE id=$1",[id,stamp,data.checks?.[id]?.status??'ok']);await tx.query("INSERT INTO race_audit(source,changes,status) VALUES($1,$2,'Первичная загрузка')",[id,rows.length])}})}
export function verifiedDates(r){
 if(!r.international&&r.region)r={...r,region:canonicalCalendarRegion(r.region)};
 if(r.kind==='race'&&calendarKind(r.title??'')==='training')r={...r,kind:'training'};
 const ticket=r.registrationUrl||r.organizerUrl||r.url;
 if(/\/event\/SevanUtraArmeniya\/?$/i.test(ticket??'')&&r.day==='2027-06-12')return {...r,city:'Цовагюх',region:'Гехаркуникская область',country:'Армения',international:true,endDate:'2027-06-14'};
 if(/\/event\/khuvsgul2027\/?$/i.test(ticket??'')&&r.day==='2027-09-01')return {...r,city:'Озеро Хубсугул',country:'Монголия',international:true,endDate:'2027-09-05'};
 if(/\/event\/Abkhaziyatreyl\/?$/i.test(ticket??'')&&r.day==='2027-06-05')return {...r,city:'Сухум',region:'',country:'Абхазия',international:true};
 if(/(?:ультратрейл|трейл).*восьм[её]рк/i.test(r.title??'')&&['2027-07-15','2027-07-17'].includes(r.day))return {...r,day:'2027-07-17',city:'Перевалка',region:'Краснодарский край',endDate:null};
 if(/шигирский идол/i.test(r.title??'')&&r.day==='2027-07-11')return {...r,city:'Дегтярск',region:'Свердловская область'};
 if(r.source==='pace'&&/^MRC Moscow клубный забег$/i.test(r.title))return {...r,kind:'training',organizers:['Mikkeller Running Club Moscow']};
 if(r.day==='2027-09-03'&&/rosa wild fest 2026/i.test(r.title))return {...r,title:'Rosa Wild Fest 2027',endDate:'2027-09-05',organizerUrl:'https://www.wildtrail.ru/rwt/'};
 if(r.day==='2027-04-03'&&/сириус автодром/i.test(r.title)&&['сочи','сириус'].includes(fold(r.city)))return {...r,city:'Сириус',endDate:'2027-04-04',organizerUrl:'https://events.run-rus.com/event/SiriusAutodrom2027'};
 // The organizer publishes April 17–18. Apply only to the known one-day-shifted listing for this edition.
 if(r.registrationUrl==='https://reg.russiarunning.com/event/40yBelgradskiymarafon2027'&&r.day==='2027-04-18'&&r.endDate==='2027-04-19')
   return {...r,day:'2027-04-17',endDate:'2027-04-18',organizerUrl:'https://www.erch2027.com/runner-information/'};
 // BEGY also exposes next-day, all-day calendar boundaries. They do not establish a second race day.
 if(r.source==='begy'&&!r.startTime&&!r.endTime&&r.endDate===addDays(r.day,1))return {...r,endDate:null};
 return r;
}
const raceFold=s=>fold(s).normalize('NFC').replace(/[«»“”"'’]/g,'').replace(/[–—]/g,'-').replace(/\s+/g,' ');
function seriesKey(t){
 const v=raceFold(t);
 const bib=/\bcity\s*trail[\s-]*([1-9])\b/i.exec(v);if(bib)return 'citytrail'+bib[1];
 const number=/^(\d+)/.exec(v)?.[1];if(number&&/покровские пруды|битцевская прямая/.test(v))return (/покровские пруды/.test(v)?'покровскиепруды':'битцевскаяпрямая')+number;
 for(const [re,k] of [[/баба ягодка опять/,'бабаягодкаопять'],[/мемориал.*новожилова/,'мемориалновожилова'],[/пробег.*буркова/,'пробегбуркова'],[/пробег.*крупско(?:го|му)/,'пробегкрупского'],[/пробег.*кузнецова|кубок героя.*кузнецова/,'пробегкузнецова'],[/пробег.*гимаевой/,'пробеггимаевой'],[/дню рождения.*урал[\s-]*эльма/,'уралэльмадр'],[/дня рождения.*урал[\s-]*100/,'урал100др'],[/гандикап.*урал[\s-]*100/,'урал100гандикап'],[/иван васильевич меняет профессию/,'киноиванвасильевич'],[/первый старт.*новогодний|новогодний.*первый старт/,'новогоднийпервыйстарт'],[/большой фестиваль бега/,'большойфестивальбега']])if(re.test(v))return k;
 
 // Distinctive published series names. Each key is still scoped to city, day, discipline and country.
 for(const [re,key] of [[/за\s*бег[.\s]*рф/,'забегрф'],[/европа[\s-]*азия/,'европаазия'],[/space\s*carnival/,'spacecarnival'],[/хвойн(?:ый|ого)\s*(?:трейл|trail)|(?:трейл|trail)\s*хвойн/,'хвойныйтрейл'],[/химкинский лес/,'химкинскийлес'],[/быстрый пес/,'быстрыйпес'],[/лисья гора/,'лисьягора'],[/эстафета по садовому кольцу/,'эстафетапосадовомукольцу'],[/майская гроза/,'майскаягроза'],[/соревнования.*скорость/,'соревнованияскорость'],[/white bride ultra/,'whitebrideultra'],[/rosa wild (fest|trail)/,'rosawildfest'],[/серые ночи/,'серыеночи'],[/шигирский идол/,'шигирскийидол']])if(re.test(v))return key;
 return '';
}
const titleKey=t=>{const known=seriesKey(t);if(known)return known;const base=raceFold(t).replace(/^(?:[ivxlcdm]+|[ххiіv]+)\s+/i,'').replace(/^(\d+)[- ](?:й|ый|ой|ая|я|е|го)\s+/,'$1 ').replace(/\b\d{1,2}[./]\d{1,2}[./]20\d\d\b/g,'').replace(/20\d\d/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim(),cleaned=base.replace(/(?:^| )(?:пробег|трейл|полумарафон|забег|ультратрейл|марафон)(?= |$)/g,'').replace(/\s+/g,'');return cleaned.length>=5?cleaned:base.replace(/\s+/g,'')};
function reconcileEditions(rows){
 // Use independent calendars for the same named edition, only for explicitly identified conflicts.
 const by=(day,city,series)=>rows.filter(r=>r.day===day&&fold(r.city)===city&&seriesKey(r.title)===series);
 const half=by('2027-05-22','новосибирск','забегрф');const confirmed=half.some(r=>r.source==='probeg')&&half.some(r=>r.source!=='begy'&&r.source!=='probeg');
 return rows.map(r=>{
  if(confirmed&&r.source==='begy'&&r.day==='2027-05-21'&&fold(r.city)==='новосибирск'&&seriesKey(r.title)==='забегрф')return {...r,day:'2027-05-22',endDate:null};
  return r;
 })
}
function observedOrganizer(r){
 if(r.organizers?.length)return r.organizers;
 // These are the organizer sites linked as "Сайт" by the calendar, never ticket platforms.
 const site=r.organizerUrl;if(!site)return [];
 let host;try{host=new URL(site).hostname.toLowerCase()}catch{return []}
 for(const [domain,brand] of [['runc.run','Беговое сообщество'],['ea-m.org','Серия забегов «Европа-Азия»'],['steelcharacter.ru','Стальной характер'],['grom.family','Grom'],['5verst.ru','5 вёрст']])if(host===domain||host.endsWith('.'+domain))return [brand];return [];
}
function evidenceKeys(r){
 const cityKey=c=>fold(c).replace(/^(?:г\.|город)\s*/,'');
 const town=cityKey(r.city),series=seriesKey(r.title),area=series==='rosawildfest'&&['сочи','красная поляна','эсто-садок'].includes(town)?'сочи':town;const stem=[r.day,fold(r.country),area,r.kind].join('|')+'|';let edition=titleKey(r.title);if(r.day==='2027-05-22'&&area==='тюмень'&&/фестиваль бега.*стальной характер/i.test(r.title))edition='забегрф';if(r.day==='2027-09-18'&&area==='екатеринбург'&&/laser night run|^ночной забег в екатеринбурге$/i.test(r.title))edition='европаазия';if(r.day==='2027-06-19'&&area==='москва'&&/^ночной забег( в москве)?$/i.test(r.title))edition='ночнойзабегмосква';if(area==='екатеринбург'&&r.day==='2027-05-10'&&/пробег.*дню победы/i.test(r.title))edition='деньпобедыекатеринбург';if(area==='екатеринбург'&&r.day==='2027-08-07'&&/дн[юя] физкультурника/i.test(r.title))edition='деньфизкультурникаекатеринбург';
 const keys=[stem+'title:'+edition];if(r.series)return keys;
 for(const [link,reg] of [[r.registrationUrl,true],[r.organizerUrl,false],[r.url,false]]){if(!link||!registrationLink(link,''))continue;const u=new URL(link);if(!reg&&!/^\/(?:events?|races?|raspisanie)\/[\w%-]+\/?$/i.test(u.pathname))continue;if(/^\/(?:events?|races?|register|registration|calendar|series|signup|account|org|home)\/?$/i.test(u.pathname))continue;for(const k of [...u.searchParams.keys()])if(k.startsWith('utm_')||k==='ref')u.searchParams.delete(k);u.hash='';keys.push(stem+'link:'+u.href.replace(/\/$/,''));
  // An individual RussiaRunning entry is the same event even when aggregators
  // use the nearest city or a different locality. Nationwide series retain their cities.
  if(u.hostname==='reg.russiarunning.com'&&/^\/event\/[\w%-]+\/?$/i.test(u.pathname)&&series!=='забегрф'&&!/\/event\/zabeg(?:rf)?20\d\d\/?$/i.test(u.pathname))keys.push([r.day,r.kind,'ticket',u.pathname.toLowerCase().replace(/\/$/,'')].join('|'));
 }
 return keys
}
export function combine(rows){
 // This specific unconfirmed listing assigns the Tomsk race to Novosibirsk. Keep the raw observation for review.
 const usable=rows.filter(r=>!(r.url==='https://begy.app/events/tomskii-polumarafon-2027-08-16'&&r.city==='Новосибирск'&&r.day==='2027-08-16'));
 const rank=r=>['europeasia','sportsauce','trailone'].includes(r.source)?3:r.source==='runlist'?2:0;
 const sorted=reconcileEditions(usable.map(verifiedDates)).sort((a,b)=>Number(b.price!=null)-Number(a.price!=null)||Number(!!b.registrationUrl)-Number(!!a.registrationUrl)||String(b.checkedAt??'').localeCompare(String(a.checkedAt??''))||rank(b)-rank(a)||a.id.localeCompare(b.id));
 const parents=sorted.map((_,i)=>i),owners=new Map(),groups=new Map();const root=i=>{while(parents[i]!==i){parents[i]=parents[parents[i]];i=parents[i]}return i};
 sorted.forEach((r,i)=>{for(const k of evidenceKeys(r)){if(owners.has(k))parents[root(i)]=root(owners.get(k));else owners.set(k,i)}});
 sorted.forEach((r,i)=>{const key=root(i),source={id:r.source,url:r.url},org=organizerNames(observedOrganizer(r)),p=groups.get(key);
  if(!p){groups.set(key,{...r,organizers:org,sources:[source],sourceIds:[r.id]});return}
  if(!p.sourceIds.includes(r.id))p.sourceIds.push(r.id);p.distances=[...new Set([...p.distances,...r.distances])].sort((a,b)=>a-b).filter((distance,_,all)=>!(distance===42200&&all.includes(42195)||distance===21100&&all.includes(21098)));p.organizers=organizerNames([...p.organizers,...org]);if(!p.sources.some(v=>v.id===source.id))p.sources.push(source);
  if(!p.registrationUrl&&p.regStatus!=='closed'&&r.registrationUrl){p.registrationUrl=r.registrationUrl;p.regStatus=r.regStatus}
  p.organizerUrl||=r.organizerUrl;p.startTime||=r.startTime;if(r.endDate&&r.endDate>r.day&&(!p.endDate||p.endDate<=p.day))p.endDate=r.endDate;
 });return [...groups.values()].sort((a,b)=>a.day.localeCompare(b.day)||a.title.localeCompare(b.title,'ru'))
}
export async function calendarFeed(db){const today=todayInMoscow(),items=combine((await db.query("SELECT details FROM external_races WHERE details IS NOT NULL AND day>=$1 AND (details->>'checkedAt')::date>=($1::date-21) ORDER BY day,id",[today])).rows.map(r=>r.details));return {items,sources:(await db.query("SELECT id,last_success AS updated,next_at AS next,status FROM race_sources WHERE id=ANY($1::text[]) ORDER BY id",[Object.keys(providers)])).rows.map(r=>({...r,name:providers[r.id].name,url:providers[r.id].origin}))}}
