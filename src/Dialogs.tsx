import { tr, locale } from './domain/i18n.ts';
import {eventClock,startInstant,wallTime} from './domain/event-time';
import {TeamRaceBoard} from './TeamRaceBoard';
import {isTeamRace} from './domain/contest-board';
import {orgOptions} from './GroupOrganizations';
import {OrganizerControls} from './ContestManagement';
import {contestPhase,phaseTitle,winnersFor} from './domain/contest-lifecycle';
import type {ContestDraft,ContestDraftForm} from './domain/types';
import {connectionMessage} from './account';
import {PrivacyChoice,ContestAccess} from './ClubAccess';
import {GiftArt,StickerGrid} from './SportArt';
import {Badge,BadgePicker,EditContestBadge} from './ContestArt';
import type {ContestBadge} from './domain/types';
import {PushSettings} from './PushSettings';
import cityCatalogue from './data/cities.json';
import {api as accountApi} from './account';
import {ContestEntry} from './ContestEntry';
import {RunVisibility} from './RunVisibility';
import {NewRunEvent,RunDetail} from './RunEvents';
import {
  CalendarDays,
  Check,
  Clock3,
  Copy,
  Footprints,
  Gift,
  Link2,
  MapPin,
  Plus,
  RefreshCw,
  Route,
  Send,
  Share2,
  ShieldCheck,
  Sparkles,
  Target,
  Trash2,
  Trophy,
  Users,
} from 'lucide-react';
import { lazy, Suspense, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Avatar, Empty, FormError, MemberStack, Modal, RouteMap, Segmented } from './components';
import {
  addDays,
  bounds,
  dateValue,
  displayDate,
  durationInput,
  durationLabel,
  inRange,
  levelInfo,
  contestMetricLabels,
  numberRu,
  parseDuration,
  rankRows,
  SELF_ID,
  todayInMoscow,
  totals,
  validDate,
  valueLabel,
} from './domain/analytics';
import type { Aggregation, GoalMetric, ContestMetric, Period } from './domain/types';
import { competitionRows, aggregationLabels, Leaderboard } from './screens/Community';
import { copyText, invitationUrl, uid, useApp } from './store';
import { canManage } from './GroupSettings';
import { TrainingImport, vendorLabel } from './TrainingImport';
import { DistanceWheels,TimeWheels } from './Wheels';
import { ProfilePhoto } from './ProfilePhoto';
import type { ModalState } from './store';

const PointMap=lazy(()=>import("./GeoMap"));
export function Dialogs({ modal }: { modal: ModalState }) {
  const { close,account,state } = useApp();
  const runEvent=state.events.find(e=>e.id===modal.id);
  const titles = {
    training: modal.id ? tr('Твоя пробежка') : tr('Новая пробежка'),
    import: tr('Часы и приложения'),
    goal: modal.id ? tr('Настроить цель') : tr('Новая цель'),
    group: tr('Новая группа'),
    competition: modal.id?tr('Черновик соревнования'):tr('Новое соревнование'),
    event: tr('Новый забег'),
    'event-detail': tr('Забег'),
    'competition-detail': tr('Табло соревнования'),
    gift: tr('Подарить стикер'),
    invite: tr('Ссылка на группу'),
    profile: modal.id === SELF_ID ? tr('Твой профиль') : tr('Участник команды'),
    notifications: tr('Уведомления'),
    about: tr('О MasterRunning'),
  };
  return (
    <Modal title={titles[modal.type]} onClose={close}>
      {modal.type === 'training' && <TrainingForm pickStart={modal.pickStart} id={modal.id} eventId={modal.eventId} initialDay={modal.date} />}
      {modal.type === 'import' && <TrainingImport key={modal.id} initialPhone={modal.phoneSource} />}
      {modal.type === 'goal' && <GoalForm id={modal.id} />}
      {modal.type === 'group' && <GroupForm />}
      {modal.type === 'competition' && <ContestEditor key={modal.id??modal.companyId??'new'} id={modal.id} initialCompany={modal.companyId} hostGroup={modal.hostGroup}/>}
      {modal.type === 'event' && (account?<NewRunEvent recipient={modal.recipientId} startPlace={modal.startPlace} initialGroup={modal.hostGroup}/>:<EventForm/>)}
      {modal.type === 'event-detail' && (account?(runEvent&&<RunDetail event={runEvent}/>):<EventDetail id={modal.id!} />)}
      {modal.type === 'competition-detail' && <CompetitionDetail id={modal.id!} />}
      {modal.type === 'gift' && <GiftForm recipientId={modal.recipientId} groupId={modal.id} topic={modal.topic}/>}
      {modal.type === 'invite' && <InviteDetail id={modal.id!} />}
      {modal.type === 'profile' && <ProfileDetail id={modal.id ?? SELF_ID} />}
      {modal.type === 'notifications' && <Notifications />}
      {modal.type === 'about' && <About />}
    </Modal>
  );
}

