import { tr } from './domain/i18n.ts';
import { ThemedEmoji } from './GameEmotes';
import { PackChooser } from './PackShelf';
import { useStickerSource } from './sticker-downloads';
import { useState, useRef, useEffect } from 'react';
import type { RefObject } from 'react';
import { SmilePlus, X, Check, Sticker, Smile } from 'lucide-react';
import art from './domain/sport-art.json';
export const packs = art.packs,
  emojis = art.emojis;
export const items = new Map(packs.flatMap((p) => p.items.map((item) => [item.id, item] as const)));
export function stickerUrl(id: string) {
  return new URL('stickers/v1/' + id + '.webp', document.baseURI).href;
}
export function StickerArt({
  id,
  className = '',
  eager = false,
}: {
  id: string;
  className?: string;
  eager?: boolean;
}) {
  const s = items.get(id),
    source = useStickerSource(id);
  if (!s) return null;
  return (
    <img
      className={'v42-sticker ' + className}
      src={source}
      alt={tr(s.label)}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      draggable={false}
    />
  );
}
export function StickerGrid({
  choose,
  selected,
  emojiChoose,
}: {
  choose: (s: string) => void;
  selected?: string;
  emojiChoose?: (s: string) => void;
}) {
  return (
    <PackChooser selected={selected}>
      {(pack) => (
        <>
          <div className="picker-grid" aria-label={tr(pack.name)}>
            {pack.items.map((s) => (
              <button
                type="button"
                key={s.id}
                title={tr(s.label)}
                aria-label={tr(s.label)}
                aria-pressed={s.id === selected}
                onClick={() => choose(s.id)}
              >
                <StickerArt id={s.id} eager />
              </button>
            ))}
          </div>
          {emojiChoose && (
            <div className="pack-emotes" aria-label={tr('Эмодзи набора')}>
              {pack.emojis.map((e) => (
                <button
                  type="button"
                  key={e}
                  aria-label={tr('Добавить ') + e}
                  onClick={() => emojiChoose(e)}
                >
                  {e}
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </PackChooser>
  );
}
export function EmojiGrid({
  choose,
  selected,
}: {
  choose: (s: string) => void;
  selected?: string;
}) {
  return (
    <div className="emoji-grid" aria-label={tr('Выбор эмодзи')}>
      {emojis.map((e) => (
        <button
          type="button"
          key={e}
          aria-label={tr('Эмодзи ') + e}
          aria-pressed={selected === e}
          onClick={() => choose(e)}
        >
          {e}
        </button>
      ))}
    </div>
  );
}
export function useChatArt(value: string, setValue: (s: string) => void, scope: string) {
  const [sticker, S] = useState(''),
    [panel, P] = useState<'stickers' | 'emoji' | null>(null),
    input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    S('');
    P(null);
  }, [scope]);
  function insert(e: string) {
    const el = input.current;
    const start = el?.selectionStart ?? value.length,
      end = el?.selectionEnd ?? start;
    const next = value.slice(0, start) + e + value.slice(end);
    if (next.length > 2000) return;
    setValue(next);
    requestAnimationFrame(() => {
      el?.focus({ preventScroll: true });
      el?.setSelectionRange(start + e.length, start + e.length);
    });
  }
  function reset() {
    S('');
    P(null);
  }
  return {
    sticker,
    choose: (id: string) => {
      S(id);
      P(null);
    },
    clear: () => S(''),
    panel,
    P,
    insert,
    reset,
    input,
  };
}
type ChatMedia = ReturnType<typeof useChatArt>;
export function PickerButton({ media }: { media: ChatMedia }) {
  return (
    <button
      type="button"
      className="icon-button picker-trigger"
      aria-expanded={!!media.panel}
      aria-label={tr('Стикеры и эмодзи')}
      title={tr('Стикеры и эмодзи')}
      onClick={() => media.P(media.panel ? null : 'stickers')}
    >
      <SmilePlus size={21} />
    </button>
  );
}
export function ChatPalette({ media }: { media: ChatMedia }) {
  return (
    <>
      {media.panel && (
        <section className="art-panel" aria-label={tr('Стикеры и эмодзи')}>
          <div className="art-panel-head">
            <div>
              <button
                type="button"
                aria-pressed={media.panel === 'stickers'}
                onClick={() => media.P('stickers')}
              >
                <Sticker size={16} />
                {tr('Стикеры')}
              </button>
              <button
                type="button"
                aria-pressed={media.panel === 'emoji'}
                onClick={() => media.P('emoji')}
              >
                <Smile size={16} />
                {tr('Эмодзи')}
              </button>
            </div>
            <button
              type="button"
              aria-label={tr('Закрыть выбор')}
              className="icon-button"
              onClick={() => media.P(null)}
            >
              <X size={17} />
            </button>
          </div>
          {media.panel === 'stickers' ? (
            <StickerGrid
              choose={media.choose}
              selected={media.sticker}
              emojiChoose={media.insert}
            />
          ) : (
            <>
              <ThemedEmoji insert={media.insert} />
              <EmojiGrid choose={media.insert} />
            </>
          )}
        </section>
      )}
      {media.sticker && (
        <div className="selected-sticker">
          <StickerArt id={media.sticker} />
          <span>
            <Check size={14} />{tr(' К отправке')}
            <br />
            <b>{tr(items.get(media.sticker)?.label ?? '')}</b>
          </span>
          <button
            type="button"
            className="icon-button"
            aria-label={tr('Убрать стикер')}
            onClick={media.clear}
          >
            <X size={16} />
          </button>
        </div>
      )}
    </>
  );
}
export type ChatInputRef = RefObject<HTMLInputElement | null>;

export function GiftArt({ value }: { value?: string }) {
  return value?.startsWith('art:') ? (
    <StickerArt id={value.slice(4)} className="gift-art" />
  ) : (
    <>{value}</>
  );
}
