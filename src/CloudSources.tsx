import { tr, serviceText, locale } from './domain/i18n.ts';
import { useState, useEffect } from 'react';
import { RefreshCw, Link2, FileUp } from 'lucide-react';
import { api, connectionMessage } from './account';
import { addDays, displayDate, todayInMoscow, numberRu } from './domain/analytics';
import type { ImportedRun } from './domain/types';
import { useApp } from './store';
import {useCachedStrava} from './private-strava';

export const providers = {
  coros: [
    'COROS',
    'Открой пробежку в COROS, выбери экспорт данных и формат FIT. На Android можно сразу поделиться файлом с MasterRunning.',
  ],
  suunto: ['Suunto', 'В приложении Suunto открой пробежку, нажми ⋯ и выбери экспорт в FIT. На Android можно поделиться файлом с MasterRunning.'],
  polar: ['Polar', 'В дневнике Polar Flow открой тренировку и выбери экспорт FIT, TCX или GPX.'],
  strava: ['Strava', 'На сайте Strava открой свою тренировку и выбери экспорт оригинала или GPX.'],
  huawei: [
    'Huawei',
    'В Huawei Health открой уличную тренировку с GPS и экспортируй маршрут. GPX без времени можно открыть на карте.',
  ],
  amazfit: [
    'Amazfit',
    'В Zepp можно связать аккаунт со Strava. Также подойдёт файл записанной пробежки в одном из поддерживаемых форматов.',
  ],
} as const;
export type Provider = keyof typeof providers;
export function initialProvider(): Provider {
  const id = new URL(location.href).searchParams.get('connections') ?? '';
  return Object.hasOwn(providers, id) ? (id as Provider) : 'coros';
}
type Status = {
  ready: boolean;
  connected: boolean;
  lastPull: string | null;
  automatic: boolean;
  error?: string;
  webhook?:boolean;
  availability?:'region'|'configuration'|'available';
};
export function CloudSource({provider,onChooseFile,fileBusy,quickCoros}: {provider: Provider;onChooseFile:()=>void;fileBusy:boolean;quickCoros?:()=>void}) {
  const { account } = useApp();
  const bridge = provider === 'amazfit' || provider === 'huawei',
    id = bridge ? 'strava' : provider;
  const [info, setInfo] = useState<Status>(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [msg, setMsg] = useState('');
  const today=todayInMoscow(),[from,From]=useState(addDays(today,-6)),[to,To]=useState(today);const validRange=!!from&&!!to&&from<=to&&to<=today&&from>=addDays(to||today,-29);
  const native = /Virgin42(?:-iOS)?\//.test(navigator.userAgent);
  const cached=useCachedStrava();
  async function reload() {
    const statuses = await api<Record<string, Status>>('sync/status');
    setInfo(statuses[id]);
  }
  useEffect(() => {
    let live = true;
    setInfo(undefined);setError('');setMsg('');
    const refresh=()=>{if(document.hidden)return;void api<Record<string, Status>>('sync/status')
      .then((v) => {
        if (live) setInfo(v[id]);
      })
      .catch((e) => {
        if (live) setError(connectionMessage(e));
      })};
    refresh();const interval=window.setInterval(refresh,60000);document.addEventListener('visibilitychange',refresh);
    return () => {
      live = false;
      clearInterval(interval);document.removeEventListener('visibilitychange',refresh);
    };
  }, [id]);
  async function act(action: 'start' | 'pull' | 'disconnect' | 'automatic') {
    if (busy) return;
    setBusy(true);
    setError('');
    setMsg('');
    try {
      if (action === 'start') {
        const r = await api<{ url: string; userCode?: string; interval?: number }>(
          'sync/' + id + '/start',
          {},
        );
        location.assign(r.url);
      } else if (action === 'pull') {
        const r = await api<{ runs?: ImportedRun[]; inserted?: number; duplicates?: number; files?:number;pending?:number;skipped?:number;notice?:string }>(
          'sync/' + id + '/pull',
          id==='coros'?{start:from,end:to}:{},
        );
        if (id === 'strava') {
          window.dispatchEvent(new Event('virgin42-strava-change'));
          setMsg(
            r.runs?.length
              ? tr('Только для тебя · Strava')
              : tr('За последние 30 дней пробежек не найдено'),
          );
        } else if (id==='suunto') {
          setMsg(r.inserted || r.duplicates
            ? tr('Добавлено в журнал · ')+r.inserted+tr(' · Уже в журнале · ')+r.duplicates+(r.pending?tr(' · Маршрутов в очереди · ')+r.pending:'')
            : tr('За последние 30 дней пробежек нет. Проверь, появилась ли тренировка в приложении Suunto.'));
          await account?.refresh();
        } else {
          setMsg(id==='coros'&&!r.inserted&&!r.duplicates?(r.files?tr('В выбранном периоде нет завершённых пробежек.'):tr('COROS не нашёл тренировок за выбранные даты. Проверь период и синхронизацию часов с приложением COROS.')):tr('Добавлено в журнал · ')+r.inserted+tr(' / Уже учтено · ')+r.duplicates);if(r.skipped)setMsg(m=>m+tr(' По сводке без FIT · ')+r.skipped+'. '+(r.notice||tr('Сведения о дистанции и времени сохранены.')));
          await account?.refresh();
        }
      } else if (action === 'automatic')
        await api('sync/' + id + '/automatic', { enabled: !info?.automatic });
      else {
        await api('sync/' + id + '/disconnect', {});
        if(id==='strava')window.dispatchEvent(new Event('virgin42-strava-change'));
        setMsg(tr('Сохранённый доступ удалён из MasterRunning'));
      }
      await reload();
    } catch (e) {
      setError(connectionMessage(e));if(action==='pull')await reload().catch(()=>{});
    } finally {
      setBusy(false);
    }
  }
  if (quickCoros && id === 'coros') return (
    <div className="health-coros">
      <div className="provider-status">
        <strong>{tr('COROS напрямую')}</strong>
        {info?.connected && <small>{tr('Подключён')}</small>}
      </div>
      {info?.connected && <p>{info.automatic ? tr('Автозагрузка включена.') : tr('Можно загрузить пробежки за 7 дней.')}
        {info.lastPull && tr(' Обновлено ')+new Date(info.lastPull).toLocaleString(locale,{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})}</p>}
      {info?.connected && <button className="button button-primary" disabled={busy} type="button" onClick={()=>void act('pull')}>
        <RefreshCw size={17}/>{busy?tr('Загрузка…'):tr('Загрузить из COROS за 7 дней')}
      </button>}
      {(error || info?.error) && <p className="form-error" role="alert">{error || serviceText(info?.error || '')}</p>}
      {msg && <p role="status">{msg}</p>}
      <button className={info?.connected?'text-button':'button button-secondary'} disabled={busy} type="button" onClick={quickCoros}>
        {info?.connected ? tr('Другой период и настройки COROS') : tr('Открыть подключение COROS')}
      </button>
    </div>
  );
  return (
    <section className="provider-detail">
      <div className="provider-status">
        <h3>{bridge ? tr('Через Strava') : tr('Аккаунт ') + providers[provider][0]}</h3>
        <small>
          {info?.connected
            ? tr('Подключён')
            : info?.ready
              ? tr('Можно подключить')
              : info
                ? (id==='suunto'?tr('Доступен импорт FIT'):tr('Без подключения'))
                : tr('Проверяем…')}
        </small>
      </div>
      {bridge && (
        <p>
          {provider === 'huawei'
            ? tr('В Huawei Health выбери «Я» → управление конфиденциальностью → обмен данными → Strava. Доступность зависит от региона.')
            : tr('В Zepp открой профиль и привяжи Strava в разделе сторонних аккаунтов.')}
        </p>
      )}
      {id === 'strava' && (
        <p>
          {tr('После подключения новые пробежки и изменения за последние 30 дней загружаются автоматически, даже когда MasterRunning закрыта. Километры видны на твоём табло «Дистанция», GPS-маршруты — на личной карте. В групповых рейтингах этих данных нет.')}
        </p>
      )}
      {id === 'coros' && <p>{tr('Оставь часы подключёнными к COROS. После пробежки синхронизируй их с COROS. MasterRunning сможет получить дистанцию, время и записанный GPS-трек. Привязка часов сохраняется.')}</p>}
      {id==='suunto' && info?.ready && <p>{tr('Синхронизируй часы с приложением Suunto. MasterRunning загрузит пробежки за последние 30 дней. Дистанция попадёт в журнал, записанный GPS-маршрут — на карту.')}</p>}
      {native&&/Virgin42\/(?!0\.[0-6](?:\.|\s))/.test(navigator.userAgent)&&<section><strong>{tr('Прямой Bluetooth')}</strong><p>{tr('Пульс, скорость и каденс во время совместимой трансляции. Историю и GPS-маршруты часы этим способом не передают. Если COROS занят, оставь обычное сопряжение и выбери загрузку через аккаунт.')}</p><a className="button button-secondary" href={new URL('?watchBroadcast=1',document.baseURI).href}>{tr('Найти трансляцию часов')}</a></section>}
      {id === 'polar' && (
        <p>
          {tr('Polar передаёт тренировки, загруженные после подключения. Более ранние можно добавить файлом.')}
        </p>
      )}
      {id==='suunto' && info && !info.ready && <p>{tr('Вход в Suunto откроется после выдачи партнёрского доступа MasterRunning. Уже сейчас можно добавить пробежку вместе с её GPS-маршрутом из файла.')}</p>}
      {id!=='suunto' && info && !info.ready && (
        <p>
          {id==='strava'?(info.availability==='region'?<>{tr('Strava ограничивает доступ из региона сервера MasterRunning. Облачная синхронизация временно недоступна. ')}<a href="https://support.strava.com/en-us/articles/15401978-is-strava-available-in-my-country" target="_blank" rel="noreferrer">{tr('Подробнее у Strava')}</a>.</>:tr('Подключение через Strava пока не активировано для MasterRunning. Когда оно откроется, здесь можно будет войти в свой аккаунт.')):(tr('Для подключения аккаунта нужны ключи ')+providers[provider][0]+tr(' для MasterRunning.'))}{tr(' Импорт файла уже доступен.')}
        </p>
      )}
      {id==='strava'&&info&&!info.ready&&<p>{tr('На совместимом Android можно выбрать тренировку из Health Connect, если Strava записала её туда. ')}<a href="https://support.strava.com/en-us/articles/15401554-health-connect-and-strava" target="_blank" rel="noreferrer">{tr('Как связать Strava с Health Connect')}</a>.</p>}
      {info?.ready &&
        !info.connected &&
        (native ? (
          <a
            className="button button-secondary"
            href={new URL('?connections=' + id + '&externalSync=1', document.baseURI).href}
          >
            {tr('Подключить в браузере')}
          </a>
        ) : (
          <button
            type="button"
            className="button button-secondary"
            disabled={busy}
            onClick={() => void act('start')}
          >
            <Link2 size={16} />
            {tr('Подключить ')}{id === 'strava' ? 'Strava' : providers[provider][0]}
          </button>
        ))}
      {info?.ready && info.connected && (
        <>
          <p>
            {id === 'coros' ? tr('До 50 пробежек и 10 FIT-файлов за запрос. Если COROS не передал файл, в журнале сохраняются время и дистанция из списка занятий. ') : ''}
            {id !== 'strava' ? tr('Сохранённые пробежки учитываются в групповых результатах.') : ''}
          </p>
          {id==='coros'&&<div className="tools-panel"><div className="route-line"><label>{tr('С')}<input aria-label={tr('COROS с даты')} type="date" value={from} max={to||today} onChange={e=>From(e.target.value)}/></label><label>{tr('По')}<input aria-label={tr('COROS по дату')} type="date" value={to} max={today} onChange={e=>To(e.target.value)}/></label></div><div className="route-line">{[1,7,30].map(n=><button type="button" className="text-button" key={n} onClick={()=>{From(addDays(today,1-n));To(today)}}>{n===1?tr('Сегодня'):n+tr(' дней')}</button>)}</div>{!validRange&&<small>{tr('Выбери период до 30 дней включительно.')}</small>}</div>}
          <button
            disabled={busy||(id==='coros'&&!validRange)}
            type="button"
            className="button button-secondary"
            onClick={() => void act('pull')}
          >
            <RefreshCw size={16} />
            {id === 'strava' || id==='suunto' ? tr('Обновить сейчас') : tr('Синхронизировать журнал')}
          </button>
          {(
            <label className="option-toggle">
              <input
                type="checkbox"
                disabled={busy}
                checked={info.automatic}
                onChange={() => void act('automatic')}
              />
              {id==='strava'?tr('Автосинхронизация Strava'):id==="coros"?tr('Автоматически каждые 6 часов'):tr('Автоматически каждый час')}
            </label>
          )}
          {id==='strava'&&info.automatic&&<small>{info.webhook?tr('По уведомлению Strava. Дополнительная проверка каждые 6 часов.'):tr('Фоновая проверка каждые 6 часов.')}</small>}
          {id==='suunto' && info.webhook && info.automatic && <small>{tr('Новые пробежки также загружаются по уведомлению Suunto.')}</small>}
          {id==='strava'&&cached.runs.length>0&&<details><summary>{tr('Личные пробежки из Strava · ')}{cached.runs.length}</summary>{cached.runs.map(r=><p key={r.id}>{displayDate(todayInMoscow(new Date(r.start*1000)))} · <strong>{numberRu(r.distanceM/1000,2)}{tr(' км')}</strong> · <a href={'https://www.strava.com/activities/'+r.id} target="_blank" rel="noreferrer">{tr('Посмотреть в Strava')}</a></p>)}</details>}
          {info.lastPull && (
            <small>{tr('Обновлено ')}{new Date(info.lastPull).toLocaleString(locale)}</small>
          )}
          {info.error && <small role="status">{serviceText(info.error)}</small>}
        </>
      )}
      {info?.connected && (
        <button
          type="button"
          className="text-button"
          disabled={busy}
          onClick={() => void act('disconnect')}
        >
          {tr('Отключить от MasterRunning')}
        </button>
      )}
      {id==='suunto' && <div className="suunto-file">
        <p>{providers.suunto[1]}</p>
        <button type="button" className="button button-secondary" disabled={fileBusy} onClick={onChooseFile}>
          <FileUp size={16}/>{window.virgin42SharedFit?tr('Открыть переданную пробежку'):tr('Выбрать файл Suunto')}
        </button>
      </div>}
      {msg && <p role="status">{msg}</p>}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
