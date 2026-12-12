import test from 'node:test';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {readFile} from 'node:fs/promises';
import {makeServer} from './http.mjs';
test('each public map source download is served intact as a named attachment',async t=>{
 const app=makeServer({db:{},dist:resolve('public'),publicUrl:'http://127.0.0.1/',jwtSecret:'local-test-signing-key-map-attribution-files-only'});await new Promise((ok,fail)=>{app.once('error',fail);app.listen(0,'127.0.0.1',ok)});t.after(()=>new Promise(r=>app.close(r)));const url='http://127.0.0.1:'+app.address().port+'/';
 for(const file of ['build-start-addresses.py','build-start-reverse.py']){const res=await fetch(url+file);assert.equal(res.status,200);assert.equal(res.headers.get('content-disposition'),'attachment; filename="'+file+'"');assert.match(res.headers.get('content-type'),/^text\/plain/);assert.equal(await res.text(),await readFile(resolve('public',file),'utf8'));}
 assert.equal((await fetch(url+'other-map-tool.py')).status,404);
});
