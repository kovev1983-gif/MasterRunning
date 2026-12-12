import { tr } from './domain/i18n.ts';
import {useEffect,useRef,type ReactNode,type PointerEvent} from 'react';
import {ChevronLeft,ChevronRight,RotateCcw} from 'lucide-react';
import type {DistancePeriod} from './domain/distance-period';

export function DistancePeriodBrowser({period,label,current,step,reset,summary,children}:{period:DistancePeriod;label:string;current:boolean;step:(d:-1|1)=>void;reset:()=>void;summary:ReactNode;children:ReactNode}) {
  const el=useRef<HTMLDivElement>(null),gesture=useRef<{id:number;x:number;y:number}|null>(null);
  const action=useRef(step);
  useEffect(()=>{action.current=step},[step]);
  useEffect(()=>{
    const node=el.current;if(!node)return;
    let sum=0,last=0,used=false;
    const wheel=(e:WheelEvent)=>{
      if(e.ctrlKey||e.metaKey||(!e.shiftKey&&Math.abs(e.deltaX)<=Math.abs(e.deltaY)))return;
      const value=(e.deltaX||e.deltaY)*(e.deltaMode===1?16:e.deltaMode===2?node.clientWidth:1);
      if(!value)return;
      e.preventDefault();
      if(e.timeStamp-last>190){sum=0;used=false}
      last=e.timeStamp;sum+=value;
      if(!used&&Math.abs(sum)>=36){action.current(sum>0?1:-1);used=true}
    };
    node.addEventListener('wheel',wheel,{passive:false});
    return ()=>node.removeEventListener('wheel',wheel);
  },[]);
  const down=(e:PointerEvent<HTMLDivElement>)=>{
    if(!e.isPrimary||e.button!==0||(e.target as Element).closest('button'))return;
    gesture.current={id:e.pointerId,x:e.clientX,y:e.clientY};
  };
  const end=(e:PointerEvent<HTMLDivElement>)=>{
    const p=gesture.current;if(!p||p.id!==e.pointerId)return;gesture.current=null;
    const dx=e.clientX-p.x,dy=e.clientY-p.y;
    if(Math.abs(dx)>=38&&Math.abs(dx)>1.4*Math.abs(dy))step(dx<0?1:-1);
  };
  const week=period==='week';
  return <div className="distance-period-browser" data-distance-period="" ref={el} role="group" aria-label={tr('Листать периоды дистанции')} tabIndex={0}
    onKeyDown={e=>{if(e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return;if(!['ArrowLeft','ArrowRight','Home'].includes(e.key))return;e.preventDefault();e.stopPropagation();if(e.key==='Home')reset();else step(e.key==='ArrowLeft'?-1:1)}}
    onPointerDown={down} onPointerMove={e=>{const p=gesture.current;if(p&&p.id===e.pointerId&&Math.abs(e.clientX-p.x)>14&&Math.abs(e.clientX-p.x)>1.4*Math.abs(e.clientY-p.y)&&!e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.setPointerCapture(e.pointerId)}} onPointerUp={end} onPointerCancel={()=>{gesture.current=null}} onLostPointerCapture={e=>{if(e.target===e.currentTarget)gesture.current=null}}>
    <div className="distance-period-bar">{summary}<div className="distance-period-nav">
      <button type="button" className="period-step" aria-label={week?tr('Предыдущая неделя'):tr('Предыдущий месяц')} onClick={()=>step(-1)}><ChevronLeft size={18}/></button>
      <div><span aria-live="polite" aria-atomic="true">{label}</span>{!current&&<button type="button" className="distance-period-reset" aria-label={tr('Вернуться к текущему периоду')} title={tr('К текущему периоду')} onClick={reset}><RotateCcw size={15}/></button>}</div>
      <button type="button" className="period-step" aria-label={week?tr('Следующая неделя'):tr('Следующий месяц')} onClick={()=>step(1)}><ChevronRight size={18}/></button>
    </div></div>
    {children}
  </div>;
}
