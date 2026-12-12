import { tr } from './domain/i18n.ts';
import {useEffect,useState} from 'react';
import {Trophy,ChevronDown} from 'lucide-react';
import {useApp,uid} from './store';
import {api,connectionMessage} from './account';
import {addDays,displayDate,valueLabel} from './domain/analytics';
import type {Group,GoalMetric} from './domain/types';
import {canManage} from './GroupSettings';
import {Modal} from './components';
const badges={summit:['🏔️','Вершина'],bolt:['⚡','Молния'],medal:['🏅','Медаль'],fire:['🔥','Огонь']} as const;
type Badge=keyof typeof badges;
type Task={id:string;title:string;metric:GoalMetric;target:number;badge:Badge;start:string;end:string;joined:boolean;mine:number;participants:number;finished:number;earners:string[]};
type List={items:Task[];more:boolean};
function Create({group,done,close}:{group:Group;done:()=>void;close:()=>void}){
 const {today,commit,account}=useApp(),[id]=useState(()=>uid('challenge')),[title,T]=useState(''),[metric,M]=useState<GoalMetric>('runs'),[amount,A]=useState('3'),[badge,B]=useState<Badge>('medal'),[start,S]=useState(today),[end,E]=useState(addDays(today,6)),[err,F]=useState('');
 async function submit(e:React.FormEvent){e.preventDefault();const v=Number(amount.replace(',','.')),target=Math.round(v*(metric==='distance'?1000:metric==='duration'?60:1));if(!Number.isFinite(v)||v<=0||(metric==='runs'&&!Number.isInteger(v))||!title.trim()||end<start){F(tr('Проверь название, цель и даты'));return}
 if(await commit({type:'challenge.create',id,groupId:group.id,title:title.trim(),metric,target,badge,start,end},s=>s))done()}
 return <Modal title={tr('Новое задание группы')} onClose={close}><form className="form-stack" onSubmit={submit}><label className="field"><span>{tr('Тема задания')}</span><input required maxLength={80} value={title} placeholder={tr('Например, три пробежки до воскресенья')} onChange={e=>T(e.target.value)}/></label><label className="field"><span>{tr('Что считаем')}</span><select value={metric} onChange={e=>M(e.target.value as GoalMetric)}><option value="runs">{tr('Пробежки')}</option><option value="distance">{tr('Километры')}</option><option value="duration">{tr('Минуты бега')}</option></select></label><label className="field"><span>{tr('Цель на участника')}</span><input inputMode="decimal" required value={amount} onChange={e=>A(e.target.value)}/></label><div className="challenge-dates"><label className="field"><span>{tr('С')}</span><input type="date" required min={today} value={start} onChange={e=>S(e.target.value)}/></label><label className="field"><span>{tr('По')}</span><input type="date" required min={start} value={end} onChange={e=>E(e.target.value)}/></label></div><div className="challenge-awards" role="group" aria-label={tr('Награда за задание')}>{(Object.keys(badges) as Badge[]).map(k=><button type="button" aria-label={tr(badges[k][1])} aria-pressed={k===badge} key={k} onClick={()=>B(k)}>{badges[k][0]}</button>)}</div>{err&&<small role="alert">{err}</small>}<button className="button button-primary" disabled={account?.saving}>{tr('Опубликовать задание')}</button></form></Modal>
}
export function GroupChallenges({group}:{group:Group}){
 const {commit,account,today,state}=useApp(),[shown,S]=useState(false),[create,C]=useState(false),[past,P]=useState(false),[page,G]=useState(0),[tick,R]=useState(0),[data,D]=useState<List|null>(null),[err,E]=useState('');
 useEffect(()=>{if(!shown)return;let live=true;D(null);E('');api<List>('group-challenges/'+group.id+'?past='+(past?'1':'0')+'&page='+page).then(s=>{if(live)D(s)}).catch(e=>{if(live)E(connectionMessage(e))});return()=>{live=false}},[shown,group.id,tick,past,page,state,today]);
 const touch=()=>R(v=>v+1);
 return <section className="card join-mgmt"><button type="button" className="join-heading" aria-expanded={shown} onClick={()=>S(!shown)}><Trophy size={18}/><span>{tr('Задания и награды')}</span><ChevronDown size={17}/></button>{shown&&<div className="form-stack">
 <div className="row between"><div className="segmented" role="group" aria-label={tr('Период заданий')}>{[false,true].map(k=><button key={String(k)} type="button" aria-pressed={k===past} className={k===past?'selected':''} onClick={()=>{G(0);P(k)}}>{k?tr('Завершённые'):tr('Текущие')}</button>)}</div>{canManage(group)&&<button className="text-button" type="button" onClick={()=>C(true)}>{tr('Создать задание')}</button>}</div>
 {err?<div role="alert">{err} <button className="text-button" onClick={touch}>{tr('Повторить')}</button></div>:!data?<small role="status">{tr('Загружаем…')}</small>:!data.items.length?<small>{past?tr('Завершённых заданий пока нет.'):tr('Здесь появятся цели и награды группы.')}</small>:data.items.map(t=><article key={t.id} className="challenge-card"><div className="join-row"><span><strong>{t.title}</strong><small>{displayDate(t.start)} – {displayDate(t.end)} · {valueLabel(t.metric,t.target)}</small></span><span className="challenge-badge" title={tr(badges[t.badge][1])}>{badges[t.badge][0]}</span></div>
 {t.joined&&<><progress aria-label={tr('Твой прогресс · ')+t.title} value={Math.min(t.mine,t.target)} max={t.target}/><strong>{valueLabel(t.metric,t.mine)}{tr(' из ')}{valueLabel(t.metric,t.target)}</strong>{t.mine>=t.target&&<span className="earned-badge">{tr('Твоя награда · ')}{tr(badges[t.badge][1])}</span>}</>}
 <small>{tr('Участвуют ')}{t.participants}{tr(' · Выполнили ')}{t.finished}{t.earners.length?' · '+t.earners.join(', '):''}</small>
 {!past&&<button type="button" disabled={account?.saving} className={'button '+(t.joined?'button-secondary':'button-primary')} onClick={async()=>{if(await commit({type:'challenge.join',id:t.id,join:!t.joined},s=>s))touch()}}>{t.joined?tr('Выйти из задания'):tr('Участвовать в задании')}</button>}</article>)}
 {data&&(page>0||data.more)&&<div className="row"><button className="text-button" disabled={!page} onClick={()=>G(page-1)}>{tr('Назад')}</button><button className="text-button" disabled={!data.more} onClick={()=>G(page+1)}>{tr('Дальше')}</button></div>}
 <small>{tr('Тренировки учитываются со дня вступления в задание, в пределах его дат. Награда появляется, когда достигнута личная цель.')}</small></div>}{create&&<Create group={group} close={()=>C(false)} done={()=>{C(false);P(false);G(0);touch()}}/>}</section>
}
