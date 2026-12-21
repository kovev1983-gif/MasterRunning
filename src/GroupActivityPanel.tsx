import { useId } from 'react';
import { ArrowRight, ChevronDown, ChevronLeft, ChevronRight, List, Trophy, Users } from 'lucide-react';
import { Avatar, Empty, SectionTitle } from './components';
import { displayDate, numberRu, SELF_ID, valueLabel } from './domain/analytics';
import { groupActivity } from './domain/group-activity';
import { language, tr } from './domain/i18n';
import { useApp } from './store';

type Activity = ReturnType<typeof groupActivity>;

function ParticipationGauge({ fraction, period }: { fraction: number; period: 'week' | 'month' }) {
  const id = useId();
  const degrees = -135 + 270 * fraction;
  const label = numberRu(100 * fraction) + '%';
  const path = 'M 32.02 147.98 A 82 82 0 1 1 147.98 147.98';
  return (
    <div className="activity-dial" role="img" aria-label={tr('Доля активных участников') + ' · ' + label}>
      <svg viewBox="0 0 180 158" aria-hidden="true">
        <defs>
          <linearGradient id={id} x1="0%" y1="90%" x2="60%" y2="5%">
            <stop stopColor="#65e9b0" />
            <stop offset="1" stopColor="#ddfa51" />
          </linearGradient>
        </defs>
        <g fill="none" strokeWidth="10" strokeLinecap="round">
          <path d={path} stroke="#b3c1ff" strokeOpacity=".23" />
          {fraction > 0 && <path d={path} pathLength="100" stroke={'url(#' + id + ')'}
            strokeDasharray={fraction * 100 + ' 100'} />}
        </g>
        {Array.from({length:55},(_,i) => <line key={i} x1="90" y1="19" x2="90"
          y2={i % 9 ? 22 : 26} stroke="#d9e1ff" strokeOpacity={i % 9 ? '.4' : '.85'}
          strokeWidth="1.35" transform={'rotate(' + (-135 + 5*i) + ' 90 90)'} />)}
        <circle cx="90" cy="8" r="5" transform={'rotate(' + degrees + ' 90 90)'}
          fill="#24368f" stroke={fraction ? '#ddfa51' : '#aabaff'} strokeWidth="3"/>
      </svg>
      <div>
        <strong>{numberRu(100 * fraction)}<small>%</small></strong>
        <span>{period === 'week' ? tr('За неделю') : tr('За месяц')}</span>
      </div>
    </div>
  );
}

function DistanceBars({ values, data, today }: {
  values: number[] | null; data: Activity; today: string;
}) {
  if (!values) return <span className="activity-missing" title={tr('Нет разбивки по дням')}
    aria-label={tr('Нет разбивки по дням')}>—</span>;
  const labels = data.bins.flatMap(({start,end}, i) => start > today ? [] : [
    displayDate(start) + (start === end || start === today ? '' : ' – ' + displayDate(end < today ? end : today))
      + ' · ' + valueLabel('distance', values[i]),
  ]);
  const peak = Math.max(...values);
  return (
    <span className="activity-spark" role="img" title={labels.join('\n')} aria-label={labels.join(', ')}>
      {values.map((v, i) => (
        <i key={data.bins[i].start} className={v ? (v === peak ? 'best' : '') :
          (data.bins[i].start > today ? 'future' : 'rest')}
          style={{ height: v && data.maximum ? Math.max(16, v * 100 / data.maximum) + '%' : '3px' }} />
      ))}
    </span>
  );
}

