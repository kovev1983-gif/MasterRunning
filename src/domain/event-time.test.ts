import test from 'node:test';
import assert from 'node:assert/strict';
import {eventClock,startInstant,wallTime} from './event-time.ts';

test('venue midnight is the previous Moscow day and the device date is explicit',()=>{
 const instant=startInstant('2027-01-02','00:30','Asia/Novosibirsk')!;
 assert.deepEqual(wallTime(instant,'Europe/Moscow'),{date:'2027-01-01',time:'20:30'});
 const e={date:'2027-01-01',time:'20:30',timeZone:'Asia/Novosibirsk'};
 assert.deepEqual(eventClock(e,'Europe/Moscow'),{date:'2027-01-02',time:'00:30',label:'местное',clock:'00:30 местное',other:'20:30 · 01.01 у тебя'});
 assert.equal(eventClock(e,'Asia/Novosibirsk').other,'');
 assert.equal(eventClock({date:e.date,time:e.time},'Europe/Moscow').clock,'20:30 МСК');
});
test('nonexistent wall times are rejected and autumn overlap chooses first real instant',()=>{
 assert.equal(startInstant('2027-03-28','02:30','Europe/Berlin'),null);
 assert.equal(startInstant('2027-10-31','02:30','Europe/Berlin')?.toISOString(),'2027-10-31T00:30:00.000Z');
 assert.equal(startInstant('2027-02-31','12:00','Europe/Moscow'),null);
 assert.equal(startInstant('2027-02-01','22:00','Invalid/Zone'),null);
});
