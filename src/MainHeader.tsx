import { tr } from './domain/i18n.ts';
import {CalendarDays, MessageCircle, Plus, Settings, Wallet} from 'lucide-react';
import {Logo} from './components';
import {copyText} from './store';
import type {MouseEvent} from 'react';
import {displayDate, numberRu} from './domain/analytics';

const supportUrl = 'https://yoomoney.ru/fundraise/1M4QD2RR724.261213';

// Installed Android builds through 0.22.0 only allow a fixed set of external sites.
async function openSupport(event: MouseEvent<HTMLAnchorElement>) {
  const version = navigator.userAgent.match(/Virgin42\/0\.(\d+)\.(\d+)/);
  if (!version || +version[1] > 22 || (+version[1] === 22 && +version[2] > 0)) return;
  event.preventDefault();
  if (await copyText(supportUrl)) window.alert(tr('Ссылка на сбор скопирована. Открой её в браузере.'));
  else window.prompt(tr('Скопируй ссылку на сбор и открой её в браузере'), supportUrl);
}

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
      <a className="toolbar-action toolbar-support" href={supportUrl} target="_blank" rel="noopener noreferrer"
        title={tr('Поддержать проект · ЮMoney · ₽')} aria-label={tr('Поддержать проект · ЮMoney · ₽')} onClick={openSupport}>
        <Wallet size={19} aria-hidden="true" />
      </a>
      {settings ? <button className="fixed-settings" type="button" onClick={settings} aria-label={tr('Настройки')}>{gear}</button>
        : <a href="/?view=profile" className="fixed-settings" aria-label={tr('Настройки')}>{gear}</a>}
    </div>
  </header>;
}
