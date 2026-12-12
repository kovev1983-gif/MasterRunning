import { tr } from './domain/i18n.ts';
import {useEffect,useState,type FormEvent} from 'react';
import {KeyRound,MonitorSmartphone,ShieldCheck} from 'lucide-react';
import {api,connectionMessage} from './account';
import {Modal} from './components';

export function DeviceLogin({onLogin}:{onLogin:()=>Promise<void>}){
 const [opened,O]=useState(()=>new URL(location.href).searchParams.has('pair')),[login,L]=useState(''),[code,C]=useState(''),[err,E]=useState(''),[busy,B]=useState(false);
 async function act(e:FormEvent){e.preventDefault();B(true);E('');try{
  if(code){await api('auth/pair/finish',{});await onLogin();O(false)}
  else C((await api<{code:string}>('auth/pair/start',{login})).code);
 }catch(e){E(connectionMessage(e))}finally{B(false)}}
 return <><button className="text-button" type="button" onClick={()=>O(true)}><MonitorSmartphone size={17}/>{tr(' Войти с другого устройства')}</button>{opened&&<Modal title={tr('Вход с другого устройства')} onClose={()=>O(false)}><form className="form-stack" onSubmit={act}>{!code?<label className="field"><span>{tr('Логин или e-mail твоего аккаунта')}</span><input required maxLength={254} autoComplete="username" value={login} onChange={e=>L(e.target.value)}/></label>:<><p>{tr('На устройстве, где ты уже вошёл, открой «Профиль → Подтвердить новое устройство» и введи этот код.')}</p><output className="pair-code">{code}</output><small>{tr('Код действует 5 минут. Если забыл пароль, разреши его смену на своём устройстве. Никому не пересылай код.')}</small></>}
 {err&&<p role="alert" className="form-error">{err}</p>}<button className="button button-primary" disabled={busy}>{code?tr('Завершить вход'):tr('Получить код')}</button>{code&&<button className="text-button" type="button" disabled={busy} onClick={()=>{C('');E('')}}>{tr('Получить другой код')}</button>}</form></Modal>}</>
}
function Approve({close}:{close:()=>void}){
 const [code,C]=useState(''),[device,D]=useState(''),[grant,G]=useState(false),[sent,S]=useState(false),[err,E]=useState(''),[busy,B]=useState(false);
 async function submit(e:FormEvent){e.preventDefault();E('');B(true);try{if(!device){const r=await api<{device:string}>('auth/pair/preview',{code});D(r.device)}else{await api('auth/pair/approve',{code,password:grant});S(true)}}catch(e){E(connectionMessage(e))}finally{B(false)}}
 return <Modal title={tr('Подтвердить новое устройство')} onClose={close}>{sent?<div className="form-stack"><b>{tr('Устройство подтверждено')}</b><p>{tr('На новом устройстве нажми «Завершить вход».')}{grant?tr(' Затем в профиле открой «Сменить пароль». Разрешение действует 10 минут.'):''}</p><button className="button button-primary" onClick={close}>{tr('Готово')}</button></div>:<form className="form-stack" onSubmit={submit}><p>{tr('Вводи код только с экрана своего нового устройства. После подтверждения на нём откроется твой аккаунт.')}</p>
 <label className="field"><span>{tr('Код с нового устройства')}</span><input required readOnly={!!device} autoComplete="off" spellCheck={false} maxLength={15} placeholder="XXXXX-XXXXX" value={code} onChange={e=>C(e.target.value.toUpperCase())}/></label>
 {device&&<><b>{device}</b><label className="security-check"><input type="checkbox" checked={grant} onChange={e=>G(e.target.checked)}/>{tr(' Разрешить также сменить мой забытый пароль на этом устройстве')}</label></>}
 {err&&<p className="form-error" role="alert">{err}</p>}<button className="button button-primary" disabled={busy}>{device?tr('Разрешить вход'):tr('Проверить устройство')}</button></form>}</Modal>
}
function PasswordForm({granted,close,done}:{granted:boolean;close:()=>void;done:()=>void}){
 const [current,C]=useState(''),[pwd,P]=useState(''),[repeat,R]=useState(''),[err,E]=useState(''),[busy,B]=useState(false);
 async function submit(e:FormEvent){e.preventDefault();if(pwd!==repeat){E(tr('Новые пароли не совпадают'));return}B(true);E('');try{await api('auth/password/change',{current,password:pwd,useDevice:granted});C('');P('');R('');done()}catch(e){E(connectionMessage(e))}finally{B(false)}}
 return <Modal title={tr('Сменить пароль')} onClose={close}><form className="form-stack" onSubmit={submit}>{granted?<p>{tr('Смена подтверждена с твоего другого устройства.')}</p>:<label className="field"><span>{tr('Действующий пароль')}</span><input type="password" autoComplete="current-password" required maxLength={160} value={current} onChange={e=>C(e.target.value)}/></label>}
 <label className="field"><span>{tr('Новый пароль')}</span><input type="password" autoComplete="new-password" minLength={10} maxLength={160} required value={pwd} onChange={e=>P(e.target.value)}/><small>{tr('От 10 символов')}</small></label><label className="field"><span>{tr('Повтори новый пароль')}</span><input type="password" autoComplete="new-password" required value={repeat} onChange={e=>R(e.target.value)}/></label>
 <small>{tr('После сохранения вход останется только на этом устройстве.')}</small>{err&&<p className="form-error" role="alert">{err}</p>}<button className="button button-primary" disabled={busy}>{tr('Сохранить новый пароль')}</button></form></Modal>
}
function OwnerPanel({close}:{close:()=>void}){
 type Result={rows:{id:string;name:string;login:string}[];more:boolean;mailReady:boolean};
 const [q,Q]=useState(''),[offset,F]=useState(0),[data,S]=useState<Result|null>(null),[ask,A]=useState(''),[msg,M]=useState(''),[busy,B]=useState(false);
 useEffect(()=>{let live=true;S(null);const t=setTimeout(()=>api<Result>('auth/owner/accounts?q='+encodeURIComponent(q)+'&offset='+offset).then(v=>{if(live)S(v)}).catch(e=>{if(live)M(connectionMessage(e))}),150);return()=>{live=false;clearTimeout(t)}},[q,offset]);
 async function send(id:string){B(true);M('');try{await api('auth/owner/recover',{id});A('');M(tr('Восстановление запрошено на адрес самого пользователя.'))}catch(e){M(connectionMessage(e))}finally{B(false)}}
 return <Modal title={tr('Аккаунты пользователей')} onClose={close}><div className="form-stack"><label className="field"><span>{tr('Найти по логину или имени')}</span><input value={q} onChange={e=>{Q(e.target.value);F(0);A('')}}/></label>
 {data&&!data.mailReady&&<small>{tr('Почта ещё не подключена. Для входа можно подтвердить новое устройство.')}</small>}{data?.rows.map(r=><div className="security-user" key={r.id}><span><b>{r.name}</b><small>{r.login}</small></span><button disabled={!data.mailReady||busy} className="text-button" onClick={()=>ask===r.id?void send(r.id):A(r.id)}>{ask===r.id?tr('Подтвердить запрос'):tr('Восстановление')}</button></div>)}
 {data&&!data.rows.length&&<small>{tr('Совпадений нет.')}</small>}<div className="row"><button className="text-button" disabled={!offset} onClick={()=>F(offset-30)}>{tr('Назад')}</button><button className="text-button" disabled={!data?.more} onClick={()=>F(offset+30)}>{tr('Дальше')}</button></div>{msg&&<p role="status">{msg}</p>}</div></Modal>
}
export function AccountSecurity(){
 const [mode,S]=useState<''|'pair'|'password'|'owner'>(()=>new URL(location.href).searchParams.has('device')?'pair':''),[settings,V]=useState({ownerPanel:false,deviceGrant:false}),[n,N]=useState(0),[msg,M]=useState('');
 useEffect(()=>{let live=true;api<typeof settings>('auth/password/settings').then(v=>{if(live)V(v)}).catch(e=>{if(live)M(connectionMessage(e))});return()=>{live=false}},[n]);
 return <section className="security-block"><h2>{tr('Вход и безопасность')}</h2><div className="settings-links card"><button onClick={()=>S('password')}><KeyRound size={19}/><span>{tr('Сменить пароль')}</span></button><button onClick={()=>S('pair')}><MonitorSmartphone size={19}/><span>{tr('Подтвердить новое устройство')}</span></button>{settings.ownerPanel&&<button onClick={()=>S('owner')}><ShieldCheck size={19}/><span>{tr('Аккаунты пользователей')}</span></button>}</div>
 {msg&&<p role="status">{msg}</p>}{mode==='pair'&&<Approve close={()=>S('')}/>} {mode==='password'&&<PasswordForm granted={settings.deviceGrant} close={()=>S('')} done={()=>{S('');M(tr('Новый пароль сохранён. Другие устройства вышли из аккаунта.'));N(n+1)}}/>}{mode==='owner'&&<OwnerPanel close={()=>S('')}/>}</section>
}
