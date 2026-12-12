import { tr } from './domain/i18n.ts';
import {useEffect,useMemo,useRef,useState,type PointerEvent} from 'react';
import {CalendarDays,Check,ChevronLeft,ChevronRight,Clock3,Flag,Footprints,MoveHorizontal,Plus,SlidersHorizontal,Trophy,Users} from 'lucide-react';
import {useApp} from './store';
import {api,connectionMessage} from './account';
import {displayDate,numberRu,SELF_ID,validDate} from './domain/analytics';
import {monthLabel} from './domain/race-calendar';
import {emptyExtras,kindNames,monthCalendar,monthDates,nearbyMonth,selectedInMonth,type Item,type Kind,type MonthExtras,type PersonalPlan,type SavedStart} from './domain/personal-calendar';
import PersonalPlanEditor from './PersonalPlanEditor';
import {useCachedStrava,openPrivateWorkout} from './private-strava';
import './personal-calendar.css';

const week=['Пн','Вт','Ср','Чт','Пт','Сб','Вс'];
const kinds=Object.keys(kindNames) as Kind[];
const icons={personal:Footprints,competition:Trophy,group:Users};
const km=(m:number)=>numberRu(m/1000,3);
function brief(m:number){const n=m/1000;return n>0&&n<0.1?'<0,1':numberRu(n,n>=100?0:1)}
const longDate=(d:string)=>displayDate(d,{day:'numeric',month:'long',year:'numeric'});

function RaceOptions({race,date,refresh}:{race:SavedStart;date:string;refresh:()=>void}){
 const [error,E]=useState(''),[busy,B]=useState(false);
 async function set(m:number|null,clear=false){B(true);E('');try{await api('running-tools/personal-month',{action:'race-distance',id:race.savedId,date:clear?null:date,distanceM:m});refresh()}catch(e){E(connectionMessage(e))}finally{B(false)}}
 const multiDay=!!race.endDate&&race.endDate>race.day;
 return <div className="cal-race-info">{race.distances.length>1&&<span>{tr('Твоя дистанция')}</span>}
 {(race.distances.length>1||multiDay)&&<div className="cal-distances">{race.distances.map(n=><button key={n} disabled={busy} aria-pressed={race.chosenM===n&&race.chosenDay===date} onClick={()=>void set(n)}>{km(n)}{tr(' км')}</button>)}{multiDay&&!race.distances.length&&<button disabled={busy} onClick={()=>void set(null)}>{tr('Бегу в этот день')}</button>}{race.chosenDay&&<button disabled={busy} onClick={()=>void set(null,true)}>{tr('Сбросить выбор')}</button>}</div>}
 {multiDay&&!race.chosenDay&&<small>{tr('Старт длится несколько дней. Выбери день своего участия и дистанцию.')}</small>}
 <a href={race.organizerUrl||race.registrationUrl||race.url} target="_blank" rel="noreferrer">{tr('У организатора ↗')}</a>
 {error&&<small role="alert">{error}</small>}</div>
}

