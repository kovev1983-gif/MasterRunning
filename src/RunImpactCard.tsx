import { tr } from './domain/i18n.ts';
import {Flag} from 'lucide-react';
import {valueLabel} from './domain/analytics';
import {marginLabel} from './domain/contest-board';
import type {RunImpact} from './domain/types';
import {Modal} from './components';

export function RunImpactCard({items,close,open}:{items:RunImpact[];close:()=>void;open:(id:string)=>void}){
 return <Modal title={tr('Пробежка в зачёте')} onClose={close}><div className="form-stack">
   {items.map(i=>{
     const gap=i.marginAfter,changed=i.before!==i.after,delta=(i.after??0)-(i.before??0);
     const result=gap==null?'':gap===0?tr('Команды идут вровень'):gap>0?tr('Впереди на ')+marginLabel(i.metric,gap):tr('До лидера ')+marginLabel(i.metric,-gap);
     return <section key={i.id} className="impact-card"><small><Flag size={14}/> {i.title}</small><h3>{i.team}</h3>
       <p>{tr('Результат команды ')}<strong>{valueLabel(i.metric,i.before)} → {valueLabel(i.metric,i.after)}</strong></p>
       <p>{changed?(delta>0?'+':'−')+marginLabel(i.metric,Math.abs(delta)):i.metric==='participation'?tr('Твой выход уже учтён в доле команды.'):tr('Командный показатель сохранился.')}</p>
       {result&&<p>{result}{i.marginBefore!=null&&i.marginBefore!==gap?tr(' · до пробежки ')+(i.marginBefore===0?tr('ничья'):(i.marginBefore>0?'+':'−')+marginLabel(i.metric,Math.abs(i.marginBefore))):''}</p>}
       <button className="button button-secondary" onClick={()=>open(i.id)}>{tr('Открыть зачёт')}</button></section>;
   })}
 </div></Modal>;
}
