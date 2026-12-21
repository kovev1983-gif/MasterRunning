import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID as uuid } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { openDatabase } from './database.mjs';
import { clubFeed, reactToRun, saveClubRunPhoto, clubRunPhoto } from './club-feed.mjs';
import { createLeague, changeLeagueEnrollment, leagueDetails, listLeagues, finalizeLeagues } from './leagues.mjs';
import { todayInMoscow } from '../src/domain/analytics.ts';
import { leagueMonth, followingLeagueMonth } from '../src/domain/league.ts';

const day=todayInMoscow(), month=leagueMonth(day), next=followingLeagueMonth(month);
const empty=new URLSearchParams();
async function setup(t) {
  const db=await openDatabase();t.after(()=>db.close());
  async function runner(name) {
    const id=uuid();await db.query('INSERT INTO accounts(id,login,login_key,email,email_key,password_hash,name) VALUES($1,$1,$1,$1,$1,$1,$2)',[id,name]);return id;
  }
  async function group(owner,name,privateGroup=false) {
    const id=uuid();await db.query('INSERT INTO running_groups(id,name,owner_id,invite_code,private) VALUES($1,$2,$3,$4,$5)',[id,name,owner,uuid(),privateGroup]);
    await db.query('INSERT INTO memberships(group_id,user_id,is_admin) VALUES($1,$2,true)',[id,owner]);return id;
  }
  async function member(group,user) {await db.query('INSERT INTO memberships(group_id,user_id) VALUES($1,$2)',[group,user]);}
  async function run(user,distance=5000,shared=true,vendor=null,when=day) {
    const id=uuid();await db.query(`INSERT INTO trainings(id,owner_id,day,distance_m,duration_sec,note,share_route,public_route,route,import_vendor,import_start,import_distance_m)
      VALUES($1,$2,$3,$4::integer,1800,'Personal note',$5,$5,$6::jsonb,$7,CASE WHEN $7::text IS NOT NULL THEN 100 END,CASE WHEN $7::text IS NOT NULL THEN $4::integer END)`,
      [id,user,when,distance,shared,JSON.stringify([[[41.01,28.98],[41.025,29.01]]]),vendor]);return id;
  }
  return {db,runner,group,member,run};
}

test('club feed respects per-run and profile privacy, isolates reactions, accepts stickers and pages without duplicates',async t=>{
  const {db,runner,group,member,run}=await setup(t);
  const a=await runner('Alex'),b=await runner('Bea'),x=await runner('Other');
  const g=await group(a,'East'),h=await group(b,'West');await member(g,b);await member(h,a);
  const shown=await run(b),personal=await run(b,3000,false),strava=await run(b,4200,true,'strava'),mine=await run(a),removed=await run(b);
  await db.query('UPDATE trainings SET deleted_at=now(),version=version+1 WHERE id=$1',[removed]);
  const rows=(await clubFeed(db,a,g,empty)).rows;
  assert.deepEqual(new Set(rows.map(r=>r.id)),new Set([shown,mine]));assert.equal(rows.find(r=>r.id===shown).route[0].length,2);
  assert.ok(!Object.hasOwn(rows[0],'note'));assert.ok(!rows.some(r=>[personal,strava,removed].includes(r.id)));
  await assert.rejects(clubFeed(db,x,g,empty),{status:403});
  await assert.rejects(reactToRun(db,a,g,{trainingId:personal,reaction:'fire'}),{status:404});
  await assert.rejects(reactToRun(db,x,g,{trainingId:shown,reaction:'fire'}),{status:403});
  assert.deepEqual(await reactToRun(db,a,g,{trainingId:shown,reaction:'high-five'}),{counts:{'high-five':1},mine:'high-five'});
  assert.deepEqual(await reactToRun(db,a,g,{trainingId:shown,reaction:'high-five'}),{counts:{'high-five':1},mine:'high-five'});
  assert.deepEqual((await clubFeed(db,b,g,empty)).rows.find(r=>r.id===shown).counts,{'high-five':1});
  assert.deepEqual((await clubFeed(db,a,h,empty)).rows.find(r=>r.id===shown).counts,{});
  assert.deepEqual(await reactToRun(db,a,g,{trainingId:shown,reaction:null}),{counts:{},mine:null});
  const jpg=await readFile(new URL('./fixtures/sport-badge.jpg',import.meta.url));
  const photo='data:image/jpeg;base64,'+jpg.toString('base64');
  await assert.rejects(saveClubRunPhoto(db,a,g,{trainingId:shown,photo}),{status:403});
  const saved=await saveClubRunPhoto(db,b,g,{trainingId:shown,photo});
  assert.ok(saved.runPhoto.includes(shown));assert.equal((await clubFeed(db,a,g,empty)).rows.find(r=>r.id===shown).runPhoto,saved.runPhoto);
  assert.ok((await clubRunPhoto(db,a,g,shown)).length>40);
  await assert.rejects(clubRunPhoto(db,x,g,shown),{status:403});
  await db.query('UPDATE accounts SET hide_map_runs=true WHERE id=$1',[b]);
  assert.deepEqual((await clubFeed(db,a,g,empty)).rows.map(r=>r.id),[mine]);
  await assert.rejects(reactToRun(db,a,g,{trainingId:shown,reaction:'clap'}),{status:404});
  await assert.rejects(clubRunPhoto(db,a,g,shown),{status:404});
  await db.query('UPDATE accounts SET hide_map_runs=false WHERE id=$1',[b]);
  assert.deepEqual(await saveClubRunPhoto(db,b,g,{trainingId:shown,photo:null}),{runPhoto:null});
  await assert.rejects(clubRunPhoto(db,a,g,shown),{status:404});
  for(let i=0;i<21;i++)await run(b,1000+i);
  const p1=await clubFeed(db,a,g,empty),p2=await clubFeed(db,a,g,new URLSearchParams({after:p1.next}));
  assert.equal(p1.rows.length,20);assert.equal(p2.rows.length,3);assert.equal(new Set([...p1.rows,...p2.rows].map(r=>r.id)).size,23);
  await reactToRun(db,b,g,{trainingId:shown,reaction:'clap'});
  await db.query('DELETE FROM memberships WHERE group_id=$1 AND user_id=$2',[g,b]);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM club_run_reactions WHERE group_id=$1 AND user_id=$2',[g,b])).rows[0].n,0);
  await saveClubRunPhoto(db,a,g,{trainingId:mine,photo});await reactToRun(db,a,g,{trainingId:mine,reaction:'fire'});
  await db.query('UPDATE trainings SET deleted_at=now(),version=version+1 WHERE id=$1',[mine]);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM club_run_photos WHERE training_id=$1',[mine])).rows[0].n,0);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM club_run_reactions WHERE training_id=$1',[mine])).rows[0].n,0);
});

