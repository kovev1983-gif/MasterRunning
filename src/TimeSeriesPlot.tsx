import {useEffect,useId,useRef,useState} from 'react';
import {dateValue} from './domain/analytics';

type Line={id:string;name:string;color:string;values:(number|null)[]};
type Props={projectFinish?:boolean;dates:string[];lines:Line[];max:number;selected:number;label:string;description:string;onSelect?:(index:number)=>void;area?:boolean;focusLine?:string;view?:'bars'|'line';className?:string;barLabel?:(value:number)=>string;today?:string};
export const lineColors=['#c0f096','#95d9ff','#ffd09f','#d3b4ff','#75eee2','#ffaed3','#ffe999','#bfc8ff']
  .map((color,i)=>`var(--chart-series-${i+1}, ${color})`);

export function TimeSeriesPlot({projectFinish=false,dates,lines,max,selected,label,description,onSelect,area=false,focusLine,view='line',className='',barLabel,today}:Props){
  const ref=useRef<HTMLDivElement>(null),[{w,h:height},size]=useState({w:320,h:128}),gradient=useId(),start=useRef<{x:number;y:number}|null>(null);
  useEffect(()=>{const el=ref.current;if(!el)return;const measure=()=>{const r=el.getBoundingClientRect(),w=Math.max(28,r.width),h=Math.max(28,r.height);size(s=>s.w===w&&s.h===h?s:{w,h})};measure();const ro=new ResizeObserver(measure);ro.observe(el);return()=>ro.disconnect()},[]);
  const last=dates.length-1,bars=view==='bars',pad=5,slot=(w-2*pad)/Math.max(1,dates.length),showLabels=bars&&!!barLabel&&lines.length===1&&dates.length<=7&&slot>=31;
  const top=showLabels?16:6,bottom=height-5,times=dates.map(d=>+dateValue(d)),elapsed=times.length?times[times.length-1]-times[0]:0;
  const xs=times.map((t,i)=>bars?pad+(i+.5)*slot:elapsed?pad+(t-times[0])/elapsed*(w-2*pad):w/2),ys=(v:number)=>bottom-(max?Math.min(1,v/max):0)*(bottom-top);
  const setWidth=Math.min(slot*(lines.length===1?.60:.80),lines.length===1?80:122),barWidth=setWidth/Math.max(1,lines.length);
  const enabled=!!onSelect&&last>=0;
  const chooseX=(clientX:number)=>{const rect=ref.current?.getBoundingClientRect();if(!rect||!enabled)return;const at=clientX-rect.left;
    const nearest=xs.slice(0,last+1).reduce((best,x,i)=>Math.abs(x-at)<Math.abs(xs[best]-at)?i:best,0);onSelect?.(nearest)};
  return <div className={'metric-plot '+(bars?'bar-plot':'line-plot')+' '+className+(enabled?' interactive':'')} ref={ref} role={enabled?'slider':'img'} aria-label={label}
    aria-valuemin={enabled?1:undefined} aria-valuemax={enabled?last+1:undefined} aria-valuenow={enabled?selected+1:undefined}
    aria-valuetext={enabled?description:undefined} tabIndex={enabled?0:undefined}
    onPointerDown={e=>{if(enabled&&e.isPrimary&&e.button===0)start.current={x:e.clientX,y:e.clientY}}}
    onPointerCancel={()=>{start.current=null}}
    onPointerUp={e=>{const s=start.current;start.current=null;if(s&&Math.hypot(e.clientX-s.x,e.clientY-s.y)<12)chooseX(e.clientX)}}
    onClick={e=>{if(e.detail===0&&enabled)ref.current?.focus()}}
    onKeyDown={e=>{if(!enabled||!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.stopPropagation();e.preventDefault();
      onSelect?.(e.key==='Home'?0:e.key==='End'?last:Math.max(0,Math.min(last,selected+(e.key==='ArrowRight'?1:-1))))}}>
    <svg width="100%" height="100%" viewBox={'0 0 '+w+' '+height} aria-hidden="true">
      <defs>
        {lines.map((s,i)=><linearGradient key={s.id} id={gradient+'area'+i} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor={s.color} stopOpacity={area?'.32':'.15'}/>
          <stop offset="100%" stopColor={s.color} stopOpacity=".015"/>
        </linearGradient>)}
        <linearGradient id={gradient+'metal'} x1="0" x2="1" y1="0" y2=".32">
          <stop offset="0" stopColor="#ffffff" stopOpacity=".42"/>
          <stop offset=".30" stopColor="#ffffff" stopOpacity=".09"/>
          <stop offset=".65" stopColor="#02040c" stopOpacity=".17"/>
          <stop offset="1" stopColor="#ffffff" stopOpacity=".25"/>
        </linearGradient>
        <pattern id={gradient+'grain'} patternUnits="userSpaceOnUse" width="7" height="7">
          <path d="M-2 2 2-2 M-2 9 9-2 M5 9 9 5" stroke="#ffffff" strokeOpacity=".34" strokeWidth=".65"/>
          <path d="M-2 4 4-2 M0 9 9 0" stroke="#000000" strokeOpacity=".14" strokeWidth=".45"/>
        </pattern>
      </defs>
      {[top,(top+bottom)/2,bottom].map((y,i)=><line key={y} x1={pad} x2={w-pad} y1={y} y2={y} className="line-grid" strokeDasharray={i!==2?'3 4':undefined}/>)}
      {projectFinish && last>0 && <g aria-hidden="true">
        <rect x={xs[last-1]} y={top} width={xs[last]-xs[last-1]} height={bottom-top} fill="#bed4ff10"/>
        <line x1={xs[last-1]} x2={xs[last-1]} y1={top} y2={bottom} stroke="var(--chart-label, #e7efffa1)" strokeOpacity=".55" strokeDasharray="2 4" />
      </g>}
      {enabled&&xs[selected]!=null&&(bars?<rect x={xs[selected]-slot*.46} y={top} width={slot*.92} height={bottom-top} rx={4} fill="#ffffff0e"/>:<line className="line-cursor" x1={xs[selected]} x2={xs[selected]} y1={top} y2={bottom} strokeDasharray="2 4"/>)}
      {bars?dates.map((day,i)=><g key={day} data-day={day} data-metres={barLabel?lines[0]?.values[i]??undefined:undefined}>
        {lines.map((s,k)=>{const v=s.values[i];if(v==null||v<=0)return null;const y=ys(v);
          const frame={x:xs[i]-setWidth/2+k*barWidth+barWidth*.04,y,width:barWidth*.92,height:bottom-y,rx:Math.min(4,barWidth*.18,(bottom-y)/2)};
          const fill=barLabel?(day===today?'var(--lime, #daf67c)':i===selected?'var(--chart-series-1, #c3ef9b)':'var(--premium-chart-bar, #9ad6ff)'):s.color;
          return <g key={s.id} data-series={s.id}>
            <rect className="day-fill" {...frame} fill={fill}/>
            <g className="chart-material">
              <rect {...frame} fill={'url(#'+gradient+'metal)'}/>
              <rect {...frame} fill={'url(#'+gradient+'grain)'}/>
            </g>
            {showLabels&&<text x={xs[i]} y={y-4} textAnchor="middle" fill="var(--chart-label, #f2f6ff)" fontSize="10" fontWeight="600">{barLabel!(v)}</text>}
          </g>})}
      </g>):lines.map((s,k)=>{
        const groups:number[][]=[];let group:number[]=[];s.values.forEach((v,i)=>{if(projectFinish&&i===last)return;if(v==null){if(group.length)groups.push(group);group=[]}else group.push(i)});if(group.length)groups.push(group);
        return <g key={s.id} data-line={s.id} stroke={s.color} fill="none" strokeLinecap="round" strokeLinejoin="round">
          {projectFinish && last>0 && s.values[last]!=null && s.values[last-1]!=null && <>
            <line className="projected-line" x1={xs[last-1]} y1={ys(s.values[last-1]!)}
              x2={xs[last]} y2={ys(s.values[last]!)} strokeWidth="2.3" strokeDasharray="5 5" />
            <circle cx={xs[last]} cy={ys(s.values[last]!)} r="3.2" fill="var(--chart-point-edge, #223894)" strokeWidth="2" />
          </>}
          {groups.map(g=>{const path=g.map((index,n)=>(n?'L':'M')+xs[index].toFixed(2)+' '+ys(s.values[index]!).toFixed(2)).join(' ');return <g key={g[0]}>
            {g.length>1&&<path className={area?undefined:'chart-material'} d={path+' L'+xs[g[g.length-1]]+' '+bottom+' L'+xs[g[0]]+' '+bottom+' Z'} fill={'url(#'+gradient+'area'+k+')'} stroke="none"/>}
            <path className="chart-material" d={path} strokeWidth={s.id===focusLine?8:6} strokeOpacity=".16"/>
            <path className="trend-line" d={path} strokeWidth={s.id===focusLine?3.2:2.4} strokeDasharray={projectFinish?undefined:k%3===1?'6 3':k%3===2?'2 4':undefined}/>
            {(g.length===1||g[g.length-1]!==selected)&&<circle cx={xs[g[g.length-1]]} cy={ys(s.values[g[g.length-1]]!)} r={2} fill={s.color}/>}
          </g>})}
          {enabled&&s.values[selected]!=null&&<circle cx={xs[selected]} cy={ys(s.values[selected]!)} r={s.id===focusLine?4.2:3.5} fill={s.color} stroke="var(--chart-point-edge, #233278)" strokeWidth="1.6"/>}
        </g>
      })}
    </svg>
  </div>;
}
