export type InviteLink = { kind: 'join' | 'contest' | 'event'; code: string };
const valid = /^[A-Za-z0-9_-]{10,96}$/;
export const apkPath = '/download/Virgin42.apk';
export const installHome = 'https://master-running.com/app';
export function readInvitation(url: URL): InviteLink | null {
  const path = /^\/(join|contest|event)\/([A-Za-z0-9_-]{10,96})\/?$/.exec(url.pathname);
  if (path) return { kind: path[1] as InviteLink['kind'], code: path[2] };
  if (url.pathname !== '/') return null;
  const found = (['join','contest','event'] as const).filter(k => url.searchParams.has(k));
  if (found.length !== 1 || url.searchParams.getAll(found[0]).length !== 1) return null;
  const code = url.searchParams.get(found[0])!;
  return valid.test(code) ? { kind: found[0], code } : null;
}
export function pasteInvitation(input: string): InviteLink | null {
  try { const u = new URL(input.trim()); return ['https://master-running.com','https://vergin42.ru'].includes(u.origin) && !u.username && !u.password ? readInvitation(u) : null; } catch {return null;}
}
export const invitePath = (i:InviteLink) => '/' + i.kind + '/' + i.code;
export function openAndroidUrl(i:InviteLink|null) {
  const path = i ? invitePath(i) : '/app/open';
  const fallback = 'https://master-running.com' + (i ? path : '/app') + '?appReturn=1';
  return 'intent://master-running.com'+path+'#Intent;scheme=https;package=ru.vergin42.sport;S.browser_fallback_url='+encodeURIComponent(fallback)+';end';
}
const key = 'virgin42.invite.install.v1';
export function rememberInvite(i:InviteLink) {try{localStorage.setItem(key,JSON.stringify({path:invitePath(i),until:Date.now()+7*86400000}));}catch{}}
export function forgetInvite(){try{localStorage.removeItem(key);}catch{}}
export function pendingInvite():InviteLink|null{
  try { const record=JSON.parse(localStorage.getItem(key)??'null'); if (!record) return null;const i=typeof record.path==='string'?readInvitation(new URL(record.path,'https://master-running.com')):null;
    if(!Number.isFinite(record.until)||record.until<=Date.now()||!i){forgetInvite();return null;}return i;
  }catch{return null;}
}
