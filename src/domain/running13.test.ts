import test from 'node:test';
import assert from 'node:assert/strict';
import {pathLength,planDays,workload,matchSegment,voiceCues,quiet,type TimedPoint} from './run-tools.ts';
import {heatCells,heatGradient,heatInk,heatStops,heatStrokes,maxHeatRuns,type Pixel} from './heat.ts';
import {participations} from './participation.ts';
import type {AppState} from './types.ts';
import type {Race} from './race-calendar.ts';
test('workload compares the last seven full calendar dates against the inclusive 28-day baseline',()=>{
 const r=(date:string,distanceM:number)=>({date,distanceM}),w=workload([r('2026-11-09',3000),r('2026-11-23',5000),r('2026-11-29',2000),r('2026-11-30',4000),r('2026-12-06',6000),r('2026-12-07',9999)],'2026-12-06');
 assert.deepEqual([w.last,w.avg,w.ratio],[10000,5000,2]);assert.match(w.label,/выше/);
 assert.equal(workload([r('2026-12-06',5000)],'2026-12-06').ratio,null);assert.equal(workload([r('2026-11-09',2000)],'2026-12-06').ratio,0);
});
test('training plans span 4, 6 and 8 weeks with rest days and unique completion indexes',()=>{
 for(const [key,n] of [['return',4],['five',6],['ten',8]] as const){const days=planDays(key,'2026-12-30');assert.equal(days.length,n*3);assert.equal(new Set(days.map(x=>x.index)).size,n*3);assert.deepEqual(days.slice(0,4).map(x=>x.date),['2026-12-30','2027-01-01','2027-01-04','2027-01-06']);assert.equal(days.at(-1)!.week,n)}
});
test('GPS segment takes time between gates, disallows reverse, gaps, teleporting and an off-route shortcut',()=>{
 const line:[[number,number],[number,number]]=[[55,37],[55.003,37]],gps:TimedPoint[]=Array.from({length:9},(_,i)=>[54.9995+i*.0005,37,i*15]);assert.ok(pathLength(line)>330);assert.equal(matchSegment(line,gps),90);
 assert.equal(matchSegment([...line].reverse(),gps),null);assert.equal(matchSegment(line,gps.map(([a,b,t])=>[a,b,t+(t>60?100:0)])),null);assert.equal(matchSegment(line,gps.map(([a,b,t])=>[a,b,t/10])),null);assert.equal(matchSegment([[55,37],[55.0015,37.004],[55.003,37]],gps),null)
});
test('voice cues announce elapsed pace and target milestones once with cooldown on deviation',()=>{
 const p={distanceM:2000,seconds:600},a=voiceCues(quiet(),1050,350,p);assert.match(a.text,/1 км/);assert.match(a.text,/темп/);assert.match(a.text,/Половина/);assert.match(a.text,/Отставание/);assert.equal(voiceCues(a.next,1060,352,p).text,'');const b=voiceCues(a.next,2001,650,p);assert.match(b.text,/Целевая дистанция/);assert.equal(voiceCues(b.next,2005,654,p).text,'');assert.doesNotMatch(voiceCues(quiet(),1100,400).text,/плана|Половина/);
});
test('heatmap counts workouts once per pixel cell, clips offscreen sections and leaves gaps unconnected',()=>{
 const c=heatCells([[[[1,1],[15,1],[1,1]],[[65,1],[78,1]]],[[[-1e8,2],[15,2]]]],100,80);assert.equal(c.get('0,0'),2);assert.equal(c.get('4,0'),1);assert.equal(c.has('2,0'),false);assert.ok(c.size<8)
});
test('heat increases from yellow to vivid red at each count and the legend uses the same stops',()=>{
 const low=heatInk(1),high=heatInk(maxHeatRuns);
 assert.ok(low.rgb[0]===255&&low.rgb[1]>210&&low.rgb[2]<50);
 assert.ok(high.rgb[0]===255&&high.rgb[1]<20&&high.rgb[2]<30&&high.opacity>.95);
 for(let n=2;n<=maxHeatRuns;n++){assert.ok(heatInk(n).rgb[1]<heatInk(n-1).rgb[1]);assert.ok(heatInk(n).opacity>heatInk(n-1).opacity)}
 assert.deepEqual(heatInk(10000),high);
 for(const stop of heatStops)assert.ok(heatGradient.includes('rgb('+heatInk(stop.runs).rgb.join(',')+')'));
});
test('thin heat strokes follow original GPS segments and still count distinct runs per cell',()=>{
 const tracks:Pixel[][][]=[
   [[[1,2],[30,20],[1,2]],[[61,29],[72,29]]],
   [[[1,2],[16,11]]],
 ];
 const strokes:{runs:number;from:Pixel;to:Pixel}[]=[];
 heatStrokes(tracks,80,50,8,[0,0],(runs,x0,y0,x1,y1)=>strokes.push({runs,from:[x0,y0],to:[x1,y1]}));
 assert.ok(strokes.length>4);
 assert.ok(strokes.some(s=>s.runs===2)&&strokes.some(s=>s.runs===1));
 for(const s of strokes){
  assert.ok(s.runs<=2);
  assert.ok(Math.abs(s.to[0]-s.from[0])<=8.000001);
  assert.ok(Math.abs(s.to[1]-s.from[1])<=8.000001);
  assert.ok(s.from[0]<=30&&s.to[0]<=30||s.from[0]>=61&&s.to[0]>=61);
 }
 const first=strokes[0];assert.deepEqual(first.from,[1,2]);
 assert.ok(Math.abs((first.to[1]-2)/(first.to[0]-1)-18/29)<1e-9);
});
test('the same diagonal covers the same world cells with dense GPS, return laps and a panned viewport',()=>{
 const sparse:Pixel[]=[[1,2],[161,79]];
 const dense:Pixel[]=Array.from({length:33},(_,i)=>[1+160*i/32,2+77*i/32]);
 const one=heatCells([[sparse]],180,100,10),laps=heatCells([[dense,[...dense].reverse()]],180,100,10);
 assert.deepEqual(laps,one);assert.equal([...one.values()].every(v=>v===1),true);
 const pan=heatCells([[sparse],[dense]],70,50,10,[40,10]);
 for(const [key,n] of one){const [x,y]=key.split(',').map(Number);if(x>=4&&x<=10&&y>=1&&y<=5)assert.equal(pan.get(key),n+1)}
});
test('board includes only current participations across groups, orders active first and ignores past, rejected and cancelled',()=>{
 const today='2026-12-06',base={start:'2026-12-01',end:'2026-12-31',scope:'intra',memberSnapshots:{},enrolled:true},ev={date:today,status:'upcoming',participantIds:['me']};const s={competitions:[{...base,id:'one'},{...base,id:'public',enrolled:false},{...base,id:'two',start:'2027-01-01',end:'2027-01-10'},{...base,id:'old',end:'2026-11-01'},{...base,id:'cancel',cancelled:true}],events:[{...ev,id:'own'},{...ev,id:'not-mine',participantIds:['peer']},{...ev,id:'done',status:'finished'}]} as unknown as AppState;const races=[{id:'calendar',day:'2026-12-08'},{id:'past',day:'2026-12-01'}] as Race[];assert.deepEqual(participations(s,'me',today,races).map(x=>x.key),['c-one','e-own','r-calendar','c-two']);assert.equal(participations({competitions:[],events:[]},'me',today).length,0);
});
