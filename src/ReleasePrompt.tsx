import { language, tr, serviceText } from './domain/i18n.ts';
import { useEffect, useState } from 'react';
import { Modal } from './components';
import { api } from './account';
import current from '../server/release.json';
import { RefreshCw } from 'lucide-react';

export function checkRelease() {
  window.dispatchEvent(new Event('virgin42-update-check'));
}
function newerWebVersion(remote:string,local:string) {
  if(!/^\d+\.\d+\.\d+$/.test(remote)||!/^\d+\.\d+\.\d+$/.test(local))return false;
  const a=remote.split('.').map(Number),b=local.split('.').map(Number);
  for(let i=0;i<3;i++)if(a[i]!==b[i])return a[i]>b[i];
  return false;
}
export function ReleasePrompt() {
  const [result, setResult] = useState<{ version: string; notes: string; notesEn?: string; build: number } | null>(
      null,
    ),
    [message, setMessage] = useState(''),
    [reload, setReload] = useState(false);
  useEffect(() => {
    let live = true,
      last = 0;
    const check = async (manual: boolean) => {
      if (!manual && (document.hidden || Date.now() - last < 60000)) return;
      last = Date.now();
      try {
        const r = await api<typeof current>('release');
        if (!live) return;
        if ((Number.isInteger(r.build) && r.build > current.build)||newerWebVersion(r.version,current.version)) {
          let skip = 0;
          try {
            skip = Number(localStorage.getItem('virgin42.later.' + r.version + '.' + r.build));
          } catch {}
          if (manual || skip < Date.now()) setResult(r);
        } else if (manual) {
          if(/Virgin42\//.test(navigator.userAgent)){
            const url=new URL(document.baseURI);url.searchParams.set('nativeUpdate','1');location.assign(url.href);
          } else setMessage(tr('Уже установлена последняя веб-версия ') + current.version);
        }
      } catch {
        if (live && manual) setMessage(tr('Не удалось проверить обновления. Проверь соединение.'));
      }
    };
    const manual = () => void check(true),
      focus = () => void check(false);
    // The installed app can use new web releases before its native APK changes.
    focus();
    window.addEventListener('focus', focus);
    document.addEventListener('visibilitychange', focus);
    window.addEventListener('virgin42-update-check', manual);
    return () => {
      live = false;
      window.removeEventListener('focus', focus);
      document.removeEventListener('visibilitychange', focus);
      window.removeEventListener('virgin42-update-check', manual);
    };
  }, []);
  function later() {
    if (result)
      try {
        localStorage.setItem('virgin42.later.' + result.version + '.' + result.build, String(Date.now() + 86400000));
      } catch {}
    setResult(null);
    setMessage('');
  }
  if (!result && !message) return null;
  return (
    <div className="release-prompt">
      <Modal title={result ? tr('Обновить MasterRunning?') : tr('Обновления')} onClose={later}>
        <div className="form-stack">
          {result ? (
            <>
              <strong>{tr('Доступна версия ')}{result.version}</strong>
              <p>{language === 'en' && result.notesEn ? result.notesEn : serviceText(result.notes)}</p>
              <small className="muted">
                {tr('Страница перезагрузится. Аккаунт и сохранённые тренировки останутся на месте.')}
              </small>
              <button
                className="button button-primary"
                disabled={reload}
                onClick={() => {
                  setReload(true);
                  location.reload();
                }}
              >
                <RefreshCw size={16} />
                {tr('Обновить')}
              </button>
              <button className="button button-secondary" onClick={later}>
                {tr('Позже')}
              </button>
            </>
          ) : (
            <>
              <p role="status">{message}</p>
              <button className="button button-secondary" onClick={later}>
                {tr('Готово')}
              </button>
            </>
          )}
        </div>
      </Modal>
    </div>
  );
}
