import test from 'node:test';import assert from 'node:assert/strict';import {homeRuns} from './home-events.ts';
test('home feed includes the organizer without a club, signed-up runners, private invitations and all group events beyond the first five',()=>{
 const make=(id:string,details:object={})=>({id,status:'upcoming' as const,date:'2026-12-08',time:'09:30',participantIds:[] as string[],groupId:'',...details}) as import('./types.ts').RunEvent;
 const e=[make('solo',{authorId:'me'}),make('joined',{participantIds:['me']}),make('invite',{invitee:'me',reply:'pending'}),make('declined',{invitee:'me',reply:'declined'}),make('finished',{date:'2026-11-01',status:'finished',authorId:'me'}),...Array.from({length:8},(_,i)=>make('team'+i,{groupId:'club'})),make('foreign',{groupId:'other'})];
 assert.deepEqual(homeRuns(e,'me',['club'],'2026-12-06','mine').map(r=>r.id),['invite','joined','solo','finished']);assert.equal(homeRuns(e,'me',['club'],'2026-12-06','group').length,8);
});
