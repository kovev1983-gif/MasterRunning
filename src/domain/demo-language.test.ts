import assert from 'node:assert/strict';
import test from 'node:test';
import { createSeed, localizeDemo } from '../data/seed.ts';
import { translateEnglish } from './i18n.ts';

test('only known sample fields are switched when a local demo changes language',()=>{
  const today='2026-12-12';
  const sample=createSeed(today,translateEnglish);
  assert.equal(sample.competitions[0].title,'East vs West');
  sample.users[0].name='My custom name';
  sample.messages[0].body='East vs West';
  sample.competitions.push({...sample.competitions[0],id:'custom'});
  const ru=localizeDemo(sample,today);
  assert.equal(ru.competitions[0].title,'Восток — Запад');
  assert.equal(ru.competitions.at(-1)?.title,'East vs West');
  assert.equal(ru.users[0].name,'My custom name');
  assert.equal(ru.messages[0].body,'East vs West');
  assert.equal(ru.users[1].team,sample.users[1].team);
  assert.equal(sample.competitions[0].title,'East vs West');
});
