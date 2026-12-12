import { tr } from './domain/i18n.ts';
import {useState} from 'react';
import {ChartNoAxesCombined,Check} from 'lucide-react';
import {SELF_ID,displayDate,numberRu,valueLabel} from './domain/analytics';
import {contestPhase} from './domain/contest-lifecycle';
import {chartValue,dailyWindow,niceCeiling,sampleDates,teamSeries} from './domain/cumulative';
import {TimeSeriesPlot,lineColors} from './TimeSeriesPlot';
import {ChartViewSwitch,useChartView} from './ChartViewSwitch';
import {TeamContributions} from './TeamContributions';
import type {Competition,Standing,ContestMetric} from './domain/types';
import type {TeamAnalytics} from './domain/contest-board';
const short=(d:string)=>displayDate(d,{day:'numeric',month:'short'});
const axis=(metric:ContestMetric,n:number)=>metric==='distance'?numberRu(n/1000,2):metric==='duration'?numberRu(n/3600,2):metric==='pace'?valueLabel('pace',n,false):numberRu(n,1);
const unit={participation:'%',get distance() { return tr('км'); },get duration() { return tr('ч'); },get runs() { return tr('пробежки'); },get pace() { return tr('мин/км'); }};
export function CumulativeRaceChart({c,rows,data,today,error=false}:{c:Competition;rows:Standing[];data:TeamAnalytics|null;today:string;error?:boolean}){
  const phase=contestPhase(c,today),future=phase==='scheduled'||phase==='pending',finished=phase==='finished'||phase==='archived',teams=teamSeries(c,rows,SELF_ID),metric=c.metric;
  const [picked,pick]=useState<string|null>(null),[teamId,chooseTeam]=useState(''),[month,setMonth]=useState(''),[view,setView]=useChartView('competition');
  const current=teams.find(t=>t.id===teamId)??teams.find(t=>t.own)??teams[0],finalOnly=!!data?.finalOnly||(finished&&c.end>=today);
  const bars=view==='bars'&&!finalOnly,limit=c.end<today?c.end:today,page=dailyWindow(c.start,limit,month||picked?.slice(0,7)||'');
  const dayLookup=new Map(data?.daily?.map(row=>[row.day,row.values])),selectDay=(day:string)=>{pick(day);setMonth(day.slice(0,7))};
  const points=future?sampleDates(c.start,c.end,10).map(day=>({day,values:{} as Record<string,number|null>})):
    finalOnly?[{day:c.end,values:Object.fromEntries(rows.map(r=>[r.id,r.value]))}]:bars?(data?.daily?page.dates.map(day=>({day,values:dayLookup.get(day)??{}})):[]):data?.trend??[];
  const idx=picked?points.reduce((last,d,j)=>d.day<=picked?j:last,-1):-1,i=idx>=0?idx:points.length-1,p=points[i];
  const read=(v:Record<string,number|null>,id:string)=>v[id]??(metric==='pace'?null:0);
  const single=bars&&teams.length>4;
  const lines=teams.map((t,n)=>({id:t.id,name:t.name,color:lineColors[n%lineColors.length],values:points.map(d=>future?null:read(d.values,t.id))})).filter(t=>!single||t.id===current?.id);
  const max=niceCeiling(lines.reduce((a,s)=>s.values.reduce<number>((m,v)=>Math.max(m,v??0),a),0)),dates=points.map(d=>d.day);
  const detail=p?short(p.day)+' · '+teams.map(t=>t.name+' '+chartValue(metric,read(p.values,t.id))).join(', '):'';
  return <div className="race-analytics">
    <figure className="race-cumulative" aria-label={bars?tr('Результаты команд по дням'):tr('Накопительный график команд')}>
      <figcaption><span><ChartNoAxesCombined size={15}/>{finalOnly?tr('Итог на финише'):bars?tr('По дням'):metric==='pace'?tr('Средний темп с начала'):c.aggregation==='sum'?tr('Нарастающим итогом'):tr('Средний результат с начала')} <small>· {unit[metric]}</small></span>
        <div className="race-view-tools">{bars&&page.paged&&!future&&<input type="month" aria-label={tr('Месяц столбчатой диаграммы')} min={c.start.slice(0,7)} max={limit.slice(0,7)} value={page.month} onChange={e=>{const value=e.target.value;if(value&&value>=c.start.slice(0,7)&&value<=limit.slice(0,7))selectDay(dailyWindow(c.start,limit,value).dates.at(-1)!)}}/>}
        {!finalOnly&&<ChartViewSwitch value={view} onChange={setView} label={tr('Вид графика соревнования')}/>}</div>
      </figcaption>
      {p?<><div className="cum-body"><div className="cum-axis" aria-hidden="true"><span>{max?axis(metric,max):''}</span><span>{max?axis(metric,max/2):''}</span><span>0</span></div>
        <div className="team-lines-wrap">{future&&<span className="line-prestart">{bars?tr('Столбики появятся после старта'):tr('Линии появятся после старта')}</span>}<TimeSeriesPlot view={bars?'bars':'line'} dates={dates} lines={lines} max={max} selected={i} focusLine={current?.id} label={tr('Дата на графике команд')} description={detail} onSelect={future?undefined:j=>selectDay(dates[j])}/></div>
      </div><div className="cum-dates" aria-hidden="true"><span>{short(dates[0])}</span>{dates.length>4&&<span>{short(dates[Math.floor((dates.length-1)/2)])}</span>}{dates.length>1&&<span>{short(dates[dates.length-1])}</span>}</div>
        <div className="cum-readout" aria-live="polite"><b>{future?(phase==='pending'?tr('Ожидаем команды'):tr('Старт ')+short(c.start)):finalOnly?tr('На финише'):(bars?tr('За '):tr('На '))+short(p.day)}</b>{!future&&!finalOnly&&points.length>1&&<small>{single?tr('Столбики выбранной команды'):tr('Выбери дату на графике')}</small>}</div>
      </>:<p className="cum-status" role="status">{error?tr('Не удалось загрузить график.'):phase==='cancelled'?tr('Соревнование отменено.'):bars&&data&&!data.daily?tr('Дневной разбивки пока нет.'):tr('Загружаем результаты по датам…')}</p>}
      {teams.length>0&&<div role="group" className="cum-legend" aria-label={tr('Команда для просмотра вклада')}>{teams.map((t,n)=><button type="button" key={t.id} aria-pressed={t.id===current?.id} onClick={()=>chooseTeam(t.id)}>
        <i aria-hidden="true" style={{borderColor:lineColors[n%lineColors.length],borderTopStyle:n%3===0?'solid':n%3===1?'dashed':'dotted'}}/>
        <span>{t.name}{t.own&&<small><Check size={10}/>{tr('твоя команда')}</small>}</span><b>{p?chartValue(metric,read(p.values,t.id)):'—'}</b></button>)}</div>}
      {metric==='pace'&&<small className="cum-note">{bars?tr('Средний темп за день.'):tr('Средний темп к выбранной дате.')}{tr(' Чем меньше, тем быстрее.')}</small>}
    </figure>
    {current&&phase!=='cancelled'&&<TeamContributions c={c} team={current} day={p?.day} rows={rows} future={future} finalOnly={finalOnly} oneDay={bars} refresh={data?.trend}/>}
  </div>;
}
