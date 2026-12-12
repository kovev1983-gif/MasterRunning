import {digest} from './validation.mjs';
import {validDate,todayInMoscow} from '../src/domain/analytics.ts';
const months='января февраля марта апреля мая июня июля августа сентября октября ноября декабря'.split(' ');
const enMonths='january february march april may june july august september october november december'.split(' ');
const sources={golden:'https://goldenringrun.ru/',runc:'https://runc.run/'};
const plain=s=>s?.replace(/<[^>]*>/g,' ').replace(/&nbsp;|&#160;/gi,' ').replace(/&amp;/gi,'&').replace(/&quot;/gi,'"').replace(/\s+/g,' ').trim()??'';
const cityOf=t=>{for(const [pattern,city] of [[/тутаев/i,'Тутаев'],[/костром/i,'Кострома'],[/переслав/i,'Переславль-Залесский'],[/мышкин/i,'Мышкин'],[/ярослав/i,'Ярославль'],[/рыбинск/i,'Рыбинск'],[/ростов/i,'Ростов Великий'],[/углич/i,'Углич'],[/сергиев/i,'Сергиев Посад'],[/иванов/i,'Иваново'],[/московск|москва|лужники|мосфильмов|moscow|luzhniki/i,'Москва'],[/петербург|белые ночи|petersburg|white nights/i,'Санкт-Петербург']])if(pattern.test(t))return city;return ''};
function date(d,m,y){const k=m.trim().toLowerCase(),n=Math.max(months.indexOf(k),enMonths.indexOf(k))+1,s=y+'-'+String(n).padStart(2,'0')+'-'+String(Number(d)).padStart(2,'0');return n&&validDate(s)?s:null}
export function readRaces(id,html){
 const entries=[],base=sources[id];
 function add(title,day,link,context,identity){if(!day||!title||title.length>220)return;let url=new URL(base);try{const u=new URL(link||base,base);if(u.protocol==='https:'&&(u.hostname===url.hostname||u.hostname.endsWith('.'+url.hostname))&&!u.username&&!u.password)url=u}catch{}entries.push({source:id,title,day,url:url.href,identity,city:cityOf(title+' '+context)})}
 if(id==='golden'){
 const atoms=[...html.matchAll(/<(div|a)\s+class=['"]tn-atom['"]([^>]*)>([\s\S]*?)<\/\1>/g)].map(m=>({i:m.index,title:plain(m[3]),url:/href=['"]([^'"]+)/.exec(m[2])?.[1]}));
 for(let i=1;i<atoms.length;i++){const m=/^(\d{1,2})\s+([а-яё]+)\s+(20\d\d)$/.exec(atoms[i].title);if(!m)continue;const title=atoms[i-1].title;if(!/бег|марафон|трейл|эстафет|кросс|миля|полумарафон/i.test(title))continue;const region=html.slice(Math.max(0,atoms[i-1].i-5000),atoms[i-1].i),links=[...region.matchAll(/href=['"](\/[\w-]+)['"]/g)];add(title,date(m[1],m[2],m[3]),links.at(-1)?.[1],'');}
 }else{
 for(const part of html.split(/<div\s+class="marathon-tiles-item(?:\s[^"]*)?"(?:\s|>)/).slice(1)){const get=k=>plain(new RegExp('class="marathon-tiles-item__'+k+'">([^<]+)').exec(part)?.[1]);const title=get('name'),d=/^(\d{1,2})/.exec(get('day'));if(!d)continue;
 const link=part.match(/href="(https:\/\/[a-z0-9.-]*runc\.run\/[^"]*)"/i)?.[1];const logo=/\/uploads\/race_card_logos\/([^'\s"()]+)/.exec(part)?.[1];add(title,date(d[1],get('month'),get('year')),link,plain(part.match(/class="big-slider-item__info-description">([^<]+)/)?.[1]),logo?'logo/'+logo:undefined);}
 }
 return [...new Map(entries.map(v=>[v.day+'|'+v.title,v])).values()];
}
export async function collectRaces(db,fetcher=fetch){
 const job=(await db.query("UPDATE race_sources SET last_attempt=now(),next_at=now()+interval '15 minutes' WHERE id=(SELECT id FROM race_sources WHERE next_at<=now() ORDER BY next_at,id LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING id")).rows[0];if(!job)return;
 const id=job.id;let count=0;
 try{const resp=await fetcher(sources[id],{headers:{'User-Agent':'Virgin42/0.7 (+https://master-running.com/)','Accept':'text/html','Accept-Language':'ru-RU,ru;q=0.9,en;q=0.6'},signal:AbortSignal.timeout(15000),redirect:'error'});if(!resp.ok)throw Error('HTTP '+resp.status);const reader=resp.body.getReader(),bytes=[];let total=0;try{while(true){const {done,value}=await reader.read();if(done)break;if((total+=value.length)>2500000){await reader.cancel();throw Error('Слишком большой ответ')}bytes.push(value)}}finally{reader.releaseLock()}
 const rows=readRaces(id,Buffer.concat(bytes).toString('utf8'));if(!rows.length)throw Error('Не найдены даты');
 await db.transaction(async tx=>{for(const r of rows){const key=digest(id+'/'+(r.identity??r.title.toLowerCase())+'/'+r.day);const saved=await tx.query('INSERT INTO external_races(id,source,title,city,day,url) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(id) DO UPDATE SET title=excluded.title,city=excluded.city,url=excluded.url,updated_at=now() WHERE (external_races.title,external_races.city,external_races.url) IS DISTINCT FROM (excluded.title,excluded.city,excluded.url) RETURNING id',[key,id,r.title,r.city,r.day,r.url]);count+=saved.rows.length}
 await tx.query("UPDATE race_sources SET last_success=now(),next_at=now()+interval '7 days',status='ok' WHERE id=$1",[id]);await tx.query("INSERT INTO race_audit(source,changes,status) VALUES($1,$2,'ok')",[id,count]);});}
 catch(e){const msg=/^(HTTP \d{3}|Не найдены даты|Слишком большой ответ)$/.test(e.message)?e.message:'Источник временно недоступен';await db.query("UPDATE race_sources SET next_at=now()+interval '12 hours',status=$2 WHERE id=$1",[id,msg]);await db.query('INSERT INTO race_audit(source,changes,status) VALUES($1,0,$2)',[id,msg]);}
}
export async function raceFeed(db){return {items:(await db.query('SELECT id,title,city,day::text AS date,url,source,international FROM external_races WHERE day>=$1 ORDER BY day,title LIMIT 1000',[todayInMoscow()])).rows,sources:(await db.query('SELECT id,last_success AS updated,status FROM race_sources ORDER BY id')).rows};}
