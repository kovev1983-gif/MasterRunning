import { tr } from '../domain/i18n.ts';
import {ParticipationDeck} from '../ParticipationDeck';
import {DistancePeriodBrowser} from '../DistancePeriodBrowser';
import {distancePeriod,shiftDistancePeriod} from '../domain/distance-period';
import {useCachedStrava,openPrivateWorkout} from '../private-strava';
import {HomeEventTiles} from '../HomeEventTiles';
import { ClubActions } from '../RunHighlights';
import {OnlineRaceShortcuts} from '../OnlineRaceRoom';
import {HomeCompetitions} from '../HomeCompetitions';
import {HomeRaceSpotlight} from '../HomeRaceSpotlight';
import {ChartViewSwitch,useChartView} from '../ChartViewSwitch';
import {PersonalDistanceChart} from '../PersonalDistanceChart';
import {
  ArrowDownRight,
  ArrowUpRight,
  ChevronRight,
  Clock3,
  Footprints,
  Plus,
  Route,
  Target,
  Timer,
  TrendingUp,
  Watch,
} from 'lucide-react';
import { useState } from 'react';
import { Avatar, Empty, GoalCard, SectionTitle, Segmented } from '../components';
import {
  bounds,
  displayDate,
  durationLabel,
  inRange,
  metricLabels,
  numberRu,
  paceLabel,
  SELF_ID,
  totals,
  valueLabel,
} from '../domain/analytics';
import type { Period, Training } from '../domain/types';
import { useApp } from '../store';
import { GroupActivityPanel } from '../GroupActivityPanel';

function TrainingRow({
  training,
  today,
  onClick,
}: {
  training: Training;
  today: string;
  onClick: () => void;
}) {
  return (
    <button type="button" className="training-row card" onClick={onClick}>
      <span className="training-icon">
        <Footprints size={20} />
      </span>
      <span className="training-row-main">
        <strong>
          {training.date === today
            ? tr('Сегодня')
            : displayDate(training.date, { day: 'numeric', month: 'long' })}
        </strong>
        {(training.note || training.eventId) && (
          <span className="muted small">
            {training.note}
            {training.eventId ? (training.note ? tr(' · с командой') : tr('С командой')) : ''}
          </span>
        )}
        <span className="training-row-metrics">
          {training.durationSec === null ? tr('Без времени') : durationLabel(training.durationSec)}
          {training.durationSec !== null && (
            <>
              <i />
              {paceLabel(totals([training]).pace)}{tr(' /км')}
            </>
          )}
        </span>
      </span>
      <span className="training-distance">
        <strong>{numberRu(training.distanceM / 1000, 3)}</strong>
        <span>{tr('км')}</span>
      </span>
      <ChevronRight size={16} />
    </button>
  );
}

