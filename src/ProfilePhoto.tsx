import { tr } from './domain/i18n.ts';
import { useEffect, useRef, useState } from 'react';
import { Camera } from 'lucide-react';
import { Avatar } from './components';
import type { Runner } from './domain/types';

export function ProfilePhoto({
  user,
  photo,
  onChange,
  onBusy,
}: {
  user: Runner;
  photo: string | null | undefined;
  onChange: (v: string | null) => void;
  onBusy: (busy: boolean) => void;
}) {
  const input = useRef<HTMLInputElement>(null),
    seq = useRef(0);
  const [error, setError] = useState('');
  useEffect(
    () => () => {
      ++seq.current;
    },
    [],
  );
  async function choose(file: File) {
    const turn = ++seq.current;
    onBusy(true);
    setError('');
    let img: ImageBitmap | undefined;
    try {
      if (
        file.size > 12 * 1024 * 1024 ||
        !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)
      )
        throw Error(tr('Выбери JPEG, PNG или WebP до 12 МБ'));
      img = await createImageBitmap(file);
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 160;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw Error();
      const side = Math.min(img.width, img.height);
      ctx.fillStyle = '#f3f3f5';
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
      if (turn === seq.current) onChange(canvas.toDataURL('image/jpeg', 0.83));
    } catch (e) {
      if (turn === seq.current)
        setError(
          e instanceof Error && e.message.startsWith(tr('Выбери'))
            ? e.message
            : tr('Не удалось открыть изображение'),
        );
    } finally {
      img?.close();
      if (turn === seq.current) onBusy(false);
    }
  }
  const shown = photo === undefined ? user.photo : photo || undefined;
  return (
    <div className="photo-edit">
      <Avatar user={{ ...user, photo: shown }} size="large" />
      <div>
        <button type="button" className="text-button" onClick={() => input.current?.click()}>
          <Camera size={17} />
          {shown ? tr('Сменить фото') : tr('Установить фото')}
        </button>
        {shown && (
          <button
            type="button"
            className="text-button"
            onClick={() => {
              ++seq.current;
              onBusy(false);
              onChange(null);
            }}
          >
            {tr('Убрать')}
          </button>
        )}
        <input
          ref={input}
          type="file"
          hidden
          accept="image/jpeg,image/png,image/webp"
          aria-label={tr('Фото профиля')}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) void choose(f);
          }}
        />
        {error && <small role="alert">{error}</small>}
      </div>
    </div>
  );
}
