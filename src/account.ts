import { tr, serviceText } from './domain/i18n.ts';
import type {
  AppState,
  Aggregation,
  Goal,
  GroupOption,
  ImportedRun,
  Message,
  Metric,
  Training,
} from './domain/types';
import { SELF_ID } from './domain/analytics';

export type AccountChange =
  | {type:'challenge.create';id:string;groupId:string;title:string;metric:'distance'|'duration'|'runs';target:number;badge:string;start:string;end:string}
  | {type:'challenge.join';id:string;join:boolean}
  | {type:'group.approval';groupId:string;enabled:boolean}
  | {type:'group.request.review';groupId:string;userId:string;approve:boolean}
  | {type:'group.request.cancel';groupId:string}
  | {type:'group.organization';groupId:string;companyId:string|null;divisionId:string|null}
  | {type:'group.moderate'|'competition.moderate';id:string;userId:string;reason:string;restore:boolean}
  | {type:'competition.team.invite';id:string;groupId:string}
  | {type:'competition.draft.save';id:string;groupId:string;version:number;form:import('./domain/types').ContestDraftForm}
  | {type:'competition.draft.delete';id:string;version:number}
  | {type:'competition.rotate'|'competition.archive';id:string}
  | {type:'competition.invite';code:string;asGroup?:string;directoryOptionId?:string;bucketId?:string}
  | {type:'event.invite';id:string;groupId:string;users:string[]|null}
  | {type:'directory.save';id:string;groupId:string;company:string;division:string;submit:boolean;version?:number}
  | {type:'directory.archive';id:string;version:number;archived:boolean}
  | {type:'appearance.save';accent:string;tint:string;motif:string;ink:string;opacity:number;enabled:boolean}
  | {type:'competition.badge';id:string;badge:import('./domain/types').ContestBadge|null}
  | {type:'pattern.style';color:string;opacity:number}
  | {type:'directory.review';id:string;approve:boolean}
  | {type:'sticker.save';emoji:string;name:string;archived?:boolean}
  | {type:'event.reply';id:string;accept:boolean}
  | {type:'event.tracks';id:string;enabled:boolean}
  | {type:'event.brief';id:string;description:string;plannedPace:number|null;version:number}
  | {type:'event.pace';id:string;seconds:number}
  | {type:'event.alert';id:string;hours:number;muted:boolean}
  | {type:'topic.save';id:string;groupId:string;name:string;description:string;pinned:boolean;archived:boolean}
  | {type:'topic.read';id:string;groupId:string;last:string}
  | {type:'notices.read';through:number}
  | {type:'rules.save';points:number;step:number;giftLimit:number}
  | {type:'competition.join';id:string;directoryOptionId?:string;bucketId?:string;asGroup?:string}
  | {type:'competition.team';localDirectoryId?:string;id:string;groupId:string;decline?:boolean;teamAttributeId?:string;teamValueId?:string}
  | {type:'competition.cancel'|'group.join.open'|'event.finish'|'event.publish';id:string}
  | {type:'event.join';id:string;join:boolean}
  | {type:'event.team.accept';id:string;groupId:string;localDirectoryId?:string}
  | {type:'event.create';onlineMinutes?:number;timeZone?:string;description?:string;plannedPace?:number|null;audience?:'group'|'all';directoryId?:string;inter?:boolean;invitedGroups?:string[];invitee?:string;id:string;title:string;groupId:string;geo?:import('./domain/types').GeoPoint;location:string;distanceM:number;date:string;time:string}
  | { type: 'training.import';scoreImpact?:boolean; accountId: string; runs: ImportedRun[] }
  | ({ type: 'training.save';scoreImpact?:boolean } & Pick<
      Training,
      'id' | 'date' | 'distanceM' | 'durationSec' | 'note' | 'version' | 'eventId' | 'startPoint' | 'shareRoute' | 'mapAudience' | 'stravaRoute'
    >)
  | ({ type: 'goal.save' } & Goal)
  | { type: 'training.delete' | 'goal.delete'; id: string; version?: number }
  | {
      type: 'profile.save';
      region?:string;
      name: string;
      city: string;
      version?: number;
      company?: string;
      division?: string;
      age?: number | null;
      gender?: 'female' | 'male' | null;
      photo?: string | null;
    }
  | { type: 'theme.set'; theme: AppState['theme'] }
  | { type: 'map.privacy'; hidden: boolean }
  | { type: 'pattern.set'; enabled: boolean }
  | { type: 'group.create';private?:boolean; id: string; name: string; description: string }
  | { type: 'group.admin'; groupId: string; userId: string; enabled: boolean }
  | {
      type: 'attribute.save';
      id: string;
      groupId: string;
      name: string;
      options: GroupOption[];
      archived: boolean;
      version?: number;
    }
  | { type: 'attribute.choose'; id: string; valueId: string | null }
  | {
      type: 'competition.create';sharedDirectoryId?:string;directoryCompanyId?:string;draftVersion?:number;private?:boolean;profileField?:'region'|'division'|'company'|'gender';badge?:import('./domain/types').ContestBadge;
      scope?:'intra'|'inter';invitedGroups?:string[];challengeMode?:'classic'|'shared'|'first';joinOnly?:boolean;midExit?:boolean;teamAttributeId?:string;teamValueId?:string;
      id: string;
      groupId: string;
      title: string;
      start: string;
      end: string;
      metric: import('./domain/types').ContestMetric;
      aggregation: Aggregation;
      attributeId: string | null;
      selectedIds: string[] | null;
      target?: number | null;
      campCount?: number | null;
      balanceBy?: 'distance' | 'runs' | 'duration' | null;
    }
  | { type: 'group.join'; code: string }
  | { type: 'group.rotate'; id: string }
  | ({ type: 'message.send' } & Pick<Message, 'id' | 'groupId' | 'topic' | 'body' | 'gift' | 'stickerId' | 'location' | 'photo'>);