export function Dashboard() {
  const {
    state,
    today,
    navigate,
    open,
    account,
    rankingPeriod: period,
    setRankingPeriod: setPeriod,
  } = useApp();
  const [chartView,setChartView]=useChartView('distance');
  const own = state.trainings.filter((t) => t.userId === SELF_ID);
  const [anchor,setAnchor]=useState<string|null>(null);
  const {boardRuns}=useCachedStrava();
  const {current,days,label,isCurrent,trend,previousDates}=distancePeriod(period,anchor??today,today,[...own,...boardRuns]);
  const recent = [...own,...boardRuns]
    .slice()
    .reverse()
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 3);
  return (
    <div className="page home-page">
      <header className="page-title overview-title">
        <h1>{tr('Обзор')}</h1>
      </header>
      {account&&<OnlineRaceShortcuts/>}
      <ClubActions/>
      <div className="overview-grid">
        <ParticipationDeck>
          <div className="board-top">
            <h2>
              <Route size={18} />
              {tr('Дистанция')}
            </h2>
            <div className="board-controls"><ChartViewSwitch value={chartView} onChange={setChartView} label={tr('Вид личного графика')}/><Segmented
              value={period}
              onChange={setPeriod}
              label={tr('Период прогресса')}
              options={[
                { value: 'week', label: tr('Неделя') },
                { value: 'month', label: tr('Месяц') },
              ]}
            /></div>
          </div>
          <DistancePeriodBrowser period={period} label={label} current={isCurrent}
            step={d=>setAnchor(a=>shiftDistancePeriod(period,a??today,d))} reset={()=>setAnchor(null)} summary={
            <div className="board-result">
              <div className="distance-main">
                <strong>{numberRu(current.distance / 1000)}</strong>
                <span>{tr('км')}</span>
              </div>
              {trend !== null && (
                <div className="distance-comparison">
                  <span className={trend < 0 ? 'trend-negative' : ''}>
                    {trend < 0 ? <ArrowDownRight size={14} /> : <ArrowUpRight size={14} />}
                    {trend > 0 ? '+' : ''}
                    {numberRu(trend, 0)}%
                  </span>
                  <small title={tr('Сравнение с соответствующими днями прошлого периода')}>
                    {tr('к ')}{previousDates}
                  </small>
                </div>
              )}
            </div>}>
            <PersonalDistanceChart key={days[0]?.date} days={days} today={today} weekly={period === 'week'} view={chartView}/>
          </DistancePeriodBrowser>
          <dl className="board-stats">
            <div>
              <dt>
                <Clock3 size={14} />
                {tr('Время')}
              </dt>
              <dd>{current.timedRuns ? durationLabel(current.duration) : '—'}</dd>
            </div>
            <div>
              <dt>
                <Timer size={14} />
                {tr('Темп')}
              </dt>
              <dd>
                {paceLabel(current.pace)}
                {current.pace !== null && <small>{tr(' /км')}</small>}
              </dd>
            </div>
            <div>
              <dt>
                <Footprints size={14} />
                {tr('Пробежки')}
              </dt>
              <dd>{current.runs}</dd>
            </div>
          </dl>
        </ParticipationDeck>
        <HomeRaceSpotlight/>
        <GroupActivityPanel/>
        <HomeCompetitions/>
        <section className="overview-goals">
          <SectionTitle action={tr('Все цели')} onAction={() => navigate('goals')}>
            {tr('Мои цели')}
          </SectionTitle>
          <div className="home-goal-list">
            {state.goals.slice(0, 2).map((goal) => (
              <GoalCard
                key={goal.id}
                goal={goal}
                trainings={own}
                today={today}
                compact
                onClick={() => open({ type: 'goal', id: goal.id })}
              />
            ))}
          </div>
          {!state.goals.length && (
            <button type="button" className="card add-card" onClick={() => open({ type: 'goal' })}>
              <Target size={18} />
              {tr('Поставить цель')}
              <Plus size={17} />
            </button>
          )}
        </section>
        <HomeEventTiles/>
        <section className="overview-recent">
          <SectionTitle action={tr('Журнал')} onAction={() => navigate('trainings')}>
            {tr('Последние пробежки')}
          </SectionTitle>
          {recent.length ? (
            <div className="recent-list">
              {recent.map((t) => (
                <TrainingRow
                  key={t.id}
                  training={t}
                  today={today}
                  onClick={() => boardRuns.includes(t)?openPrivateWorkout(t,()=>navigate('map')):open({ type: 'training', id: t.id })}
                />
              ))}
            </div>
          ) : (
            <Empty title={tr('Пробежек пока нет')}>
              {tr('Первую пробежку можно добавить через «+» вверху.')}
            </Empty>
          )}
        </section>

      </div>
    </div>
  );
}

