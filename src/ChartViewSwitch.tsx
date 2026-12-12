import { tr } from './domain/i18n.ts';
import {useCallback,useSyncExternalStore} from 'react';
import {ChartColumn,ChartLine} from 'lucide-react';
import {useApp} from './store';

export type ChartView='bars'|'line';
type Scope='distance'|'competition';
const memory=new Map<string,ChartView>();
const changed='virgin42-chart-view';
function subscribe(notify:()=>void){
  window.addEventListener(changed,notify);window.addEventListener('storage',notify);
  return ()=>{window.removeEventListener(changed,notify);window.removeEventListener('storage',notify)};
}
export function useChartView(scope:Scope):[ChartView,(value:ChartView)=>void]{
  const {account}=useApp(),key='virgin42.chart.v1.'+(account?.snapshot.viewer.id??'demo')+'.'+scope,initial=scope==='distance'?'bars':'line';
  const read=useCallback(()=>{let value:string|null|undefined=memory.get(key);if(!value)try{value=localStorage.getItem(key)}catch{/* Use the account default. */}
    return value==='line'||value==='bars'?value:initial},[key,initial]);
  const value=useSyncExternalStore(subscribe,read,()=>initial);
  const set=(v:ChartView)=>{try{localStorage.setItem(key,v);memory.delete(key)}catch{memory.set(key,v)}window.dispatchEvent(new Event(changed))};
  return [value,set];
}
export function ChartViewSwitch({value,onChange,label}:{value:ChartView;onChange:(value:ChartView)=>void;label:string}){
  return <div className="chart-switch" role="group" aria-label={label}>{(['bars','line'] as const).map(v=>{
    const Icon=v==='bars'?ChartColumn:ChartLine,title=v==='bars'?tr('Столбики по дням'):tr('Накопительная линия');
    return <button key={v} type="button" className="chart-switch-option" aria-label={title} aria-pressed={value===v} title={title} onClick={()=>onChange(v)}><span><Icon size={17} aria-hidden="true"/></span></button>
  })}</div>;
}
