import { tr } from './domain/i18n.ts';
import { lazy, Suspense, useEffect, useState } from 'react';
import { api, connectionMessage } from './account';
import { useApp } from './store';
import type { GeoPoint } from './domain/types';
const Geo = lazy(() => import('./GeoMap'));
import type { EventLine } from './domain/event-map';
import { lineColor } from './domain/event-map';
export function EventTrackMap({
  id,
  point,
  joined,
  shared,
}: {
  id: string;
  point?: GeoPoint;
  joined: boolean;
  shared: boolean;
}) {
  const { commit, account } = useApp(),
    [open, O] = useState(false),
    [lines, L] = useState<EventLine[]>([]),
    [status, S] = useState(''),
    [tick, R] = useState(0);
  useEffect(() => {
    if (!open || !joined) {
      L([]);
      return;
    }
    let live = true;
    async function load() {
      try {
        let cursor: string | null = null;
        const all: EventLine[] = [];
        do {
          const page: { items: EventLine[]; next: string | null } = await api(
            'event-tracks/' +
              encodeURIComponent(id) +
              (cursor ? '?after=' + encodeURIComponent(cursor) : ''),
          );
          if (!live) return;
          all.push(...page.items);
          cursor = page.next;
        } while (cursor);
        L(all);
        S(all.length ? '' : tr('Никто пока не открыл трек этого забега.'));
      } catch (e) {
        if (live) {
          L([]);
          S(connectionMessage(e));
        }
      }
    }
    S(tr('Загружаем маршруты…'));
    void load();
    return () => {
      live = false;
    };
  }, [open, joined, shared, id, tick]);
  useEffect(() => {
    if (!open || !joined) return;
    const refresh = () => {
      if (!document.hidden) R((v) => v + 1);
    };
    const t = setInterval(refresh, 30000);
    window.addEventListener('focus', refresh);
    return () => {
      clearInterval(t);
      window.removeEventListener('focus', refresh);
    };
  }, [open, joined]);
  const participants = [...new Map(lines.map((r) => [r.userId, r])).values()];
  return (
    <div className="form-stack">
      <Suspense fallback={<small>{tr('Открываем карту…')}</small>}>
        <Geo
          value={point}
          lines={joined && open ? lines : undefined}
          label={joined && open ? tr('Маршруты участников забега') : tr('Точка старта на карте')}
        />
      </Suspense>
      {joined && (
        <>
          <button
            type="button"
            className="button button-secondary"
            aria-expanded={open}
            onClick={() => O(!open)}
          >
            {open ? tr('Скрыть маршруты') : tr('Показать маршруты участников')}
          </button>
          {open && (
            <>
              <small role="status">{status || tr('Треков на карте · ') + lines.length}</small>
              <div className="route-legend">
                {participants.map((r) => (
                  <span key={r.userId}>
                    <i style={{ background: lineColor(r.userId) }} />
                    {r.name}
                  </span>
                ))}
              </div>
            </>
          )}
          <label className="option-toggle">
            <input
              type="checkbox"
              checked={shared}
              disabled={account?.saving}
              onChange={(e) =>
                void commit({ type: 'event.tracks', id, enabled: e.target.checked }, (s) => s)
              }
            />
            {tr('Показывать мои треки участникам этого забега')}
          </label>
          <small>
            {tr('Только GPS-треки тренировок, привязанных к этому забегу. Разрешение можно отозвать в любой момент. Личные маршруты из Strava остаются закрытыми.')}
          </small>
        </>
      )}
    </div>
  );
}
