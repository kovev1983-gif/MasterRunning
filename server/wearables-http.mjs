import {HttpError} from './validation.mjs';

export async function upstreamBytes(fetcher, url, opts, max) {
  let res;
  try {
    res = await fetcher(url, { ...opts, signal: AbortSignal.timeout(15000), redirect: 'error' });
  } catch {
    throw new HttpError(502, 'Сервис не ответил. Попробуй позже');
  }
  const reader = res.body?.getReader();
  let size = 0;
  const chunks = [];
  if (reader) {
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > max) {
          await reader.cancel();
          throw new HttpError(502, 'Сервис вернул слишком много данных. Выбери файл тренировки');
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
  }
  return {status:res.status,ok:res.ok,headers:res.headers,bytes:Buffer.concat(chunks)};
}
export async function upstream(fetcher, url, opts = {}, max = 2_000_000) {
  const {status,ok,headers,bytes}=await upstreamBytes(fetcher,url,opts,max);
  const raw = bytes.toString('utf8');
  let data = null;
  try {
    data = JSON.parse(raw);
  } catch {
    /* Empty and MCP event-stream responses are handled separately. */
  }
  return {status,ok,data,raw,headers};
}
export function ok(r) {
  if (!r.ok) {
    const err=new HttpError(
      r.status === 429 ? 429 : 502,
      r.status === 429
        ? 'Сервис ограничил частоту запросов. Попробуй позже'
        : r.status === 401 || r.status === 403
          ? 'Сервис не подтвердил доступ. Переподключи аккаунт'
          : 'Ошибка сервиса часов. Попробуй позже',
    );
    if(r.status===429){
      const now=Date.now(), retry=r.headers?.get('retry-after');
      const limit=(r.headers?.get('x-readratelimit-limit')||r.headers?.get('x-ratelimit-limit')||'').split(',').map(Number);
      const usage=(r.headers?.get('x-readratelimit-usage')||r.headers?.get('x-ratelimit-usage')||'').split(',').map(Number);
      const end=limit[1]>0&&usage[1]>=limit[1]?(Math.floor(now/86400000)+1)*86400000:(Math.floor(now/900000)+1)*900000;
      const suggested=retry?(/^\d+$/.test(retry)?now+Number(retry)*1000:Date.parse(retry)):0;
      err.retryAt=new Date(Math.min(now+86460000,Math.max(end+5000,Number.isFinite(suggested)?suggested:0))).toISOString();
    }
    err.upstreamStatus=r.status;
    err.invalidGrant=r.data?.error==='invalid_grant'||(Array.isArray(r.data?.errors)&&r.data.errors.some(e=>e.field==='refresh_token'&&e.code==='invalid'));
    throw err;
  }
  return r.data;
}