export function Trainings() {
  const { state, today, open, account, navigate } = useApp();
  const [period, setPeriod] = useState<Period | 'all'>('month');
  const {boardRuns}=useCachedStrava();
  const own = [...state.trainings.filter((t) => t.userId === SELF_ID),...boardRuns];
  const range = period === 'all' ? null : bounds(period, today);
  const rows = (range ? inRange(own, range.start, today) : own)
    .reverse()
    .sort((a, b) => b.date.localeCompare(a.date));
  const data = totals(rows);
  return (
    <div className="page">
      <div className="page-title">
        <div>
          <h1>{tr('Тренировки')}</h1><button className="text-button" onClick={()=>navigate('progress')}>{tr('Мой прогресс →')}</button>
        </div>
        <div className="row-actions">
          {account && (
            <button
              type="button"
              className="icon-button"
              aria-label={tr('Импорт с часов')}
              onClick={() => open({ type: 'import' })}
            >
              <Watch size={21} />
            </button>
          )}
        </div>
      </div>
      <Segmented
        value={period}
        onChange={setPeriod}
        label={tr('Период тренировок')}
        options={[
          { value: 'week', label: tr('Неделя') },
          { value: 'month', label: tr('Месяц') },
          { value: 'all', label: tr('Всё время') },
        ]}
      />
      <div className="training-total">
        <div>
          <strong>{numberRu(data.distance / 1000)}</strong>
          <span>{tr(' километров')}</span>
        </div>
        <p className="muted">
          {valueLabel('runs', data.runs)} · {durationLabel(data.duration)}
        </p>
      </div>
      {rows.length ? (
        <div className="training-list">
          {rows.map((training) => (
            <TrainingRow
              key={training.id}
              training={training}
              today={today}
              onClick={() => boardRuns.includes(training)?openPrivateWorkout(training,()=>navigate('map')):open({ type: 'training', id: training.id })}
            />
          ))}
        </div>
      ) : (
        <Empty title={tr('За этот период пробежек нет')}>
          {tr('Записать пробежку можно через «+» вверху.')}
        </Empty>
      )}
      {rows.some((t) => t.durationSec === null) && (
        <p className="muted small note">
          {tr('Пробежки без времени учитываются в дистанции и количестве. Темп считается только по пробежкам с длительностью.')}
        </p>
      )}
    </div>
  );
}

export function Goals() {
  const { state, today, open } = useApp();
  const own = state.trainings.filter((t) => t.userId === SELF_ID);
  return (
    <div className="page">
      <div className="page-title">
        <div>
          <h1>{tr('Мои цели')}</h1>
        </div>
        <button
          type="button"
          className="icon-button filled"
          aria-label={tr('Добавить цель')}
          onClick={() => open({ type: 'goal' })}
        >
          <Plus size={22} />
        </button>
      </div>
      <div className="goals-list">
        {state.goals.map((goal) => (
          <GoalCard
            key={goal.id}
            goal={goal}
            trainings={own}
            today={today}
            onClick={() => open({ type: 'goal', id: goal.id })}
          />
        ))}
      </div>
      {!state.goals.length && (
        <Empty
          icon={<Target size={28} />}
          title={tr('К чему бежим?')}
          action={tr('Поставить цель')}
          onAction={() => open({ type: 'goal' })}
        >
          {tr('Километры, время или регулярность — выбираешь ты.')}
        </Empty>
      )}
      <div className="info-card">
        <TrendingUp size={20} />
        <div>
          <strong>{tr('Как считается прогноз')}</strong>
          <p>
            {tr('Продлеваем твой средний результат за прошедшие календарные дни до конца периода. Это ориентир, а не план нагрузки.')}
          </p>
        </div>
      </div>
      <div className="goal-legend">
        <span>
          <i className="dot sage" />
          {tr('Опережаешь')}
        </span>
        <span>
          <i className="dot yellow" />
          {tr('По плану')}
        </span>
        <span>
          <i className="dot peach" />
          {tr('Отстаёшь')}
        </span>
      </div>
    </div>
  );
}

export function RunnerProfile({ userId = SELF_ID }: { userId?: string }) {
  const { state, open } = useApp();
  const user = state.users.find((u) => u.id === userId)!;
  const own = state.trainings.filter((t) => t.userId === userId);
  return (
    <div className="profile-mini">
      <Avatar user={user} size="large" />
      <h2>{user.name}</h2>
      <p className="muted">
        {user.city} · {metricLabels.distance.toLowerCase()}{' '}
        {valueLabel('distance', totals(own).distance)}
      </p>
      {userId !== SELF_ID && (
        <button
          type="button"
          className="button button-primary"
          onClick={() => open({ type: 'gift', recipientId: userId })}
        >
          {tr('Поздравить подарком')}
        </button>
      )}
    </div>
  );
}
