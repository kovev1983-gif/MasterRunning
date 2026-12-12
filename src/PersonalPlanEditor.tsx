import { tr } from './domain/i18n.ts';
import {useState,type FormEvent} from 'react';
import {Modal} from './components';
import {api} from './account';
import {uid,useApp} from './store';
import {displayDate,numberRu,SELF_ID} from './domain/analytics';
import type {PersonalPlan} from './domain/personal-calendar';
import {DistanceWheels,TimeWheels} from './Wheels';

export default function PersonalPlanEditor({date,plan,plans,close,saved}:{date:string;plan?:PersonalPlan;plans:PersonalPlan[];close:()=>void;saved:(date:string)=>void}){
 const {state,setState,account}=useApp();
 const [id]=useState(()=>plan?.id??uid('plan')),[day,D]=useState(date),[title,T]=useState(plan?.title??''),[time,H]=useState(plan?.time??''),[km,K]=useState(plan?.distanceM?String(plan.distanceM/1000).replace('.',','):'');
 const [busy,B]=useState(false),[error,E]=useState(''),[confirm,C]=useState(false),[training,L]=useState(plan?.trainingId??'');
 const eligible=state.trainings.filter(t=>t.userId===SELF_ID&&t.date===date&&!t.eventId&&!plans.some(p=>p.id!==id&&p.trainingId===t.id));
 async function submit(action:'save'|'link'|'remove',e?:FormEvent){
   e?.preventDefault();if(busy)return;
   const distanceM=km.trim()?Math.round(Number(km.trim().replace(',','.'))*1000):null;
   if(action==='save'&&km.trim()&&(!/^\d+(?:[.,]\d{1,3})?$/.test(km.trim())||!distanceM||distanceM>1000000)){E(tr('Укажи дистанцию от 0,001 до 1000 км или оставь поле пустым'));return}
   if(action==='save'&&(!day||day<'1900-01-01'||day>'2199-12-31')){E(tr('Проверь дату'));return}
   B(true);E('');
   const input={action,id,version:plan?.version??0,title:title.trim()||tr('Личная пробежка'),date:day,time:time||null,distanceM,trainingId:training||null};
   try{
     if(account)await api('running-tools/personal-month',input);
     else setState(s=>{
       const all=s.personalPlans??[],old=all.find(p=>p.id===id);
       if(action==='remove')return {...s,personalPlans:all.filter(p=>p.id!==id)};
       const next:PersonalPlan=action==='link'&&old?{...old,version:old.version+1,trainingId:training||null}:{id,date:day,time:input.time,title:input.title,distanceM,version:(old?.version??0)+1,trainingId:old?.date===day?old.trainingId:null};
       return {...s,personalPlans:[...all.filter(p=>p.id!==id),next]};
     });
     saved(action==='save'?day:date);close();
   }catch(e){E(e instanceof Error?e.message:tr('Не удалось сохранить изменения'))}finally{B(false)}
 }
 return <Modal title={plan?tr('Плановая пробежка'):tr('Запланировать пробежку')} subtitle={displayDate(date,{day:'numeric',month:'long',year:'numeric'})} onClose={close}>
 <form className="form-stack" onSubmit={e=>void submit('save',e)}>
 <label className="field"><span>{tr('Название')}</span><input maxLength={80} value={title} onChange={e=>T(e.target.value)} placeholder={tr('Личная пробежка')}/></label>
 <label className="field"><span>{tr('Дата')}</span><input type="date" min="1900-01-01" max="2199-12-31" required value={day} onChange={e=>D(e.target.value)}/></label>
 <label className="field"><span>{tr('Дистанция, км')}</span><input inputMode="decimal" placeholder={tr('Не задана')} value={km} onChange={e=>K(e.target.value)}/></label>
 <details className="cal-wheel"><summary>{tr('Выбрать дистанцию барабаном')}</summary><DistanceWheels value={km} change={K}/></details>
 <label className="field"><span>{tr('Время старта, МСК')}</span><input type="time" value={time} onChange={e=>H(e.target.value)}/></label>
 <details className="cal-wheel"><summary>{tr('Выбрать время барабаном')}</summary><TimeWheels value={time} change={H} clock/></details>
 <button className="button button-primary" disabled={busy}>{tr('Сохранить план')}</button>
 </form>
 {plan&&(eligible.length>0||plan.trainingId)&&<div className="cal-link-run"><label className="field"><span>{tr('Результат за этот день')}</span><select value={training} onChange={e=>L(e.target.value)}><option value="">{tr('Без записи из журнала')}</option>{eligible.map(t=><option value={t.id} key={t.id}>{numberRu(t.distanceM/1000,3)}{tr(' км · ')}{t.note||t.importVendor||tr('Личная пробежка')}</option>)}</select></label><button type="button" className="text-button" disabled={busy||training===(plan.trainingId??'')} onClick={()=>void submit('link')}>{training?tr('Связать с пробежкой'):tr('Снять привязку')}</button></div>}
 {plan&&<div className="cal-link-run"><button className="text-button" disabled={busy} onClick={()=>C(!confirm)}>{tr('Удалить из плана')}</button>{confirm&&<button className="button button-secondary" disabled={busy} onClick={()=>void submit('remove')}>{tr('Подтвердить удаление плана')}</button>}</div>}
 {error&&<p className="form-error" role="alert">{error}</p>}</Modal>
}