test('league qualification, frozen single-club rosters, immutable results, divisions and scheduled new entries',async t=>{
  const {db,runner,group,member,run}=await setup(t);
  const a=await runner('Alex'),b=await runner('Bea'),c=await runner('Chris'),d=await runner('Dana'),e=await runner('Emery'),overlap=await runner('Fin');
  const g=await group(a,'East'),h=await group(b,'West'),i=await group(c,'North'),j=await group(d,'South'),k=await group(e,'City');
  await member(g,overlap);await member(h,overlap);
  const id=uuid();await createLeague(db,a,{id,groupId:g,name:'Monthly League',description:'',aggregation:'sum',divisionCount:2,private:false},day);
  await assert.rejects(changeLeagueEnrollment(db,overlap,id,{action:'join',groupId:h},day),{status:403});
  for(const [user,gid] of [[b,h],[c,i],[d,j]])await changeLeagueEnrollment(db,user,id,{action:'join',groupId:gid},day);
  const runId=await run(a,5000);await run(overlap,7000);await run(b,9000);await run(c,4000);await run(d,1000);
  await run(a,80000,true,'strava');
  const qualified=await leagueDetails(db,e,id,empty,day);
  assert.equal(qualified.teams.length,4);assert.deepEqual(qualified.teams.map(r=>r.score),[12000,9000,4000,1000]);
  assert.deepEqual(qualified.teams.map(r=>r.members),[2,1,1,1]);assert.ok(qualified.teams.every(r=>r.division===1));
  await finalizeLeagues(db,next);
  const current=await leagueDetails(db,a,id,empty,next);
  assert.equal(current.season.month,next);assert.equal(current.seasons.length,2);
  assert.deepEqual(new Map(current.teams.map(r=>[r.groupId,r.division])),new Map([[g,1],[h,1],[i,2],[j,2]]));
  await db.query('UPDATE trainings SET distance_m=60000,version=version+1 WHERE id=$1',[runId]);
  const history=await leagueDetails(db,d,id,new URLSearchParams({month}),next);
  assert.equal(history.season.finished,true);assert.equal(history.teams[0].score,12000);
  await changeLeagueEnrollment(db,e,id,{action:'join',groupId:k},next);
  assert.ok(!(await leagueDetails(db,e,id,empty,next)).teams.some(r=>r.groupId===k));
  await changeLeagueEnrollment(db,e,id,{action:'leave',groupId:k},next);
  await run(a,9000,true,null,next);await run(b,7000,true,null,next);await run(c,14000,true,null,next);await run(d,6000,true,null,next);
  // These fixture records existed before the simulated cut-off; the real clock is earlier.
  const next2=followingLeagueMonth(next);await finalizeLeagues(db,next2);
  const promoted=await leagueDetails(db,a,id,empty,next2);
  assert.equal(promoted.teams.find(r=>r.groupId===i).division,1);assert.equal(promoted.teams.find(r=>r.groupId===i).movement,1);
  assert.equal(promoted.teams.find(r=>r.groupId===h).division,2);assert.equal(promoted.teams.find(r=>r.groupId===h).movement,-1);
  assert.equal(promoted.seasons.length,3);
});

test('private league invitations reveal standings only after an administrator enrols a group; private clubs stay out of public leagues',async t=>{
  const {db,runner,group}=await setup(t);
  const a=await runner('Alex'),b=await runner('Bea'),x=await runner('Other'),g=await group(a,'Hidden club',true),h=await group(b,'Guests');
  const id=uuid();await createLeague(db,a,{id,groupId:g,name:'Invitation League',divisionCount:2,aggregation:'avg_participant',private:false},day);
  assert.equal((await listLeagues(db,b,empty,day)).length,0);
  const owner=(await leagueDetails(db,a,id,empty,day));assert.ok(owner.private);assert.ok(owner.inviteCode);
  const params=new URLSearchParams({invite:owner.inviteCode});
  assert.equal((await listLeagues(db,b,params,day))[0].canView,false);
  assert.deepEqual((await leagueDetails(db,b,id,params,day)).teams,[]);
  await assert.rejects(leagueDetails(db,x,id,empty,day),{status:404});
  await changeLeagueEnrollment(db,b,id,{action:'join',groupId:h,invite:owner.inviteCode},day);
  const guest=await leagueDetails(db,b,id,empty,day);assert.equal(guest.canView,true);assert.equal(guest.teams.length,2);assert.equal(guest.inviteCode,undefined);
  const pub=uuid();await createLeague(db,b,{id:pub,groupId:h,name:'Public',divisionCount:1,aggregation:'sum',private:false},day);
  await assert.rejects(changeLeagueEnrollment(db,a,pub,{action:'join',groupId:g},day),{status:403});
});
