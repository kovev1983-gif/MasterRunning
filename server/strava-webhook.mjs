import { createHmac,timingSafeEqual } from 'node:crypto';
import { requireValue } from './validation.mjs';
import {upstream,ok} from './wearables.mjs';

const subscriptions='https://www.strava.com/api/v3/push_subscriptions';
// An unauthenticated athlete request normally returns 401. A generic 403 alone is inconclusive.
export function stravaReachability(fetcher=fetch) {
  let region=false,last=0,checking=false;
  async function check() {
    if(checking||Date.now()-last<3600000)return;checking=true;
    try{
      const r=await upstream(fetcher,'https://www.strava.com/api/v3/athlete',{headers:{accept:'application/json'}},65536);
      if(r.status===403&&/block access from your country/i.test(r.raw)){region=true;last=Date.now()}
      else if(r.status===401||r.ok){region=false;last=Date.now()}
      else last=Date.now()-3300000;
    }catch{last=Date.now()-3300000}finally{checking=false}
  }
  return {check,blocked:()=>region};
}
export function stravaId(v) {
  if(typeof v==='number'&&!Number.isSafeInteger(v))return null;
  return (typeof v==='string'||typeof v==='number')&&/^[1-9]\d{0,18}$/.test(String(v))?String(v):null;
}
const equal=(value,expected)=>typeof value==='string'&&Buffer.byteLength(value)===Buffer.byteLength(expected)&&timingSafeEqual(Buffer.from(value),Buffer.from(expected));
export function stravaHooks(db,base,key,config,fetcher) {
  const enabled=!!(key&&config.id&&config.secret);
  const digest=(purpose)=>createHmac('sha256',key).update(['strava-push-v1',base.href,config.id,purpose].join('|')).digest('base64url');
  const pathKey=enabled?digest('callback'):null,verify=enabled?digest('verify'):null;
  const callback=enabled?new URL('api/sync/strava/webhook/'+pathKey,base).href:null;
  const guard=(path)=>requireValue(enabled&&equal(path,pathKey),'Страница не найдена',404);
  function challenge(path,q) {
    guard(path);const value=q.get('hub.challenge');
    requireValue(q.get('hub.mode')==='subscribe'&&equal(q.get('hub.verify_token'),verify)&&value&&value.length<=256,'Не удалось подтвердить подписку',403);
    return {'hub.challenge':value};
  }
  async function ensure() {
    if(!enabled)return;
    const claimed=await db.query(`INSERT INTO strava_push_apps(client_id,check_after) VALUES ($1,now()+interval '15 minutes')
      ON CONFLICT(client_id) DO UPDATE SET check_after=excluded.check_after WHERE strava_push_apps.check_after<=now() RETURNING client_id`,[config.id]);
    if(!claimed.rows.length)return;
    await db.query("DELETE FROM strava_push_receipts WHERE received_at<now()-interval '2 days'");
    const params={client_id:config.id,client_secret:config.secret};
    const url=new URL(subscriptions);url.search=new URLSearchParams(params).toString();
    const list=ok(await upstream(fetcher,url.href,{},65536));
    requireValue(Array.isArray(list),'Не удалось проверить подписку Strava',502);
    let sub=list.find(s=>s.callback_url===callback);
    if(!sub){
      await db.query('UPDATE strava_push_apps SET subscription_id=NULL WHERE client_id=$1',[config.id]);
      // An app can have only one subscription. Never replace a callback belonging to another installation.
      if(!list.length)sub=ok(await upstream(fetcher,subscriptions,{method:'POST',body:new URLSearchParams({...params,callback_url:callback,verify_token:verify})},65536));
    }
    const id=stravaId(sub?.id);
    await db.query(`UPDATE strava_push_apps SET subscription_id=$2,check_after=now()+CASE WHEN $2::text IS NULL THEN interval '1 hour' ELSE interval '1 day' END WHERE client_id=$1`,[config.id,id]);
  }
  async function receive(path,event) {
    guard(path);
    const sub=stravaId(event.subscription_id),athlete=stravaId(event.owner_id),object=stravaId(event.object_id);
    const time=event.event_time;
    requireValue(sub&&athlete&&object&&Number.isSafeInteger(time)&&time>0&&time<Date.now()/1000+300,'Некорректное уведомление Strava');
    await db.transaction(async tx=>{
      requireValue((await tx.query('SELECT 1 FROM strava_push_apps WHERE client_id=$1 AND subscription_id=$2',[config.id,sub])).rows.length,'Подписка недоступна',403);
      const rows=(await tx.query(`SELECT owner_id FROM sync_links WHERE provider='strava' AND strava_athlete=$1
        AND floor(extract(epoch from updated_at))<=$2 ORDER BY owner_id FOR UPDATE`,[athlete,time])).rows;
      if(!rows.length)return;
      const fingerprint=digest(JSON.stringify([sub,athlete,object,time,event.object_type,event.aspect_type,
        ...['type','private','title','authorized'].map(k=>event.updates?.[k]??null)]));
      if(!(await tx.query('INSERT INTO strava_push_receipts(delivery_hash) VALUES($1) ON CONFLICT DO NOTHING RETURNING 1',[fingerprint])).rows.length)return;
      const owners=rows.map(r=>r.owner_id);
      if(event.object_type==='athlete'&&event.aspect_type==='update'&&object===athlete&&String(event.updates?.authorized)==='false'){
        await tx.query("DELETE FROM sync_links WHERE provider='strava' AND owner_id=ANY($1::text[])",[owners]);return;
      }
      if(event.object_type!=='activity'||!['create','update','delete'].includes(event.aspect_type))return;
      if(event.aspect_type==='delete'||(event.aspect_type==='update'&&(event.updates?.private!==undefined||event.updates?.type!==undefined))){
        await tx.query("DELETE FROM private_service_runs WHERE provider='strava' AND source_id=$2 AND owner_id=ANY($1::text[])",[owners,object]);
      }
      // Coalesce deliveries, and invalidate an older pull that might otherwise restore a withdrawn route.
      await tx.query(`UPDATE sync_links SET strava_revision=strava_revision+1,
        next_sync=CASE WHEN auto_sync THEN LEAST(COALESCE(next_sync,now()),GREATEST(now(),last_pull+interval '31 seconds')) END
        WHERE provider='strava' AND owner_id=ANY($1::text[])`,[owners]);
    });
    return {ok:true};
  }
  return {guard,challenge,receive,ensure};
}
