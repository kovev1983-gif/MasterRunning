import { useSyncExternalStore } from 'react';
import { Languages } from 'lucide-react';
import { getLanguage, subscribeLanguage, setLanguage } from './domain/i18n';

export function LocaleSelect() {
  const selected = useSyncExternalStore(subscribeLanguage, getLanguage, getLanguage);
  const label = selected === 'en' ? 'Language' : 'Язык';
  return <div className="locale-select" role="group" aria-label={label}>
    <span><Languages aria-hidden size={18}/>{label}</span>
    <div className="locale-options">
      <button type="button" aria-pressed={selected === 'ru'} lang="ru" onClick={() => setLanguage('ru')}>Русский</button>
      <button type="button" aria-pressed={selected === 'en'} lang="en" onClick={() => setLanguage('en')}>English</button>
    </div>
  </div>;
}
