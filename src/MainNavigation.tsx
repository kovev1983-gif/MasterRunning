import { tr } from './domain/i18n.ts';
import {useEffect,useRef} from 'react';
import {CalendarDays,Flag,Footprints,Home,Map,Sparkles,Target,Trophy,UserRound,Users} from 'lucide-react';
import type {Page} from './domain/types';

export const sections=[
  {id:'home',get title() { return tr('Главная'); },Icon:Home},
  {id:'groups',get title() { return tr('Группы'); },Icon:Users},{id:'map',get title() { return tr('Карта'); },Icon:Map},
  {id:'races',get title() { return tr('Календарь забегов'); },Icon:CalendarDays},
  {id:'competitions',get title() { return tr('Конкурсы групп'); },Icon:Trophy},
  {id:'trainings',get title() { return tr('Тренировки'); },Icon:Footprints},{id:'events',get title() { return tr('Забеги'); },Icon:Flag},
  {id:'goals',get title() { return tr('Цели'); },Icon:Target},{id:'assistant',get title() { return tr('Ассистент'); },Icon:Sparkles},
  {id:'profile',get title() { return tr('Профиль'); },Icon:UserRound}
] as const;
export function initialSection(url:URL):Page{
  if(url.searchParams.get('view')==='calendar')return 'calendar';
  if(/^\/map\/?$/.test(url.pathname))return 'map';
  return sections.find(s=>s.id===url.searchParams.get('view'))?.id??'home';
}
export function MainNavigation({page,onNavigate}:{page:Page;onNavigate?:(page:Page)=>void}){
  const nav=useRef<HTMLElement>(null);
  useEffect(()=>{
    const bar=nav.current,item=bar?.querySelector<HTMLElement>('[aria-current="page"]');
    if(!bar||!item||bar.scrollWidth<=bar.clientWidth)return;
    const a=item.getBoundingClientRect(),b=bar.getBoundingClientRect();
    if(page==='races'||page==='competitions'||a.left<b.left||a.right>b.right)bar.scrollTo({left:bar.scrollLeft+a.left-b.left-(bar.clientWidth-a.width)/2,behavior:'instant'});
  },[page]);
  return <nav className="bottom-nav" ref={nav} aria-label={tr('Основная навигация')}>{sections.map(({id,title,Icon})=>{
    const active=page===id||((page==='progress'||page==='calendar')&&id==='trainings');
    const props={'data-page':id,'aria-current':active?'page' as const:undefined,className:active?'active':undefined};
    const content=<><Icon size={21} aria-hidden="true"/><span>{title}</span></>;
    return onNavigate?<button key={id} type="button" {...props} onClick={()=>onNavigate(id)}>{content}</button>:<a key={id} {...props} href={id==='map'?'/map':id==='home'?'/':'/?view='+id}>{content}</a>;
  })}</nav>;
}
