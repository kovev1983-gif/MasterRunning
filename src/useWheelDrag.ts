import {useEffect,useRef,type PointerEvent as ReactPointerEvent,type RefObject} from 'react';
import {coastStep,releaseVelocity} from './domain/wheel-motion';

type Gesture={id:number;start:number;last:number;time:number;velocity:number;carry:number;drag:boolean;item?:number;interrupted:boolean};
export function useWheelDrag(ref:RefObject<HTMLDivElement|null>,row:number,pick:(v:number)=>void){
 const motion=useRef({frame:0,velocity:0,ignoreClick:false}),gesture=useRef<Gesture|null>(null);
 const choose=useRef(pick);choose.current=pick;
 const stop=()=>{const m=motion.current;cancelAnimationFrame(m.frame);m.frame=0;m.velocity=0;gesture.current=null;ref.current?.classList.remove('wheel-moving')};
 useEffect(()=>()=>{cancelAnimationFrame(motion.current.frame)},[]);
 function settle(el:HTMLDivElement,speed:number){
  const m=motion.current;let previous=performance.now(),logical=el.scrollTop,snapFrom=0,snapTo=0,snapStart=-1;
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finish=()=>{const v=Math.round(el.scrollTop/row);el.scrollTop=v*row;choose.current(v)};
  if(reduced){finish();return}m.velocity=speed;
  const frame=(now:number)=>{
   const dt=Math.max(0,Math.min(40,now-previous));previous=now;
   if(snapStart<0&&Math.abs(m.velocity)>.045){
    const step=coastStep(m.velocity,dt);logical+=step.distance;m.velocity=step.velocity;
    const max=el.scrollHeight-el.clientHeight;
    if(logical<=0||logical>=max){el.scrollTop=Math.min(max,Math.max(0,logical));finish();return}
    el.scrollTop=logical;
   }else{
    if(snapStart<0){snapFrom=el.scrollTop;snapTo=Math.round(snapFrom/row)*row;snapStart=now;m.velocity=0}
    const part=Math.min(1,(now-snapStart)/105);
    el.scrollTop=snapFrom+(snapTo-snapFrom)*(1-(1-part)**3);
    if(part>=1||Math.abs(el.scrollTop-snapTo)<.51){el.scrollTop=snapTo;finish();return}
   }m.frame=requestAnimationFrame(frame);
  };m.frame=requestAnimationFrame(frame);
 }
 const onPointerDown=(e:ReactPointerEvent<HTMLDivElement>)=>{
  if(!e.isPrimary||e.button!==0)return;const m=motion.current,el=e.currentTarget;
  const moving=!!m.frame||!!gesture.current,carry=m.velocity;cancelAnimationFrame(m.frame);m.frame=0;m.velocity=0;
  // Suspend CSS snapping while a finger or a fling owns the exact fractional position.
  el.classList.add('wheel-moving');m.ignoreClick=true;
  const ix=(e.target as HTMLElement).closest<HTMLElement>('[data-index]')?.dataset.index;
  gesture.current={id:e.pointerId,start:e.clientY,last:e.clientY,time:e.timeStamp,velocity:0,carry,drag:false,item:ix==null?undefined:Number(ix),interrupted:moving};
  el.setPointerCapture(e.pointerId);
 };
 const onPointerMove=(e:ReactPointerEvent<HTMLDivElement>)=>{
  const g=gesture.current;if(!g||g.id!==e.pointerId)return;
  if(!g.drag&&Math.abs(e.clientY-g.start)<3)return;
  const now=e.timeStamp,delta=g.last-e.clientY;if(!delta)return;
  const elapsed=Math.max(4,now-g.time),v=delta/elapsed;
  g.velocity=g.drag&&Math.sign(v)===Math.sign(g.velocity)?g.velocity*.28+v*.72:v;
  g.drag=true;g.last=e.clientY;g.time=now;e.currentTarget.scrollTop+=delta;
 };
 function end(e:ReactPointerEvent<HTMLDivElement>,cancelled:boolean){
  const g=gesture.current;if(!g||g.id!==e.pointerId)return;
  const el=e.currentTarget;gesture.current=null;
  if(el.hasPointerCapture(e.pointerId))el.releasePointerCapture(e.pointerId);
  if(!cancelled&&!g.drag&&!g.interrupted&&g.item!==undefined){stop();choose.current(g.item);return}
  settle(el,g.drag&&!cancelled?releaseVelocity(g.velocity,g.carry,e.timeStamp-g.time,g.start-g.last):0);
 }
 return {stop,takeClick:()=>{const v=motion.current.ignoreClick;motion.current.ignoreClick=false;return v},handlers:{onPointerDown,onPointerMove,onPointerUp:(e:ReactPointerEvent<HTMLDivElement>)=>end(e,false),onPointerCancel:(e:ReactPointerEvent<HTMLDivElement>)=>end(e,true),onLostPointerCapture:(e:ReactPointerEvent<HTMLDivElement>)=>{if(gesture.current?.id===e.pointerId)end(e,true)},onWheel:()=>{if(motion.current.frame||gesture.current)stop()}}};
}
