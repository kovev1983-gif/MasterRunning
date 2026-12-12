import { tr } from './domain/i18n.ts';
import {useEffect,useState} from 'react';
import {Flag,Users} from 'lucide-react';
import {api} from './account';
import {CumulativeRaceChart} from './CumulativeRaceChart';
import {useApp} from './store';
import {SELF_ID,valueLabel} from './domain/analytics';
import {contestPhase,phaseTitle} from './domain/contest-lifecycle';
import {demoTeamAnalytics,raceComparison,type TeamAnalytics} from './domain/contest-board';
import type {Competition,Standing} from './domain/types';

export function TeamRaceBoard({contest:c,rows}:{contest:Competition;rows:Standing[]}){
  const {account,today,state}=useApp(),phase=contestPhase(c,today),live=phase==='active',shared=c.challengeMode==='shared',first=c.challengeMode==='first';
  const [data,setData]=useState<TeamAnalytics|null>(null),[err,error]=useState(''),[busy,setBusy]=useState(false),[reload,retry]=useState(0);
  useEffect(()=>{let ok=true;setData(null);error('');if(account&&(live||phase==='finished'||(phase==='archived'&&c.end<today)))api<TeamAnalytics>('contest-board/'+encodeURIComponent(c.id)).then(r=>{if(ok)setData(r)}).catch(()=>{if(ok)error(tr('Не удалось получить динамику команд.'))});return()=>{ok=false}},[account?.snapshot.viewer.id,c.id,live,phase,today,c.end,c.standings,reload]);
  const {own,personal,headline}=raceComparison(rows,c.metric,SELF_ID),mapping=c.sharedDirectory?.name??c.attributeName;
  const scope=c.scope==='inter'?(mapping?tr('Общий зачёт групп по справочнику «')+mapping+'»':tr('Соревнование между группами')):(tr('Внутри группы')+(mapping?' · '+mapping:''));
  const title=shared?tr('Общая цель'):first?tr('Гонка до цели'):tr('Командный зачёт');
  const options=c.sharedDirectory?.options??(c.bucketOptions??[]).map(b=>({id:b.id,label:b.name}));
  const teamData=[...rows,...options.filter(o=>!rows.some(r=>r.id===o.id)).map(o=>({id:o.id,name:o.label,value:null,active:0,rosterSize:0,memberIds:[],rank:0}))];
  const status=!live&&phase!=='finished'?phaseTitle[phase]:shared?(c.challengeResult?.reached?tr('Общая цель достигнута'):tr('Все команды набирают один результат')):first?(c.challengeResult?.reached?tr('Первыми достигли цели · ')+rows.filter(r=>c.challengeResult?.winners.includes(r.id)).map(r=>r.name).join(tr(' и ')):tr('Кто первым достигнет цели')):(phase==='finished'?tr('Итог · '):'')+headline;
  const preview:TeamAnalytics|null=!account&&(live||phase==='finished')?demoTeamAnalytics(c,rows,state.trainings,today):null;
  async function follow(){if(!data||busy)return;setBusy(true);error('');setData({...data,following:!data.following});try{const r=await api<{following:boolean}>('contest-board/'+encodeURIComponent(c.id),{enabled:!data.following});setData({...data,following:r.following})}catch{setData(data);error(tr('Настройку уведомлений сохранить не удалось.'))}finally{setBusy(false)}}
  return <section className="team-race-board" aria-label={tr('Аналитика команд')}><header><Flag size={19}/><div><small>{scope}</small><h3>{title}</h3></div></header>
    <strong className="team-race-lead">{status}</strong>
    {shared&&c.challengeResult&&<p>{valueLabel(c.metric,c.challengeResult.actual)}{c.target?tr(' из ')+valueLabel(c.metric,c.target):''}</p>}
    <CumulativeRaceChart key={c.id} c={c} rows={rows} today={today} data={data??preview} error={!!err}/>
    {c.metric==='participation'&&<ul className="team-race-scores">{teamData.map(r=><li key={r.id}><strong>{r.name}</strong><span>{r.active??0}{tr(' из ')}{r.rosterSize??r.memberIds.length} · <b>{valueLabel(c.metric,r.value??0)}</b></span></li>)}</ul>}
    {c.metric!=='participation'&&rows.length>0&&<details className="team-race-trend"><summary>{tr('Участники в зачёте')}</summary><ul className="team-race-scores">{teamData.map(r=><li key={r.id} className={r===own?'is-own':''}><strong>{r.name}</strong><small><Users size={12}/> {r.active??0}{tr(' из ')}{r.memberIds.length}</small></li>)}</ul></details>}
    {!shared&&!first&&personal&&live&&<p>{personal}</p>}
    {data?.own&&<p className="team-race-contribution">{tr('Твой вклад ')}<b>{valueLabel('distance',data.own.distance)}</b> · {valueLabel('runs',data.own.runs)}</p>}
    {data?.canFollow&&<label className="team-race-follow"><input type="checkbox" checked={data.following} disabled={busy} onChange={follow}/>{tr('Сообщить, когда моя команда выйдет вперёд')}</label>}
    {err&&<p role="status">{err} <button type="button" className="text-button" onClick={()=>retry(v=>v+1)}>{tr('Повторить')}</button></p>}
  </section>
}
