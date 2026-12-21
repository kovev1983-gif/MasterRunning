import { useCallback, useEffect, useRef, useState } from 'react';
import { Clock3, Flame, ImagePlus, MapPin, RefreshCw, Route, Timer, Trash2 } from 'lucide-react';
import { api, connectionMessage } from './account';
import { displayDate, SELF_ID, valueLabel } from './domain/analytics';
import { feedReactions, type ClubFeedPage, type ClubRun, type FeedCounts, type FeedReaction } from './domain/club-feed';
import { tr } from './domain/i18n';
import type { Group, Track } from './domain/types';
import { StickerArt } from './SportArt';
import { imageFile } from './photo-file';
import { useApp } from './store';

function TrackPreview({track}: {track:Track}) {
  const segments = track.filter(s=>s.length>1);
  if (!segments.length) return null;
  const [lat,lon] = segments[0][0];
  const points = segments.map(s=>s.map(([y,x])=>[( ((x-lon+540)%360)-180 )*Math.max(.01,Math.cos(lat*Math.PI/180)),-(y-lat)]));
  const flat = points.flat();
  const xs = flat.map(p=>p[0]), ys = flat.map(p=>p[1]);
  const x0=Math.min(...xs), x1=Math.max(...xs), y0=Math.min(...ys), y1=Math.max(...ys);
  const scale=Math.min(244/Math.max(1e-8,x1-x0),76/Math.max(1e-8,y1-y0));
  const project=([x,y]:number[])=>[132+(x-(x0+x1)/2)*scale,48+(y-(y0+y1)/2)*scale];
  const first=project(points[0][0]), last=project(points.at(-1)!.at(-1)!);
  return <svg className="feed-track" viewBox="0 0 264 96" role="img" aria-label={tr('Контур пройденного маршрута')}>
    {points.map((segment,i)=><polyline key={i} points={segment.map(p=>project(p).join(',')).join(' ')} />)}
    <circle cx={first[0]} cy={first[1]} r="4" className="feed-track-start"/>
    <circle cx={last[0]} cy={last[1]} r="3" className="feed-track-finish"/>
  </svg>;
}

