import { language, tr, locale } from './domain/i18n.ts';
import {useEffect,useRef,useState} from 'react';
import type {FormEvent} from 'react';
import {ArchiveRestore,Search,Zap,Sparkles} from 'lucide-react';
import {api,connectionMessage} from './account';
import {useApp} from './store';
import GroupCoach from './GroupCoach';
import './coach-group.css';
import {CoachAnswer} from './CoachAnswer';
import {SELF_ID,numberRu,totals,bounds,inRange,valueLabel} from './domain/analytics';
type Mode='flash'|'pro';
type Chat={id:string;title:string;context:boolean;mode:Mode};
type Item={role:string;body:string;model?:string};
type Status={ready:boolean;models:Record<Mode,string>;chats:Chat[];trash:{id:string;title:string;until:string}[];usage:{day:number;dayLimit:number;month:number;monthLimit:number}};
export default function Coach(){
 const {state,today,groupId}=useApp(),[status,S]=useState<Status>(),[id,C]=useState(''),[items,M]=useState<Item[]>([]),[message,T]=useState(''),[title,H]=useState(''),[busy,B]=useState(false),[error,E]=useState(''),[confirm,A]=useState(false),[q,Q]=useState(''),[filtered,F]=useState<Chat[]|null>(null),[bin,V]=useState(false),[newMode,N]=useState<Mode>('flash');
 const groups=state.groups.filter(g=>g.memberIds.includes(SELF_ID)),[scope,G]=useState<string>(()=>groups.find(g=>g.id===groupId)?.id??groups[0]?.id??''),club=groups.find(g=>g.id===scope);
 const abort=useRef<AbortController|null>(null);
 async function reload(next?:string){const s=await api<Status>('coach');S(s);C(v=>next??(s.chats.some(c=>c.id===v)?v:s.chats[0]?.id??''));return s}
 useEffect(()=>{void reload().catch(e=>E(connectionMessage(e)));return()=>abort.current?.abort()},[]);
 useEffect(()=>{let live=true;M([]);A(false);if(id)api<Item[]>('coach/chats/'+id).then(v=>{if(live)M(v)}).catch(e=>{if(live)E(connectionMessage(e))});return()=>{live=false}},[id]);
 useEffect(()=>{let live=true;F(null);if(!q.trim())return;const timer=setTimeout(()=>{api<Status>('coach?q='+encodeURIComponent(q.trim())).then(s=>{if(live)F(s.chats)}).catch(e=>{if(live)E(connectionMessage(e))})},220);return()=>{live=false;clearTimeout(timer)}},[q,status]);
 const chat=status?.chats.find(c=>c.id===id),mode=club?newMode:(chat?.mode??newMode),weekly=totals(inRange(state.trainings,bounds('week',today).start,today,[SELF_ID]));
 async function edit(action:'new'|'edit'|'delete'|'model'|'restore',extra:{context?:boolean;mode?:Mode;id?:string}={}){
  if(busy)return;B(true);E('');try{const r=await api<{id?:string}>('coach/chats',{action,id:extra.id??id,title:action==='new'?title.trim():title.trim()||chat?.title,context:chat?.context??false,mode,...extra});H('');Q('');A(false);await reload(action==='delete'?undefined:r.id??id)}catch(e){E(connectionMessage(e))}finally{B(false)}
 }
 async function send(e:FormEvent){e.preventDefault();const text=message.trim();if(busy||!text||!chat)return;
  B(true);E('');T('');M(v=>[...v,{role:'user',body:text},{role:'assistant',body:'',model:mode==='pro'?'deepseek-v4-pro':'deepseek-flash'}]);
  const ctrl=new AbortController();abort.current=ctrl;
  try{const get=()=>fetch(new URL('api/coach/stream',document.baseURI),{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,message:text,language}),signal:ctrl.signal});
   let r=await get();if(r.status===401){await api('auth/refresh',{});r=await get()}if(!r.ok)throw Error((await r.json()).error||tr('Не удалось получить ответ'));
   const reader=r.body!.getReader(),d=new TextDecoder();let buf='',done=false;
   for(;;){const v=await reader.read();if(v.done)break;buf+=d.decode(v.value,{stream:true});const packets=buf.split('\n\n');buf=packets.pop()!;for(const packet of packets){const [event,data]=packet.split('\n');if(!data?.startsWith('data: '))continue;const value=JSON.parse(data.slice(6));if(event==='event: error')throw Error(value);if(event==='event: done')done=true;if(event==='event: text')M(prev=>[...prev.slice(0,-1),{...prev.at(-1)!,body:(prev.at(-1)?.body??'')+value}])}}
   if(!done)throw Error(tr('Ответ прервался. Повтори запрос.'));await reload(id);
  }catch(e){if(!ctrl.signal.aborted){E((e as Error).message);T(text);try{M(await api<Item[]>('coach/chats/'+id))}catch{}}}
  finally{B(false);abort.current=null}
 }
 const visible=q.trim()?filtered:status?.chats;
 return <div className="page coach-page"><div className="page-title"><h1>{tr('Ассистент')}</h1></div>{groups.length>0&&<label className="card coach-scope"><span>{tr('Где искать ответ')}</span><select aria-label={tr('Область ответа')} disabled={busy} value={club?.id??''} onChange={e=>{G(e.target.value);E('')}}>{groups.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}<option value="">{tr('Личный диалог')}</option></select></label>}<div className="card coach-modes"><strong>{tr('Модель DeepSeek')}</strong><div className="coach-mode-options" role="group" aria-label={tr('Модель DeepSeek')}>{(['flash','pro'] as const).map(k=><button type="button" className="coach-mode" key={k} aria-pressed={mode===k} disabled={busy} onClick={()=>{if(chat&&!club){if(k!==mode)void edit('model',{mode:k})}else N(k)}}>{k==='flash'?<Zap size={19}/>:<Sparkles size={19}/>}<span><b>{k==='flash'?'Flash':'Pro'}</b><small>{k==='flash'?tr('Короткий ответ'):tr('Подробный разбор')}</small></span></button>)}</div><small>{tr('За неделю · ')}{numberRu(weekly.distance/1000,2)}{tr(' км · ')}{valueLabel('runs',weekly.runs)}</small></div>
 {!status&&!error&&<p role="status">{tr('Загружаем диалоги…')}</p>}{status&&!status.ready&&<p role="status">{tr('На сервере пока не подключён DeepSeek. История доступна.')}</p>}
 {status&&club&&<><GroupCoach key={club.id} id={club.id} name={club.name} mode={mode} ready={status.ready} busy={busy} setBusy={B} refresh={()=>reload()}/><small>{status.usage.day}{tr(' из ')}{status.usage.dayLimit}{tr(' сообщений сегодня')}</small></>}
 {status&&!club&&<div className="form-stack"><label className="field"><span><Search size={14}/>{tr(' Найти диалог или сообщение')}</span><input type="search" maxLength={80} disabled={busy} value={q} onChange={e=>Q(e.target.value)} placeholder={tr('Например, план на неделю')}/></label>
 {q.trim()?<div className="join-pending" aria-live="polite">{!visible?tr('Ищем…'):visible.length?visible.map(c=><button className="text-button" key={c.id} disabled={busy} onClick={()=>{C(c.id);Q('')}}>{c.title}</button>):tr('Ничего не найдено')}</div>:<label className="field"><span>{tr('Мои диалоги')}</span><select disabled={busy} value={id} onChange={e=>C(e.target.value)}><option value="">{tr('Новый диалог')}</option>{status.chats.map(c=><option key={c.id} value={c.id}>{c.title}</option>)}</select></label>}
 <div className="row"><input aria-label={tr('Название диалога')} maxLength={72} placeholder={tr('Название по первому сообщению')} value={title} onChange={e=>H(e.target.value)}/><button className="text-button" disabled={busy} onClick={()=>void edit('new',{context:false,mode})}>{tr('Создать')}</button>{chat&&title&&<button className="text-button" disabled={busy} onClick={()=>void edit('edit')}>{tr('Переименовать')}</button>}</div>
 {chat&&<><label className="option-toggle"><input type="checkbox" disabled={busy} checked={chat.context} onChange={e=>void edit('edit',{context:e.target.checked})}/>{tr('Передавать DeepSeek мои итоги за 28 дней и цели')}</label><div role="log">{items.map((m,i)=><div className="card coach-message" key={i}><small>{m.role==='user'?tr('Ты'):m.model?.includes('pro')?'DeepSeek Pro':m.model?'DeepSeek Flash':'DeepSeek'}</small>{m.role==='user'?<p>{m.body}</p>:<CoachAnswer text={m.body}/>}</div>)}</div>
 <form className="form-stack" onSubmit={send}><textarea aria-label={tr('Сообщение ассистенту')} value={message} maxLength={2000} onChange={e=>T(e.target.value)} placeholder={tr('Спроси о беге')}/><button className="button button-primary" disabled={busy||!status.ready||!message.trim()}>{busy?tr('Подожди…'):tr('Отправить')}</button></form>
 <button className="text-button" disabled={busy} onClick={()=>confirm?void edit('delete'):A(true)}>{confirm?tr('Подтвердить удаление диалога'):tr('Удалить диалог')}</button></>}
 <small>{status.usage.day}{tr(' из ')}{status.usage.dayLimit}{tr(' сообщений сегодня · ')}{numberRu(status.usage.month,0)}{tr(' из ')}{numberRu(status.usage.monthLimit,0)}{tr(' токенов за месяц')}</small>
 {(status.usage.day>=status.usage.dayLimit*.8||status.usage.month>=status.usage.monthLimit*.8)&&<small role="status">{tr('Осталось до 20% лимита сообщений или токенов.')}</small>}
 {status.trash.length>0&&<section><button className="text-button" aria-expanded={bin} onClick={()=>V(!bin)}><ArchiveRestore size={16}/>{tr('Удалённые диалоги (')}{status.trash.length})</button>{bin&&status.trash.map(c=><div className="join-row" key={c.id}><span>{c.title}<small>{tr('Можно восстановить до ')}{new Date(c.until).toLocaleDateString(locale,{timeZone:'Europe/Moscow'})}</small></span><button className="text-button" disabled={busy} onClick={()=>void edit('restore',{id:c.id})}>{tr('Восстановить')}</button></div>)}</section>}</div>}
 {error&&<p role="alert">{error}</p>}</div>
}
