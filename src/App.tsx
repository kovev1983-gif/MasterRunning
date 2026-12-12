import { tr, language } from './domain/i18n.ts';
import {RunImpactCard} from './RunImpactCard';
import type {RunImpact} from './domain/types';
import {eventClock} from './domain/event-time';
import {RaceCalendar} from './RaceCalendar';
import MainHeader from './MainHeader';
import {sections,MainNavigation,initialSection} from './MainNavigation';
import {AppDownload} from './InstallApp';
import {readInvitation,forgetInvite} from './domain/install';
import {ContestInvitation} from './ClubAccess';
import {accentStyle} from './domain/appearance';
import {RunList} from './RunEvents';
import {
  Check,
  Users,
  X,
} from 'lucide-react';
import { Component, lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { localizeDemo } from './data/seed';
import type { ErrorInfo, ReactNode } from 'react';
import { Empty, IconButton, Modal } from './components';
import { GroupInvitation } from './GroupInvitation';
import type { AccountConnection, AccountChange } from './account';
import { connectionMessage } from './account';
import type { AppState } from './domain/types';
import { Dialogs } from './Dialogs';
import { SELF_ID, todayInMoscow } from './domain/analytics';
import type { Page } from './domain/types';
import { Dashboard, Goals, Trainings } from './screens/Dashboard';
import { Competitions, Groups } from './screens/Community';
import { ActivityMap, Events } from './screens/Events';
const PersonalMap = lazy(() => import('./PersonalMap'));
import { Assistant, Profile } from './screens/Profile';
import { AppContext, DRAFT_KEY, readStore, STORAGE_KEY } from './store';
import {PrivateStravaContext,usePrivateStravaRuns} from './private-strava';
import type { ModalState } from './store';


class ScreenBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Screen error', error, info.componentStack);
  }
  render() {
    return this.state.failed ? (
      <Empty
        title="Экран не удалось открыть"
        action="Попробовать ещё раз"
        onAction={() => this.setState({ failed: false })}
      >
        Можно повторить попытку или перейти в другой раздел.
      </Empty>
    ) : (
      this.props.children
    );
  }
}

