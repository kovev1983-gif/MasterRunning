import { tr } from './domain/i18n.ts';
import {useState} from 'react';
import {Gauge,Pencil} from 'lucide-react';
import type {RunEvent} from './domain/types';
import {paceInput,readPace} from './domain/planned-start';
import {useApp} from './store';

export function BriefFields({description,setDescription,pace,setPace}:{description:string;setDescription:(s:string)=>void;pace:string;setPace:(s:string)=>void}){
 return <><label className="field"><span>{tr('Планируемый темп группы · мин/км')}</span><input aria-label={tr('Планируемый темп группы')} placeholder={tr('Например, 5:45')} value={pace} maxLength={6} onChange={ev=>setPace(ev.target.value)}/></label>
 <label className="field"><span>{tr('Описание пробежки')}</span><textarea rows={3} maxLength={1500} placeholder={tr('Где встречаемся, какой маршрут и кого ждём')} value={description} onChange={ev=>setDescription(ev.target.value)}/></label></>;
}
export function BriefText({event:e}:{event:RunEvent}){
 return <div className="run-brief-text"><p><Gauge size={16}/> <span>{tr('Темп группы ')}<strong>{e.plannedPace?paceInput(e.plannedPace)+tr(' мин/км'):tr('пока не указан')}</strong></span></p><p className="run-description">{e.description||tr('Организатор пока не добавил описание.')}</p></div>;
}
export function EditableBrief({event:e,may,showText=true}:{event:RunEvent;may:boolean;showText?:boolean}){
 const {commit,account}=useApp(),[editing,setEditing]=useState(false),[version,V]=useState(1),[desc,D]=useState(''),[pace,P]=useState(''),[error,E]=useState('');
 return !may&&!showText?null:<section>{showText&&<BriefText event={e}/>}{may&&!editing&&<button type="button" className="text-button" onClick={()=>{D(e.description??'');P(paceInput(e.plannedPace));V(e.briefVersion??1);E('');setEditing(true)}}><Pencil size={14}/>{tr(' Изменить описание и темп')}</button>}
 {may&&editing&&<form className="form-stack" onSubmit={async ev=>{ev.preventDefault();try{const plannedPace=readPace(pace);if(await commit({type:'event.brief',id:e.id,version,description:desc,plannedPace},s=>s))setEditing(false)}catch(err){E((err as Error).message)}}}><BriefFields description={desc} setDescription={D} pace={pace} setPace={P}/>{error&&<small role="alert">{error}</small>}<div className="row"><button className="button button-primary" disabled={account?.saving}>{tr('Сохранить')}</button><button type="button" className="text-button" onClick={()=>setEditing(false)}>{tr('Отмена')}</button></div></form>}</section>
}
