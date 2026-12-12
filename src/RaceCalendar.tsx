import { tr, locale } from './domain/i18n.ts';
import {useCalendarParticipation} from './calendar-participation';
import {useEffect,useState} from 'react';
import {CalendarDays,MapPin,ExternalLink,SlidersHorizontal} from 'lucide-react';
import {RaceMonths} from './RaceMonths';
import {calendarView,countLabel,unknownOrganizer,unique,type Race} from './domain/race-calendar';
import './race-calendar.css';
import {api,connectionMessage} from './account';
import {useApp} from './store';
import {displayDate,numberRu,SELF_ID} from './domain/analytics';
type Data={items:Race[];sources:{id:string;name:string;url:string;updated:string;next:string;status:string}[]};
const date=(d:string)=>displayDate(d,{day:'numeric',month:'short',year:'numeric'});
const distance=(m:number)=>m<1000?numberRu(m,0)+tr(' м'):numberRu(m/1000,3)+tr(' км');
function price(r:Race){if(r.price==null||!r.currency)return tr('Цена не указана');if(r.price===0)return r.series?tr('Бесплатно'):tr('Есть бесплатная дистанция');try{return tr('от ')+new Intl.NumberFormat(locale,{style:'currency',currency:r.currency,maximumFractionDigits:2,minimumFractionDigits:0}).format(r.price)}catch{return tr('от ')+numberRu(r.price)+' '+r.currency}}
export function RaceCalendar({homeCity=false}:{homeCity?:boolean}){
 const marks=useCalendarParticipation();
 const {state,today}=useApp(),profileCity=state.users.find(x=>x.id===SELF_ID)?.city??'';
 const [data,D]=useState<Data>(),[error,E]=useState(''),[attempt,A]=useState(0),[world,W]=useState(false),[filters,F]=useState(false),[region,R]=useState(''),[country,C]=useState(''),[city,L]=useState(homeCity?profileCity:''),[km,K]=useState(''),[kind,Y]=useState('race'),[limit,M]=useState(12),[month,Z]=useState(''),[organizer,O]=useState(''),[order,J]=useState<'date'|'organizer'>('date');
 const standalone = !document.querySelector('meta[name="virgin42-api"]');
 useEffect(()=>{if(standalone)return;let active=true;E('');api<Data>('races').then(v=>{if(active)D(v)}).catch(e=>{if(active)E(connectionMessage(e))});return()=>{active=false}},[attempt,standalone]);
 const view=calendarView(data?.items??[],{world,kind,country,region,city,km,organizer,month,order},today),res=view.sorted;
 function reset(){R('');C('');L('');K('');O('');Z('');J('date');Y('race');M(12)}
 function setKind(k:string){Y(k);O('');L('');K('');M(12)}
 if(standalone)return <section className="card activity-empty">{tr('Календарь стартов доступен при подключении к серверу. В демо можно открыть конкурсы групп.')}</section>;
 return <section className="race-calendar" aria-label={tr('Календарь внешних стартов')}><div className="race-pickers"><div className="segmented" role="group" aria-label={tr('География стартов')}>{[[false,tr('Наши регионы')],[true,tr('Международные')]].map(([v,n])=><button type="button" key={String(v)} className={v===world?'selected':''} aria-pressed={v===world} onClick={()=>{if(v!==world){reset();W(v as boolean)}}}>{n}</button>)}</div><button className="icon-button" aria-label={tr('Фильтры календаря')} aria-expanded={filters} onClick={()=>F(!filters)}><SlidersHorizontal size={20}/></button></div>
 {!world&&<div className="race-kinds" role="group" aria-label={tr('Вид старта')}><button className={kind==='race'?'active':''} aria-pressed={kind==='race'} onClick={()=>{setKind('race')}}>{tr('Забеги')}</button><button className={kind==='training'?'active':''} aria-pressed={kind==='training'} onClick={()=>{setKind('training')}}>{tr('Тренировки')}</button></div>}
 {world&&<small className="muted">{tr('Зарубежные старты с регистрацией через российские площадки. Условия и наличие мест проверь перед оплатой.')}</small>}
 <div className="calendar-facets">
 {world&&<label>{tr('Страна')}<select aria-label={tr('Страна')} value={country} onChange={e=>{C(e.target.value);R('');L('');O('');K('');M(12)}}><option value="">{tr('Все страны')}</option>{view.countries.map(n=><option key={n}>{n}</option>)}</select></label>}
 <label>{tr('Регион')}<select aria-label={tr('Регион')} value={region} onChange={e=>{R(e.target.value);L('');O('');K('');M(12)}}><option value="">{tr('Все регионы')}</option>{unique([region,...view.regions]).map(n=><option key={n}>{n}</option>)}</select></label>
 <label>{tr('Организатор')}<select aria-label={tr('Организатор')} value={organizer} onChange={e=>{O(e.target.value);M(12)}}><option value="">{tr('Все организаторы')}</option>{view.orgs.map(([key,n])=><option key={key} value={key}>{n}</option>)}{view.unknown&&<option value={unknownOrganizer}>{tr('Не указан')}</option>}</select></label>
 </div>
 {filters&&<div className="card race-filters"><label>{tr('Город')}<select aria-label={tr('Город')} value={city} onChange={e=>{L(e.target.value);O('');M(12)}}><option value="">{tr('Все города')}</option>{unique([city,...view.cities]).map(n=><option key={n}>{n}</option>)}</select></label><label>{tr('Дистанция')}<select aria-label={tr('Дистанция')} value={km} onChange={e=>{K(e.target.value);O('');M(12)}}><option value="">{tr('Любая')}</option>{view.distances.map(n=><option key={n} value={n}>{distance(n)}</option>)}</select></label><button className="text-button" onClick={reset}>{tr('Сбросить фильтры')}</button></div>}
 {data&&<><RaceMonths months={view.months} counts={view.counts} selected={month} select={v=>{Z(v);M(12)}} total={view.total} kind={kind}/>
 <div className="calendar-sort"><span role="status">{countLabel(res.length,kind)}{city?' · '+city:''}</span><label><span className="sr-only">{tr('Порядок стартов')}</span><select aria-label={tr('Порядок стартов')} value={order} onChange={e=>{J(e.target.value as 'date'|'organizer');M(12)}}><option value="date">{tr('По дате')}</option><option value="organizer">{tr('По организатору')}</option></select></label></div></>}
  {res.slice(0,limit).map(r=><article className="card race-card" key={r.id}><div className="race-date"><CalendarDays size={16}/><strong>{date(r.day)}{r.endDate&&r.endDate>r.day?' – '+date(r.endDate):''}</strong><small>{r.kind==='training'?tr('Тренировка'):tr('Забег')}</small></div><h3>{r.title}</h3><div className="race-place"><MapPin size={14}/>{[r.country,r.region===r.city?'':r.region,r.city].filter(Boolean).join(' · ')}</div>
 <small className="race-organizer">{r.organizers?.length?tr('Организатор · ')+r.organizers.join(', '):tr('Организатор не указан')}</small>
 <div className="race-distance">{r.distances.length?r.distances.map(d=><span key={d}>{distance(d)}</span>):<small>{tr('Дистанции уточняются')}</small>}</div>
 {r.series&&<small>{tr('Дата по расписанию серии. Перед выходом проверь объявление своего парка.')}</small>}
 {r.startTime&&<small>{tr('Начало программы в ')}{r.startTime}{r.endTime?tr(' · окончание в ')+r.endTime:''}{tr(' по местному времени')}</small>}
 {marks.available&&<div className="race-mark"><button type="button" className="button button-secondary" aria-pressed={!!marks.find(r)} disabled={marks.busy} onClick={()=>void marks.toggle(r)}>{marks.find(r)?tr('✓ Участвую · снять отметку'):tr('Я участвую')}</button><small>{tr('Для табло на главной. Регистрация у организатора оформляется отдельно.')}</small></div>}<div className="race-cost"><strong>{price(r)}</strong><small>{r.checkedAt===today?tr('Проверено сегодня'):tr('Проверено ')+date(r.checkedAt)}</small></div>
 <div className="race-links">{r.registrationUrl&&r.regStatus!=='closed'?<a className="button button-primary" href={r.registrationUrl} target="_blank" rel="noopener noreferrer">{r.series?tr('Регистрация в серии'):r.regStatus==='open'?tr('Регистрация'):tr('На площадку регистрации')} <ExternalLink size={14}/></a>:<small>{r.regStatus==='closed'?tr('Регистрация закрыта'):tr('Прямая регистрация пока не опубликована')}</small>}{r.registrationUrl!==r.url&&<a className="text-button" href={r.organizerUrl||r.url} target="_blank" rel="noopener noreferrer">{tr('Страница старта ↗')}</a>}</div>{!!r.sources?.length&&<details className="card-sources"><summary>{tr('Источники · ')}{r.sources.length}</summary>{r.sources.map(s=><a key={s.id+s.url} href={s.url} target="_blank" rel="noreferrer">{data?.sources.find(v=>v.id===s.id)?.name??s.id} ↗</a>)}</details>}</article>)}
 {limit<res.length&&<button className="button button-secondary" onClick={()=>M(limit+12)}>{tr('Ещё старты · ')}{res.length-limit}</button>}
 {data&&!res.length&&<div className="card race-card"><strong>{tr('Подходящих стартов пока нет')}</strong><button className="text-button" onClick={reset}>{tr('Показать без фильтров')}</button></div>}
 {!data&&!error&&<p role="status">{tr('Загружаем календарь…')}</p>}{error&&<p role="alert">{error} <button className="text-button" onClick={()=>A(attempt+1)}>{tr('Повторить')}</button></p>}
 {marks.error&&<small role="alert">{marks.error}</small>}{data&&<details className="race-sources"><summary>{tr('Источники и даты обновления')}</summary><p>{tr('Календарь обновляется еженедельно. Цена и наличие мест могут измениться раньше.')}</p>{data.sources.map(s=><div key={s.id}><a href={s.url} target="_blank" rel="noreferrer">{s.name}</a><small>{s.updated?date(String(s.updated).slice(0,10)):tr('Ожидаем обновление')}{s.status&&s.status!=='ok'?' · '+s.status:''}</small></div>)}</details>}
 </section>
}
