import { useMemo, useState } from 'react';
import { ArrowRight, ArrowUpRight, Flag, MapPinPlus, Trophy, Watch } from 'lucide-react';
import { Modal, RouteMap } from './components';
import { createSeed } from './data/seed';
import { numberRu, todayInMoscow } from './domain/analytics';
import { demoTeamAnalytics } from './domain/contest-board';
import { contestForecast } from './domain/contest-forecast';
import { language, tr } from './domain/i18n';
import { competitionRows } from './screens/Community';
import { lineColors, TimeSeriesPlot } from './TimeSeriesPlot';
import { useApp } from './store';
import { providers } from './CloudSources';
import { SourcePicker, sourceName, type Source } from './WatchSources';

function demoLink(view: 'map' | 'competitions') {
  return new URL('?demo=1&lang=' + language + '&view=' + view, document.baseURI).href;
}

// Use the same example as the demo without reading a runner's stored data.
function sampleRace(day: string) {
  const state = createSeed(day);
  const race = state.competitions.find(c => c.id === 'comp-east-west')!;
  const rows = competitionRows(race, state, day);
  const { trend } = demoTeamAnalytics(race, rows, state.trainings, day);
  const { table, canProject } = contestForecast(race, rows, day);
  const dates = trend.map(p => p.day);
  if (canProject) dates.push(race.end);
  const lines = table.map((r, i) => ({
    id: r.id, name: r.name, color: lineColors[i],
    values: [...trend.map(p => p.values[r.id]), ...(canProject ? [r.finish] : [])],
  }));
  return { title: race.title, table, lines, dates, canProject, max: Math.max(...table.map(r => r.finish ?? 0)) };
}

function ChallengePreview() {
  const today = todayInMoscow();
  const { title, table, lines, dates, canProject, max } = useMemo(() => sampleRace(today), [language, today]);
  const caption = canProject ? tr('Пунктир — прогноз') : tr('Итоги соревнования');
  const km = (value: number | null) => value == null ? '—' : numberRu(value / 1000) + tr(' км');
  return <a className="race-preview" href={demoLink('competitions')}>
    <div className="preview-kicker">
      <Trophy size={17} aria-hidden/>{tr('Командные соревнования')}
      <span>{tr('Демо')} <ArrowUpRight size={15} aria-hidden/></span>
    </div>
    <div className="preview-heading">{title}</div>
    <div className="preview-results">
      <div className="preview-legend">
        {table.map((r, i) => <div key={r.id}>
          <span><i style={{ background: lines[i].color }}/>{r.name}</span>
          <b>{km(r.value)}</b>
        </div>)}
      </div>
      <div className="preview-plot">
        <TimeSeriesPlot projectFinish={canProject} dates={dates} lines={lines} max={max}
          selected={dates.length - 1} label={caption} description={title}/>
        <small>{caption}</small>
      </div>
    </div>
    <div className="preview-action">{canProject ? tr('Открыть зачёт и прогноз') : tr('Итоги соревнования')}<ArrowRight size={17} aria-hidden/></div>
  </a>;
}

function guideText(source: Source) {
  switch (source) {
    case 'coros':
      return tr('Синхронизируй часы с COROS. После входа разреши доступ и выбери период. В журнал попадут дистанция и время, на карту — записанный GPS-трек.');
    case 'health-connect':
      return tr('На Android разреши приложению часов записывать тренировки в Health Connect, а установленному MasterRunning — читать их. Оба приложения должны быть в одном профиле.');
    case 'apple-health':
      return tr('Подключи Apple Watch через бесплатное приложение Health Data Export на iPhone. После настройки тренировки автоматически попадут в MasterRunning.');
    case 'strava':
      return tr('При доступном подключении Strava дистанцию и маршрут видишь только ты. Эти данные не участвуют в командном зачёте.');
    case 'suunto':
    case 'polar':
      return tr('После входа проверь доступность подключения. Можно также перенести пробежку из файла.');
    case 'huawei':
    case 'amazfit':
      return tr('Связь через Strava зависит от региона и настроек аккаунта. Для импорта из файла подойдут FIT, GPX или TCX.');
  }
}

