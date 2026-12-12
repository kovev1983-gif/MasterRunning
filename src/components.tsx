import { tr } from './domain/i18n.ts';
import {
  ArrowDownRight,
  ArrowUpRight,
  Check,
  ChevronRight,
  Clock3,
  Footprints,
  Route,
  Target,
  X,
} from 'lucide-react';
import type { CSSProperties, ReactNode } from 'react';
import { useContext, useEffect, useId, useRef } from 'react';
import { AppContext } from './store';
import { forecast, metricLabels, numberRu, valueLabel } from './domain/analytics';
import type { Goal, Runner, Training } from './domain/types';


export function Logo({ small = false }: { small?: boolean }) {

  return (
    <span className={`logo ${small ? 'logo-small' : ''}`}>
      <img src="favicon.svg" alt="" width="35" height="35" />
      <span>
        Master<span className="logo-dot">Running</span>
      </span>
    </span>
  );
}
export function IconButton({
  label,
  children,
  onClick,
  className = '',
}: {
  label: string;
  children: ReactNode;
  onClick: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      className={`icon-button ${className}`}
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  className = '',
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  label: string;
  className?: string;
}) {
  return (
    <div className={`segmented ${className}`} role="group" aria-label={label}>
      {options.map((option) => (
        <button
          type="button"
          key={option.value}
          aria-pressed={value === option.value}
          className={value === option.value ? 'selected' : ''}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
export function Avatar({
  user,
  size = 'normal',
  label,
}: {
  user?: Runner;
  size?: 'small' | 'normal' | 'large';
  label?: string;
}) {
  const letters = (user?.name ?? label ?? '?')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0])
    .join('');
  return (
    <span
      className={`avatar avatar-${size} avatar-${user?.color ?? 'sage'}`}
      aria-label={user?.name ?? label}
    >
      {user?.photo ? <img className="avatar-image" src={user.photo} alt="" /> : letters}
    </span>
  );
}
export function MemberStack({ users, total }: { users: Runner[]; total?: number }) {
  return (
    <div className="member-stack">
      {users.slice(0, 3).map((user) => (
        <Avatar key={user.id} user={user} size="small" />
      ))}
      {(total ?? users.length) > 3 && (
        <span className="avatar avatar-small avatar-count">+{(total ?? users.length) - 3}</span>
      )}
    </div>
  );
}
export function SectionTitle({
  children,
  action,
  onAction,
}: {
  children: ReactNode;
  action?: string;
  onAction?: () => void;
}) {
  return (
    <div className="section-title">
      <h2>{children}</h2>
      {action && (
        <button type="button" className="text-button" onClick={onAction}>
          {action}
          <ChevronRight size={15} />
        </button>
      )}
    </div>
  );
}
export function Empty({
  icon = <Footprints size={28} />,
  title,
  children,
  action,
  onAction,
}: {
  icon?: ReactNode;
  title: string;
  children: ReactNode;
  action?: string;
  onAction?: () => void;
}) {
  return (
    <div className="empty-state">
      <span className="empty-icon">{icon}</span>
      <h3>{title}</h3>
      <p>{children}</p>
      {action && (
        <button type="button" className="button button-primary" onClick={onAction}>
          {action}
        </button>
      )}
    </div>
  );
}
export function GoalCard({
  goal,
  trainings,
  today,
  compact = false,
  onClick,
}: {
  goal: Goal;
  trainings: Training[];
  today: string;
  compact?: boolean;
  onClick?: () => void;
}) {
  const f = forecast(goal, trainings, today);
  const scale = Math.max(goal.target, f.projected, f.actual) * 1.06;
  const statuses = {
    complete: tr('Цель достигнута'),
    behind: tr('Отстаёшь'),
    ontrack: tr('Всё по плану'),
    ahead: tr('Опережаешь'),
  };
  const periodText = { week: tr('на неделю'), month: tr('на месяц'), year: tr('на год') };
  const icon =
    goal.metric === 'distance' ? (
      <Route size={17} />
    ) : goal.metric === 'duration' ? (
      <Clock3 size={17} />
    ) : (
      <Footprints size={17} />
    );
  return (
    <button
      type="button"
      className={`goal-card card ${compact ? 'compact' : ''}`}
      onClick={onClick}
      aria-label={`${tr('Цель: ')}${metricLabels[goal.metric]} ${periodText[goal.period]}. ${statuses[f.status]}`}
    >
      <div className="goal-top">
        <span className={`mini-icon ${goal.metric === 'runs' ? 'peach' : 'sage'}`}>{icon}</span>
        <span>
          {goal.groupId && <small>{goal.company || goal.groupName} · </small>}{metricLabels[goal.metric]} {periodText[goal.period]}
        </span>
        <span className={`status status-${f.status}`}>
          {f.status === 'behind' ? (
            <ArrowDownRight size={12} />
          ) : f.status === 'complete' ? (
            <Check size={12} />
          ) : (
            <ArrowUpRight size={12} />
          )}
          {statuses[f.status]}
        </span>
      </div>
      <div className="goal-number">
        <strong>{valueLabel(goal.metric, f.actual, false)}</strong>
        <span> / {valueLabel(goal.metric, goal.target)}</span>
      </div>
      <div
        className={`goal-scale progress-${f.status}`}
        role="progressbar"
        aria-label={tr('Прогресс цели')}
        aria-valuenow={Math.round(f.progress)}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <span className="goal-target-line" style={{ width: `${(goal.target / scale) * 100}%` }} />
        <span className="goal-actual-line" style={{ width: `${(f.actual / scale) * 100}%` }} />
        <span className="goal-forecast-line" style={{ width: `${(f.projected / scale) * 100}%` }} />
      </div>
      <div className="goal-bottom">
        <span className="goal-forecast-label">
          {tr('Прогноз:')}{' '}
          <b>
            {valueLabel(
              goal.metric,
              goal.metric === 'runs' ? Math.round(f.projected) : f.projected,
            )}
          </b>
        </span>
        <span className="goal-target-label">
          {tr('Цель: ')}<b>{valueLabel(goal.metric, goal.target)}</b>
        </span>
        <span>{numberRu(f.progress, 0)}%</span>
      </div>
      {!compact && (
        <p className="muted small">
          {f.remaining > 0
            ? `${tr('До цели ещё ')}${valueLabel(goal.metric, f.remaining)}${tr(' · осталось ')}${f.totalDays - f.elapsedDays}${tr(' дн.')}`
            : tr('Цель выполнена.')}
          {goal.metric === 'runs' ? tr(' Прогноз округлён для отображения.') : ''}
        </p>
      )}
    </button>
  );
}

export function Modal({
  title,
  subtitle,
  children,
  onClose,
  wide = false,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  const app = useContext(AppContext);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={`dialog ${wide ? 'dialog-wide' : ''}`}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          const r = event.currentTarget.getBoundingClientRect();
          if (
            event.clientX < r.left ||
            event.clientX > r.right ||
            event.clientY < r.top ||
            event.clientY > r.bottom
          )
            onClose();
        }
      }}
      aria-labelledby={headingId}
    >
      <div className="dialog-inner">
        <div className="sheet-handle" />
        <header className="dialog-header">
          <div>
            <h2 id={headingId}>{title}</h2>
            {subtitle && <p className="muted small">{subtitle}</p>}
          </div>
          <IconButton label={tr('Закрыть')} onClick={onClose}>
            <X size={21} />
          </IconButton>
        </header>
        <div className="dialog-body">
          <fieldset className="dialog-fields" disabled={app?.account?.saving}>
            {children}
          </fieldset>
        </div>
        {app?.toast && (
          <div className="modal-toast" role="status">
            <Check size={16} />
            {app.toast}
          </div>
        )}
      </div>
    </dialog>
  );
}
export function FormError({ text }: { text: string }) {
  return text ? (
    <p className="form-error" role="alert">
      {text}
    </p>
  ) : null;
}

