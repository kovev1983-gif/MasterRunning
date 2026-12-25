import { Activity, HeartPulse } from 'lucide-react';
import { providers, type Provider } from './CloudSources';
import { phoneSources, type PhoneSource } from './PhoneHealth';
import { tr } from './domain/i18n';

export type Source = Provider | PhoneSource;

export function sourceName(source: Source) {
  return source === 'health-connect' || source === 'apple-health'
    ? phoneSources[source]
    : providers[source][0];
}

export function sourceFromUrl() {
  const value = new URL(location.href).searchParams.get('connections');
  return value && (Object.hasOwn(providers, value) || Object.hasOwn(phoneSources, value))
    ? value as Source
    : null;
}

export function SourcePicker({ value, choose, disabled }: {
  value: Source;
  choose: (source: Source) => void;
  disabled?: boolean;
}) {
  const sources = [...Object.keys(providers), ...Object.keys(phoneSources)] as Source[];
  return <div className="source-grid" role="group" aria-label={tr('Источник тренировки')}>
    {sources.map(id => (
      <button key={id} type="button" disabled={disabled} aria-pressed={value === id}
        className={Object.hasOwn(phoneSources, id) ? 'phone-source' : undefined}
        onClick={() => choose(id)}>
        {id === 'health-connect' && <Activity size={16} aria-hidden/>}
        {id === 'apple-health' && <HeartPulse size={16} aria-hidden/>}
        {id === 'apple-health' ? 'Apple Watch' : sourceName(id)}
      </button>
    ))}
  </div>;
}
