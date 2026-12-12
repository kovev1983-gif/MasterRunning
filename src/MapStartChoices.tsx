import { tr } from './domain/i18n.ts';
import {eventClock} from './domain/event-time';
import {useEffect} from 'react';
import {X} from 'lucide-react';
import type {RunEvent} from './domain/types';
import {numberRu} from './domain/analytics';
import {hostOf,startDateLabel} from './domain/planned-start';
import {HostAvatar} from './RunStartCard';
export function MapStartChoices({events,year,choose,close}:{events:RunEvent[];year:number;choose:(id:string)=>void;close:()=>void}){
 useEffect(()=>{const key=(e:KeyboardEvent)=>{if(e.key==='Escape')close()};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key)},[close]);
 return <section className="start-choices" aria-label={tr('Список плановых стартов')}><header><strong>{tr('Плановые старты · ')}{events.length}</strong><button type="button" className="atlas-square" aria-label={tr('Закрыть список стартов')} onClick={close}><X size={17}/></button></header>{events.length===0&&<p>{tr('Предстоящих стартов здесь пока нет.')}</p>}{events.map(e=><button type="button" className="start-choice" key={e.id} onClick={()=>choose(e.id)}><HostAvatar {...hostOf(e)}/><span><b>{e.title}</b><small>{hostOf(e).name} · {startDateLabel(eventClock(e).date,year)} · {e.participantIds.length}{tr(' чел.')}</small></span><strong>{numberRu(e.distanceKm,3)}{tr(' км')}</strong></button>)}</section>
}