interface TrainingDraft {
  id?: string;
  date: string;
  distance: string;
  duration: string;
  note: string;
  eventId: string;
}
function TrainingForm({ id, eventId, initialDay,pickStart }: { pickStart?:boolean;id?: string; eventId?: string; initialDay?:string }) {
  const { state, commit, draftKey:baseDraftKey, today, close, notify,account,navigate } = useApp();
  const draftKey=initialDay?baseDraftKey+'.'+initialDay:baseDraftKey;
  const existing = state.trainings.find((t) => t.id === id && t.userId === SELF_ID);
  const linkedEvent = state.events.find((e) => e.id === eventId);
  const [draft, setDraft] = useState<TrainingDraft>(() => {
    if (existing)
      return {
        date: existing.date,
        distance: String(existing.distanceM / 1000).replace('.', ','),
        duration: durationInput(existing.durationSec),
        note: existing.note,
        eventId: existing.eventId ?? '',
      };
    if (!eventId) {
      try {
        const saved = JSON.parse(localStorage.getItem(draftKey) ?? 'null') as TrainingDraft | null;
        if (
          saved &&
          validDate(saved.date) &&
          typeof saved.distance === 'string' &&
          typeof saved.duration === 'string' &&
          typeof saved.note === 'string' &&
          typeof saved.eventId === 'string'
        )
          return { ...saved, id: typeof saved.id === 'string' ? saved.id : uid('run') };
      } catch {
        /* A corrupt draft should not block a new run. */
      }
    }
    return {
      id: uid('run'),
      date: linkedEvent?.date ?? initialDay ?? today,
      distance: String(linkedEvent?.distanceKm ?? 10),
      duration: '',
      note: '',
      eventId: eventId ?? '',
    };
  });
  const [error, setError] = useState('');
  const [stravaRoute,attach]=useState(existing?.stravaRoute??''),[privateRuns,PR]=useState<{id:string;start:number;distanceM:number;trainingId?:string;hasRoute:boolean}[]>([]);
  useEffect(()=>{let live=true;if(account)accountApi<typeof privateRuns>('private-runs').then(v=>{if(live)PR(v)}).catch(()=>{});return()=>{live=false}},[account?.snapshot.viewer.id]);
  const [startPoint,mark]=useState(existing?.startPoint??undefined),[pickPoint,pick]=useState(!!pickStart),[audience,setAudience]=useState<'all'|'group'|'private'>(existing?.mapAudience??(existing?existing.shareRoute?'group':'private':'all'));
  const [deleteArmed, setDeleteArmed] = useState(false);
  useEffect(() => {
    if (!existing) {
      try {
        localStorage.setItem(draftKey, JSON.stringify(draft));
      } catch {
        /* Store availability is reported globally. */
      }
    }
  }, [draft, existing, draftKey]);
  const [editVersion] = useState(existing?.version);
  const last = state.trainings
    .filter((t) => t.userId === SELF_ID)
    .reverse()
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  const set = <K extends keyof TrainingDraft>(key: K, value: TrainingDraft[K]) => {
    setDraft((current) => ({ ...current, [key]: value }));
    setError('');
  };
  const events = state.events.filter(
    (e) => e.date === draft.date && e.participantIds.includes(SELF_ID),
  );
  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      if (!validDate(draft.date) || draft.date > today || draft.date < '1900-01-01')
        throw new Error(tr('Выбери дату пробежки не позднее сегодняшней'));
      if (!/^\d+(?:[.,]\d{1,3})?$/.test(draft.distance.trim()))
        throw new Error(tr('Укажи дистанцию в километрах, например 5 или 5,25'));
      const distanceM = Math.round(Number(draft.distance.replace(',', '.')) * 1000);
      if (!Number.isFinite(distanceM) || distanceM <= 0 || distanceM > 1_000_000)
        throw new Error(tr('Дистанция должна быть от 1 метра до 1000 км'));
      const durationSec = parseDuration(draft.duration);
      const selectedEvent = state.events.find((event) => event.id === draft.eventId);
      if (
        draft.eventId &&
        (!selectedEvent ||
          selectedEvent.date !== draft.date ||
          !selectedEvent.participantIds.includes(SELF_ID))
      )
        throw new Error(tr('Выбери забег, в котором участвуешь, с той же датой'));
      const training = {
        id: existing?.id ?? draft.id!,
        userId: SELF_ID,
        date: draft.date,
        distanceM,
        durationSec,
        note: draft.note.trim(),
        source: existing?.source ?? ('manual' as const),
        eventId: draft.eventId || undefined,
      };
      if (
        !(await commit(
          {
            type: 'training.save',scoreImpact:!existing,
            id: training.id,
            date: training.date,
            distanceM,
            durationSec,
            note: training.note,
            version: editVersion,
            eventId: draft.eventId,startPoint:startPoint??null,mapAudience:audience,...(stravaRoute||existing?.stravaRoute?{stravaRoute}:{}),
          },
          (current) => ({
            ...current,
            trainings: existing
              ? current.trainings.map((t) => (t.id === existing.id ? training : t))
              : [...current.trainings, training],
            earnedRunIds: current.earnedRunIds.includes(training.id)
              ? current.earnedRunIds
              : [...current.earnedRunIds, training.id],
          }),
        ))
      )
        return;
      try {
        localStorage.removeItem(draftKey);
      } catch {
        /* In-memory save still succeeds. */
      }
      close();
      notify(
        existing ? tr('Пробежка обновлена. Показатели пересчитаны.') : tr('Пробежка сохранена. +') + (state.rewardRules?.points??100) + ' XP',
      );
    } catch (err) {
      setError((err as Error).message);
    }
  }
  async function remove() {
    if (!deleteArmed) {
      setDeleteArmed(true);
      return;
    }
    if (
      !existing ||
      !(await commit(
        { type: 'training.delete', id: existing.id, version: editVersion },
        (current) => ({ ...current, trainings: current.trainings.filter((t) => t.id !== id) }),
      ))
    )
      return;
    close();
    notify(tr('Пробежка удалена. Цели и рейтинг пересчитаны.'));
  }
  return (
    <form onSubmit={submit} className="form-stack training-form">
      {existing?.source === 'import' && (
        <p className="muted small">{tr('Источник · ')}{vendorLabel(existing.importVendor)}</p>
      )}
      <span className="field-label">{tr('Дата пробежки')}</span>
      <div className="date-strip" role="group" aria-label={tr('Дата пробежки')}>
        {Array.from({ length: 7 }, (_, n) => addDays(today, n - 6)).map((date) => (
          <button
            type="button"
            key={date}
            aria-pressed={draft.date === date}
            className={date === draft.date ? 'selected' : ''}
            onClick={() => {
              set('date', date);
              if (draft.eventId && state.events.find((e) => e.id === draft.eventId)?.date !== date)
                set('eventId', '');
            }}
          >
            <span>
              {dateValue(date).toLocaleDateString(locale, { weekday: 'short', timeZone: 'UTC' })}
            </span>
            <strong>{dateValue(date).getUTCDate()}</strong>
            <small>{date === today ? tr('сегодня') : '\u00a0'}</small>
          </button>
        ))}
      </div>
      <label className="date-input-row">
        <CalendarDays size={16} />
        <span>{tr('Другая дата')}</span>
        <input
          aria-label={tr('Дата тренировки')}
          type="date"
          value={draft.date}
          min="1900-01-01"
          max={today}
          onChange={(e) => {
            set('date', e.target.value);
            set('eventId', '');
          }}
        />
      </label>
      <div className="distance-picker">
        <label htmlFor="run-distance">{tr('Дистанция')}</label>
        <div>
          <input
            id="run-distance"
            aria-label={tr('Дистанция, км')}
            inputMode="decimal"
            value={draft.distance}
            onChange={(e) => set('distance', e.target.value)}
            maxLength={9}
            autoComplete="off"
          />
          <span>{tr('км')}</span>
        </div>
        <DistanceWheels value={draft.distance} change={v=>set("distance",v)} />
        <div className="distance-presets">
          {[3, 5, 10].map((km) => (
            <button
              type="button"
              key={km}
              className={Number(draft.distance.replace(',', '.')) === km ? 'selected' : ''}
              onClick={() => set('distance', String(km))}
            >
              {km}{tr(' км')}
            </button>
          ))}
          {last && (
            <button
              type="button"
              onClick={() => set('distance', String(last.distanceM / 1000).replace('.', ','))}
            >
              {tr('Последняя · ')}{numberRu(last.distanceM / 1000, 3)}
            </button>
          )}
        </div>
      </div>
      <TimeWheels value={draft.duration} change={v=>set("duration",v)}/>
      <label className="field">
        <span>
          <Clock3 size={16} />
          {tr('Время')}<span className="optional">{tr('необязательно')}</span>
        </span>
        <input
          aria-label={tr('Длительность тренировки')}
          placeholder={tr('мм:сс или чч:мм:сс')}
          inputMode="text"
          value={draft.duration}
          maxLength={12}
          onChange={(e) => set('duration', e.target.value)}
        />
      </label>
      {account&&privateRuns.some(r=>r.hasRoute)&&<label className="field"><span>{tr('Личный маршрут из Strava')}</span><select value={stravaRoute} onChange={e=>attach(e.target.value)}><option value="">{tr('Без привязки')}</option>{privateRuns.filter(r=>r.hasRoute&&(!r.trainingId||r.trainingId===existing?.id)).map(r=><option key={r.id} value={r.id}>{displayDate(todayInMoscow(new Date(r.start*1000)))} · {numberRu(r.distanceM/1000,2)}{tr(' км')}</option>)}</select></label>}
      {account&&existing&&(existing.hasRoute||stravaRoute)&&<button type="button" className="text-button" onClick={()=>{sessionStorage.setItem('virgin42.view-route',JSON.stringify({key:'t-'+existing.id,date:existing.date}));close();navigate('map')}}>{tr('Открыть маршрут этой пробежки')}</button>}
      {account&&<details open={pickPoint} ref={node=>{if(node&&pickStart&&!node.dataset.scrolled){node.dataset.scrolled='1';requestAnimationFrame(()=>node.scrollIntoView({block:'center'}))}}} onToggle={e=>pick(e.currentTarget.open)}><summary className="text-button">{startPoint?tr('Точка тренировки выбрана'):tr('Указать место тренировки')}</summary>{pickPoint&&<Suspense fallback={<small>{tr('Открываем карту…')}</small>}><PointMap value={startPoint} onChoose={mark}/></Suspense>}{startPoint&&<button type="button" className="text-button" onClick={()=>mark(undefined)}>{tr('Убрать точку')}</button>}</details>}
      {account&&(existing?.importVendor==='strava'?<small>{tr('Тренировки из Strava видишь только ты.')}</small>:<RunVisibility value={audience} change={setAudience}/>)}
      {(events.length > 0 || draft.eventId) && (
        <label className="field">
          <span>
            <Users size={16} />
            {tr('Групповой забег')}
          </span>
          <select
            aria-label={tr('Связать с забегом')}
            value={draft.eventId}
            onChange={(e) => set('eventId', e.target.value)}
          >
            <option value="">{tr('Самостоятельная пробежка')}</option>
            {events.map((e) => (
              <option key={e.id} value={e.id}>
                {e.title}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="field">
        <span>
          {tr('Заметка')}<span className="optional">{tr('необязательно')}</span>
        </span>
        <input
          aria-label={tr('Заметка к тренировке')}
          value={draft.note}
          onChange={(e) => set('note', e.target.value)}
          maxLength={250}
          placeholder={tr('Добавить заметку')}
        />
      </label>
      <FormError text={error} />
      <button type="submit" className="button button-primary button-full">
        <Check size={19} />
        {existing ? tr('Сохранить изменения') : tr('Сохранить пробежку')}
      </button>
      {existing && (
        <button type="button" className="button button-quiet danger-text" onClick={remove}>
          <Trash2 size={16} />
          {deleteArmed ? tr('Подтвердить удаление') : tr('Удалить пробежку')}
        </button>
      )}
      <p className="form-footnote">
        <ShieldCheck size={13} />
        {existing
          ? tr('Изменения сразу отразятся в твоих показателях')
          : tr('Черновик сохранится, если закрыть форму')}
      </p>
    </form>
  );
}

function GoalForm({ id }: { id?: string }) {
  const { state, account, commit, notify, close } = useApp();
  const existing = state.goals.find((g) => g.id === id);
  const [goalId] = useState(() => existing?.id ?? uid('goal'));
  const groups=state.groups.filter(g=>g.adminIds?.includes(SELF_ID)||g.ownerId===SELF_ID),[groupId,G]=useState(existing?.groupId??''),[company,C]=useState(existing?.company??'');
  const orgs=Array.from(new Set(state.users.filter(u=>state.groups.find(g=>g.id===groupId)?.memberIds.includes(u.id)).map(u=>u.company).filter(Boolean)));
  const [version] = useState(existing?.version);
  const [metric, setMetric] = useState<GoalMetric>(existing?.metric ?? 'distance');
  const [period, setPeriod] = useState<Period>(existing?.period ?? 'month');
  const [target, setTarget] = useState(
    String(
      existing
        ? existing.target /
            (existing.metric === 'distance' ? 1000 : existing.metric === 'duration' ? 3600 : 1)
        : 200,
    ),
  );
  const [error, setError] = useState('');
  const [deleteArmed, setDeleteArmed] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    const numeric = Number(target.replace(',', '.'));
    if (
      !/^\d+(?:[.,]\d+)?$/.test(target) ||
      !Number.isFinite(numeric) ||
      numeric <= 0 ||
      numeric > 1e6 ||
      (metric === 'runs' && !Number.isInteger(numeric))
    ) {
      setError(
        metric === 'runs'
          ? tr('Укажи целое количество пробежек больше нуля')
          : tr('Укажи цель больше нуля, до 1 000 000'),
      );
      return;
    }
    const actualTarget =
      numeric * (metric === 'distance' ? 1000 : metric === 'duration' ? 3600 : 1);
    if (metric === 'distance' && actualTarget < 1) {
      setError(tr('Минимальная дистанция — 1 метр'));
      return;
    }
    const goal = { id: goalId, groupId:groupId||undefined, company,metric, period, target: Math.round(actualTarget), version };
    if (goal.target < 1) {
      setError(tr('Значение слишком мало'));
      return;
    }
    if (
      !(await commit({ type: 'goal.save', ...goal }, (current) => ({
        ...current,
        goals: existing
          ? current.goals.map((g) => (g.id === id ? goal : g))
          : [...current.goals, goal],
      })))
    )
      return;
    close();
    notify(tr('Цель сохранена. Курс на новый результат!'));
  }
  if(existing?.groupId && !groups.some(g=>g.id===existing.groupId))return <p>{existing.company||existing.groupName}{tr(' · общий результат участников за период. Цель меняет администратор группы.')}</p>;
  return (
    <form className="form-stack" onSubmit={submit}>
      {account&&groups.length>0&&<label className="field"><span>{tr('Чья цель')}</span><select value={groupId} disabled={!!existing} onChange={e=>{G(e.target.value);C('')}}><option value="">{tr('Моя')}</option>{groups.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</select></label>}
      {groupId&&<label className="field"><span>{tr('Зачёт')}</span><select disabled={!groups.some(g=>g.id===groupId)} value={company} onChange={e=>C(e.target.value)}><option value="">{tr('Вся группа')}</option>{Array.from(new Set([...orgs,...(company?[company]:[])])).map(o=><option key={o}>{o}</option>)}</select></label>}
      <label className="field-label">{tr('Что считаем?')}</label>
      <Segmented
        value={metric}
        onChange={(value) => {
          setMetric(value);
          setTarget(value === 'distance' ? '200' : value === 'duration' ? '20' : '12');
          setError('');
        }}
        label={tr('Метрика цели')}
        options={[
          { value: 'distance', label: tr('Километры') },
          { value: 'duration', label: tr('Время') },
          { value: 'runs', label: tr('Пробежки') },
        ]}
      />
      <label className="field-label">{tr('За какой период?')}</label>
      <Segmented
        value={period}
        onChange={setPeriod}
        label={tr('Период цели')}
        options={[
          { value: 'week', label: tr('Неделя') },
          { value: 'month', label: tr('Месяц') },
          { value: 'year', label: tr('Год') },
        ]}
      />
      <label className="field">
        <span>
          {tr('Твоя цель · ')}{metric === 'distance' ? tr('км') : metric === 'duration' ? tr('часов') : tr('пробежек')}
        </span>
        <input
          aria-label={tr('Значение цели')}
          inputMode="decimal"
          value={target}
          onChange={(e) => {
            setTarget(e.target.value);
            setError('');
          }}
          maxLength={12}
        />
      </label>
      <p className="muted small">
        {tr('Период календарный: неделя с понедельника, месяц с 1-го числа, год с 1 января. Уже записанные пробежки учитываются.')}
      </p>
      <FormError text={error} />
      <button type="submit" className="button button-primary button-full">
        <Target size={18} />
        {existing ? tr('Сохранить цель') : tr('Поставить цель')}
      </button>
      {existing && (
        <button
          type="button"
          className="button button-quiet danger-text"
          onClick={async () => {
            if (!deleteArmed) {
              setDeleteArmed(true);
              return;
            }
            if (
              !(await commit({ type: 'goal.delete', id: existing.id, version }, (current) => ({
                ...current,
                goals: current.goals.filter((g) => g.id !== id),
              })))
            )
              return;
            close();
            notify(tr('Цель удалена'));
          }}
        >
          <Trash2 size={16} />
          {deleteArmed ? tr('Подтвердить удаление') : tr('Удалить цель')}
        </button>
      )}
    </form>
  );
}

function GroupForm() {
  const { commit, setGroupId, setGroupTab, navigate, close, notify } = useApp();
  const [gid] = useState(() => uid('group')),[privateGroup,PG]=useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) {
      setError(tr('Как назовём команду?'));
      return;
    }
    const group = {
      id: gid,private:privateGroup,
      name: name.trim(),
      description: description.trim(),
      memberIds: [SELF_ID],
      ownerId: SELF_ID,
      inviteCode: crypto.randomUUID().replaceAll('-', ''),
    };
    if (
      !(await commit(
        { type: 'group.create',private:privateGroup, id: gid, name: group.name, description: group.description },
        (current) => ({ ...current, groups: [...current.groups, group] }),
      ))
    )
      return;
    setGroupId(group.id);
    setGroupTab('rating');
    navigate('groups');
    close();
    notify(tr('Команда создана. Пора позвать своих!'));
  }
  return (
    <form className="form-stack" onSubmit={submit}>
      <PrivacyChoice value={privateGroup} change={PG}/><div className="form-illustration">
        <Users size={38} strokeWidth={1.3} />
      </div>
      <label className="field">
        <span>{tr('Название группы')}</span>
        <input
          aria-label={tr('Название группы')}
          placeholder={tr('Например, Беговая среда')}
          maxLength={60}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <label className="field">
        <span>
          {tr('О вашей команде')}<span className="optional">{tr('необязательно')}</span>
        </span>
        <textarea
          aria-label={tr('Описание группы')}
          placeholder={tr('Что вас объединяет?')}
          maxLength={500}
          rows={3}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </label>
      <div className="info-card">
        <Link2 size={18} />
        <p>
          {tr('После создания у группы появится своя ссылка-приглашение. Ты станешь её администратором.')}
        </p>
      </div>
      <FormError text={error} />
      <button type="submit" className="button button-primary button-full">
        <Plus size={19} />
        {tr('Создать группу')}
      </button>
    </form>
  );
}

function ContestEditor({id,initialCompany,hostGroup}:{id?:string;initialCompany?:string;hostGroup?:string}) {
  const [draft,D]=useState<ContestDraft>(),[error,E]=useState(''),[attempt,A]=useState(0);
  useEffect(()=>{if(!id)return;let live=true;E('');accountApi<ContestDraft>('contest-drafts/'+encodeURIComponent(id)).then(r=>{if(live)D(r)}).catch(e=>{if(live)E(connectionMessage(e))});return()=>{live=false}},[id,attempt]);
  if(id&&!draft) return error?<div role="alert">{error} <button className="text-button" onClick={()=>A(v=>v+1)}>{tr('Повторить')}</button></div>:<small role="status">{tr('Открываем черновик…')}</small>;
  return <CompetitionForm draft={draft} initialCompany={initialCompany} hostGroup={hostGroup}/>;
}
function CompetitionForm({draft,initialCompany,hostGroup}:{draft?:ContestDraft;initialCompany?:string;hostGroup?:string}) {
  const f=draft?.form;
  const { state, today, groupId, commit, account, close, notify, navigate, setContestView } = useApp();
  const owned = state.groups.filter(canManage);
  const [id] = useState(() => draft?.id??uid('comp')),[privateContest,PC]=useState(f?.privateContest??false);
  const [badge,BadgeChange]=useState<ContestBadge|undefined>(f?.badge),[readingBadge,Reading]=useState(false);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<string[] | null>(()=>f?.selected?.map(x=>x===account?.snapshot.viewer.id?SELF_ID:x)??null);
  const [selectedGroup, setSelectedGroup] = useState(
    draft?.groupId ?? hostGroup ?? owned.find((g) => g.id === groupId)?.id ?? owned[0]?.id ?? '',
  );
  const [title, setTitle] = useState(f?.title??'');
  const [metric, setMetric] = useState<ContestMetric>(f?.metric??'distance');
  const [basis, setBasis] = useState(f?.basis??(initialCompany?'organization':'participants'));
  const [orgId,Org]=useState(f?.directoryCompanyId??initialCompany??'');
  const [goal, setGoal] = useState(f?.goal??'');
  const [mode,Mode]=useState<'classic'|'shared'|'first'>(f?.mode??'classic'),[joinOnly,J]=useState(f?.joinOnly??false),[midExit,X]=useState(f?.midExit??false),[filter,Filt]=useState(f?.filter??'');
  const [inter,I]=useState(f?.inter??false),[invited,Inv]=useState<string[]>(f?.invited??[]);
  const [campCount, setCampCount] = useState(f?.campCount??2);
  const [balanceBy, setBalanceBy] = useState<'distance' | 'runs' | 'duration'>(f?.balanceBy??'distance');
  const group = owned.find((g) => g.id === selectedGroup);
  const attributes = group?.attributes?.filter((a) => !a.archived) ?? [];
  const orgs=orgOptions(state,selectedGroup).filter(c=>c.divisions.length>=2);
  const companyId=orgs.find(c=>c.id===orgId)?.id??orgs[0]?.id;
  const orgMode=!inter&&basis==='organization';
  const [aggregation, setAggregation] = useState<Aggregation>(f?.aggregation??'sum');
  const [start, setStart] = useState(f?.start??today);
  const [end, setEnd] = useState(f?.end??bounds('month', today).end);
  const [error, setError] = useState('');
  const [remove,Remove]=useState(false);
  async function save(){
    if(!group||busy||readingBadge||!account)return;
    const form:ContestDraftForm={title,...(orgMode&&companyId?{directoryCompanyId:companyId}:{}),privateContest,badge,metric,basis,goal,mode,joinOnly,midExit,filter,inter,invited,campCount,balanceBy,aggregation,start,end,selected:selected?.map(x=>x===SELF_ID?account.snapshot.viewer.id:x)??null};
    setBusy(true);try{if(await commit({type:'competition.draft.save',id,groupId:group.id,version:draft?.version??0,form},s=>s)){setContestView({scope:inter?'inter':'intra',status:'drafts'});close();navigate('competitions');notify(tr('Черновик сохранён'))}}finally{setBusy(false)}
  }
  async function discard(){
    if(!draft||busy)return;setBusy(true);try{if(await commit({type:'competition.draft.delete',id,version:draft.version},s=>s)){close();notify(tr('Черновик удалён'))}}finally{setBusy(false)}
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy||readingBadge) return;
    if (!group || !title.trim()) {
      setError(tr('Укажи название и выбери свою группу'));
      return;
    }
    if (!validDate(start) || !validDate(end) || end < start || end < today) {
      setError(tr('Проверь период: окончание не раньше начала и сегодняшнего дня'));
      return;
    }
    if (selected && !selected.length) {
      setError(tr('Выбери хотя бы одного участника'));
      return;
    }
    const factor = metric === 'distance' ? 1000 : metric === 'duration' ? 60 : 1;
    const target = goal.trim() ? Math.round(Number(goal.replace(',', '.')) * factor) : null;
    if (target !== null && (!Number.isSafeInteger(target) || target < 1 || target > 1e9)) {
      setError(tr('Проверь числовую цель'));
      return;
    }
    if(mode!=='classic'&&(!target||metric==='pace')){setError(tr('Укажи цель в километрах, времени или пробежках'));return;}
    if (basis === 'balanced' && (selected?.length ?? group.memberIds.length) < campCount) {
      setError(tr('Для каждого лагеря нужен хотя бы один участник'));
      return;
    }
    const profileField=!inter&&basis.startsWith('profile:')?basis.slice(8) as 'region'|'division'|'company'|'gender':undefined;
    if(orgMode&&!companyId){setError(tr('Добавь два подразделения в справочник компании'));return}
    const competition = {
      id,badge,profileField,private:privateContest||(!orgMode&&!!group.private),
      title: title.trim(),
      groupId: group.id,
      groupIds: [group.id],
      scope: 'intra' as const,
      basis: basis === 'participants' ? ('participants' as const) : ('team' as const),
      metric,
      target,
      campCount: basis === 'balanced' ? campCount : null,
      balanceBy: basis === 'balanced' ? balanceBy : null,
      aggregation: (!inter && basis === 'participants') || metric === 'pace' ? ('sum' as const) : aggregation,
      start,
      end,
      memberSnapshots: { [group.id]: selected ?? [...group.memberIds] },
    };
    setBusy(true);
    try {
      const ok = await commit(
        {
          type: 'competition.create',sharedDirectoryId:attributes.some(a=>a.id===basis)?basis:undefined,directoryCompanyId:orgMode?companyId:undefined,draftVersion:draft?.version,badge,profileField,private:competition.private,scope:inter?'inter':'intra', challengeMode:mode,joinOnly,midExit,teamAttributeId:inter&&basis==='participants'?filter.split('/')[0]||undefined:undefined,teamValueId:inter&&basis==='participants'?filter.split('/')[1]:undefined,invitedGroups:inter?invited:[],
          id,
          title: competition.title,
          groupId: group.id,
          metric,
          aggregation: mode==='classic'?competition.aggregation:'sum',
          attributeId: null,
          target,
          campCount: inter?null:competition.campCount,
          balanceBy: inter?null:competition.balanceBy,
          start,
          end,
          selectedIds: inter?null:
            selected?.map((member) =>
              member === SELF_ID && account ? account.snapshot.viewer.id : member,
            ) ?? null,
        },
        (current) => ({ ...current, competitions: [...current.competitions, competition] }),
      );
      if (!ok) return;
    } finally {
      setBusy(false);
    }
    setContestView({scope:inter?'inter':'intra',status:'active',selectedId:id});
    close();
    navigate('competitions');
    notify(tr('Соревнование опубликовано'));
  }
  if (!owned.length)
    return (
      <Empty icon={<Trophy size={28} />} title={tr('Нужна своя команда')}>
        {tr('Создать соревнование может администратор группы.')}
      </Empty>
    );
  return (
    <form className="form-stack" onSubmit={submit}>
      <label className="field">
        <span>{tr('Название')}</span>
        <input
          aria-label={tr('Название соревнования')}
          maxLength={80}
          placeholder={tr('Например, Зимняя десятка')}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      {orgMode?<><small>{tr('Зачёт видят только участники этой группы. Очки получают подразделения выбранной компании.')}</small><label className="option-toggle"><input type="checkbox" checked={privateContest} onChange={e=>PC(e.target.checked)}/>{tr('Дополнительно ограничить вход приглашением')}</label></>:<PrivacyChoice value={privateContest||!!group?.private} locked={!!group?.private} change={PC}/>}<BadgePicker value={badge} onChange={BadgeChange} working={Reading}/>
      <label className="field">
        <span>{tr('Группа')}</span>
        <select
          aria-label={tr('Группа соревнования')}
          value={selectedGroup}
          onChange={(e) => {
            setSelectedGroup(e.target.value);Org('');Filt('');Inv(v=>v.filter(id=>id!==e.target.value));
            setBasis(metric==='participation'&&!inter?'balanced':'participants');
            setSelected(null);
          }}
        >
          {owned.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
      </label>
      {account&&<><label className="option-toggle"><input type="checkbox" checked={inter} onChange={e=>{I(e.target.checked);setBasis(!e.target.checked&&metric==='participation'?attributes[0]?.id??'balanced':'participants');setSelected(null)}}/>{tr('Между группами')}</label>{inter&&<fieldset><legend>{tr('Пригласить группы')}</legend>{[...new Map([...(state.catalog??[]),...state.groups].map(g=>[g.id,g] as const)).values()].filter(g=>g.id!==selectedGroup).map(g=><label key={g.id} className="option-toggle"><input type="checkbox" checked={invited.includes(g.id)} onChange={e=>Inv(e.target.checked?[...invited,g.id]:invited.filter(v=>v!==g.id))}/>{g.name}</label>)}<small>{tr('Другие группы тоже смогут вступить. Участие команды подтверждает её администратор.')}</small></fieldset>}</>}
      {account&&<><label className="field"><span>{tr('Формат')}</span><select disabled={metric==='participation'} value={mode} onChange={e=>Mode(e.target.value as typeof mode)}><option value="classic">{tr('Рейтинг участников и команд')}</option><option value="shared">{tr('Общая цель · складываем результаты')}</option><option value="first">{tr('Кто первым достигнет цели')}</option></select></label>{inter&&<details><summary>{tr('Состав и выход групп')}</summary><div className="form-stack"><label className="option-toggle"><input type="checkbox" checked={joinOnly} onChange={e=>J(e.target.checked)}/>{tr('Считать только записавшихся участников')}</label><label className="option-toggle"><input type="checkbox" disabled={metric==='participation'} checked={midExit} onChange={e=>X(e.target.checked)}/>{tr('Разрешить выход группы до середины периода')}</label>{basis==='participants'&&<label className="field"><span>{tr('Кого включает наша команда')}</span><select value={filter} onChange={e=>Filt(e.target.value)}><option value="">{tr('Все участники')}</option>{attributes.flatMap(a=>a.options.filter(o=>!o.archived).map(o=><option key={a.id+o.id} value={a.id+"/"+o.id}>{a.name} · {o.label}</option>))}</select></label>}</div></details>}</>}
      <label className="field-label">{tr('За что соревнуемся?')}</label>
      <Segmented
        value={metric}
        onChange={(m) => {
          setMetric(m);if(m==='pace'||m==='participation')Mode('classic');
          if(m==='participation'){setAggregation('sum');X(false);if(!inter&&basis==='participants')setBasis(attributes[0]?.id??(account?'balanced':'team'))}
          setGoal('');
        }}
        label={tr('Метрика соревнования')}
        options={[
          { value: 'distance', label: tr('Км') },
          { value: 'duration', label: tr('Время') },
          { value: 'pace', label: tr('Темп') },
          { value: 'runs', label: tr('Пробежки') },
          { value:'participation',label:tr('Доля вышедших') },
        ]}
      />
      {metric==='participation'?<p className="field-note">{tr('Сколько наших вышло на пробежку? Первая пробежка каждого участника увеличивает долю команды. Состав фиксируется на старте.')}</p>:<label className="field">
        <span>
          {tr('Цель')}{' '}
          {metric === 'distance'
            ? tr('в километрах')
            : metric === 'duration'
              ? tr('в минутах')
              : metric === 'pace'
                ? tr('в секундах на километр')
                : tr('по числу пробежек')}
        </span>
        <input
          type="number"
          min={metric === 'distance' ? 0.001 : metric === 'duration' ? 0.1 : 1}
          step={metric === 'distance' ? 0.001 : metric === 'duration' ? 0.1 : 1}
          value={goal}
          onChange={(e) => setGoal(e.target.value)}
          placeholder={tr('Без цели · только рейтинг')}
        />
      </label>}
      <div className="form-two">
        <label className="field">
          <span>{tr('Начало')}</span>
          <input
            aria-label={tr('Начало соревнования')}
            type="date"
            value={start}
            onChange={(e) => setStart(e.target.value)}
          />
        </label>
        <label className="field">
          <span>{tr('Окончание')}</span>
          <input
            aria-label={tr('Окончание соревнования')}
            type="date"
            min={start}
            value={end}
            onChange={(e) => setEnd(e.target.value)}
          />
        </label>
      </div>
      <label className="field">
        <span>{tr('Кто участвует?')}</span>
        <select
          aria-label={tr('Основание соревнования')}
          value={basis}
          onChange={(e) => setBasis(e.target.value as typeof basis)}
        >
          <option disabled={metric==='participation'&&!inter} value="participants">{inter?tr('Группа против группы'):tr('Личный зачёт')}</option>
          {account && !inter && <><option value="balanced">{tr('Разделить на равные лагеря')}</option><option value="organization">{tr('Между подразделениями одной компании')}</option><optgroup label={tr('По полю профиля')}><option value="profile:region">{tr('Регион против региона')}</option><option value="profile:division">{tr('Подразделение против подразделения')}</option><option value="profile:company">{tr('Компания против компании')}</option><option value="profile:gender">{tr('Мужчины и женщины')}</option></optgroup></>}
          {account ? (
            attributes.map((a) => (
              <option key={a.id} value={a.id}>
                {tr('Справочник · ')+a.name}
              </option>
            ))
          ) : (
            <option value="team">{tr('Команды — Восток и Запад')}</option>
          )}
        </select>
      </label>
      {attributes.some(a=>a.id===basis)&&<small>{tr('Команды определяет выбор в разделе «Профиль → Профили групп». ')}{inter?tr('Одноимённые значения подтверждённых групп суммируются.'):''}</small>}
      {basis.startsWith('profile:')&&!inter&&<small>{tr('Лагерь определяется по профилю на момент старта. Если поле пустое, его можно заполнить и вступить в зачёт позже.')}</small>}
      {orgMode&&<label className="field"><span>{tr('Компания для зачёта')}</span><select value={companyId??''} onChange={e=>Org(e.target.value)}>{!orgs.length&&<option value="">{tr('Нет компаний с двумя подразделениями')}</option>}{orgs.map(c=><option value={c.id} key={c.id}>{c.name}{c.global?tr(' · общий справочник'):''}</option>)}</select><small>{orgs.find(c=>c.id===companyId)?.divisions.map(d=>d.name).join(' · ')||tr('Группы → Участники → Справочник группы. Добавь компанию и минимум два подразделения.')}</small></label>}
      {basis === 'balanced' && (
        <>
          <div className="form-two">
            <label className="field">
              <span>{tr('Число лагерей')}</span>
              <select value={campCount} onChange={(e) => setCampCount(Number(e.target.value))}>
                {[2, 3, 4, 5, 6, 7, 8].map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>{tr('Балансировать по')}</span>
              <select
                value={balanceBy}
                onChange={(e) => setBalanceBy(e.target.value as typeof balanceBy)}
              >
                <option value="distance">{tr('Дистанции')}</option>
                <option value="duration">{tr('Времени бега')}</option>
                <option value="runs">{tr('Числу пробежек')}</option>
              </select>
            </label>
          </div>
          <small className="muted">
            {tr('Учитываем 28 дней перед стартом. Распределяем сильнейших по разным лагерям. Участники без истории тоже участвуют.')}
          </small>
        </>
      )}
      {account && group && !inter && (
        <>
          <label className="field">
            <span>{tr('Состав')}</span>
            <select
              value={selected === null ? 'all' : 'selected'}
              onChange={(e) => setSelected(e.target.value === 'all' ? null : [])}
            >
              <option value="all">{tr('Вся группа на старте')}</option>
              <option value="selected">{tr('Выбрать участников')}</option>
            </select>
          </label>
          {selected !== null && (
            <div>
              {state.users
                .filter((u) => group.memberIds.includes(u.id))
                .map((u) => (
                  <label key={u.id} className="option-toggle">
                    <input
                      type="checkbox"
                      checked={selected.includes(u.id)}
                      onChange={(e) =>
                        setSelected(
                          e.target.checked
                            ? [...selected, u.id]
                            : selected.filter((id) => id !== u.id),
                        )
                      }
                    />
                    {u.name}
                  </label>
                ))}
            </div>
          )}
        </>
      )}
      {(inter||basis !== 'participants') && metric !== 'pace' && metric!=='participation' && (
        <label className="field">
          <span>{tr('Как считаем результат команды?')}</span>
          <select
            aria-label={tr('Агрегация соревнования')}
            value={aggregation}
            onChange={(e) => setAggregation(e.target.value as Aggregation)}
          >
            <option value="sum">{tr('Сумма')}</option>
            <option value="avg_participant">{tr('Среднее на участника')}</option>
            <option value="avg_active">{tr('Среднее на активного')}</option>
          </select>
        </label>
      )}
      <p className="muted small">
        {metric === 'pace'
          ? tr('В зачёте по темпу меньше — лучше. Делим общее время на дистанцию только пробежек с длительностью.')
          : account
            ? tr('Состав фиксируется на старте, итоговые места — после финиша.')
            : tr('Состав фиксируется при создании.')}
      </p>
      <FormError text={error} />
      <button type="submit" className="button button-primary button-full" disabled={busy||readingBadge}>
        <Trophy size={18} />
        {account?tr('Опубликовать соревнование'):tr('Дать старт')}
      </button>
      {account&&<button type="button" className="button button-secondary button-full" disabled={busy||readingBadge||!group} onClick={()=>void save()}>{tr('Сохранить черновик')}</button>}
      {draft&&<div>{remove?<><p>{tr('Удалить этот черновик?')}</p><button type="button" className="text-button" disabled={busy} onClick={()=>void discard()}>{tr('Да, удалить черновик')}</button> <button type="button" className="text-button" onClick={()=>Remove(false)}>{tr('Оставить')}</button></>:<button type="button" className="text-button" onClick={()=>Remove(true)}>{tr('Удалить черновик')}</button>}</div>}
    </form>
  );
}

function EventForm() {
  const { state, setState, groupId, today, close, open, notify } = useApp();
  const groups = state.groups.filter((g) => g.memberIds.includes(SELF_ID));
  const [selectedGroup, setSelectedGroup] = useState(
    groups.find((g) => g.id === groupId)?.id ?? groups[0]?.id ?? '',
  );
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(addDays(today, 1));
  const [time, setTime] = useState('09:00');
  const [point, setPoint] = useState<{ x: number; y: number } | undefined>();
  const [location, setLocation] = useState('');
  const [distance, setDistance] = useState('5');
  const [error, setError] = useState('');
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!point) {
      setError(tr('Отметь точку старта на схеме парка'));
      return;
    }
    if (
      !validDate(date) ||
      date < wallTime(new Date(),Intl.DateTimeFormat().resolvedOptions().timeZone).date ||
      !/^\d{2}:\d{2}$/.test(time) ||
      (startInstant(date,time,Intl.DateTimeFormat().resolvedOptions().timeZone)?.getTime()??0) <= Date.now()
    ) {
      setError(tr('Выбери дату и время в будущем'));
      return;
    }
    const distanceKm = Number(distance.replace(',', '.'));
    if (
      !Number.isFinite(distanceKm) ||
      distanceKm <= 0 ||
      distanceKm > 1000 ||
      !groups.some((g) => g.id === selectedGroup)
    ) {
      setError(tr('Проверь дистанцию и выбери свою группу'));
      return;
    }
    const timeZone=Intl.DateTimeFormat().resolvedOptions().timeZone,canonical=wallTime(startInstant(date,time,timeZone)!,'Europe/Moscow');
    const runEvent = {
      id: uid('event'),
      title: title.trim() || tr('Совместная пробежка'),
      groupId: selectedGroup,
      ...canonical,timeZone,
      location: location.trim() || tr('Точка на схеме парка'),
      point,
      distanceKm,
      participantIds: [SELF_ID],
      code: crypto.randomUUID().replaceAll('-', ''),
      status: 'upcoming' as const,
    };
    setState((current) => ({ ...current, events: [...current.events, runEvent] }));
    close();
    open({ type: 'event-detail', id: runEvent.id });
    notify(tr('Забег создан. Поделись ссылкой с командой!'));
  }
  return (
    <form className="form-stack" onSubmit={submit}>
      <label className="field-label">
        {tr('Где встречаемся?')}<span className="optional">{tr('нажми на карту')}</span>
      </label>
      <RouteMap height={200} point={point} onChoose={setPoint} showTrack={false} />
      <label className="field">
        <span>
          {tr('Место встречи')}<span className="optional">{tr('необязательно')}</span>
        </span>
        <input
          aria-label={tr('Место встречи')}
          value={location}
          maxLength={100}
          onChange={(e) => setLocation(e.target.value)}
          placeholder={tr('Например, главный вход в парк')}
        />
      </label>
      <div className="form-two">
        <label className="field">
          <span>{tr('Дата')}</span>
          <input
            aria-label={tr('Дата забега')}
            type="date"
            min={today}
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </label>
        <label className="field">
          <span>{tr('Местное время')}</span>
          <input
            aria-label={tr('Время забега')}
            type="time"
            value={time}
            onChange={(e) => setTime(e.target.value)}
          />
        </label>
      </div>
      <TimeWheels clock value={time} change={setTime}/>
      <label className="field">
        <span>
          {tr('Название')}<span className="optional">{tr('необязательно')}</span>
        </span>
        <input
          aria-label={tr('Название забега')}
          value={title}
          maxLength={80}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={tr('Совместная пробежка')}
        />
      </label>
      <div className="form-two">
        <label className="field">
          <span>{tr('Дистанция · км')}</span>
          <input
            aria-label={tr('Дистанция забега')}
            inputMode="decimal"
            value={distance}
            maxLength={8}
            onChange={(e) => setDistance(e.target.value)}
          />
        </label>
        <label className="field">
          <span>{tr('Группа')}</span>
          <select
            aria-label={tr('Группа забега')}
            value={selectedGroup}
            onChange={(e) => setSelectedGroup(e.target.value)}
          >
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <FormError text={error} />
      <button type="submit" className="button button-primary button-full" disabled={!groups.length}>
        <Plus size={18} />
        {tr('Создать забег')}
      </button>
    </form>
  );
}

function ShareBox({ kind, code }: { kind: 'join' | 'event'; code: string }) {
  const { notify, account } = useApp();
  const url = account
    ? new URL(kind + '/' + encodeURIComponent(code), document.baseURI).href
    : invitationUrl(kind, code);
  async function copy() {
    notify(
      (await copyText(url))
        ? tr('Ссылка скопирована')
        : tr('Не удалось скопировать. Выдели ссылку в поле и скопируй вручную.'),
    );
  }
  async function share() {
    if (!navigator.share) {
      await copy();
      return;
    }
    try {
      await navigator.share({ title: tr('MasterRunning · бежим вместе'), url });
    } catch (err) {
      if ((err as Error).name !== 'AbortError') await copy();
    }
  }
  return (
    <div className="share-box">
      <label className="field">
        <span>
          <Link2 size={15} />
          {tr('Ссылка-приглашение')}
        </span>
        <input
          aria-label={tr('Ссылка-приглашение')}
          readOnly
          value={url}
          onFocus={(e) => e.target.select()}
        />
      </label>
      <div className="form-two">
        <button type="button" className="button button-secondary" onClick={copy}>
          <Copy size={16} />
          {tr('Скопировать')}
        </button>
        <button type="button" className="button button-secondary" onClick={share}>
          <Share2 size={16} />
          {tr('Поделиться')}
        </button>
      </div>
      <p className="muted small">
        {account
          ? tr('По ссылке участник сможет войти или зарегистрироваться и присоединиться к группе.')
          : tr('Демонстрационная ссылка действует в этом браузере.')}
      </p>
    </div>
  );
}

function InviteDetail({ id }: { id: string }) {
  const { state, commit, account, notify } = useApp();
  const group = state.groups.find((g) => g.id === id);
  const [armed, setArmed] = useState(false);
  if (!group) return null;
  return (
    <div className="detail-stack">
      <div className="invite-hero">
        <span className="form-illustration">
          <Users size={36} />
        </span>
        <h2>{group.name}</h2>
        <p className="muted">{group.memberIds.length}{tr(' участников · место для своих')}</p>
      </div>
      <ShareBox kind="join" code={group.inviteCode} />
      {canManage(group) && (
        <>
          <button
            type="button"
            className="button button-quiet"
            onClick={async () => {
              if (!armed) {
                setArmed(true);
                return;
              }
              if (
                !(await commit({ type: 'group.rotate', id }, (current) => ({
                  ...current,
                  groups: current.groups.map((g) =>
                    g.id === id ? { ...g, inviteCode: crypto.randomUUID().replaceAll('-', '') } : g,
                  ),
                })))
              )
                return;
              setArmed(false);
              notify(tr('Новая ссылка готова. Старая больше не действует.'));
            }}
          >
            <RefreshCw size={16} />
            {armed ? tr('Подтвердить замену ссылки') : tr('Перевыпустить ссылку')}
          </button>
          {armed && (
            <p className="muted small">
              {tr('Старая ссылка перестанет открывать приглашение')}{account ? '.' : tr(' в этом макете.')}
            </p>
          )}
        </>
      )}
    </div>
  );
}

function CompetitionDetail({ id }: { id: string }) {
  const { state, today, open } = useApp();
  const [giftTo, setGiftTo] = useState('');
  const competition = state.competitions.find((c) => c.id === id);
  if (!competition) return null;
  const rows = competitionRows(competition, state, today);
  const phase=contestPhase(competition,today);
  const finished = competition.end < today && !competition.cancelled;
  const own = rows.find((row) => row.memberIds.includes(SELF_ID));
  const winners = winnersFor(competition,rows);
  const recipients = state.users.filter(
    (u) => u.id !== SELF_ID && winners.some((w) => w.memberIds.includes(u.id)),
  );
  const recipient = recipients.find((u) => u.id === giftTo) ?? recipients[0];
  return (
    <div className="detail-stack">
      <div className={`competition-detail-hero ${finished ? 'is-finished' : ''}`}>
        <div className="competition-phase">
          <span>
            <Trophy size={15} />
            {phaseTitle[phase]}
          </span>
          <span>
            {displayDate(competition.start)} — {displayDate(competition.end)}
          </span>
        </div>
        <div className="contest-heading"><Badge badge={competition.badge} cid={id} large/><h2>{competition.title}</h2></div>
        {own && own.value !== null && competition.start <= today && (
          <div className="competition-own-result">
            <div>
              <small>
                {competition.basis === 'team' || competition.scope === 'inter'
                  ? own.name
                  : tr('Твой результат')}
              </small>
              <strong
                className={
                  valueLabel(competition.metric, own.value).length > 9 ? 'score-long' : undefined
                }
              >
                {valueLabel(competition.metric, own.value)}
              </strong>
            </div>
            <div className="place">
              <small>{tr('Место')}</small>
              <strong>{own.rank}</strong>
            </div>
          </div>
        )}
      </div>
      {finished && winners.length > 0 && (
        <div className="winner-banner">
          <Trophy size={23} />
          <div>
            <strong>
              {winners.map((w) => w.name).join(tr(' и '))} —{' '}
              {winners.length > 1 ? tr('победители') : tr('победитель')}!
            </strong>
          </div>
        </div>
      )}
      <div className="detail-facts">
        <span>
          <Target size={15} />
          {contestMetricLabels[competition.metric]}
        </span>
        <span>
          <Users size={15} />
          {aggregationLabels[competition.aggregation]}
        </span>
      </div>
      {!competition.archived&&!competition.cancelled&&competition.end>=today&&<><ContestAccess c={competition}/><EditContestBadge c={competition}/></>}
      <ContestEntry c={competition}/>
      {isTeamRace(competition)?<TeamRaceBoard contest={competition} rows={rows}/>:<Leaderboard rows={rows} metric={competition.metric} />}
      <OrganizerControls c={competition}/>
      {competition.basis === 'team' && competition.target == null && rows.length > 0 && (
        <details className="contest-progress">
          <summary>{tr('Состав лагерей')}</summary>
          {rows.map((r) => (
            <div key={r.id}>
              <strong>{r.name}</strong>
              <p className="muted small">
                {r.memberIds
                  .map((member) => state.users.find((u) => u.id === member)?.name)
                  .filter(Boolean)
                  .join(', ')}
              </p>
            </div>
          ))}
        </details>
      )}
      {competition.target != null && (
        <section className="contest-progress">
          <h3>{tr('Цель · ')}{valueLabel(competition.metric, competition.target)}</h3>
          {rows.map((r) => {
            const t = competition.target!;
            const progress =
              r.value && r.value > 0
                ? Math.min(
                    100,
                    Math.floor((competition.metric === 'pace' ? t / r.value : r.value / t) * 100),
                  )
                : 0;
            return (
              <div key={r.id}>
                <div>
                  <span>{r.name}</span>
                  <strong>{progress}%</strong>
                </div>
                <progress value={progress} max={100} aria-label={tr('Прогресс ') + r.name} />
                {competition.basis === 'team' && (
                  <small>
                    {r.memberIds
                      .map((id) => state.users.find((u) => u.id === id)?.name)
                      .filter(Boolean)
                      .join(', ')}
                  </small>
                )}
              </div>
            );
          })}
        </section>
      )}
      {finished && recipient && (
        <>
          {recipients.length > 1 && (
            <label className="field">
              <span>{tr('Кого поздравить')}</span>
              <select value={recipient.id} onChange={(e) => setGiftTo(e.target.value)}>
                {recipients.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <button
            type="button"
            className="button button-primary button-full"
            onClick={() =>
              open({ type: 'gift', recipientId: recipient.id, id: competition.groupId })
            }
          >
            <Gift size={18} />
            {tr('Поздравить победителя')}
          </button>
        </>
      )}
      <p className="muted small">
        {competition.start > today
          ? tr('Состав участников зафиксируется на старте.')
          : tr('Состав зафиксирован. Изменение команды не переносит результат.')}
        {competition.metric === 'pace'
          ? tr(' Темп рассчитан по общей дистанции пробежек со временем; меньше — лучше.')
          : ''}
      </p>
    </div>
  );
}

function EventDetail({ id }: { id: string }) {
  const { state, setState, today, close, open, navigate, setGroupId, setGroupTab, notify } =
    useApp();
  const event = state.events.find((e) => e.id === id);
  const [finishArmed, setFinishArmed] = useState(false);
  if (!event) return null;
  const group = state.groups.find((g) => g.id === event.groupId)!;
  const users = state.users.filter((u) => event.participantIds.includes(u.id));
  const runs = state.trainings.filter(
    (t) => t.eventId === id && t.date === event.date && event.participantIds.includes(t.userId),
  );
  const data = totals(runs);
  const ranCount = new Set(runs.map((t) => t.userId)).size;
  const joined = event.participantIds.includes(SELF_ID);
  const finished = event.status === 'finished';
  const rows = rankRows(
    [...new Set(runs.map((t) => t.userId))].map((userId) => ({
      id: userId,
      name: state.users.find((u) => u.id === userId)?.name ?? userId,
      memberIds: [userId],
      value: totals(runs.filter((t) => t.userId === userId)).distance,
    })),
    'distance',
  );
  const started = new Date(`${event.date}T${event.time}:00+03:00`).getTime() <= Date.now();
  const published = state.messages.some(
    (m) => m.groupId === group.id && m.body.startsWith(`${tr('Итоги «')}${event.title}»:`),
  );
  function publish() {
    setState((current) => ({
      ...current,
      messages: [
        ...current.messages,
        {
          id: uid('summary'),
          groupId: event!.groupId,
          topic: 'events',
          authorId: SELF_ID,
          body: `${tr('Итоги «')}${event!.title}${tr('»: вместе ')}${valueLabel('distance', data.distance)}, ${durationLabel(data.duration)}${tr(', темп ')}${valueLabel('pace', data.pace)}${tr('. Пробежали ')}${ranCount}${tr(' из ')}${users.length}${tr(' участников. ')}${valueLabel('runs', data.runs)}${tr('. Отличная работа, команда!')}`,
          createdAt: new Date().toISOString(),
        },
      ],
    }));
    setGroupId(group.id);
    setGroupTab('chat');
    navigate('groups');
    close();
    notify(tr('Итоги опубликованы в теме «Наши забеги»'));
  }
  return (
    <div className="detail-stack">
      <RouteMap height={180} point={event.point} />
      <div className="event-detail-heading">
        <span className={`status ${finished ? 'status-complete' : 'status-ontrack'}`}>
          {finished ? tr('Финишировали вместе') : tr('Скоро бежим')}
        </span>
        <h2>{event.title}</h2>
        <p className="muted">{group.name}</p>
      </div>
      <div className="detail-facts">
        <span>
          <CalendarDays size={16} />
          {displayDate(eventClock(event).date, { day: 'numeric', month: 'long' })}
        </span>
        <span>
          <Clock3 size={16} />
          {eventClock(event).clock}
        </span>
        <span>
          <Route size={16} />
          {event.distanceKm}{tr(' км')}
        </span>
      </div>
      <p className="location-line">
        <MapPin size={17} />
        {event.location}
      </p>
      {finished ? (
        <>
          <div className="event-summary-grid">
            <div>
              <span>{tr('Вместе пробежали')}</span>
              <strong>{valueLabel('distance', data.distance)}</strong>
            </div>
            <div>
              <span>{tr('В движении')}</span>
              <strong>{durationLabel(data.duration)}</strong>
            </div>
            <div>
              <span>{tr('Средний темп')}</span>
              <strong>{valueLabel('pace', data.pace)}</strong>
            </div>
            <div>
              <span>{tr('Финишировали')}</span>
              <strong>
                {ranCount}
                <small> / {users.length}</small>
              </strong>
            </div>
          </div>
          <p className="muted small">
            {valueLabel('runs', data.runs)} · {users.length}{tr(' присоединились')}
            {data.timedRuns < data.runs ? tr(' · Темп только по пробежкам со временем') : ''}
          </p>
          <h3>{tr('Каждый сделал свой вклад')}</h3>
          <Leaderboard rows={rows} metric="distance" compact />
          <button
            type="button"
            className="button button-secondary button-full"
            disabled={published}
            onClick={publish}
          >
            <Send size={17} />
            {published ? tr('Итоги уже в чате') : tr('Опубликовать итоги в чат')}
          </button>
        </>
      ) : (
        <>
          <div className="row between">
            <MemberStack users={users} />
            <strong className="small">{tr('Присоединились: ')}{users.length}</strong>
          </div>
          <div className="event-participant-list">
            {users.map((user) => (
              <span key={user.id}>
                <Avatar user={user} size="small" />
                {user.name}
                {user.id === SELF_ID ? tr(' · ты') : ''}
              </span>
            ))}
          </div>
          <button
            type="button"
            className={`button button-full ${joined ? 'button-secondary' : 'button-primary'}`}
            onClick={() => {
              setState((current) => ({
                ...current,
                events: current.events.map((e) =>
                  e.id === id
                    ? {
                        ...e,
                        participantIds: joined
                          ? e.participantIds.filter((u) => u !== SELF_ID)
                          : [...e.participantIds, SELF_ID],
                      }
                    : e,
                ),
              }));
              notify(joined ? tr('Участие отменено') : tr('Ты с нами. До встречи на старте!'));
            }}
          >
            {joined ? (
              <>
                <Check size={18} />{tr('Я участвую · отменить')}
              </>
            ) : (
              <>
                <Plus size={18} />
                {tr('Присоединиться к забегу')}
              </>
            )}
          </button>
        </>
      )}
      {joined && event.date <= today && (
        <button
          type="button"
          className="button button-primary button-full"
          onClick={() => open({ type: 'training', eventId: id })}
        >
          <Footprints size={17} />
          {tr('Записать пробежку этого забега')}
        </button>
      )}
      {!finished && <ShareBox kind="event" code={event.code} />}
      {!finished && group.ownerId === SELF_ID && started && (
        <button
          type="button"
          className="button button-quiet"
          onClick={() => {
            if (!finishArmed) {
              setFinishArmed(true);
              return;
            }
            setState((current) => ({
              ...current,
              events: current.events.map((e) =>
                e.id === id ? { ...e, status: 'finished' as const } : e,
              ),
            }));
            notify(tr('Забег завершён. Общие итоги готовы.'));
          }}
        >
          {finishArmed ? tr('Подтвердить завершение') : tr('Завершить забег и посмотреть итоги')}
        </button>
      )}
    </div>
  );
}

function GiftForm({ recipientId, groupId,topic='competition' }: { recipientId?: string; groupId?: string;topic?:string }) {
  const { state, commit, today, close, notify, groupId: activeGroupId } = useApp();
  const [messageId] = useState(() => uid('gift'));
  const group = state.groups.find(
    (g) =>
      g.memberIds.includes(SELF_ID) &&
      (recipientId ? g.memberIds.includes(recipientId) : g.id === (groupId ?? activeGroupId)),
  );
  const recipients = state.users.filter((u) => u.id !== SELF_ID && group?.memberIds.includes(u.id));
  const [selected, setSelected] = useState(
    recipients.find((u) => u.id === recipientId)?.id ?? recipients[0]?.id ?? '',
  );
  const [sticker, setSticker] = useState('art:finish-02');
  const [text, setText] = useState(tr('Отличный результат! Так держать.'));
  const sentToday = state.messages.filter(
    (m) => m.authorId === SELF_ID && m.gift && todayInMoscow(new Date(m.createdAt)) === today,
  ).length;
  async function send(event: FormEvent) {
    event.preventDefault();
    if (
      !group ||
      !recipients.some((u) => u.id === selected) ||
      selected === SELF_ID ||
      sentToday >= (state.rewardRules?.giftLimit??5)
    )
      return;
    const message = {
      id: messageId,
      groupId: group.id,
      topic,
      authorId: SELF_ID,
      body: text.trim() || tr('Ты молодец!'),
      createdAt: new Date().toISOString(),
      gift: { recipientId: selected, sticker },
    };
    if (
      !(await commit(
        {
          type: 'message.send',
          id: message.id,
          groupId: message.groupId,
          topic: message.topic,
          body: message.body,
          gift: message.gift,
        },
        (current) => ({ ...current, messages: [...current.messages, message] }),
      ))
    )
      return;
    close();
    notify(
      `${tr('Подарок для ')}${recipients.find((u) => u.id === selected)?.name}${tr(' появился в чате и профиле')}`,
    );
  }
  if (!recipients.length)
    return (
      <Empty icon={<Gift size={28} />} title={tr('Победы приятнее делить')}>
        {tr('Пригласи участников в свою группу, чтобы отправлять подарки.')}
      </Empty>
    );
  return (
    <form className="form-stack" onSubmit={send}>
      <p className="intro-text">{tr('Поддержи человека, который сегодня постарался.')}</p>
      <label className="field">
        <span>{tr('Кому дарим?')}</span>
        <select
          aria-label={tr('Получатель подарка')}
          value={selected}
          onChange={(e) => setSelected(e.target.value)}
        >
          {recipients.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
            </option>
          ))}
        </select>
      </label>
      <div className="art-panel"><strong>{tr('Выбери подарок')}</strong><StickerGrid selected={sticker.startsWith('art:')?sticker.slice(4):undefined} choose={s=>setSticker('art:'+s)}/></div>
      <details><summary>{tr('Классические подарки')}</summary><div className="gift-picker" role="group" aria-label={tr('Выбор стикера')}>
        {(state.stickers?.filter(x=>!x.archived)??[
          { emoji: '🏆', name: tr('Победитель') },
          { emoji: '🔥', name: tr('Огонь') },
          { emoji: '🌟', name: tr('Звезда') },
          { emoji: '👟', name: tr('Новые старты') },
        ]).map((item) => (
          <button
            type="button"
            key={item.emoji}
            aria-pressed={sticker === item.emoji}
            className={sticker === item.emoji ? 'selected' : ''}
            onClick={() => setSticker(item.emoji)}
          >
            <span>{item.emoji}</span>
            <small>{item.name}</small>
            {sticker === item.emoji && <Check size={14} />}
          </button>
        ))}
      </div></details>
      <label className="field">
        <span>
          {tr('Тёплые слова')}<span className="optional">{tr('необязательно')}</span>
        </span>
        <textarea
          aria-label={tr('Поздравление')}
          rows={2}
          maxLength={300}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </label>
      <button type="submit" className="button button-primary button-full" disabled={sentToday >= (state.rewardRules?.giftLimit??5)}>
        <Gift size={18} />
        {sentToday >= (state.rewardRules?.giftLimit??5) ? tr('Сегодняшние подарки закончились') : tr('Подарить и поздравить')}
      </button>
      <p className="muted small">
        {tr('Подарки бесплатные. Сегодня отправлено ')}{sentToday}{tr(' из ')}{state.rewardRules?.giftLimit??5}{tr('. Самому себе подарить нельзя.')}
      </p>
    </form>
  );
}

function ProfileDetail({ id }: { id: string }) {
  const { state, commit, account, rankingPeriod, close, notify, open } = useApp();
  const [version] = useState(account?.snapshot.viewer.version);
  const user = state.users.find((u) => u.id === id);
  const [name, setName] = useState(user?.name ?? '');
  const [city, setCity] = useState(user?.city ?? '');
  const cities:Record<string,string[]>=cityCatalogue;const [region,R]=useState(user?.region??'');
  const [company, setCompany] = useState(user?.company ?? '');
  const [division, setDivision] = useState(user?.division ?? '');
  const [team, setTeam] = useState(user?.team ?? '');
  const [gender, setGender] = useState<'female' | 'male' | null>(user?.gender ?? null);
  const [age, setAge] = useState(user?.age?.toString() ?? '');
  const [photo, setPhoto] = useState<string | null>();
  const [photoBusy, setPhotoBusy] = useState(false);
  const [error, setError] = useState('');
  if (!user) return null;
  const runs = state.trainings.filter((t) => t.userId === id);
  const data =
    (id !== SELF_ID && account ? account.snapshot.stats[rankingPeriod][id] : undefined) ??
    totals(runs);
  const level = state.users.find(u=>u.id===id)?.level??levelInfo(id === SELF_ID ? state.earnedRunIds.length : runs.length);
  const gifts = state.messages.filter((m) => m.gift?.recipientId === id);
  if (id !== SELF_ID)
    return (
      <div className="detail-stack">
        <div className="profile-mini">
          <Avatar user={user} size="large" />
          <h2>{user.name}</h2>
          <p className="muted">{[user.company, user.city].filter(Boolean).join(' · ')}</p>
          {!account && (
            <span className="status status-ahead">
              <Sparkles size={13} />
              {tr('Уровень ')}{level.level}
            </span>
          )}
          {account && (
            <p className="muted small">
              {rankingPeriod === 'week' ? tr('За эту неделю') : tr('За этот месяц')}
            </p>
          )}
        </div>
        <div className="profile-stats">
          <div>
            <strong>{numberRu(data.distance / 1000)}</strong>
            <span>{tr('километров')}</span>
          </div>
          <div>
            <strong>{data.runs}</strong>
            <span>{tr('пробежек')}</span>
          </div>
          <div>
            <strong>{gifts.length}</strong>
            <span>{tr('подарков')}</span>
          </div>
        </div>
        {gifts.length > 0 && (
          <div className="received-gifts">
            {gifts.map((g) => (
              <div className="gift-tile card" key={g.id}>
                <span><GiftArt value={g.gift?.sticker}/></span>
                <small>{tr('От ')}{state.users.find((u) => u.id === g.authorId)?.name}</small>
              </div>
            ))}
          </div>
        )}
        {account&&<button className="button button-secondary" onClick={()=>open({type:'event',recipientId:id})}>{tr('Позвать на совместную пробежку')}</button>}
        <button
          type="button"
          className="button button-primary button-full"
          onClick={() => open({ type: 'gift', recipientId: id })}
        >
          <Gift size={18} />
          {tr('Подарить стикер')}
        </button>
      </div>
    );
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) {
      setError(tr('Добавь имя, чтобы команда тебя узнала'));
      return;
    }
    if (
      !(await commit(
        {
          type: 'profile.save',
          name: name.trim(),
          city: city.trim(),region,
          version,
          company: company.trim(),
          division: division.trim(),
          gender,
          age: age ? Number(age) : null,
          ...(photo !== undefined ? { photo } : {}),
        },
        (current) => ({
          ...current,
          users: current.users.map((u) =>
            u.id === SELF_ID
              ? {
                  ...u,
                  name: name.trim(),
                  city: city.trim(),
                  company,
                  division,
                  team,
                  gender,
                  age: age ? Number(age) : null,
                  photo: photo === undefined ? u.photo : photo || undefined,
                }
              : u,
          ),
        }),
      ))
    )
      return;
    close();
    notify(tr('Профиль обновлён'));
  }
  return (
    <form className="form-stack" onSubmit={save}>
      <ProfilePhoto user={user} photo={photo} onChange={setPhoto} onBusy={setPhotoBusy} />
      <label className="field">
        <span>{tr('Имя')}</span>
        <input
          aria-label={tr('Имя')}
          maxLength={60}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      {account&&<label className="field"><span>{tr('Регион')}</span><select aria-label={tr('Регион')} value={region} onChange={e=>{R(e.target.value);setCity("")}}><option value="">{tr('Не выбран')}</option>{Object.keys(cities).map(r=><option key={r}>{r}</option>)}</select></label>}
      <datalist id="v42-cities">{(region?cities[region]??[]:Object.values(cities).flat()).map((v,i)=><option key={i} value={v}/>)}</datalist>
      <label className="field">
        <span>{tr('Город')}</span>
        <input
          aria-label={tr('Город')}
          maxLength={60}
          list="v42-cities" value={city}
          onChange={(e) => setCity(e.target.value)}
        />
      </label>
      <div className="form-two">
        <label className="field">
          <span>{tr('Пол')}</span>
          <select
            aria-label={tr('Пол')}
            value={gender ?? ''}
            onChange={(e) =>
              setGender(
                e.target.value === 'male' ? 'male' : e.target.value === 'female' ? 'female' : null,
              )
            }
          >
            <option value="">{tr('Не указан')}</option>
            <option value="female">{tr('Женский')}</option>
            <option value="male">{tr('Мужской')}</option>
          </select>
        </label>
        <label className="field">
          <span>{tr('Возраст, лет')}</span>
          <input
            type="number"
            inputMode="numeric"
            min="1"
            max="120"
            value={age}
            onChange={(e) => setAge(e.target.value)}
            placeholder={tr('Не указан')}
          />
        </label>
      </div>
      {account && (
        <div className="form-two">
          <label className="field">
            <span>{tr('Компания')}</span>
            <input
              maxLength={80}
              list="club-companies"
              value={company}
              onChange={(e) => {setCompany(e.target.value);setDivision('')}}
            />
            <datalist id="club-companies">
              {[...new Set([...state.users.map((u)=>u.company),...(state.directory??[]).filter(d=>!d.archived&&d.state!=='rejected').map(d=>d.company)].filter(Boolean))].map((v) => (
                <option key={v} value={v} />
              ))}
            </datalist>
          </label>
          <label className="field">
            <span>{tr('Подразделение')}</span>
            <input
              maxLength={80}
              list="club-divisions"
              value={division}
              onChange={(e) => setDivision(e.target.value)}
            />
            <datalist id="club-divisions">
              {[
                ...new Set(
                  state.users
                    .filter((u) => u.company === company)
                    .map((u) => u.division).concat((state.directory??[]).filter(d=>!d.archived&&d.state!=='rejected'&&d.company===company).map(d=>d.division))
                    .filter(Boolean),
                ),
              ].map((v) => (
                <option key={v} value={v} />
              ))}
            </datalist>
          </label>
        </div>
      )}
      {account && (
        <small className="muted">
          {tr('Пол и возраст видны только тебе. Фото, компанию и подразделение видят участники твоих групп.')}
        </small>
      )}
      {!account && (
        <>
          <div className="form-two">
            <label className="field">
              <span>{tr('Компания')}</span>
              <select
                aria-label={tr('Компания')}
                value={company}
                onChange={(e) => {
                  setCompany(e.target.value);
                  setDivision('');
                }}
              >
                <option value="">{tr('Не выбрана')}</option>
                <option value="Регион 42">{tr('Регион 42')}</option>
                <option value="Старт">{tr('Старт')}</option>
              </select>
            </label>
            <label className="field">
              <span>{tr('Подразделение')}</span>
              <select
                aria-label={tr('Подразделение')}
                value={division}
                disabled={!company}
                onChange={(e) => setDivision(e.target.value)}
              >
                <option value="">{tr('Не выбрано')}</option>
                {(company === 'Регион 42' ? ['Продукт', 'Дизайн'] : ['Разработка']).map((d) => (
                  <option key={d} value={d}>{tr(d)}</option>
                ))}
              </select>
            </label>
          </div>
          <label className="field">
            <span>{tr('Команда · атрибут демо-группы')}</span>
            <select aria-label={tr('Команда')} value={team} onChange={(e) => setTeam(e.target.value)}>
              <option value="">{tr('Не определена')}</option>
              <option value="Восток">{tr('Восток')}</option>
              <option value="Запад">{tr('Запад')}</option>
            </select>
          </label>
        </>
      )}
      <FormError text={error} />
      <button
        type="submit"
        className="button button-primary button-full"
        disabled={photoBusy || account?.saving}
      >
        <Check size={18} />
        {photoBusy ? tr('Подготовка фото…') : tr('Сохранить профиль')}
      </button>
    </form>
  );
}

