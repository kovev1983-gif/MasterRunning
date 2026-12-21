import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, ChevronLeft, ChevronRight, LockKeyhole, TrendingUp, Trophy } from 'lucide-react';
import { api } from './account';
import { Badge } from './ContestArt';
import { ChartViewSwitch, type ChartView } from './ChartViewSwitch';
import { useApp } from './store';
import { TeamContributions } from './TeamContributions';
import { TimeSeriesPlot, lineColors } from './TimeSeriesPlot';
import { addDays, contestMetricLabels, dateValue, DAY_MS, displayDate, numberRu, SELF_ID, valueLabel } from './domain/analytics';
import { demoTeamAnalytics, isTeamRace, type TeamAnalytics } from './domain/contest-board';
import { contestForecast } from './domain/contest-forecast';
import { VictoryScenario } from './VictoryScenario';
import { phaseTitle } from './domain/contest-lifecycle';
import { dailyWindow, niceCeiling } from './domain/cumulative';
import { tr } from './domain/i18n';
import type { Competition, Standing } from './domain/types';

type Forecast = ReturnType<typeof contestForecast>;
type Row = Forecast['table'][number];

export function ContestExplorer({ items, getRows }: {
  items: Competition[];
  getRows: (item: Competition) => Standing[];
}) {
  const { state, contestView, setContestView } = useApp();
  const strip = useRef<HTMLDivElement>(null);
  const touch = useRef<{x: number; y: number} | null>(null);
  const index = Math.max(0, items.findIndex(c => c.id === contestView.selectedId));
  const c = items[index];
  function select(next: number, focus = false) {
    if (items[next]) {
      setContestView(v => ({...v, selectedId: items[next].id}));
      if (focus) strip.current?.querySelectorAll('button')[next]?.focus({preventScroll: true});
    }
  }
  useEffect(() => {
    const el = strip.current;
    const tile = el?.querySelector<HTMLButtonElement>('button[aria-pressed=true]');
    if (!el || !tile) return;
    const delta = tile.getBoundingClientRect().left - el.getBoundingClientRect().left
      - (el.clientWidth - tile.offsetWidth) / 2;
    el.scrollBy({left: delta, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'});
  }, [c.id]);
  useEffect(() => {
    const el = strip.current;
    if (!el) return;
    function wheel(e: WheelEvent) {
      if (!el || e.ctrlKey || e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      const max = el.scrollWidth - el.clientWidth;
      if (max <= 1 || (e.deltaY < 0 ? el.scrollLeft <= 1 : el.scrollLeft >= max - 1)) return;
      e.preventDefault();
      el.scrollLeft += e.deltaY * (e.deltaMode === 1 ? 16 : 1);
    }
    el.addEventListener('wheel', wheel, {passive: false});
    return () => el.removeEventListener('wheel', wheel);
  }, []);
  return <div className="challenge-explorer">
    <div className="challenge-picker">
      {items.length > 1 && <button type="button" className="challenge-step" disabled={!index}
        aria-label={tr('Предыдущий зачёт')} onClick={() => select(index-1)}><ChevronLeft size={20}/></button>}
      <div className="challenge-strip" ref={strip} role="group" aria-label={tr('Выбор зачёта')}
        onTouchStart={e => {const t = e.touches[0]; touch.current = e.touches.length === 1 ? {x:t.clientX, y:t.clientY} : null;}}
        onTouchCancel={() => {touch.current=null;}}
        onTouchEnd={e => {
          const t = e.changedTouches[0], start = touch.current;
          touch.current = null;
          if (!start) return;
          const dx = t.clientX-start.x;
          if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(t.clientY-start.y)*1.5) select(index+(dx < 0 ? 1 : -1));
        }}>
        {items.map((item, i) => {
          const group = item.groupName ?? state.groups.find(g=>g.id===item.groupId)?.name;
          return <button type="button" key={item.id} aria-pressed={index===i} onClick={() => select(i)}
            onKeyDown={e => {
              if (!['ArrowRight','ArrowLeft','Home','End'].includes(e.key)) return;
              e.preventDefault();
              select(e.key === 'Home' ? 0 : e.key === 'End' ? items.length-1 : i+(e.key==='ArrowRight'?1:-1),true);
            }}>
            <Badge badge={item.badge} cid={item.id}/>
            <span><small>{item.private && <LockKeyhole size={10}/>}{group}</small>
              <strong title={item.title}>{item.title}</strong>
              <small>{displayDate(item.start)} – {displayDate(item.end)}</small></span>
          </button>;
        })}
      </div>
      {items.length > 1 && <button type="button" className="challenge-step" disabled={index===items.length-1}
        aria-label={tr('Следующий зачёт')} onClick={() => select(index+1)}><ChevronRight size={20}/></button>}
    </div>
    <ContestReport key={c.id} c={c} rows={getRows(c)}/>
  </div>;
}

function score(c: Competition, value: number|null) {
  if (value == null) return '—';
  if (c.metric === 'duration' && value < 60) return numberRu(value) + tr(' с');
  return valueLabel(c.metric, value, c.metric !== 'runs');
}
function average(c: Competition, value: number|null) {
  if (value == null) return '—';
  if (c.metric === 'participation') return numberRu(value,2)+' '+tr('п.п.');
  if (c.metric === 'distance') return numberRu(value/1000,2)+tr(' км');
  if (c.metric === 'runs') return numberRu(value,2);
  return score(c,value);
}

function ContestReport({ c, rows }: {c: Competition; rows: Standing[]}) {
  const { open, today, account, state } = useApp();
  const report=contestForecast(c,rows,today);
  const {phase,active,completed,table,canProject,hasScores}=report;
  const [focus, setFocus]=useState('');
  const [refresh, retry]=useState(0);
  const [remote, receive]=useState<{data?:TeamAnalytics;error?:boolean}>({});
  const viewer = account?.snapshot.viewer.id;
  const ready = active || completed;
  const stamp = JSON.stringify(rows.map(r=>[r.id,r.value,r.active]));
  useEffect(()=>{
    if (!viewer || !ready) return;
    let live=true;
    const take=()=>api<TeamAnalytics>('contest-board/'+encodeURIComponent(c.id))
      .then(data=>{if(live)receive({data})}).catch(()=>{if(live)receive({error:true})});
    void take();
    const timer=setInterval(()=>{if(!document.hidden)void take()},60000);
    return ()=>{live=false;clearInterval(timer)};
  },[viewer,c.id,ready,phase,today,stamp,refresh]);
  const data=account ? remote.data : ready ? demoTeamAnalytics(c,rows,state.trainings,today) : undefined;
  const mine=table.find(r=>r.memberIds.includes(SELF_ID));
  const target=table.find(r=>r.id===focus)??mine??table[0];
  const teams=isTeamRace(c);
  const selected = table.filter((r,i)=>i<3 || r===target || r===mine);
  const detail = ()=>open({type:'competition-detail',id:c.id});
  const end = completed?c.end:today;
  return <article className="challenge-report" aria-label={c.title}>
    <section className="challenge-chart">
      <header>
        <div>
          <small>{phaseTitle[phase]} · {displayDate(c.start)} – {displayDate(c.end,{day:'numeric',month:'short',year:'numeric'})}</small>
          <h2>{c.title}</h2>
        </div>
        <button type="button" className="challenge-details" onClick={detail}>{tr('Подробности и участие')}<ArrowUpRight size={16}/></button>
      </header>
      {!ready ? <p className="forecast-placeholder">{c.cancelled ? tr('Соревнование отменено.') :
        phase==='pending'?tr('Ждём вторую команду'):tr('Прогноз доступен после старта.')}</p> :
        !hasScores ? <p className="forecast-placeholder">{tr('Ещё нет зачётных пробежек.')}</p> :
        remote.error ? <p className="forecast-placeholder">{tr('Не удалось загрузить график.')} <button type="button" onClick={()=>retry(n=>n+1)}>{tr('Обновить график')}</button></p> :
        !data ? <p role="status" className="forecast-placeholder">{tr('Загрузка графика…')}</p> :
        <ForecastGraph c={c} selected={selected} focus={target.id} change={setFocus} data={data} end={end} project={canProject}/>}
    </section>
    {ready && <>
      {hasScores && <Outcome c={c} report={report}/>}
      {target && <VictoryScenario key={c.id+':'+target.id} c={c} report={report} teamId={target.id}/>}
      {table.length > 0 && <section className="card forecast-ranking">
        <header><h3>{completed ? tr('Итоговый рейтинг') : canProject ? tr('Рейтинг и прогноз') : tr('Текущий рейтинг')}</h3>
          <small>{teams ? tr('Выбери команду для сравнения') : tr('Выбери участника для сравнения')}</small>
        </header>
        <div className="forecast-table" data-project={canProject} data-pace={c.metric==='pace'}>
          <div className="forecast-labels">
            <span>{teams ? tr('Команда') : tr('Участник')}</span>
            <span>{completed ? tr('Итог') : tr('Сейчас')}</span>
            {canProject && c.metric!=='pace' && <span>{tr('Среднее за день')}</span>}
            {canProject && <span>{tr('Прогноз')}</span>}
          </div>
          {table.map(r=><button type="button" key={r.id} aria-pressed={r===target} onClick={()=>setFocus(r.id)}>
            <span><b>{r.value==null?'—':r.rank}</b><span>{r.name}
              {r===mine&&<small>{teams?tr('Моя команда'):tr('ты')}</small>}</span></span>
            <span>{score(c,r.value)}</span>
            {canProject && c.metric!=='pace' && <span>{average(c,r.daily)}</span>}
            {canProject && <strong>{score(c,r.finish)}{c.challengeMode==='first'&&r.targetDate&&<small>{displayDate(r.targetDate)}</small>}</strong>}
          </button>)}
        </div>
      </section>}
      {teams && target && data && <div className="forecast-drivers">
        <TeamContributions c={c} team={target} day={end} rows={rows} future={false} finalOnly={data.finalOnly} oneDay={false} refresh={data.trend}/>
      </div>}
    </>}
  </article>;
}

function ForecastGraph({c,selected,focus,change,data,end,project}:{
  c: Competition; selected: Row[]; focus: string; change: (id:string)=>void;
  data: TeamAnalytics; end: string; project:boolean;
}) {
  const [view,switchView] = useState<ChartView>('line');
  const [picked, pick] = useState('');
  const [month, setMonth] = useState('');
  const page = dailyWindow(c.start,end,month);
  const daily = new Map(data.daily?.map(p=>[p.day,p.values]));
  const bars = view==='bars' && !!data.daily && !data.finalOnly && !!data.trend.length;
  const projected = project && !bars;
  const points = data.trend.filter(p=>p.day<end);
  const dates = bars ? page.dates : [...points.map(p=>p.day), end, ...(projected?[c.end]:[])];
  const calendarSpan = Math.round((+dateValue(dates.at(-1)!) - +dateValue(dates[0])) / DAY_MS);
  const middleDate = addDays(dates[0],Math.floor(calendarSpan / 2));
  const current = picked && dates.includes(picked) ? dates.indexOf(picked) : dates.indexOf(end) >= 0 ? dates.indexOf(end) : dates.length-1;
  const forecastDay = projected && current===dates.length-1;
  const lines=selected.map((r,i)=>{
    const visible=data.trend.some(p=>Object.hasOwn(p.values,r.id));
    const values=bars ? dates.map(day => visible ? daily.get(day)?.[r.id] ?? (c.metric==='pace'?null:0) : null)
      : [...points.map(p=>p.values[r.id]??null),r.value,...(projected?[r.finish]:[])];
    return {id:r.id,name:r.name,color:lineColors[i%lineColors.length],values,visible};
  });
  const maximum=niceCeiling(lines.reduce((a,line)=>Math.max(a,...line.values.map(v=>v??0)),0));
  const readout=(forecastDay?tr('Прогноз на')+' ':'')+displayDate(dates[current]);
  const label=readout+' · '+lines.map(l=>l.name+' '+score(c,l.values[current])).join(', ');
  const method = c.aggregation==='avg_active'?tr('На активного'):c.aggregation==='avg_participant'?tr('На участника'):null;
  return <>
    <div className="forecast-chart-tools">
      <span>{contestMetricLabels[c.metric]}{method ? ' · '+method : ''}</span>
      {bars&&page.paged&&<input type="month" aria-label={tr('Месяц столбчатой диаграммы')} min={c.start.slice(0,7)} max={end.slice(0,7)}
        value={page.month} onChange={e=>{setMonth(e.target.value);pick('')}}/>}
      {data.daily && !data.finalOnly && data.trend.length>0 &&
        <ChartViewSwitch value={view} onChange={v=>{switchView(v);pick('')}} label={tr('Вид графика соревнования')}/>}
    </div>
    <div className="project-grid">
      <div className="project-scale" aria-hidden="true">{[maximum,maximum/2,0].map((n,i)=>
        <span key={i}>{n ? score(c,n) : '0'}</span>)}</div>
      <TimeSeriesPlot projectFinish={projected} dates={dates} lines={lines} max={maximum} selected={current}
        view={bars?'bars':'line'} focusLine={focus} label={tr('Дата результата')} description={label}
        onSelect={i=>pick(dates[i])}/>
      <div className="project-dates"><span>{displayDate(dates[0])}</span>
        {calendarSpan>=4&&<span>{displayDate(middleDate)}</span>}
        {dates.length>1&&<span>{displayDate(dates[dates.length-1])}</span>}</div>
    </div>
    <div className="project-caption"><b aria-live="polite">{readout}</b>
      {projected&&<span><i/>{tr('Пунктир — прогноз')}</span>}</div>
    <div className="project-legend" role="group" aria-label={tr('Сравнение на графике')}>
      {lines.map(l=><button key={l.id} type="button" aria-pressed={l.id===focus} onClick={()=>change(l.id)}>
        <i style={{background:l.color}}/><span>{l.name}</span><b>{score(c,l.values[current])}</b>
      </button>)}
    </div>
    {lines.some(l=>!l.visible)&&<small>{data.finalOnly?tr('Нет данных по датам. Показан доступный итог.'):tr('По дням доступны только открытые результаты.')}</small>}
  </>;
}

function Outcome({c,report:f}: {c:Competition;report:Forecast}) {
  const {winners,canProject,elapsed,duration,completed,reached,shared}=f;
  const first=c.challengeMode==='first';
  const official=completed||reached;
  const best=f.table.find(r=>winners.some(w=>w.id===r.id));
  const title=shared ? tr('Общая цель') : official ? (winners.length>1 ? tr('Победители') : tr('Победитель')) :
    !canProject ? tr('Сейчас лидирует') : first ? tr('Кто раньше достигнет цели') :
    winners.length>1 ? tr('Прогнозируемая ничья') : tr('Прогноз лидера');
  const due = c.challengeResult?.reached || shared?.targetDate || (first && best?.targetDate);
  const result = shared ? (reached?tr('Цель достигнута'):completed ? tr('Цель не достигнута') :
    due ? tr('По прогнозу цель будет достигнута') : tr('Цель пока недостижима при текущем темпе'))
    : winners.length ? winners.map(r=>r.name).join(' · ')
    : completed ? tr('Нет победителя') : tr('До конца соревнования цель пока никто не достигает.');
  const total=shared ? (reached ? c.challengeResult?.actual : shared.finish) : first && due ? c.target : best?.finish;
  return <section className="card challenge-outcome">
    <div className="outcome-heading">
      <div>
        <span>{official ? <Trophy size={17}/> : <TrendingUp size={17}/>}{title}</span>
        <strong>{result}</strong>
      </div>
      <div>
        {due&&<b>{displayDate(due)}</b>}
        {total!=null&&<strong>{score(c,total)}{shared && c.target ? ' / '+score(c,c.target) : ''}</strong>}
      </div>
    </div>
    <div className="outcome-track"><span style={{width:(elapsed/duration*100)+'%'}}/></div>
    <footer>
      <span>{tr('Пройдено дней')} <b>{elapsed} / {duration}</b></span>
      {canProject && <details><summary>{tr('Как считается прогноз')}</summary>
        <p>{c.metric==='pace'?tr('Для темпа сохраняем текущее среднее. Лучший результат — наименьшее время на километр.'):
          tr('Текущий результат делим на число дней с начала, включая сегодня, и умножаем на длительность соревнования. Дни отдыха тоже учитываются.')}
          {c.metric==='participation'&&' '+tr('Доля участников ограничена 100%.')}
          {elapsed<=2&&' '+tr('Первые дни дают менее точный прогноз.')}</p></details>}
    </footer>
  </section>;
}
