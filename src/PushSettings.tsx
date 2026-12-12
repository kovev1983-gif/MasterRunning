import { tr } from './domain/i18n.ts';
import {useState,useEffect} from 'react';
import {api,connectionMessage} from './account';
export function PushSettings(){
 const [on,S]=useState(false),[text,T]=useState(''),[busy,B]=useState(false);
 const supported='serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;
 useEffect(()=>{if(supported)navigator.serviceWorker.getRegistration().then(async r=>S(!!await r?.pushManager.getSubscription())).catch(()=>{})},[supported]);
 if(/Virgin42\/(?!0\.[0-6](?:\.|\s))/.test(navigator.userAgent))return <div><a className="text-button" href={new URL("?deviceAlerts=1",document.baseURI).href}>{tr('Настроить уведомления Android')}</a><small>{tr('В фоне Android проверяет новые сообщения примерно раз в 15 минут или реже при экономии батареи.')}</small></div>;
 if(!supported)return <small>{tr('Системные push в этом браузере недоступны. Приглашения и подарки остаются в «Уведомлениях».')}</small>;
 async function toggle(){B(true);T('');try{if(!on&&await Notification.requestPermission()!=='granted'){T(tr('Разрешение не выдано. Уведомления доступны в приложении.'));return}await navigator.serviceWorker.register(new URL('notifications-worker.js',document.baseURI));const r=await navigator.serviceWorker.ready;let sub=await r.pushManager.getSubscription();if(on&&sub){await api('push',{endpoint:sub.endpoint,remove:true});await sub.unsubscribe();S(false)}else{const {key}=await api<{key:string}>('push/key');const bytes=Uint8Array.from(atob(key.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(key.length/4)*4,'=')),ch=>ch.charCodeAt(0));sub=sub??await r.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:bytes});await api('push',sub.toJSON());S(true)}}catch(e){T(connectionMessage(e))}finally{B(false)}}
 return <div><button type="button" className="text-button" disabled={busy} onClick={()=>void toggle()}>{on?tr('Отключить push на этом устройстве'):tr('Включить push на этом устройстве')}</button>{text&&<small role="status">{text}</small>}</div>}
