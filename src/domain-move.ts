import { api } from './account';

const oldOrigin = 'https://vergin42.ru';
const newOrigin = 'https://master-running.com';
const active = !!document.querySelector('meta[name="mr-domain-move"]');
const destination = 'masterrunning.move.destination';
const checked = 'masterrunning.move.checked';
const native = /Virgin42(?:-iOS)?\//.test(navigator.userAgent);
const url = new URL(location.href);

// Old installed clients still require the original host to fetch their signed update.
// An ISP can cache the previous parking address for a day. Never forward an
// invitation, reset link or live view until this browser can reach our TLS host.
function canReachNewSite() {
  return new Promise<boolean>((resolve) => {
    const probe = new Image();
    const timer = window.setTimeout(() => resolve(false), 3500);
    probe.referrerPolicy = 'no-referrer';
    probe.onload = () => {
      window.clearTimeout(timer);
      resolve(probe.naturalWidth === 192 && probe.naturalHeight === 192);
    };
    probe.onerror = () => {
      window.clearTimeout(timer);
      resolve(false);
    };
    probe.src = newOrigin + '/v42-winter.png?check=' + Date.now();
  });
}

export async function redirectOldBrowser() {
  if (!active || location.origin !== oldOrigin || native || url.searchParams.has('demo'))
    return false;
  if (!(await canReachNewSite())) return false;
  url.host = 'master-running.com';
  try {
    const lang = localStorage.getItem('masterrunning.language');
    if ((lang === 'en' || lang === 'ru') && !url.searchParams.has('lang'))
      url.searchParams.set('lang', lang);
  } catch {
    /* Private browsing. */
  }
  location.replace(url.href);
  return true;
}

if (location.origin === newOrigin && url.searchParams.has('mrReturn')) {
  let back = newOrigin + '/';
  try {
    const saved = sessionStorage.getItem(destination);
    sessionStorage.removeItem(destination);
    if (saved) {
      const next = new URL(saved);
      if (
        next.origin === newOrigin &&
        !next.username &&
        !next.password &&
        !next.searchParams.has('mrReturn')
      )
        back = next.href;
    }
  } catch {
    /* If storage is disabled, return to the home page. */
  }
  history.replaceState(null, '', back);
}

export async function resumeSession(signedIn: boolean, signal?: AbortSignal) {
  if (!active || location.origin !== newOrigin) return false;
  try {
    if (signedIn) {
      localStorage.setItem(checked, '1');
      return false;
    }
    if (
      url.searchParams.has('mrReturn') ||
      url.hash.includes('reset=') ||
      localStorage.getItem(checked) ||
      sessionStorage.getItem(checked)
    )
      return false;
    sessionStorage.setItem(checked, '1');
    sessionStorage.setItem(destination, location.href);
    const { hop } = await api<{ hop: string | null }>('auth/move/start', {}, { signal });
    if (!signal?.aborted && hop && /^[A-Za-z0-9_-]{43}$/.test(hop)) {
      location.replace(oldOrigin + '/api/auth/move/check?k=' + hop);
      return true;
    }
    sessionStorage.removeItem(destination);
  } catch {
    /* A failed handoff must never block normal sign-in. */
  }
  return false;
}
