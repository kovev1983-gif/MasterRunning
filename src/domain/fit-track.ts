import {validPoint} from './tracks.ts';
import type {Point} from './tracks.ts';

type Sample={t:number;p:Point};
type Definition={number:number;length:number;little:boolean;time:number;timeSize:number;lat:number;lon:number};

// The strict FIT reader has already validated this file. For long activities scan only
// the three GPS fields, so other sensor records never accumulate in mobile or server memory.
export function longFitTrack(wire:Uint8Array):Sample[] {
  const view=new DataView(wire.buffer,wire.byteOffset,wire.byteLength);
  const definitions:Definition[]=[];
  let pos=wire[0], timestamp:number|undefined;
  const end=pos+view.getUint32(4,true);
  let points:Sample[]=[],count=0,stride=1,last:Sample|undefined;
  while (pos<end) {
    const header=wire[pos++];
    const compressed=(header&128)!==0;
    const slot=compressed ? (header>>5)&3 : header&15;
    if (!compressed && (header&64)!==0) {
      pos++; // Reserved byte before architecture.
      const little=wire[pos++]===0;
      const number=view.getUint16(pos,little);
      pos+=2;
      const fields=wire[pos++];
      const d:Definition={number,little,length:0,time:-1,timeSize:0,lat:-1,lon:-1};
      for (let i=0;i<fields;i++) {
        const field=wire[pos++],length=wire[pos++],type=wire[pos++]&31;
        if(field===253) {
          d.timeSize=length;
          if(length===4 && type===6) d.time=d.length;
        }
        if(number===20 && length===4 && type===5) {
          if(field===0)d.lat=d.length;
          if(field===1)d.lon=d.length;
        }
        d.length+=length;
      }
      if ((header&32)!==0) {
        const fields=wire[pos++];
        for(let i=0;i<fields;i++) { d.length+=wire[pos+1];pos+=3; }
      }
      definitions[slot]=d;
      continue;
    }
    const d=definitions[slot];
    if (compressed && timestamp!==undefined) {
      const next=Math.floor(timestamp/32)*32+(header&31);
      timestamp=next<timestamp?next+32:next;
    } else if (!compressed && d.time>=0) {
      const value=view.getUint32(pos+d.time,d.little);
      timestamp=value===0xffffffff?undefined:value;
    }
    if (d.number===20 && (compressed||d.time>=0) && timestamp!==undefined && d.lat>=0 && d.lon>=0) {
      const read=(offset:number)=>view.getInt32(pos+offset-(compressed&&d.time>=0&&d.time<offset?d.timeSize:0),d.little);
      const lat=read(d.lat),lon=read(d.lon);
      if(lat!==0x7fffffff && lon!==0x7fffffff) {
        const p:Point=[lat*180/2**31,lon*180/2**31];
        if(validPoint(p)) {
          last={t:timestamp,p};
          if(count++%stride===0)points.push(last);
          if(points.length>=4096){points=points.filter((_,i)=>i%2===0);stride*=2;}
        }
      }
    }
    pos+=d.length-(compressed?d.timeSize:0);
  }
  if(last && points.at(-1)!==last)points.push(last);
  return points;
}
