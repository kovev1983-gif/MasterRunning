import { tr, locale, language } from '../domain/i18n.ts';
import {GroupChallenges} from '../GroupChallenges';
import {GroupOrganizations} from '../GroupOrganizations';
import {MyContestDrafts,TeamInviteCard} from '../ContestManagement';
import { ContestExplorer } from '../ContestExplorer';
import { ClubFeed } from '../ClubFeed';
import { LeaguePanel } from '../LeaguePanel';
import {RichChat} from '../GameEmotes';
import {useChatArt,StickerArt,GiftArt,ChatPalette,PickerButton} from '../SportArt';
import {patternStyle} from '../ChatAppearance';
import {TeamChat} from '../TeamChat';
import {PublicGroups} from '../PublicGroups';
import {
  Check,
  ChevronRight,
  Gift,
  Link2,
  MessageCircle,
  Plus,
  Send,
  Trophy,
  Users,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Avatar, Empty, IconButton, MemberStack, SectionTitle, Segmented } from '../components';
import {
  aggregate,
  bounds,
  displayDate,
  inRange,
  contestMetricLabels,
  rankRows,
  SELF_ID,
  valueLabel,
} from '../domain/analytics';
import type { Aggregation, Competition, Metric } from '../domain/types';
import type { RankRow } from '../domain/analytics';
import { canManage, GroupSettings } from '../GroupSettings';
import { groupMetric } from '../account';
import { uid, useApp } from '../store';

const memberPlural = new Intl.PluralRules('ru');
function memberCount(n: number) {
  if (language === 'en') return n + (n === 1 ? ' member' : ' members');
  const form = memberPlural.select(n);
  return n + ' ' + (form === 'one' ? tr('участник') : form === 'few' ? tr('участника') : tr('участников'));
}
const metricOptions: { value: Metric; label: string }[] = [
  { value: 'distance', get label() { return tr('Километры'); } },
  { value: 'duration', get label() { return tr('Время'); } },
  { value: 'pace', get label() { return tr('Темп'); } },
  { value: 'runs', get label() { return tr('Пробежки'); } },
];
export const aggregationLabels: Record<Aggregation, string> = {
  get sum() { return tr('Сумма'); },
  get avg_participant() { return tr('На участника'); },
  get avg_active() { return tr('На активного'); },
};

export function Leaderboard({
  rows,
  metric,
  compact = false,
}: {
  rows: RankRow[];
  metric: import('../domain/types').ContestMetric;
  compact?: boolean;
}) {
  const { state, open, account } = useApp();
  const leader = rows.find((row) => row.value !== null)?.value ?? 0;
  return (
    <div className={`leaderboard ${compact ? 'leaderboard-compact' : ''}`}>
      <div className="leaderboard-label">
        <span>{tr('Место · ')}{rows.some((r) => r.id !== r.memberIds[0]) ? tr('команда') : tr('участник')}</span>
        <span>{contestMetricLabels[metric]}</span>
      </div>
      {rows.length ? (
        rows.map((row) => {
          const user =
            row.memberIds.length === 1 && row.id === row.memberIds[0]
              ? state.users.find((u) => u.id === row.memberIds[0])
              : undefined;
          const self = row.memberIds.includes(SELF_ID);
          const delta = row.value === null ? null : Math.abs(leader - row.value);
          const content = (
            <>
              <span className={`rank-number rank-${row.rank}`}>
                {row.value === null ? '—' : row.rank}
              </span>
              {user ? (
                <Avatar user={user} size="small" />
              ) : (
                <span className="avatar avatar-small avatar-sage">
                  <Users size={16} />
                </span>
              )}
              <span className="rank-name">
                <strong>
                  {row.name}
                  {self && <span className="you-label">{user ? tr('ты') : tr('твоя команда')}</span>}
                </strong>
                <small>{user ? (account ? user.company : tr(user.company)) : memberCount(row.memberIds.length)}{!user&&row.active!=null?tr(' · активных ')+row.active:''}</small>
              </span>
              <span className="rank-value">
                <strong>{valueLabel(metric, row.value, metric !== 'runs')}</strong>
                <small>
                  {row.value === null
                    ? tr('Нет времени')
                    : delta === 0
                      ? (row.value===0?tr('Пока без результата'):tr('Лидер'))
                      : `${metric === 'pace' ? '+' : '−'}${valueLabel(metric, delta)}`}
                </small>
              </span>
              {user && <ChevronRight size={13} />}
            </>
          );
          return user ? (
            <button
              key={row.id}
              type="button"
              className={`rank-row ${self ? 'rank-self' : ''}`}
              onClick={() => open({ type: 'profile', id: user.id })}
            >
              {content}
            </button>
          ) : (
            <div key={row.id} className={`rank-row ${self ? 'rank-self' : ''}`}>
              {content}
            </div>
          );
        })
      ) : (
        <Empty title={tr('Старт впереди')}>{tr('Результаты появятся после первой пробежки.')}</Empty>
      )}
    </div>
  );
}

