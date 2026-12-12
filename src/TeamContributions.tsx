import { tr, language } from './domain/i18n.ts';
import {useEffect,useState} from 'react';
import {UsersRound} from 'lucide-react';
import {api} from './account';
import {useApp} from './store';
import {displayDate,numberRu,SELF_ID,totals} from './domain/analytics';
import {chartValue} from './domain/cumulative';
import {rankContributors,type Contributions} from './domain/contest-board';
import type {Competition,Standing} from './domain/types';

export function TeamContributions({c,team,day,rows,future,finalOnly,oneDay,refresh}:{c:Competition;team:{id:string;name:string};day?:string;rows:Standing[];future:boolean;finalOnly?:boolean;oneDay:boolean;refresh?:object}){
  const {state,account}=useApp(),[expanded,expand]=useState(false),[retry,again]=useState(0);
  const [response,put]=useState<{key:string;data?:Contributions;error?:boolean}|null>(null);
  const actor=account?.snapshot.viewer.id,key=JSON.stringify([actor,c.id,team.id,day,oneDay]);
  useEffect(()=>{expand(false)},[c.id,team.id]);
  useEffect(()=>{let valid=true;if(!actor||!day||future||finalOnly)return;
    // One request after date navigation settles. Late responses cannot replace the current selection.
    const timer=setTimeout(()=>{api<Contributions>('contest-contributions/'+encodeURIComponent(c.id)+'?'+new URLSearchParams({team:team.id,day,period:oneDay?'day':'total'}))
      .then(data=>{if(valid)put({key,data})}).catch(()=>{if(valid)put({key,error:true})})},90);
    return()=>{valid=false;clearTimeout(timer)}},[actor,c.id,team.id,day,future,finalOnly,oneDay,key,retry,c.standings,refresh]);
  let result=response?.key===key?response.data:undefined;
  if(!account&&day&&!future&&!finalOnly){
    const members=rows.find(r=>r.id===team.id)?.memberIds??[];
    result={access:true,rows:members.map(id=>{const runs=state.trainings.filter(v=>v.userId===id&&v.date>=(oneDay?day:c.start)&&v.date<=day),t=totals(runs);
      return {name:state.users.find(u=>u.id===id)?.name??tr('Участник'),mine:id===SELF_ID,value:c.metric==='participation'?(runs.length?100/members.length:0):c.metric==='pace'?t.pace:t[c.metric],weight:c.metric==='participation'?Number(runs.length>0):c.metric==='pace'?totals(runs.filter(v=>v.durationSec!==null&&v.durationSec>0)).distance:t[c.metric]}})};
  }
  const ranked=rankContributors(result?.rows??[]),shown=expanded?ranked:ranked.slice(0,3),error=response?.key===key&&response.error;
  const stateText=future?tr('Первые пробежки появятся здесь после старта.'):finalOnly||result?.finalOnly?tr('Сохранился только итог команд.'):error?tr('Вклад участников не загрузился.'):!result?tr('Загружаем результаты…'):!result.access?tr('Поимённый вклад виден участникам соревнования и его групп.'):!ranked.length?(oneDay?tr('В этот день у команды нет зачётного результата.'):tr('К этой дате у команды нет зачётного результата.')):'';
  return <section className="team-drivers" aria-label={tr('Вклад участников')}><header><span><UsersRound size={15}/>{tr('Вклад участников')}</span><small>{team.name}</small></header>
    {stateText?<p role="status">{stateText}{error&&<button type="button" onClick={()=>again(n=>n+1)}>{tr('Повторить')}</button>}</p>:<>
      <p>{c.metric==='participation'?tr('По числу вышедших участников'):c.metric==='pace'?tr('По дистанции с замером времени'):c.metric==='distance'?tr('Доля километров команды'):c.metric==='runs'?tr('Доля пробежек команды'):tr('Доля времени команды')} · {oneDay?tr('за '):tr('на ')}{day&&displayDate(day)}</p>
      <ol>{shown.map((r,i)=><li key={i}><span className="driver-place" aria-label={tr('Место ')+r.rank}>{r.rank}</span><span className="driver-name">{r.name}{r.mine&&<small>{tr('ты')}</small>}</span>
        <span className="driver-score">{chartValue(c.metric,r.value)}{c.metric==='pace'&&<small>{chartValue('distance',r.weight)}</small>}</span><b className="driver-share">{r.share>0&&r.share<.1?(language==='en'?'<0.1':'<0,1'):numberRu(r.share,1)}%</b></li>)}</ol>
      {ranked.length>3&&<button type="button" className="drivers-more" aria-expanded={expanded} onClick={()=>expand(v=>!v)}>{expanded?tr('Свернуть'):tr('Все участники с результатом (')+ranked.length+')'}</button>}
    </>}
  </section>;
}
