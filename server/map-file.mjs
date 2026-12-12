import {stat} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
export async function serveMap(req,res,file){
 const size=(await stat(file)).size;
 const header=req.headers.range,match=header&&/^bytes=(\d+)-(\d*)$/.exec(header);
 const start=match?Number(match[1]):0,end=match&&match[2]?Math.min(Number(match[2]),size-1):size-1;
 if(header&&(!match||!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>end||start>=size)){res.writeHead(416,{'Content-Range':'bytes */'+size});return res.end()}
 res.writeHead(match?206:200,{'Accept-Ranges':'bytes','Content-Type':'application/octet-stream','Content-Length':end-start+1,'Cache-Control':'public,max-age=31536000,immutable',...(match?{'Content-Range':'bytes '+start+'-'+end+'/'+size}:{})});
 if(req.method==='HEAD')return res.end();
 const stream=createReadStream(file,{start,end});res.on('close',()=>stream.destroy());stream.on('error',()=>res.destroy());stream.pipe(res);
}
