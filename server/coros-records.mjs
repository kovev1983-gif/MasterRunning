import {HttpError} from './validation.mjs';
const empty=t=>/\b0 (?:matching )?(?:records|activities)|no (?:matching |running |completed )?(?:records|activities|workouts)|暂无|未找到/i.test(t);
export function corosSummaries(result){
 const blobs=[];for(const c of result.content??[]){if(c.type!=='text'||typeof c.text!=='string')continue;let text=c.text.trim();for(let j=0;j<2&&text.startsWith('"');j++){try{const v=JSON.parse(text);if(typeof v!=='string')break;text=v.trim()}catch{break}}blobs.push(text)}
 const raw=blobs.join('\n');if(empty(raw)&&!/\bLabelId\s*:/i.test(raw))return [];
 const rows=[],seen=new Set();let recognized=0;
 for(const block of raw.split(/(?:^|\n)\s*\d+[.)]\s+(?=\S)/u).slice(1)){
 const label=/\blabelId\s*[:=]\s*([0-9]{1,24})\b/i.exec(block)?.[1],sport=Number(/\bsportType\s*[:=]\s*(\d{2,5})\b/i.exec(block)?.[1]);if(!label||!Number.isInteger(sport))continue;
 if(![100,101,102,103].includes(sport)){recognized++;continue}
 const start=Number(/\bstartTimestamp\s*[:=]\s*(\d{9,13})/i.exec(block)?.[1]);
 const sec=start>1e12?Math.floor(start/1000):start,dist=/\bDistance\s*:\s*(\d+(?:[.,]\d+)?)\s*(km|m|mi)\b/i.exec(block),clock=/\bDuration\s*:\s*(\d+(?::\d{2}){1,2})\b/i.exec(block)?.[1],duration=clock?.split(':').reduce((n,x)=>n*60+Number(x),0)??null;
 if(!Number.isSafeInteger(sec)||sec<631065600||sec>Date.now()/1000+300||!dist)continue;
 const m=Math.round(Number(dist[1].replace(',','.'))*({km:1000,m:1,mi:1609.344}[dist[2].toLowerCase()]));if(!Number.isSafeInteger(m)||m>1e6||duration>172800)continue;recognized++;if(m<1||seen.has(label))continue;seen.add(label);rows.push({vendor:'coros',corosLabel:label,sportType:sport,start:sec,distanceM:m,durationSec:duration||null});
 }
 if(!recognized)throw new HttpError(502,'COROS прислал список без точного времени и дистанции. Проверь выбранную дату или открой FIT вручную.');return rows.slice(0,50)
}
