import { tr } from './domain/i18n.ts';
import { useState } from 'react';
import art from './domain/sport-art.json';
import sets from './domain/game-emotes.json';
const shapes: Record<string, string> = {
  creeper:
    '<path fill="#265e26" d="M3 2h18v20H3z"/><path fill="#7ccc49" d="M3 2h17v17H3z"/><path fill="#519f3b" d="M3 2h5v3H3zm12 0h4v5h-4zM3 12h3v7H3zm9-8h3v3h-3z"/><path fill="#172d1a" d="M5 7h4v4H5zm10 0h4v4h-4zm-5 4h4v3h3v6h-3v-3h-4v3H7v-6h3z"/>',
  diamond:
    '<path fill="#08485a" d="M6 3h12l5 7-10 12h-2L1 10z"/><path fill="#46e9d7" d="M7 5h10l4 5-9 10-9-10z"/><path fill="#b6fffa" d="m7 5-4 5h6l3-5z"/><path fill="#159eaf" d="M14 10h7l-9 10z"/>',
  grass:
    '<path fill="#5c3b25" d="M2 6 12 1l10 5v13l-10 4-10-5z"/><path fill="#87cd45" d="m2 6 10-5 10 5-10 5z"/><path fill="#51a33d" d="m2 6 10 5v5l-3-2v1l-4-2v-2l-3-1z"/><path fill="#46823c" d="m12 11 10-5v5l-4 2v2l-3 1v-2l-3 2z"/><path fill="#b6814c" d="m3 13 3 1v3l-3-2zm5 3 3 1v3l-3-2zm8 0 3-1v2l-3 1z"/>',
  pig: '<path fill="#8d4057" d="M2 5h4V2h4v3h5V2h5v3h2v16H2z"/><path fill="#f6a4a8" d="M3 6h18v13H3z"/><path fill="#fff" d="M4 8h5v3H4zm11 0h5v3h-5z"/><path fill="#292732" d="M7 8h2v3H7zm8 0h2v3h-2z"/><path fill="#d66c86" d="M7 12h10v6H7z"/><path fill="#7b3f53" d="M9 14h2v2H9zm4 0h2v2h-2z"/>',
  apple:
    '<path fill="#71451f" d="M11 5V2h3v3h5v2h3v9h-2v4h-4v2H8v-2H4v-4H2V8h3V5z"/><path fill="#ffbf37" d="M5 8h14v2h1v6h-3v3H8v-2H5z"/><path fill="#fff398" d="M6 9h5v2H8v3H6z"/><path fill="#81b341" d="M14 3h6v2h-6z"/>',
  pip: '<rect x="3" y="2" width="18" height="20" rx="3" fill="#4c4937"/><rect x="1" y="5" width="22" height="14" rx="3" fill="#847c54"/><rect x="4" y="7" width="13" height="10" rx="2" fill="#223d2b"/><path fill="none" stroke="#9cec75" d="M5 13h3l2-4 2 6 2-3h2"/><circle cx="20" cy="10" r="1.5" fill="#f9b847"/><path stroke="#344a36" d="M18 14h4m-4 2h4"/>',
  cap: '<path fill="#9b322d" stroke="#562b2a" d="m12 2 3 2 3 0 1 3 3 2-1 3 1 3-3 2-1 3h-4l-2 2-3-2H6l-1-3-3-2 1-3-1-3 3-2 1-3h3z"/><circle cx="12" cy="12" r="7" fill="#d5493d"/><path fill="#f7e5b4" d="m5 13 4-4 2 4 3-5 1 4h4l-5 4-2-3-3 3-1-3z"/>',
  cola: '<path fill="#773b2c" stroke="#4d302b" d="M9 2h6v5l3 4 1 9q-1 3-7 3t-7-3l1-9 3-4z"/><path fill="#cf4f47" d="M5 12h14v6H5zM9 2h6v2H9z"/><path fill="#f2e7bd" d="m6 15 5-2 1 2 5-1-5 3-2-2-4 1z"/>',
  vault:
    '<path fill="#676d69" stroke="#353b39" d="m10 1 4 0 1 3 3-1 3 3-1 3 3 1v4l-3 1 1 3-3 3-3-1-1 3h-4l-1-3-3 1-3-3 1-3-3-1v-4l3-1-1-3 3-3 3 1z"/><circle cx="12" cy="12" r="7" fill="#ddad4a"/><circle cx="12" cy="12" r="4" fill="#405b63"/><path d="m12 8 1 4 3 1m-4-1-3 2" fill="none" stroke="#e8bd60" stroke-width="1.5"/>',
  armor:
    '<path fill="#717a73" stroke="#353e3b" d="m3 12 2-7 4-3h6l5 4 2 7-3 6-5 2H9l-4-3z"/><path fill="#adb1a1" d="M7 5h10l2 5-7 2-7-2z"/><path fill="#493a28" d="m4 11 7 1v3l-7-2zm9 1 7-1v2l-7 2z"/><path fill="#e8b45a" d="m6 12 3 1v1l-3-1zm9 1 3-1v1l-3 1z"/><path fill="#434b49" d="m9 16 3-3 3 3v4H9z"/><circle cx="6" cy="18" r="2" fill="#a2a28e"/><circle cx="18" cy="18" r="2" fill="#a2a28e"/>',
  sonic:
    '<path fill="#1752bb" stroke="#122e69" d="m17 3 2 5 3 4-3 5-5 5-6-2-5-4 4-1-6-3 5-1-5-4 7 1L9 2l4 4z"/><path fill="#287be3" d="m13 5 4-1 2 5-6 3-6-2 4-2z"/><path fill="white" d="m11 11 5-3 1 3 3-2v4l-6 2-3-1z"/><path fill="#29905e" d="M15 11h1v3h-1zm3-1h1v3h-1z"/><path fill="#efbf85" d="m9 15 5-1 6-1 2 3-6 4-5-1z"/><ellipse cx="20.8" cy="13.7" rx="2" ry="1.4" fill="#202735"/>',
  ring: '<ellipse cx="12" cy="12" rx="8" ry="9" fill="none" stroke="#99621d" stroke-width="5"/><ellipse cx="11.5" cy="11" rx="8" ry="9" fill="none" stroke="#ffd541" stroke-width="3"/><path stroke="#fff8b0" fill="none" stroke-width="2" d="M5 9q1-5 5-6"/>',
  shoe: '<path fill="#d2383e" stroke="#752d37" d="m4 8 6 2 4-5 3 7 5 2v4H3z"/><path fill="#f8f3e5" d="M3 17h19v3H3zm5-6 6-4 2 3-6 4z"/><path fill="#e6b542" d="m10 10 3-2 2 2-3 2z"/>',
  spring:
    '<path stroke="#607687" stroke-width="2.5" fill="none" d="m5 8 13 3-13 3 13 3-13 3"/><path fill="#cb343d" stroke="#7c2933" d="M3 4h18v4H3zm1 15h16v3H4z"/><path fill="#ffe768" d="m9 5 3-2 3 2h-2v2h-2V5z"/>',
  emerald:
    '<path fill="#146954" stroke="#155040" d="m5 4 14 0 4 6-11 12L1 10z"/><path fill="#46dc9c" d="M5 5h14l3 5H2z"/><path fill="#a1ffce" d="m6 5 4 0-3 5H3z"/><path fill="#24ab80" d="m8 10 4 10 4-10z"/>',
};
const all = sets.flatMap((s) => s.items);
export const emoteToken = (key: string) =>
  '〔' + tr(all.find((x) => x.id === key)?.label ?? key) + '〕';