interface PeriodTotal {
  /** Visible daily sums only. Older servers return the period total alone. */
  dailyMetres?: Record<string, number>;
  distance: number;
  duration: number;
  timedDistance: number;
  runs: number;
}
export interface AccountSnapshot {
  importResult?: { inserted: number; duplicates: number; attemptSeconds?:number|null;scoreImpact?:import('./domain/types').RunImpact[] };
  viewer: {admin?:boolean; id: string; login: string; email: string; version: number };
  state: AppState;
  stats: Record<'week' | 'month', Record<string, PeriodTotal>>;
}
export interface AccountConnection {
  snapshot: AccountSnapshot;
  saving: boolean;
  offline: boolean;
  change: (command: AccountChange) => Promise<AccountSnapshot['importResult']>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
}
export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
export async function api<T>(path: string, body?: unknown, options: { signal?: AbortSignal; timeoutMs?: number } = {}): Promise<T> {
  const endpoint = new URL(
    document.querySelector<HTMLMetaElement>('meta[name="virgin42-api"]')?.content ?? 'api/',
    document.baseURI,
  );
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (options.signal?.aborted) abort();
  else options.signal?.addEventListener('abort', abort, { once: true });
  const timeout = window.setTimeout(abort,options.timeoutMs ?? (path==='sync/coros/pull'?70000:30000));
  try {
    const send = () =>
      fetch(new URL(path, endpoint), {
        method: body === undefined ? 'GET' : 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        signal: controller.signal,
        headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    let response = await send();
    if (response.status === 401 && (!path.startsWith('auth/')||/^auth\/(password\/|owner\/|pair\/(preview|approve))/.test(path))) {
      const renewed = await fetch(new URL('auth/refresh', endpoint), {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      if (renewed.ok) response = await send();
    }
    if (!response.ok) {
      const data = await response.json().catch(() => null);
      throw new ApiError(response.status, typeof data?.error === 'string' ? serviceText(data.error) : tr('Не удалось связаться с сервером'));
    }
    return (await response.json()) as T;
  } finally {
    window.clearTimeout(timeout);
    options.signal?.removeEventListener('abort', abort);
  }
}
// The approved UI uses a viewer-relative ID. Stored and transmitted account IDs stay distinct.
export function forViewer(wire: AccountSnapshot): AccountSnapshot {
  const id = (s: string) => (s === wire.viewer.id ? SELF_ID : s);
  const s = wire.state;
  const stats = { ...wire.stats };
  for (const p of ['week', 'month'] as const)
    stats[p] = Object.fromEntries(Object.entries(wire.stats[p]).map(([k, v]) => [id(k), v]));
  return {
    ...wire,
    stats,
    state: {
      ...s,
      users: s.users.map((u) => ({ ...u, id: id(u.id) })),
      trainings: s.trainings.map((t) => ({ ...t, userId: id(t.userId) })),
      groups: s.groups.map((g) => ({
        ...g,
        ownerId: id(g.ownerId),
        memberIds: g.memberIds.map(id),
        adminIds: g.adminIds?.map(id),
        attributes: g.attributes?.map((a) => ({
          ...a,
          choices: Object.fromEntries(Object.entries(a.choices).map(([k, v]) => [id(k), v])),
        })),
      })),
      competitions: s.competitions.map((c) => ({
        ...c,
        memberSnapshots: Object.fromEntries(
          Object.entries(c.memberSnapshots).map(([g, ids]) => [g, ids.map(id)]),
        ),
        standings: c.standings?.map((row) => ({
          ...row,
          id: id(row.id),
          memberIds: row.memberIds.map(id),
        })),
      })),
      events:s.events.map(e=>({...e,invitee:e.invitee?id(e.invitee):undefined,authorId:e.authorId?id(e.authorId):undefined,participantIds:e.participantIds.map(id),roster:e.roster?.map(p=>({...p,id:id(p.id)}))})),
      messages: s.messages.map((m) => ({
        ...m,
        authorId: id(m.authorId),
        gift: m.gift ? { ...m.gift, recipientId: id(m.gift.recipientId) } : undefined,
      })),
    },
  };
}
export function groupMetric(
  stats: Record<string, PeriodTotal>,
  ids: string[],
  metric: Metric,
  mode: Aggregation,
): number | null {
  let distance = 0,
    duration = 0,
    timedDistance = 0,
    runs = 0,
    active = 0;
  for (const id of ids) {
    const v = stats[id];
    if (!v) continue;
    distance += v.distance;
    duration += v.duration;
    timedDistance += v.timedDistance;
    runs += v.runs;
    if (v.runs > 0) active++;
  }
  if (metric === 'pace') return timedDistance ? (duration * 1000) / timedDistance : null;
  const value = metric === 'distance' ? distance : metric === 'duration' ? duration : runs;
  if (mode === 'sum') return value;
  const count = mode === 'avg_active' ? active : ids.length;
  return count ? value / count : 0;
}
export const connectionMessage = (err: unknown) =>
  err instanceof ApiError ? err.message : tr('Связь с сервером прервалась. Попробуй ещё раз.');
