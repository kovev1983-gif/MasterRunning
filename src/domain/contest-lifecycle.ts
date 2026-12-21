import { tr } from './i18n.ts';
import type { Competition } from './types.ts';
import type { RankRow } from './analytics.ts';

export type ContestView = {selectedId?:string; scope:'intra'|'inter'|'league'; status:'active'|'finished'|'archived'|'drafts'};
export function contestPhase(c:Competition,today:string): NonNullable<Competition['phase']>{
  if(c.archived) return 'archived';
  if(c.cancelled) return 'cancelled';
  if(c.end<today) return 'finished';
  if(c.scope==='inter'&&c.teams&&c.teams.filter(g=>g.accepted).length<2)return 'pending';
  return c.start>today?'scheduled':'active';
}
export const phaseTitle={get archived() { return tr('В архиве'); },get cancelled() { return tr('Отменено'); },get finished() { return tr('Завершено'); },get pending() { return tr('Ждём вторую команду'); },get scheduled() { return tr('Скоро старт'); },get active() { return tr('Идёт сейчас'); }};
export function winnersFor(c:Competition,rows:RankRow[]){
  if(c.cancelled||c.challengeMode==='shared')return [];
  if(c.challengeMode==='first')return rows.filter(r=>c.challengeResult?.winners.includes(r.id));
  return rows.filter(r=>r.rank===1&&r.value!=null&&r.value>0);
}