export function GameEmoji({ id }: { id: string }) {
  const item = all.find((e) => e.id === id);
  if (!item) return null;
  return (
    <svg
      className="game-emote"
      viewBox="0 0 24 24"
      width="25"
      height="25"
      role="img"
      aria-label={tr(item.label)}
      dangerouslySetInnerHTML={{ __html: shapes[item.id] }}
    />
  );
}
export function RichChat({ value }: { value: string }) {
  return (
    <>
      {value.split(/(〔[^〔〕\n]{1,28}〕)/).map((p, i) => {
        const x = all.find((e) => emoteToken(e.id) === p);
        return x ? <GameEmoji id={x.id} key={i} /> : p;
      })}
    </>
  );
}
export function ThemedEmoji({
  insert,
  pickGame,
}: {
  insert: (v: string) => void;
  pickGame?: (id: string) => void;
}) {
  const [key, K] = useState('sonic'),
    game = sets.find((s) => s.id === key),
    pack = art.packs.find((s) => s.id === key);
  return (
    <div className="theme-emotes">
      <label>
        {tr('Тематические эмодзи')}{' '}
        <select aria-label={tr('Набор эмодзи')} value={key} onChange={(e) => K(e.target.value)}>
          <optgroup label={tr('Игры')}>
            {sets.map((s) => (
              <option key={s.id} value={s.id}>
                {tr(s.name)}
              </option>
            ))}
          </optgroup>
          <optgroup label={tr('Наборы стикеров')}>
            {art.packs.map((s) => (
              <option key={s.id} value={s.id}>
                {tr(s.name)}
              </option>
            ))}
          </optgroup>
        </select>
      </label>
      <div>
        {game
          ? game.items.map((s) => (
              <button
                key={s.id}
                type="button"
                title={tr(s.label)}
                aria-label={tr(game.name) + ' · ' + tr(s.label)}
                onClick={() => (pickGame ? pickGame(s.id) : insert(emoteToken(s.id)))}
              >
                <GameEmoji id={s.id} />
              </button>
            ))
          : pack?.emojis.map((e) => (
              <button key={e} type="button" aria-label={tr('Вставить ') + e} onClick={() => insert(e)}>
                {e}
              </button>
            ))}
      </div>
    </div>
  );
}
