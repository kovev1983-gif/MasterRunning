import { tr } from './domain/i18n.ts';
import {useState} from 'react';
import type {Group,SharedDirectory} from './domain/types';
import {SELF_ID} from './domain/analytics';
import {useApp} from './store';
import {GroupSettings} from './GroupSettings';
import {GroupOrganizations} from './GroupOrganizations';
const norm=(v:string)=>v.normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase('ru');
export function DirectoryBinding({directory,group,value,change}:{directory:SharedDirectory;group?:Group;value:string;change:(s:string)=>void}){
 const valid=group?.attributes?.filter(a=>!a.archived&&a.options.filter(o=>!o.archived).map(o=>norm(o.label)).sort().join('\u0001')===directory.options.map(o=>norm(o.label)).sort().join('\u0001'))??[];
 return <label className="field"><span>{tr('Справочник моей группы')}</span><select value={value} onChange={e=>change(e.target.value)}><option value="">{tr('По названию «')}{directory.name}»</option>{valid.map(a=><option value={a.id} key={a.id}>{a.name}</option>)}</select><small>{directory.options.map(o=>o.label).join(' · ')}{tr('. Если одноимённого справочника нет, при подтверждении команды он появится в её профилях.')}</small></label>
}
export function ProfileDirectories(){
 const {account,state,open}=useApp(),groups=state.groups.filter(g=>g.memberIds.includes(SELF_ID)),[gid,G]=useState(''),group=groups.find(g=>g.id===gid)??groups[0],me=state.users.find(u=>u.id===SELF_ID);
 if(!account||!me)return null;
 const details=[[tr('Логин'),account.snapshot.viewer.login],['E-mail',account.snapshot.viewer.email],[tr('Компания'),me.company],[tr('Подразделение'),me.division],[tr('Регион'),me.region],[tr('Город'),me.city],[tr('Возраст'),me.age?.toString()],[tr('Пол'),me.gender==='male'?tr('Мужской'):me.gender==='female'?tr('Женский'):'']];
 return <section className="card join-mgmt group-profiles"><h2>{tr('Настройки профиля')}</h2><details open><summary>{tr('Общие данные')}</summary><dl>{details.map(([label,v])=><div key={label}><dt>{label}</dt><dd>{v||tr('Не указано')}</dd></div>)}</dl><button type="button" className="text-button" onClick={()=>open({type:'profile',id:SELF_ID})}>{tr('Изменить общие данные')}</button></details>
 <h3>{tr('Профили групп')}</h3>{group?<><label className="field"><span>{tr('Мой профиль в группе')}</span><select value={group.id} onChange={e=>G(e.target.value)}>{groups.map(g=><option value={g.id} key={g.id}>{g.name}</option>)}</select></label>
 <GroupOrganizations personal group={group} key={group.id+':'+(state.myOrganizations?.find(o=>o.groupId===group.id)?.divisionId??'none')}/><GroupSettings directoriesOnly group={group} key={group.id}/>{!group.attributes?.length&&<small>{tr('У этой группы пока нет дополнительных справочников.')}</small>}</>:<small>{tr('После вступления в группу здесь появятся её справочники.')}</small>}</section>
}
