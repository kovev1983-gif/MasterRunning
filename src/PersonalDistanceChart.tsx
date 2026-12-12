import { tr } from './domain/i18n.ts';
import {useState} from 'react';
import {TimeSeriesPlot,lineColors} from './TimeSeriesPlot';
import type {ChartView} from './ChartViewSwitch';
import {displayDate,numberRu} from './domain/analytics';
import {chartValue,niceCeiling,personalCumulative} from './domain/cumulative';

export function PersonalDistanceChart({days,today,weekly,view}:{days:{date:string;value:number}[];today:string;weekly:boolean;view:ChartView}){
  const [picked,pick]=useState<string|null>(null),bars=view==='bars',series=personalCumulative(days,today);
  const dates=days.map(v=>v.date),values=series.map(v=>v.date>today?null:bars?v.daily:v.value),peak=niceCeiling(Math.max(0,...values.map(v=>v??0)));
  const mostRecent=dates.reduce((last,d,i)=>d<=today?i:last,0),selected=picked?dates.indexOf(picked):-1,i=selected<0?mostRecent:selected,day=dates[i];
  if(!day)return null;
  const fullDate=displayDate(day,{day:'numeric',month:'short'}),value=values[i],amount=value==null?tr('День ещё не наступил'):chartValue('distance',value);
  const readout=fullDate+' · '+(value==null?'':bars?tr('за день '):tr('с начала периода '))+amount;
  const labels=dates.map((d,i)=>weekly?[tr('пн'),tr('вт'),tr('ср'),tr('чт'),tr('пт'),tr('сб'),tr('вс')][i]:i===0||i===dates.length-1||((i+1)%7===0&&dates.length-i>3)?String(Number(d.slice(-2))):'');
  return <figure className={'personal-chart '+(bars?'daily-bars':'personal-lines')} aria-label={bars?tr('Личная дистанция по дням'):tr('Личная дистанция нарастающим итогом')}>
    <div className="personal-plot"><div className="personal-axis" aria-hidden="true"><span>{peak?numberRu(peak/1000,3):''}</span><span>{peak?numberRu(peak/2000,3):''}</span><span>0</span></div>
      <div className="personal-graph"><TimeSeriesPlot view={view} dates={dates} lines={[{id:'personal',name:tr('Дистанция'),color:lineColors[0],values}]} max={peak} selected={i} today={today}
        label={tr('Дата на личном графике')} description={readout} onSelect={j=>pick(dates[j])} area={!bars} barLabel={v=>numberRu(v/1000,2)} className={bars?'daily-bars-surface':'personal-line-surface'}/>
        <div className={'personal-ticks '+(bars?'ticks-bars':'ticks-lines')} aria-hidden="true">{labels.map((v,n)=>v&&<span key={dates[n]} className={dates[n]===today?'tick-today':dates[n]>today?'tick-future':''} style={{left:(bars?(n+.5)/dates.length:n/(dates.length-1||1))*100+'%'}}>{v}</span>)}</div>
      </div>
    </div>
    <figcaption><span>{bars?tr('Километры за день'):tr('Километры с начала периода')}</span><b aria-live="polite" aria-atomic="true">{fullDate} · {amount}</b></figcaption>
  </figure>;
}