export default function PersonalCalendar(){
 const {state,account,today,open,navigate}=useApp(),owner=account?.snapshot.viewer.id;
 const [date,D]=useState(()=>{const v=new URL(location.href).searchParams.get('day');return v&&validDate(v)&&v>='1900-01-01'&&v<='2199-12-31'?v:today}),month=date.slice(0,7),key=(owner??'demo')+month;
 useEffect(()=>{const u=new URL(location.href);if(u.searchParams.get('view')==='calendar'){u.searchParams.set('day',date);history.replaceState(history.state,'',u)}},[date]);
 const [data,S]=useState<{key:string;value:MonthExtras}|null>(null),[error,E]=useState<{key:string;message:string}|null>(null),[revision,R]=useState(0);
 const [visible,V]=useState<Kind[]>(kinds),[available,A]=useState(false),[options,O]=useState(false),[edit,P]=useState<{date:string;plan?:PersonalPlan}|null>(null);
 const refresh=()=>R(n=>n+1);
 useEffect(()=>{if(!owner)return;let live=true;E(null);api<MonthExtras>('running-tools/personal-month?month='+month).then(value=>{if(live)S({key,value})}).catch(e=>{if(live)E({key,message:connectionMessage(e)})});return()=>{live=false}},[owner,month,key,revision]);
 useEffect(()=>{const load=()=>R(n=>n+1);window.addEventListener('focus',load);window.addEventListener('calendar-participation',load);return()=>{window.removeEventListener('focus',load);window.removeEventListener('calendar-participation',load)}},[]);
 const extras=useMemo(()=>owner?(data?.key===key?data.value:emptyExtras):{...emptyExtras,personal:state.personalPlans??[]},[owner,data,key,state.personalPlans]);
 const {boardRuns}=useCachedStrava();
 const grid=useMemo(()=>monthCalendar({...state,trainings:[...state.trainings,...boardRuns]},SELF_ID,month,extras,{available,kinds:visible}),[state,boardRuns,month,extras,available,visible]);
 const {offset}=monthDates(month),days=[...grid.values()],chosen=grid.get(date)!,actual=days.reduce((s,d)=>s+d.actualM,0),planned=days.reduce((s,d)=>s+d.planM,0);
 const title=monthLabel(month)+' '+month.slice(0,4),loaded=!owner||data?.key===key,err=error?.key===key?error.message:'';
 function go(step:number){D(old=>{const next=nearbyMonth(old.slice(0,7),step);return next<'1900-01'||next>'2199-12'?old:selectedInMonth(next,old,today)})}
 const gesture=useRef<{x:number;y:number;id:number;horizontal:boolean}|null>(null),ignoreClick=useRef(0);
 function start(e:PointerEvent<HTMLDivElement>){if(!e.isPrimary||e.button!==0)return;ignoreClick.current=0;gesture.current={x:e.clientX,y:e.clientY,id:e.pointerId,horizontal:false}}
 function move(e:PointerEvent<HTMLDivElement>){const p=gesture.current;if(!p||p.id!==e.pointerId)return;const x=Math.abs(e.clientX-p.x),y=Math.abs(e.clientY-p.y);if(!p.horizontal&&y>9&&y>x){gesture.current=null;return}if(x>11&&x>y*1.25&&!p.horizontal){p.horizontal=true;e.currentTarget.setPointerCapture(e.pointerId)}}
 function finish(e:PointerEvent<HTMLDivElement>,cancel=false){const p=gesture.current;if(!p||p.id!==e.pointerId)return;gesture.current=null;const dx=e.clientX-p.x,dy=e.clientY-p.y;if(!cancel&&(p.horizontal||Math.abs(dx)>Math.abs(dy)*1.3)&&Math.abs(dx)>Math.min(60,e.currentTarget.clientWidth*.15)){ignoreClick.current=performance.now()+350;go(dx<0?1:-1)}}
 function detail(it:Item){const privateRun=it.origin==='training'?boardRuns.find(t=>t.id===it.id):undefined;if(privateRun){openPrivateWorkout(privateRun,()=>navigate('map'));return}if(it.origin==='training')open({type:'training',id:it.id});else if(it.origin==='event')open({type:'event-detail',id:it.id});else if(it.origin==='contest')open({type:'competition-detail',id:it.id});else if(it.origin==='template')navigate('progress');else if(it.origin==='personal')P({date,plan:extras.personal.find(r=>r.id===it.id)})}
 return <div className="page personal-calendar">
 <header className="cal-title"><div><CalendarDays size={19}/><h1>{tr('Мой календарь')}</h1></div><button className="cal-today" onClick={()=>D(today)}>{tr('Сегодня')}</button></header>
 <section className="cal-panel" aria-label={tr('Календарь на месяц')}>
 <div className="cal-month-bar"><button aria-label={tr('Предыдущий месяц')} disabled={month==='1900-01'} onClick={()=>go(-1)}><ChevronLeft/></button><h2 aria-live="polite">{title}</h2><button aria-label={tr('Следующий месяц')} disabled={month==='2199-12'} onClick={()=>go(1)}><ChevronRight/></button></div>
 <div className="cal-totals"><span><Check size={15}/>{tr(' Пробежал ')}<b>{km(actual)}{tr(' км')}</b></span><span><Clock3 size={14}/>{tr(' По плану ')}<b>{loaded?km(planned)+tr(' км'):'…'}</b></span></div>
 <div className="cal-grid-frame" aria-label={tr('Листать по месяцам')} onPointerDown={start} onPointerMove={move} onPointerUp={e=>finish(e)} onPointerCancel={e=>finish(e,true)} onLostPointerCapture={e=>{if(e.target===e.currentTarget)finish(e,true)}}
 onClickCapture={e=>{if(performance.now()<ignoreClick.current){e.preventDefault();e.stopPropagation()}}} onKeyDown={e=>{if(['ArrowLeft','ArrowRight','PageUp','PageDown'].includes(e.key)){e.preventDefault();go(e.key==='ArrowLeft'||e.key==='PageUp'?-1:1)}}}>
 <div className="cal-week" aria-hidden="true">{week.map(w=><span key={w}>{tr(w)}</span>)}</div>
 <div className="cal-grid" role="group" aria-label={title}>{Array.from({length:offset},(_,i)=><span key={'blank'+i} aria-hidden="true"/>)}{days.map(d=>{
 const present=kinds.filter(k=>d.items.some(i=>i.kind===k)),joined=d.items.some(i=>i.kind==='group'&&!i.available),label=[longDate(d.date),d.date===today?tr('Сегодня'):'',...present.map(k=>kindNames[k]),joined?tr('Участвую в забеге'):'',d.actualM?tr('Пробежал ')+km(d.actualM)+tr(' км'):'',d.planM?tr('По плану ')+km(d.planM)+tr(' км'):''].filter(Boolean).join(', ');
 return <button type="button" className={'cal-day'+(d.date===date?' chosen':'')+(d.date===today?' today':'')} aria-label={label} aria-pressed={d.date===date} aria-current={d.date===today?'date':undefined} key={d.date} data-day={d.date} onClick={()=>D(d.date)}>
 <span className="cal-day-head"><b>{Number(d.date.slice(8))}</b><span className="cal-marks">{present.map(k=><i key={k} className={'cal-dot '+k+(k==='group'&&!joined?' open':'')}/>)}</span></span>
 <span className="cal-measures">{!!d.actualM&&<span className="cal-fact"><Check/>{brief(d.actualM)}</span>}{!!d.planM&&<span className="cal-plan"><Clock3/>{brief(d.planM)}</span>}</span></button>
 })}</div></div>
 <div className="cal-legend">{kinds.map(k=><button key={k} className="cal-kind" aria-pressed={visible.includes(k)} onClick={()=>V(a=>a.includes(k)?a.filter(v=>v!==k):[...a,k])}><i className={'cal-dot '+k}/>{kindNames[k]}</button>)}</div>
 <div className="cal-foot"><span><MoveHorizontal size={14}/>{tr(' Листай месяцы')}</span><button aria-expanded={options} onClick={()=>O(!options)}><SlidersHorizontal size={14}/>{tr(' Фильтры')}</button></div>
 {options&&<label className="cal-filter"><input type="checkbox" checked={available} onChange={e=>A(e.target.checked)}/>{tr('Показать забеги моих групп, куда можно вступить')}</label>}
 </section>
 <section className="cal-agenda" aria-label={tr('Выбранный день')}><header><div><small>{tr('Выбранный день')}</small><h2>{displayDate(date,{weekday:'short',day:'numeric',month:'long'})}</h2></div><button className="cal-add" aria-label={tr('Запланировать пробежку')} onClick={()=>P({date})}><Plus size={16}/>{tr(' Запланировать')}</button></header>
 {err&&<p role="alert" className="cal-message">{tr('Не удалось загрузить планы и отмеченные старты. ')}{err} <button onClick={refresh}>{tr('Повторить')}</button></p>}
 {!loaded&&!err&&<p className="cal-message" role="status">{tr('Загружаем планы и старты…')}</p>}
 {loaded&&!chosen.items.length&&<p className="cal-message">{visible.length===0?tr('Выбери категорию над календарём.'):tr('На эту дату по выбранным категориям записей нет.')}</p>}
 {chosen.items.map(it=>{const Icon=icons[it.kind],race=it.origin==='race'?extras.races.find(r=>r.savedId===it.id):undefined;
 return <article className="cal-item" key={it.origin+it.id}><span className={'cal-item-icon '+it.kind}><Icon size={19}/></span><div className="cal-item-content"><small>{kindNames[it.kind]} · <b>{it.status}</b></small><h3>{race?it.title:<button onClick={()=>detail(it)}>{it.title}<ChevronRight size={15}/></button>}</h3>{it.context&&<small>{it.context}</small>}
 <div className="cal-item-dist">{it.actualM!=null&&<span className="cal-fact"><Check size={14}/>{tr(' Пробежал ')}{km(it.actualM)}{tr(' км')}</span>}{it.planM!=null&&<span className="cal-plan"><Clock3 size={13}/>{tr(' План ')}{km(it.planM)}{tr(' км')}</span>}</div>
 {race&&<RaceOptions race={race} date={date} refresh={refresh}/>}</div></article>})}
 {date<=today&&<button className="text-button cal-log" onClick={()=>open({type:'training',date})}><Flag size={15}/>{tr(' Записать результат за этот день')}</button>}
 </section>
 {edit&&<PersonalPlanEditor date={edit.date} plan={edit.plan} plans={extras.personal} close={()=>P(null)} saved={d=>{D(d);refresh()}}/>}</div>
}
