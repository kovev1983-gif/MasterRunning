import { tr, locale } from './domain/i18n.ts';
import {DirectoryBinding} from './ProfileDirectories';
import {useEffect,useState} from 'react';
import {Archive,ChevronRight,FilePenLine,Mail} from 'lucide-react';
import {api,connectionMessage} from './account';
import {useApp} from './store';
import {canManage} from './GroupSettings';
import type {Competition,TeamInvitation} from './domain/types';

export function TeamInviteCard({invite}:{invite:TeamInvitation}){
  const {account,state,commit,notify,setContestView,open}=useApp();
  const [filter,F]=useState(''),[local,L]=useState('');
  const group=state.groups.find(g=>g.id===invite.teamId);
  const options=(group?.attributes??[]).filter(a=>!a.archived).flatMap(a=>a.options.filter(o=>!o.archived).map(o=>({key:a.id+'/'+o.id,label:a.name+' · '+o.label})));
  async function reply(decline:boolean){
    const ok=await commit({type:'competition.team',id:invite.id,groupId:invite.teamId,decline,localDirectoryId:invite.sharedDirectory?local||undefined:undefined,...(!decline&&!invite.sharedDirectory&&filter?{teamAttributeId:filter.split('/')[0],teamValueId:filter.split('/')[1]}:{})},s=>s);
    if(ok){notify(decline?tr('Приглашение отклонено'):tr('Команда участвует'));if(!decline){setContestView({scope:'inter',status:'active',selectedId:invite.id});open({type:'competition-detail',id:invite.id})}}
  }
  return <article className="contest-inbox-card"><small><Mail size={14}/>{tr(' Приглашение для «')}{invite.team}»</small><strong>{invite.title}</strong><span className="muted small">{tr('Организатор · ')}{invite.organizer}</span>{invite.sharedDirectory&&<DirectoryBinding directory={invite.sharedDirectory} group={group} value={local} change={L}/>} {!invite.sharedDirectory&&options.length>0&&<label className="field"><span>{tr('Состав команды')}</span><select value={filter} onChange={e=>F(e.target.value)}><option value="">{tr('Вся группа')}</option>{options.map(o=><option key={o.key} value={o.key}>{o.label}</option>)}</select></label>}<div><button type="button" className="button button-primary button-small" disabled={account?.saving} onClick={()=>void reply(false)}>{tr('Принять командой')}</button><button type="button" className="text-button" disabled={account?.saving} onClick={()=>void reply(true)}>{tr('Отклонить')}</button></div></article>
}
export function MyContestDrafts(){
  const {state,open}=useApp(),drafts=state.competitionDrafts??[];
  return <section className="contest-draft-list" aria-label={tr('Мои черновики')}><p className="muted small">{tr('Черновики видны только тебе. Приглашения придут командам после публикации.')}</p>{drafts.map(d=><button key={d.id} className="contest-draft-card" onClick={()=>open({type:'competition',id:d.id})}><FilePenLine size={20}/><span><strong>{d.title||tr('Без названия')}</strong><small>{state.groups.find(g=>g.id===d.groupId)?.name} · {d.inter?tr('Между группами'):tr('Внутри группы')}</small></span><ChevronRight size={16}/></button>)}{!drafts.length&&<p>{tr('Сохранённых черновиков пока нет.')}</p>}</section>
}
type Entry={id:string;action:string;at:string;actor:string;groupName:string};
const actions:Record<string,string>={get create() { return tr('Создано соревнование'); },get publish_draft() { return tr('Опубликован черновик'); },get invited() { return tr('Отправлено приглашение'); },get accepted() { return tr('Команда подтвердила участие'); },get reinvited() { return tr('Отправлено повторное приглашение'); },get declined() { return tr('Команда отклонила приглашение'); },get withdrawn() { return tr('Команда отозвала участие'); },get cancel() { return tr('Отменено соревнование'); },get archived() { return tr('Перенесено в архив'); },get badge_changed() { return tr('Изменён значок'); },get link_rotated() { return tr('Заменена ссылка'); },get excluded_member() { return tr('Исключён участник'); },get restored_member() { return tr('Восстановлен доступ участника'); }};
function History({id}:{id:string}){
 const [shown,S]=useState(false),[items,I]=useState<Entry[]>([]),[next,N]=useState<string|null>(null),[err,E]=useState(''),[busy,B]=useState(false),[reload,R]=useState(0);
 useEffect(()=>{if(!shown)return;let live=true;B(true);E('');I([]);N(null);api<{items:Entry[];next:string|null}>('contest-history/'+id).then(data=>{if(live){I(data.items);N(data.next)}}).catch(e=>{if(live)E(connectionMessage(e))}).finally(()=>{if(live)B(false)});return()=>{live=false}},[id,shown,reload]);
 async function more(){if(!next||busy)return;B(true);E('');try{const r=await api<{items:Entry[];next:string|null}>('contest-history/'+id+'?before='+encodeURIComponent(next));I(old=>[...old,...r.items]);N(r.next)}catch(e){E(connectionMessage(e))}finally{B(false)}}
 return <section className="contest-history"><button type="button" className="text-button" aria-expanded={shown} onClick={()=>S(!shown)}>{tr('История соревнования')}</button>{shown&&<div><button type="button" className="text-button" disabled={busy} onClick={()=>R(v=>v+1)}>{tr('Обновить историю')}</button>{items.length>0&&<ol>{items.map(x=><li key={x.id}><strong>{actions[x.action]??tr('Действие организатора')}</strong><span>{x.actor} · {x.groupName}</span><time dateTime={x.at}>{new Date(x.at).toLocaleString(locale,{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})}</time></li>)}</ol>}{busy&&<small role="status">{tr('Загружаем историю…')}</small>}{err&&<p role="alert">{err} <button className="text-button" onClick={()=>next?void more():R(x=>x+1)}>{tr('Повторить')}</button></p>}{!err&&!busy&&!items.length&&<p className="muted small">{tr('Действий пока нет.')}</p>}{next&&!err&&<button className="text-button" disabled={busy} onClick={()=>void more()}>{tr('Показать ещё')}</button>}</div>}</section>
}
function MoreTeams({c}:{c:Competition}){
 const {state,commit,account,notify}=useApp(),[choice,S]=useState(''),[show,H]=useState(false);
 const teams=[...new Map([...(state.catalog??[]),...state.groups].map(g=>[g.id,g] as const)).values()].filter(g=>g.id!==c.groupId&&!c.teams?.some(t=>t.id===g.id&&!t.declined));
 const selected=teams.some(t=>t.id===choice)?choice:teams[0]?.id;
 return <section><button type="button" aria-expanded={show} className="text-button" onClick={()=>H(!show)}><Mail size={15}/>{tr('Пригласить группу')}</button>{show&&(selected?<div className="form-stack"><label className="field"><span>{tr('Кого пригласить')}</span><select value={selected} onChange={e=>S(e.target.value)}>{teams.map(t=><option key={t.id} value={t.id}>{t.name}{c.teams?.some(v=>v.id===t.id&&v.declined)?tr(' · повторно'):''}</option>)}</select></label><button type="button" disabled={account?.saving} className="button button-secondary button-small" onClick={async()=>{if(await commit({type:'competition.team.invite',id:c.id,groupId:selected},s=>s)){H(false);notify(tr('Приглашение отправлено администраторам группы'))}}}>{tr('Отправить приглашение')}</button></div>:<p className="muted small">{tr('Все доступные группы уже участвуют или приглашены.')}</p>)}</section>
}
export function OrganizerControls({c}:{c:Competition}){
 const {account,state,today,commit,notify,close,setContestView}=useApp(),[confirm,C]=useState(false);
 if(!account||!state.groups.some(g=>g.id===c.groupId&&canManage(g))) return null;
 async function archive(){
  if(await commit({type:'competition.archive',id:c.id},s=>s)){setContestView({scope:c.scope,status:'archived',selectedId:c.id});close();notify(tr('Соревнование в архиве. Результаты сохранены'))}
 }
 return <div className="contest-manage">{c.scope==='inter'&&!c.archived&&!c.cancelled&&c.end>=today&&<MoreTeams c={c}/>}<History id={c.id}/>{!c.archived&&(c.cancelled||c.end<today)&&<section>{confirm?<><p>{tr('Перенести соревнование в архив? Участники смогут открыть итоги в разделе «Архив».')}</p><div className="row"><button type="button" disabled={account.saving} className="button button-primary button-small" onClick={()=>void archive()}>{tr('Подтвердить перенос')}</button><button type="button" className="text-button" onClick={()=>C(false)}>{tr('Оставить')}</button></div></>:<button type="button" className="text-button" onClick={()=>C(true)}><Archive size={15}/>{tr('Перенести в архив')}</button>}</section>}</div>
}
