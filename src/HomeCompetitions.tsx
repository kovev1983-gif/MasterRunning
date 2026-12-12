import { tr } from './domain/i18n.ts';
import {useRef,useState} from 'react';
import {ChevronRight,Trophy} from 'lucide-react';
import {useApp} from './store';
import {SectionTitle} from './components';
import {Badge} from './ContestArt';
import {displayDate,SELF_ID,valueLabel} from './domain/analytics';
import {contestPhase,phaseTitle} from './domain/contest-lifecycle';
import type {Competition} from './domain/types';

export function HomeCompetitions(){
  const {state,today,open,navigate}=useApp();
  const current=state.competitions.map(c=>({c,phase:contestPhase(c,today) as keyof typeof phaseTitle})).filter(x=>['active','scheduled','pending'].includes(x.phase));
  const enrolled=(c:Competition)=>c.enrolled??Object.values(c.memberSnapshots).some(ids=>ids.includes(SELF_ID));
  const [filter,setFilter]=useState<'mine'|'all'|null>(null),mine=current.filter(({c})=>enrolled(c)),mode=filter??(mine.length?'mine':'all');
  const feed=useRef<HTMLDivElement>(null);
  const list=(mode==='mine'?mine:current).slice().sort((a,b)=>Number(b.phase==='active')-Number(a.phase==='active')||(a.phase==='active'?a.c.end:a.c.start).localeCompare(b.phase==='active'?b.c.end:b.c.start)||a.c.title.localeCompare(b.c.title,'ru'));
  return <section className="overview-contest home-contests"><SectionTitle action={tr('Каталог')} onAction={()=>navigate('competitions')}>{tr('Конкурсы групп')}</SectionTitle>
    <div className="home-contest-tools"><div role="group" aria-label={tr('Какие соревнования показать')} className="home-run-switch">{(['mine','all'] as const).map(k=><button key={k} type="button" aria-pressed={k===mode} onClick={()=>{setFilter(k);if(feed.current)feed.current.scrollTop=0}}>{k==='mine'?tr('Мои'):tr('Все')}</button>)}</div><small aria-live="polite">{list.length}{tr(' в списке')}</small></div>
    {list.length?<div className="home-contest-feed" ref={feed} role="region" tabIndex={0} aria-label={tr('Список соревнований')}>{list.map(({c,phase})=>{
      const row=c.standings?.find(r=>r.memberIds.includes(SELF_ID)),shared=c.challengeMode==='shared';
      return <button type="button" className="home-contest-tile" key={c.id} onClick={()=>open({type:'competition-detail',id:c.id})}><Badge badge={c.badge} cid={c.id}/><span><strong>{c.title}</strong><small>{phaseTitle[phase]} · {displayDate(phase==='active'?c.end:c.start,{day:'numeric',month:'short'})}{row&&row.id!==SELF_ID?' · '+row.name:''}</small></span><span className="home-contest-score">{phase==='active'&&shared&&c.challengeResult?valueLabel(c.metric,c.challengeResult.actual):phase==='active'&&row?.value!=null?valueLabel(c.metric,row.value):''}</span><ChevronRight size={16} aria-hidden="true"/></button>
    })}</div>:<p className="home-run-empty"><Trophy size={18}/>{mode==='mine'?tr('Здесь появятся соревнования, в которых ты участвуешь.'):tr('Пока нет предстоящих или текущих соревнований.')}</p>}
  </section>
}
