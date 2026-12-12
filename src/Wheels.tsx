import { tr } from './domain/i18n.ts';
import {useLayoutEffect,useMemo,useRef} from 'react';
import {durationInput,parseDuration} from './domain/analytics';
import {useWheelDrag} from './useWheelDrag';
import './wheels.css';

const rowHeight=36;
type WheelProps={name:string;unit:string;value:number;max:number;digits?:number;onChange:(n:number)=>void};

function Wheel({name,unit,value,max,digits=2,onChange}:WheelProps){
 const node=useRef<HTMLDivElement>(null),last=useRef(-1),selected=useRef(value),expected=useRef(value);
 const drag=useWheelDrag(node,rowHeight,pick);
 const target=Math.min(max,Math.max(0,value));
 expected.current=target;
 // All snap targets keep their size and position throughout a fling, including the first and last.
 const options=useMemo(()=>Array.from({length:max+1},(_,n)=><div key={n} className="wheel-item" data-index={n}>{String(n).padStart(digits,'0')}</div>),[max,digits]);
 function highlight(n:number){
  const children=node.current?.firstElementChild?.children;if(!children)return;
  children[last.current]?.classList.remove('picked');children[n]?.classList.add('picked');last.current=n;
 }
 function position(n:number){const el=node.current;if(el&&el.clientHeight){el.scrollTop=n*rowHeight;highlight(n)}}
 useLayoutEffect(()=>{
  const el=node.current;if(!el)return;
  let visible=false;function onSize(){const up=!!el!.clientHeight;if(up&&!visible)position(expected.current);visible=up}
  onSize();const observer=new ResizeObserver(onSize);observer.observe(el);return()=>observer.disconnect();
 },[]);
 useLayoutEffect(()=>{
  // Only an independent change (keyboard entry, preset or the limit of another column) moves the drum.
  // An echo of its own scroll must leave the browser's velocity and fractional offset untouched.
  if(selected.current!==target){drag.stop();selected.current=target;position(target)}else highlight(target);
 },[target,max]);
 function publish(n:number){if(n!==selected.current){selected.current=n;highlight(n);onChange(n)}}
 function pick(n:number){drag.stop();const v=Math.max(0,Math.min(max,n));position(v);publish(v)}
 return <div className="wheel-column"><small>{unit}</small><div className="wheel-frame"><div ref={node} className="wheel-window" {...drag.handlers} role="spinbutton" aria-label={name} aria-valuenow={target} aria-valuemin={0} aria-valuemax={max} aria-valuetext={target+' '+unit} tabIndex={0}
  onKeyDown={e=>{const d:Record<string,number>={ArrowDown:1,ArrowUp:-1,PageDown:10,PageUp:-10};let n;if(e.key==='Home')n=0;else if(e.key==='End')n=max;else if(e.key in d)n=selected.current+d[e.key];else return;e.preventDefault();pick(n)}}
  onScroll={e=>{const el=e.currentTarget;if(el.clientHeight)publish(Math.max(0,Math.min(max,Math.round(el.scrollTop/rowHeight))))}}
  onClick={e=>{if(drag.takeClick()&&e.detail!==0)return;const v=(e.target as HTMLElement).closest<HTMLElement>('[data-index]')?.dataset.index;if(v!==undefined)pick(Number(v))}}>
  <div className="wheel-track" aria-hidden="true">{options}</div>
 </div></div></div>
}

export function DistanceWheels({value,change}:{value:string;change:(v:string)=>void}){
 const m=Math.max(0,Math.min(1000000,Math.round((Number(value.replace(',','.'))||0)*1000)));
 const current=useRef(m);current.current=m;
 function set(n:number){current.current=Math.min(n,1000000);change(String(current.current/1000).replace('.',','))}
 return <div className="wheel-set" aria-label={tr('Прокрутка дистанции')}><Wheel name={tr('Километры')} unit={tr('км')} value={Math.floor(m/1000)} max={1000} digits={1} onChange={n=>set(n*1000+current.current%1000)}/><Wheel name={tr('Метры')} unit={tr('м')} value={m%1000} max={m===1000000?0:999} digits={3} onChange={n=>set(Math.floor(current.current/1000)*1000+n)}/></div>
}
export function TimeWheels({value,change,clock=false}:{value:string;change:(v:string)=>void;clock?:boolean}){
 let seconds=0;
 if(clock){const [h,m]=value.split(':').map(Number);seconds=(h||0)*3600+(m||0)*60}else{try{seconds=parseDuration(value)??0}catch{/* allow incomplete keyboard input */}}
 const h=Math.floor(seconds/3600),m=Math.floor(seconds%3600/60),s=seconds%60,current=useRef(seconds);current.current=seconds;
 function set(unit:number,v:number){const old=current.current,prior=unit===3600?Math.floor(old/unit):Math.floor(old/unit)%60;const n=Math.min(172800,old+(v-prior)*unit);current.current=n;change(clock?[Math.floor(n/3600),Math.floor(n%3600/60)].map(x=>String(x).padStart(2,'0')).join(':'):durationInput(n||null))}
 return <div className="wheel-set" aria-label={clock?tr('Прокрутка времени старта'):tr('Прокрутка длительности')}><Wheel name={clock?tr('Час старта'):tr('Часы длительности')} unit={tr('ч')} value={h} max={clock?23:48} onChange={n=>set(3600,n)}/><Wheel name={clock?tr('Минута старта'):tr('Минуты длительности')} unit={tr('мин')} value={m} max={h===48?0:59} onChange={n=>set(60,n)}/>{!clock&&<Wheel name={tr('Секунды длительности')} unit={tr('с')} value={s} max={h===48?0:59} onChange={n=>set(1,n)}/>}</div>
}
