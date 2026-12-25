import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Check, Copy, HeartPulse, RefreshCw } from 'lucide-react';
import { api, connectionMessage } from './account';
import { tr, locale } from './domain/i18n';
import { useApp } from './store';

type WatchStatus = { linked: boolean; receivedAt: string | null; syncedAt: string | null; error: 'format' | null; token?: string };
const exportApp = 'https://apps.apple.com/ru/app/health-data-export/id6758620223';

function CopyField({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => setCopied(false), [value]);
  return <label className="apple-watch-field">
    <span>{label}</span>
    <div>
      <input ref={field} value={value} readOnly onFocus={event => event.target.select()} aria-label={label}/>
      <button type="button" className="button button-secondary" aria-label={copied ? tr('Скопировано') : tr('Копировать')}
        onClick={async () => {
          try { await navigator.clipboard.writeText(value); setCopied(true); }
          catch { field.current?.focus(); field.current?.select(); }
        }}>{copied ? <Check size={19}/> : <Copy size={19}/>}</button>
    </div>
  </label>;
}

export function AppleWatchSync() {
  const { account } = useApp();
  const owner = account?.snapshot.viewer.id;
  const [status, setStatus] = useState<WatchStatus>();
  const [secret, setSecret] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const revision = useRef(0), changing = useRef(false);
  const lastSync = useRef<string | null | undefined>(undefined);
  const refreshAccount = account?.refresh;
  const endpoint = new URL('api/apple-watch/import', location.hostname === 'vergin42.ru' ? 'https://master-running.com/' : document.baseURI).href;

  const refreshStatus = useCallback(async () => {
    if (!owner || changing.current) return;
    const step = revision.current;
    try {
      const result = await api<WatchStatus>('apple-watch');
      if (step !== revision.current) return;
      setStatus(result);
      setError('');
      if (lastSync.current !== undefined && result.syncedAt && result.syncedAt !== lastSync.current) void refreshAccount?.();
      lastSync.current = result.syncedAt;
    } catch (cause) { if (step === revision.current) setError(connectionMessage(cause)); }
  }, [owner, refreshAccount]);

  useEffect(() => {
    setStatus(undefined); setSecret(''); lastSync.current = undefined;
    void refreshStatus();
    const visible = () => { if (!document.hidden) void refreshStatus(); };
    const timer = window.setInterval(visible, 8000);
    window.addEventListener('focus', visible);
    document.addEventListener('visibilitychange', visible);
    return () => { revision.current++; clearInterval(timer); window.removeEventListener('focus', visible); document.removeEventListener('visibilitychange', visible); };
  }, [refreshStatus]);

  async function manage(action: 'connect'|'disconnect') {
    if (!owner || changing.current) return;
    changing.current = true; setBusy(true); setError('');
    const step = ++revision.current;
    try {
      const result = await api<WatchStatus>('apple-watch', { action });
      if (step !== revision.current) return;
      setStatus(result); setSecret(result.token ?? ''); lastSync.current = result.syncedAt;
    } catch (cause) { if (step === revision.current) setError(connectionMessage(cause)); }
    finally { changing.current = false; setBusy(false); }
  }

  const stamp = (value?: string | null) => value ? new Date(value).toLocaleString(locale, {dateStyle:'medium',timeStyle:'short'}) : '';
  const label = status?.error ? tr('Проверь формат выгрузки') : status?.syncedAt ? tr('Подключено') : status?.receivedAt ? tr('Связь проверена') : status?.linked ? tr('Ожидание iPhone') : tr('Автосинхронизация');
  return <section className="provider-detail phone-health apple-watch-sync" aria-label="Apple Watch">
    <div className="provider-status"><h3><HeartPulse size={20}/> Apple Watch</h3><small>{label}</small></div>
    <p>{tr('Бесплатная автоматическая синхронизация через Health Data Export на iPhone с iOS 17 или новее. Пробежки передаются прямо из «Здоровья» в твой аккаунт MasterRunning.')}</p>
    <a className="button button-secondary" href={exportApp} target="_blank" rel="noopener noreferrer"><ArrowUpRight size={17}/>{tr('Установить Health Data Export')}</a>
    {!owner && <p>{tr('Войди в свой аккаунт, чтобы подключить Apple Watch.')}</p>}
    {owner && !status && !error && <p role="status">{tr('Проверяем подключение…')}</p>}
    {owner && status && !status.linked && <button className="button button-primary" type="button" disabled={busy} onClick={() => void manage('connect')}>
      {tr('Подключить Apple Watch')}
    </button>}
    {status?.linked && <>
      <div className="phone-health-summary" role="status">
        <strong>{label}</strong>
        {status.receivedAt && <span>{tr('Последнее сообщение · ')}{stamp(status.receivedAt)}</span>}
        {status.syncedAt && <span>{tr('Последняя синхронизация · ')}{stamp(status.syncedAt)}</span>}
        {status.error && <span>{tr('iPhone связался с сервером. Проверь выбор тренировок в Health Data Export и формат JSON.')}</span>}
        {!status.receivedAt && <span>{tr('Настрой отправку на iPhone, затем нажми проверку связи.')}</span>}
      </div>
      <div className="apple-watch-steps">
        <p><strong>1.</strong> {tr('Открой Health Data Export → Автоматизация → добавь HTTPS Webhook.')}</p>
        <CopyField label={tr('Адрес сервера')} value={endpoint}/>
        {secret ? <>
          <CopyField label={tr('Bearer Token · личный ключ')} value={secret}/>
          <small>{tr('Ключ показывается один раз. Вставь его в поле Bearer Token в приложении Health Data Export.')}</small>
        </> : <button type="button" className="button button-secondary" disabled={busy} onClick={() => void manage('connect')}>{tr('Создать новый ключ подключения')}</button>}
        <p><strong>2.</strong> {tr('Выбери только Workouts / Тренировки, формат JSON, маршруты GPS и период отправки каждый час.')}</p>
        <p><strong>3.</strong> {tr('Разреши чтение тренировок и маршрутов в «Здоровье». Сохрани автоматизацию и проверь соединение.')}</p>
        <small>{tr('iOS выбирает фактическое время фоновой отправки. В журнал сохраняются только беговые тренировки, GPS-маршруты сначала видишь ты.')}</small>
      </div>
      <button className="button button-secondary" type="button" disabled={busy} onClick={() => void refreshStatus()}><RefreshCw size={17}/>{tr('Проверить подключение')}</button>
      <button className="text-button" type="button" disabled={busy} onClick={() => void manage('disconnect')}>{tr('Отключить Apple Watch')}</button>
    </>}
    {error && <p role="alert" className="form-error">{error} {owner && <button type="button" className="text-button" onClick={() => void refreshStatus()}>{tr('Повторить')}</button>}</p>}
  </section>;
}
