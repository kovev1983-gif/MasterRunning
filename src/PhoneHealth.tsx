import { tr, serviceText, locale } from './domain/i18n.ts';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Activity, HeartPulse, RefreshCw, ListChecks } from 'lucide-react';
import { useApp } from './store';
import { checkRelease } from './ReleasePrompt';
import { apkPath } from './domain/install';
import { CloudSource } from './CloudSources';
import { AppleWatchSync } from './AppleWatchSync';

export const phoneSources = {
  'health-connect': 'Health Connect',
  'apple-health': 'Apple Health',
} as const;
export type PhoneSource = keyof typeof phoneSources;

const problems = {
  get android() { return tr('Для Health Connect нужен Android 9 или новее.'); },
  get profile() { return tr('Открой MasterRunning и Health Connect в личном профиле телефона. В рабочем профиле обмен недоступен.'); },
  get system() { return tr('В настройках телефона найди «Здоровье и спорт» и проверь доступ MasterRunning.'); },
  get services() { return tr('Сервисы Google Play недоступны для MasterRunning. Если Health Connect установлен только внутри GBox или GSpace, приложение снаружи его не видит.'); },
  get install() { return tr('Для Android 9–13 установи «Здоровье и спорт» от Google в том же профиле телефона, где установлена MasterRunning. Проверь, не открыт ли Health Connect только внутри GBox или GSpace.'); },
  get update() { return tr('Обнови «Здоровье и спорт» от Google и открой приложение для начальной настройки. Затем вернись в MasterRunning.'); },
} as const;

type PhoneStatus = {
  standalone?: boolean;
  checking?: boolean;
  problem?: keyof typeof problems;
  source: PhoneSource;
  available: boolean;
  apiLevel?: number;
  settings?: boolean;
  accountId?: string;
  connected?: boolean;
  background?: boolean;
  busy?: boolean;
  needsAccess?: boolean;
  error?: string;
  updatedAt?: number;
  inserted?: number;
  duplicates?: number;
  skipped?: number;
};

declare global {
  interface Window { virgin42HealthStatus?: PhoneStatus }
}

const installed = /\bVirgin42\/(\d+)\.(\d+)\.(\d+)/.exec(navigator.userAgent);
const version = installed?.[0].split('/')[1];
const manualOnly = !!installed && +installed[1] === 0 && +installed[2] < 19;
// 0.19.1 can handle the first tap even before WebView delivers a status.
const canStartEarly = !!installed && !manualOnly && version !== '0.19.0';

function subscribeStatus(receive: () => void) {
  window.addEventListener('virgin42-health-status',receive);
  return () => window.removeEventListener('virgin42-health-status',receive);
}

function usePhone() {
  const {account} = useApp();
  const owner = account?.snapshot.viewer.id;
  const device = useSyncExternalStore(subscribeStatus, () => window.virgin42HealthStatus);
  const state = device && (!device.accountId || device.accountId === owner) ? device : undefined;
  const [nonce] = useState(()=>crypto.randomUUID());
  const link = (action: 'connect'|'sync'|'pick'|'disconnect'|'settings'|'retry'|'install', key: string = nonce) => {
    const url = new URL(document.baseURI);
    url.search = new URLSearchParams({nativeHealthSync:action, nonce:key, accountId:owner ?? ''}).toString();
    return url.href;
  };
  return {owner,device,state,link};
}

export function PhoneShortcut() {
  const {open} = useApp();
  const {device,state,link} = usePhone();
  const appleBrowser = /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const source = device?.source ?? (installed ? 'health-connect' : appleBrowser ? 'apple-health' : undefined);
  if (!source) return null;
  const name = phoneSources[source];
  const details = () => open({type:'import',phoneSource:source});
  const ready = device ? device.available : canStartEarly;
  const manage = state?.connected || state?.busy || device?.available === false;
  const label = source === 'apple-health' && !device ? tr('Подключить Apple Watch') : device?.available === false ? name+tr(' · Варианты подключения')
    : manage ? name + (state?.connected ? state.needsAccess ? tr(' · Проверить доступ') : tr(' · Подключено') : '') : tr('Подключить ')+name;
  const icon = source === 'health-connect' ? <Activity size={18}/> : <HeartPulse size={18}/>;
  if (ready && !manage) return (
    <a className="button button-primary" href={link('connect')} onClick={details}>{icon}{label}</a>
  );
  return <button type="button" className={'button '+(manage?'button-secondary':'button-primary')} onClick={details}>{icon}{label}</button>;
}

