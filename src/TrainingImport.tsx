import { tr, locale } from './domain/i18n.ts';
import { useEffect, useRef, useState } from 'react';
import { Activity, FileUp, HeartPulse, Watch } from 'lucide-react';
import { connectionMessage } from './account';
import { numberRu, pluralRuns, todayInMoscow, displayDate } from './domain/analytics';
import type { ImportedRun } from './domain/types';
import { maxFitBytes } from './domain/types';
import { useApp } from './store';
import { providers, CloudSource, initialProvider, type Provider } from './CloudSources';
import { PhoneHealth, phoneSources, type PhoneSource } from './PhoneHealth';
import { xmlRuns } from './domain/xml-workout';

declare global {
  interface Window {
    virgin42SharedFit?: boolean;
  }
}

export function vendorLabel(vendor?: string) {
  if (vendor && Object.hasOwn(providers, vendor)) return providers[vendor as Provider][0];
  if (vendor && Object.hasOwn(phoneSources,vendor)) return phoneSources[vendor as PhoneSource];
  if (vendor === 'gps') return tr('GPS телефона');
  if (vendor === 'garmin') return 'Garmin';
  return 'FIT';
}

const timeFormat = () => new Intl.DateTimeFormat(locale, {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Europe/Moscow',
});
function elapsed(seconds: number) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return (
    (hours ? hours + ':' + String(minutes).padStart(2, '0') : String(minutes)) +
    ':' +
    String(seconds % 60).padStart(2, '0')
  );
}

