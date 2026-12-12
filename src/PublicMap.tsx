import { tr } from './domain/i18n.ts';
import MainHeader from './MainHeader';
import {MainNavigation} from './MainNavigation';
import {useEffect,useState} from 'react';
import GeoMap from './GeoMap';
import type {GeoPoint} from './domain/types';
export default function PublicMap(){const [place,P]=useState<GeoPoint>();const theme=()=>matchMedia('(prefers-color-scheme: dark)').matches;const [dark,D]=useState(theme);useEffect(()=>{const m=matchMedia('(prefers-color-scheme: dark)'),f=()=>D(m.matches);m.addEventListener('change',f);return()=>m.removeEventListener('change',f)},[]);return <div className={'app-shell atlas-screen'+(dark?' dark':'')} data-theme={dark?'dark':'light'}><MainHeader/><main className="app-scroll public-atlas atlas-guest"><GeoMap edge label={tr('Карта регионов и мира')} value={place} onChoose={P}/><a className="guest-credit" href="/sources.html">{tr('Источники карт')}</a></main><MainNavigation page="map"/></div>}
