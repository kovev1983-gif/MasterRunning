import { tr } from './domain/i18n.ts';
import art from './domain/sport-art.json';
import { SavePack } from './PackShelf';
import { usePackShelf } from './sticker-downloads';
import { ThemedEmoji, RichChat } from './GameEmotes';
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, X } from 'lucide-react';
import { packs, StickerArt } from './SportArt';
const all = packs.flatMap((p) => p.items.map((s) => ({ ...s, pack: p.name })));
export default function StickerGallery() {
  const { installed } = usePackShelf();
  const [family, F] = useState('all'),
    [sample, Show] = useState(false),
    [sampleEmoji, SetSample] = useState('');
  const [active, A] = useState<string>(()=>{const pick=new URLSearchParams(location.search).get('pack');return packs.some(p=>p.id===pick)?pick!:'all'}),
    [index, I] = useState<number | null>(null),
    dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (index !== null && !dialog.current?.open) dialog.current?.showModal();
    else if (index === null && dialog.current?.open) dialog.current.close();
  }, [index]);
  const item = index === null ? null : all[index];
  return (
    <main className="art-gallery">
      <div className="gallery-inner">
        <header>
          <a href="./" className="gallery-brand">
            <img src="./favicon.svg" alt="" width="34" height="34"/> MasterRunning
          </a>
          <a className="gallery-home" href="./">
            {tr('В приложение ')}<ArrowRight size={15} />
          </a>
        </header>
        <section className="gallery-heading">
          <span>{tr('БИБЛИОТЕКА КЛУБА')}</span>
          <h1>{tr('Беговые стикеры')}</h1>
          <p>
            {packs.length}{tr(' наборов · ')}{all.length}{tr(' стикеров для чатов и соревнований')}
          </p>
        </section>
        <div className="gallery-filters">
          <label>
            {tr('Стиль')}{' '}
            <select
              aria-label={tr('Стиль стикеров')}
              value={family}
              onChange={(e) => {
                F(e.target.value);
                A('all');
              }}
            >
              <option value="all">{tr('Все стили')}</option>
              <option value="mine">{tr('Мои скачанные')}</option>
              {art.families.map((f) => (
                <option value={f.id} key={f.id}>
                  {tr(f.name)}
                </option>
              ))}
            </select>
          </label>
          <button onClick={() => Show(!sample)} aria-expanded={sample}>
            {tr('Игровые эмодзи')}
          </button>
        </div>
        {sample && (
          <section>
            <ThemedEmoji insert={SetSample} />
            {sampleEmoji && (
              <p aria-live="polite">
                <RichChat value={sampleEmoji} /> {sampleEmoji.replace(/[〔〕]/g, '')}
              </p>
            )}
          </section>
        )}
        <nav aria-label={tr('Фильтр по набору')}>
          <button aria-pressed={active === 'all'} onClick={() => A('all')}>
            {tr('Все наборы')}
          </button>
          {packs
            .filter(
              (p) =>
                family === 'all' ||
                p.family === family ||
                (family === 'mine' && installed.has(p.id)),
            )
            .map((p) => (
              <button key={p.id} aria-pressed={active === p.id} onClick={() => A(p.id)}>
                {tr(p.name)}
              </button>
            ))}
        </nav>
        {packs
          .filter(
            (p) =>
              (active === 'all' || active === p.id) &&
              (family === 'all' ||
                p.family === family ||
                (family === 'mine' && installed.has(p.id))),
          )
          .map((p) => (
            <section key={p.id} className={'gallery-pack gallery-' + p.id}>
              <h2>
                {tr(p.name)}
                <small>
                  {p.items.length} {p.items.length===1?tr('стикер'):tr('стикеров')} · {p.emojis.join(' ')}
                </small>
              </h2>
              <SavePack pack={p} />
              <div className="gallery-grid">
                {p.items.map((s) => (
                  <button key={s.id} onClick={() => I(all.findIndex((k) => k.id === s.id))}>
                    <StickerArt id={s.id} />
                    <span>{tr(s.label)}</span>
                  </button>
                ))}
              </div>
            </section>
          ))}
      </div>
      <dialog
        ref={dialog}
        className="gallery-dialog"
        aria-label={tr('Просмотр стикера')}
        onCancel={() => I(null)}
        onClose={() => I(null)}
        onClick={(e) => {
          if (e.target === dialog.current) I(null);
        }}
      >
        {item && (
          <div>
            <button aria-label={tr('Закрыть просмотр')} className="gallery-close" onClick={() => I(null)}>
              <X />
            </button>
            <StickerArt id={item.id} eager />
            <small>{tr(item.pack)}</small>
            <h2>{tr(item.label)}</h2>
            <footer>
              <button
                aria-label={tr('Предыдущий стикер')}
                onClick={() => I(((index ?? 0) + all.length - 1) % all.length)}
              >
                <ArrowLeft size={20} />
              </button>
              <span>
                {(index ?? 0) + 1} / {all.length}
              </span>
              <button
                aria-label={tr('Следующий стикер')}
                onClick={() => I(((index ?? 0) + 1) % all.length)}
              >
                <ArrowRight size={20} />
              </button>
            </footer>
          </div>
        )}
      </dialog>
    </main>
  );
}
