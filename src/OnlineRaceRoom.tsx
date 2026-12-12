import { tr, locale } from './domain/i18n.ts';
import {useCallback,useEffect,useRef,useState} from 'react';
import {ChevronRight,Flag,Radio,Timer,Users} from 'lucide-react';
import {api,ApiError,connectionMessage} from './account';
import {SELF_ID,numberRu} from './domain/analytics';
import {elapsedSeconds,racePhase,raceTime,runnerState} from './domain/online-race';
import type {RaceAction,RaceRoom,LiveRunner} from './domain/online-race';
import type {RunEvent} from './domain/types';
import {useApp} from './store';
import './online-race.css';

const stateNames = {
  get registered() { return tr('В списке'); }, get ready() { return tr('На старте'); }, get running() { return tr('На дистанции'); }, get finished() { return tr('Финиш'); },
  get withdrawn() { return tr('Сход'); }, get expired() { return tr('Время вышло'); }, get absent() { return tr('Без старта'); },
};
const localTime = (value:number) => new Intl.DateTimeFormat(locale,{
  day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',
}).format(value);

function useRaceRoom(id:string) {
  const [sample,setSample]=useState<{room:RaceRoom; offset:number}>();
  const [error,setError]=useState(''),[sending,setSending]=useState(false);
  const alive=useRef(false),reading=useRef(false),writing=useRef(false),revision=useRef(0);
  const endpoint='online-races/'+encodeURIComponent(id);
  const request=useCallback(async (body?:{action:RaceAction;trainingId?:string})=>{
    if (writing.current || (!body && (reading.current || document.hidden))) return false;
    const seq=++revision.current, sent=performance.now();
    if(body){writing.current=true;setSending(true)} else reading.current=true;
    try {
      const room=await api<RaceRoom>(endpoint,body);
      if (!alive.current || seq!==revision.current) return false;
      setSample({room,offset:room.serverNow+Math.min(500,(performance.now()-sent)/2)-Date.now()});
      setError('');
      return true;
    } catch(err) {
      if(alive.current && seq===revision.current){
        if(err instanceof ApiError && [401,403,404].includes(err.status))setSample(undefined);
        setError(connectionMessage(err));
      }
      return false;
    } finally {
      if (body){writing.current=false;if(alive.current)setSending(false)} else reading.current=false;
    }
  },[endpoint]);
  useEffect(()=>{
    alive.current=true;
    const refresh=()=>{void request()};
    refresh();
    const timer=window.setInterval(refresh,6000);
    document.addEventListener('visibilitychange',refresh);
    window.addEventListener('online',refresh);
    window.addEventListener('focus',refresh);
    return ()=>{alive.current=false;clearInterval(timer);document.removeEventListener('visibilitychange',refresh);
      window.removeEventListener('online',refresh);window.removeEventListener('focus',refresh)};
  },[request]);
  return {sample,error,sending,request};
}

function FinishList({room,now}:{room:RaceRoom;now:number}) {
  const scores=room.runners.filter(p=>p.finishedAt!==null)
    .sort((a,b)=>elapsedSeconds(a,now)-elapsedSeconds(b,now)||a.name.localeCompare(b.name,'ru'));
  const others=room.runners.filter(p=>p.finishedAt===null);
  const rank=new Map<number,number>();
  scores.forEach((p,i)=>{const seconds=elapsedSeconds(p,now);if(!rank.has(seconds))rank.set(seconds,i+1)});
  function row(p:LiveRunner) {
    const state=runnerState(p,room.endsAt,now),finished=state==='finished',seconds=elapsedSeconds(p,now);
    return <li key={p.id} className={p.self?'race-self':''}><span className="race-position">{finished?rank.get(seconds):'·'}</span>
      <span className="race-name"><b>{p.name}{p.self?tr(' · ты'):''}</b><small>{finished?(p.fromTraining?tr('По записи тренировки'):tr('По секундомеру')):stateNames[state]}</small></span>
      {(finished||state==='running')&&<strong className={state==='running'?'race-on-course':undefined}>{raceTime(seconds)}</strong>}</li>;
  }
  return <section className="race-standings"><h3><Users size={17}/>{tr(' Участники ')}<small>{room.runners.length}</small></h3>
    <ol>{[...scores,...others].map(row)}</ol></section>;
}

