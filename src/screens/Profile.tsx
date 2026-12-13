import { LocaleSelect } from '../LocaleSelect';
import { tr, language } from '../domain/i18n.ts';
import {AttributeModeration} from '../AttributeModeration';
import {AccountSecurity} from '../AccountSecurity';
import {ProfileDirectories} from '../ProfileDirectories';
import {GiftArt} from '../SportArt';
import {ChatAppearance} from '../ChatAppearance';
import {Directory} from '../Directory';
import {
  ArrowRight,
  Check,
  ChevronRight,
  Download,
  Gift,
  Share2,
  Leaf,
  MessageCircle,
  Palette,
  Route,
  Settings2,
  ShieldCheck,
  Sparkles,
  Target,
  Trophy,
  Watch,
} from 'lucide-react';
import { useState } from 'react';
import { Avatar, IconButton, ProgressRing, SectionTitle, Segmented } from '../components';
import { createSeed } from '../data/seed';
import { durationLabel, levelInfo, numberRu, SELF_ID, totals } from '../domain/analytics';
import { copyText, DRAFT_KEY, useApp } from '../store';
import { checkRelease } from '../ReleasePrompt';
import { PhoneShortcut } from '../PhoneHealth';

export function Profile() {
  const { state, setState, account, commit, today, open, navigate, notify,setGroupTab } = useApp();
  const [resetArmed, setResetArmed] = useState(false);
  const me = state.users.find((u) => u.id === SELF_ID)!;
  const level = state.users.find(u=>u.id===SELF_ID)?.level??levelInfo(state.earnedRunIds.length);
  const data = totals(state.trainings.filter((t) => t.userId === SELF_ID));
  const gifts = state.messages.filter((m) => m.gift?.recipientId === SELF_ID);
  async function shareApp() {
    // Only the public home page may be shared, even when a private invitation is open.
    const url = language === 'en' ? 'https://master-running.com/?lang=en' : 'https://master-running.com/';
    if (navigator.share) {
      try {
        await navigator.share({ title: 'MasterRunning', text: tr('Давай бегать вместе! Выберем старт на карте и устроим командный забег.'), url });
        return;
      } catch (error) {
        if ((error as Error).name === 'AbortError') return;
      }
    }
    if (await copyText(url)) notify(tr('Ссылка скопирована'));
    else window.prompt(tr('Скопируй ссылку на приложение'), url);
  }
  function download() {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' }),
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = 'masterrunning-demo.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify(tr('Демо-данные экспортированы'));
  }
  function reset() {
    if (!resetArmed) {
      setResetArmed(true);
      return;
    }
    setState(createSeed(today));
    try {
      localStorage.removeItem(DRAFT_KEY);
    } catch {
      /* A blocked storage does not prevent an in-memory reset. */
    }
    setResetArmed(false);
    notify(tr('Демо-данные восстановлены'));
  }
  return (
    <div className="page">
      <div className="page-title">
        <div>
          <h1>{tr('Профиль')}</h1><button className="text-button" onClick={()=>navigate('progress')}>{tr('Мой прогресс →')}</button>
        </div>
        <IconButton
          label={tr('Редактировать профиль')}
          onClick={() => open({ type: 'profile', id: SELF_ID })}
        >
          <Settings2 size={21} />
        </IconButton>
      </div>
      <div className="profile-columns">
        <div>
          <section className="profile-card card">
            <div className="profile-card-head">
              <Avatar user={me} size="large" />
              <div>
                <h2>{me.name}</h2>
                <p>{[me.city, account ? me.company : tr(me.company), account ? me.division : tr(me.division)].filter(Boolean).join(' · ')}</p>
                <button
                  type="button"
                  className="text-button"
                  onClick={() => open({ type: 'profile', id: SELF_ID })}
                >
                  {tr('Редактировать')}
                  <ChevronRight size={14} />
                </button>
              </div>
              <span className="profile-level">
                {level.level}
                <small>{tr('уровень')}</small>
              </span>
            </div>
            <div className="profile-level-row">
              <span>
                <Sparkles size={14} />
                {numberRu(level.xp, 0)} XP
              </span>
              <span>
                {level.level === 99
                  ? tr('Максимальный уровень')
                  : language === 'en' ? `${level.nextXp - level.xp} XP to level ${level.level + 1}`
                  : `${level.nextXp - level.xp}${tr(' XP до ')}${level.level + 1}${tr(' уровня')}`}
              </span>
            </div>
            <div
              className="progress-track"
              role="progressbar"
              aria-label={tr('Прогресс уровня')}
              aria-valuenow={level.progress}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <span style={{ width: `${level.progress}%` }} />
            </div>
          </section>
          {account && <div className="profile-connections card">
            <button type="button" className="connections-open" onClick={() => open({ type: 'import' })}>
              <Watch size={19} /><span>{tr('Часы и приложения')}</span><ChevronRight size={16} />
            </button>
            <PhoneShortcut/>
          </div>}
          <LocaleSelect/>
          <div className="pr-controls profile-utilities"><button className="text-button" onClick={()=>open({type:'notifications'})}>{tr('Уведомления')}</button><button className="text-button" onClick={()=>{setGroupTab('chat');navigate('groups')}}>{tr('Чат группы')}</button>{account&&<a className="text-button" href="/download/Virgin42.apk" download="MasterRunning.apk">{tr('Скачать APK')}</a>}</div>
          <ProfileDirectories/>
          <div className="profile-stats">
            <div>
              <strong>{numberRu(data.distance / 1000)}</strong>
              <span>{tr('километров')}</span>
            </div>
            <div>
              <strong>{data.runs}</strong>
              <span>{tr('пробежек')}</span>
            </div>
            <div>
              <strong>{durationLabel(data.duration)}</strong>
              <span>{tr('в движении')}</span>
            </div>
          </div>
          <SectionTitle action={tr('К целям')} onAction={() => navigate('goals')}>
            {tr('Уровень')}
          </SectionTitle>
          <div className="level-explainer card">
            <ProgressRing progress={level.progress}>
              <Leaf size={26} />
            </ProgressRing>
            <div>
              <strong>{tr('Опыт за тренировки')}</strong>
              <p>{tr('100 XP за сохранённую пробежку. Всего 99 уровней.')}</p>
            </div>
          </div>
          <SectionTitle>
            {tr('Мои подарки ')}<span className="title-count">{gifts.length}</span>
          </SectionTitle>
          {gifts.length ? (
            <div className="received-gifts">
              {gifts.map((g) => (
                <div className="gift-tile card" key={g.id}>
                  <span><GiftArt value={g.gift?.sticker}/></span>
                  <small>{tr('От ')}{state.users.find((u) => u.id === g.authorId)?.name}</small>
                </div>
              ))}
            </div>
          ) : (
            <div className="gift-empty card">
              <Gift size={25} />
              <p>{tr('Подарков пока нет.')}</p>
            </div>
          )}
        </div>
        <div>
          <SectionTitle>{tr('Оформление')}</SectionTitle>
          <div className="settings-card card">
            <label className="setting-label">
              <Palette size={18} />
              {tr('Тема приложения')}
            </label>
            <Segmented
              value={state.theme}
              onChange={(theme) =>
                void commit({ type: 'theme.set', theme }, (current) => ({ ...current, theme }))
              }
              label={tr('Тема приложения')}
              options={[
                { value: 'light', label: tr('Светлая') },
                { value: 'dark', label: tr('Тёмная') },
                { value: 'system', label: tr('Система') },
              ]}
            />
          </div>
          {account&&<section className="card settings-card"><h3>{tr('Приватность карты')}</h3><label className="option-toggle"><input type="checkbox" checked={!!state.hideMapRuns} disabled={account.saving} onChange={e=>void commit({type:'map.privacy',hidden:e.target.checked},s=>s)}/>{tr('Скрыть все мои пробежки')}</label><small>{tr('Скрывает на карте прошлые и новые тренировки от всех остальных. Если выключить, у каждой пробежки снова будет её собственная видимость. Запланированные старты останутся по приглашению или с выбранным доступом.')}</small></section>}
          <ChatAppearance/>
          {account&&<AccountSecurity/>}
          <SectionTitle>{tr('Приложение')}</SectionTitle>
          <div className="settings-links card">
            {account && (
              <button type="button" onClick={checkRelease}>
                <Download size={19} />
                <span>{tr('Проверить обновления')}</span>
                <ChevronRight size={16} />
              </button>
            )}
            <button type="button" onClick={() => open({ type: 'about' })}>
              <ShieldCheck size={19} />
              <span>{account ? tr('О MasterRunning') : tr('О макете MasterRunning')}</span>
              <ChevronRight size={16} />
            </button>
            <button type="button" onClick={() => void shareApp()}>
              <Share2 size={19} aria-hidden="true" />
              <span>{tr('Поделиться приложением')}</span>
              <ChevronRight size={16} aria-hidden="true" />
            </button>
            {account&&<Directory/>}{account?.snapshot.viewer.admin&&<AttributeModeration/>}
            {account ? (
              <button
                type="button"
                onClick={async () => {
                  try {
                    await account.logout();
                  } catch {
                    notify(tr('Не удалось выйти. Проверь соединение.'));
                  }
                }}
              >
                <span>{tr('Выйти из аккаунта')}</span>
                <ChevronRight size={16} />
              </button>
            ) : (
              <>
                <button type="button" onClick={download}>
                  <Download size={19} />
                  <span>{tr('Экспорт демо-данных')}</span>
                  <ChevronRight size={16} />
                </button>
                <button type="button" className={resetArmed ? 'danger-text' : ''} onClick={reset}>
                  <Settings2 size={19} />
                  <span>
                    {resetArmed ? tr('Подтвердить сброс демо-данных') : tr('Сбросить демо-данные')}
                  </span>
                  <ChevronRight size={16} />
                </button>
                {resetArmed && (
                  <button type="button" onClick={() => setResetArmed(false)}>
                    <Check size={19} />
                    <span>{tr('Оставить мои изменения')}</span>
                  </button>
                )}
              </>
            )}
          </div>
          <p className="muted small note">
            {account
              ? account.snapshot.viewer.login + ' · ' + account.snapshot.viewer.email
              : tr('Макет · master-running.com')}
          </p>
        </div>
      </div>
    </div>
  );
}

