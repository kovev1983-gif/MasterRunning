// Isolated browser QA. Does not read the production database, call DeepSeek or send messages.
import {randomUUID as id} from 'node:crypto';
import {resolve} from 'node:path';
import {openDatabase} from '../server/database.mjs';
import {coach} from '../server/coach.mjs';
import {makeServer} from '../server/http.mjs';
import {register} from '../server/auth.mjs';
import {applyChange} from '../server/workspace.mjs';
import {todayInMoscow,addDays} from '../src/domain/analytics.ts';
const db=await openDatabase(),today=todayInMoscow(),port=Number(process.env.V42_QA_PORT||43416);
async function runner(login,name){await register(db,{login,email:login+'@example.invalid',name,password:'Local-map-42-only'});return (await db.query('SELECT id FROM accounts WHERE login_key=$1',[login])).rows[0].id}
const a=await runner('local-runner-a','Аня'),b=await runner('local-runner-b','Борис'),x=await runner('local-runner-x','Кира'),g=id(),h=id(),chat=id();
const act=(u,c)=>applyChange(db,u,id(),c);
await act(a,{type:'group.create',id:g,name:'Набережная',description:''});
await act(a,{type:'group.create',id:h,name:'Лесной клуб',description:''});
await act(b,{type:'group.join.open',id:g});
await db.query("INSERT INTO messages(id,group_id,author_id,topic,body) VALUES($1,$2,$3,'general','Сбор в лесу')",[id(),h,a]);
await act(b,{type:'training.save',id:id(),date:today,distanceM:5100,durationSec:1810,note:'',startPoint:{lat:55.731,lon:37.60},mapAudience:'group'});
await act(b,{type:'event.create',id:id(),title:'Утренняя группа',groupId:g,audience:'group',date:addDays(today,1),time:'09:00',geo:{lat:55.7335,lon:37.601},location:'Набережная',distanceM:5000});
if(process.env.V42_QA_ONLINE==='1'){
 const eid=id(),start=new Date(Math.floor(Date.now()/60000)*60000-20*60000);
 await act(a,{type:'event.create',id:eid,title:'Пять километров вместе',groupId:g,audience:'group',date:addDays(today,1),time:'09:00',onlineMinutes:180,distanceM:5000});
 await db.query("UPDATE run_events SET day=($2::timestamptz AT TIME ZONE 'Europe/Moscow')::date,start_clock=to_char($2::timestamptz AT TIME ZONE 'Europe/Moscow','HH24:MI') WHERE id=$1",[eid,start.toISOString()]);
 await db.query("UPDATE event_members SET joined_at=$2::timestamptz-interval '1 hour',race_started_at=$2::timestamptz WHERE event_id=$1",[eid,start.toISOString()]);
}
await db.query("INSERT INTO coach_chats(id,owner_id,title,mode) VALUES($1,$2,'Мой план','pro')",[chat,a]);
await db.query("INSERT INTO coach_messages(chat_id,role,body,model_id) VALUES($1,'user',$2,NULL),($1,'assistant',$3,'deepseek-v4-pro')",[chat,'Мой **вопрос**','## План на неделю\n\n- **Понедельник** · 5 км\n- Отдых\n\n| День | Км |\n|---|---|\n| Ср | 5 |\n\n> Восстановление\n\n[Подробнее](https://example.org/run)\n\n<img src=x onerror=alert(1)>']);
if(process.env.V42_QA_MAP165==='1'){
 const {readFile}=await import('node:fs/promises');const photo=(await readFile(new URL('../server/fixtures/sport-badge.jpg',import.meta.url))).toString('base64');
 await db.query('UPDATE accounts SET avatar=$2 WHERE id=$1',[b,photo]);
 for(const [title,lat,lon] of [['Вечер вдоль реки',55.7335,37.601],['Парк на рассвете',55.746,37.631]]){
  await act(b,{type:'event.create',id:id(),title,groupId:g,audience:'all',date:addDays(today,1),time:'18:30',geo:{lat,lon},location:'Северный вход у фонтана',distanceM:7500,plannedPace:345,description:'Бежим в разговорном темпе.\n\n- Встречаемся за 10 минут\n- Ждём всех на развороте'.replaceAll('\\n','\n')});
 }
 await act(b,{type:'training.save',id:id(),date:today,distanceM:4042,durationSec:1300,note:'Тренировка без координат',mapAudience:'group'});
 await db.query('UPDATE trainings SET route=$2::jsonb WHERE owner_id=$1 AND start_point IS NOT NULL',[b,JSON.stringify([[[55.731,37.600],[55.733,37.605],[55.734,37.608]]])]);
}
const localCoach=coach(db,{VIRGIN42_DEEPSEEK_KEY:'local-synthetic'},async(_,r)=>{
 const data=JSON.parse(r.body),fact=data.messages.find(m=>m.content.startsWith('Справка приложения')),f=fact?JSON.parse(fact.content.slice(fact.content.indexOf('\n')+1)):null;
 const reply=f?'## '+f.group+'\n'+(f.starts?.items.map(s=>s.name+' · '+s.organizer+' · '+s.date).join('\n')||'Групповой зачёт'):'Тестовый ответ';return new Response('data: '+JSON.stringify({choices:[{delta:{content:reply}}],usage:{prompt_tokens:120,completion_tokens:20}})+'\n\ndata: [DONE]\n\n');
});
const app=makeServer({db,ai:localCoach,dist:resolve(process.env.V42_QA_DIST||'dist'),publicUrl:'http://127.0.0.1:'+port+'/',jwtSecret:'local-qa-map-community-never-in-production'});
app.listen(port,'127.0.0.1',()=>console.log('Map community QA ready on '+port));
