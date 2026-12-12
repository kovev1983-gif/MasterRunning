import { tr } from './domain/i18n.ts';
import {useEffect,useState} from 'react';
import {ArrowUpRight,ChevronDown,Flag} from 'lucide-react';
import {useApp} from './store';
import {api} from './account';
import {CumulativeRaceChart} from './CumulativeRaceChart';
import {demoTeamAnalytics,raceComparison,isTeamRace,type TeamAnalytics} from './domain/contest-board';
import {contestPhase,phaseTitle} from './domain/contest-lifecycle';
import {SELF_ID} from './domain/analytics';
import {competitionRows} from './screens/Community';

export function HomeRaceSpotlight(){
  const {state,today,account,open}=useApp(),[id,choose]=useState(''),[menu,show]=useState(false),[cache,put]=useState<{id:string;data:TeamAnalytics|null;error?:boolean}|null>(null),[retry,bump]=useState(0);
  const available=state.competitions.filter(c=>isTeamRace(c)&&(c.enrolled??Object.values(c.memberSnapshots).some(ids=>ids.includes(SELF_ID)))&&['active','scheduled','pending','finished'].includes(contestPhase(c,today)))
    .sort((a,b)=>{const order=(p:string)=>p==='active'?0:p==='finished'?2:1,pa=order(contestPhase(a,today)),pb=order(contestPhase(b,today));return pa-pb||(pa===2?b.end.localeCompare(a.end):pa===0?a.end.localeCompare(b.end):a.start.localeCompare(b.start))||a.title.localeCompare(b.title,'ru')});
  const c=available.find(x=>x.id===id)??available[0],cid=c?.id,phase=c&&contestPhase(c,today),stamp=c?.standings,viewer=account?.snapshot.viewer.id;
  useEffect(()=>{let ok=true;if(cid&&(phase==='active'||phase==='finished')&&viewer){const take=()=>api<TeamAnalytics>('contest-board/'+encodeURIComponent(cid)).then(data=>{if(ok)put({id:cid,data})}).catch(()=>{if(ok)put({id:cid,data:null,error:true})});void take();
    const timer=setInterval(()=>{if(!document.hidden)void take()},60000);return()=>{ok=false;clearInterval(timer)}}
    return()=>{ok=false}},[cid,phase,stamp,viewer,retry]);
  if(!c||!phase)return null;
  const rows=competitionRows(c,state,today),entry=cache?.id===c.id?cache:null;
  const demo:TeamAnalytics|null=!account&&(phase==='active'||phase==='finished')?demoTeamAnalytics(c,rows,state.trainings,today):null;
  return <section className="distance-board home-race-spotlight" aria-label={tr('Графический дашборд соревнований')}><header className="spot-heading"><div className="spot-ident"><span><Flag size={14}/>{tr(' Моё соревнование')}</span><h2><button className="spot-open" type="button" aria-label={tr('Открыть зачёт')} title={tr('Открыть зачёт')} onClick={()=>open({type:'competition-detail',id:c.id})}>{c.title}<ArrowUpRight size={17} aria-hidden="true"/></button></h2></div>
    <div className="spot-actions"><small>{phaseTitle[phase]}</small>{available.length>1&&<button type="button" aria-label={tr('Выбрать соревнование для графика')} aria-expanded={menu} onClick={()=>show(!menu)}><ChevronDown size={17}/></button>}</div></header>
    {menu&&<div className="spot-options" role="group" aria-label={tr('Выбор соревнования')}>{available.map(x=><button type="button" key={x.id} aria-pressed={x.id===c.id} onClick={()=>{choose(x.id);show(false)}}>{x.title}</button>)}</div>}
    {phase==='active'&&c.challengeMode!=='shared'&&c.challengeMode!=='first'&&<p className="spot-lead">{raceComparison(rows,c.metric,SELF_ID).headline}</p>}
    <CumulativeRaceChart key={c.id} c={c} rows={rows} today={today} data={entry?.data??demo} error={entry?.error}/>
    {entry?.error&&<footer><button onClick={()=>bump(v=>v+1)}>{tr('Повторить загрузку')}</button></footer>}</section>;
}
