export type Period = 'week' | 'month' | 'year';
export type Metric = 'distance' | 'duration' | 'pace' | 'runs';
export type ContestMetric = Metric | 'participation';
export type GoalMetric = Exclude<Metric, 'pace'>;
export type Aggregation = 'sum' | 'avg_participant' | 'avg_active';
export type Page =
  | 'home'
  | 'progress'
  | 'trainings'
  | 'calendar'
  | 'goals'
  | 'groups'
  | 'races'
  | 'competitions'
  | 'events'
  | 'map'
  | 'assistant'
  | 'profile';

export type RunnerLevel={xp:number;level:number;nextXp:number;progress:number};
export type Topic={id:string;groupId:string;name:string;description:string;pinned:boolean;archived:boolean;unread:number};
export type Notice={id:number;kind:string;title:string;body:string;groupId?:string;eventId?:string;unread:boolean;createdAt:string};
export interface Runner {
  level?:RunnerLevel;
  id: string;
  name: string;
  color: string;
  company: string;
  division: string;
  team: string;
  city: string;
  region?:string;
  age?: number | null;
  gender?: 'female' | 'male' | null;
  photo?: string;
}

export interface Training {
  version?: number;
  id: string;
  userId: string;
  date: string;
  distanceM: number;
  durationSec: number | null;
  note: string;
  source: 'manual' | 'import' | 'gps';
  importVendor?: string;
  hasRoute?: boolean;
  startPoint?: GeoPoint|null;
  stravaRoute?:string;
  shareRoute?: boolean;
  mapAudience?: 'private'|'group'|'all';
  eventId?: string;
}

export type Track = [number, number][][];
export interface ImportedRun {
  healthId?:string;
  mapAudience?: 'all'|'group'|'private';
  segmentAttempt?:{id:string;samples:[number,number,number][]};
  eventId?:string;
  vendor: string;
  start: number;
  distanceM: number;
  durationSec: number | null;
  route?: Track;
}
export const maxFitBytes = 16 * 1024 * 1024;

export interface Goal {
  groupId?:string; groupName?:string; company?:string; actual?:number;
  version?: number;
  id: string;
  metric: GoalMetric;
  period: Period;
  target: number;
}

export interface GroupOption {
  id: string;
  label: string;
  archived: boolean;
}
export interface GroupAttribute {
  id: string;
  name: string;
  options: GroupOption[];
  archived: boolean;
  version: number;
  choices: Record<string, string>;
}
export interface Standing {
  rosterSize?:number;
  active?:number;
  id: string;
  name: string;
  memberIds: string[];
  value: number | null;
  rank: number;
}
export interface Group {
  approval?:boolean;
  private?:boolean;
  id: string;
  name: string;
  description: string;
  memberIds: string[];
  ownerId: string;
  inviteCode: string;
  adminIds?: string[];
  attributes?: GroupAttribute[];
}

