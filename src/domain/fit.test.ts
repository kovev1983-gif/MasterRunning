import test from 'node:test';
import assert from 'node:assert/strict';
import { Encoder, Profile, CrcCalculator } from '@garmin/fitsdk';
import { fitRuns } from './fit.ts';

const start = new Date('2025-09-11T21:15:00.000Z');
function sample(type = 'activity', sport = 'running') {
  const encoder = new Encoder();
  encoder.onMesg(Profile.MesgNum.FILE_ID, { type, manufacturer: 'coros', timeCreated: start });
  encoder.onMesg(Profile.MesgNum.RECORD, { timestamp: start, heartRate: 125, positionLat: 12345 });
  encoder.onMesg(Profile.MesgNum.SESSION, {
    sport,
    startTime: start,
    totalDistance: 6432.4,
    totalTimerTime: 2107.5,
    totalElapsedTime: 2312,
  });
  encoder.onMesg(Profile.MesgNum.SESSION, {
    sport: 'cycling',
    startTime: start,
    totalDistance: 18000,
  });
  return new Uint8Array(encoder.close());
}
test('reads a COROS running session, active seconds and metres, ignoring cycling and sensor data', () => {
  const bytes = sample();
  const expected = [
    { vendor: 'coros', start: start.getTime() / 1000, distanceM: 6432, durationSec: 2108 },
  ];
  assert.deepEqual(fitRuns(bytes.buffer), expected);
  // Standard protocol-version encoding used by watches; exercise both header variants.
  const view = new DataView(bytes.buffer);
  bytes[1] = 0x20;
  view.setUint16(12, CrcCalculator.calculateCRC(bytes, 0, 12), true);
  view.setUint16(bytes.length - 2, CrcCalculator.calculateCRC(bytes, 0, bytes.length - 2), true);
  assert.deepEqual(fitRuns(bytes.buffer), expected);
  bytes[bytes.length - 5] ^= 1;
  assert.throws(() => fitRuns(bytes.buffer));
});
test('rejects a course, other sports, a damaged legacy header and truncated files', () => {
  assert.throws(() => fitRuns(sample('course').buffer), /завершённой/);
  assert.throws(() => fitRuns(sample('activity', 'cycling').buffer), /нет беговых/);
  const bytes = sample();
  bytes[bytes.length - 1] ^= 1;
  assert.throws(() => fitRuns(bytes.buffer));
  assert.throws(() => fitRuns(bytes.slice(0, -3).buffer));
});
