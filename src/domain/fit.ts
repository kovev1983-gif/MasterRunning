import { tr } from './i18n.ts';
import {
  fitTimestampToUnixMilliseconds,
  readFitMessages,
  readFitUnsignedField,
} from 'fit-file-parser/raw';
import type { FitRawMessage } from 'fit-file-parser/raw';
import type { ImportedRun } from './types';

import { maxFitBytes } from './types.ts';
import {longFitTrack} from './fit-track.ts';
import { shortTrack, validPoint } from './tracks.ts';
import type { Point } from './tracks.ts';
const fileIdMessage = 0,
  sessionMessage = 18;
const fitEnum = 0,
  fitUint16 = 4,
  fitUint32 = 6;

function field(message: FitRawMessage, number: number, type: number, width: 1 | 2 | 4) {
  return readFitUnsignedField(
    message.fields.find((f) => f.fieldNumber === number),
    type,
    width,
    message.littleEndian,
  );
}

export function fitRuns(bytes: ArrayBuffer, withRoute = true): ImportedRun[] {
  if (bytes.byteLength > maxFitBytes) throw new Error(tr('Выбери FIT-файл до 16 МБ'));
  const wire=compatibleHeader(bytes);
  const large=bytes.byteLength>2*1024*1024;
  const { messages } = readFitMessages(wire, {
    messageNumbers:
      withRoute && !large
        ? [fileIdMessage, sessionMessage, 20]
        : [fileIdMessage, sessionMessage],
    maxInputBytes: maxFitBytes,
  });
  const file = messages.find((m) => m.globalMessageNumber === fileIdMessage);
  if (!file || field(file, 0, fitEnum, 1) !== 4)
    throw new Error(tr('Выбери FIT-файл завершённой тренировки'));
  const manufacturer = field(file, 1, fitUint16, 2);
  const vendors: Record<number, string> = {
    1: 'garmin',
    23: 'suunto',
    123: 'polar',
    294: 'coros',
    339: 'amazfit',
    348: 'huawei',
  };
  const vendor =
    manufacturer === undefined ? 'fit' : (vendors[manufacturer] ?? 'fit-' + manufacturer);
  const points: { t: number; p: Point }[] = withRoute && large ? longFitTrack(wire) : [];
  for (const m of messages)
    if (m.globalMessageNumber === 20 && m.timestamp !== undefined) {
      const coord = (i: number) => {
        const f = m.fields.find((v) => v.fieldNumber === i);
        if (!f || f.size !== 4 || (f.baseType & 31) !== 5) return NaN;
        const n = new DataView(f.bytes.buffer, f.bytes.byteOffset, 4).getInt32(0, m.littleEndian);
        return n === 2147483647 ? NaN : n * (180 / 2147483648);
      };
      const p: Point = [coord(0), coord(1)];
      if (validPoint(p)) points.push({ t: m.timestamp, p });
    }
  const runs: ImportedRun[] = [];
  for (const session of messages) {
    if (session.globalMessageNumber !== sessionMessage || field(session, 5, fitEnum, 1) !== 1)
      continue;
    const start = field(session, 2, fitUint32, 4);
    const distanceM = Math.round((field(session, 9, fitUint32, 4) ?? 0) / 100);
    if (start === undefined || distanceM < 1 || distanceM > 1000000) {
      throw new Error(tr('Для зачёта в файле должны быть время старта и дистанция от 1 м до 1000 км'));
    }
    const timer = field(session, 8, fitUint32, 4) || field(session, 7, fitUint32, 4);
    const durationSec = timer ? Math.max(1, Math.round(timer / 1000)) : null;
    if (durationSec !== null && durationSec > 172800)
      throw new Error(tr('Длительность пробежки превышает 48 часов'));
    const unixStart = fitTimestampToUnixMilliseconds(start) / 1000;
    if (unixStart > Math.floor(Date.now() / 1000) + 300)
      throw new Error(tr('Время старта в файле ещё не наступило'));
    const end = session.timestamp ?? start + (field(session, 7, fitUint32, 4) ?? timer ?? 0) / 1000;
    const route = shortTrack([points.filter((p) => p.t >= start && p.t <= end).map((p) => p.p)]);
    runs.push({
      vendor,
      start: unixStart,
      distanceM,
      durationSec,
      ...(route.length ? { route } : {}),
    });
  }
  if (!runs.length) throw new Error(tr('В этом файле нет беговых тренировок'));
  if (runs.length > 50) throw new Error(tr('Экспортируй до 50 пробежек в одном файле'));
  return runs;
}

function crc16(bytes: Uint8Array) {
  let result = 0;
  for (const byte of bytes) {
    result ^= byte;
    for (let i = 0; i < 8; i++) result = (result >>> 1) ^ (result & 1 ? 0xa001 : 0);
  }
  return result;
}

// Garmin's JS encoder also writes 0x02 for protocol 2 instead of 0x20.
// Verify the original checksums before converting that header for the strict reader.
function compatibleHeader(input: ArrayBuffer): Uint8Array {
  const bytes = new Uint8Array(input);
  const header = bytes[0];
  if (
    (bytes[1] !== 1 && bytes[1] !== 2) ||
    (header !== 12 && header !== 14) ||
    bytes.length < header + 2
  )
    return bytes;
  const end = bytes.length - 2;
  const view = new DataView(input);
  if (
    view.getUint32(4, true) + header !== end ||
    crc16(bytes.subarray(0, end)) !== view.getUint16(end, true) ||
    (header === 14 &&
      view.getUint16(12, true) !== 0 &&
      crc16(bytes.subarray(0, 12)) !== view.getUint16(12, true))
  ) {
    throw new Error(tr('Файл FIT повреждён. Экспортируй тренировку ещё раз.'));
  }
  const converted = bytes.slice();
  const convertedView = new DataView(converted.buffer);
  converted[1] <<= 4;
  if (header === 14) convertedView.setUint16(12, crc16(converted.subarray(0, 12)), true);
  convertedView.setUint16(end, crc16(converted.subarray(0, end)), true);
  return converted;
}
