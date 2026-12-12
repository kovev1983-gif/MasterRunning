import {parseHTML} from 'linkedom';
import {validDate} from '../src/domain/analytics.ts';
const clean=s=>String(s??'').replace(/\s+/g,' ').trim();
const name=n=>clean(n?.textContent);
const months='января февраля марта апреля мая июня июля августа сентября октября ноября декабря'.split(' ');
const date=(d,m,y)=>{const s=y+'-'+String(m).padStart(2,'0')+'-'+String(d).padStart(2,'0');return validDate(s)?s:null};
const numeric=s=>{const match=/^(\d\d?)[./](\d\d?)[./](20\d\d)$/.exec(clean(s));return match&&date(match[1],match[2],match[3])};
const regional={36:'Краснодарский край',46:'Москва',47:'Московская область',52:'Новосибирская область',68:'Свердловская область',80:'Тюменская область',86:'ХМАО — Югра',93:'ЯНАО'};
const marRegions={'moskovskaya-oblast':'Московская область','tyumenskaya-oblast':'Тюменская область','krasnodarskij-kraj':'Краснодарский край','hanty-mansijskij-avtonomnyj-okrug':'ХМАО — Югра','yamalo-nenetskij-avtonomnyj-okrug':'ЯНАО'};
function nextPage(doc,url,id){const here=new URL(url),p=Number(here.searchParams.get('page')||1);
 for(const a of doc.querySelectorAll('a[href*="page="]')){const u=new URL(a.getAttribute('href'),here);if(u.origin===here.origin&&u.pathname===here.pathname&&Number(u.searchParams.get('page'))===p+1&&(id!=='pace'||/^\/races\/(?:20\d\d-\d\d|city\/[a-z0-9-]+)$/.test(u.pathname)))return u.href}return null}