type Connect = (source: Source) => void;
function WatchGuide({ close, connect }: {close: () => void; connect?: Connect}) {
  const [source, choose] = useState<Source>('coros');
  const canSignIn = !!document.querySelector('meta[name="virgin42-api"]');
  const link = new URL('?lang=' + language + '&connections=' + source, document.baseURI);
  return <Modal title={tr('Часы и приложения')} onClose={close}>
    <div className="watch-guide">
      <SourcePicker value={source} choose={choose}/>
      <div aria-live="polite" className="watch-description">
        <h3><Watch size={20} aria-hidden/>{sourceName(source)}</h3>
        <p>{guideText(source)}</p>
        {source !== 'health-connect' && source !== 'apple-health' && <div>
          <strong>{tr('Из файла')}</strong>
          <p>{tr(providers[source][1])}</p>
        </div>}
      </div>
      {connect ? <button type="button" className="button button-primary"
        onClick={() => {close(); connect(source);}}>{tr('Перейти ко входу')}<ArrowRight size={17} aria-hidden/></button>
        : canSignIn ? <a className="button button-primary" href={link.href}>{tr('Перейти ко входу')}<ArrowRight size={17} aria-hidden/></a>
        : <p className="muted small">{tr('В демо можно изучить способы импорта. Для подключения нужен аккаунт MasterRunning.')}</p>}
    </div>
  </Modal>;
}

export function RunHighlights({ connect }: {connect?: Connect}) {
  const [guide, setGuide] = useState(false);
  return <section className="run-highlights" aria-label={tr('Возможности MasterRunning')}>
    <ChallengePreview/>
    <a className="preview-tile" href={demoLink('map')}>
      <div className="preview-pin" aria-hidden="true">
        <RouteMap height="100%" showTrack={false}><Flag size={25}/></RouteMap>
      </div>
      <div><strong>{tr('Совместные пробежки')}</strong>
        <small>{tr('Отметь старт на карте, задай темп и позови команду.')}</small></div>
      <ArrowUpRight size={18} aria-hidden/>
    </a>
    <button className="preview-tile" type="button" onClick={() => setGuide(true)} aria-haspopup="dialog">
      <span className="preview-watch" aria-hidden="true"><Watch size={32}/></span>
      <span><strong>{tr('Синхронизация с COROS')}</strong>
        <small>Health Connect · Apple Health<span> · FIT · GPX · TCX</span></small></span>
      <ArrowUpRight size={18} aria-hidden/>
    </button>
    {guide && <WatchGuide close={() => setGuide(false)} connect={connect}/>}
  </section>;
}

export function ClubActions() {
  const { navigate, open, account } = useApp();
  const [guide, setGuide] = useState(false);
  return <nav className="club-actions" aria-label={tr('Быстрые действия')}>
    <button type="button" onClick={() => navigate('competitions')}>
      <Trophy aria-hidden size={19}/><span>{tr('Соревнования')}<small>{tr('Зачёт и прогноз')}</small></span>
    </button>
    <button type="button" onClick={() => navigate('map', 'pick-start')}>
      <MapPinPlus aria-hidden size={19}/><span>{account ? tr('Старт на карте') : tr('Забеги на карте')}
        <small>{account ? tr('Позвать на пробежку') : tr('Совместные пробежки')}</small></span>
    </button>
    <button type="button" aria-haspopup="dialog" onClick={() => account ? open({type: 'import'}) : setGuide(true)}>
      <Watch aria-hidden size={19}/><span>{tr('Часы и приложения')}<small>{tr('COROS и другие источники')}</small></span>
    </button>
    {guide && <WatchGuide close={() => setGuide(false)}/>}
  </nav>;
}