export function PhoneHealth({ source, nonce, openCoros }: { source: PhoneSource; nonce: string; openCoros: ()=>void }) {
  const { account } = useApp();
  const {owner,device,state:current,link} = usePhone();
  const android = source === 'health-connect';
  const name = phoneSources[source];
  const native = device?.source === source;
  const state = native ? current : undefined;
  const connected = state?.connected;
  const available = native ? device.available : android && !device && canStartEarly;
  const needsAppUpdate = android && native && !device.available && !device.problem
    && (device.apiLevel ?? 31) >= 28 && (device.apiLevel ?? 31) < 34 && device.standalone === undefined;
  const oldAndroid = android && !device && installed && !canStartEarly;
  const legacyPicker = oldAndroid && manualOnly && +installed[2] >= 6;
  const problem = android && native ? device.problem : undefined;
  const [checked,setChecked] = useState(false);
  const updated = useRef(state?.updatedAt);
  const refresh = account?.refresh;
  useEffect(() => {
    if (state?.accountId === owner && state?.updatedAt && state.updatedAt !== updated.current) {
      updated.current = state.updatedAt;
      void refresh?.();
    }
  }, [state,owner,refresh]);

  if (!android && !available) return <AppleWatchSync/>;

  const last = !!state?.updatedAt && new Date(state.updatedAt).toLocaleString(locale, {
    day:'numeric', month:'short', hour:'2-digit', minute:'2-digit'
  });
  const status = needsAppUpdate ? tr('Обнови приложение') : native && !available ? tr('Недоступно')
    : state?.checking ? tr('Проверка…') : state?.busy ? tr('Обновление…') : state?.needsAccess ? tr('Проверь доступ')
    : connected ? tr('Подключено') : oldAndroid ? tr('Версия ')+version
    : android ? 'Android' : 'iPhone';
  return (
    <section className="provider-detail phone-health" aria-label={name}>
      <div className="provider-status">
        <h3>{android ? <Activity size={19}/> : <HeartPulse size={19}/>} {name}</h3>
        <small>{status}</small>
      </div>
      {!available && <p role="status">{android
        ? needsAppUpdate ? tr('Эта версия MasterRunning работает только со встроенным Health Connect на Android 14+. Обнови MasterRunning для работы с отдельным приложением Google на Android 9–13.')
          : problem ? problems[problem]
          : native ? tr('Проверь доступность Health Connect в личном профиле телефона.')
          : oldAndroid ? manualOnly
            ? tr('В этой версии ещё нет автозагрузки. Обнови MasterRunning и нажми «Подключить Health Connect» вверху профиля.')
            : tr('Телефон ещё не передал статус Health Connect. Обнови MasterRunning, чтобы запускать подключение сразу.')
          : tr('Открой приложение MasterRunning на Android. На Android 9–13 нужно приложение «Здоровье и спорт» от Google. На Android 14 или новее Health Connect встроен в систему.')
        : native ? tr('На этом устройстве Apple Health недоступно.')
          : tr('Для подключения нужно приложение MasterRunning с поддержкой Apple Health на iPhone. В браузере пробежку можно добавить файлом.')}</p>}
      {(problem==='install'||problem==='update') &&
        <a className="button button-primary" href={link('install')}>{problem==='install'?tr('Установить'):tr('Обновить')} Health Connect</a>}
      {problem && problem!=='android' && <>
        <a className="button button-secondary" href={link('retry')} onClick={()=>setChecked(true)}>{tr('Проверить ещё раз')}</a>
        {checked && <small role="status">{tr('Health Connect по-прежнему недоступен. Можно загрузить тренировки из приложения часов.')}</small>}
      </>}
      {android && !device && !installed && !/Virgin42-iOS\//.test(navigator.userAgent) &&
        <a className="button button-primary" href={apkPath} download="MasterRunning.apk">{tr('Скачать MasterRunning для Android')}</a>}
      {(oldAndroid || needsAppUpdate) && <button className="button button-primary" type="button" onClick={checkRelease}>
        {tr('Обновить MasterRunning для подключения')}
      </button>}
      {available && <>
        {state?.checking ? <button className="button button-primary" disabled type="button">{tr('Проверяем доступ…')}</button>
          : state?.busy ? <button className="button button-primary" disabled type="button">{tr('Загружаем пробежки…')}</button>
          : connected && !state?.needsAccess
          ? <a className="button button-primary" href={link('sync')}><RefreshCw size={17}/>{tr('Обновить сейчас')}</a>
          : <a className="button button-primary" href={link('connect')}>{state?.needsAccess ? tr('Проверить доступ') : tr('Подключить ')+name}</a>}
        {!connected && <>
          <p>{tr('В приложении часов включи передачу тренировок и дистанции в ')}{name}{tr('. MasterRunning загрузит пробежки за 29 дней и будет добавлять новые автоматически.')}</p>
          <p>{tr('Время и дистанция попадут в журнал и групповой зачёт. Доступные GPS-маршруты сначала видишь только ты.')}</p>
        </>}
        {connected && <div className="phone-health-summary" role="status">
          <strong>{state.background ? tr('Автоматически в фоне') : tr('При открытии MasterRunning')}</strong>
          {last && <span>{tr('Проверено ')}{last}</span>}
          {!!last && (state.inserted || state.duplicates ?
            <span>{tr('Добавлено · ')}{state.inserted ?? 0}{tr('　Уже в журнале · ')}{state.duplicates ?? 0}</span> :
            !state.skipped && <span>{tr('Доступных пробежек за период нет')}</span>)}
          {!!state.skipped && <span>{tr('Без дистанции или времени · ')}{state.skipped}</span>}
        </div>}
        {state?.needsAccess && <p>{android
          ? tr('В «Здоровье и спорт» открой разрешения MasterRunning и включи чтение тренировок и дистанции.')
          : tr('Проверь доступ MasterRunning к тренировкам и дистанции в «Здоровье» → профиль → «Приложения и службы».')}</p>}
        {connected && android && !state.background && <p>{tr('Для фоновой загрузки разреши чтение в фоне в настройках Health Connect, если оно доступно на телефоне.')}</p>}
        {connected && android && last && !state.inserted && !state.duplicates && <p>{tr('Если в журнале нет пробежки, проверь, передаёт ли приложение часов в Health Connect и тренировку, и дистанцию.')}</p>}
        {connected && !android && !state.inserted && !state.duplicates && last && <p>{tr('Если в «Здоровье» есть пробежки, проверь разрешения MasterRunning на чтение тренировок.')}</p>}
      </>}
      {state?.error && <p className="form-error" role="alert">{serviceText(state.error)}</p>}
      {android && state?.settings && !state.busy && (!available || state.error || state.needsAccess || (connected && !state.background)) &&
        <><a className="button button-secondary" href={link('settings')}>{tr('Открыть настройки Health Connect')}</a>
          <small>{tr('Выбери «Разрешения для приложений» → MasterRunning.')}</small></>}
      {android && native && (!available || state?.error || state?.needsAccess || (connected && last && !state.inserted && !state.duplicates)) &&
        <CloudSource provider="coros" onChooseFile={()=>{}} fileBusy={false} quickCoros={openCoros}/>}
      {(available || legacyPicker) && !state?.busy && !state?.checking && <>
        <a className="button button-secondary" href={legacyPicker
          ? new URL('?nativeHealth='+nonce,document.baseURI).href : link('pick',nonce)}>
          <ListChecks size={18}/>{tr('Выбрать одну пробежку')}
        </a>
        {android && <small>{tr('Для GPS-маршрута Android может запросить отдельное разрешение при выборе пробежки.')}</small>}
      </>}
      {connected && !state?.checking && <a className="text-button" href={link('disconnect')}>{tr('Отключить на этом телефоне')}</a>}
    </section>
  );
}