function Notifications() {
  const { state, account, today, open,commit } = useApp();
  const alerts=state.notices??[];const top=alerts[0]?.id;
  useEffect(()=>{if(top&&alerts.some(a=>a.unread))void commit({type:"notices.read",through:top},s=>s)},[top]);
  const own = inRange(state.trainings, bounds('week', today).start, today, [SELF_ID]);
  const upcoming = state.events.filter(
    (e) => e.date >= today && e.status === 'upcoming' && e.participantIds.includes(SELF_ID),
  );
  return (
    <div className="detail-stack">
      {account&&<PushSettings/>}
      {alerts.map(n=><div className="notification-card" key={n.id}><div><strong>{n.title}</strong><p>{n.body}</p>{n.eventId&&<button type="button" className="text-button" onClick={()=>open({type:"event-detail",id:n.eventId})}>{tr('Открыть забег')}</button>}</div></div>)}
      <div className="notification-card">
        <span className="mini-icon sage">
          <Footprints size={20} />
        </span>
        <div>
          <strong>{tr('На этой неделе ты в движении')}</strong>
          <p>
            {valueLabel('distance', totals(own).distance)} · {valueLabel('runs', own.length)}{tr('. Всё это — твои шаги вперёд.')}
          </p>
        </div>
      </div>
      {upcoming.map((event) => (
        <button
          type="button"
          className="notification-card"
          key={event.id}
          onClick={() => open({ type: 'event-detail', id: event.id })}
        >
          <span className="mini-icon peach">
            <CalendarDays size={20} />
          </span>
          <span>
            <strong>{event.title}</strong>
            <span>
              {displayDate(event.date)} · {event.time}{tr('. Ты в списке участников.')}
            </span>
          </span>
        </button>
      ))}
      <p className="muted small">
        {account ? tr('Статистика по сохранённым пробежкам.') : tr('Лента демонстрационной версии.')}
      </p>
    </div>
  );
}