export function ClubFeed({ group }: {group:Group}) {
  const {account,state,open,navigate,setGroupId,today} = useApp();
  const actor=account?.snapshot.viewer.id;
  const [page,setPage]=useState<ClubFeedPage|null>(null);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [reactionBusy,setReactionBusy]=useState(false);
  const [photoError,setPhotoError]=useState('');
  const [expanded,setExpanded]=useState(false);
  const request=useRef(0), posting=useRef(false), mounted=useRef(false);
  const endpoint='club-feed/'+encodeURIComponent(group.id);
  const read = useCallback(async (after?:string|null)=>{
    if (!actor || posting.current) return;
    const seq=++request.current;
    setBusy(true);setError('');
    try {
      const result=await api<ClubFeedPage>(endpoint+(after?'?after='+encodeURIComponent(after):''));
      if (seq!==request.current || !mounted.current) return;
      setPage(previous=>after&&previous?{rows:[...previous.rows,...result.rows.filter(row=>!previous.rows.some(r=>r.id===row.id))],next:result.next}:result);
      setExpanded(!!after);
    } catch(e) {
      if(seq===request.current&&mounted.current){setPage(null);setError(connectionMessage(e));}
    } finally {if(seq===request.current&&mounted.current)setBusy(false);}
  },[actor,endpoint]);
  useEffect(()=>{
    mounted.current=true;setPage(null);setError('');setExpanded(false);if(actor)void read();
    return()=>{mounted.current=false;request.current++;};
  },[actor,read]);
  useEffect(()=>{
    if(!actor || expanded)return;
    const refresh=()=>{if(!document.hidden&&!posting.current)void read();};
    const timer=window.setInterval(refresh,60000);
    window.addEventListener('focus',refresh);
    return()=>{window.clearInterval(timer);window.removeEventListener('focus',refresh);};
  },[actor,expanded,read]);
  useEffect(()=>{
    if(actor)return;
    const rows:ClubRun[]=state.trainings.filter(t=>group.memberIds.includes(t.userId)&&t.date<=today&&t.shareRoute!==false&&t.mapAudience!=='private'&&t.importVendor!=='strava')
      .sort((a,b)=>b.date.localeCompare(a.date)||b.id.localeCompare(a.id)).slice(0,20).map(t=>{
        const runner=state.users.find(u=>u.id===t.userId);
        return {id:t.id,userId:t.userId,name:runner?.name??tr('Участник'),photo:runner?.photo??null,date:t.date,
          distanceM:t.distanceM,durationSec:t.durationSec,point:t.startPoint??null,route:null,own:t.userId===SELF_ID,counts:{},mine:null};
      });
    setPage({rows,next:null});
  },[actor,group,state.trainings,state.users,today]);

  async function react(row:ClubRun, choice:FeedReaction) {
    if(posting.current||busy)return;
    const reaction=row.mine===choice?null:choice;
    const update=(value:FeedCounts)=>setPage(prev=>prev&&({...prev,rows:prev.rows.map(r=>r.id===row.id?{...r,...value}:r)}));
    if(!actor){
      const counts={...row.counts};
      if(row.mine)counts[row.mine]=Math.max(0,(counts[row.mine]??0)-1);
      if(reaction)counts[reaction]=(counts[reaction]??0)+1;
      update({counts,mine:reaction});return;
    }
    posting.current=true;request.current++;setReactionBusy(true);setError('');
    try {
      const value=await api<FeedCounts>(endpoint,{trainingId:row.id,reaction});
      if(mounted.current)update(value);
    } catch(e) {
      if(mounted.current){setPage(null);setError(connectionMessage(e));}
    } finally {posting.current=false;if(mounted.current)setReactionBusy(false);}
  }
  async function savePhoto(row:ClubRun,file:File|null) {
    if(!actor||posting.current||busy)return;
    posting.current=true;request.current++;setReactionBusy(true);setPhotoError('');
    try {
      const photo=file?await imageFile(file):null;
      const result=await api<{runPhoto:string|null}>(endpoint+'/photo',{trainingId:row.id,photo});
      if(mounted.current)setPage(old=>old&&({...old,rows:old.rows.map(r=>r.id===row.id?{...r,...result}:r)}));
    } catch(e) {if(mounted.current)setPhotoError(e instanceof Error?e.message:connectionMessage(e));}
    finally {posting.current=false;if(mounted.current)setReactionBusy(false);}
  }
  function showRoute(row:ClubRun) {
    if(!actor)return;
    try{sessionStorage.setItem('virgin42.view-route',JSON.stringify({key:'t-'+row.id,date:row.date,club:group.id}));}catch{/* The map can still open in the correct club. */}
    setGroupId(group.id);navigate('map');
  }
  return <section className="club-feed" aria-label={tr('Лента пробежек')}>
    <header><div><h2>{tr('Лента пробежек')}</h2><span className="muted small">{group.name}</span></div>
      {actor&&<button className="icon-button" type="button" aria-label={tr('Обновить ленту')} disabled={busy||reactionBusy} onClick={()=>void read()}><RefreshCw size={19}/></button>}</header>
    {error&&<div className="card feed-state" role="alert">{error}<button className="button button-secondary" onClick={()=>void read()}>{tr('Повторить')}</button></div>}
    {photoError&&<p className="danger-text small" role="alert">{photoError}</p>}
    {!error&&!page&&<p className="card feed-state" role="status">{tr('Загружаем ленту…')}</p>}
    {page?.rows.length===0&&<div className="card feed-state"><Route size={25}/><strong>{tr('Пока нет открытых пробежек')}</strong><span className="muted small">{tr('Здесь появятся тренировки, которыми участники поделились с группой.')}</span></div>}
    {page?.rows.map(row=><article className="card club-feed-card" key={row.id}>
      <button type="button" className="feed-person" onClick={()=>open({type:'profile',id:row.own?SELF_ID:row.userId})}>
        <span className="feed-avatar">{row.name.split(/\s+/).slice(0,2).map(n=>n[0]).join('')}{row.photo&&<img src={row.photo} alt="" onError={e=>e.currentTarget.hidden=true}/>}</span>
        <span><strong>{row.name}{row.own&&<small> · {tr('ты')}</small>}</strong><small>{displayDate(row.date,{day:'numeric',month:'long',year:'numeric'})}</small></span>
        <Flame size={19} className="feed-accent"/>
      </button>
      <div className="feed-statistics">
        <div><span><Route size={15}/>{tr('Дистанция')}</span><strong>{valueLabel('distance',row.distanceM)}</strong></div>
        <div><span><Clock3 size={15}/>{tr('Время')}</span><strong>{valueLabel('duration',row.durationSec)}</strong></div>
        <div><span><Timer size={15}/>{tr('Темп')}</span><strong>{valueLabel('pace',row.durationSec?row.durationSec*1000/row.distanceM:null)}</strong></div>
      </div>
      {!!row.route?.length&&<div className="feed-track-wrap"><TrackPreview track={row.route}/></div>}
      {actor&&(!!row.route?.length||row.point)&&<button className="text-button feed-map" type="button" onClick={()=>showRoute(row)}><MapPin size={15}/>{tr('Открыть на карте')}</button>}
      {row.runPhoto&&<img className="feed-run-photo" src={row.runPhoto} alt={tr('Фото пробежки')} loading="lazy"/>}
      {actor&&row.own&&<div className="feed-photo-actions">
        <label className="button button-secondary button-small"><ImagePlus size={16}/>{row.runPhoto?tr('Заменить фото'):tr('Добавить фото')}
          <input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy||reactionBusy} aria-label={row.runPhoto?tr('Заменить фото'):tr('Добавить фото')} onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)void savePhoto(row,file);}}/>
        </label>
        {row.runPhoto&&<button className="icon-button" type="button" aria-label={tr('Удалить фото')} disabled={busy||reactionBusy} onClick={()=>void savePhoto(row,null)}><Trash2 size={17}/></button>}
      </div>}
      <div className="feed-reactions" role="group" aria-label={tr('Реакции на пробежку')}>
        {feedReactions.map(r=><button type="button" key={r.id} title={tr(r.label)} aria-label={tr(r.label)+' · '+(row.counts[r.id]??0)} aria-pressed={row.mine===r.id} disabled={reactionBusy||busy} onClick={()=>void react(row,r.id)}>
          {'sticker' in r?<StickerArt id={r.sticker}/>:<span>{r.emoji}</span>}{!!row.counts[r.id]&&<b>{row.counts[r.id]}</b>}
        </button>)}
      </div>
    </article>)}
    {page?.next&&<button className="button button-secondary" disabled={busy||reactionBusy} type="button" onClick={()=>void read(page.next)}>{busy?tr('Загрузка…'):tr('Ещё пробежки')}</button>}
  </section>;
}
