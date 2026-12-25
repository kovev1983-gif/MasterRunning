import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Check, Copy, HeartPulse, RefreshCw } from 'lucide-react';
import { api, connectionMessage } from './account';
import { tr, locale } from './domain/i18n';
import { useApp } from './store';

type WatchStatus = { linked: boolean; receivedAt: string | null; syncedAt: string | null; error: 'format' | null; connectionUrl?: string };
const exportApp = 'https://apps.apple.com/app/actually-free-health-data/id6847408042';
const legacyExportApp = 'https://apps.apple.com/app/health-data-export/id6758620223';

function CopyConnection({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  const [manual, setManual] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => { setCopied(false); setManual(false); }, [value]);
  useEffect(() => { if (manual) { field.current?.focus(); field.current?.select(); } }, [manual]);
  return <div className="apple-watch-copy">
    <button type="button" className="button button-primary" onClick={async () => {
      try { await navigator.clipboard.writeText(value); setCopied(true); setManual(false); }
      catch { setManual(true); }
    }}>{copied ? <Check size={18}/> : <Copy size={18}/>}{tr(copied ? 'Ссылка скопирована' : 'Скопировать ссылку подключения')}</button>
    {manual && <label className="apple-watch-field">
      <span>{tr('Выдели и скопируй личную ссылку')}</span>
      <input ref={field} value={value} readOnly autoComplete="off" spellCheck={false} onFocus={event => event.target.select()}/>
    </label>}
  </div>;
}

export function AppleWatchSync() {
  const { account } = useApp();
  const owner = account?.snapshot.viewer.id;
  const [status, setStatus] = useState<WatchStatus>();
  const [connectionUrl, setConnectionUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const revision = useRef(0), changing = useRef(false);
  const lastSync = useRef<string | null | undefined>(undefined);
  const refreshAccount = account?.refresh;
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
    setStatus(undefined); setConnectionUrl(''); lastSync.current = undefined;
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
      setStatus(result); setConnectionUrl(result.connectionUrl ?? ''); lastSync.current = result.syncedAt;
    } catch (cause) { if (step === revision.current) setError(connectionMessage(cause)); }
    finally { changing.current = false; setBusy(false); }
  }

  const stamp = (value?: string | null) => value ? new Date(value).toLocaleString(locale, {dateStyle:'medium',timeStyle:'short'}) : '';
  const label = status?.error ? tr('Проверь формат выгрузки') : status?.syncedAt ? tr('Подключено') : status?.receivedAt ? tr('Связь проверена') : status?.linked ? tr('Ожидание iPhone') : tr('Автосинхронизация');
  return <section className="provider-detail phone-health apple-watch-sync" aria-label="Apple Watch">
    <div className="provider-status"><h3><HeartPulse size={20}/> Apple Watch</h3><small>{label}</small></div>
    <p>{tr('Бесплатная синхронизация Apple Watch на iPhone с iOS 17 или новее. Настрой один раз, и новые пробежки будут поступать из «Здоровья» автоматически.')}</p>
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
        {status.error && <span>{tr('iPhone связался с сервером. Проверь выбор тренировок в приложении для синхронизации.')}</span>}
        {!status.receivedAt && <span>{tr('Выполни три шага ниже, затем проверь подключение.')}</span>}
        {status.receivedAt && !status.syncedAt && !status.error && <span>{tr('Связь работает. Сохрани подключение на iPhone, чтобы получать пробежки.')}</span>}
      </div>
      {!status.syncedAt && <div className="apple-watch-steps">
        <p><strong>1.</strong> {tr('Скопируй свою личную ссылку.')}</p>
        {connectionUrl ? <CopyConnection value={connectionUrl}/> : <>
          <button type="button" className="button button-secondary" disabled={busy} onClick={() => void manage('connect')}>{tr('Создать новую ссылку подключения')}</button>
          <small>{tr('Новая ссылка отключит предыдущую.')}</small>
        </>}
        <small>{tr('Показываем ссылку один раз. Она предназначена только для твоего телефона.')}</small>
        <p><strong>2.</strong> {tr('Установи Actually Free Health Data. Оставь включённым только Workouts (тренировки), включи Include GPS routes и нажми Allow Health access.')}</p>
        <a className="button button-secondary" href={exportApp} target="_blank" rel="noopener noreferrer"><ArrowUpRight size={17}/>{tr('Бесплатно в App Store')}</a>
        <p><strong>3.</strong> {tr('В новом приложении открой Destinations → Webhook. Вставь ссылку в поле URL, нажми Send test и Save.')}</p>
        <small>{tr('Новые тренировки будут отправляться в фоне. Время отправки выбирает iPhone, GPS-маршруты сначала видишь ты.')}</small>
        <details className="apple-watch-legacy">
          <summary>{tr('У меня уже есть Health Data Export')}</summary>
          <p>{tr('В Health Data Export добавь отправку на сайт (Automations → HTTPS Webhook). Вставь эту же ссылку в поле URL, оставь Bearer Token пустым, выбери тренировки, JSON, маршруты и отправку каждый час.')}</p>
          <a href={legacyExportApp} target="_blank" rel="noopener noreferrer">Health Data Export <ArrowUpRight size={13}/></a>
        </details>
      </div>}
      <button className="button button-secondary" type="button" disabled={busy} onClick={() => void refreshStatus()}><RefreshCw size={17}/>{tr('Проверить подключение')}</button>
      {status.syncedAt && <details className="apple-watch-legacy"><summary>{tr('Настроить подключение заново')}</summary>
        <p>{tr('Новая ссылка отключит предыдущую.')}</p>
        <button type="button" className="button button-secondary" disabled={busy} onClick={() => void manage('connect')}>{tr('Создать новую ссылку подключения')}</button>
      </details>}
      <button className="text-button" type="button" disabled={busy} onClick={() => void manage('disconnect')}>{tr('Отключить Apple Watch')}</button>
    </>}
    {error && <p role="alert" className="form-error">{error} {owner && <button type="button" className="text-button" onClick={() => void refreshStatus()}>{tr('Повторить')}</button>}</p>}
  </section>;
}