export function TrainingImport({initialPhone}: {initialPhone?: PhoneSource}) {
  const { account, close, navigate,showImpact } = useApp();
  const input = useRef<HTMLInputElement>(null);
  const worker = useRef<Worker | null>(null);
  const sequence = useRef(0);
  const [nonce]=useState(()=>crypto.randomUUID());
  useEffect(()=>{const receive=(ev:Event)=>{const d=(ev as CustomEvent).detail;if(d?.nonce!==nonce)return;if(d.error)setError(d.error);else if(d.run){setError("");setIsGpx(false);setReceipt(undefined);setRuns([d.run]);}};window.addEventListener("virgin42-health",receive);return()=>window.removeEventListener("virgin42-health",receive)},[nonce]);
  const [runs, setRuns] = useState<ImportedRun[]>([]);
  const [busy, setBusy] = useState(false);
  const [provider, setProvider] = useState<Provider | PhoneSource>(() => {
    if (initialPhone) return initialPhone;
    const source = new URL(location.href).searchParams.get('connections');
    return source && Object.hasOwn(phoneSources,source) ? source as PhoneSource : initialProvider();
  });
  const phone = provider === 'health-connect' || provider === 'apple-health';
  const [confirmRun, setConfirmRun] = useState(false),
    [isGpx, setIsGpx] = useState(false);
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState<{ inserted: number; duplicates: number }>();
  useEffect(
    () => () => {
      ++sequence.current;
      worker.current?.terminate();
    },
    [],
  );

  async function read(file?: File) {
    if (!file) return;
    const turn = ++sequence.current;
    worker.current?.terminate();
    setRuns([]);
    setReceipt(undefined);
    setIsGpx(false);
    setConfirmRun(false);
    setError('');
    setBusy(true);
    const fail = (reason: string) => {
      if (sequence.current !== turn) return;
      worker.current?.terminate();
      setBusy(false);
      setError(reason);
    };
    if (file.size > maxFitBytes) return fail(tr('Выбери файл до 16 МБ'));
    try {
      const buffer = await file.arrayBuffer();
      if (sequence.current !== turn) return;
      if (
        /\.(gpx|tcx|xml)$/i.test(file.name) ||
        new TextDecoder().decode(buffer.slice(0, 96)).trimStart().startsWith('<')
      ) {
        if (buffer.byteLength > 4 * 1024 * 1024) throw Error(tr('Выбери GPX или TCX до 4 МБ'));
        const text = new TextDecoder().decode(buffer);
        const parsed = xmlRuns(text, phone ? 'file' : provider);
        setIsGpx(/<(?:[\w-]+:)?gpx(?:\s|>)/i.test(text));
        setRuns(parsed);
        setBusy(false);
        return;
      }
      const reader = new Worker(new URL('./fit-worker.ts', import.meta.url), { type: 'module' });
      worker.current = reader;
      reader.onerror = () => fail(tr('Не удалось прочитать файл. Попробуй ещё раз.'));
      reader.onmessage = ({ data }: MessageEvent<{ runs?: ImportedRun[]; error?: string }>) => {
        if (sequence.current !== turn) return;
        if (!data.runs) return fail(data.error ?? tr('Не удалось прочитать файл'));
        reader.terminate();
        setRuns(data.runs);
        setBusy(false);
      };
      reader.postMessage(buffer, [buffer]);
    } catch (e) {
      fail(e instanceof Error ? e.message : tr('Не удалось открыть файл на устройстве'));
    }
  }
  async function save() {
    if (!account || busy || !runs.length) return;
    setBusy(true);
    setError('');
    try {
      const result = await account.change({
        type: 'training.import',scoreImpact:true,
        accountId: account.snapshot.viewer.id,
        runs,
      });
      if (!result) throw new Error('missing receipt');
      if(result.scoreImpact?.length)showImpact(result.scoreImpact);
      setReceipt(result);
      setRuns([]);
    } catch (e) {
      setError(connectionMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="form-stack">
      {!runs.length && !receipt && (
        <>
          <div className="source-grid" role="group" aria-label={tr('Источник тренировки')}>
            {(Object.keys(providers) as Provider[]).map((p) => (
              <button
                key={p}
                type="button"
                disabled={busy}
                aria-pressed={provider === p}
                onClick={() => {
                  setProvider(p);
                  setError('');
                }}
              >
                {providers[p][0]}
              </button>
            ))}
            {(Object.keys(phoneSources) as PhoneSource[]).map(id => (
              <button type="button" key={id} disabled={busy} className="phone-source"
                aria-pressed={provider === id} onClick={() => {setProvider(id);setError('')}}>
                {id === 'health-connect' ? <Activity size={16}/> : <HeartPulse size={16}/>}
                {phoneSources[id]}
              </button>
            ))}
          </div>
          {phone ? <PhoneHealth key={provider} source={provider} nonce={nonce} openCoros={()=>{setProvider('coros');setError('')}}/> :
            <CloudSource key={provider} provider={provider} onChooseFile={()=>input.current?.click()} fileBusy={busy}/>}
          {!phone && /Virgin42\/(?!0\.[0-6](?:\.|\s))/.test(navigator.userAgent)&&<details className="provider-detail"><summary>{tr('Garmin Connect IQ · опытная версия')}</summary><p>{tr('Для часов с отдельным приложением MasterRunning. Garmin Connect остаётся подключён. Без приложения на часах доступен импорт FIT.')}</p><a className="button button-secondary" href={new URL("?garminLink="+nonce,document.baseURI).href}>{tr('Принять с Garmin')}</a></details>}
        </>
      )}
      {!runs.length && !receipt && provider!=='suunto' && !phone && (
        <div className="import-source">
          <Watch size={24} />
          <div>
            <strong>{tr('Из файла')}</strong>
            <p>{tr(providers[provider][1])}</p>
          </div>
        </div>
      )}
      <input
        ref={input}
        type="file"
        hidden
        accept=".fit,.gpx,.tcx,application/gpx+xml,application/vnd.garmin.tcx+xml,application/xml,text/xml,application/fit,application/x-fit,application/vnd.ant.fit,application/octet-stream,application/fits,image/fits"
        aria-label={tr('Файл тренировки FIT, GPX или TCX')}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          void read(file);
        }}
      />
      {!runs.length && !receipt && provider!=='suunto' && (
        <button
          className="button button-secondary"
          type="button"
          disabled={busy}
          onClick={() => input.current?.click()}
        >
          <FileUp size={18} />
          {window.virgin42SharedFit ? tr('Открыть переданную тренировку') : tr('Выбрать FIT, GPX или TCX')}
        </button>
      )}
      {busy && (
        <p role="status" className="muted small">
          {tr('Обрабатываем тренировку…')}
        </p>
      )}
      {runs.length > 0 && (
        <>
          <div className="import-preview">
            {runs.map((run, index) => {
              const start = new Date(run.start * 1000);
              return (
                <div className="import-run" key={index}>
                  <small>
                    {vendorLabel(run.vendor)} · {displayDate(todayInMoscow(start))} ·{' '}
                    {timeFormat().format(start)}{tr(' мск')}
                  </small>
                  <strong>{numberRu(run.distanceM / 1000, 3)}{tr(' км')}</strong>
                  <span>
                    {run.durationSec === null ? (
                      tr('Без времени')
                    ) : (
                      <>
                        <small>{tr('Время')}</small>
                        {elapsed(run.durationSec)}
                      </>
                    )}
                  </span>
                </div>
              );
            })}
          </div>
          {runs.some(run => Object.hasOwn(phoneSources,run.vendor)) && (
            <p className="muted small">{tr('Время и дистанция учитываются в рейтингах. Маршрут доступен только тебе, пока ты не изменишь видимость.')}</p>
          )}
          {isGpx && (
            <label className="option-toggle">
              <input
                type="checkbox"
                checked={confirmRun}
                onChange={(e) => setConfirmRun(e.target.checked)}
              />
              {tr('Это запись моей пробежки')}
            </label>
          )}
          <button
            type="button"
            className="button button-primary"
            disabled={busy || (isGpx && !confirmRun)}
            onClick={() => void save()}
          >
            {tr('Сохранить в журнал')}
          </button>
        </>
      )}
      {receipt && (
        <div role="status" className="import-receipt">
          <strong>{receipt.inserted ? tr('Добавлено в журнал') : tr('Пробежка уже в журнале')}</strong>
          {receipt.inserted > 0 && (
            <p>
              {receipt.inserted} {pluralRuns(receipt.inserted)}
            </p>
          )}
          {receipt.duplicates > 0 && <p>{tr('Ранее импортировано · ')}{receipt.duplicates}</p>}
          <button
            type="button"
            className="button button-primary"
            onClick={() => {
              close();
              navigate('trainings');
            }}
          >
            {tr('Открыть журнал')}
          </button>
        </div>
      )}
      {(runs.length > 0 || receipt) && (
        <button
          type="button"
          className="button button-secondary"
          disabled={busy}
          onClick={() => {
            if (phone) { setRuns([]);setReceipt(undefined);setError(''); }
            else input.current?.click();
          }}
        >
          {phone ? tr('К подключениям') : tr('Выбрать другой файл')}
        </button>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
