import { createContext, useContext } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import type { AppState, Page } from './domain/types';
import type { AccountChange, AccountConnection } from './account';
import { createSeed } from './data/seed';
import { validDate } from './domain/analytics';

export const STORAGE_KEY = 'virgin42.running.prototype.v1';
export const DRAFT_KEY = 'virgin42.running.training-draft.v1';
export type ModalType =
  | 'training'
  | 'import'
  | 'goal'
  | 'group'
  | 'competition'
  | 'event'
  | 'event-detail'
  | 'competition-detail'
  | 'gift'
  | 'invite'
  | 'profile'
  | 'notifications'
  | 'about';
export interface ModalState {
  phoneSource?: import('./PhoneHealth').PhoneSource;
  pickStart?:boolean;
  startPlace?: { point:import('./domain/types').GeoPoint; label:string };
  date?:string;
  companyId?:string;hostGroup?:string;
  type: ModalType;
  id?: string;
  recipientId?: string;
  topic?:string;
  eventId?: string;
}

export interface AppContextValue {
  state: AppState;
  account?: AccountConnection;
  draftKey: string;
  commit: (command: AccountChange, local: (current: AppState) => AppState) => Promise<boolean>;
  setState: Dispatch<SetStateAction<AppState>>;
  today: string;
  contestView: import('./domain/contest-lifecycle').ContestView;
  setContestView: Dispatch<SetStateAction<import('./domain/contest-lifecycle').ContestView>>;
  page: Page;
  paceEventId:string|null; setPaceEventId:(id:string|null)=>void;
  navigate: (page: Page, intent?: 'pick-start') => void;
  open: (modal: ModalState) => void;
  close: () => void;
  showImpact:(items:import('./domain/types').RunImpact[])=>void;
  notify: (text: string) => void;
  groupId: string;
  setGroupId: (id: string) => void;
  groupTab: 'rating' | 'feed' | 'chat' | 'members';
  setGroupTab: (value: 'rating' | 'feed' | 'chat' | 'members') => void;
  rankingPeriod: 'week' | 'month';
  setRankingPeriod: (value: 'week' | 'month') => void;
  toast: string;
}

export const AppContext = createContext<AppContextValue | null>(null);
export function useApp(): AppContextValue {
  const value = useContext(AppContext);
  if (!value) throw new Error('AppContext is missing');
  return value;
}
export function uid(prefix: string): string {
  return `${prefix}-${crypto.randomUUID()}`;
}

export function readStore(today: string): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createSeed(today);
    const value = JSON.parse(raw) as AppState;
    const arrays = [
      'users',
      'trainings',
      'goals',
      'groups',
      'competitions',
      'events',
      'messages',
      'earnedRunIds',
    ] as const;
    if (value.version !== 1 || arrays.some((key) => !Array.isArray(value[key])))
      return createSeed(today);
    if (!value.users.some((user) => user.id === 'me') || value.groups.length === 0)
      return createSeed(today);
    if (
      value.trainings.some(
        (t) =>
          !validDate(t.date) ||
          !Number.isFinite(t.distanceM) ||
          t.distanceM <= 0 ||
          (t.durationSec !== null && (!Number.isFinite(t.durationSec) || t.durationSec <= 0)),
      )
    )
      return createSeed(today);
    if (
      value.goals.some(
        (g) =>
          !['distance', 'duration', 'runs'].includes(g.metric) ||
          !['week', 'month', 'year'].includes(g.period) ||
          !Number.isFinite(g.target) ||
          g.target <= 0,
      )
    )
      return createSeed(today);
    if (
      value.groups.some((g) => !Array.isArray(g.memberIds)) ||
      value.events.some((e) => !Array.isArray(e.participantIds) || !validDate(e.date))
    )
      return createSeed(today);
    if (
      value.competitions.some((c) => !validDate(c.start) || !validDate(c.end) || !c.memberSnapshots)
    )
      return createSeed(today);
    if (!['light', 'dark', 'system'].includes(value.theme)) value.theme = 'light';
    return value;
  } catch {
    return createSeed(today);
  }
}

export function invitationUrl(kind: 'join' | 'event', code: string): string {
  const configured = import.meta.env.VITE_PUBLIC_APP_URL as string | undefined;
  if (configured) return `${configured.replace(/\/$/, '')}/${kind}/${encodeURIComponent(code)}`;
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set(kind, code);
  return url.toString();
}

export async function copyText(value: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    return false;
  }
}
