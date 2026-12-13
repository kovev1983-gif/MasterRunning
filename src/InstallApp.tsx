import { LocaleSelect } from './LocaleSelect';
import { RunHighlights } from './RunHighlights';
import { language, tr } from './domain/i18n.ts';
import { useState } from 'react';
import { ArrowDownToLine, ArrowUpRight, Check, Copy, Smartphone } from 'lucide-react';
import {Logo} from './components';
import {apkPath, forgetInvite, installHome, invitePath, openAndroidUrl, pasteInvitation, pendingInvite, readInvitation, rememberInvite} from './domain/install';
import type {InviteLink} from './domain/install';
export const insideAndroid = () => /Virgin42\//.test(navigator.userAgent);
const androidPhone = () => /Android/i.test(navigator.userAgent);
export const inviteLabel = {get join() { return tr('Приглашение в группу'); },get contest() { return tr('Приглашение на соревнование'); },get event() { return tr('Приглашение на забег'); }};
export function AppDownload({invite=null,compact=false}:{invite?:InviteLink|null;compact?:boolean}) {
  const [download,D]=useState(false),[copied,C]=useState(false),[manual,M]=useState(false);
  if(insideAndroid() || /Virgin42-iOS\//.test(navigator.userAgent))return null;
  const isAndroid=androidPhone(),link=invite?'https://master-running.com'+invitePath(invite):installHome;
  async function copy(){try{await navigator.clipboard.writeText(link);C(true);}catch{M(true);}}
  return <section className={'install-box'+(compact?' install-compact':'')} aria-label={tr('Приложение для Android')}>
    {!compact&&<div className="install-kicker"><Smartphone size={17} aria-hidden="true"/><strong>{invite?inviteLabel[invite.kind]:tr('Приложение MasterRunning')}</strong></div>}
    <a className="button button-primary install-download" href={apkPath} download="MasterRunning.apk" onClick={()=>{if(invite)rememberInvite(invite);D(true)}}><ArrowDownToLine size={18} aria-hidden="true"/>{tr('Скачать для Android')}</a>
    {isAndroid?<a className="install-secondary" href={openAndroidUrl(invite)} onClick={()=>{if(invite)rememberInvite(invite)}}>{invite?tr('Открыть приглашение в приложении'):tr('Открыть установленное приложение')}<ArrowUpRight size={15}/></a>:
      <button type="button" className="install-secondary" onClick={copy}>{copied?<Check size={15}/>:<Copy size={15}/>}<span aria-live="polite">{copied?tr('Ссылка скопирована'):tr('Скопировать ссылку для телефона')}</span></button>}
    {manual&&<input aria-label={tr('Ссылка для телефона')} readOnly value={link} onFocus={e=>e.target.select()}/>}
    {(download||new URLSearchParams(location.search).has('appReturn'))&&<small role="status">{invite?tr('Установи APK, вернись к этой ссылке и открой приглашение в приложении.'):tr('Открой скачанный APK на Android и подтверди установку.')}</small>}
  </section>;
}
export function InstallPage(){
  const invite=readInvitation(new URL(location.href));
  if (!invite) return <main className="auth-page welcome-page">
    <div className="welcome-layout">
      <header className="welcome-header"><Logo/><LocaleSelect/></header>
      <RunHighlights/>
      <div className="auth-card install-page">
        <h1>{tr('MasterRunning для Android')}</h1>
        <AppDownload compact/>
        <a className="install-secondary" href={'/?lang=' + language}>{tr('Продолжить в браузере')}</a>
      </div>
    </div>
  </main>;
  return <main className="auth-page"><div className="auth-card install-page"><Logo/><LocaleSelect/><h1>{tr('MasterRunning для Android')}</h1><AppDownload invite={invite}/><a className="install-secondary" href={invite?invitePath(invite):'/'}>{tr('Продолжить в браузере')}</a></div></main>;
}
export function ResumeInvite(){
 const [i,S]=useState(pendingInvite),[paste,P]=useState(false),[text,T]=useState(''),[error,E]=useState('');
 if(readInvitation(new URL(location.href)))return null;
 if(i)return <aside className="install-resume"><a className="install-secondary" href={invitePath(i)}>{inviteLabel[i.kind]}{tr(' · продолжить')}</a><button className="text-button" type="button" onClick={()=>{forgetInvite();S(null)}}>{tr('Убрать')}</button></aside>;
 if(!insideAndroid())return null;
 return <div className="install-resume"><button className="text-button" type="button" aria-expanded={paste} onClick={()=>P(!paste)}>{tr('Есть ссылка-приглашение?')}</button>{paste&&<form onSubmit={e=>{e.preventDefault();const v=pasteInvitation(text);if(!v){E(tr('Вставь ссылку на группу, забег или соревнование с master-running.com'));return}location.assign(invitePath(v))}}><label className="field"><span>{tr('Ссылка MasterRunning')}</span><input value={text} onChange={e=>{T(e.target.value);E('')}} type="url" required/></label><button type="submit" className="button button-secondary">{tr('Открыть приглашение')}</button>{error&&<small role="alert">{error}</small>}</form>}</div>;
}