export function catalogPage(id,html,url,today,kit){
 const {safe,registrationLink,ruReg,dms,regionOf,sport,rowKey}=kit,doc=parseHTML(html).document,rows=[];
 const add=(title,day,city,region,link,dist,extra={})=>{
   title=clean(title);city=clean(city);if(!validDate(day)||day<today||!title||!city||!region||!link||!sport(title)||/5\s*в[её]рст|parkrun|паркран|тренировк|парковая пробежка|отмен[её]н|дата уточняется|северная ходьба|скандинавская ходьба/i.test(title))return;
   rows.push({id:rowKey(id,link,day+'|'+link+'|'+title),source:id,title:title.slice(0,220),day,city,region,country:'Россия',international:false,kind:'race',distances:[...new Set(dist)].sort((a,b)=>a-b),price:null,currency:null,regStatus:'unknown',registrationUrl:null,organizers:[],url:link,checkedAt:today,...extra});
 };
 if(id==='pace'){
  for(const a of doc.querySelectorAll('a.block[href^="/races/"]')){const link=safe(a.getAttribute('href'),url);if(!link||!/^\/races\/[\w%-]+$/.test(new URL(link).pathname))continue;
   if(/дата предварительная|дата уточняется|отмен[её]н/i.test(name(a)))continue;const cell=a.querySelector('.min-w-0');if(!cell)continue;const [when,title,place,dist]=[...cell.children].map(name),[geo,disc]=String(place).split(' · '),geos=geo.split(',').map(clean);if(!/^(бег|трейл)$/i.test(disc??'')||geos.at(-1)!=='Россия')continue;
   const ds=String(when).split(/\s+[—–-]\s+/).map(numeric),city=geos[0];add(title,ds[0],city,regionOf(city,geos.slice(1,-1).join(' ')),link,dms(dist),{endDate:ds[1]??null});
  }
 }else if(id==='probeg'){
  const code=/\/region\/(\d+)\//.exec(new URL(url).pathname)?.[1],declared=regional[code];
  for(const el of doc.querySelectorAll('article.calendar-item')){const anchor=el.querySelector('h3 a'),link=safe(anchor?.getAttribute('href'),url),when=name(el.querySelector('.when-line'));
   if(!link||!/^\/event\/\d+\/$/.test(new URL(link).pathname)||/перенес[её]н|предварительн|отмен[её]н/i.test(name(el)))continue;
   const m=/(\d{1,2})(?:\s*[–—-]\s*(\d{1,2}))?\s+([а-яё]+)\s+(20\d\d)/i.exec(when);if(!m)continue;
   const city=name(el.querySelector('.meta a[href*="/city/"]')),rawRegion=name(el.querySelector('.meta')).split('·').at(-1),region=regionOf(city,rawRegion)||((code==='52'||code==='68')?'':declared);
   const links=[...el.querySelectorAll('.links a[href]')],site=safe(links.find(a=>/^сайт$/i.test(name(a)))?.getAttribute('href'),url),reg=safe(links.find(a=>/регистрац/i.test(name(a)))?.getAttribute('href'),url);
   add(name(anchor),date(m[1],months.indexOf(m[3].toLowerCase())+1,m[4]),city,region,link,[...el.querySelectorAll('.planned span.badge')].flatMap(n=>dms(name(n))),{startTime:/\b(\d{1,2}:\d\d)\b/.exec(when)?.[1]?.padStart(5,'0')??null,endDate:m[2]?date(m[2],months.indexOf(m[3].toLowerCase())+1,m[4]):null,organizerUrl:site||null,registrationUrl:reg&&registrationLink(reg,link)?reg:null});
  }
 }else if(id==='steel'){
  for(const a of doc.querySelectorAll('a.schedule__item[href]')){const raw=name(a.querySelector('.schedule__item--desc-place')).toLocaleLowerCase('ru'),city=raw.charAt(0).toUpperCase()+raw.slice(1),kind=name(a.querySelector('.schedule__item--title')),when=name(a.querySelector('.schedule__item--desc-date')),m=/^(\d{1,2})\s+([а-яё]+),?\s+(20\d\d)$/i.exec(when),link=safe(a.getAttribute('href'),url);
   if(!m||!link||!/^\/raspisanie\/\d+\/$/.test(new URL(link).pathname)||!/забег|фестиваль бега|трейл/i.test(kind))continue;
   add(kind+' «Стальной характер»',date(m[1],months.indexOf(m[2].toLowerCase())+1,m[3]),city,regionOf(city),link,dms(name(a.querySelector('.schedule__item--desc-range'))),{organizers:['Стальной характер'],organizerUrl:link});
  }
 }else if(id==='marathonec'){
  for(const r of doc.querySelectorAll('tr.post-row')){const td=[...r.querySelectorAll('td')],a=td[1]?.querySelector('a[href]'),link=safe(a?.getAttribute('href'),url),city=name(td[3]),surface=name(td[8]),title=name(a);
   if(!link||(!/shosse|trejl|kross|stadion|manezh|gorn|grunt|legk/i.test(surface)&&!/(?:забег|полумарафон|беговой|трейл|ультрамарафон)/i.test(title)))continue;
   const region=regionOf(city)||marRegions[name(td[5])]||'';add(title,numeric(name(td[0])),city,region,link,dms(name(td[2])),{registrationUrl:ruReg(link)&&registrationLink(link,url)?link:null});
  }
 }
 return {rows,next:nextPage(doc,url,id)};
}
export function readEurope(html,url,today,kit){
 const {safe,registrationLink,dms,regionOf,rowKey}=kit,doc=parseHTML(html).document;
 let event;for(const s of doc.querySelectorAll('script[type="application/ld+json"]'))try{const x=JSON.parse(s.textContent);if(x['@type']==='SportsEvent'){event=x;break}}catch{}
 if(!event||!/EventScheduled$/i.test(event.eventStatus??'')||!event.startDate||!event.organizer?.name)return null;
 const city=clean(event.location?.address?.addressLocality);if(city!=='Екатеринбург')return null;
 const local=v=>{const d=new Date(v);return Number.isFinite(d.getTime())?new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Yekaterinburg'}).format(d):null};
 const day=local(event.startDate),end=local(event.endDate);if(!day||day<today)return null;
 const cards=[...doc.querySelectorAll('.dist-card')],offers=cards.map(c=>{const a=[...c.querySelectorAll('a[href]')].find(a=>/зарегистрироваться/i.test(name(a))),urlReg=safe(a?.getAttribute('href'),url),price=name(c.querySelector('.price')).match(/^([\d\s]+)(?:[,.](\d{1,2}))?\s*₽$/);return {link:urlReg&&registrationLink(urlReg,url)?urlReg:null,price:price?Number(price[1].replace(/\s/g,'')+'.'+(price[2]??'0')):null}}).filter(o=>o.link);
 const fees=offers.map(o=>o.price).filter(p=>p!=null),open=offers.length>0;
 return {id:rowKey('europeasia',url),source:'europeasia',title:clean(event.name),day,endDate:end&&end>day?end:null,city,region:regionOf(city),country:'Россия',international:false,kind:'race',distances:[...new Set(cards.flatMap(c=>dms(name(c.querySelector('h3')))))].sort((a,b)=>a-b),price:fees.length?Math.min(...fees):null,currency:fees.length?'RUB':null,regStatus:open?'open':'unknown',registrationUrl:open?offers[0].link:null,organizerUrl:url,url,organizers:[clean(event.organizer.name)],checkedAt:today}
}
export async function gatherEurope(origin,page,today,kit){
 const doc=parseHTML(await page(origin+'/')).document,urls=new Set([...doc.querySelectorAll('a[href^="/events/"]')].map(a=>kit.safe(a.getAttribute('href'),origin)).filter(u=>u&&/^\/events\/[\w-]+$/.test(new URL(u).pathname)));const rows=[];let partial=false;
 for(const url of urls){try{const item=readEurope(await page(url),url,today,kit);if(item)rows.push(item)}catch{partial=true}await pause(600)}
 if(!rows.length)throw Error('Организатор не опубликовал будущих стартов');return Object.assign(rows,{partial})
}
const pause=ms=>new Promise(r=>setTimeout(r,ms));
export async function gatherCatalog(id,origin,page,today,kit){
 const paths=id==='probeg'?[46,47,80,52,68,36,86,93].map(n=>'/races/region/'+n+'/?period=year&hide_parkruns=on'):id==='pace'?['moskva','ekaterinburg','novosibirsk','tyumen','sochi','krasnodar','korolev','zelenograd','krasnogorsk','gelendzhik','novorossiysk','surgut','nizhnevartovsk','tobolsk','anapa','sergiev-posad'].map(c=>'/races/city/'+c):id==='steel'?['/']:['/calendar-beg/'];
 const items=new Map();let partial=false,last=0,successful=0;
 sources: for(const path of paths){let url=origin+path;const seen=new Set();while(url&&!seen.has(url)&&seen.size<25){seen.add(url);
   if(last)await pause(Math.max(0,(id==='probeg'?30500:2200)-(Date.now()-last)));last=Date.now();
   try{const doc=await page(url);const result=catalogPage(id,doc,url,today,kit);for(const row of result.rows)items.set(row.id,row);successful++;url=result.next}catch(e){if(e.status===404&&id==='pace')break;partial=true;if(e.status===429)break sources;break}
  }if(url&&seen.size>=25)partial=true}
 if(!successful||!items.size)throw Error('Нет подтверждённых забегов в источнике');
 return Object.assign([...items.values()],{partial});
}
