import {useEffect,useSyncExternalStore} from 'react';
import {winterSeason} from './domain/winter';
const watch=(f:()=>void)=>{const t=window.setInterval(f,60000);document.addEventListener('visibilitychange',f);return()=>{clearInterval(t);document.removeEventListener('visibilitychange',f)}};
export function useWinter(){return useSyncExternalStore(watch,winterSeasonNow,winterSeasonNow)}
const winterSeasonNow=()=>winterSeason();
export function WinterFavicon(){const winter=useWinter();useEffect(()=>{const l=document.querySelector<HTMLLinkElement>('link[rel=icon]');if(l){l.href=new URL(winter?'favicon-winter.svg':'favicon.svg',document.baseURI).href;l.type='image/svg+xml'}},[winter]);return null}
