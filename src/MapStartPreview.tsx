import { tr } from './domain/i18n.ts';
import {useEffect} from 'react';
import {X,ArrowUpRight} from 'lucide-react';
import type {RunEvent} from './domain/types';
import {SELF_ID} from './domain/analytics';
import {RunStartCard} from './RunStartCard';
import {useApp} from './store';
export function MapStartPreview({event:e,close}:{event:RunEvent;close:()=>void}){
 const {open,commit,account,notify}=useApp(),joined=e.participantIds.includes(SELF_ID);
 useEffect(()=>{const key=(ev:KeyboardEvent)=>{if(ev.key==='Escape'){ev.preventDefault();close()}};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key)},[close]);
 return <section className="map-event-preview" aria-label={tr('Карточка забега')}><div className="start-card-scroll" tabIndex={0} aria-label={tr('Сведения о забеге')}><RunStartCard event={e} action={<button type="button" className="start-card-close" onClick={close} aria-label={tr('Закрыть карточку забега')}><X size={20}/></button>}/></div>
 <footer className="start-card-actions">{!e.invitee&&<button type="button" className={'button '+(joined?'button-secondary':'button-primary')} disabled={account?.saving} onClick={async()=>{if(await commit({type:'event.join',id:e.id,join:!joined},s=>s))notify(joined?tr('Участие отменено'):tr('Ты в списке участников'))}}>{joined?tr('Я участвую · отменить'):tr('Присоединиться к забегу')}</button>}
 <button type="button" className="text-button" onClick={()=>{close();open({type:'event-detail',id:e.id})}}>{e.invitee?tr('Открыть приглашение'):tr('Подробнее')}<ArrowUpRight size={15}/></button></footer></section>
}
