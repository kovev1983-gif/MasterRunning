import { tr } from './domain/i18n.ts';
import { useSyncExternalStore, useEffect, useState } from 'react';
import art from './domain/sport-art.json';
type Pack = (typeof art.packs)[number];
const permitted = new Map(art.packs.map((p) => [p.id, p])),
  listeners = new Set<() => void>(),
  active = new Map<string, Promise<void>>(),
  urls = new Map<string, { url: string; users: number }>();
let installed = new Set<string>(),
  version = 0,
  ready = false,
  opening: Promise<IDBDatabase> | undefined;
const pending: Record<string, number | undefined> = {},
  errors: Record<string, string | undefined> = {};
let channel: BroadcastChannel | undefined;
try {
  channel = new BroadcastChannel('v42-public-stickers');
  channel.onmessage = () => void refresh();
} catch {}
const emit = () => {
    version++;
    listeners.forEach((l) => l());
  },
  subscribe = (l: () => void) => {
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  };
function db() {
  if (!opening) {
    opening = new Promise<IDBDatabase>((ok, no) => {
      if (!window.indexedDB) {
        no(Error(tr('Хранилище недоступно')));
        return;
      }
      const r = indexedDB.open('virgin42-running-stickers-v1', 1);
      r.onupgradeneeded = () => {
        const d = r.result;
        d.createObjectStore('packs');
        d.createObjectStore('files');
      };
      r.onsuccess = () => {
        r.result.onversionchange = () => {
          r.result.close();
          opening = undefined;
        };
        ok(r.result);
      };
      r.onerror = () => no(r.error);
    }).catch((e) => {
      opening = undefined;
      throw e;
    });
  }
  return opening;
}
function result<T>(req: IDBRequest<T>) {
  return new Promise<T>((ok, no) => {
    req.onsuccess = () => ok(req.result);
    req.onerror = () => no(req.error);
  });
}
function complete(tx: IDBTransaction) {
  return new Promise<void>((ok, no) => {
    tx.oncomplete = () => ok();
    tx.onabort = tx.onerror = () => no(tx.error ?? Error(tr('Сохранение отменено')));
  });
}
async function refresh() {
  try {
    const d = await db(),
      ids = await result(d.transaction('packs').objectStore('packs').getAllKeys());
    installed = new Set(ids.map(String).filter((id) => permitted.has(id)));
  } catch {
  } finally {
    ready = true;
    emit();
  }
}
let init: Promise<void> | undefined;
export const remoteArt = (id: string) =>
  new URL('stickers/v1/' + id + '.webp', document.baseURI).href;
export function usePackShelf() {
  useSyncExternalStore(subscribe, () => version);
  useEffect(() => {
    init ??= refresh();
  }, []);
  return { installed, pending, errors, ready };
}
export async function downloadPack(pack: Pack) {
  const existing = active.get(pack.id);
  if (existing) return existing;
  if (installed.has(pack.id) || !permitted.has(pack.id)) return;
  const job = (async () => {
    pending[pack.id] = 0;
    delete errors[pack.id];
    emit();
    try {
      const d = await db();
      const blobs: Array<[string, Blob]> = [];
      for (const item of pack.items) {
        const response = await fetch(remoteArt(item.id), { credentials: 'same-origin' });
        if (!response.ok) throw Error();
        const blob = await response.blob(),
          head = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
        if (
          !blob.size ||
          String.fromCharCode(...head.slice(0, 4)) !== 'RIFF' ||
          String.fromCharCode(...head.slice(8)) !== 'WEBP'
        )
          throw Error();
        blobs.push([item.id, blob]);
        pending[pack.id] = blobs.length;
        emit();
      }
      const tx = d.transaction(['packs', 'files'], 'readwrite'),
        done = complete(tx);
      for (const [id, b] of blobs) tx.objectStore('files').put(b, id);
      tx.objectStore('packs').put(Date.now(), pack.id);
      await done;
      installed = new Set([...installed, pack.id]);
      channel?.postMessage('saved');
    } catch (e) {
      errors[pack.id] =
        (e as Error)?.name === 'QuotaExceededError'
          ? tr('На устройстве мало места. Освободи место и повтори.')
          : tr('Набор не скачан. Проверь соединение и доступ к памяти.');
    } finally {
      delete pending[pack.id];
      active.delete(pack.id);
      emit();
    }
  })();
  active.set(pack.id, job);
  return job;
}
export async function removePack(pack: Pack) {
  if (active.has(pack.id)) return;
  try {
    const d = await db(),
      t = d.transaction(['files', 'packs'], 'readwrite'),
      done = complete(t);
    for (const i of pack.items) t.objectStore('files').delete(i.id);
    t.objectStore('packs').delete(pack.id);
    await done;
    installed = new Set([...installed].filter((x) => x !== pack.id));
    delete errors[pack.id];
    channel?.postMessage('removed');
  } catch {
    errors[pack.id] = tr('Не удалось удалить набор с устройства');
  }
  emit();
}
export function useStickerSource(id: string) {
  const { installed, ready } = usePackShelf(),
    isSaved = installed.has(id.slice(0, id.lastIndexOf('-'))),
    [local, L] = useState<{ id: string; url: string } | null>(null);
  useEffect(() => {
    let live = true,
      owned = false;
    function release() {
      const u = urls.get(id);
      if (owned && u && --u.users === 0) {
        URL.revokeObjectURL(u.url);
        urls.delete(id);
      }
      owned = false;
    }
    if (isSaved) {
      (async () => {
        try {
          let u = urls.get(id);
          if (!u) {
            const d = await db(),
              b = await result<Blob | undefined>(
                d.transaction('files').objectStore('files').get(id),
              );
            if (!live) return;
            if (!b) {
              L({ id, url: remoteArt(id) });
              return;
            }
            u = urls.get(id) ?? { url: URL.createObjectURL(b), users: 0 };
            urls.set(id, u);
          }
          if (live) {
            u.users++;
            owned = true;
            L({ id, url: u.url });
          }
        } catch {
          if (live) L({ id, url: remoteArt(id) });
        }
      })();
    } else L(null);
    return () => {
      live = false;
      release();
    };
  }, [id, isSaved]);
  return ready ? (isSaved ? (local?.id === id ? local.url : undefined) : remoteArt(id)) : undefined;
}
