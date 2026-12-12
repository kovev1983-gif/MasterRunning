import {recordId,requireValue} from './validation.mjs';
import {todayInMoscow,validDate} from '../src/domain/analytics.ts';
import {groupEventFacts} from './events.mjs';
import {competitionsFor} from './competitions.mjs';
import {contestContributions} from './contest-board.mjs';
import {groupChallenges} from './challenges.mjs';
import {toolsRead} from './running-tools.mjs';

const rows=async(db,s,p)=>(await db.query(s,p)).rows;
const norm=s=>String(s??'').toLocaleLowerCase('ru').replace(/ё/g,'е');
const stop=new Set('кто когда сколько какой какая какие меня было этом этом нашей группе группы группы группу покажи расскажи среди есть сегодня работают происходит участников последние последние сейчас за про наш наши данные хочу мне дай идет идут этот этих будут предстоящие ближайшие забеги забег игры году'.split(' '));
function keys(q){return [...new Set((norm(q).match(/[а-яa-z0-9-]{3,}/g)||[]).flatMap(w=>/^\d{4}-\d{2}/.test(w)?[w]:w.split('-')).filter(w=>w&&!stop.has(w)).map(w=>w.length>=6?w.slice(0,-2):w))].slice(0,20)}
const hits=(s,terms)=>terms.reduce((n,w)=>n+Number(norm(s).includes(w)),0);
function choose(list,terms,search,cap){return list.map((v,i)=>({v,i,h:hits(search(v),terms)})).sort((a,b)=>b.h-a.h||a.i-b.i).slice(0,cap).map(o=>o.v)}
// Group-authored text is untrusted. Do not copy contact details, links, or access keys from free text into provider context.
const clean=(s,n=260)=>String(s??'').replace(/https?:\/\/\S+|[\w.+-]+@[\w.-]+\.[a-z]{2,}|\b(?:sk-|eyJ)[\w.-]{12,}|(?:\+7|8)[\s(.-]*\d{3}[\s).-]*\d{3}[\s.-]*\d{2}[\s.-]*\d{2}/gi,'[…]')
 .replace(/[\x00-\x1f]/g,' ').slice(0,n);
