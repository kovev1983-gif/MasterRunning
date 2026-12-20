import {visibleContest} from './club-access.mjs';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { choice, recordId, requireValue, integer } from './validation.mjs';
import { photoValue } from './profile.mjs';
const gameEmotes=new Set(JSON.parse(readFileSync(new URL('../src/domain/game-emotes.json',import.meta.url),'utf8')).flatMap(s=>s.items.map(i=>i.id)));
const art = JSON.parse(
  readFileSync(new URL('../src/domain/sport-art.json', import.meta.url), 'utf8'),
);
const stickers = new Set(art.packs.flatMap((p) => p.items.map((x) => x.id))),
  icons = art.icons.map((x) => x[0]);
const names = new Map(art.packs.flatMap((p) => p.items.map((i) => [i.id, i.label])));
export function giftArtLabel(value) {
  return value.startsWith('art:') ? names.get(stickerId(value.slice(4))) : value;
}
export function stickerId(s) {
  requireValue(stickers.has(s), 'Такого стикера нет в наборах');
  return s;
}
const hex = (s) => typeof s === 'string' && /^#[a-f0-9]{6}$/i.test(s);
const premiumAccents = new Set(JSON.parse(
  readFileSync(new URL('../src/domain/premium-themes.json', import.meta.url), 'utf8'),
).map(theme => theme.id));
export function saveAppearance(tx, owner, c) {
  requireValue(c.accent === 'brand' || premiumAccents.has(c.accent) || hex(c.accent), 'Проверь цвет приложения');
  requireValue(c.tint === 'auto' || hex(c.tint), 'Проверь оттенок фона');
  requireValue(['green', 'blue', 'amber'].includes(c.ink) || hex(c.ink), 'Проверь цвет узора');
  const motif = choice(c.motif, ['theme', 'run', 'trails', 'stadium', 'dots', 'plain'], 'Выбери узор'),
    opacity = integer(c.opacity, 0, 40, 'Проверь насыщенность');
  requireValue(typeof c.enabled === 'boolean', 'Проверь переключатель узора');
  return tx.query(
    'UPDATE accounts SET app_accent=$2,chat_motif=$3,chat_tint=$4,chat_color=$5,chat_opacity=$6,chat_pattern=$7 WHERE id=$1',
    [
      owner,
      c.accent.toLowerCase(),
      motif,
      c.tint.toLowerCase(),
      c.ink.toLowerCase(),
      opacity,
      c.enabled,
    ],
  );
}
const segmenter = new Intl.Segmenter('ru', { granularity: 'grapheme' });
export function validEmoji(value) {
  return (
    typeof value === 'string' &&
    value.length <= 48 &&
    Array.from(segmenter.segment(value)).length === 1 &&
    /^(?:[\p{Extended_Pictographic}\p{Regional_Indicator}]|[0-9#*]\uFE0F?\u20E3)/u.test(value) &&
    /^[\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Modifier}\uFE0F\uFE0E\u200D\u20E3\u{E0020}-\u{E007F}0-9#*]+$/u.test(
      value,
    )
  );
}
export function checkedBadge(b) {
  requireValue(typeof b === 'object' && !Array.isArray(b), 'Проверь значок');
  const kind = choice(b.kind, ['icon', 'emoji', 'emote','sticker', 'photo'], 'Проверь вид значка');
  let value = b.value,
    photo = null;
  if (kind === 'icon') choice(value, icons, 'Выбери спортивный знак');
  if(kind==='emote')requireValue(gameEmotes.has(value),'Выбери игровой эмодзи');
  if (kind === 'emoji') requireValue(validEmoji(value), 'Выбери один эмодзи');
  if (kind === 'sticker') stickerId(value);
  if (kind === 'photo') {
    const encoded = photoValue(value);
    requireValue(encoded, 'Выбери изображение');
    photo = Buffer.from(encoded, 'base64');
    value = createHash('sha256').update(photo).digest('hex').slice(0, 16);
  }
  return { kind, value, photo };
}
export async function storeBadge(tx, id, b) {
  if (b == null) return tx.query('UPDATE group_competitions SET badge=NULL,badge_photo=NULL WHERE id=$1', [id]);
  const {kind,value,photo}=checkedBadge(b);
  return tx.query('UPDATE group_competitions SET badge=$2::jsonb,badge_photo=$3 WHERE id=$1', [
    id,
    JSON.stringify({ kind, value }),
    photo,
  ]);
}
export async function contestPhoto(db, id,owner='') {
  const result = (
    await db.query('SELECT badge_photo FROM group_competitions c WHERE c.id=$1 AND '+visibleContest('c','$2'), [recordId(id),owner])
  ).rows[0];
  requireValue(result?.badge_photo, 'Значок не найден', 404);
  return Buffer.from(result.badge_photo);
}

export function isStickerFile(path){const match=/^stickers\/v1\/([a-z]+-\d\d)\.webp$/.exec(path);return !!match&&stickers.has(match[1])}
