import messages from './en.json' with { type: 'json' };

export type Language = 'ru' | 'en';
const storageKey = 'masterrunning.language';
const inBrowser = typeof document !== 'undefined' && typeof window !== 'undefined';
const dictionary: Readonly<Record<string, string>> = messages;

function initialLanguage(): Language {
  if (!inBrowser) return 'ru';
  const value = new URL(location.href).searchParams.get('lang');
  if (value === 'en' || value === 'ru') return value;
  try {
    return localStorage.getItem(storageKey) === 'en' ? 'en' : 'ru';
  } catch {
    return 'ru';
  }
}

export let language = initialLanguage();
export let locale = language === 'en' ? 'en-GB' : 'ru-RU';
const listeners = new Set<() => void>();
export const getLanguage = () => language;
export function subscribeLanguage(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function updatePage() {
  if (!inBrowser) return;
  document.documentElement.lang = language;
  const title = language === 'en' ? 'Team challenges and group runs' : 'Командные соревнования и совместные пробежки';
  document.title = 'MasterRunning · ' + title;
  document.querySelector('meta[name="description"]')?.setAttribute('content', language === 'en'
    ? 'Race other clubs, set a meeting point on the map and sync runs from COROS. Follow the standings and finish forecast in MasterRunning.'
    : 'Соревнуйся с другими клубами, назначай совместные пробежки на карте и загружай тренировки из COROS. Следи за зачётом и прогнозом в MasterRunning.');
}

export function setLanguage(value: Language) {
  if (!inBrowser || (value !== 'ru' && value !== 'en')) return;
  const url = new URL(location.href);
  try {
    localStorage.setItem(storageKey, value);
  } catch {
    // In restricted browsers the current URL keeps the selection across refreshes.
    url.searchParams.set('lang', value);
  }
  if (url.searchParams.has('lang')) {
    url.searchParams.set('lang', value);
    history.replaceState(history.state, '', url);
  }
  if (language === value) return;
  language = value;
  locale = value === 'en' ? 'en-GB' : 'ru-RU';
  updatePage();
  listeners.forEach(notify => notify());
  if ((window as Window & { masterRunningLanguage?: boolean }).masterRunningLanguage) {
    const target = new URL(document.baseURI);
    target.search = '?nativeLanguage=' + value;
    target.hash = '';
    location.assign(target.href);
  }
}

// Only pass application copy and known service errors. Never translate free text,
// account fields, event names or messages entered by a runner.
export function tr(source: string): string {
  return language === 'en' ? translateEnglish(source) : source;
}

export function translateEnglish(source: string): string {
  const key = source.trim().replace(/\s+/g, ' ');
  if (!Object.hasOwn(dictionary, key)) return source;
  return source.slice(0, source.length - source.trimStart().length) + dictionary[key] + source.slice(source.trimEnd().length);
}

export function serviceText(source: string): string {
  return tr(source.replaceAll('Virgin42', 'MasterRunning'));
}
updatePage();
