import { tr } from './domain/i18n.ts';
import { ThemedEmoji, GameEmoji } from './GameEmotes';
import { useState, useRef } from 'react';
import {
  Trophy,
  Flag,
  Mountain,
  Zap,
  Timer,
  Medal,
  Footprints,
  Flame,
  Target,
  Orbit,
  Activity,
  Sun,
  ChevronDown,
  ImagePlus,
} from 'lucide-react';
import { EmojiGrid, StickerArt, StickerGrid } from './SportArt';
import art from './domain/sport-art.json';
import type { ContestBadge, Competition } from './domain/types';
import { useApp } from './store';
import { canManage } from './GroupSettings';
const icons: Record<string, typeof Trophy> = {
  trophy: Trophy,
  flag: Flag,
  mountain: Mountain,
  bolt: Zap,
  timer: Timer,
  medal: Medal,
  footprints: Footprints,
  flame: Flame,
  target: Target,
  orbit: Orbit,
  heart: Activity,
  sun: Sun,
};
export function Badge({
  badge,
  cid,
  large = false,
}: {
  badge?: ContestBadge;
  cid?: string;
  large?: boolean;
}) {
  let inner;
  const kind = badge?.kind ?? 'icon',
    v = badge?.value ?? 'trophy';
  if (kind === 'sticker') inner = <StickerArt id={v} />;
  else if (kind === 'emote') inner = <GameEmoji id={v} />;
  else if (kind === 'emoji') inner = <span aria-label={tr('Эмодзи ') + v}>{v}</span>;
  else if (kind === 'photo')
    inner = (
      <img
        alt={tr('Картинка соревнования')}
        src={
          v.startsWith('data:image/jpeg;base64,')
            ? v
            : new URL(
                'api/contest-images/' +
                  encodeURIComponent(cid ?? '') +
                  '?v=' +
                  encodeURIComponent(v),
                document.baseURI,
              ).href
        }
      />
    );
  else {
    const Icon = icons[v] ?? Trophy;
    inner = (
      <Icon size={large ? 29 : 23} aria-label={art.icons.find((i) => i[0] === v)?.[1] ?? tr('Кубок')} />
    );
  }
  return <span className={'contest-badge art-' + kind + (large ? ' large' : '')}>{inner}</span>;
}
export function BadgePicker({
  value,
  onChange,
  cid,
  working,
}: {
  value?: ContestBadge;
  onChange: (b: ContestBadge | undefined) => void;
  cid?: string;
  working?: (v: boolean) => void;
}) {
  const [opened, O] = useState(false),
    [tab, T] = useState<ContestBadge['kind']>(
      value?.kind === 'emote' ? 'emoji' : (value?.kind ?? 'icon'),
    ),
    [error, E] = useState(''),
    [custom, C] = useState(''),
    [busy, B] = useState(false),
    file = useRef<HTMLInputElement>(null);
  const pick = (b: ContestBadge | undefined) => {
    onChange(b);
    E('');
    O(false);
  };
  async function upload(f: File) {
    let img: ImageBitmap | undefined;
    B(true);
    working?.(true);
    try {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(f.type) || f.size > 12 * 1024 * 1024)
        throw Error(tr('Выбери JPEG, PNG или WebP до 12 МБ'));
      img = await createImageBitmap(f);
      const side = Math.min(img.width, img.height),
        canvas = document.createElement('canvas');
      canvas.width = canvas.height = 160;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw Error();
      ctx.fillStyle = '#eff2ef';
      ctx.fillRect(0, 0, 160, 160);
      ctx.drawImage(
        img,
        (img.width - side) / 2,
        (img.height - side) / 2,
        side,
        side,
        0,
        0,
        160,
        160,
      );
      pick({ kind: 'photo', value: canvas.toDataURL('image/jpeg', 0.8) });
    } catch (err) {
      E((err as Error).message || tr('Не удалось открыть картинку'));
    } finally {
      img?.close();
      B(false);
      working?.(false);
    }
  }
  return (
    <section className="badge-field">
      <button
        type="button"
        disabled={busy}
        className="badge-opener"
        aria-expanded={opened}
        onClick={() => O(!opened)}
      >
        <Badge badge={value} cid={cid} />
        <span>
          <b>{tr('Значок соревнования')}</b>
          <small>{tr('Эмодзи, стикер, знак или фото')}</small>
        </span>
        <ChevronDown size={17} />
      </button>
      {opened && (
        <div className="art-panel">
          <div className="badge-kinds">
            {(
              [
                ['icon', tr('Знаки')],
                ['emoji', tr('Эмодзи')],
                ['sticker', tr('Стикеры')],
                ['photo', tr('Фото')],
              ] as const
            ).map(([k, n]) => (
              <button
                type="button"
                key={k}
                disabled={busy}
                aria-pressed={tab === k}
                onClick={() => {
                  T(k);
                  E('');
                }}
              >
                {n}
              </button>
            ))}
          </div>
          {tab === 'icon' ? (
            <div className="icon-choices">
              {art.icons.map(([key, name]) => {
                const Icon = icons[key];
                return (
                  <button
                    type="button"
                    key={key}
                    title={name}
                    aria-label={name}
                    aria-pressed={value?.kind === 'icon' && value.value === key}
                    onClick={() => pick({ kind: 'icon', value: key })}
                  >
                    <Icon size={21} />
                  </button>
                );
              })}
            </div>
          ) : tab === 'emoji' ? (
            <>
              <ThemedEmoji
                insert={(v) => pick({ kind: 'emoji', value: v })}
                pickGame={(v) => pick({ kind: 'emote', value: v })}
              />
              <EmojiGrid
                selected={value?.kind === 'emoji' ? value.value : undefined}
                choose={(v) => pick({ kind: 'emoji', value: v })}
              />
              <label className="custom-emoji">
                {tr('Свой эмодзи')}{' '}
                <input
                  aria-label={tr('Свой эмодзи')}
                  value={custom}
                  maxLength={48}
                  onChange={(e) => C(e.target.value)}
                />
                <button
                  type="button"
                  onClick={() => {
                    const v = custom.trim();
                    if (
                      !v ||
                      !/^([\p{Extended_Pictographic}\p{Regional_Indicator}]|[0-9#*]\uFE0F?\u20E3)/u.test(
                        v,
                      ) ||
                      [...new Intl.Segmenter('ru', { granularity: 'grapheme' }).segment(v)]
                        .length !== 1
                    ) {
                      E(tr('Введи один эмодзи'));
                      return;
                    }
                    pick({ kind: 'emoji', value: v });
                  }}
                >
                  {tr('Выбрать')}
                </button>
              </label>
            </>
          ) : tab === 'sticker' ? (
            <StickerGrid
              selected={value?.kind === 'sticker' ? value.value : undefined}
              choose={(v) => pick({ kind: 'sticker', value: v })}
            />
          ) : (
            <div className="photo-badge-upload">
              <ImagePlus size={27} />
              <button
                type="button"
                className="button button-secondary"
                disabled={busy}
                onClick={() => file.current?.click()}
              >
                {busy ? tr('Готовим картинку…') : tr('Загрузить свою картинку')}
              </button>
              <small>{tr('JPEG, PNG или WebP · до 12 МБ. В кружок попадёт центр картинки.')}</small>
            </div>
          )}
          <input
            hidden
            ref={file}
            aria-label={tr('Файл значка')}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void upload(f);
            }}
          />
          {error && <p role="alert">{error}</p>}
          {value && (
            <button
              type="button"
              className="text-button"
              disabled={busy}
              onClick={() => pick(undefined)}
            >
              {tr('Вернуть кубок')}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
export function EditContestBadge({ c }: { c: Competition }) {
  const { state, commit, account, notify } = useApp(),
    [edit, E] = useState(false),
    [draft, D] = useState(c.badge),
    [busy, B] = useState(false);
  if (!state.groups.some((g) => g.id === c.groupId && canManage(g))) return null;
  if (!edit)
    return (
      <button
        className="text-button edit-badge"
        onClick={() => {
          D(c.badge);
          E(true);
        }}
      >
        {tr('Изменить значок')}
      </button>
    );
  return (
    <div className="edit-badge-box">
      <BadgePicker value={draft} cid={c.id} working={B} onChange={D} />
      <div className="row">
        <button
          className="button button-primary"
          disabled={busy || account?.saving}
          onClick={async () => {
            if (
              draft === c.badge ||
              (await commit({ type: 'competition.badge', id: c.id, badge: draft ?? null }, (s) => ({
                ...s,
                competitions: s.competitions.map((x) =>
                  x.id === c.id ? { ...x, badge: draft } : x,
                ),
              })))
            ) {
              E(false);
              notify(tr('Значок сохранён'));
            }
          }}
        >
          {tr('Сохранить значок')}
        </button>
        <button className="text-button" onClick={() => E(false)}>
          {tr('Отмена')}
        </button>
      </div>
    </div>
  );
}
