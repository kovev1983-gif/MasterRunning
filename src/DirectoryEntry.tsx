import { tr } from './domain/i18n.ts';
import {useState} from 'react';
import {useApp} from './store';
import type {EntryDirectory} from './domain/types';

export function DirectoryEntry({directories,locked,submit}:{directories:EntryDirectory[];locked?:boolean;submit:(group:string,option:string)=>Promise<void>}){
 const {state,account}=useApp();
 const [group,setGroup]=useState(''),[choice,setChoice]=useState('');
 const binding=directories.find(d=>d.groupId===group)??directories[0];
 if(locked)return <p>{tr('Состав команд зафиксирован на старте.')}</p>;
 if(!binding)return <p>{tr('Чтобы выбрать сторону, вступи в одну из участвующих групп.')}</p>;
 const selected=binding.options.find(o=>o.id===(choice||binding.selected));
 return <div className="form-stack">
   {directories.length>1&&<label className="field"><span>{tr('Выступаю за группу')}</span><select value={binding.groupId} onChange={e=>{setGroup(e.target.value);setChoice('')}}>{directories.map(d=><option key={d.groupId} value={d.groupId}>{state.groups.find(g=>g.id===d.groupId)?.name??d.groupId}</option>)}</select></label>}
   <fieldset className="entry-sides"><legend>{tr('Моя сторона')}</legend>{binding.options.map(o=><button type="button" key={o.id} aria-pressed={selected?.id===o.id} onClick={()=>setChoice(o.id)}>{o.label}</button>)}</fieldset>
   <small>{tr('Выбор сохранится в твоём профиле этой группы.')}</small>
   <button className="button button-primary" disabled={!selected||account?.saving} onClick={()=>{if(selected)void submit(binding.groupId,selected.id)}}>{selected?tr('Вступить за «')+selected.label+'»':tr('Выбери сторону')}</button>
 </div>;
}
