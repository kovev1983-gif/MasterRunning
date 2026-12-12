import {registrationOpen} from './event-access.mjs';
import {enterGroup} from './group-requests.mjs';
import {recordId,requireValue} from './validation.mjs';
const one=async(tx,q,p)=>(await tx.query(q,p)).rows[0];
export async function registrationInvite(tx,owner,invite,platform='unknown'){
 if(!invite||typeof invite!=='object'||!['join','event'].includes(invite.kind)||typeof invite.code!=='string'||!/^[\w-]{10,96}$/.test(invite.code))return;
 if(invite.kind==='event')await tx.query(`INSERT INTO event_members(event_id,user_id) SELECT e.id,$2 FROM run_events e LEFT JOIN running_groups g ON g.id=e.group_id WHERE e.invite_code=$1 AND ${registrationOpen} AND e.invited_runner IS NULL AND (e.audience='all' OR (e.audience IS NULL AND g.private IS NOT TRUE) OR EXISTS(SELECT 1 FROM memberships m WHERE m.group_id=g.id AND m.user_id=$2)) ON CONFLICT DO NOTHING`,[invite.code,owner]);
 else await enterGroup(tx,owner,{code:invite.code,registration:true},platform);
}
export async function inviteToEvent(tx,owner,c){
 const id=recordId(c.id),e=await one(tx,`SELECT group_id,author_id,title,audience FROM run_events e WHERE id=$1 AND ${registrationOpen} AND invited_runner IS NULL`,[id]);requireValue(e,'Забег недоступен',404);
 requireValue(e.author_id===owner||(e.group_id&&await one(tx,'SELECT 1 FROM memberships WHERE user_id=$1 AND group_id=$2 AND is_admin',[owner,e.group_id])),'Приглашает организатор',403);
 const group=recordId(c.groupId);requireValue(await one(tx,'SELECT 1 FROM memberships WHERE user_id=$1 AND group_id=$2',[owner,group]),'Группа недоступна',403);
 if(e.audience==='group'&&group!==e.group_id)requireValue(await one(tx,'SELECT 1 FROM event_scoring_groups WHERE event_id=$1 AND group_id=$2 AND accepted_at IS NOT NULL',[id,group]),'Пригласи участников группы этого старта',403);
 const ids=c.users==null?null:c.users;requireValue(ids===null||(Array.isArray(ids)&&ids.length>0&&ids.length<=500&&ids.every(x=>typeof x==='string'&&/^[\w-]{10,85}$/.test(x))),'Выбери участников');
 await tx.query(`INSERT INTO notices(owner_id,kind,title,body,group_id,event_id)
 SELECT m.user_id,'event','Приглашение на забег',$3,$1,$2 FROM memberships m
 WHERE m.group_id=$1 AND m.user_id<>$4 AND ($5::jsonb IS NULL OR m.user_id IN(SELECT jsonb_array_elements_text($5::jsonb)))
 AND NOT EXISTS(SELECT 1 FROM event_members em WHERE em.event_id=$2 AND em.user_id=m.user_id)
 ON CONFLICT DO NOTHING`,[group,id,e.title,owner,ids===null?null:JSON.stringify(ids)]);
}
