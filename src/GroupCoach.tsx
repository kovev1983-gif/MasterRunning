import { language, tr } from './domain/i18n.ts';
import {useEffect,useRef,useState} from 'react';
import {CalendarDays,Flag,Send,ShieldCheck} from 'lucide-react';
import {api} from './account';
import {CoachAnswer} from './CoachAnswer';
const examples=[{icon:CalendarDays,get title() { return tr('Ближайшие старты'); },get q() { return tr('Какие ближайшие забеги организуют участники нашей группы? Покажи дату, место и организатора.'); }},{icon:Flag,get title() { return tr('Кто впереди?'); },get q() { return tr('Кто лидирует в соревновании Восток — Запад? Покажи счёт, отрыв и вклад участников.'); }}];
type Item={q:string;a:string;model:string};
export default function GroupCoach({id,name,mode,ready,busy,setBusy,refresh}:{id:string;name:string;mode:'flash'|'pro';ready:boolean;busy:boolean;setBusy:(v:boolean)=>void;refresh:()=>Promise<unknown>}){
 const [q,Q]=useState(''),[log,L]=useState<Item[]>([]),[error,E]=useState('');const ctrl=useRef<AbortController|null>(null),input=useRef<HTMLTextAreaElement>(null);
 useEffect(()=>()=>{ctrl.current?.abort()},[]);
 async function ask(e:React.FormEvent){e.preventDefault();const text=q.trim();if(!text||!ready||busy)return;const abort=new AbortController();ctrl.current=abort;setBusy(true);E('');Q('');
 const previous=log.at(-1)?.q.slice(0,500);L(v=>[...v,{q:text,a:'',model:mode}]);let answer='';
 try{const go=()=>fetch(new URL('api/coach/stream',document.baseURI),{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({groupId:id,mode,language,message:text,previousQuestion:previous}),signal:abort.signal});
 let r=await go();if(r.status===401){await api('auth/refresh',{});r=await go()}if(!r.ok){if(r.status===403)L([]);throw Error((await r.json()).error||tr('Не удалось получить ответ'))}
 const reader=r.body!.getReader(),decoder=new TextDecoder();let carry='',done=false;
 for(;;){const part=await reader.read();if(part.done)break;carry+=decoder.decode(part.value,{stream:true});const packets=carry.split('\n\n');carry=packets.pop()!;for(const packet of packets){const [event,raw]=packet.split('\n');if(!raw?.startsWith('data: '))continue;const data=JSON.parse(raw.slice(6));if(event==='event: error')throw Error(data);if(event==='event: done')done=true;if(event==='event: text'){answer+=data;const body=answer;L(v=>[...v.slice(0,-1),{q:text,a:body,model:mode}])}}}
 if(!done)throw Error(tr('Ответ прервался. Попробуй ещё раз.'));await refresh();
 }catch(e){if(!abort.signal.aborted){E((e as Error).message);Q(text);L(v=>v.filter((x,i)=>i<v.length-1||x.q!==text))}}
 finally{if(!abort.signal.aborted)setBusy(false);ctrl.current=null}}
 return <section className="card group-coach" aria-label={tr('Ассистент группы ')+name}><header><span className="gc-eyebrow"><ShieldCheck size={16}/>{tr(' Данные группы')}</span><h2>{name}</h2><p>{tr('На каждый вопрос DeepSeek получает свежую выборку из разделов, которые тебе доступны. Личные переписки, закрытые тренировки и GPS-треки остаются за пределами ответа.')}</p></header>
 <div className="gc-examples">{examples.map(({icon:Icon,title,q})=><button type="button" disabled={busy} key={title} onClick={()=>{Q(q);input.current?.focus()}}><Icon size={16}/>{title}</button>)}</div>
 <div role="log" className="gc-log">{log.map((m,i)=><div className="gc-exchange" key={i}><p><b>{tr('Ты')}</b> {m.q}</p><small>DeepSeek {m.model==='pro'?'Pro':'Flash'} · {name}</small>{m.a?<CoachAnswer text={m.a}/>:<p role="status">{tr('Смотрю данные группы…')}</p>}</div>)}</div>
 <form onSubmit={ask} className="form-stack"><label className="field"><span>{tr('Вопрос о группе')}</span><textarea ref={input} value={q} maxLength={2000} onChange={e=>Q(e.target.value)} placeholder={tr('Кто организует следующий забег?')}/></label>{error&&<p role="alert">{error}</p>}<button className="button button-primary" disabled={busy||!ready||!q.trim()}><Send size={16}/>{busy?tr('Подожди…'):tr('Отправить')}</button></form>
 <small>{tr('Ответы остаются на этом экране до выхода или смены группы.')}</small></section>
}
