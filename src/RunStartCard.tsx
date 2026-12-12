import { tr } from './domain/i18n.ts';
import {eventClock} from './domain/event-time';
import {CalendarDays,Flag,Gauge,MapPin,Route,Users,AlignLeft} from 'lucide-react';
import type {ReactNode} from 'react';
import {initialsOf} from './domain/activity-map';
import {displayDate,numberRu,SELF_ID} from './domain/analytics';
import {paceInput,hostOf} from './domain/planned-start';
import type {RunEvent} from './domain/types';
import {useApp} from './store';

export function HostAvatar({name,photo}:{name:string;photo?:string}){return <span className="start-face" role="img" aria-label={tr('Организатор · ')+name}>{initialsOf(name)}{photo&&<img key={photo} src={photo} alt="" decoding="async" onError={ev=>{ev.currentTarget.hidden=true}}/>}</span>}
function Description({text}:{text?:string}){
 if(!text?.trim())return <p>{tr('Организатор пока не добавил описание.')}</p>;
 const blocks:{list:boolean;lines:string[]}[]=[];
 for(const raw of text.split(/\r?\n/)){const s=raw.trim();if(!s){if(blocks.at(-1)?.lines.length)blocks.push({list:false,lines:[]});continue}const bullet=/^[-•–]\s+/.test(s);let b=blocks.at(-1);if(!b||b.list!==bullet){b={list:bullet,lines:[]};blocks.push(b)}b.lines.push(bullet?s.replace(/^[-•–]\s+/,''):s)}
 return <>{blocks.filter(b=>b.lines.length).map((b,i)=>b.list?<ul key={i}>{b.lines.map((s,j)=><li key={j}>{s}</li>)}</ul>:<p key={i}>{b.lines.join('\n')}</p>)}</>;
}
export function RunStartCard({event:e,action,people=true}:{event:RunEvent;action?:ReactNode;people?:boolean}){
 const {state,today}=useApp(),host=hostOf(e),local=eventClock(e),names=new Map([...(state.users??[]),...(e.roster??[])].map(u=>[u.id,u.name]));
 return <div className="start-card-content"><header className="start-card-head"><div className="start-card-headline"><small><Flag size={13} aria-hidden="true"/>{e.onlineMinutes?tr('Онлайн-забег'):e.invitee?tr('Пробежка вдвоём'):e.groupId?tr('Групповой забег'):tr('Совместная пробежка')}</small><h2>{e.title}</h2><span className="start-card-group">{[e.groupName,e.invitee?tr('Личное приглашение'):e.audience==='group'?tr('Для группы'):tr('Открытый старт')].filter(Boolean).join(' · ')}</span></div>{action}</header>
 <div className="start-card-body"><div className="start-host"><HostAvatar {...host}/><div><small>{tr('Организатор')}</small><strong>{host.name}{e.authorId===SELF_ID?tr(' · ты'):''}</strong></div></div>
 <dl className="start-numbers"><div><dt><CalendarDays/>{tr(' Старт')}</dt><dd><time dateTime={e.date+'T'+e.time+':00+03:00'}>{displayDate(local.date,{day:'numeric',month:'short',...(local.date.slice(0,4)!==today.slice(0,4)?{year:'numeric' as const}:{})})}</time><small>{local.clock}</small>{local.other&&<small>{local.other}</small>}</dd></div><div><dt><Route/>{tr(' Дистанция')}</dt><dd>{numberRu(e.distanceKm,3)}{tr(' км')}</dd></div><div><dt><Users/>{tr(' Участники')}</dt><dd>{e.participantIds.length}</dd></div></dl>
 <section className="start-info-tile"><MapPin/><div><h3>{e.onlineMinutes?tr('Маршрут'):tr('Место встречи')}</h3><p>{e.location||(e.geo?e.geo.lat.toFixed(5)+', '+e.geo.lon.toFixed(5):tr('Место уточняется'))}</p></div></section>
 <section className="start-info-tile"><Gauge/><div><h3>{tr('Темп группы')}</h3><p>{e.plannedPace?paceInput(e.plannedPace)+tr(' мин/км'):tr('Пока не указан')}</p></div></section>
 <section className="start-info-tile start-notes"><AlignLeft/><div><h3>{tr('Описание пробежки')}</h3><Description text={e.description}/></div></section>
 {people&&<section className="start-info-tile start-people"><Users/><div><h3>{tr('Кто бежит')}</h3>{e.participantIds.length?<ul>{e.participantIds.map(id=><li key={id}>{names.get(id)||tr('Участник')}{id===SELF_ID?tr(' · ты'):''}</li>)}</ul>:<p>{tr('Пока никто не записался.')}</p>}</div></section>}
 </div></div>
}
