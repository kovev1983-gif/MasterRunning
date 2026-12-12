import { tr, translateEnglish, language } from '../domain/i18n.ts';
import { addDays, bounds, SELF_ID } from '../domain/analytics.ts';
import type { AppState, Training } from '../domain/types.ts';

export function createSeed(today: string, text = tr): AppState {
  const week = bounds('week', today);
  const month = bounds('month', today);
  const users = [
    {
      id: 'me',
      name: text('Женя'),
      color: 'sage',
      company: 'Регион 42',
      division: 'Продукт',
      team: 'Восток',
      city: text('Москва'),
    },
    {
      id: 'anna',
      name: text('Анна Смирнова'),
      color: 'peach',
      company: 'Регион 42',
      division: 'Дизайн',
      team: 'Запад',
      city: text('Москва'),
    },
    {
      id: 'max',
      name: text('Максим Волков'),
      color: 'blue',
      company: 'Регион 42',
      division: 'Продукт',
      team: 'Восток',
      city: text('Москва'),
    },
    {
      id: 'dasha',
      name: text('Дарья Белова'),
      color: 'pink',
      company: 'Старт',
      division: 'Разработка',
      team: 'Запад',
      city: text('Москва'),
    },
    {
      id: 'ilya',
      name: text('Илья Кузнецов'),
      color: 'lilac',
      company: 'Старт',
      division: 'Разработка',
      team: 'Восток',
      city: text('Москва'),
    },
    {
      id: 'olga',
      name: text('Ольга Миронова'),
      color: 'yellow',
      company: 'Регион 42',
      division: 'Дизайн',
      team: 'Запад',
      city: text('Москва'),
    },
    {
      id: 'pavel',
      name: text('Павел Соколов'),
      color: 'blue',
      company: 'Старт',
      division: 'Разработка',
      team: 'Восток',
      city: text('Москва'),
    },
    {
      id: 'kate',
      name: text('Катя Орлова'),
      color: 'peach',
      company: 'Регион 42',
      division: 'Продукт',
      team: 'Запад',
      city: text('Москва'),
    },
  ];
  const trainings: Training[] = [];
  const distances = [9800, 8000, 10000, 0, 8500, 11500, 0];
  const offsets = [
    -21,
    -18,
    -16,
    -14,
    -11,
    -9,
    -7,
    ...[0, 1, 2, 4, 5].map(
      (n) =>
        n + Math.round((new Date(week.start).getTime() - new Date(today).getTime()) / 86400000),
    ),
  ];
  offsets
    .filter((offset) => offset <= 0)
    .forEach((offset, index) => {
      const date = addDays(today, offset);
      const day = (new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7;
      const distanceM =
        date >= week.start
          ? distances[day] || 6000
          : [7000, 10000, 5200, 14000, 8000, 10000, 12000][index % 7];
      trainings.push({
        id: `my-${index}`,
        userId: SELF_ID,
        date,
        distanceM,
        durationSec: Math.round((distanceM / 1000) * 332),
        note: index % 3 ? '' : text('Легко и в удовольствие'),
        source: 'manual',
      });
    });
  users
    .filter((u) => u.id !== SELF_ID)
    .forEach((user, userIndex) => {
      for (let offset = 0; offset < 27; offset++) {
        const date = addDays(today, -offset);
        if ((offset + userIndex) % (userIndex < 2 ? 5 : 3) === 0) continue;
        const distanceM = Math.round(
          (userIndex === 0 ? 13.8 : userIndex === 1 ? 12.6 : 3.2 + userIndex * 0.35) * 1000,
        );
        trainings.push({
          id: `${user.id}-${offset}`,
          userId: user.id,
          date,
          distanceM,
          durationSec: Math.round((distanceM / 1000) * (308 + userIndex * 13)),
          note: '',
          source: 'manual',
        });
      }
    });
  const groupA = ['me', 'anna', 'max', 'dasha', 'ilya'];
  const groupB = ['olga', 'pavel', 'kate'];
  const previousSunday = addDays(week.start, -1);
  const upcomingSunday = week.end < today ? addDays(week.end, 7) : week.end;
  for (const id of ['me', 'anna', 'max', 'dasha']) {
    const found = trainings.find((t) => t.userId === id && t.date === previousSunday);
    if (found) found.eventId = 'event-finished';
    else
      trainings.push({
        id: `event-run-${id}`,
        userId: id,
        date: previousSunday,
        distanceM: 10000,
        durationSec: id === SELF_ID ? 3300 : 3120,
        note: text('Воскресный лонгран'),
        source: 'manual',
        eventId: 'event-finished',
      });
  }
  return {
    version: 1,
    users,
    trainings,
    goals: [
      { id: 'goal-month', metric: 'distance', period: 'month', target: 200000 },
      { id: 'goal-runs', metric: 'runs', period: 'week', target: 6 },
    ],
    groups: [
      {
        id: 'group-a',
        name: text('Беговая среда'),
        description:
          text('Бежим ради удовольствия. Поддерживаем друг друга и встречаемся по воскресеньям.'),
        memberIds: groupA,
        ownerId: SELF_ID,
        inviteCode: 'demo-running-together',
      },
      {
        id: 'group-b',
        name: text('На своём темпе'),
        description: text('Команда друзей, которым по пути.'),
        memberIds: groupB,
        ownerId: 'olga',
        inviteCode: 'demo-own-pace',
      },
    ],
    competitions: [
      {
        id: 'comp-east-west',
        title: text('Восток — Запад'),
        groupId: 'group-a',
        groupIds: ['group-a'],
        badge: { kind: 'icon', value: 'flag' },
        scope: 'intra',
        basis: 'team',
        metric: 'distance',
        aggregation: 'sum',
        start: month.start,
        end: month.end,
        memberSnapshots: { 'group-a': groupA },
      },
      {
        id: 'comp-month',
        title: text('Каждый километр считается'),
        groupId: 'group-a',
        groupIds: ['group-a'],
        scope: 'intra',
        basis: 'participants',
        metric: 'distance',
        aggregation: 'sum',
        start: month.start,
        end: month.end,
        memberSnapshots: { 'group-a': groupA },
      },
      {
        id: 'comp-runs',
        title: text('Постоянство — наша сила'),
        groupId: 'group-a',
        groupIds: ['group-a'],
        scope: 'intra',
        basis: 'participants',
        metric: 'runs',
        aggregation: 'sum',
        start: week.start,
        end: week.end,
        memberSnapshots: { 'group-a': groupA },
      },
      {
        id: 'comp-inter',
        title: text('Вместе до тысячи'),
        groupId: 'group-a',
        groupIds: ['group-a', 'group-b'],
        scope: 'inter',
        basis: 'participants',
        metric: 'distance',
        aggregation: 'avg_participant',
        start: month.start,
        end: month.end,
        memberSnapshots: { 'group-a': groupA, 'group-b': groupB },
      },
      {
        id: 'comp-finished',
        title: text('Наша беговая неделя'),
        groupId: 'group-a',
        groupIds: ['group-a'],
        scope: 'intra',
        basis: 'participants',
        metric: 'distance',
        aggregation: 'sum',
        start: addDays(week.start, -7),
        end: previousSunday,
        memberSnapshots: { 'group-a': groupA },
      },
    ],
    events: [
      {
        id: 'event-sunday',
        title: text('Воскресный лонгран'),
        groupId: 'group-a',
        date: upcomingSunday,
        time: '09:00',
        location: text('Парк Горького · главный вход'),
        point: { x: 52, y: 48 },
        distanceKm: 12,
        participantIds: ['anna', 'max', 'dasha', 'ilya'],
        code: 'demo-sunday-longrun',
        status: 'upcoming',
      },
      {
        id: 'event-finished',
        title: text('Утро, парк и хорошая компания'),
        groupId: 'group-a',
        date: previousSunday,
        time: '09:00',
        location: text('Парк Горького · набережная'),
        point: { x: 64, y: 61 },
        distanceKm: 10,
        participantIds: ['me', 'anna', 'max', 'dasha', 'ilya'],
        code: 'demo-previous-sunday',
        status: 'finished',
      },
    ],
    messages: [
      {
        id: 'msg-1',
        groupId: 'group-a',
        topic: 'general',
        authorId: 'anna',
        body: text('Всем доброе утро! Кто уже успел побегать? ☀️'),
        createdAt: `${today}T08:12:00+03:00`,
      },
      {
        id: 'msg-2',
        groupId: 'group-a',
        topic: 'general',
        authorId: 'max',
        body: text('Десятка готова. На улице прекрасно!'),
        createdAt: `${today}T08:16:00+03:00`,
      },
      {
        id: 'msg-3',
        groupId: 'group-a',
        topic: 'general',
        authorId: SELF_ID,
        body: text('Отличное начало дня! Увидимся в воскресенье 🙌'),
        createdAt: `${today}T08:20:00+03:00`,
      },
      {
        id: 'msg-4',
        groupId: 'group-a',
        topic: 'events',
        authorId: 'anna',
        body: text('В воскресенье в 9:00 встречаемся у главного входа в парк. Бежим спокойно, никого не бросаем.'),
        createdAt: `${today}T09:00:00+03:00`,
      },
      {
        id: 'msg-5',
        groupId: 'group-a',
        topic: 'competition',
        authorId: 'max',
        body: text('Новая неделя — новые километры. Удачи всем!'),
        createdAt: `${today}T09:10:00+03:00`,
      },
    ],
    theme: 'light',
    chatPattern: true,
    earnedRunIds: trainings.filter((t) => t.userId === SELF_ID).map((t) => t.id),
  };
}

// Demo fixtures are authored in both languages. Match the original fixture
// by ID and text so edits, new rows and all connected accounts stay untouched.
export function localizeDemo(saved: AppState, today: string): AppState {
  const original = createSeed(today, language === 'en' ? s => s : translateEnglish);
  const localized = createSeed(today);
  function localize<T extends {id: string}>(rows: T[], from: T[], to: T[], fields: (keyof T)[]) {
    const source = new Map(from.map(r => [r.id,r]));
    const target = new Map(to.map(r => [r.id,r]));
    return rows.map(r => {
      const before = source.get(r.id), after = target.get(r.id);
      if (!before || !after) return r;
      const updated = {...r};
      for (const k of fields) if (r[k] === before[k]) updated[k] = after[k];
      return updated;
    });
  }
  return {
    ...saved,
    users: localize(saved.users,original.users,localized.users,['name','city']),
    competitions: localize(saved.competitions,original.competitions,localized.competitions,['title']),
    groups: localize(saved.groups,original.groups,localized.groups,['name','description']),
    events: localize(saved.events,original.events,localized.events,['title','location']),
    messages: localize(saved.messages,original.messages,localized.messages,['body']),
    trainings: localize(saved.trainings,original.trainings,localized.trainings,['note']),
  };
}
