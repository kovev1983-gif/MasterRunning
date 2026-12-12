import {requireValue,recordId,string} from './validation.mjs';
import {requireAdmin} from './competitions.mjs';
const one=async(db,q,p)=>(await db.query(q,p)).rows[0];
export function memberPlatform(ua=''){
 if(/Virgin42\//i.test(ua))return 'android-app';
 if(/Android/i.test(ua))return 'android-web';
 if(/iPhone|iPod|iPad/i.test(ua))return 'ios-web';
 return ua?'web':'unknown';
}
export async function joinLog(tx,gid,actor,action,via,platform='unknown',subject=null){
 await tx.query('INSERT INTO group_join_history(group_id,actor_id,subject_id,action,via,platform) VALUES($1,$2,$3,$4,$5,$6)',[gid,actor,subject,action,via,platform]);
}
export async function enterGroup(tx,user,{id,code,registration=false},platform='unknown'){
 const g=code?await one(tx,'SELECT id,approve_join FROM running_groups WHERE invite_code=$1 FOR UPDATE',[string(code,96,'Проверь ссылку')]):
   await one(tx,'SELECT id,approve_join FROM running_groups WHERE id=$1 AND NOT private FOR UPDATE',[recordId(id)]);
 if(registration&&!g)return;
 requireValue(g,'Группа недоступна или ссылка заменена',404);
 requireValue(!await one(tx,'SELECT 1 FROM group_exclusions WHERE group_id=$1 AND user_id=$2',[g.id,user]),'Владелец закрыл тебе доступ к группе',403);
 if(await one(tx,'SELECT 1 FROM memberships WHERE group_id=$1 AND user_id=$2',[g.id,user]))return;
 const via=registration?'registration':code?'link':'catalog';
 if(g.approve_join){
   const prev=await one(tx,"SELECT state,decided_at>now()-interval '24 hours' AS recent FROM group_join_requests WHERE group_id=$1 AND user_id=$2",[g.id,user]);
   if(prev?.state==='pending')return;
   requireValue(!(prev?.state==='declined'&&prev.recent),'Заявка отклонена. Новую можно отправить через сутки.',429);
   await tx.query("INSERT INTO group_join_requests(group_id,user_id,platform,via) VALUES($1,$2,$3,$4) ON CONFLICT(group_id,user_id) DO UPDATE SET state='pending',platform=EXCLUDED.platform,via=EXCLUDED.via,requested_at=now(),decided_at=NULL",[g.id,user,platform,via]);
   await joinLog(tx,g.id,user,'requested',via,platform);return;
 }
 await tx.query('INSERT INTO memberships(group_id,user_id) VALUES($1,$2)',[g.id,user]);
 await tx.query('DELETE FROM group_join_requests WHERE group_id=$1 AND user_id=$2',[g.id,user]);
 await joinLog(tx,g.id,user,'joined',via,platform);
}
export async function controlAccess(tx,actor,c,platform){
 const gid=recordId(c.groupId);
 const g=await one(tx,'SELECT id,name,approve_join FROM running_groups WHERE id=$1 FOR UPDATE',[gid]);requireValue(g,'Группа не найдена',404);
 if(c.type==='group.request.cancel'){
  const r=await tx.query("DELETE FROM group_join_requests WHERE group_id=$1 AND user_id=$2 AND state='pending' RETURNING id",[gid,actor]);if(r.rows.length)await joinLog(tx,gid,actor,'withdrawn','request',platform);return;
 }
 await requireAdmin(tx,actor,gid);
 if(c.type==='group.approval'){
   requireValue(typeof c.enabled==='boolean','Выбери режим вступления');
   if(g.approve_join!==c.enabled){await tx.query('UPDATE running_groups SET approve_join=$2 WHERE id=$1',[gid,c.enabled]);await joinLog(tx,gid,actor,c.enabled?'approval_on':'approval_off','settings',platform);}return;
 }
 requireValue(typeof c.approve==='boolean','Укажи решение');const who=recordId(c.userId);
 const r=await one(tx,"SELECT via,platform FROM group_join_requests WHERE group_id=$1 AND user_id=$2 AND state='pending' FOR UPDATE",[gid,who]);requireValue(r,'Заявка уже разобрана',409);
 if(c.approve){
   requireValue(!await one(tx,'SELECT 1 FROM group_exclusions WHERE group_id=$1 AND user_id=$2',[gid,who]),'Владелец закрыл доступ этому участнику',403);
   await tx.query('INSERT INTO memberships(group_id,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[gid,who]);await tx.query('DELETE FROM group_join_requests WHERE group_id=$1 AND user_id=$2',[gid,who]);
   await joinLog(tx,gid,who,'joined',r.via,r.platform);
 }else await tx.query("UPDATE group_join_requests SET state='declined',decided_at=now() WHERE group_id=$1 AND user_id=$2",[gid,who]);
 await joinLog(tx,gid,actor,c.approve?'approved':'declined','review',platform,who);
 await tx.query("INSERT INTO notices(owner_id,kind,title,body,group_id) VALUES($1,'group',$2,$3,$4)",[who,c.approve?'Ты в группе':'Заявка отклонена',g.name,gid]);
}
export async function ownRequests(db,owner){return (await db.query("SELECT r.group_id AS id,g.name FROM group_join_requests r JOIN running_groups g ON g.id=r.group_id WHERE r.user_id=$1 AND r.state='pending' ORDER BY r.requested_at DESC",[owner])).rows;}
export async function groupInbox(db,actor,gid,params=new URLSearchParams()){
 gid=recordId(gid);await requireAdmin(db,actor,gid);
 const cursor=k=>{const v=params.get(k);requireValue(v==null||/^[1-9][0-9]{0,15}$/.test(v),'Проверь страницу');return v;};
 const requests=(await db.query("SELECT r.id::text,r.user_id AS \"userId\",a.name,r.requested_at AS at FROM group_join_requests r JOIN accounts a ON a.id=r.user_id WHERE r.group_id=$1 AND r.state='pending' AND ($2::bigint IS NULL OR r.id<$2) ORDER BY r.id DESC LIMIT 21",[gid,cursor('requests')])).rows;
 const events=(await db.query("SELECT h.id::text,h.action,h.platform,h.via,h.at,a.name AS actor,s.name AS subject FROM group_join_history h LEFT JOIN accounts a ON a.id=h.actor_id LEFT JOIN accounts s ON s.id=h.subject_id WHERE h.group_id=$1 AND ($2::bigint IS NULL OR h.id<$2) ORDER BY h.id DESC LIMIT 21",[gid,cursor('history')])).rows;
 const page=rows=>({items:rows.slice(0,20),next:rows.length>20?rows[19].id:null});return {requests:page(requests),history:page(events)};
}
