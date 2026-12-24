import test from 'node:test';
import assert from 'node:assert/strict';
import { isRetryableStartupError, retryStartup, startupTimeouts } from './startup-retry.ts';

test('a transient startup failure retries with a longer timeout and stops on success', async () => {
  const controller = new AbortController();
  const timeouts: number[] = [];
  const attempts: number[] = [];
  const result = await retryStartup(async timeout => {
    timeouts.push(timeout);
    if (timeouts.length === 1) throw new TypeError('Network unavailable');
    return 'session';
  }, controller.signal, attempt => attempts.push(attempt));
  assert.equal(result, 'session');
  assert.deepEqual(timeouts, startupTimeouts.slice(0, 2));
  assert.deepEqual(attempts, [1, 2]);
});

test('session authentication errors do not trigger automatic retries', async () => {
  const denied = Object.assign(new Error('Unauthorized'), { status: 401 });
  let calls = 0;
  await assert.rejects(retryStartup(async () => { calls++; throw denied; }, new AbortController().signal, () => {}), error => error === denied);
  assert.equal(calls, 1);
  assert.equal(isRetryableStartupError({ status: 403 }), false);
  for (const status of [408, 429, 500, 502, 503, 504]) assert.equal(isRetryableStartupError({ status }), true);
});

test('cancelling startup removes the queued retry', async () => {
  const controller = new AbortController();
  let calls = 0;
  const pending = retryStartup(async () => { calls++; throw new TypeError('Offline'); }, controller.signal, () => {});
  await Promise.resolve();
  controller.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  assert.equal(calls, 1);
});

test('an aborted session attempt cannot return stale data', async () => {
  const controller = new AbortController();
  let complete: (value: string) => void = () => {};
  const pending = retryStartup(() => new Promise<string>(resolve => { complete = resolve; }), controller.signal, () => {});
  controller.abort();
  complete('old session');
  await assert.rejects(pending, { name: 'AbortError' });
});