export function RouteMap({
  height = 220,
  point,
  onChoose,
  showTrack = true,
  children,
}: {
  height?: number | string;
  point?: { x: number; y: number };
  onChoose?: (point: { x: number; y: number }) => void;
  showTrack?: boolean;
  children?: ReactNode;
}) {
  const mapId = useId();
  const selectPoint = (event: React.MouseEvent<HTMLDivElement>) => {
    if (!onChoose || (event.target as HTMLElement).closest('button')) return;
    const r = event.currentTarget.getBoundingClientRect();
    onChoose({
      x: Math.max(5, Math.min(95, ((event.clientX - r.left) / r.width) * 100)),
      y: Math.max(10, Math.min(85, ((event.clientY - r.top) / r.height) * 100)),
    });
  };
  return (
    <div
      className={`route-map ${onChoose ? 'map-selectable' : ''}`}
      style={{ height }}
      onClick={selectPoint}
      role={onChoose ? 'button' : undefined}
      tabIndex={onChoose ? 0 : undefined}
      aria-label={onChoose ? tr('Выбрать точку старта на схеме парка') : tr('Схематичная карта парка')}
      onKeyDown={(event) => {
        if (onChoose && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault();
          onChoose({ x: 50, y: 50 });
        }
      }}
    >
      <svg viewBox="0 0 400 280" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs>
          <pattern id={`map-dots-${mapId}`} width="14" height="14" patternUnits="userSpaceOnUse">
            <circle cx="2" cy="2" r=".65" fill="var(--map-grid)" opacity=".3" />
          </pattern>
        </defs>
        <rect width="400" height="280" fill="var(--map-land)" />
        <path
          d="M-40 256C36 228 80 198 120 140S205 89 235 30S303-23 363-45L451 0C388 15 333 30 294 91S209 133 178 191S91 289 13 310Z"
          fill="var(--map-water)"
        />
        <path
          d="M-40 256C36 228 80 198 120 140S205 89 235 30S303-23 363-45"
          stroke="var(--map-bank)"
          fill="none"
          strokeWidth="2"
        />
        <path
          d="M-10 0h174l-8 62-50 25-35 67-63 31zM224 149l71-39 105 18v152H169l12-63z"
          fill="var(--map-park)"
        />
        <rect width="400" height="280" fill={`url(#map-dots-${mapId})`} />
        <g fill="none" stroke="var(--map-road)" strokeWidth="9">
          <path d="M-20 42l113 38 71-29 57 49 124 35 75-2" />
          <path d="M39-20l27 99-31 136 67 86M320-20l-39 102 52 75-41 143" />
          <path d="M157 142l86 40 111 83M152 248l70-67 44-47" />
        </g>
        <g fill="none" stroke="var(--map-grid)" strokeWidth="1">
          <path d="M-20 42l113 38 71-29 57 49 124 35 75-2" />
          <path d="M39-20l27 99-31 136 67 86M320-20l-39 102 52 75-41 143" />
        </g>
        <g fill="var(--map-trees)">
          <circle cx="219" cy="232" r="11" />
          <circle cx="240" cy="247" r="8" />
          <circle cx="365" cy="187" r="16" />
          <circle cx="351" cy="216" r="10" />
          <circle cx="94" cy="29" r="12" />
          <circle cx="116" cy="42" r="8" />
        </g>
        {showTrack && (
          <>
            <path
              d="M214 174l30-36 45 9 26 35-29 39-53-8-19-39Z"
              stroke="white"
              strokeWidth="8"
              fill="none"
              strokeLinejoin="round"
            />
            <path
              d="M214 174l30-36 45 9 26 35-29 39-53-8-19-39Z"
              stroke="var(--map-track)"
              strokeWidth="4"
              fill="none"
              strokeLinejoin="round"
              strokeDasharray="3 0"
            />
            <circle cx="214" cy="174" r="7" fill="#dbfa55" stroke="#253457" strokeWidth="3" />
          </>
        )}
        <text x="252" y="198" fontSize="11" fontFamily="Arial, sans-serif" fill="var(--map-type)">
          {tr('Парк')}
        </text>
        <text
          x="106"
          y="192"
          transform="rotate(-51 106 192)"
          fontSize="10"
          fontFamily="Arial, sans-serif"
          fill="var(--map-type)"
        >
          {tr('Набережная')}
        </text>
      </svg>
      {point && (
        <span className="map-pin" style={{ left: `${point.x}%`, top: `${point.y}%` }}>
          <Target size={20} />
        </span>
      )}
      {children}
      <span className="map-caption">{tr('Схема парка · макет')}</span>
    </div>
  );
}

export function ProgressRing({ progress, children }: { progress: number; children: ReactNode }) {
  return (
    <div className="progress-ring" style={{ '--progress': `${progress}%` } as CSSProperties}>
      <div>{children}</div>
    </div>
  );
}
