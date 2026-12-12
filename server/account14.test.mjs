import test from 'node:test';
import assert from 'node:assert/strict';
import {openDatabase} from './database.mjs';
import {register,login,logout,sessionOwner,startPair,confirmPair,finishPair,passwordSettings,changeOwnPassword,ownerPanel,ownerRequestRecovery,resetPassword} from './auth.mjs';
import {digest} from './validation.mjs';
test('device-approved access, own password changes and the sole owner account panel',async t=>{
 const db=await openDatabase();t.after(()=>db.close());
 const who='calendar-owner',email='owner14@example.invalid',old='Own test password 14!',other='Independent password 2026';
 const first=await register(db,{login:who,email,password:old}),a=await sessionOwner(db,digest(first));
 const second=await register(db,{login:'calendar-member',email:'member14@example.invalid',password:other}),b=await sessionOwner(db,digest(second));
 await db.query('UPDATE accounts SET is_app_admin=true WHERE id=$1',[b]);
 await db.query('INSERT INTO account_panel_owner(account_id) VALUES($1)',[a]);
 const status=n=>e=>e.status===n,fromNew=()=>startPair(db,{login:email},'Android',null);
 await t.test('only the intended owner can approve and only the requesting device can finish once',async()=>{
   const p=await fromNew();assert.match(p.code,/^[A-Z2-9]{5}-[A-Z2-9]{5}$/);
   await assert.rejects(finishPair(db,p.value),status(409));
   await assert.rejects(confirmPair(db,b,digest(second),{code:p.code},false),status(404));
   assert.equal((await confirmPair(db,a,digest(first),{code:p.code},false)).device,'Android');
   await confirmPair(db,a,digest(first),{code:p.code,password:false},true);
   await assert.rejects(finishPair(db,'unrelated-device'),status(409));
   const signed=await finishPair(db,p.value);assert.equal(await sessionOwner(db,digest(signed)),a);assert.equal((await passwordSettings(db,a,digest(signed))).deviceGrant,false);
   await assert.rejects(finishPair(db,p.value),status(409));
   await assert.rejects(changeOwnPassword(db,a,digest(signed),{password:'A different password14',useDevice:true}),status(400));
 });
 await t.test('expired codes and signing out the approving device invalidate unfinished approvals',async()=>{
   const p=await fromNew();await db.query("UPDATE device_signins SET expires_at=now()-interval '1 second' WHERE request_hash=$1",[digest(p.value)]);await assert.rejects(confirmPair(db,a,digest(first),{code:p.code},false),status(404));
   const another=await login(db,{login:who,password:old}),q=await fromNew();await confirmPair(db,a,digest(another),{code:q.code,password:true},true);await logout(db,digest(another));await assert.rejects(finishPair(db,q.value),status(409));
 });
 await t.test('explicit password permission is session-bound and used once; own change revokes old sessions and keeps other accounts untouched',async()=>{
   const p=await fromNew();await confirmPair(db,a,digest(first),{code:p.code,password:true},true);
   const next=await finishPair(db,p.value),sid=digest(next);assert.equal((await passwordSettings(db,a,sid)).deviceGrant,true);
   await assert.rejects(changeOwnPassword(db,a,digest(first),{password:'Different now 2026',useDevice:true, current:'Incorrect current'}),status(403));
   const rotated=await changeOwnPassword(db,a,sid,{password:'Recovered in 2026',useDevice:true});assert.equal(await sessionOwner(db,digest(first)),null);assert.equal(await sessionOwner(db,sid),null);assert.equal(await sessionOwner(db,digest(rotated)),a);assert.equal((await passwordSettings(db,a,digest(rotated))).deviceGrant,false);
   await assert.rejects(login(db,{login:who,password:old}),status(401));await login(db,{login:who,password:'Recovered in 2026'});
   await changeOwnPassword(db,a,digest(rotated),{current:'Recovered in 2026',password:'Changed in profile 2026'});await login(db,{login:who,password:'Changed in profile 2026'});assert.equal(await sessionOwner(db,digest(second)),b);
 });
 await t.test('panel grants no password or session data, is exclusive even among administrators, and mails only the address on file',async()=>{
   const q=new URLSearchParams();await assert.rejects(ownerPanel(db,b,q,null),status(403));assert.deepEqual((await ownerPanel(db,a,q,null)).rows.map(x=>Object.keys(x).sort()),[['id','login','name'],['id','login','name']]);
   await assert.rejects(ownerRequestRecovery(db,a,{id:b},null,'https://example.invalid/'),status(503));
   let mail;const send=m=>{mail=m};await assert.rejects(ownerRequestRecovery(db,b,{id:a},send,'https://example.invalid/'),status(403));
   await ownerRequestRecovery(db,a,{id:b,email:'other@example.invalid'},send,'https://example.invalid/');assert.equal(mail.to,'member14@example.invalid');await assert.rejects(ownerRequestRecovery(db,a,{id:b},send,'https://example.invalid/'),status(429));
   const reset=new URL(mail.text.split('\n').at(-1)).hash.slice(7);await resetPassword(db,{token:reset,password:'Reset by runner 2026!'});await login(db,{login:'calendar-member',password:'Reset by runner 2026!'});
 });
});