function About() {
  const { account } = useApp();
  if (account)
    return (
      <div className="detail-stack">
        <h2>MasterRunning</h2>
        <p>
          {tr('Тренировки, цели, настройки и сообщения сохраняются в аккаунте. Войти в него можно с другого устройства.')}
        </p>
        <p className="muted small">
          <a href="/release-notes.html" target="_blank" rel="noreferrer">{tr('Что работает в MasterRunning')}</a> · <a href="/sources.html" target="_blank" rel="noreferrer">{tr('Источники карт и справочников')}</a>
        </p>
      </div>
    );
  return (
    <div className="detail-stack">
      <div className="form-illustration">
        <Footprints size={36} />
      </div>
      <h2>{tr('В своём темпе. Вместе.')}</h2>
      <p>
        {tr('Первый интерактивный макет MasterRunning по ТЗ 4.0: проверить простоту записи тренировки, прогресс, групповой рейтинг и совместные старты.')}
      </p>
      <div className="info-card">
        <ShieldCheck size={21} />
        <p>
          {tr('Все участники и результаты — демонстрационные. Изменения сохраняются в этом браузере. Учётных записей и серверной синхронизации пока нет.')}
        </p>
      </div>
      <p className="muted small">
        {tr('Карта схематичная. GPS, Android/iOS, DeepSeek, импорт с часов, push и реальная отправка приглашений — следующий этап разработки.')}
      </p>
      <p className="muted small">
        {tr('Действующие правила начисления опыта доступны в профиле. Максимум — 99 уровней. Достигнутый уровень при удалении записи сохраняется.')}
      </p>
      <p className="muted small">{tr('Адрес приложения — master-running.com.')}</p>
    </div>
  );
}
