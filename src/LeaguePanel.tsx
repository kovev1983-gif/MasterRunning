import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, CalendarDays, Copy, Flag, LockKeyhole, Plus, Trophy, Users } from 'lucide-react';
import { api, connectionMessage } from './account';
import { Empty, Modal } from './components';
import { dateValue, displayDate, numberRu, SELF_ID, valueLabel } from './domain/analytics';
import { tr } from './domain/i18n';
import { leagueMonth, type LeagueDetails, type LeagueSummary, type LeagueTeam } from './domain/league';
import type { Group } from './domain/types';
import { canManage } from './GroupSettings';
import { uid, useApp } from './store';

const monthLabel=(month:string)=>displayDate(month,{month:'long',year:'numeric'});
const km=(n:number)=>numberRu(n/1000,2)+tr(' км');

function LeagueCreate({groups,close,created}:{groups:Group[];close:()=>void;created:(id:string)=>void}) {
  const [id]=useState(()=>uid('league')), [groupId,setGroup]=useState(groups[0]?.id??'');
  const [name,setName]=useState(''),[description,setDescription]=useState('');
  const [aggregation,setAggregation]=useState<'sum'|'avg_participant'>('avg_participant');
  const [divisions,setDivisions]=useState(2),[privateLeague,setPrivate]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const group=groups.find(g=>g.id===groupId);
  return <Modal title={tr('Создать лигу')} onClose={close}>
    <form className="form-stack league-create" onSubmit={async e=>{
      e.preventDefault();if(busy)return;setBusy(true);setError('');
      try{const result=await api<{id:string}>('leagues',{id,groupId,name,description,aggregation,divisionCount:divisions,private:privateLeague||group?.private===true});created(result.id);}
      catch(e){setError(connectionMessage(e));}finally{setBusy(false);}
    }}>
      <label className="field"><span>{tr('Название лиги')}</span><input required maxLength={90} value={name} onChange={e=>setName(e.target.value)}/></label>
      <label className="field"><span>{tr('Группа-организатор')}</span><select value={groupId} onChange={e=>setGroup(e.target.value)} required>{groups.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
      <label className="field"><span>{tr('Описание')}</span><textarea value={description} maxLength={600} rows={3} onChange={e=>setDescription(e.target.value)}/></label>
      <label className="field"><span>{tr('Зачёт')}</span><select value={aggregation} onChange={e=>setAggregation(e.target.value as typeof aggregation)}><option value="avg_participant">{tr('Километры на участника')}</option><option value="sum">{tr('Сумма километров')}</option></select></label>
      <label className="field"><span>{tr('Дивизионы')}</span><select value={divisions} onChange={e=>setDivisions(Number(e.target.value))}>{[1,2,3].map(n=><option key={n} value={n}>{n}</option>)}</select></label>
      <label className="league-privacy"><input type="checkbox" checked={privateLeague||group?.private===true} disabled={group?.private} onChange={e=>setPrivate(e.target.checked)}/>{tr('Закрытая лига по приглашению')}</label>
      <p className="muted small">{tr('Первый месяц — квалификация. Дальше каждый месяц формируются дивизионы и обновляются результаты.')}</p>
      {error&&<p role="alert" className="danger-text small">{error}</p>}
      <button className="button button-primary" disabled={busy||!name.trim()} type="submit">{busy?tr('Создаём…'):tr('Создать лигу')}</button>
    </form>
  </Modal>;
}

function LeagueRankings({details,today}:{details:LeagueDetails;today:string}) {
  const season=details.season;
  if(!season)return null;
  const {teams}=details;
  const divisions=[...new Set(teams.map(t=>t.division))].sort((a,b)=>a-b);
  const elapsed=Math.max(1,Math.min(+dateValue(today),+dateValue(season.end))-(+dateValue(season.start)))/86400000+1;
  const days=Math.round((+dateValue(season.end)-+dateValue(season.start))/86400000)+1;
  const total=teams.reduce((n,t)=>n+t.distanceM,0);
  const lead=teams.find(t=>t.division===divisions[0]&&t.rank===1&&t.score>0);
  const isQualification=season.month===details.startMonth;
  const score=(t:LeagueTeam)=>details.aggregation==='sum'?valueLabel('distance',t.score):km(t.score);
  return <>
    <section className="activity-overview league-hero">
      <header><h2><Trophy size={20}/>{isQualification?tr('Квалификация'):tr('Сезон лиги')}</h2><small>{monthLabel(season.month)}</small></header>
      <div className="league-hero-content"><div><small>{tr('Километры всех команд')}</small><strong>{km(total)}</strong></div><div><small>{season.finished?tr('Победитель первого дивизиона'):tr('Лидер первого дивизиона')}</small><b>{lead?.name??'—'}</b></div></div>
      <div className="league-progress"><i style={{width:(season.finished?100:Math.min(100,elapsed/days*100))+'%'}}/></div>
      <footer><span><Users size={15}/>{teams.length} {tr('команд')}</span><span>{season.finished?tr('Сезон завершён'):tr('Пройдено дней')+' '+Math.min(days,Math.floor(elapsed))+' / '+days}</span></footer>
    </section>
    {divisions.map(division=>{
      const rows=teams.filter(t=>t.division===division),peak=Math.max(...rows.map(t=>t.score),1);
      return <section className="card league-division" key={division}>
        <header><h3><Flag size={17}/>{isQualification?tr('Общий зачёт'):tr('Дивизион')+' '+division}</h3><small>{details.aggregation==='sum'?tr('Сумма километров'):tr('Километры на участника')}</small></header>
        <ol>{rows.map(team=><li key={team.groupId} className={details.enrolled.some(e=>e.groupId===team.groupId)?'league-own':''}>
          <span className="league-place">{team.rank===1&&team.score>0?<Trophy size={18}/>:team.rank}</span>
          <div className="league-team"><strong>{team.name}{!!team.movement&&<span title={team.movement>0?tr('Повышение'):tr('Понижение')} className={'league-movement '+(team.movement>0?'up':'down')}>{team.movement>0?<ArrowUp size={14}/>:<ArrowDown size={14}/>}</span>}</strong>
            <small>{tr('Активны')} {team.active} / {team.members}{details.aggregation==='avg_participant'?' · '+km(team.distanceM):''}</small>
            <div className="league-track"><i style={{width:100*team.score/peak+'%'}}/></div></div>
          <b>{score(team)}</b>
        </li>)}</ol>
      </section>;
    })}
    {teams.length<2&&<p className="muted small">{tr('Пригласи другие группы, чтобы началось командное соперничество.')}</p>}
    <details className="card league-rules"><summary>{tr('Правила сезонной лиги')}</summary><ul>
      <li>{tr('Первый месяц — квалификация. В него новые команды вступают с текущей даты.')}</li>
      <li>{tr('В следующих сезонах составы фиксируются на начало месяца. Новые группы вступают со следующего месяца.')}</li>
      <li>{tr('При достаточном числе команд формируются дивизионы. Лидеры поднимаются, а последние команды опускаются при однозначных местах.')}</li>
      <li>{tr('Пробежка участника нескольких групп учитывается только у первой вступившей команды.')}</li>
      <li>{tr('По завершении месяца результат сохраняется, включая итоги прошлых сезонов.')}</li>
    </ul></details>
  </>;
}

function LeagueEnrollmentCard({details,groups,invite,changed}:{details:LeagueDetails;groups:Group[];invite:string;changed:()=>void}) {
  const {today,notify}=useApp(),[groupId,setGroup]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[copyFallback,setCopyFallback]=useState(false);
  const options=groups.filter(g=>details.private||!g.private);
  const group=options.find(g=>g.id===groupId)??options[0];
  const enrolled=details.enrolled.find(e=>e.groupId===group?.id);
  const current=leagueMonth(today);
  const action=enrolled&&!enrolled.untilMonth?'leave':'join';
  const link=new URL('/?view=competitions',location.origin);link.searchParams.set('league',details.private?(details.inviteCode??invite):details.id);
  const copy=async()=>{try{await navigator.clipboard.writeText(link.href);notify(tr('Ссылка скопирована'));}catch{setCopyFallback(true);}};
  return <section className="card league-enrollment">
    {details.manager&&<div className="row between"><strong>{tr('Приглашение в лигу')}</strong><button type="button" className="button button-secondary button-small" onClick={()=>void copy()}><Copy size={16}/>{tr('Ссылка')}</button></div>}
    {copyFallback&&<input aria-label={tr('Ссылка на лигу')} readOnly value={link.href} onFocus={e=>e.target.select()}/>}
    {group?<>
      <label className="field"><span>{tr('Участие моей группы')}</span><select value={group.id} onChange={e=>setGroup(e.target.value)}>{options.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
      {enrolled&&<span className="muted small">{enrolled.untilMonth?tr('Участие завершится с')+' '+monthLabel(enrolled.untilMonth):enrolled.fromMonth>current?tr('Начало участия')+' · '+monthLabel(enrolled.fromMonth):tr('Команда участвует')}</span>}
      {!(group.id===details.hostGroupId&&enrolled)&&<button className={'button '+(action==='join'?'button-primary':'button-secondary')} type="button" disabled={busy} onClick={async()=>{
        if(busy)return;setBusy(true);setError('');try{await api('leagues/'+encodeURIComponent(details.id),{action,groupId:group.id,invite:invite||undefined});changed();}
        catch(e){setError(connectionMessage(e));}finally{setBusy(false);}
      }}>{action==='join'?enrolled?tr('Продолжить участие'):tr('Вступить командой'):enrolled&&enrolled.fromMonth>current?tr('Отменить вступление'):tr('Выйти со следующего сезона')}</button>}
    </>:<p className="muted small">{tr('Вступление командой доступно руководителю подходящей группы.')}</p>}
    {error&&<p className="danger-text small" role="alert">{error}</p>}
  </section>;
}

export function LeaguePanel() {
  const {state,account,today,open}=useApp();
  const groups=state.groups.filter(g=>g.memberIds.includes(SELF_ID)&&canManage(g));
  const actor=account?.snapshot.viewer.id;
  const [invite]=useState(()=>new URLSearchParams(location.search).get('league')??'');
  const [list,setList]=useState<LeagueSummary[]|null>(null),[selected,setSelected]=useState(''),[month,setMonth]=useState('');
  const [details,setDetails]=useState<LeagueDetails|null>(null),[creating,setCreating]=useState(false),[error,setError]=useState(''),[revision,refresh]=useState(0);
  const strip=useRef<HTMLDivElement>(null),selection=useRef('');
  const select=useCallback((id:string)=>{if(selection.current===id)return;selection.current=id;setSelected(id);setMonth('');setDetails(null);},[]);
  useEffect(()=>{
    if(!actor)return;
    let live=true;setError('');
    api<LeagueSummary[]>('leagues'+(invite?'?invite='+encodeURIComponent(invite):'')).then(rows=>{
      if(!live)return;setList(rows);
      const target=rows.find(l=>l.id===selection.current)??rows.find(l=>l.id===invite)??rows[0];
      if(target&&target.id!==selection.current)select(target.id);
      if(!target)select('');
    }).catch(e=>{if(live){setList(null);setDetails(null);setError(connectionMessage(e));}});
    return()=>{live=false;};
  },[actor,invite,revision,select]);
  useEffect(()=>{
    if(!actor||!selected)return;
    let live=true;const query=new URLSearchParams();if(month)query.set('month',month);if(invite)query.set('invite',invite);
    const read=()=>api<LeagueDetails>('leagues/'+encodeURIComponent(selected)+'?'+query).then(value=>{if(live){setDetails(value);setError('');}})
      .catch(e=>{if(live){setDetails(null);setError(connectionMessage(e));}});
    void read();const timer=window.setInterval(()=>{if(!document.hidden)void read();},60000);
    return()=>{live=false;window.clearInterval(timer);};
  },[actor,selected,month,invite,revision]);
  useEffect(()=>{strip.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({block:'nearest',inline:'nearest'});},[selected]);
  if(!actor)return <Empty icon={<Trophy size={28}/>} title={tr('Командные лиги')}>
    {tr('Войди в аккаунт, чтобы создать месячную лигу или присоединиться к ней своей группой.')}
  </Empty>;
  const current=details?.id===selected?details:null;
  return <section className="leagues-panel" aria-label={tr('Командные лиги')}>
    <div className="row between"><h2>{tr('Командные лиги')}</h2>{!!groups.length&&<button type="button" className="button button-primary button-small" onClick={()=>setCreating(true)}><Plus size={18}/>{tr('Создать лигу')}</button>}</div>
    {error&&<div role="alert" className="card feed-state">{error}<button className="button button-secondary" type="button" onClick={()=>refresh(n=>n+1)}>{tr('Повторить')}</button></div>}
    {!list&&!error&&<p role="status">{tr('Загрузка…')}</p>}
    {list?.length===0&&<Empty icon={<Trophy size={28}/>} title={tr('Пока нет командных лиг')} action={groups.length?tr('Создать лигу'):undefined} onAction={()=>setCreating(true)}>{tr('Собери клубы и проводи ежемесячные чемпионаты.')}</Empty>}
    {!!list?.length&&<div className="league-strip" ref={strip} role="group" aria-label={tr('Выбор лиги')}>
      {list.map(league=><button type="button" key={league.id} className="league-tile" aria-pressed={selected===league.id} onClick={()=>select(league.id)}><span>{league.private?<LockKeyhole size={17}/>:<Trophy size={17}/>}<small>{league.hostName}</small></span><strong>{league.name}</strong><small>{league.divisionCount} · {tr('Дивизионы')}</small></button>)}
    </div>}
    {selected&&!current&&!error&&<p role="status">{tr('Загрузка…')}</p>}
    {current&&<>
      {current.description&&<p className="league-description">{current.description}</p>}
      {current.canView&&<div className="league-months" role="group" aria-label={tr('Выбор сезона')}>
        {current.seasons.map(s=><button key={s.month} type="button" aria-pressed={s.month===(month||current.season?.month)} onClick={()=>{if(s.month===current.season?.month)return;setMonth(s.month);setDetails(null);}}><CalendarDays size={15}/><strong>{monthLabel(s.month)}</strong><small>{s.finished?tr('Итоги'):tr('Текущий')}</small></button>)}
      </div>}
      {current.canView?<LeagueRankings details={current} today={today}/>:<p className="card feed-state">{tr('Закрытая лига. Статистика откроется после вступления твоей группы.')}</p>}
      <LeagueEnrollmentCard key={selected} details={current} groups={groups} invite={invite} changed={()=>refresh(n=>n+1)}/>
    </>}
    {creating&&<LeagueCreate groups={groups} close={()=>setCreating(false)} created={id=>{setCreating(false);select(id);refresh(n=>n+1);}}/>}
    {!groups.length&&list?.length===0&&<button className="button button-secondary" onClick={()=>open({type:'group'})}>{tr('Создать группу')}</button>}
  </section>;
}
