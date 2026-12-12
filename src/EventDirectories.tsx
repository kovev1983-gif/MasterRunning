import { tr } from './domain/i18n.ts';
import {useState} from 'react';
import {useApp} from './store';
import {canManage} from './GroupSettings';
import {DirectoryBinding} from './ProfileDirectories';
import {valueLabel} from './domain/analytics';
import type {Group,RunEvent,SharedDirectory} from './domain/types';
export function EventInviteTeam({id,group,directory}:{id:string;group:Group;directory:SharedDirectory}){
 const {commit,account,notify}=useApp(),[local,L]=useState('');
 return <div className="form-stack"><DirectoryBinding directory={directory} group={group} value={local} change={L}/><button className="button button-secondary" disabled={account?.saving} onClick={async()=>{if(await commit({type:'event.team.accept',id,groupId:group.id,localDirectoryId:local||undefined},s=>s))notify(tr('Группа присоединилась к забегу'))}}>{tr('Подтвердить «')}{group.name}»</button></div>;
}
export function EventInvitations(){const {state}=useApp();return <>{state.eventTeamInvites?.map(i=>{const g=state.groups.find(g=>g.id===i.teamId);return g?<article className="card join-mgmt" key={i.id+i.teamId}><strong>{tr('Приглашение на забег · ')}{i.title}</strong><EventInviteTeam id={i.id} group={g} directory={i.directory}/></article>:null})}</>}
export function EventDirectoryScores({event:e}:{event:RunEvent}){
 const {state}=useApp(),[team,T]=useState('');if(!e.scoreDirectory)return null;
 const rows=e.scoreDirectory.options.map(o=>e.scoreRows?.find(v=>v.id===o.id)??{id:o.id,name:o.label,distance:0,people:0}).sort((a,b)=>b.distance-a.distance||a.name.localeCompare(b.name,'ru'));
 const teams=state.groups.filter(g=>canManage(g)&&!e.scoringTeams?.some(t=>t.id===g.id&&t.accepted)),g=teams.find(v=>v.id===team)??teams[0];
 const upcoming=e.status==='upcoming'&&Date.now()<Date.parse(e.date+'T'+e.time.slice(0,5)+':00+03:00');
 if(e.onlineMinutes&&(!e.interScore||!upcoming||!g))return null;
 return <section className="card join-mgmt"><h3>{tr('Зачёт · ')}{e.scoreDirectory.name}</h3>{e.interScore&&<small>{tr('Команды · ')}{e.scoringTeams?.filter(t=>t.accepted).map(t=>t.name).join(', ')}</small>}{!e.onlineMinutes&&rows.map(r=><div className="join-row" key={r.id}><span>{r.name}<small>{tr('Участников · ')}{r.people}</small></span><b>{valueLabel('distance',r.distance)}</b></div>)}{!e.onlineMinutes&&<small>{tr('В зачёт идут тренировки, привязанные к этому забегу. Сторона берётся из профиля группы на старте.')}</small>}{e.interScore&&upcoming&&g&&<details><summary>{tr('Присоединиться командой')}</summary><label className="field"><span>{tr('Моя команда')}</span><select value={g.id} onChange={ev=>T(ev.target.value)}>{teams.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label><EventInviteTeam key={g.id} group={g} id={e.id} directory={e.scoreDirectory}/></details>}</section>
}
