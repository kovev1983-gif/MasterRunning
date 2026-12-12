import { tr } from './domain/i18n.ts';
import {useWinter} from './WinterBrand';
import { useState } from 'react';
import { Download, Check, X } from 'lucide-react';
import art from './domain/sport-art.json';
import { usePackShelf, downloadPack, removePack } from './sticker-downloads';
type Pack = (typeof art.packs)[number];
export function SavePack({ pack }: { pack: Pack }) {
  const { installed, pending, errors } = usePackShelf(),
    is = installed.has(pack.id),
    n = pending[pack.id],
    [confirm, C] = useState(false);
  return (
    <div className="save-pack">
      <button
        type="button"
        className="pack-save"
        disabled={n != null}
        aria-label={(is ? tr('Удалить набор ') : tr('Скачать набор ')) + tr(pack.name)}
        onClick={() => {
          if (is) {
            if (!confirm) {
              C(true);
              return;
            }
            void removePack(pack);
            C(false);
          } else void downloadPack(pack);
        }}
      >
        {is ? <Check size={15} /> : <Download size={15} />}{' '}
        {n != null
          ? tr('Загрузка ') + n + '/' + pack.items.length
          : is
            ? confirm
              ? tr('Удалить с устройства?')
              : tr('Скачан · убрать')
            : tr('Скачать набор')}
      </button>
      {confirm && is && (
        <button type="button" aria-label={tr('Отмена удаления')} onClick={() => C(false)}>
          <X size={15} />
        </button>
      )}
      {errors[pack.id] && <small role="alert">{errors[pack.id]}</small>}
    </div>
  );
}
export function PackChooser({
  selected,
  children,
}: {
  selected?: string;
  children: (p: Pack) => React.ReactNode;
}) {
  const winter=useWinter(),{ installed, ready } = usePackShelf(),
    [view, V] = useState<'mine' | 'catalog' | null>(null),
    initial = art.packs.find((p) => p.items.some((i) => i.id === selected)),
    [section, C] = useState(initial?.family ?? 'classic'),
    [id, P] = useState(initial?.id ?? (winter?'winter':'start'));
  const mode = view ?? (installed.size ? 'mine' : 'catalog');
  const pool =
      mode === 'mine'
        ? art.packs.filter((p) => installed.has(p.id))
        : art.packs.filter((p) => p.family === section),
    p = pool.find((t) => t.id === id) ?? pool[0];
  return (
    <div className="pack-shelf">
      <div className="shelf-controls">
        <button type="button" aria-pressed={mode === 'mine'} onClick={() => V('mine')}>
          {tr('Мои наборы · ')}{installed.size}
        </button>
        <button type="button" aria-pressed={mode === 'catalog'} onClick={() => V('catalog')}>
          {tr('Каталог')}
        </button>
        {mode === 'catalog' && (
          <select aria-label={tr('Раздел стикеров')} value={section} onChange={(e) => C(e.target.value)}>
            {art.families.map((f) => (
              <option key={f.id} value={f.id}>
                {tr(f.name)}
              </option>
            ))}
          </select>
        )}
      </div>
      {winter&&mode==='mine'&&!installed.has('winter')&&<button type="button" className="winter-pack-pick" onClick={()=>{V('catalog');C('classic');P('winter')}}><img src={new URL('stickers/v1/winter-01.webp',document.baseURI).href} alt=""/>{tr('Зимний темп ')}<span>{tr('Открыть набор')}</span></button>}
      {p ? (
        <>
          <div className="pack-strip" aria-label={tr('Наборы стикеров')}>
            {pool.map((t) => (
              <button type="button" key={t.id} aria-pressed={p.id === t.id} onClick={() => P(t.id)}>
                {tr(t.name)}
              </button>
            ))}
          </div>
          {children(p)}
          <SavePack key={p.id} pack={p} />
        </>
      ) : (
        <p className="pack-empty">
          {ready
            ? tr('В быстром выборе пока пусто. Открой каталог и скачай понравившийся набор.')
            : tr('Открываем наборы…')}
        </p>
      )}
    </div>
  );
}
