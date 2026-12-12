import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  aggregate,
  bounds,
  forecast,
  inRange,
  levelInfo,
  parseDuration,
  pluralRuns,
  rankRows,
  todayInMoscow,
  totals,
  validDate,
} from './analytics.ts';
import type { Training } from './types.ts';

function run(
  id: string,
  distanceM: number,
  durationSec: number | null,
  userId = 'me',
  date = '2026-12-05',
): Training {
  return { id, userId, date, distanceM, durationSec, source: 'manual', note: '' };
}

test('calendar periods cross years correctly and include leap day', () => {
  assert.deepEqual(bounds('week', '2027-01-01'), { start: '2026-12-28', end: '2027-01-03' });
  assert.deepEqual(bounds('month', '2024-02-15'), { start: '2024-02-01', end: '2024-02-29' });
  assert.deepEqual(bounds('year', '2026-12-05'), { start: '2026-01-01', end: '2026-12-31' });
  assert.equal(validDate('2026-02-30'), false);
  assert.equal(validDate('2024-02-29'), true);
});

test('today follows Moscow even before the UTC midnight', () => {
  assert.equal(todayInMoscow(new Date('2026-12-04T22:30:00Z')), '2026-12-05');
});

test('untimed runs count as distance and runs but never dilute weighted pace', () => {
  const result = totals([run('a', 10000, 3600), run('b', 5000, 1200), run('c', 20000, null)]);
  assert.deepEqual(result, { distance: 35000, duration: 4800, pace: 320, runs: 3, timedRuns: 2 });
  assert.equal(totals([run('empty-time', 10000, null)]).pace, null);
  assert.equal(totals([run('zero', 0, null)]).runs, 0);
});

test('calendar forecast includes today, excludes future and previous-period runs', () => {
  const rows = [
    run('before', 999000, null, 'me', '2026-11-30'),
    run('a', 18000, null, 'me', '2026-12-01'),
    run('b', 20000, null),
    run('future', 500000, null, 'me', '2026-12-06'),
  ];
  const result = forecast(
    { id: 'goal', metric: 'distance', period: 'month', target: 200000 },
    rows,
    '2026-12-05',
  );
  assert.equal(result.actual, 38000);
  assert.equal(result.projected, 235600);
  assert.equal(result.status, 'ahead');
  assert.equal(result.progress, 19);
  assert.equal(result.remaining, 162000);
});

test('forecasts support run count and duration, reached goals stay complete', () => {
  const rows = [run('a', 5000, 1800, 'me', '2026-12-01'), run('b', 10000, 3600)];
  const count = forecast(
    { id: 'g1', metric: 'runs', period: 'month', target: 20 },
    rows,
    '2026-12-05',
  );
  assert.equal(count.projected, 12.4);
  assert.equal(count.status, 'behind');
  const duration = forecast(
    { id: 'g2', metric: 'duration', period: 'month', target: 5400 },
    rows,
    '2026-12-05',
  );
  assert.equal(duration.status, 'complete');
  assert.equal(duration.progress, 100);
  assert.equal(duration.remaining, 0);
  assert.equal(
    forecast({ id: 'g3', metric: 'runs', period: 'month', target: 20 }, [], '2026-12-01').projected,
    0,
  );
});

test('rankings use competition ranking 1,1,3 and lower pace wins', () => {
  const rows = [
    { id: 'a', name: 'A', value: 10, memberIds: ['a'] },
    { id: 'b', name: 'B', value: 10, memberIds: ['b'] },
    { id: 'c', name: 'C', value: 8, memberIds: ['c'] },
  ];
  assert.deepEqual(
    rankRows(rows, 'distance').map((r) => [r.id, r.rank]),
    [
      ['a', 1],
      ['b', 1],
      ['c', 3],
    ],
  );
  assert.equal(rankRows(rows, 'pace')[0].id, 'c');
  assert.equal(
    rankRows([...rows, { id: 'd', name: 'D', value: null, memberIds: ['d'] }], 'pace').at(-1)?.id,
    'd',
  );
});

test('aggregation uses the fixed participant set, includes inactive members and excludes outsiders', () => {
  const rows = [
    run('a1', 10000, 3000, 'a'),
    run('b1', 20000, 6000, 'b'),
    run('outside', 999000, 1000, 'outside'),
  ];
  assert.equal(aggregate(rows, 'distance', 'sum', ['a', 'b', 'c']), 30000);
  assert.equal(aggregate(rows, 'distance', 'avg_participant', ['a', 'b', 'c']), 10000);
  assert.equal(aggregate(rows, 'distance', 'avg_active', ['a', 'b', 'c']), 15000);
  assert.equal(aggregate(rows, 'runs', 'avg_participant', ['a', 'b', 'c']), 2 / 3);
  assert.equal(aggregate(rows, 'pace', 'avg_participant', ['a', 'b', 'c']), 300);
  assert.equal(aggregate([], 'runs', 'avg_active', ['a', 'b']), 0);
});

test('removing a run changes totals without counting records outside the inclusive period', () => {
  const rows = [
    run('a', 5000, null, 'me', '2026-11-30'),
    run('b', 10000, null),
    run('c', 8000, null, 'other'),
  ];
  const selected = inRange(rows, '2026-11-30', '2026-12-05', ['me']);
  assert.equal(totals(selected).runs, 2);
  assert.equal(totals(selected.filter((t) => t.id !== 'b')).distance, 5000);
});

test('duration input accepts missing time and validates minutes and seconds', () => {
  assert.equal(parseDuration(''), null);
  assert.equal(parseDuration('55:00'), 3300);
  assert.equal(parseDuration('1:05:30'), 3930);
  for (const value of ['0:00', '1:60', '1:60:00', '-5:00', '55', 'NaN:00', '1000:00:00'])
    assert.throws(() => parseDuration(value));
});

test('levels cap at 99 and Russian run declensions handle exceptions', () => {
  assert.equal(levelInfo(0).level, 1);
  assert.equal(levelInfo(5).level, 2);
  assert.equal(levelInfo(100000).level, 99);
  assert.equal(levelInfo(100000).progress, 100);
  assert.deepEqual([1, 2, 5, 11, 21, 24].map(pluralRuns), [
    'пробежка',
    'пробежки',
    'пробежек',
    'пробежек',
    'пробежка',
    'пробежки',
  ]);
});