export function GroupActivityPanel() {
  const {state, account, today, groupId, setGroupId, rankingPeriod: period,
    setRankingPeriod, setGroupTab, navigate, open} = useApp();
  const groups = state.groups.filter(g => g.memberIds.includes(SELF_ID));
  const index = Math.max(0, groups.findIndex(g => g.id === groupId));
  const group = groups[index];
  if (!group) {
    return <section className="card activity-empty">
      <SectionTitle>{tr('Рейтинг группы')}</SectionTitle>
      <Empty title={tr('Нет группы')} action={tr('Создать группу')} onAction={() => open({type: 'group'})}>
        {tr('В группе можно сравнить результаты участников.')}
      </Empty>
    </section>;
  }
  const shift = (step: number) => setGroupId(groups[(index + step + groups.length) % groups.length].id);
  const data = groupActivity(group.memberIds, state.users, period, today, account?.snapshot.stats[period], state.trainings);
  const {size, active, runs, distance, mine, ahead} = data;
  const compare = () => {
    setGroupId(group.id);
    setGroupTab('rating');
    navigate('groups');
  };
  return (
    <section className="ranking-panel" aria-label={tr('Активность группы')}>
      <div className="activity-overview">
        <header>
          <h2>{tr('Активность')}</h2>
          {groups.length === 1 ? <span className="activity-club" title={group.name}>{group.name}</span> :
            <div className="activity-picker">
              <button type="button" aria-label={tr('Предыдущая группа')} onClick={() => shift(-1)}><ChevronLeft size={18}/></button>
              <label><span>{group.name}</span><ChevronDown size={15}/>
                <select value={group.id} aria-label={tr('Выбрать группу')} onChange={e => setGroupId(e.target.value)}>
                  {groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
                </select>
              </label>
              <button type="button" aria-label={tr('Следующая группа')} onClick={() => shift(1)}><ChevronRight size={18}/></button>
            </div>}
        </header>
        <div className="activity-body">
          <ParticipationGauge fraction={data.participation} period={period}/>
          <dl>
            <div className="turnout-summary">
              <dt>{tr('Вышли на пробежку')}</dt><dd><strong>{active}{tr(' из ')}{size}</strong></dd>
            </div>
            <div><dt>{tr('Дистанция группы')}</dt><dd>{valueLabel('distance', distance)}</dd></div>
            <div><dt>{tr('Пробежки')}</dt><dd>{numberRu(runs)}</dd></div>
          </dl>
        </div>
        {mine && <footer>
          <span><Trophy size={16}/>{tr('Твоё место')} <b>{mine.rank}{tr(' из ')}{size}</b></span>
          {ahead ? <span>{language === 'en' ? 'Gap to #' + ahead.rank : 'До ' + ahead.rank + '-го места'}
            <b>{valueLabel('distance', (ahead.value ?? 0) - (mine.value ?? 0))}</b></span> : null}
        </footer>}
      </div>
      <div className="activity-ranking card">
        <header>
          <h2><Users size={20} />{tr('Рейтинг группы')}</h2>
          <label className="activity-period">
            {period === 'week' ? tr('За неделю') : tr('За месяц')}<ChevronDown size={16} />
            <select aria-label={tr('Период рейтинга')} value={period} onChange={e => setRankingPeriod(e.target.value === 'month' ? 'month' : 'week')}>
              <option value="week">{tr('За неделю')}</option><option value="month">{tr('За месяц')}</option>
            </select>
          </label>
        </header>
        <div className="activity-head">
          <span>{tr('Участник')}</span>
          <span title={period === 'week' ? tr('Дистанция по дням') : tr('Дистанция за каждые 7 дней с начала месяца')}>
            {period === 'week' ? tr('По дням') : tr('Недели')}
          </span>
          <span>{tr('Дистанция')}</span>
          <span>{tr('Доля')}</span>
        </div>
        <ol className="podium-list">
          {data.rows.map(row => (
            <li key={row.id} value={row.rank} className={row.id === SELF_ID ? 'podium-self' : ''}>
              <button type="button" onClick={() => open({type: 'profile', id: row.id})}>
                <span className="activity-runner">
                  <span className="podium-place">{row.rank}</span>
                  <Avatar user={state.users.find(u => u.id === row.id)} size="small" />
                  <span className="podium-name">
                    <span className="podium-runner" title={row.name}>{row.name}</span>
                    {row.id === SELF_ID && <small>{tr('ты')}</small>}
                  </span>
                </span>
                <DistanceBars values={row.values} data={data} today={today}/>
                <b>{valueLabel('distance', row.value)}</b>
                <strong title={tr('Доля в километраже группы')}>{row.share == null ? '—' : numberRu(row.share*100) + '%'}</strong>
              </button>
            </li>
          ))}
        </ol>
        <footer>
          <button type="button" onClick={()=>{setGroupId(group.id);setGroupTab('feed');navigate('groups')}}><List size={15}/>{tr('Лента пробежек')}</button>
          <button type="button" onClick={compare}>{tr('Весь рейтинг')} ({size}) <ArrowRight size={16}/></button>
        </footer>
      </div>
    </section>
  );
}
