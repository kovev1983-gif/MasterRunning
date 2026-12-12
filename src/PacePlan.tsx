import { tr } from './domain/i18n.ts';
import {useState} from 'react';
import {TimeWheels} from './Wheels';
import {durationInput,parseDuration,numberRu,paceLabel,SELF_ID} from './domain/analytics';
import {splits,validPace} from './domain/pace-plan';
import type {RunEvent} from './domain/types';
import {useApp} from './store';
export default function PacePlan({event:e}:{event:RunEvent}){
 const {account,commit,notify,setPaceEventId,close,navigate}=useApp(),[time,T]=useState(durationInput(e.paceSeconds??null)),[expanded,E]=useState(false);
 let seconds=0,err='';try{seconds=parseDuration(time)??0}catch(error){err=(error as Error).message}
 const target={distanceM:Math.round(e.distanceKm*1000),seconds},valid=validPace(target),joined=e.participantIds.includes(SELF_ID),rows=valid?splits(target):[];
 return <details className="pace-plan"><summary>{tr('План темпа')}{e.paceSeconds?' · '+durationInput(e.paceSeconds):''}</summary>
 <div className="form-stack"><label className="field"><span>{tr('Целевое время на ')}{numberRu(e.distanceKm,3)}{tr(' км')}</span><input aria-label={tr('Целевое время')} placeholder="30:00" value={time} onChange={e=>T(e.target.value)}/></label><TimeWheels value={time} change={T}/>
 {err&&<small role="alert">{err}</small>}
 {valid&&<><div className="pr-row"><span>{tr('Средний темп')}</span><strong>{paceLabel(seconds/e.distanceKm)}{tr(' /км')}</strong></div><table className="pace-table"><thead><tr><th>{tr('Отметка')}</th><th>{tr('Отрезок')}</th><th>{tr('От старта')}</th></tr></thead><tbody>{(expanded?rows:rows.slice(0,6)).map(s=><tr key={s.metres}><th>{numberRu(s.metres/1000,3)}{tr(' км')}</th><td>{durationInput(s.lap)}</td><td>{durationInput(s.at)}</td></tr>)}</tbody></table>{rows.length>6&&<button className="text-button" onClick={()=>E(!expanded)}>{expanded?tr('Свернуть'):tr('Все отметки · ')+rows.length}</button>}</>}
 {joined?<><button className="button button-primary" disabled={!valid||account?.saving||seconds===e.paceSeconds} onClick={async()=>{if(await commit({type:'event.pace',id:e.id,seconds},s=>s))notify(tr('Твой план сохранён'))}}>{tr('Сохранить мой план')}</button>{e.paceSeconds===seconds&&valid&&<button className="button button-secondary" onClick={()=>{setPaceEventId(e.id);close();navigate('map')}}>{tr('Открыть план на карте')}</button>}</>:<small className="muted">{tr('Чтобы сохранить свой план, присоединись к забегу.')}</small>}</div></details>
}
