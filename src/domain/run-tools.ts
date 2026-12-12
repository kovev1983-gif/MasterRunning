import { tr } from './i18n.ts';
import {metres,type Point} from './tracks.ts';
import {addDays,validDate} from './analytics.ts';
export type Stop={lat:number;lon:number;kind:'point'|'water'|'view'|'rest'|'aid';name:string};
export type TimedPoint=[number,number,number];
export const poiLabels={get point() { return tr('Точка пути'); },get water() { return tr('Вода'); },get view() { return tr('Видовая точка'); },get rest() { return tr('Отдых'); },get aid() { return tr('Помощь'); }};
export const pathLength=(p:Point[])=>p.reduce((n,v,i)=>i?n+metres(p[i-1],v):0,0);
export function workload(runs:{date:string;distanceM:number}[],today:string){
 const since=addDays(today,-27),week=addDays(today,-6);let last=0,total=0;let earliest='';
 for(const r of runs){if(!validDate(r.date)||r.date>today||!(r.distanceM>0))continue;if(!earliest||r.date<earliest)earliest=r.date;if(r.date<since)continue;total+=r.distanceM;if(r.date>=week)last+=r.distanceM}
 const avg=total/4,ready=!!earliest&&earliest<=since&&avg>0,ratio=ready?last/avg:null;return {last,avg,ratio,label:ratio===null?tr('Мало истории'):ratio>1.3?tr('Нагрузка выше привычной'):ratio<.8?tr('Нагрузка ниже привычной'):tr('В привычном диапазоне')};
}
const tenKm=[[3,3,5],[3,4,5],[4,3,6],[3,3,5],[4,4,7],[4,4,8],[3,4,8],[3,3,10]];
export const plans={
 five:{get name() { return tr('К пяти километрам'); },get intro() { return tr('6 недель · для тех, кто уже спокойно бегает 15–20 минут. Между занятиями оставляй день отдыха.'); },weeks:[['15 мин легко','4 × 3 мин бега, между ними 2 мин шагом','20 мин легко'],['18 мин легко','4 × 4 мин бега, между ними 2 мин шагом','22 мин легко'],['20 мин легко','3 × 6 мин бега, между ними 2 мин шагом','25 мин легко'],['18 мин легко','20 мин с паузами шагом','22 мин легко'],['22 мин легко','3 × 7 мин бега, между ними 2 мин шагом','28 мин легко'],['18 мин легко','15 мин спокойно','До 5 км в удобном темпе, при желании шагом']]},
 ten:{get name() { return tr('От пяти к десяти'); },get intro() { return tr('8 недель · для тех, кто регулярно и комфортно пробегает 5 км. Все дистанции в разговорном темпе.'); },get weeks() { return tenKm.map(w=>w.map(k=>k+tr(' км легко'))); }},
 return:{get name() { return tr('Снова в ритме'); },get intro() { return tr('4 недели · чередование ходьбы и лёгкого бега. Любую неделю можно повторить.'); },weeks:[['15 мин шагом','15 мин, чередуй бег и ходьбу','18 мин шагом'],['15 мин, чередуй бег и ходьбу','18 мин шагом','18 мин, чередуй бег и ходьбу'],['18 мин легко с паузами','20 мин шагом','20 мин легко с паузами'],['18 мин легко','18 мин с паузами','22 мин в разговорном темпе']]}
} as const;
export type PlanKey=keyof typeof plans;
export function planDays(key:PlanKey,start:string){return plans[key].weeks.flatMap((w,i)=>w.map((raw,j)=>({title:tr(raw),index:i*3+j,week:i+1,date:addDays(start,i*7+[0,2,5][j]),distanceM:key==='ten'?tenKm[i][j]*1000:null})))}
function samplePath(p:Point[]){const gates:Point[]=[p[0]];for(let i=1;i<p.length;i++){const a=p[i-1],b=p[i],k=Math.max(1,Math.ceil(metres(a,b)/45));for(let j=1;j<=k;j++)gates.push([a[0]+(b[0]-a[0])*j/k,a[1]+(b[1]-a[1])*j/k])}return gates}
function nearest(a:TimedPoint,b:TimedPoint,c:Point){const m=Math.cos(c[0]*Math.PI/180),x=(b[1]-a[1])*m,y=b[0]-a[0],nx=(c[1]-a[1])*m,ny=c[0]-a[0];const f=Math.max(0,Math.min(1,(nx*x+ny*y)/(x*x+y*y||1)));return {f,d:metres(c,[a[0]+f*y,a[1]+f*(b[1]-a[1])]),t:a[2]+(b[2]-a[2])*f}}
export function matchSegment(path:Point[],samples:TimedPoint[]):number|null{
 const len=pathLength(path);if(path.length<2||len<120||len>20000||samples.length<2)return null;const gates=samplePath(path);let at=0,start=0,along=0,best:number|null=null;
 for(let i=1;i<samples.length;i++){const a=samples[i-1],b=samples[i],dt=b[2]-a[2],dist=metres([a[0],a[1]],[b[0],b[1]]);if(dt<=0||dt>75||dist>170||dist/dt>12){at=0;along=0;continue}if(at)along+=dist;let lastF=-1;while(at<gates.length){const p=nearest(a,b,gates[at]);if(p.d>22||p.f+0.001<lastF)break;lastF=p.f;if(!at){start=p.t;along=(1-p.f)*dist}at++;if(at===gates.length){const elapsed=Math.round(p.t-start),covered=along-(1-p.f)*dist;if(elapsed>0&&covered>=len*.8&&covered<=len*1.35)best=best===null?elapsed:Math.min(best,elapsed);at=0;along=0;break}}
 if(at&&along>len*1.35){at=0;along=0}
 }return best;
}
export type Spoken={km:number;half:boolean;finished:boolean;side:number;lastDelta:number};
export const quiet=():Spoken=>({km:0,half:false,finished:false,side:0,lastDelta:-300});
export function voiceCues(prev:Spoken,distance:number,elapsed:number,plan?:{distanceM:number;seconds:number}){
 const next={...prev},words:string[]=[];const km=Math.floor(distance/1000);
 if(km>next.km&&elapsed>0){next.km=km;const s=Math.round(elapsed/(distance/1000));words.push(tr('Дистанция ')+km+tr(' км. Средний темп ')+Math.floor(s/60)+tr(' мин ')+s%60+tr(' сек на километр.'))}
 if(plan&&plan.distanceM>0&&elapsed>0){if(distance>=plan.distanceM&&!next.finished){next.finished=true;next.half=true;words.push(tr('Целевая дистанция пройдена.'))}else if(!next.half&&distance>=plan.distanceM/2){next.half=true;words.push(tr('Половина дистанции пройдена.'))}
 const delta=elapsed-plan.seconds*Math.min(1,distance/plan.distanceM),side=delta>20?1:delta< -20?-1:0;if(!next.finished&&distance>=100&&side&&side!==next.side&&elapsed-next.lastDelta>=90){words.push((side>0?tr('Отставание от плана '):tr('Опережение плана '))+Math.round(Math.abs(delta))+tr(' сек.'));next.lastDelta=elapsed;next.side=side}else if(!side)next.side=0}
 return {next,text:words.join(' ')};
}
