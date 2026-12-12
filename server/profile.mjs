import { choice, integer, requireValue, string } from './validation.mjs';

// Only the small, locally recompressed JPEG is stored. Reject metadata, arbitrary URLs and other file types.
export function photoValue(value, chat=false) {
  if (value === null) return null;
  const prefix = 'data:image/jpeg;base64,';
  const invalid = 'Не удалось прочитать фото. Выбери другое изображение';
  requireValue(
    typeof value === 'string' && value.length < (chat?195000:52000) && value.startsWith(prefix),
    invalid,
  );
  const encoded = value.slice(prefix.length),
    b = Buffer.from(encoded, 'base64');
  requireValue(
    b.length >= 40 &&
      b.toString('base64') === encoded &&
      b.readUInt16BE(0) === 0xffd8 &&
      b.readUInt16BE(b.length - 2) === 0xffd9,
    invalid,
  );
  let pos = 2,
    dimension = false;
  const kept = [b.subarray(0, 2)];
  while (pos + 4 < b.length && b[pos] === 255) {
    const marker = b[pos + 1],
      len = b.readUInt16BE(pos + 2);
    requireValue(
      len >= 2 &&
        pos + 2 + len <= b.length &&
        [0xe0, 0xe2, 0xdb, 0xc0, 0xc4, 0xdd, 0xda].includes(marker),
      invalid,
    );
    if (marker === 0xe2)
      requireValue(
        len >= 16 && b.toString('ascii', pos + 4, pos + 16) === 'ICC_PROFILE\0',
        invalid,
      );
    if (marker === 0xe0)
      requireValue(len === 16 && b.toString('ascii', pos + 4, pos + 9) === 'JFIF\0', invalid);
    if (marker === 0xc0 || marker === 0xc2) {
      requireValue(
        len >= 11 && (chat ? [b.readUInt16BE(pos+5),b.readUInt16BE(pos+7)].every(n=>n>=1&&n<=960) : b.readUInt16BE(pos + 5) === 160 && b.readUInt16BE(pos + 7) === 160),
        invalid,
      );
      dimension = true;
    }
    if (marker === 0xda) {
      requireValue(dimension, invalid);
      for (let i = pos + 2 + len; i < b.length - 2; i++)
        if (b[i] === 255) {
          let j = i + 1;
          while (j < b.length - 2 && b[j] === 255) j++;
          requireValue(b[j] === 0 || (b[j] >= 208 && b[j] <= 215), invalid);
          i = j;
        }
      kept.push(b.subarray(pos));
      return Buffer.concat(kept).toString('base64');
    }
    if (marker !== 0xe2) kept.push(b.subarray(pos, pos + 2 + len));
    pos += len + 2;
  }
  requireValue(false, invalid);
}
export async function saveProfile(tx, owner, c) {
  const cols = [],
    args = [owner, integer(c.version, 1, 2147483647, 'Проверь версию')];
  const add = (key, v) => {
    args.push(v);
    cols.push(key + '=$' + args.length);
  };
  add('name', string(c.name, 60, 'Укажи имя'));
  if('region' in c)add('region',string(c.region,100,'Проверь регион',true));
  add('city', string(c.city, 60, 'Проверь город', true));
  for (const key of ['company', 'division'])
    if (key in c) add(key, string(c[key], 80, 'Допустимо до 80 символов', true));
  if ('gender' in c) add('gender', choice(c.gender, [null, 'male', 'female'], 'Проверь пол'));
  if ('age' in c)
    add('age', c.age === null ? null : integer(c.age, 1, 120, 'Возраст от 1 до 120 лет'));
  if ('photo' in c) add('avatar', photoValue(c.photo));
  const r = await tx.query(
    'UPDATE accounts SET ' +
      cols.join(',') +
      ',version=version+1 WHERE id=$1 AND version=$2 RETURNING id',
    args,
  );
  requireValue(r.rows.length, 'Профиль изменился. Открой его снова', 409);
}