export function Groups() {
  const {
    state,
    groupId,
    setGroupId,
    groupTab,
    setGroupTab,
    open,
    today,
    account,
    rankingPeriod: period,
    setRankingPeriod: setPeriod,
  } = useApp();
  const [metric, setMetric] = useState<Metric>('distance');
  const [selectedSlice, setSlice] = useState('all');
  const [mode, setMode] = useState<Aggregation>('sum');
  const myGroups = state.groups.filter((g) => g.memberIds.includes(SELF_ID));
  const group = myGroups.find((g) => g.id === groupId) ?? myGroups[0];
  if (!group)
    return (
      <div className="page">
        <h1>{tr('Группы')}</h1><PublicGroups/>
        <Empty
          icon={<Users size={28} />}
          title={tr('Свои люди — рядом')}
          action={tr('Создать группу')}
          onAction={() => open({ type: 'group' })}
        >
          {tr('Собери команду, и пусть каждый километр станет общим достижением.')}
        </Empty>
      </div>
    );
  const users = state.users.filter((u) => group.memberIds.includes(u.id));
  const range = bounds(period, today);
  const trainings = inRange(state.trainings, range.start, today);
  const attributes = group.attributes?.filter((a) => !a.archived) ?? [];
  const attr = attributes.find((a) => a.id === selectedSlice);
  const slice =
    account && !attr && !['company', 'division'].includes(selectedSlice) ? 'all' : selectedSlice;
  const demoKey = slice as 'company' | 'division' | 'team';
  const buckets: { id: string; name: string; memberIds: string[] }[] =
    slice === 'all'
      ? users.map((u) => ({ id: u.id, name: u.name, memberIds: [u.id] }))
      : attr
        ? attr.options
            .filter((o) => !o.archived)
            .map((o) => ({
              id: o.id,
              name: o.label,
              memberIds: users.filter((u) => attr.choices[u.id] === o.id).map((u) => u.id),
            }))
            .filter((b) => b.memberIds.length)
        : [...new Set(users.map((u) => u[demoKey]).filter(Boolean))].map((value) => ({
            id: value,
            name: account ? value : tr(value),
            memberIds: users.filter((u) => u[demoKey] === value).map((u) => u.id),
          }));
  const rows = rankRows(
    buckets.map((bucket) => ({
      ...bucket,
      value: account
        ? groupMetric(
            account.snapshot.stats[period],
            bucket.memberIds,
            metric,
            slice === 'all' ? 'sum' : mode,
          )
        : aggregate(trainings, metric, slice === 'all' ? 'sum' : mode, bucket.memberIds),
    })),
    metric,
  );
  return (
    <div className={`page groups-page ${groupTab === 'chat' ? 'chat-page' : ''}`}>
      <div className="page-title">
        <div>
          <h1>{groupTab === 'chat' ? group.name : tr('Группы')}</h1>
        </div>
        <IconButton
          label={tr('Создать группу')}
          className="filled"
          onClick={() => open({ type: 'group' })}
        >
          <Plus size={22} />
        </IconButton>
      </div>
      {groupTab!=='chat'&&<PublicGroups/>}
      {myGroups.length > 1 && (
        <div className="group-pills" role="group" aria-label={tr('Выбор группы')}>
          {myGroups.map((g) => (
            <button
              type="button"
              key={g.id}
              aria-pressed={group.id === g.id}
              className={`chip ${group.id === g.id ? 'chip-selected' : ''}`}
              onClick={() => setGroupId(g.id)}
            >
              {g.name}
            </button>
          ))}
        </div>
      )}
      <div className="group-layout">
        {groupTab !== 'chat' && (
          <section className="group-hero card">
            <div className="group-hero-title">
              <span className="group-mark">
                <Users size={24} />
              </span>
              <div>
                <h2>{group.name}</h2>
                <span className="muted small">
                  {memberCount(group.memberIds.length)} ·{' '}
                  {canManage(group) ? tr('ты администратор') : tr('твоя команда')}
                </span>
              </div>
            </div>
            <p>{group.description}</p>
            <div className="row between">
              <MemberStack users={users} />
              <button
                type="button"
                className="text-button"
                onClick={() => open({ type: 'invite', id: group.id })}
              >
                <Link2 size={15} />
                {tr('Пригласить')}
              </button>
            </div>
          </section>
        )}
        <div className="group-workspace">
          <Segmented
            value={groupTab}
            onChange={setGroupTab}
            label={tr('Раздел группы')}
            className="group-tabs"
            options={[
              { value: 'rating', label: tr('Рейтинг') },
              { value: 'feed', label: tr('Лента') },
              { value: 'chat', label: tr('Чат') },
              { value: 'members', label: tr('Участники') },
            ]}
          />
          {groupTab === 'rating' && (
            <>
              <div className="row between rating-toolbar">
                <h2>{tr('Табло команды')}</h2>
                <select
                  aria-label={tr('Период рейтинга')}
                  value={period}
                  className="select-inline"
                  onChange={(e) => setPeriod(e.target.value as 'week' | 'month')}
                >
                  <option value="week">{tr('Неделя')}</option>
                  <option value="month">{tr('Месяц')}</option>
                </select>
              </div>
              <Segmented
                value={metric}
                options={metricOptions}
                onChange={setMetric}
                label={tr('Метрика рейтинга')}
                className="metric-tabs"
              />
              {(!account ||
                attributes.length > 0 ||
                users.some((u) => u.company || u.division)) && (
                <div className="rating-filters">
                  <select
                    aria-label={tr('Разрез рейтинга')}
                    value={slice}
                    onChange={(e) => setSlice(e.target.value as typeof slice)}
                  >
                    <option value="all">{tr('Все участники')}</option>
                    {(!account || users.some((u) => u.company)) && (
                      <option value="company">{tr('По компании')}</option>
                    )}
                    {(!account || users.some((u) => u.division)) && (
                      <option value="division">{tr('По подразделению')}</option>
                    )}
                    {account ? (
                      attributes.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))
                    ) : (
                      <option value="team">{tr('Восток / Запад')}</option>
                    )}
                  </select>
                  {slice !== 'all' && metric !== 'pace' && (
                    <select
                      aria-label={tr('Режим агрегации рейтинга')}
                      value={mode}
                      onChange={(e) => setMode(e.target.value as Aggregation)}
                    >
                      <option value="sum">{tr('Сумма')}</option>
                      <option value="avg_participant">{tr('На участника')}</option>
                      <option value="avg_active">{tr('На активного')}</option>
                    </select>
                  )}
                </div>
              )}
              <Leaderboard rows={rows} metric={metric} />
              {account&&<GroupChallenges key={group.id} group={group}/>}
              <p className="muted small note">
                {displayDate(range.start)} — {displayDate(range.end)}
                {metric === 'pace'
                  ? tr(' · Меньше — лучше. Темп взвешен по дистанции пробежек со временем.')
                  : tr(' · При равенстве — одинаковое место.')}
              </p>
            </>
          )}
          {groupTab === 'feed' && <ClubFeed key={group.id} group={group}/>}
          {groupTab === 'chat' && (account?<TeamChat key={group.id} gid={group.id}/>:<GroupChat key={group.id} groupId={group.id} />)}
          {groupTab === 'members' && (
            <>
              <SectionTitle>{tr('Участники группы')}</SectionTitle>
              <div className="member-list">
                {users.map((user) => (
                  <button
                    type="button"
                    className="member-row card"
                    key={user.id}
                    onClick={() => open({ type: 'profile', id: user.id })}
                  >
                    <Avatar user={user} />
                    <span>
                      <strong>
                        {user.name}
                        {user.id === SELF_ID ? tr(' · ты') : ''}
                      </strong>
                      <small>
                        {account
                          ? [
                              user.company,
                              ...attributes.map(
                                (a) =>
                                  a.options.find((o) => !o.archived && o.id === a.choices[user.id])
                                    ?.label,
                              ),
                            ]
                              .filter(Boolean)
                              .join(' · ')
                          : [user.company, user.team].filter(Boolean).map(tr).join(' · ')}
                      </small>
                    </span>
                    {user.id === group.ownerId || group.adminIds?.includes(user.id) ? (
                      <span className="status status-ontrack">
                        {user.id === group.ownerId ? tr('Владелец') : tr('Админ')}
                      </span>
                    ) : (
                      <ChevronRight size={16} />
                    )}
                  </button>
                ))}
              </div>
              {account&&<GroupOrganizations key={group.id+'-'+(state.myOrganizations?.find(o=>o.groupId===group.id)?.divisionId??'none')} group={group}/>}
              {account && <GroupSettings key={group.id} group={group} />}
              {!account && group.ownerId === SELF_ID && (
                <p className="muted small note">
                  {tr('В макете доступны два значения атрибута «Команда»: Восток и Запад. Свою команду можно сменить в профиле.')}
                </p>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export function GroupChat({ groupId }: { groupId: string }) {
  const { state, commit, open } = useApp();
  const [topic, setTopic] = useState<'general' | 'events' | 'competition'>('general');
  const [text, setText] = useState('');
  const media=useChatArt(text,setText,groupId+'/'+topic);
  const messageId = useRef(uid('msg'));
  const history = useRef<HTMLDivElement>(null);
  const messages = state.messages.filter((m) => m.groupId === groupId && m.topic === topic);
  useEffect(() => {
    if (history.current) history.current.scrollTop = history.current.scrollHeight;
  }, [messages.length, topic, groupId]);
  async function send(event: React.FormEvent) {
    event.preventDefault();
    const body = text.trim();
    if (!body&&!media.sticker) return;
    const id = messageId.current;
    const message = {
      id,
      groupId,
      topic,
      authorId: SELF_ID,
      stickerId:media.sticker||undefined, body,
      createdAt: new Date().toISOString(),
    };
    if (
      !(await commit({ type: 'message.send', id, groupId, topic, body,stickerId:media.sticker||undefined }, (current) => ({
        ...current,
        messages: [...current.messages, message],
      })))
    )
      return;
    media.reset();messageId.current = uid('msg');
    setText('');
  }
  return (
    <div className="group-chat">
      <div className="topic-tabs" role="group" aria-label={tr('Темы чата')}>
        {(
          [
            { value: 'general', label: tr('Общий') },
            { value: 'events', label: tr('Наши забеги') },
            { value: 'competition', label: tr('Соревнования') },
          ] as const
        ).map((t) => (
          <button
            type="button"
            key={t.value}
            aria-pressed={topic === t.value}
            className={topic === t.value ? 'active' : ''}
            onClick={() => setTopic(t.value)}
          >
            # {t.label}
          </button>
        ))}
      </div>
      <div
        ref={history} style={patternStyle(state)}
        className={`chat-history ${state.chatPattern ? 'chat-pattern' : ''}`}
        role="log"
        aria-label={tr('Сообщения группы')}
        aria-live="polite"
      >
        {messages.length ? (
          messages.map((message) => {
            const self = message.authorId === SELF_ID;
            const author = state.users.find((u) => u.id === message.authorId);
            return (
              <div key={message.id} className={`chat-line ${self ? 'chat-own' : ''}`}>
                {!self && <Avatar user={author} size="small" />}
                <div className="message-bubble">
                  {!self && <strong className="message-author">{author?.name}</strong>}
                  {message.gift && (
                    <div className="gift-in-message">
                      <span><GiftArt value={message.gift.sticker}/></span>
                      <b>{tr('Для ')}{state.users.find((u) => u.id === message.gift?.recipientId)?.name}</b>
                    </div>
                  )}
                  {message.stickerId&&<StickerArt id={message.stickerId} className="in-message"/>}{message.body&&<p><RichChat value={message.body}/></p>}
                  <span className="message-time">
                    {new Date(message.createdAt).toLocaleTimeString(locale, {
                      hour: '2-digit',
                      minute: '2-digit',
                      timeZone: 'Europe/Moscow',
                    })}
                    {self && <Check size={11} />}
                  </span>
                </div>
              </div>
            );
          })
        ) : (
          <Empty icon={<MessageCircle size={25} />} title={tr('Начни разговор')}>
            {tr('Эта тема пока ждёт первого сообщения.')}
          </Empty>
        )}
      </div>
      <ChatPalette media={media}/><form className="chat-composer" style={patternStyle(state)} onSubmit={send}><PickerButton media={media}/>
        <IconButton label={tr('Подарить стикер')} onClick={() => open({ type: 'gift', id: groupId,topic })}>
          <Gift size={21} />
        </IconButton>
        <input
          ref={media.input} aria-label={tr('Сообщение')}
          placeholder={tr('Сообщение…')}
          value={text}
          maxLength={2000}
          onChange={(e) => setText(e.target.value)}
        />
        <button
          type="submit"
          className="icon-button filled"
          aria-label={tr('Отправить сообщение')}
          disabled={!text.trim()&&!media.sticker}
        >
          <Send size={18} />
        </button>
      </form>
    </div>
  );
}

export function competitionRows(
  competition: Competition,
  state: ReturnType<typeof useApp>['state'],
  today: string,
): RankRow[] {
  if (competition.standings) return competition.standings;
  const end = competition.end < today ? competition.end : today;
  const trainings = inRange(state.trainings, competition.start, end);
  if (competition.scope === 'inter') {
    return rankRows(
      competition.groupIds.map((id) => {
        const memberIds = competition.memberSnapshots[id] ?? [];
        return {
          id,
          name: state.groups.find((g) => g.id === id)?.name ?? tr('Группа'),
          memberIds,
          value: aggregate(trainings, competition.metric, competition.aggregation, memberIds),
        };
      }),
      competition.metric,
    );
  }
  const ids = competition.memberSnapshots[competition.groupId] ?? [];
  const users = state.users.filter((u) => ids.includes(u.id));
  const buckets =
    competition.basis === 'team'
      ? [...new Set(users.map((u) => u.team).filter(Boolean))].map((team) => ({
          id: team,
          name: tr(team),
          memberIds: users.filter((u) => u.team === team).map((u) => u.id),
        }))
      : users.map((user) => ({ id: user.id, name: user.name, memberIds: [user.id] }));
  return rankRows(
    buckets.map((row) => ({
      ...row,
      value: aggregate(trainings, competition.metric, competition.aggregation, row.memberIds),
    })),
    competition.metric,
  );
}

export function Competitions() {
  const { state, today, open, account, contestView, setContestView } = useApp();
  const canCreate = state.groups.some(canManage);
  const {scope,status}=contestView;
  const setScope=(scope:typeof contestView.scope)=>setContestView(v=>({...v,scope,status:scope==='league'?'active':v.status}));
  const setStatus=(status:typeof contestView.status)=>setContestView(v=>({...v,status}));
  const items = state.competitions.filter(
    (c) =>
      c.scope === scope &&
      (status==='archived' ? c.archived : !c.archived && (status==='finished' ? c.cancelled || c.end<today : status==='active' && !c.cancelled && c.end>=today)) &&
      (account || c.groupIds.some((id) =>
        state.groups.some((g) => g.id === id && g.memberIds.includes(SELF_ID)),
      )),
  );
  return (
    <div className="page">
      <div className="page-title">
        <div>
          <h1>{tr('Конкурсы групп')}</h1>
        </div>
        {canCreate && scope!=='league' && (
          <IconButton
            label={tr('Создать соревнование')}
            className="filled"
            onClick={() => open({ type: 'competition' })}
          >
            <Plus size={22} />
          </IconButton>
        )}
      </div>
      {(status!=='drafts'||scope==='league')&&(
        <Segmented
          value={scope}
          onChange={setScope}
          label={tr('Тип соревнований')}
          options={[
            { value: 'intra', label: tr('Внутри группы') },
            { value: 'inter', label: tr('Между группами') },
            { value: 'league', label: tr('Лиги') },
          ]}
        />
      )}
      {scope==='league' ? <LeaguePanel/> : <>
      <div className="inline-tabs contest-status-tabs" role="group" aria-label={tr('Статус соревнований')}>
        {([['active',tr('Текущие')],['finished',tr('Итоги')],...(account?[['archived',tr('Архив')]]:[]),...(account&&canCreate?[['drafts',tr('Черновики')]]:[])] as [typeof status,string][]).map(([k,label])=><button key={k} type="button" className={status===k?'active':''} aria-pressed={status===k} onClick={()=>setStatus(k)}>{label}{k==='drafts'&&!!state.competitionDrafts?.length?' · '+state.competitionDrafts.length:''}</button>)}
      </div>
      {status==='drafts'&&<MyContestDrafts/>}
      {status==='active'&&!!state.contestInvitations?.length&&<section className="contest-inbox" aria-label={tr('Приглашения командам')}>{state.contestInvitations.map(inv=><TeamInviteCard key={inv.id+':'+inv.teamId} invite={inv}/>)}</section>}
      {items.length > 0 && <ContestExplorer items={items} getRows={c=>competitionRows(c,state,today)}/>}
      {status!=='drafts'&&!items.length && (
        <Empty
          icon={<Trophy size={28} />}
          title={
            status==='archived'?tr('В архиве пока нет соревнований'):status === 'finished' ? tr('Завершённых соревнований пока нет') : tr('Соревнований пока нет')
          }
          action={canCreate && status === 'active' ? tr('Создать соревнование') : undefined}
          onAction={() => open({ type: 'competition' })}
        >
          {status==='archived'?tr('Сюда организатор может перенести завершённые и отменённые соревнования.'):status === 'finished'
            ? tr('Здесь сохраняются итоговые места.')
            : canCreate
              ? tr('Выбери группу, период и метрику.')
              : tr('Соревнование может открыть администратор группы.')}
        </Empty>
      )}
      {!account && scope === 'inter' && (
        <p className="muted small note">
          {tr('Показано демо-соревнование двух команд. Реальные приглашения и подтверждения администраторов появятся с сервером.')}
        </p>
      )}
      </>}
    </div>
  );
}
