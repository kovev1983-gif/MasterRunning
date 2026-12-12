import { tr, locale } from './domain/i18n.ts';
import {useEffect,useState} from 'react';
import {Inbox,ChevronDown,History} from 'lucide-react';
import {api,connectionMessage} from './account';
import {useApp} from './store';
import type {Group} from './domain/types';
type Applicant={id:string;userId:string;name:string;at:string};
type Log={id:string;actor:string;subject?:string;action:string;via:string;platform:string;at:string};
type Page<T>={items:T[];next:string|null};
type Result={requests:Page<Applicant>;history:Page<Log>};
const actions:Record<string,string>={get created() { return tr('Создание ссылки'); },get rotated() { return tr('Замена ссылки'); },get joined() { return tr('Вступление'); },get requested() { return tr('Заявка'); },get approved() { return tr('Одобрение'); },get declined() { return tr('Отказ'); },get withdrawn() { return tr('Отзыв заявки'); },get approval_on() { return tr('Включено одобрение'); },get approval_off() { return tr('Свободное вступление'); }};
const platforms:Record<string,string>={get 'android-app'() { return tr('приложение Android'); },get 'android-web'() { return tr('браузер Android'); },get 'ios-web'() { return tr('браузер iOS'); },get web() { return tr('браузер'); }};
const methods:Record<string,string>={get link() { return tr('по ссылке'); },get registration() { return tr('при регистрации'); },get catalog() { return tr('из каталога'); }};
const date=(v:string)=>new Date(v).toLocaleString(locale,{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'Europe/Moscow'});
export function GroupRequests({group}:{group:Group}){
 const {commit,account}=useApp(),[shown,S]=useState(false),[tab,T]=useState<'requests'|'history'>('requests'),[pages,P]=useState<string[]>([]),[data,D]=useState<Result|null>(null),[error,E]=useState(''),[tick,R]=useState(0);
 const before=pages.at(-1)||'';
 useEffect(()=>{if(!shown)return;let live=true;E('');D(null);api<Result>('group-access/'+group.id+(before?'?'+tab+'='+before:'')).then(r=>{if(live)D(r)}).catch(e=>{if(live)E(connectionMessage(e))});return()=>{live=false}},[shown,group.id,tab,before,tick]);
 const refresh=()=>{P([]);R(n=>n+1)};
 return <section className="card join-mgmt"><button type="button" className="join-heading" aria-expanded={shown} onClick={()=>S(!shown)}><Inbox size={19}/><span>{tr('Вступление в группу')}</span><ChevronDown size={17}/></button>
 {shown&&<div className="form-stack"><label className="join-policy"><input type="checkbox" checked={!!group.approval} disabled={account?.saving} onChange={async e=>{if(await commit({type:'group.approval',groupId:group.id,enabled:e.target.checked},s=>s))refresh()}}/><span>{tr('Принимать по заявкам')}<small>{group.approval?tr('Новые участники ждут решения администратора.'):tr('По ссылке участники вступают сразу. Старые заявки остаются в списке.')}</small></span></label>
 <div className="segmented" aria-label={tr('Управление вступлением')}>{(['requests','history'] as const).map(k=><button key={k} type="button" className={tab===k?'selected':''} aria-pressed={tab===k} onClick={()=>{P([]);T(k)}}>{k==='requests'?tr('Заявки'):tr('История')}</button>)}</div>
 {error?<div role="alert">{error} <button type="button" className="text-button" onClick={refresh}>{tr('Повторить')}</button></div>:!data?<small role="status">{tr('Загружаем…')}</small>:<>
 {tab==='requests'?(data.requests.items.length?data.requests.items.map(r=><div className="join-row" key={r.id}><span><strong>{r.name}</strong><small>{date(r.at)}{tr(' мск')}</small></span><div><button type="button" className="button button-secondary" disabled={account?.saving} onClick={async()=>{if(await commit({type:'group.request.review',groupId:group.id,userId:r.userId,approve:true},s=>s))refresh()}}>{tr('Принять')}</button><button type="button" className="text-button" disabled={account?.saving} onClick={async()=>{if(await commit({type:'group.request.review',groupId:group.id,userId:r.userId,approve:false},s=>s))refresh()}}>{tr('Отклонить')}</button></div></div>):<small>{tr('Новых заявок нет.')}</small>):
 data.history.items.length?data.history.items.map(r=><div className="join-row" key={r.id}><History size={16}/><span><strong>{actions[r.action]||r.action} · {r.actor}{r.subject?' → '+r.subject:''}</strong><small>{[date(r.at)+tr(' мск'),methods[r.via],platforms[r.platform]].filter(Boolean).join(' · ')}</small></span></div>):<small>{tr('Здесь появится история новых приглашений и вступлений.')}</small>}
 {(pages.length>0||data[tab].next)&&<div className="row"><button className="text-button" disabled={!pages.length} onClick={()=>P(v=>v.slice(0,-1))}>{tr('Назад')}</button><button className="text-button" disabled={!data[tab].next} onClick={()=>P(v=>[...v,data[tab].next!])}>{tr('Дальше')}</button></div>}</>}</div>}</section>
}