export function Assistant() {
  const [selected, setSelected] = useState<number | null>(null);
  const prompts = [
    {
      icon: <Target size={19} />,
      title: tr('Как я иду к своей цели?'),
      subtitle: tr('Прогресс и прогноз простыми словами'),
      preview:
        tr('Ассистент сможет объяснить прогресс цели и расчёт прогноза на основе твоих тренировок.'),
    },
    {
      icon: <Trophy size={19} />,
      title: tr('Что происходит в рейтинге?'),
      subtitle: tr('Твоё место и разница до лидера'),
      preview:
        tr('Ассистент сможет разобрать показатели группы и объяснить правила выбранного соревнования.'),
    },
    {
      icon: <Route size={19} />,
      title: tr('Помоги разобраться с темпом'),
      subtitle: tr('Метрики, которые полезно понимать'),
      preview:
        tr('Ассистент сможет объяснить средний темп, дистанцию и другие показатели без сложных терминов.'),
    },
  ];
  return (
    <div className="page assistant-page">
      <div className="page-title">
        <div>
          <h1>{tr('Ассистент')}</h1>
        </div>
        <span className="status status-ontrack">{tr('Предпросмотр')}</span>
      </div>
      <div className="assistant-prompts">
        {prompts.map((prompt, index) => (
          <button
            type="button"
            key={prompt.title}
            className={`card assistant-prompt ${selected === index ? 'prompt-selected' : ''}`}
            onClick={() => setSelected(index)}
          >
            {prompt.icon}
            <span>
              <strong>{prompt.title}</strong>
              <small>{prompt.subtitle}</small>
            </span>
            <ArrowRight size={16} />
          </button>
        ))}
      </div>
      {selected !== null && (
        <div className="info-card">
          <MessageCircle size={19} />
          <div>
            <strong>{tr('Так будет работать ассистент')}</strong>
            <p>{prompts[selected].preview}</p>
          </div>
        </div>
      )}
      <div className="assistant-notice">
        <ShieldCheck size={16} />
        <p>
          {tr('Это макет экрана. DeepSeek пока не подключён, запросы и данные никуда не отправляются.')}
        </p>
      </div>
    </div>
  );
}