export function OnlineRaceRoom({event:e}:{event:RunEvent}) {
  const {commit,account}=useApp(),{sample,error,sending,request}=useRaceRoom(e.id);
  const [clock,tick]=useState(Date.now),[confirmWithdraw,setConfirmWithdraw]=useState(false);
  const [training,selectTraining]=useState(''),[joining,setJoining]=useState(false);
  const room=sample?.room, joined=e.participantIds.includes(SELF_ID);
  const now=clock+(sample?.offset??0),start=room?.startsAt??Date.parse(e.date+'T'+e.time+':00+03:00');
  const end=room?.endsAt??start+(e.onlineMinutes??0)*60000, phase=racePhase(start,end,now);
  const me=room?.runners.find(p=>p.self),status=me?runnerState(me,end,now):null;
  const refresh=useRef(account?.refresh);refresh.current=account?.refresh;
  const refreshed=useRef(false);
  useEffect(()=>{
    if(!['http:','https:'].includes(location.protocol))return;
    const url=new URL(location.href);
    url.searchParams.set('showEvent',e.id);
    history.replaceState(history.state,'',url);
    return ()=>{
      const current=new URL(location.href);
      if(current.searchParams.get('showEvent')===e.id){
        current.searchParams.delete('showEvent');history.replaceState(history.state,'',current);
      }
    };
  },[e.id]);
  useEffect(()=>{
    const update=()=>{if(!document.hidden)tick(Date.now())};
    const timer=window.setInterval(update,1000);
    document.addEventListener('visibilitychange',update);
    return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',update)};
  },[]);
  useEffect(()=>{
    if(room && phase==='closed' && e.status==='upcoming' && !refreshed.current){
      refreshed.current=true;void refresh.current?.().catch(()=>{refreshed.current=false});
    }
  },[room,phase,e.status]);
  const counts={ready:0,running:0,finished:0};
  for(const r of room?.runners??[]){const s=runnerState(r,end,now);if(s==='ready'||s==='running'||s==='finished')counts[s]++}
  async function act(action:RaceAction,trainingId?:string) {
    if(await request({action,trainingId})){tick(Date.now());setConfirmWithdraw(false);selectTraining('')}
  }
  async function join(yes:boolean) {
    setJoining(true);
    try{
      const ok=await commit(e.invitee===SELF_ID?{type:'event.reply',id:e.id,accept:yes}:{type:'event.join',id:e.id,join:yes},s=>s);
      if(ok)await request();
    }finally{setJoining(false)}
  }
  const busy=sending||joining||account?.saving;
  const personal=status==='running'||status==='finished';
  const timerTitle=phase==='before'?tr('До общего старта'):personal?(status==='finished'?tr('Твой финиш'):tr('Твоё время')):phase==='closed'?tr('Забег завершён'):tr('С общего старта');
  const secs=phase==='before'?Math.ceil((start-now)/1000):personal?elapsedSeconds(me!,now):Math.floor((Math.min(now,end)-start)/1000);
  const selected=room?.choices.find(t=>t.id===training)??room?.choices[0];
  return <section className="online-room" aria-label={tr('Табло онлайн-забега')}>
    <header className="race-hero"><div className="race-kicker"><Radio size={16}/>{tr(' Онлайн-забег ')}<span>{numberRu(e.distanceKm,3)}{tr(' км')}</span></div>
      <h2>{e.title}</h2><p className="race-timer-title" aria-live="polite">{timerTitle}</p>
      <strong className="race-clock" role="timer" aria-label={timerTitle}>{room?raceTime(secs):'––:––:––'}</strong>
      <p className="race-schedule">{localTime(start)} — {localTime(end)}{tr(' · твоё время')}</p>
      {room&&<div className="race-counts">{(phase==='before'?[[room.runners.length,tr('в списке')],[counts.ready,tr('на старте')]]:[[counts.running,tr('на дистанции')],[counts.finished,tr('на финише')]]).map(([n,label])=><span key={label}><b>{n}</b> {label}</span>)}</div>}
    </header>
    {error&&<p role="status" className="race-feedback">{error} <button type="button" className="text-button" onClick={()=>void request()}>{tr('Обновить табло')}</button></p>}
    {!room&&!error&&<small>{tr('Сверяем часы со стартом…')}</small>}
    {room&&<><div className="race-actions">
      {!me&&phase!=='closed'&&(!e.invitee||e.invitee===SELF_ID)&&<button type="button" className="button button-primary" disabled={busy} onClick={()=>void join(true)}>{tr('Присоединиться к забегу')}</button>}
      {status==='registered'&&phase==='before'&&<><button type="button" className="button button-primary" disabled={busy} onClick={()=>void act('ready')}><Flag size={16}/>{tr(' Я на старте')}</button>
        <small>{tr('Секундомер запустится у всех готовых участников одновременно.')}</small></>}
      {status==='ready'&&<><b>{tr('Ты на старте')}</b><small>{tr('Секундомер включится по обратному отсчёту. Экран можно закрыть.')}</small>
        <button type="button" className="text-button" disabled={busy} onClick={()=>void act('unready')}>{tr('Отменить готовность')}</button></>}
      {status==='registered'&&phase==='open'&&<button type="button" className="button button-primary" disabled={busy} onClick={()=>void act('start')}><Timer size={16}/>{tr(' Начать мою пробежку')}</button>}
      {status==='running'&&!confirmWithdraw&&<><button type="button" className="button button-primary" disabled={busy} onClick={()=>void act('finish')}><Flag size={16}/>{tr(' Финиш · ')}{numberRu(e.distanceKm,3)}{tr(' км')}</button>
        <small>{tr('Нажми на финише, чтобы остановить секундомер и записать результат.')}</small>
        <button type="button" className="text-button" disabled={busy} onClick={()=>setConfirmWithdraw(true)}>{tr('Сойти с дистанции')}</button></>}
      {status==='running'&&confirmWithdraw&&<><b>{tr('Отметить сход с дистанции?')}</b>
        <button type="button" className="button button-primary" disabled={busy} onClick={()=>void act('withdraw')}>{tr('Подтвердить сход')}</button>
        <button type="button" className="text-button" disabled={busy} onClick={()=>setConfirmWithdraw(false)}>{tr('Продолжить бег')}</button></>}
      {status==='finished'&&<strong className="race-finished"><Flag size={17}/>{tr(' Твой результат в зачёте')}</strong>}
      {status==='withdrawn'&&<small>{tr('Ты сошёл с дистанции.')}</small>}
      {me&&phase!=='before'&&!room.published&&!me.fromTraining&&<details className="race-record"><summary>{tr('Зачесть запись с часов или GPS')}</summary>
        <p>{tr('Одна запись на ')}{numberRu(e.distanceKm,3)}{tr(' км между стартом и закрытием финиша. Допуск сверх дистанции — ')}{Math.max(50,Math.round(e.distanceKm*10))}{tr(' м. В зачёт идёт время всей записи.')}</p>
        {selected?<><label className="field"><span>{tr('Моя тренировка')}</span><select value={selected.id} onChange={ev=>selectTraining(ev.target.value)}>{room.choices.map(t=><option key={t.id} value={t.id}>{localTime(t.startedAt)} · {numberRu(t.distanceM/1000,3)}{tr(' км · ')}{raceTime(t.seconds)}</option>)}</select></label>
          <button type="button" className="button button-secondary" disabled={busy} onClick={()=>void act('training',selected.id)}>{tr('Зачесть тренировку')}</button></>:<small>{tr('Подходящей записи пока нет. После синхронизации с часами она появится здесь.')}</small>}</details>}
      {joined&&status==='registered'&&phase!=='closed'&&!e.invitee&&<button type="button" className="text-button" disabled={busy} onClick={()=>void join(false)}>{tr('Отменить участие')}</button>}
      {e.invitee===SELF_ID && e.reply!=='declined' && phase!=='closed' && (!me||status==='registered')&&<button type="button" className="text-button" disabled={busy} onClick={()=>void join(false)}>{tr('Отказаться от приглашения')}</button>}
    </div>
    {room.teams.length>0&&<section className="race-standings"><h3><Flag size={17}/>{tr(' Командный финиш')}</h3><p>{tr('Доля финишировавших среди записавшихся')}</p>
      <ol>{[...room.teams].sort((a,b)=>b.finished/(b.people||1)-a.finished/(a.people||1)).map(t=><li key={t.name}><span className="race-name"><b>{t.name}</b><small>{t.finished}{tr(' из ')}{t.people}</small></span><strong>{Math.round(100*t.finished/(t.people||1))}%</strong></li>)}</ol></section>}
    <FinishList room={room} now={now}/></>}
  </section>;
}

export function OnlineRaceShortcuts() {
  const {state,open}=useApp(),[now,setNow]=useState(Date.now);
  const entered=state.events.filter(e=>e.onlineMinutes && e.status==='upcoming' && e.participantIds.includes(SELF_ID));
  const hasEntries=entered.length>0;
  useEffect(()=>{
    if(!hasEntries)return;
    const check=()=>{if(!document.hidden)setNow(Date.now())};
    check();const timer=window.setInterval(check,15000);document.addEventListener('visibilitychange',check);
    return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',check)};
  },[hasEntries]);
  const available=entered.map(e=>({e,start:Date.parse(e.date+'T'+e.time.slice(0,5)+':00+03:00')}))
    .filter(({e,start})=>now>=start-15*60000 && now<start+e.onlineMinutes!*60000).sort((a,b)=>a.start-b.start);
  return <>{available.map(({e,start})=><button type="button" className="race-shortcut" key={e.id} onClick={()=>open({type:'event-detail',id:e.id})}>
    <Radio size={20}/><span><small>{start>now?tr('Скоро общий старт'):tr('Онлайн-забег идёт')}</small><strong>{e.title}</strong></span>
    <b>{tr('К табло')}</b><ChevronRight size={16}/></button>)}</>;
}
