import type { GeoPoint, Track } from './types.ts';

export const feedReactions = [
  {id:'fire', emoji:'🔥', label:'Огонь'},
  {id:'clap', emoji:'👏', label:'Отлично'},
  {id:'heart', emoji:'❤️', label:'Нравится'},
  {id:'run', emoji:'🏃', label:'Так держать'},
  {id:'high-five', sticker:'team-01', label:'Дай пять'},
  {id:'support', sticker:'team-06', label:'Поддержка'},
] as const;
export type FeedReaction = typeof feedReactions[number]['id'];
export type FeedCounts = {counts:Partial<Record<FeedReaction,number>>; mine:FeedReaction|null};
export interface ClubRun extends FeedCounts {
  id:string; userId:string; name:string; photo:string|null; date:string; distanceM:number;
  durationSec:number|null; route:Track|null; point:GeoPoint|null; own:boolean; runPhoto?:string|null;
}
export interface ClubFeedPage {rows:ClubRun[]; next:string|null}
