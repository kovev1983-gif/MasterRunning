import { tr } from './domain/i18n';
import { startupTimeouts } from './domain/startup-retry';

export function StartupScreen({ attempt }: { attempt: number }) {
  return (
    <div className="mr-startup-screen" aria-busy="true">
      <svg className="mr-startup-mark" width="100" height="100" viewBox="0 0 24 24" aria-hidden="true">
        <g transform="matrix(.666666667 0 0 .666666667 -18 -11)">
          <path fill="#FF8C65" d="M45 21.3 41.1 48H32.4L34 37Z" />
          <path fill="#FF6D4F" d="M51.5 21.3 47.6 48H42.5L45.3 30Z" />
          <path fill="#E75247" d="M58 21.3 54.1 48H49L51.8 30Z" />
        </g>
      </svg>
      <strong>MasterRunning</strong>
      <div className="mr-startup-status" role="status" aria-live="polite">
        <p>{tr(attempt > 1 ? 'Повторяем подключение…' : 'Открываем MasterRunning…')}</p>
        <small>{tr('Попытка')} {attempt} / {startupTimeouts.length}</small>
      </div>
    </div>
  );
}