const Progress=lazy(()=>import('./Progress'));
const PersonalCalendar=lazy(()=>import('./PersonalCalendar'));
const Coach=lazy(()=>import("./Coach"));
export default function App({ account }: { account?: AccountConnection }) {
  const [now, setNow] = useState(() => new Date());
  const today = todayInMoscow(now);
  const [demoState, setState] = useState(() => account?.snapshot.state ?? readStore(today));
  const standalone = !document.querySelector('meta[name="virgin42-api"]');
  const state = useMemo(() => account?.snapshot.state ?? localizeDemo(demoState,today),
    [account?.snapshot.state,demoState,language,today]);
  const [showCalendar,setShowCalendar]=useState(!standalone);
  const [contestView,setContestView] = useState<import('./domain/contest-lifecycle').ContestView>({scope:'intra',status:'active'});
  const [paceEventId,setPaceEventId]=useState<string|null>(null);
  const [page, setPage] = useState<Page>(()=>initialSection(new URL(location.href)));
  const [modal, setModal] = useState<ModalState | null>(null);
  useEffect(() => {
    const url=new URL(location.href),params=url.searchParams;
    if(account&&params.get('action')==='add-training'){
      setModal({type:'training'});
      params.delete('action');
      history.replaceState(history.state,'',url);
    }
    if(account&&params.get('action')==='chat'){
      const group=state.groups.find(g=>g.memberIds.includes(SELF_ID));
      if(group){setGroupId(group.id);setGroupTab('chat')}
      else setToast(tr('Вступи в группу или создай свою, чтобы открыть чат'));
      params.delete('action');history.replaceState(history.state,'',url);
    }
    if(account&&params.has('notices'))setModal({type:'notifications'});if(account&&params.get('showEvent')&&state.events.some(e=>e.id===params.get('showEvent')))setModal({type:'event-detail',id:params.get('showEvent')!});
    if (account && new URL(location.href).searchParams.has('connections'))
      setModal({ type: 'import' });
  }, []);
  const [groupId, setGroupId] = useState(() => (account ? (state.groups[0]?.id ?? '') : 'group-a'));
  const [rankingPeriod, setRankingPeriod] = useState<'week' | 'month'>('week');
  const [groupTab, setGroupTab] = useState<'rating' | 'chat' | 'members'>('rating');
  const [impact,showImpact]=useState<RunImpact[]>([]);
  const [toast, setToast] = useState('');
  const [storageWarning, setStorageWarning] = useState(false);
  const [systemDark, setSystemDark] = useState(
    () => window.matchMedia('(prefers-color-scheme: dark)').matches,
  );
  const [invite, setInvite] = useState<{ kind: 'join' | 'event'|'contest'; code: string } | null>(null);
  const mainRef = useRef<HTMLElement>(null);
  const notify = useCallback((message: string) => setToast(message), []);
  const open = useCallback((value: ModalState) => setModal(value), []);
  const viewerId = account?.snapshot.viewer.id;
  useEffect(() => {
    if (!viewerId) return;
    const showShared = () => {
      if (window.virgin42SharedFit) open({ type: 'import', id: crypto.randomUUID() });
    };
    showShared();
    window.addEventListener('virgin42-shared-fit', showShared);
    return () => window.removeEventListener('virgin42-shared-fit', showShared);
  }, [viewerId, open]);
  const close = useCallback(() => setModal(null), []);
  const navigate = useCallback((value: Page) => {if(value==='competitions')setShowCalendar(false);
    const u=new URL(location.href);if(value==='calendar'||u.searchParams.get('view')==='calendar'){
      if(u.searchParams.get('view')!==value){u.pathname=new URL(document.baseURI).pathname;u.searchParams.delete('day');u.searchParams.set('view',value);history.pushState(null,'',u)}
    }setPage(value)}, []);
  useEffect(()=>{const back=()=>setPage(initialSection(new URL(location.href)));window.addEventListener('popstate',back);return()=>window.removeEventListener('popstate',back)},[]);
  useEffect(() => {
    const timer = window.setTimeout(() => setNow(new Date()), 60000 - (Date.now() % 60000));
    return () => window.clearTimeout(timer);
  }, [now]);
  useEffect(() => {
    if (account) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(demoState));
      setStorageWarning(false);
    } catch {
      setStorageWarning(true);
    }
  }, [demoState, account]);
  useEffect(() => {
    if (account) return;
    const listener = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY && event.newValue) setState(readStore(today));
    };
    window.addEventListener('storage', listener);
    return () => window.removeEventListener('storage', listener);
  }, [today, account]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(''), 4500);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = () => setSystemDark(media.matches);
    media.addEventListener('change', handler);
    return () => media.removeEventListener('change', handler);
  }, []);
  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 });
    document.title = `${(page==='calendar'?tr('Мой календарь'):page==='progress'?tr('Мой прогресс'):sections.find((item) => item.id === page)?.title)} · MasterRunning`;
  }, [page, language]);
  useEffect(() => {
    const requested=readInvitation(new URL(location.href));
    if(requested)setInvite(requested);
  }, []);
  const personalStrava=usePrivateStravaRuns(account?.snapshot.viewer.id);
  const monthMetres=[...state.trainings,...personalStrava.boardRuns].reduce((n,t)=>n+(t.userId===SELF_ID&&t.date.slice(0,7)===today.slice(0,7)&&t.date<=today?t.distanceM:0),0);
  const dark = state.theme === 'dark' || (state.theme === 'system' && systemDark);
  const screens: Record<Page, ReactNode> = {
    home: <Dashboard />,
    trainings: <Trainings />,
    calendar:<Suspense fallback={<p role="status">{tr('Открываем календарь…')}</p>}><PersonalCalendar/></Suspense>,
    progress:<Suspense fallback={<p>{tr('Открываем прогресс…')}</p>}><Progress/></Suspense>,
    goals: <Goals />,
    groups: <Groups />,
    competitions: <div className="competition-hub"><div className="hub-picks segmented" role="group" aria-label={tr('Раздел соревнований')}><button aria-pressed={showCalendar} className={showCalendar?'selected':''} onClick={()=>setShowCalendar(true)}>{tr('Календарь стартов')}</button><button aria-pressed={!showCalendar} className={!showCalendar?'selected':''} onClick={()=>setShowCalendar(false)}>{tr('Конкурсы групп')}</button></div>{showCalendar?<div className="page"><div className="page-title"><h1>{tr('Соревнования')}</h1></div><RaceCalendar/></div>:<Competitions/>}</div>,
    events: account?<RunList/>:<Events/>,
    map: account ? (
      <Suspense
        fallback={
          <div className="page" role="status">
            {tr('Открываем карту…')}
          </div>
        }
      >
        <PersonalMap />
      </Suspense>
    ) : (
      <ActivityMap />
    ),
    assistant: account?<Suspense fallback={<small>{tr('Открываем диалоги…')}</small>}><Coach/></Suspense>:<Assistant/>,
    profile: <Profile />,
  };
  const invitedGroup =
    invite?.kind === 'join' ? state.groups.find((g) => g.inviteCode === invite.code) : undefined;
  const invitedEvent =
    invite?.kind === 'event' ? state.events.find((e) => e.code === invite.code) : undefined;
  async function commit(command: AccountChange, local: (current: AppState) => AppState) {
    if (!account) {
      setState(local);
      return true;
    }
    try {
      const receipt=await account.change(command);
      if(receipt?.scoreImpact?.length)showImpact(receipt.scoreImpact);
      return true;
    } catch (error) {
      notify(connectionMessage(error));
      return false;
    }
  }
  function dismissInvite() {
    setInvite(null);forgetInvite();
    const url = new URL(location.href);
    url.searchParams.delete('join');
    url.searchParams.delete('event');url.searchParams.delete('contest');
    if (account && /\/(?:join|event|contest)\/[^/]+\/?$/.test(url.pathname))
      url.pathname = new URL(document.baseURI).pathname;
    history.replaceState(null, '', url);
  }
  function acceptInvite() {
    if (invitedGroup) {
      setState((current) => ({
        ...current,
        groups: current.groups.map((g) =>
          g.id === invitedGroup.id && !g.memberIds.includes(SELF_ID)
            ? { ...g, memberIds: [...g.memberIds, SELF_ID] }
            : g,
        ),
      }));
      setGroupId(invitedGroup.id);
      setGroupTab('rating');
      navigate('groups');
      notify(
        invitedGroup.memberIds.includes(SELF_ID)
          ? tr('Ты уже в этой команде')
          : tr('Ты в команде. Добро пожаловать!'),
      );
    } else if (invitedEvent) {
      setState((current) => ({
        ...current,
        groups: current.groups.map((g) =>
          g.id === invitedEvent.groupId && !g.memberIds.includes(SELF_ID)
            ? { ...g, memberIds: [...g.memberIds, SELF_ID] }
            : g,
        ),
        events: current.events.map((e) =>
          e.id === invitedEvent.id && !e.participantIds.includes(SELF_ID)
            ? { ...e, participantIds: [...e.participantIds, SELF_ID] }
            : e,
        ),
      }));
      open({ type: 'event-detail', id: invitedEvent.id });
      notify(tr('Ты в списке участников'));
    }
    dismissInvite();
  }
  return (
    <PrivateStravaContext.Provider value={personalStrava}><AppContext.Provider
      value={{
        account,
        commit,
        contestView,setContestView,paceEventId,setPaceEventId,
        draftKey: account ? 'virgin42.running.draft.' + account.snapshot.viewer.id : DRAFT_KEY,
        state,
        setState,
        today,
        page,
        navigate,
        open,
        close,
        notify,
        groupId,
        setGroupId,
        groupTab,
        setGroupTab,
        rankingPeriod,
        setRankingPeriod,
        toast,showImpact,
      }}
    >
      <div style={accentStyle(state.appAccent,dark)} data-custom-accent={state.appAccent&&state.appAccent!=='brand'?'true':undefined} className={`app-shell ${page==='map'&&account?'atlas-screen':''} ${dark ? 'dark' : ''}`} data-theme={dark ? 'dark' : 'light'}>
        <MainHeader metres={monthMetres} today={today} home={()=>navigate('home')} addTraining={()=>open({type:'training'})} chat={()=>{
          const joined=state.groups.filter(g=>g.memberIds.includes(SELF_ID)),group=joined.find(g=>g.id===groupId)??joined[0];
          close();if(group){setGroupId(group.id);setGroupTab('chat')}else{setGroupTab('rating');notify(tr('Вступи в группу или создай свою, чтобы открыть чат'))}navigate('groups');
        }} chatActive={page==='groups'&&groupTab==='chat'&&state.groups.some(g=>g.memberIds.includes(SELF_ID))} calendar={()=>navigate('calendar')} calendarActive={page==='calendar'} settings={()=>navigate('profile')}/>
        {account?.offline && (
          <div className="storage-warning" role="status">
            {tr('Связь с сервером прервалась. Форма сохранит черновик пробежки.')}
          </div>
        )}
        {storageWarning && (
          <div className="storage-warning" role="alert">
            {tr('Хранилище недоступно. Изменения останутся только до закрытия страницы.')}
          </div>
        )}
        <main className="app-scroll" ref={mainRef} id="app-main" tabIndex={-1}>
          <ScreenBoundary key={page}>{screens[page]}</ScreenBoundary>
        </main>
        <MainNavigation page={page} onNavigate={v=>{navigate(v);if(v==='competitions')setShowCalendar(!standalone)}}/>
        {modal && (
          <Dialogs
            key={`${modal.type}-${modal.id ?? ''}-${modal.recipientId ?? ''}`}
            modal={modal}
          />
        )}
        {invite&&account&&invite.kind==='contest'&&<ContestInvitation code={invite.code} close={dismissInvite}/>}
        {invite && account && invite.kind === 'join' && (
          <GroupInvitation code={invite.code} onClose={dismissInvite} />
        )}
        {invite && account && invite.kind==='event' && <Modal title={tr('Приглашение на забег')} onClose={dismissInvite}>{invitedEvent?<div className="detail-stack"><h3>{invitedEvent.title}</h3><p>{eventClock(invitedEvent).date} · {eventClock(invitedEvent).clock} · {invitedEvent.location}</p><button className="button button-primary" onClick={()=>{dismissInvite();open({type:'event-detail',id:invitedEvent.id})}}>{tr('Открыть забег')}</button></div>:<p>{tr('Забег недоступен. Если это старт закрытой группы, сначала вступи в неё.')}</p>}<AppDownload compact invite={invite}/></Modal>}
        {invite && !account && (
          <Modal
            title={
              invitedGroup
                ? tr('Твоя новая команда')
                : invitedEvent
                  ? tr('Тебя зовут на пробежку')
                  : tr('Приглашение не найдено')
            }
            onClose={dismissInvite}
          >
            {invitedGroup || invitedEvent ? (
              <div className="detail-stack invite-hero">
                <span className="form-illustration">
                  <Users size={35} />
                </span>
                <h2>{invitedGroup?.name ?? invitedEvent?.title}</h2>
                <p className="muted">
                  {invitedGroup
                    ? `${invitedGroup.memberIds.length}${tr(' участников')}`
                    : `${invitedEvent?.date} · ${invitedEvent?.time}`}
                </p>
                <button
                  type="button"
                  className="button button-primary button-full"
                  onClick={acceptInvite}
                >
                  <Check size={18} />
                  {invitedGroup?.memberIds.includes(SELF_ID)
                    ? tr('Перейти в группу')
                    : invitedGroup
                      ? tr('Присоединиться к группе')
                      : tr('Присоединиться к забегу')}
                </button>
                <p className="muted small">
                  {tr('Демонстрационное приглашение · изменения только в макете.')}
                </p>
              </div>
            ) : (
              <Empty title={tr('Эта ссылка пока недоступна')} action={tr('Понятно')} onAction={dismissInvite}>
                {tr('Проверь ссылку или открой её в браузере, где создана группа. Реальные приглашения подключим вместе с сервером.')}
              </Empty>
            )}
          </Modal>
        )}
        {impact.length>0&&!modal&&!invite&&<RunImpactCard items={impact} close={()=>{showImpact([]);setToast('')}} open={id=>{showImpact([]);setToast('');open({type:'competition-detail',id})}}/>}
        {!impact.length && toast && !modal && !invite && (
          <div className="toast" role="status">
            <span>
              <Check size={17} />
            </span>
            <p>{toast}</p>
            <IconButton label={tr('Скрыть уведомление')} onClick={() => setToast('')}>
              <X size={16} />
            </IconButton>
          </div>
        )}
      </div>
    </AppContext.Provider></PrivateStravaContext.Provider>
  );
}
