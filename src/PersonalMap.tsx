import { tr } from './domain/i18n.ts';
import {DistanceWheels,TimeWheels} from './Wheels';
import {parseDuration} from './domain/analytics';
import {validPace} from './domain/pace-plan';
import {RoutePlanner,type Saved,type Segment} from './RoutePlanner';
import {Beacon} from './Beacon';
import {canSpeak,setSpeaking,speakRun} from './run-voice';
import {voiceCues,quiet,poiLabels,type TimedPoint} from './domain/run-tools';
import {RunVisibility,type RunAudience} from './RunVisibility';
import {nearbyStarts,startMarker} from './start-markers';
import {MapStartChoices} from './MapStartChoices';
import type {MapActivity,MapLayer} from './domain/activity-map';
import {MapStartPreview} from './MapStartPreview';
import {MapRunStart} from './MapRunStart';
import {MapActivities} from './MapActivities';
import {MapControls,addBase,centres,type BaseMode} from './GeoMap';
import { lazy,Suspense,useCallback,useMemo,useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { FileUp, Flag, Play, Square, X } from 'lucide-react';
import { connectionMessage } from './account';
import { useApp } from './store';
import { numberRu,durationInput,todayInMoscow,SELF_ID } from './domain/analytics';
import {finishCrossing,paceStatus,type PaceTarget} from './domain/pace-plan';
import { routeOnlyGpx } from './domain/xml-workout';
import { shortTrack, metres, type Point } from './domain/tracks';
import type { Track } from './domain/types';
import {hasNativeRun,nativeRun,runToken,type NativeRun} from './native-run';

const Buildings=lazy(()=>import("./Buildings"));
type RunPlan=PaceTarget&{id:string;title:string};
type Draft = { native?:boolean;segment?:Segment;samples?:TimedPoint[];plan?:RunPlan; finishAt?:number; start: number; end: number; distance: number; pts: Point[] };
export default function PersonalMap({ pickStart = false }: { pickStart?: boolean }) {
  const { account, state, today,groupId,setGroupId,paceEventId,setPaceEventId } = useApp(),
    uid = account!.snapshot.viewer.id;
  const el = useRef<HTMLDivElement>(null),
    map = useRef<L.Map | null>(null),
    w = useRef<number | undefined>(undefined),
    file = useRef<HTMLInputElement>(null),
    seq = useRef(0),
    marker = useRef<L.CircleMarker | null>(null);
  const [mapReady,setMapReady]=useState(false);
  const key = 'virgin42.gps.' + uid;
  const [draft, setDraft] = useState<Draft | null>(() => {
    try {
      const d = JSON.parse(sessionStorage.getItem(key) || 'null');
      return d && Array.isArray(d.pts) && d.pts.length > 1 ? d : null;
    } catch {
      return null;
    }
  });
  const [route, setRoute] = useState<Track>(draft ? shortTrack([draft.pts]) : []),
    [name, setName] = useState(draft ? tr('Запись GPS') : tr('Обзор')),
    [error, setError] = useState(''),
    [three,S3]=useState(false),
    [mode,setMode]=useState<BaseMode>('local'),
    [tiles, setTiles] = useState(true),
    [recording, setRecording] = useState(false),
    [busy, setBusy] = useState(false);
  const [tools,showTools]=useState(!!paceEventId),[focus,F]=useState<{key:string;date:string;club?:string}|null>(()=>{try{const raw=sessionStorage.getItem('virgin42.view-route');if(!raw)return null;if(raw.startsWith('{')){const f=JSON.parse(raw);if(typeof f.key==='string'&&/^\d{4}-\d\d-\d\d$/.test(f.date))return f}const t=state.trainings.find(t=>t.id===raw||'strava-'+t.stravaRoute===raw);return t?{key:'t-'+t.id,date:t.date}:null}catch{return null}});
  useEffect(()=>{try{sessionStorage.removeItem('virgin42.view-route')}catch{}},[]);
  const [mapScope,Scope]=useState(focus?(state.groups.some(g=>g.id===focus.club&&g.memberIds.includes(SELF_ID))?focus.club!:'mine'):state.groups.some(g=>g.id===groupId)?groupId:state.groups[0]?.id??'all');
  const [recordAudience,setRecordAudience]=useState<RunAudience>('all');
  const startFromHome = pickStart && !draft && !paceEventId && !focus;
  const [choosingStart,ChooseStart]=useState(startFromHome);
  const [layer,Layer]=useState<MapLayer>(()=>{if(startFromHome)return 'all';try{const saved=localStorage.getItem('v42.map.layer.'+uid);return focus?'actual':saved==='planned'||saved==='actual'||saved==='heat'?saved:'all'}catch{return 'all'}}),[records,Records]=useState<MapActivity[]>([]);
  const [previewId,preview]=useState(''),[choiceIds,Choices]=useState<string[]|null>(null),closePreview=useCallback(()=>{preview('');Choices(null)},[]);
  const setLayer=(next:MapLayer)=>{closePreview();ChooseStart(false);if(next==='heat'){S3(false);showTools(false)}Layer(next);try{localStorage.setItem('v42.map.layer.'+uid,next)}catch{}};
  const openChoices=useCallback((ids:string[])=>{ChooseStart(false);preview('');Choices(ids)},[]);
  const selectScope=(id:string)=>{closePreview();ChooseStart(false);Scope(id);if(state.groups.some(g=>g.id===id))setGroupId(id)};
  useEffect(()=>{if(mapScope!=='mine'&&mapScope!=='all'&&!state.groups.some(g=>g.id===mapScope))Scope(state.groups[0]?.id??'all')},[mapScope,state.groups]);
  const mapEvents=useMemo(()=>layer==='actual'||layer==='heat'?[]:state.events.filter(e=>e.geo&&e.status==='upcoming'&&e.date>=today&&(mapScope==='all'||(mapScope==='mine'?e.authorId===SELF_ID||e.participantIds.includes(SELF_ID):e.groupId===mapScope||e.scoringTeams?.some(t=>t.id===mapScope&&t.accepted)))),[state.events,mapScope,today,layer]);
  const visiblePreview=mapEvents.find(e=>e.id===previewId),year=Number(today.slice(0,4));
  const showPreview=useCallback((id:string)=>{ChooseStart(false);Choices(null);preview(id)},[]);
  const toggleStart=useCallback((v:boolean)=>{if(v)closePreview();ChooseStart(v)},[closePreview]);
  const [shown,Show]=useState<Saved|null>(null),[planning,Plan]=useState(false),[segment,SegmentPick]=useState<Segment|null>(draft?.segment??null),[voice,Voice]=useState(false),[voiceText,VT]=useState('');const voiceEnabled=useRef(false),spoken=useRef(quiet()),{notify,showImpact}=useApp();
  useEffect(()=>{const on=(e:Event)=>VT((e as CustomEvent<string>).detail);window.addEventListener('virgin42-voice',on);return()=>{window.removeEventListener('virgin42-voice',on);if(voiceEnabled.current)setSpeaking(false)}},[]);
  function toggleVoice(v:boolean){if(v&&!canSpeak()){VT(tr('Синтез речи отсутствует. Открой обновлённое приложение Android или браузер с озвучиванием.'));return}Voice(v);voiceEnabled.current=v;setSpeaking(v);if(v&&!window.virgin42NativeVoice)speakRun(tr('Голосовые подсказки включены'));VT(v?tr('Озвучивание включено'):'')}
  const chosen=state.events.find(e=>e.id===paceEventId&&e.status==='upcoming'&&e.participantIds.includes(SELF_ID)&&e.paceSeconds);
  const [personal,U]=useState<RunPlan|undefined>(),[km,KM]=useState('5'),[goalTime,GT]=useState('30:00'),[editGoal,EG]=useState(false);let goalSec=0;try{goalSec=parseDuration(goalTime)??0}catch{}const goal={distanceM:Math.round(Number(km.replace(',','.'))*1000),seconds:goalSec};
  const selectedPlan:RunPlan|undefined=chosen?{id:chosen.id,title:chosen.title,seconds:chosen.paceSeconds!,distanceM:Math.round(chosen.distanceKm*1000)}:personal;
  const [clock,setClock]=useState(()=>Math.floor(Date.now()/1000));
  useEffect(()=>{if(!recording||!draft?.plan)return;setClock(Math.floor(Date.now()/1000));const id=setInterval(()=>setClock(Math.floor(Date.now()/1000)),1000);return()=>clearInterval(id)},[recording,draft?.start,!!draft?.plan]);
  const live=draft?.plan?paceStatus(draft.plan,draft.distance,Math.max(draft.end,recording?clock:0)-draft.start,draft.finishAt):undefined;
  const deltaText=live?(live.finished?tr('Финиш · '):'')+(live.side==='level'?tr('По плану'):(live.side==='ahead'?tr('Опережение '):tr('Отставание '))+durationInput(Math.abs(live.delta))):'';
  const clearFocus=useCallback(()=>F(null),[]);
  const current = useRef<Draft | null>(draft);
  const [native,enableNative]=useState(hasNativeRun),rev=useRef(-1),nativeBusy=useRef(false),mounted=useRef(true);
  const metaKey=key+'.targets';
  useEffect(()=>{mounted.current=true;const ready=()=>enableNative(hasNativeRun());window.addEventListener('v42-native-run-ready',ready);ready();return()=>{mounted.current=false;window.removeEventListener('v42-native-run-ready',ready)}},[]);
  function applyNative(s:NativeRun){
    if(!mounted.current)return;
    if(s.state==='idle'){if(current.current?.native){keep(null);setRoute([]);setRecording(false)}return;}
    setRecording(s.state!=='stopped');if(s.state==='starting')return;
    if(!s.points||!s.start||!s.end||s.rev==null)return;
    rev.current=s.rev;const points=s.points,pts=points.map(p=>[p[0],p[1]] as Point),distance=s.distance??0;
    let targets:{segment?:Segment;plan?:RunPlan}={};try{targets=JSON.parse(localStorage.getItem(metaKey)||'{}')}catch{/* Optional targets. */}
    const d:Draft={native:true,...targets,start:s.start,end:s.end,pts,distance};
    if(d.segment)d.samples=points.map(p=>[p[0],p[1],p[2]-s.start!]);
    if(d.plan){const i=points.findIndex(p=>p[3]>=d.plan!.distanceM);if(i>0)d.finishAt=finishCrossing(d.plan,points[i-1][3],points[i][3],points[i-1][2]-d.start,points[i][2]-d.start)}
    keep(d);setName(tr('Запись GPS'));if(pts.length>1)setRoute(shortTrack([pts]));
    if(s.state==='running'&&pts.length){position(pts[pts.length-1]);if(voiceEnabled.current){const cue=voiceCues(spoken.current,distance,d.end-d.start,d.plan);spoken.current=cue.next;if(cue.text)speakRun(cue.text)}}
    setError(s.state==='stopped'&&pts.length<2?tr('Слишком мало точек для сохранения. Можно удалить черновик.'):'');
  }
  useEffect(()=>{
    if(!native)return;
    let alive=true,reading=false;
    const poll=async()=>{if(document.hidden||nativeBusy.current||reading)return;reading=true;
      try{const s=await nativeRun('read',runToken(uid),rev.current);if(alive&&!nativeBusy.current)applyNative(s)}catch(e){if(alive)setError((e as Error).message)}finally{reading=false}};
    rev.current=-1;void poll();const timer=setInterval(poll,3500);document.addEventListener('visibilitychange',poll);
    return()=>{alive=false;clearInterval(timer);document.removeEventListener('visibilitychange',poll)};
  },[native,uid]);
  async function nativeAction(op:'start'|'stop'|'clear'){
    if(nativeBusy.current)return;nativeBusy.current=true;setBusy(true);setError('');
    try{if(op==='start'){localStorage.setItem(metaKey,JSON.stringify({plan:selectedPlan,segment:segment??undefined}));spoken.current=quiet()}
      const s=await nativeRun(op,runToken(uid));rev.current=-1;applyNative(s);
      if(op==='clear'){localStorage.removeItem(metaKey);keep(null);setRoute([]);setName(tr('Обзор'))}
    }catch(e){if(mounted.current)setError((e as Error).message)}finally{nativeBusy.current=false;if(mounted.current)setBusy(false)}
  }
  function keep(d: Draft | null) {
    current.current = d;
    setDraft(d);
    try {
      if (d) sessionStorage.setItem(key, JSON.stringify(d));
      else sessionStorage.removeItem(key);
    } catch {
      /* GPS continues in memory. */
    }
  }
  useEffect(() => {
    if (!el.current) return;
    const m = L.map(el.current, {
      zoomControl: false,
      attributionControl: true,
      worldCopyJump: true,
    }).setView([centres[0].lat,centres[0].lon], 14);
    m.attributionControl.setPrefix(false);
    map.current = m;setMapReady(true);
    L.control
      .zoom({ position: 'topright', zoomInTitle: tr('Приблизить'), zoomOutTitle: tr('Отдалить') })
      .addTo(m);
    const observer = new ResizeObserver(() => m.invalidateSize());
    observer.observe(el.current);
    return () => {
      seq.current++;
      if (w.current !== undefined) navigator.geolocation.clearWatch(w.current);
      w.current = undefined;
      observer.disconnect();
      m.remove();
      map.current = null;
    };
  }, []);
  useEffect(() => {
    if (!map.current || !tiles) return;
    const layer=addBase(map.current,mode);
    return () => {
      layer.remove();
    };
  }, [tiles,mode]);
  useEffect(()=>{const m=map.current;if(!m||!mapReady||planning||three)return;const g=L.layerGroup().addTo(m);
    const pins:{node:HTMLElement;point:{lat:number;lon:number}}[]=[];
    function dock(){for(const {node,point} of pins){const w=node.offsetWidth,x=m!.latLngToContainerPoint([point.lat,point.lon]).x,view=m!.getSize().x;if(!w)continue;const left=Math.max(6,Math.min(view-w-6,x-w/2));const anchor=x>=0&&x<=view?Math.max(8,Math.min(w-8,x-left)):w/2;node.style.setProperty('--pin-offset',anchor+'px')}}
    function paint(){g.clearLayers();pins.length=0;for(const {point,rows} of nearbyStarts(mapEvents,p=>m!.project([p.lat,p.lon]),m!.getZoom()<14)){
      const html=startMarker(rows,showPreview,year,openChoices,m!.getZoom()<14);pins.push({node:html,point});L.DomEvent.disableClickPropagation(html);L.DomEvent.disableScrollPropagation(html);
      L.marker([point.lat,point.lon],{keyboard:false,zIndexOffset:360,icon:L.divIcon({className:'start-marker-wrap',html,iconSize:[0,0],iconAnchor:[0,0]})}).addTo(g);
    }dock()}paint();m.on('zoomend',paint);m.on('moveend resize',dock);return()=>{m.off('zoomend',paint);m.off('moveend resize',dock);g.remove()}},[mapReady,mapEvents,year,showPreview,openChoices,planning,three]);
  useEffect(() => {
    const m = map.current;
    if (!m || !route.length || ((layer==='planned'||layer==='heat')&&!recording)) return;
    const line = L.polyline(route, { color: '#5141c5', weight: 5, opacity: 1, lineCap: 'round' }),
      first = route[0][0],
      end = route[route.length - 1].at(-1)!;
    const g = L.layerGroup([
      L.polyline(route, { color: '#fff', weight: 8, opacity: 0.88 }),
      line,
      L.circleMarker(first, { radius: 5, color: '#332777', fillColor: '#c8f26a', fillOpacity: 1 }),
      L.circleMarker(end, { radius: 5, color: '#fff', fillColor: '#4e39bd', fillOpacity: 1 }),
    ]).addTo(m);
    if (!recording)
      m.fitBounds(line.getBounds(), { padding: [30, 30], maxZoom: 17, animate: false });
    return () => {
      g.remove();
    };
  }, [route, recording,layer]);
  useEffect(()=>{const m=map.current;if(!m||!segment||planning)return;const g=L.layerGroup().addTo(m);L.polyline(segment.path,{color:'#334295',weight:5,dashArray:'7 6',interactive:false}).addTo(g);for(const [pt,title] of [[segment.path[0],tr('Старт сегмента')],[segment.path.at(-1)!,tr('Финиш сегмента')]] as const)L.circleMarker(pt,{radius:6,fillColor:'#bddf72',color:'#323d8a',fillOpacity:1}).bindTooltip(title).addTo(g);return()=>{g.remove()}},[segment,planning]);
  useEffect(()=>{const m=map.current;if(!m||!shown||planning)return;const g=L.layerGroup().addTo(m),line=L.polyline(shown.stops.map(p=>[p.lat,p.lon] as Point),{weight:4,color:'#4869da',dashArray:'7 5'}).addTo(g);for(const [i,p] of shown.stops.entries()){const t=document.createElement('span');t.textContent=(i+1)+'. '+poiLabels[p.kind]+(p.name?' · '+p.name:'');L.circleMarker([p.lat,p.lon],{radius:6,fillColor:p.kind==='water'?'#2ab1dc':'#99cc88',fillOpacity:1,color:'#253f7a',weight:2}).bindTooltip(t).addTo(g).on('click',e=>e.target.openTooltip())}m.fitBounds(line.getBounds(),{maxZoom:16,padding:[28,60]});return()=>{g.remove()}},[shown,planning]);
  function position(p: Point) {
    const m = map.current;
    if (!m) return;
    marker.current?.remove();
    marker.current = L.circleMarker(p, {
      radius: 7,
      color: '#fff',
      fillColor: '#147bba',
      fillOpacity: 1,
      weight: 3,
    }).addTo(m);
    m.setView(p, Math.max(15, m.getZoom()));
  }
  function gpsError(e: GeolocationPositionError) {
    setError(
      e.code === 1
        ? tr('Разреши доступ к геопозиции в настройках телефона или браузера.')
        : tr('Не удалось определить координаты. Попробуй на открытом воздухе.'),
    );
  }
  function locate() {
    setError('');
    if (!navigator.geolocation) {
      setError(tr('На этом устройстве нет геолокации'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (p) => position([p.coords.latitude, p.coords.longitude]),
      gpsError,
      { enableHighAccuracy: true, timeout: 20000 },
    );
  }
  function stop() {
    if(native&&(recording||current.current?.native)){void nativeAction('stop');return}
    if (w.current !== undefined) navigator.geolocation.clearWatch(w.current);
    w.current = undefined;
    setRecording(false);
    if (!current.current || current.current.pts.length < 2) {
      keep(null);
      setError(tr('Слишком мало точек для записи пробежки'));
    } else {const d=current.current;keep({...d,end:Math.max(d.end,Math.floor(Date.now()/1000))})}
  }
  function start() {
    if(native){void nativeAction('start');return}
    if (!navigator.geolocation) {
      setError(tr('Геолокация недоступна'));
      return;
    }
    seq.current++;
    setError('');
    spoken.current=quiet();setName(tr('Запись GPS'));
    setRoute([]);
    keep(null);
    setRecording(true);
    w.current = navigator.geolocation.watchPosition(
      (fix) => {
        if (w.current === undefined || !map.current) return;
        if (fix.coords.accuracy > 60) {
          setError(tr('Слабый сигнал GPS. Ждём более точную позицию.'));
          return;
        }
        const p: Point = [fix.coords.latitude, fix.coords.longitude],
          t = Math.floor(fix.timestamp / 1000),
          old = current.current;
        if (old && (t <= old.end || metres(old.pts.at(-1)!, p) < 4)) return;
        setError('');
        const pts = old ? [...old.pts, p] : [p],
          distance=(old?.distance??0)+(old?metres(old.pts.at(-1)!,p):0),plan=old?.plan??selectedPlan,
          d:Draft = {
            segment:old?.segment??segment??undefined,plan,finishAt:old?.finishAt??(plan&&old?finishCrossing(plan,old.distance,distance,old.end-old.start,t-old.start):undefined),
            start: old?.start ?? t,
            end: t,
            pts: pts.length > 2048 ? shortTrack([pts])[0] : pts,
            distance,
          };
        if(d.segment){let samples:TimedPoint[]=[...(old?.samples??[]),[p[0],p[1],t-d.start]];if(samples.length>4096)samples=samples.filter((_,i)=>i%2===0||i===samples.length-1);d.samples=samples}
        if(voiceEnabled.current){const cue=voiceCues(spoken.current,distance,t-d.start,plan);spoken.current=cue.next;if(cue.text){speakRun(cue.text);VT(cue.text)}}
        keep(d);
        position(p);
        if (d.pts.length > 1) setRoute(shortTrack([d.pts]));
      },
      (e) => {
        gpsError(e);
        if (e.code === 1) {
          if (w.current !== undefined) navigator.geolocation.clearWatch(w.current);
          w.current = undefined;
          setRecording(false);
        }
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 25000 },
    );
  }
  async function read(f: File) {
    const n = ++seq.current;
    setError('');
    try {
      if (f.size > 4 * 1024 * 1024) throw Error(tr('Выбери GPX до 4 МБ'));
      const r = routeOnlyGpx(await f.text());
      if (n === seq.current) {
        setRoute(r);
            setName(tr('Маршрут из GPX'));showTools(false);
      }
    } catch (e) {
      if (n === seq.current) setError((e as Error).message);
    }
  }
  async function save() {
    const d = current.current;
    if (!d || d.pts.length < 2 || busy) return;
    setBusy(true);
    try {
      const receipt=await account!.change({
        type: 'training.import',scoreImpact:true,
        accountId: uid,
        runs: [
          {
            vendor: 'gps',mapAudience:recordAudience,segmentAttempt:d.segment&&d.samples?{id:d.segment.id,samples:d.samples}:undefined,
            eventId:d.plan&&state.events.some(e=>e.id===d.plan!.id&&e.date===todayInMoscow(new Date(d.start*1000))&&e.participantIds.includes(SELF_ID))?d.plan.id:undefined,
            start: d.start,
            distanceM: Math.round(d.distance),
            durationSec: Math.max(1, d.end - d.start),
            route: shortTrack([d.pts]),
          },
        ],
      });
      if(receipt?.scoreImpact?.length)showImpact(receipt.scoreImpact);
      if(d.segment)notify(receipt?.attemptSeconds?tr('Результат сегмента · ')+durationInput(receipt.attemptSeconds):tr('Пробежка сохранена. Прохождение сегмента по GPS не подтверждено.'));
      if(d.native){await nativeRun('clear',runToken(uid));localStorage.removeItem(metaKey);rev.current=-1}
      keep(null);setRecordAudience('all');setPaceEventId(null);U(undefined);SegmentPick(null);
      setName(tr('Сохранено в журнале'));setRoute([]);showTools(false);
    } catch (e) {
      setError(connectionMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (<div className="atlas-full" aria-label={tr('Карта активностей')}>
    <div ref={el} className="geo-canvas atlas-canvas" aria-label={tr('Интерактивная карта маршрутов')} />
    {planning&&<RoutePlanner map={map} follow={s=>{SegmentPick(null);Show(s);Plan(false);showTools(false)}} close={()=>{Plan(false);showTools(true)}} attempt={s=>{Show(null);SegmentPick(s);Plan(false);showTools(true)}}/>}
    {mapReady&&!planning&&<MapActivities layer={layer} setLayer={setLayer} closeStarts={closePreview} reportRecords={Records} showStarts={()=>openChoices(mapEvents.map(e=>e.id))} startPoints={mapEvents.flatMap(e=>e.status==='upcoming'&&e.geo?[e.geo]:[])} scopeId={mapScope} selectScope={selectScope} startRun={()=>{closePreview();showTools(false);ChooseStart(true)}} startOpen={choosingStart} map={map} tools={tools} showTools={showTools} locate={locate} focus={focus} clearFocus={clearFocus} keepView={choosingStart||recording||!!draft||!!shown||!!segment||name===tr('Маршрут из GPX')} mode3d={three}/>}
    {mapReady&&!planning&&!three&&!tools&&<MapRunStart map={map} shown={choosingStart} show={toggleStart} hostGroup={state.groups.some(g=>g.id===mapScope)?mapScope:groupId}/>}
    {three&&mode==='local'&&map.current&&<div className="atlas-3d"><Suspense fallback={<small>{tr('Загружаем 3D…')}</small>}><Buildings centre={[map.current.getCenter().lat,map.current.getCenter().lng]} zoom={map.current.getZoom()} route={layer==='planned'&&!recording?[]:route} events={mapEvents} records={layer==='planned'?[]:records} chooseGroup={openChoices} year={year} choose={showPreview} close={()=>S3(false)}/></Suspense></div>}
    {choiceIds!==null&&!tools&&!planning&&!choosingStart&&<MapStartChoices events={mapEvents.filter(e=>choiceIds.includes(e.id))} year={year} choose={showPreview} close={closePreview}/>}
    {visiblePreview&&!tools&&!planning&&!choosingStart&&<MapStartPreview event={visiblePreview} close={closePreview}/>}
    {!tools&&(recording||draft||error)&&<button type="button" className="atlas-record" onClick={()=>showTools(true)}>{error||((recording?'GPS ●':'GPS')+' · '+numberRu((draft?.distance??0)/1000,2)+tr(' км')+(deltaText?' · '+deltaText:''))}</button>}
    {<section hidden={!tools} className="atlas-tools" aria-label={tr('Параметры и запись GPS')}><header><strong>{tr('Карта и запись')}</strong><button className="atlas-square" type="button" aria-label={tr('Закрыть инструменты карты')} onClick={()=>showTools(false)}><X/></button></header>
    <MapControls map={()=>map.current} mode={mode} setMode={v=>{setMode(v);S3(false)}}/>
    <div className="tool-actions"><button className="button button-secondary" disabled={recording} onClick={()=>{S3(false);Plan(true);showTools(false)}}>{tr('Маршруты и сегменты')}</button><label className="option-toggle"><input type="checkbox" checked={layer==='heat'} onChange={e=>setLayer(e.target.checked?'heat':'actual')}/>{tr('Тепловая карта маршрутов')}</label><label className="option-toggle"><input type="checkbox" checked={voice} onChange={e=>toggleVoice(e.target.checked)}/>{tr('Голосовые подсказки GPS')}</label>{voiceText&&<small role="status">{voiceText}</small>}</div>
    <Beacon visible={tools}/>
    {shown&&<div className="segment-ready"><b>{tr('Маршрут · ')}{shown.name}</b><small>{tr('Коснись метки, чтобы посмотреть точку интереса.')}</small><button className="text-button" onClick={()=>Show(null)}>{tr('Убрать с карты')}</button></div>}
    {segment&&<div className="segment-ready"><b>{tr('Попытка · ')}{segment.name}</b><small>{tr('После сохранения пробежки твоё лучшее время и имя увидит группа. Видимость GPS-маршрута выбираешь при сохранении. Начни перед первой точкой и пройди сегмент по порядку.')}</small>{!recording&&!draft&&<button className="text-button" onClick={()=>SegmentPick(null)}>{tr('Снять сегмент')}</button>}</div>}
    <label className="option-toggle"><input type="checkbox" checked={tiles} onChange={e=>setTiles(e.target.checked)}/>{tr('Показывать подложку')}</label>
    {mode==='local'&&!recording&&<button type="button" className="text-button" onClick={()=>{if(!three&&layer==='heat')setLayer('actual');S3(!three);showTools(false)}}>{three?tr('Вернуться в 2D'):tr('Объёмные здания · 3D')}</button>}
    {(draft?.plan||selectedPlan)&&<div className="form-stack"><strong>{tr('План · ')}{(draft?.plan??selectedPlan)!.title}</strong><small>{numberRu((draft?.plan??selectedPlan)!.distanceM/1000,3)}{tr(' км за ')}{durationInput((draft?.plan??selectedPlan)!.seconds)} · {deltaText||tr('Готов к записи GPS')}</small>{!draft&&!recording&&<button className="text-button" onClick={()=>{U(undefined);setPaceEventId(null)}}>{tr('Снять план')}</button>}</div>}
    {!recording&&!draft&&!selectedPlan&&<div className="tools-panel"><button className="text-button" aria-expanded={editGoal} onClick={()=>EG(!editGoal)}>{tr('Цель для этой пробежки')}</button>{editGoal&&<div className="form-stack"><b>{tr('Дистанция · ')}{km}{tr(' км')}</b><DistanceWheels value={km} change={KM}/><b>{tr('Целевое время · ')}{goalTime}</b><TimeWheels value={goalTime} change={GT}/><button className="button button-secondary" disabled={!validPace(goal)} onClick={()=>{U({...goal,id:"personal",title:tr('Моя пробежка')});EG(false)}}>{tr('Применить цель')}</button></div>}</div>}
    {(recording||draft)&&<RunVisibility value={recordAudience} change={setRecordAudience}/>}
    <div className="row atlas-gps">
          {recording ? (
            <button disabled={busy} className="button button-primary" onClick={stop}>
              <Square size={16} />
              {tr('Завершить')}
            </button>
          ) : draft ? (
            <>
              <button disabled={busy||draft.pts.length<2} className="button button-primary" onClick={() => void save()}>
                <Flag size={16} />
                {tr('Сохранить')}
              </button>
              <button
                disabled={busy}
                className="button button-secondary"
                onClick={() => {
                  if(draft.native){void nativeAction('clear');return}
                  keep(null);
                  setRoute([]);
                  setName(tr('Обзор'));
                }}
              >
                {tr('Отменить запись')}
              </button>
            </>
          ) : (
            <>
              <button disabled={busy} className="button button-primary" onClick={start}>
                <Play size={16} />
                {tr('Записать GPS')}
              </button>
              <button className="button button-secondary" onClick={() => file.current?.click()}>
                <FileUp size={16} />
                {tr('Открыть GPX')}
              </button>
            </>
          )}
        </div>
        <small className="muted">
          {recording
            ? native?tr('Экран можно заблокировать. Заверши запись здесь или в уведомлении MasterRunning.'):tr('Держи экран карты открытым. При выходе запись остановится.')
            : tr('Видимость записи можно изменить в тренировке или скрыть все пробежки в профиле. Данные Strava доступны только тебе. В режиме «Мир онлайн» OpenStreetMap получает адреса тайлов открытой области.')}
        </small>
        <input
          hidden
          ref={file}
          type="file"
          accept=".gpx,application/gpx+xml"
          aria-label={tr('Маршрут GPX')}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) void read(f);
          }}
        />
        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}
      </section>}
    </div>
  );
}
