import { tr } from './domain/i18n.ts';
type Point=[number,number,number,number];
export interface NativeRun {state:'idle'|'starting'|'running'|'stopped';start?:number;end?:number;rev?:number;distance?:number;points?:Point[]}
let port:MessagePort|undefined,n=0;
const jobs=new Map<number,{done:(d:NativeRun)=>void;fail:(e:Error)=>void}>();
window.addEventListener('message',(e:MessageEvent)=>{
  if(e.data!=='virgin42-run-port'||e.source!==null||!e.ports[0]||!/Virgin42\//.test(navigator.userAgent))return;
  port?.close();port=e.ports[0];port.onmessage=ev=>{try{const d=JSON.parse(ev.data),j=jobs.get(d.id);if(!j)return;jobs.delete(d.id);if(d.error)j.fail(Error(d.error));else j.done(d)}catch{/* Unrelated messages do not affect a workout. */}};
  window.dispatchEvent(new Event('v42-native-run-ready'));
});
export const hasNativeRun=()=>!!port;
export function runToken(uid:string){const key='virgin42.local-track.'+uid;let v=localStorage.getItem(key);if(!v||!/^[a-f0-9]{32}$/.test(v)){v=crypto.randomUUID().replaceAll('-','');localStorage.setItem(key,v)}return v}
export function nativeRun(op:'start'|'stop'|'clear'|'read',token:string,rev=-1){return new Promise<NativeRun>((resolve,reject)=>{
  if(!port){reject(Error(tr('Служба GPS недоступна. Открой карту заново.')));return}
  const id=++n,t=window.setTimeout(()=>{jobs.delete(id);reject(Error(tr('Служба GPS не ответила. Открой карту ещё раз.')))},op==='start'?120000:14000);
  jobs.set(id,{done:d=>{clearTimeout(t);resolve(d)},fail:e=>{clearTimeout(t);reject(e)}});port.postMessage(JSON.stringify({op,token,rev,id}));
})}
