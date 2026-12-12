import {registrationInvite} from './invitations.mjs';
import { randomBytes, randomInt, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { digest, HttpError, requireValue, string, token } from './validation.mjs';

const derive = promisify(scrypt);
const options = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const anonymousHash = '0'.repeat(32) + ':' + '0'.repeat(128);
export const sessionSeconds = 30 * 86400;
function password(value) {
  requireValue(
    typeof value === 'string' && value.length >= 10 && value.length <= 160,
    'Пароль должен содержать от 10 до 160 символов',
  );
  return value;
}
async function passwordHash(value) {
  const salt = randomBytes(16).toString('hex');
  const hash = await derive(password(value), salt, 64, options);
  return salt + ':' + hash.toString('hex');
}
function emailKey(value) {
  const email = string(value, 254, 'Укажи e-mail').toLowerCase();
  requireValue(/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(email), 'Проверь адрес e-mail');
  return email;
}
async function createSession(tx, id) {
  const secret = token();
  await tx.query('DELETE FROM sessions WHERE expires_at <= now()');
  await tx.query(
    "INSERT INTO sessions(token_hash,owner_id,expires_at) VALUES($1,$2,now()+INTERVAL '30 days')",
    [digest(secret), id],
  );
  return secret;
}
export async function register(db, input, platform='unknown') {
  const login = string(input.login, 40, 'Укажи логин');
  requireValue(
    /^[\p{L}\p{N}_.-]{3,40}$/u.test(login),
    'Логин — от 3 до 40 букв, цифр или знаков «_», «.» и «-»',
  );
  const email = emailKey(input.email);
  const name = string(input.name || login, 60, 'Укажи имя');
  const encoded = await passwordHash(input.password);
  const id = randomUUID();
  try {
    return await db.transaction(async (tx) => {
      await tx.query(
        'INSERT INTO accounts(id,login,login_key,email,email_key,password_hash,name) VALUES($1,$2,$3,$4,$4,$5,$6)',
        [id, login, login.toLowerCase(), email, encoded, name],
      );
      await registrationInvite(tx,id,input.invite,platform);
      return createSession(tx, id);
    });
  } catch (error) {
    if (error.code === '23505') throw new HttpError(409, 'Этот логин или e-mail уже используется');
    throw error;
  }
}
export async function login(db, input) {
  const key = string(input.login, 254, 'Укажи логин или e-mail').toLowerCase();
  requireValue(
    typeof input.password === 'string' && input.password.length <= 160,
    'Проверь логин и пароль',
    401,
  );
  const {
    rows: [account],
  } = await db.query('SELECT id,password_hash FROM accounts WHERE login_key=$1 OR email_key=$1', [
    key,
  ]);
  const [salt, saved] = (account?.password_hash ?? anonymousHash).split(':');
  const computed = await derive(input.password, salt, 64, options);
  requireValue(
    timingSafeEqual(computed, Buffer.from(saved, 'hex')) && account,
    'Проверь логин и пароль',
    401,
  );
  return db.transaction(async (tx) => {
    const { rows } = await tx.query(
      'SELECT id FROM accounts WHERE id=$1 AND password_hash=$2 FOR UPDATE',
      [account.id, account.password_hash],
    );
    requireValue(rows.length, 'Войди снова с новым паролем', 401);
    return createSession(tx, account.id);
  });
}
export async function sessionOwner(db, hash) {
  if (!hash) return null;
  const { rows } = await db.query(
    'SELECT owner_id FROM sessions WHERE token_hash=$1 AND expires_at>now()',
    [hash],
  );
  return rows[0]?.owner_id ?? null;
}
export async function logout(db, hash) {
  if (hash) await db.query('DELETE FROM sessions WHERE token_hash=$1', [hash]);
}
export async function sendRecovery(db, input, deliver, publicUrl) {
  requireValue(
    deliver,
    'Восстановление по почте будет доступно после подключения исходящей почты',
    503,
  );
  const key = emailKey(input.email);
  const {
    rows: [account],
  } = await db.query('SELECT id,email,login FROM accounts WHERE email_key=$1', [key]);
  if (!account) return;
  const secret = token();
  await db.query(
    "INSERT INTO recoveries(token_hash,owner_id,expires_at) VALUES($1,$2,now()+INTERVAL '30 minutes') ON CONFLICT(owner_id) DO UPDATE SET token_hash=excluded.token_hash,expires_at=excluded.expires_at",
    [digest(secret), account.id],
  );
  const link = new URL(publicUrl);
  link.hash = 'reset=' + secret;
  // Keep the public response identical for every address, including delivery failures.
  try {
    await deliver({
      to: account.email,
      subject: input.language === 'en' ? 'MasterRunning account recovery' : 'Восстановление MasterRunning',
      text:
        (input.language === 'en' ? 'Your username is ' : 'Твой логин: ') +
        account.login +
        (input.language === 'en' ? '\n\nThis password reset link is valid for 30 minutes.\n' : '\n\nСсылка для смены пароля действует 30 минут:\n') +
        link.href,
    });
  } catch {
    await db.query('DELETE FROM recoveries WHERE token_hash=$1', [digest(secret)]);
    console.error('Virgin42: ошибка доставки письма восстановления');
  }
}
export async function resetPassword(db, input) {
  const key = string(input.token, 100, 'Проверь ссылку из письма');
  const next = await passwordHash(input.password);
  await db.transaction(async (tx) => {
    const { rows } = await tx.query(
      'DELETE FROM recoveries WHERE token_hash=$1 AND expires_at>now() RETURNING owner_id',
      [digest(key)],
    );
    requireValue(rows.length, 'Срок ссылки истёк. Запроси новое письмо', 400);
    await tx.query('UPDATE accounts SET password_hash=$1 WHERE id=$2', [next, rows[0].owner_id]);
    await tx.query('DELETE FROM device_signins WHERE expected_owner=$1',[rows[0].owner_id]);
    await tx.query('DELETE FROM sessions WHERE owner_id=$1', [rows[0].owner_id]);
  });
}

const letters='23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
function pairCode(s){const v=typeof s==='string'&&s.length<=18?s.toUpperCase().replace(/[ -]/g,''):'';requireValue(v.length===10&&[...v].every(c=>letters.includes(c)),'Проверь код с нового устройства');return digest(v)}
export async function startPair(db,input,ua,previous) {
  const login=string(input.login,254,'Укажи свой логин или e-mail').toLowerCase();
  const value=token(),code=Array.from({length:10},()=>letters[randomInt(letters.length)]).join('');
  const device=/Virgin42|Android/i.test(ua)?'Android':/iPad|iPhone/i.test(ua)?'iPhone или iPad':/Windows/i.test(ua)?'Браузер Windows':/Macintosh/i.test(ua)?'Браузер macOS':'Браузер';
  await db.transaction(async tx=>{
    await tx.query('DELETE FROM device_signins WHERE expires_at<=now() OR request_hash=$1',[previous?digest(previous):'']);
    await tx.query(`INSERT INTO device_signins(request_hash,code_hash,expected_owner,device,expires_at)
      VALUES($1,$2,(SELECT id FROM accounts WHERE login_key=$3 OR email_key=$3 LIMIT 1),$4,now()+interval '5 minutes')`,[digest(value),digest(code),login,device]);
  });
  return {value,code:code.slice(0,5)+'-'+code.slice(5)};
}
export async function confirmPair(db,owner,sid,input,approve) {
  const code=pairCode(input.code);
  return db.transaction(async tx=>{
    const p=(await tx.query('SELECT device FROM device_signins WHERE code_hash=$1 AND expected_owner=$2 AND approved_by IS NULL AND expires_at>now() FOR UPDATE',[code,owner])).rows[0];
    requireValue(p,'Код недоступен. Проверь аккаунт и срок кода',404);
    if(approve){requireValue(typeof input.password==='boolean','Подтверди разрешение');requireValue(await sessionOwner(tx,sid)===owner,'Войди в аккаунт',401);await tx.query('UPDATE device_signins SET approved_by=$2,allow_password=$3 WHERE code_hash=$1',[code,sid,input.password]);}
    return {device:p.device};
  });
}
export async function finishPair(db,value){
  requireValue(value,'Получи код на этом устройстве',400);
  return db.transaction(async tx=>{
    const wanted=(await tx.query('SELECT expected_owner FROM device_signins WHERE request_hash=$1',[digest(value)])).rows[0]?.expected_owner;
    requireValue(wanted,'Подтверждения пока нет или код истёк',409);
    await tx.query('SELECT id FROM accounts WHERE id=$1 FOR UPDATE',[wanted]);
    const p=(await tx.query(`DELETE FROM device_signins p USING sessions s WHERE p.request_hash=$1
      AND p.expires_at>now() AND s.token_hash=p.approved_by AND s.owner_id=p.expected_owner AND s.expires_at>now()
      RETURNING p.expected_owner AS owner,p.allow_password AS grant`,[digest(value)])).rows[0];
    requireValue(p,'Подтверждения пока нет или код истёк',409);
    const session=await createSession(tx,p.owner);
    if(p.grant)await tx.query("UPDATE sessions SET password_grant_until=now()+interval '10 minutes' WHERE token_hash=$1",[digest(session)]);
    return session;
  });
}
export async function passwordSettings(db,owner,sid) {
 const r=(await db.query('SELECT coalesce(password_grant_until>now(),false) AS grant FROM sessions WHERE owner_id=$1 AND token_hash=$2 AND expires_at>now()',[owner,sid])).rows[0];
 return {deviceGrant:r?.grant===true,ownerPanel:!!(await db.query('SELECT 1 FROM account_panel_owner WHERE account_id=$1',[owner])).rows.length};
}
export async function changeOwnPassword(db,owner,sid,input){
 const next=await passwordHash(input.password);
 return db.transaction(async tx=>{
   const a=(await tx.query('SELECT password_hash FROM accounts WHERE id=$1 FOR UPDATE',[owner])).rows[0];
   const s=(await tx.query('SELECT coalesce(password_grant_until>now(),false) AS grant FROM sessions WHERE owner_id=$1 AND token_hash=$2 AND expires_at>now() FOR UPDATE',[owner,sid])).rows[0];
   requireValue(a&&s,'Войди в аккаунт',401);
   if(!(input.useDevice===true&&s.grant)){const prev=input.current;requireValue(typeof prev==='string'&&prev.length>0&&prev.length<=160,'Введи действующий пароль');const [salt,hash]=a.password_hash.split(':');
     requireValue(timingSafeEqual(await derive(prev,salt,64,options),Buffer.from(hash,'hex')),'Действующий пароль не подошёл',403);}
   await tx.query('UPDATE accounts SET password_hash=$2 WHERE id=$1',[owner,next]);
   await tx.query('DELETE FROM recoveries WHERE owner_id=$1',[owner]);await tx.query('DELETE FROM device_signins WHERE expected_owner=$1',[owner]);
   await tx.query('DELETE FROM sessions WHERE owner_id=$1',[owner]);return createSession(tx,owner);
 });
}
export async function ownerPanel(db,owner,query,deliver) {
 requireValue((await db.query('SELECT 1 FROM account_panel_owner WHERE account_id=$1',[owner])).rows.length,'Панель недоступна',403);
 const term=String(query.get('q')||'').trim().toLowerCase().slice(0,80),offset=Number(query.get('offset')||0);
 requireValue(Number.isSafeInteger(offset)&&offset>=0&&offset<=1000000,'Проверь страницу');
 const rows=(await db.query(`SELECT id,login,name FROM accounts WHERE $1='' OR strpos(lower(login),$1)>0 OR strpos(lower(name),$1)>0
   ORDER BY login_key,id LIMIT 31 OFFSET $2`,[term,offset])).rows;
 return {rows:rows.slice(0,30),more:rows.length>30,mailReady:!!deliver};
}
export async function ownerRequestRecovery(db,owner,input,deliver,publicUrl) {
 requireValue((await db.query('SELECT 1 FROM account_panel_owner WHERE account_id=$1',[owner])).rows.length,'Панель недоступна',403);
 requireValue(deliver,'Отправка почты не подключена',503);
 const account=(await db.query('SELECT email FROM accounts WHERE id=$1',[string(input.id,85,'Выбери аккаунт')])).rows[0];
 requireValue(account,'Аккаунт недоступен',404);
 await db.transaction(async tx=>{await tx.query('SELECT singleton FROM account_panel_owner WHERE account_id=$1 FOR UPDATE',[owner]);
  requireValue(!(await tx.query("SELECT 1 FROM account_recovery_audit WHERE subject_id=$1 AND requested_at>now()-interval '10 minutes' LIMIT 1",[input.id])).rows.length,'Письмо недавно запрашивали',429);
  await tx.query('INSERT INTO account_recovery_audit(actor_id,subject_id) VALUES($1,$2)',[owner,input.id]);});
 await sendRecovery(db,{email:account.email},deliver,publicUrl);return {ok:true};
}
