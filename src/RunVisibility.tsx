import { tr } from './domain/i18n.ts';
import {useApp} from './store';
export type RunAudience='all'|'group'|'private';
export function RunVisibility({value,change}:{value:RunAudience;change:(v:RunAudience)=>void}){
 const {state}=useApp();
 return <label className="field"><span>{tr('Кто увидит пробежку на карте')}</span><select aria-label={tr('Видимость пробежки')} value={value} onChange={e=>change(e.target.value as RunAudience)}><option value="all">{tr('Все пользователи MasterRunning')}</option><option value="group">{tr('Только мои группы')}</option><option value="private">{tr('Только я')}</option></select><small>{state.hideMapRuns?tr('В профиле скрыты все пробежки. Этот выбор вступит в силу, когда ты отключишь скрытие.'):tr('При наличии GPS будут видны маршрут и точка старта.')}</small></label>
}
