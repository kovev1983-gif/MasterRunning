import { tr } from './domain/i18n.ts';
import {CalendarDays, MessageCircle, Plus, Settings} from 'lucide-react';
import {Logo} from './components';
import {displayDate, numberRu} from './domain/analytics';

type HeaderProps = {
  metres?: number;
  today?: string;
  home?: () => void;
  addTraining?: () => void;
  chat?: () => void;
  chatActive?: boolean;
  calendar?: () => void;
  calendarActive?: boolean;
  settings?: () => void;
};

export default function MainHeader({metres, today, home, addTraining, chat, chatActive, calendar, calendarActive, settings}: HeaderProps) {
  const mark = <Logo small/>;
  const gear = <><Settings size={19} aria-hidden="true"/><span>{tr('Настройки')}</span></>;
  const addProps = {className:'toolbar-action toolbar-add', 'aria-label':tr('Добавить тренировку'), title:tr('Добавить тренировку')};
  const chatProps = {className:'toolbar-action toolbar-chat', 'aria-label':tr('Чат группы'), title:tr('Чат группы'), 'aria-current':chatActive ? 'page' as const : undefined};
  const calendarProps = {className:'toolbar-action toolbar-calendar', 'aria-label':tr('Мой календарь'), title:tr('Мой календарь'), 'aria-current':calendarActive ? 'page' as const : undefined};
  return <header className="app-toolbar fixed-brand-bar">
    {home ? <button type="button" className="fixed-brand" onClick={home} aria-label={tr('MasterRunning — на главную')}>{mark}</button>
      : <a className="fixed-brand" href="/" aria-label={tr('MasterRunning — на главную')}>{mark}</a>}
    <div className="monthly-km" title={today ? tr('Твои пробежки · ')+displayDate(today,{month:'long',year:'numeric'}) : tr('Дистанция доступна после входа')}>
      {metres != null ? <><strong>{numberRu(metres/1000,metres>0&&metres<100?3:2)}{tr(' км')}</strong><small>{tr('за месяц')}</small></>
        : <a href="/">{tr('Войти ')}<small>{tr('для статистики')}</small></a>}
    </div>
    <div role="group" aria-label={tr('Быстрые действия')} className="toolbar-actions">
      {addTraining ? <button type="button" {...addProps} onClick={addTraining}><Plus aria-hidden="true" size={21}/></button>
        : <a {...addProps} href="/?view=trainings&action=add-training"><Plus aria-hidden="true" size={21}/></a>}
      {chat ? <button type="button" {...chatProps} onClick={chat}><MessageCircle aria-hidden="true" size={20}/></button>
        : <a {...chatProps} href="/?view=groups&action=chat"><MessageCircle aria-hidden="true" size={20}/></a>}
      {calendar ? <button type="button" {...calendarProps} onClick={calendar}><CalendarDays aria-hidden="true" size={19}/></button>
        : <a {...calendarProps} href="/?view=calendar"><CalendarDays aria-hidden="true" size={19}/></a>}
      {settings ? <button className="fixed-settings" type="button" onClick={settings} aria-label={tr('Настройки')}>{gear}</button>
        : <a href="/?view=profile" className="fixed-settings" aria-label={tr('Настройки')}>{gear}</a>}
    </div>
  </header>;
}
