import {todayInMoscow} from './analytics.ts';
export function winterSeason(date=todayInMoscow()){const md=date.slice(5);return md>='12-01'||md<='01-08'}
