import { addDays } from './analytics.ts';

export const leagueMonth = (day:string) => day.slice(0,7)+'-01';
export const followingLeagueMonth = (month:string) => leagueMonth(addDays(month,32));
export const leagueMonthEnd = (month:string) => addDays(followingLeagueMonth(month),-1);
export interface LeagueEnrollment {groupId:string;fromMonth:string;untilMonth:string|null}
export interface LeagueSummary {
  id:string; name:string; description:string; hostName:string; hostGroupId:string; private:boolean;
  aggregation:'sum'|'avg_participant'; divisionCount:number; startMonth:string; manager:boolean;
  canView:boolean; enrolled:LeagueEnrollment[]; inviteCode?:string;
}
export interface LeagueTeam {
  groupId:string; name:string; division:number; rank:number; distanceM:number; score:number;
  members:number; active:number; scoreFrom:string; movement:number|null;
}
export interface LeagueSeason {month:string;start:string;end:string;finished:boolean}
export interface LeagueDetails extends LeagueSummary {
  seasons:LeagueSeason[]; season:LeagueSeason|null; teams:LeagueTeam[];
}

export type PreviousTeam = Pick<LeagueTeam,'groupId'|'division'|'rank'|'score'>;

/** First month qualifies clubs. Later months promote and relegate at each boundary. */
export function assignLeagueDivisions(ids:string[], previous:PreviousTeam[], maximum:number):Map<string,number> {
  const teams = [...new Set(ids)];
  if(!previous.length)return new Map(teams.map(id=>[id,1]));
  const included = previous.filter(row=>teams.includes(row.groupId));
  const divisions = new Map<number,PreviousTeam[]>();
  for(const team of included){
    const group=divisions.get(team.division)??[];
    group.push(team);divisions.set(team.division,group);
  }
  const order=[...divisions.keys()].sort((a,b)=>a-b);
  for(const group of divisions.values())group.sort((a,b)=>a.rank-b.rank||a.groupId.localeCompare(b.groupId));
  const ladder=order.flatMap(n=>divisions.get(n)!);
  // A league does not choose a promoted club arbitrarily when several share a place.
  for(let i=1;i<order.length;i++){
    if(order[i]!==order[i-1]+1)continue;
    const above=divisions.get(order[i-1])!,below=divisions.get(order[i])!;
    if(above.length<2||below.length<2)continue;
    const bottom=above.at(-1)!,top=below[0];
    if(top.score<=0||below[1].rank===top.rank||above.at(-2)!.rank===bottom.rank)continue;
    const a=ladder.indexOf(bottom),b=ladder.indexOf(top);
    [ladder[a],ladder[b]]=[ladder[b],ladder[a]];
  }
  const ranked=ladder.map(row=>row.groupId).concat(teams.filter(id=>!included.some(row=>row.groupId===id)));
  const count=Math.min(maximum,Math.max(1,Math.floor(ranked.length/2)));
  const result=new Map<string,number>();
  let from=0;
  for(let division=1;division<=count;division++){
    const size=Math.ceil((ranked.length-from)/(count-division+1));
    let end=from+size;
    // During qualification or a rebalance, keep genuinely tied clubs together
    // when the remaining divisions can still contain at least two clubs.
    while(end<ranked.length && ranked.length-end>2*(count-division)){
      const a=ladder.find(row=>row.groupId===ranked[end-1]);
      const b=ladder.find(row=>row.groupId===ranked[end]);
      if(!a||!b||a.division!==b.division||a.rank!==b.rank)break;
      end++;
    }
    for(const id of ranked.slice(from,end))result.set(id,division);
    from=end;
  }
  return result;
}