const label=v=>clean(v,82);
const metricUnit={participation:'%',distance:'км',duration:'мин',runs:'пробежки',pace:'сек/км'};
const measure=(v,m)=>v==null?null:Math.round(Number(v)*(m==='distance'?0.001:m==='duration'?1/60:1)*1000)/1000;
const cap=(total,items)=>({total,shown:items.length,items});
function windowFor(q,now){
 const found=(q.match(/\d{4}-\d{2}-\d{2}/g)||[]).filter(validDate);
 if(found.length)return [found[0],found[1]||found[0]].sort();
 const monthMatch=q.match(/\b(20\d\d)-(0[1-9]|1[0-2])\b/);const yr=Number(q.match(/\b20\d\d\b/)?.[0]||now.slice(0,4)),months=['январ','феврал','март','апрел','ма[йея]','июн','июл','август','сентябр','октябр','ноябр','декабр'];
 let month=monthMatch?Number(monthMatch[2]):months.findIndex(s=>new RegExp(s,'i').test(q))+1;
 const day=n=>n.toISOString().slice(0,10),d=new Date(now+'T00:00:00Z');
 if(month)return [day(new Date(Date.UTC(yr,month-1,1))),day(new Date(Date.UTC(yr,month,0)))];
 if(/\b20\d\d\b|за год|в этом году/.test(q))return [yr+'-01-01',yr+'-12-31'];
 if(/вчера/.test(q)){d.setUTCDate(d.getUTCDate()-1);return [day(d),day(d)]}if(/сегодня/.test(q))return [now,now];
 if(/недел/.test(q)){d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7-(/прошл/.test(q)?7:0));const a=day(d);d.setUTCDate(d.getUTCDate()+6);return [a,day(d)]}
 if(/прошл.{0,6}месяц/.test(q))return [day(new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()-1,1))),day(new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),0)))];
 return [now.slice(0,7)+'-01',now];
}
export async function readCoachGroup(db,user,group,question,today=todayInMoscow()){
 const gid=recordId(group),g=(await rows(db,`SELECT g.name,g.description,(SELECT count(*)::int FROM memberships m WHERE m.group_id=g.id) members
 FROM running_groups g JOIN memberships mine ON mine.group_id=g.id AND mine.user_id=$1 WHERE g.id=$2`,[user,gid]))[0];
 requireValue(g,'Группа недоступна',403);
 const q=norm(question),terms=keys(q),out={group:label(g.name),description:clean(g.description),members:g.members,asOf:today,timeZone:'Europe/Moscow'}, flags={
 events:/забег|старт|организ|календар|собира|присоедин|совместн|мероприят|когда беж|где беж/.test(q),
 contests:/соревнов|челлен|челен|восток|запад|побед|лид[еёи]р|зач[её]т|команд|месте|отста|вклад|тянет|гонк/.test(q),
 challenges:/задани|испытан|ч[еэ]л+ен|достижен/.test(q),goals:/цел[ьяией]|план групп|план команд/.test(q),
 activities:/пробе[гж]|трениров|активност|километр|дистанц|набега|набе[гж]|бегал/.test(q),
 people:/соста[вю]|участник|кто в группе|люди|людей|администрат|владел|справочник|подраздел|компани|регион|атрибут|профил|восток|запад/.test(q),
 rating:/рейтинг групп|по группе|в рейтинге|место в группе/.test(q),segments:/сегмент|отрезок/.test(q),discuss:/обсуж|сообщени|чат|написал|объявлен/.test(q)
 };
 if(!Object.values(flags).some(Boolean))flags.events=flags.contests=flags.goals=flags.challenges=true;
 if(flags.events){const found=await groupEventFacts(db,user,gid,today,terms,!/предстоя|ближайш|будущ/.test(q)&&/прош|состоял|проводил|организовал|истори/.test(q));out.starts=cap(found[0]?.total||0,found.slice(0,14).map(r=>({name:label(r.title),organizer:label(r.organizer),createdMoscow:r.created,date:r.date,time:r.time,timeZone:r.timeZone,past:r.past,km:measure(r.metres,'distance'),meeting:clean(r.location),description:clean(r.description),paceSecondsPerKm:r.paceSecondsPerKm,participants:r.participants,runners:r.runners.slice(0,12).map(label)})))}
 if(flags.contests){const all=await competitionsFor(db,user,today,gid),chosen=choose([...all].sort((a,b)=>Number(b.phase==='active')-Number(a.phase==='active')),terms,c=>[c.title,c.groupName,...c.standings.map(r=>r.name)].join(' '),10),list=[];
 for(const c of chosen){const metric=c.metric,ranked=c.standings,leaders=ranked.filter(r=>r.rank===1&&r.active>0&&r.value!=null);const item={title:label(c.title),organizer:label(c.organizerName),createdMoscow:c.createdMoscow,start:c.start,end:c.end,phase:c.phase,scope:c.scope,metric,units:metricUnit[metric],aggregation:c.aggregation,mode:c.challengeMode,goal:measure(c.target,metric),sharedProgress:c.challengeResult?{actual:measure(c.challengeResult.actual,metric),reached:c.challengeResult.reached}:undefined,teams:c.teams?.filter(t=>t.accepted).map(t=>label(t.name)),standingCount:ranked.length,standings:ranked.slice(0,24).map(r=>({name:label(r.name),place:r.rank,score:measure(r.value,metric),active:r.active,...(metric==='participation'?{roster:r.rosterSize??r.memberIds.length}:{})})),leaders:leaders.map(r=>label(r.name)),milestoneWinners:c.challengeResult?.winners?.map(id=>label(ranked.find(r=>r.id===id)?.name||'' )).filter(Boolean)};
 if(list.length<2&&/вклад|тянет|внес|принес|участник|кто.*команд/.test(q)&&(c.basis==='team'||c.scope==='inter')&&['active','finished'].includes(c.phase)&&ranked.length){const target=choose(ranked,terms,r=>r.name,4);item.contributions=[];for(const r of target){const v=await contestContributions(db,user,c.id,r.id,today<c.end?today:c.end,today);if(v.access&&!v.finalOnly)item.contributions.push({team:label(r.name),members:v.rows.slice(0,8).map(x=>({name:label(x.name),score:measure(x.value,metric)}))})}}
 list.push(item)}out.contests=cap(all.length,list)}
 if(flags.challenges){const past=/прош|заверш|истори/.test(q),result=await groupChallenges(db,user,gid,new URLSearchParams({past:past?'1':'0'}),today);out.challenges={more:result.more,items:choose(result.items,terms,c=>c.title,10).map(c=>({name:label(c.title),start:c.start,end:c.end,units:metricUnit[c.metric],target:measure(c.target,c.metric),enrolled:c.participants,finished:c.finished,earners:c.earners.map(label)}))}}
 if(flags.goals){const gs=await rows(db,`SELECT g.metric,g.period,g.target,g.company_name,(SELECT CASE g.metric WHEN 'runs' THEN count(*) WHEN 'distance' THEN coalesce(sum(t.distance_m),0) ELSE coalesce(sum(t.duration_sec),0) END FROM memberships m JOIN accounts a ON a.id=m.user_id JOIN trainings t ON t.owner_id=m.user_id WHERE m.group_id=g.group_id AND (g.company_name='' OR lower(a.company)=lower(g.company_name)) AND t.deleted_at IS NULL AND t.day BETWEEN date_trunc(g.period,$2::date)::date AND $2::date) actual FROM goals g WHERE g.group_id=$1 ORDER BY g.created_at DESC`,[gid,today]);out.goals=cap(gs.length,gs.slice(0,10).map(r=>({metric:r.metric,unit:metricUnit[r.metric],period:r.period,company:label(r.company_name),target:measure(r.target,r.metric),actual:measure(r.actual,r.metric)})))}
 if(flags.activities){const [from,to]=windowFor(q,today),shared=`FROM memberships m JOIN accounts a ON a.id=m.user_id JOIN trainings t ON t.owner_id=a.id WHERE m.group_id=$1 AND t.share_route AND NOT a.hide_map_runs AND t.import_vendor IS DISTINCT FROM 'strava' AND t.deleted_at IS NULL AND t.day BETWEEN $2::date AND $3::date`;
 const args=[gid,from,to],tot=(await rows(db,'SELECT count(*)::int runs,coalesce(sum(t.distance_m),0) m '+shared,args))[0],by=await rows(db,'SELECT a.name,count(*)::int runs,sum(t.distance_m) metres '+shared+' GROUP BY a.name,a.id ORDER BY metres DESC,a.name',args);
 const recent=await rows(db,`SELECT a.name,t.day::text AS day,t.distance_m,t.duration_sec `+shared+` ORDER BY (SELECT count(*) FROM unnest($4::text[]) w WHERE lower(a.name) LIKE '%'||w||'%') DESC,t.day DESC,t.id LIMIT 15`,[...args,terms]);
 out.sharedActivities={from,to,runs:tot.runs,km:measure(tot.m,'distance'),runners:choose(by,terms,r=>r.name,16).map(r=>({name:label(r.name),km:measure(r.metres,'distance'),runs:r.runs})),sample:recent.map(r=>({name:label(r.name),date:r.day,km:measure(r.distance_m,'distance'),minutes:measure(r.duration_sec,'duration')}))}}
 if(flags.people){const ppl=await rows(db,`SELECT a.name,m.is_admin,g.owner_id=a.id owner,o.company_name AS company,o.division_name AS division FROM memberships m JOIN accounts a ON a.id=m.user_id JOIN running_groups g ON g.id=m.group_id LEFT JOIN LATERAL (SELECT company_name,division_name FROM group_organization_choices ch WHERE m.user_id=$2 AND ch.group_id=m.group_id AND ch.user_id=m.user_id AND ch.changed_at>=m.joined_at ORDER BY revision DESC LIMIT 1) o ON true WHERE m.group_id=$1 ORDER BY owner DESC,m.is_admin DESC,a.name`,[gid,user]);
 out.roster=cap(ppl.length,choose(ppl,terms,r=>[r.name,r.company,r.division].join(' '),22).map(r=>({name:label(r.name),role:r.owner?'владелец':r.is_admin?'администратор':'участник',company:label(r.company),division:label(r.division)})));
 const attrs=await rows(db,`SELECT name,options FROM group_attributes WHERE group_id=$1 AND NOT archived AND NOT moderation_blocked ORDER BY name`,[gid]);out.directories=cap(attrs.length,choose(attrs,terms,r=>r.name,12).map(r=>({name:label(r.name),options:r.options.filter(x=>!x.archived).slice(0,25).map(x=>label(x.label))})));
 const org=await rows(db,"SELECT DISTINCT company,division FROM org_directory WHERE group_id=$1 AND NOT archived AND state='local' ORDER BY company,division",[gid]);out.organizations=cap(org.length,choose(org,terms,r=>r.company+' '+r.division,20).map(r=>({company:label(r.company),division:label(r.division)})))}
 if(flags.rating){const period=/недел/.test(q)?'week':'month';const rankings=await rows(db,`SELECT a.name,coalesce(sum(t.distance_m),0) metres,count(t.id)::int runs FROM memberships m JOIN accounts a ON a.id=m.user_id LEFT JOIN trainings t ON t.owner_id=a.id AND t.deleted_at IS NULL AND t.day BETWEEN date_trunc($2::text,$3::date)::date AND $3::date WHERE m.group_id=$1 GROUP BY a.name,a.id ORDER BY metres DESC,a.name`,[gid,period,today]);out.clubRanking={period,metric:'distance',unit:'км',...cap(rankings.length,rankings.slice(0,20).map(r=>({name:label(r.name),km:measure(r.metres,'distance'),runs:r.runs})))}}
 if(flags.segments){const sg=await rows(db,'SELECT id,name,distance_m FROM club_segments WHERE group_id=$1 ORDER BY created_at DESC',[gid]),list=[];for(const r of choose(sg,terms,r=>r.name,6)){const v=await toolsRead(db,user,'ranking',new URLSearchParams({id:r.id}));list.push({name:label(r.name),km:measure(r.distance_m,'distance'),rank:v.slice(0,8).map(x=>({name:label(x.name),place:x.rank,seconds:x.seconds}))})}out.segments=cap(sg.length,list)}
 if(flags.discuss){const topics=await rows(db,'SELECT name,description FROM group_topics WHERE group_id=$1 AND NOT archived ORDER BY pinned DESC,name',[gid]);out.topics=topics.slice(0,12).map(r=>({name:label(r.name),description:clean(r.description)}));
 const posts=await rows(db,`SELECT a.name,t.name AS topic,m.created_at,m.body,count(*) OVER()::int total FROM messages m JOIN accounts a ON a.id=m.author_id JOIN group_topics t ON t.group_id=m.group_id AND t.topic_key=coalesce(m.channel,m.topic) WHERE m.group_id=$1 AND NOT t.archived AND m.recipient_id IS NULL AND length(trim(m.body))>0 ORDER BY (SELECT count(*) FROM unnest($2::text[]) w WHERE lower(a.name||' '||m.body) LIKE '%'||w||'%') DESC,m.created_at DESC,m.id LIMIT 14`,[gid,terms]);out.publicDiscussion=cap(posts[0]?.total||0,posts.map(r=>({author:label(r.name),topic:label(r.topic),at:new Date(r.created_at).toISOString(),text:clean(r.body,300)})))}
 return out;
}
