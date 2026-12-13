import { resumeSession } from './domain-move';
import { LocaleSelect } from './LocaleSelect';
import { RunHighlights } from './RunHighlights';
import { sourceFromUrl, sourceName, type Source } from './WatchSources';
import { Watch, X } from 'lucide-react';
import { tr, language } from './domain/i18n.ts';
import {AppDownload,InstallPage,ResumeInvite,insideAndroid,inviteLabel} from './InstallApp';
import {readInvitation,rememberInvite,forgetInvite} from './domain/install';
import { lazy,Suspense,useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import App from './App';
import { Logo, FormError } from './components';
import {DeviceLogin} from './AccountSecurity';
import { ReleasePrompt } from './ReleasePrompt';
import { api, ApiError, connectionMessage, forViewer } from './account';
import type { AccountChange, AccountSnapshot } from './account';

const GuestAtlas=lazy(()=>import('./PublicMap'));
export default function Entry() {
  if(/^\/app(?:\/open)?\/?$/.test(location.pathname) && !insideAndroid()) return <InstallPage/>;
  const demo = new URL(location.href).searchParams.get('demo') === '1';
  return document.querySelector('meta[name="virgin42-api"]') && !demo ? (
    <>
      <Connected />
      <ReleasePrompt />
    </>
  ) : (
    <App />
  );
}
function Connected() {
  const [snapshot, setSnapshot] = useState<AccountSnapshot | null>(null);
  const [ready, setReady] = useState(false);
  const [offline, setOffline] = useState(false);
  const [saving, setSaving] = useState(false);
  const [resetToken, setResetToken] = useState(() =>
    new URLSearchParams(location.hash.slice(1)).get('reset'),
  );
  const sequence = useRef(0),
    locked = useRef(false),
    retries = useRef(new Map<string, string>());
  const refresh = useCallback(async () => {
    if (locked.current) return;
    const step = ++sequence.current;
    try {
      const result = await api<AccountSnapshot | null>('auth/session');
      if (step === sequence.current) {
        if (await resumeSession(!!result)) {
          ++sequence.current;
          return;
        }
        if (step !== sequence.current) return;
        setSnapshot(result ? forViewer(result) : null);
        setOffline(false);
      }
    } catch (e) {
      if (step === sequence.current) {
        if (e instanceof ApiError && e.status === 401) {
          setSnapshot(null);
          setOffline(false);
        } else setOffline(true);
      }
    } finally {
      if (step === sequence.current) setReady(true);
    }
  }, []);
  useEffect(() => {
    void refresh();
    const onFocus = () => {
      if (!document.hidden) void refresh();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    const timer = setInterval(onFocus, 15000);
    return () => {
      ++sequence.current;
      clearInterval(timer);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [refresh]);
  async function change(command: AccountChange) {
    if (locked.current) throw new ApiError(409, tr('Дождись сохранения предыдущего изменения'));
    locked.current = true;
    setSaving(true);
    ++sequence.current;
    const key = JSON.stringify(command);
    const creating =
      ((command.type === 'training.save' || command.type === 'goal.save') &&
        command.version == null) ||
      command.type === 'group.create' ||
      command.type === 'message.send';
    const requestId =
      retries.current.get(key) ?? (creating && 'id' in command ? command.id : crypto.randomUUID());
    retries.current.set(key, requestId);
    let reload = false;
    try {
      const result = await api<AccountSnapshot>('changes', { requestId, command });
      setSnapshot(forViewer(result));
      setOffline(false);
      retries.current.delete(key);
      return result.importResult;
    } catch (e) {
      if (e instanceof ApiError && e.status < 500) {
        retries.current.delete(key);
        if (e.status === 401) setSnapshot(null);
        reload = e.status === 409;
      } else setOffline(true);
      throw e;
    } finally {
      locked.current = false;
      setSaving(false);
      if (reload) void refresh();
    }
  }
  async function logout() {
    if (locked.current) throw new ApiError(409, tr('Дождись окончания сохранения'));
    locked.current = true;
    ++sequence.current;
    try {
      if('serviceWorker' in navigator){try{const r=await navigator.serviceWorker.getRegistration(),sub=await r?.pushManager?.getSubscription();if(sub){try{await api('push',{endpoint:sub.endpoint,remove:true})}finally{await sub.unsubscribe()}}}catch{/* A missing push service must not keep the user signed in. */}}
      await api('auth/logout', {});
      setSnapshot(null);
      retries.current.clear();
      setOffline(false);
    } finally {
      locked.current = false;
    }
  }
  const doneReset = () => {
    history.replaceState(null, '', location.pathname + location.search);
    setResetToken(null);
    setSnapshot(null);
    void refresh();
  };
  if (resetToken)
    return <AuthForm onLogin={refresh} resetToken={resetToken} finishReset={doneReset} />;
  if(ready&&!snapshot&&/^\/map\/?$/.test(location.pathname))return <Suspense fallback={<p>{tr('Открываем карту…')}</p>}><GuestAtlas/></Suspense>;
  if (!ready || (offline && !snapshot))
    return (
      <div className="auth-page">
        <div className="auth-card">
          <Logo />
        <LocaleSelect/>
          <AppDownload invite={readInvitation(new URL(location.href))}/>
          <h1>{ready ? tr('Сервер недоступен') : tr('Открываем MasterRunning…')}</h1>
          {ready && (
            <button className="button button-primary" onClick={refresh}>
              {tr('Повторить')}
            </button>
          )}
        </div>
      </div>
    );
  if (!snapshot) return <AuthForm onLogin={refresh} />;
  return (
    <App
      key={snapshot.viewer.id}
      account={{ snapshot, change, saving, offline, logout, refresh }}
    />
  );
}
function AuthForm({
  onLogin,
  resetToken,
  finishReset,
}: {
  onLogin: () => Promise<void>;
  resetToken?: string;
  finishReset?: () => void;
}) {
  const [mode, setMode] = useState<'login' | 'register' | 'recover' | 'reset'>(
    resetToken ? 'reset' : 'login',
  );
  const [name, setName] = useState(''),
    [email, setEmail] = useState(''),
    [login, setLogin] = useState(''),
    [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [message, setMessage] = useState('');
  const title =
    mode === 'login'
      ? tr('Вход')
      : mode === 'register'
        ? tr('Регистрация')
        : mode === 'reset'
          ? tr('Новый пароль')
          : tr('Восстановление доступа');
  const invite=readInvitation(new URL(location.href));
  const showHighlights = !invite && (mode === 'login' || mode === 'register');
  const [source, setSource] = useState(sourceFromUrl);
  const form = useRef<HTMLFormElement>(null);
  function selectSource(value: Source | null) {
    const url = new URL(location.href);
    if (value) url.searchParams.set('connections', value);
    else url.searchParams.delete('connections');
    history.replaceState(history.state, '', url);
    setSource(value);
    form.current?.querySelector('input')?.focus();
  }
  useEffect(()=>{if(invite)rememberInvite(invite)},[invite?.kind,invite?.code]);
  const pick = (m: typeof mode) => {
    setMode(m);
    setError('');
    setMessage('');
    setPassword('');
  };
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      if (mode === 'recover') {
        await api('auth/recover', { email, language });
        setMessage(tr('Если адрес зарегистрирован, на почту придут логин и ссылка для смены пароля.'));
      } else if (mode === 'reset') {
        await api('auth/reset', { token: resetToken, password });
        setPassword('');
        finishReset?.();
      } else {
        await api(
          'auth/' + mode,
          mode === 'login' ? { login, password } : { login, email, name, password,invite },
        );
        setPassword('');
        await onLogin();
      }
    } catch (e) {
      setError(connectionMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className={showHighlights ? 'auth-page welcome-page' : 'auth-page'}>
      <div className={showHighlights ? 'welcome-layout' : 'auth-card'}>
        {showHighlights ? <>
          <header className="welcome-header"><Logo/><LocaleSelect/></header>
          <RunHighlights connect={selectSource}/>
        </> : <><Logo/><LocaleSelect/></>}
        <div className={showHighlights ? 'auth-card' : 'auth-fields'}>
        {(mode==='login'||mode==='register')&&<><AppDownload invite={invite} compact={showHighlights}/>{insideAndroid()&&invite&&<strong>{inviteLabel[invite.kind]}</strong>}<ResumeInvite/>{invite&&<button className="text-button" onClick={()=>{forgetInvite();location.replace(new URL(document.baseURI).pathname)}}>{tr('Продолжить без приглашения')}</button>}</>}
        <h1>{title}</h1>
        {showHighlights && source && <div className="pending-source" role="status">
          <Watch size={18} aria-hidden/>
          <span>{tr('После входа откроется импорт')} · <b>{sourceName(source)}</b></span>
          <button type="button" aria-label={tr('Отменить выбор источника')} onClick={() => selectSource(null)}><X size={17}/></button>
        </div>}
        {(mode === 'login' || mode === 'register') && (
          <div className="segmented" role="group" aria-label={tr('Аккаунт')}>
            {(['login', 'register'] as const).map((m) => (
              <button
                type="button"
                key={m}
                className={mode === m ? 'selected' : ''}
                aria-pressed={mode === m}
                onClick={() => pick(m)}
                disabled={busy}
              >
                {m === 'login' ? tr('Вход') : tr('Регистрация')}
              </button>
            ))}
          </div>
        )}
        <form className="form-stack" ref={form} onSubmit={submit}>
          {mode === 'register' && (
            <label className="field">
              <span>{tr('Имя в группе')}</span>
              <input
                autoComplete="nickname"
                maxLength={60}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
          )}
          {(mode === 'login' || mode === 'register') && (
            <label className="field">
              <span>{mode === 'register' ? tr('Логин') : tr('Логин или e-mail')}</span>
              <input
                required
                autoCapitalize="none"
                autoComplete="username"
                maxLength={mode === 'register' ? 40 : 254}
                value={login}
                onChange={(e) => setLogin(e.target.value)}
              />
            </label>
          )}
          {(mode === 'register' || mode === 'recover') && (
            <label className="field">
              <span>E-mail</span>
              <input
                type="email"
                required
                autoCapitalize="none"
                autoComplete="email"
                maxLength={254}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
          )}
          {mode !== 'recover' && (
            <label className="field">
              <span>{tr('Пароль')}</span>
              <input
                type="password"
                required
                minLength={mode === 'login' ? 1 : 10}
                maxLength={160}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              {mode !== 'login' && <small>{tr('От 10 символов')}</small>}
            </label>
          )}
          <FormError text={error} />
          {message && (
            <p className="small" role="status">
              {message}
            </p>
          )}
          <button className="button button-primary" disabled={busy}>
            {busy
              ? tr('Подождите…')
              : mode === 'login'
                ? tr('Войти')
                : mode === 'register'
                  ? (invite?tr('Зарегистрироваться по приглашению'):tr('Создать аккаунт'))
                  : mode === 'recover'
                    ? tr('Получить письмо')
                    : tr('Сохранить пароль')}
          </button>
        </form>
        {(mode==='login'||mode==='recover')&&<DeviceLogin onLogin={onLogin}/>}
        {mode === 'login' && <a className="text-button" href="/map">{tr('Открыть карту без входа')}</a>}
        {mode === 'login' && (
          <button className="text-button" onClick={() => pick('recover')}>
            {tr('Забыли логин или пароль?')}
          </button>
        )}
        {mode === 'recover' && (
          <button className="text-button" onClick={() => pick('login')}>
            {tr('Ко входу')}
          </button>
        )}
        {!resetToken && (
          <a className="auth-demo" href={new URL('?demo=1&lang=' + language, document.baseURI).href}>
            {tr('Посмотреть демонстрацию')}
          </a>
        )}
        </div>
      </div>
    </main>
  );
}
