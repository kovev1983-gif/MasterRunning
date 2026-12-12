import { tr } from './domain/i18n.ts';
import {useState} from 'react';
import {SELF_ID} from './domain/analytics';
import {useApp} from './store';
export function PublicGroups(){
 const {state,account,commit,setGroupId,setGroupTab,notify}=useApp(),[q,Q]=useState('');
 if(!account)return null;
 const items=(state.catalog??[]).filter(g=>(g.name+' '+g.description).toLocaleLowerCase('ru').includes(q.trim().toLocaleLowerCase('ru')));
 return <section className="card" style={{padding:12}}><h3>{tr('Все группы')}</h3>{!!state.joinRequests?.length&&<div className="join-pending"><strong>{tr('Мои заявки')}</strong>{state.joinRequests.map(r=><div className="join-row" key={r.id}><span>{r.name}<small>{tr('Ждём решения')}</small></span><button className="text-button" disabled={account.saving} onClick={()=>void commit({type:'group.request.cancel',groupId:r.id},s=>s)}>{tr('Отозвать')}</button></div>)}</div>}<label className="field"><input placeholder={tr('Найти команду')} aria-label={tr('Найти группу')} value={q} onChange={e=>Q(e.target.value)}/></label><div className="catalog-list">{items.map(g=>{const member=state.groups.some(m=>m.id===g.id&&m.memberIds.includes(SELF_ID));const pending=state.joinRequests?.some(r=>r.id===g.id);return <div className="catalog-card" key={g.id}><div><strong>{g.name}</strong><small>{g.members}{tr(' чел.')}{g.description?' · '+g.description:''}</small></div><button className={'button '+(member?'button-secondary':'button-primary')} disabled={account.saving||pending} onClick={async()=>{if(member||await commit({type:'group.join.open',id:g.id},s=>s)){if(!member&&g.approval){notify(tr('Заявка отправлена'));return}setGroupId(g.id);setGroupTab('rating');if(!member)notify(tr('Ты в группе «')+g.name+'»')}}}>{member?tr('Открыть'):pending?tr('Заявка отправлена'):g.approval?tr('Подать заявку'):tr('Вступить')}</button></div>})}</div>{!items.length&&<small>{q?tr('Совпадений нет'):tr('Здесь появятся опубликованные группы.')}</small>}</section>
}