export type ContestBadge = {kind:'icon'|'emoji'|'emote'|'sticker'|'photo';value:string};
export interface ContestDraftForm {
  title:string; metric:ContestMetric; start:string; end:string; goal:string; basis:string; directoryCompanyId?:string; aggregation:Aggregation; mode:'classic'|'shared'|'first'; campCount:number; balanceBy:'distance'|'runs'|'duration'; privateContest:boolean; inter:boolean; invited:string[]; selected:string[]|null; joinOnly:boolean; midExit:boolean; filter:string; badge?:ContestBadge;
}
export interface ContestDraft {id:string;groupId:string;version:number;form:ContestDraftForm}
export interface SharedDirectory {name:string;options:{id:string;label:string}[]}
export interface TeamInvitation {sharedDirectory?:SharedDirectory;id:string;title:string;organizer:string;organizerId:string;teamId:string;team:string}
export interface RunImpact {id:string;title:string;metric:ContestMetric;team:string;before:number|null;after:number|null;marginBefore:number|null;marginAfter:number|null;rank:number}
export type EntryDirectory={groupId:string;selected:string|null;options:{id:string;label:string}[]};
export interface Competition {
  rosterLocked?:boolean;entryDirectories?:EntryDirectory[];
  prestartTeams?:{id:string;name:string;own:boolean}[];
  sharedDirectory?:SharedDirectory;
  directoryCompanyId?:string;directoryCompanyName?:string;
  private?:boolean;ownerId?:string;inviteCode?:string;
  profileField?:'region'|'division'|'company'|'gender';
  badge?:ContestBadge;
  groupName?:string;
  teams?:{id:string;name:string;accepted:boolean;declined?:boolean}[];
  challengeMode?:'classic'|'shared'|'first';challengeResult?:{actual:number;reached?:string;winners:string[]};archived?:boolean;phase?:'pending'|'active'|'finished'|'scheduled'|'cancelled'|'archived';joinOnly?:boolean;midExit?:boolean;cancelled?:boolean;
  enrolled?:boolean;
  bucketOptions?:{id:string;name:string}[];
  id: string;
  title: string;
  groupId: string;
  groupIds: string[];
  scope: 'intra' | 'inter';
  basis: 'participants' | 'team';
  metric: ContestMetric;
  aggregation: Aggregation;
  start: string;
  end: string;
  memberSnapshots: Record<string, string[]>;
  standings?: Standing[];
  attributeName?: string;
  target?: number | null;
  campCount?: number | null;
  balanceBy?: 'distance' | 'runs' | 'duration' | null;
}

export type GeoPoint={lat:number;lon:number};
export interface EventRunner {id:string;name:string;color:string;distance:number;duration:number;timedDistance:number;runs:number;timedRuns:number}
export interface RunEvent {
  onlineMinutes?:number;
  timeZone?:string;
  organizer?:{name:string;photo?:string};
  description?:string; plannedPace?:number; briefVersion?:number;
  audience?: 'group'|'all';
  paceSeconds?:number;
  scoreDirectory?:SharedDirectory;interScore?:boolean;scoringTeams?:{id:string;name:string;accepted:boolean}[];scoreRows?:{id:string;name:string;people:number;distance:number}[];
  invitee?:string;reply?:'pending'|'accepted'|'declined';
  shareTracks?:boolean;muted?:boolean; remindHours?:number;
  geo?: GeoPoint;
  authorId?:string;
  groupName?:string;
  roster?:EventRunner[];
  published?:boolean;
  id: string;
  title: string;
  groupId: string;
  date: string;
  time: string;
  location: string;
  point?: { x: number; y: number };
  distanceKm: number;
  participantIds: string[];
  code: string;
  status: 'upcoming' | 'finished';
}

export interface Message {
  id: string;
  groupId: string;
  topic:string;
  stickerId?:string;location?:GeoPoint;photo?:string;
  authorId: string;
  body: string;
  createdAt: string;
  gift?: { recipientId: string; sticker: string };
}

export interface AppState {
  hideMapRuns?: boolean;
  personalPlans?: import('./personal-calendar').PersonalPlan[];
  version: 1;
  users: Runner[];
  trainings: Training[];
  goals: Goal[];
  groups: Group[];
  competitions: Competition[];
  competitionDrafts?:{id:string;groupId:string;title:string;inter:boolean;version:number;updatedAt:string}[];
  contestInvitations?:TeamInvitation[];
  eventTeamInvites?:{id:string;title:string;teamId:string;team:string;directory:SharedDirectory}[];
  events: RunEvent[];
  myOrganizations?:{groupId:string;companyId:string|null;divisionId:string|null;company:string|null;division:string|null}[];
  directory?:{id:string;companyId?:string;groupId:string|null;company:string;division:string;archived?:boolean;state:"global"|"local"|"pending"|"rejected";version:number}[];
  stickers?:{emoji:string;name:string;archived:boolean}[];topics?:Topic[];notices?:Notice[];rewardRules?:{version:number;points:number;step:number;giftLimit:number};
  joinRequests?:{id:string;name:string}[];
  catalog?: {id:string;name:string;description:string;members:number;approval?:boolean}[];
  messages: Message[];
  theme: 'light' | 'dark' | 'system';
  appAccent?:string;chatMotif?:string;chatTint?:string;
  chatPattern: boolean;chatColor?:string;chatOpacity?:number;
  earnedRunIds: string[];
}
