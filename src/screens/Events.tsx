import { tr } from '../domain/i18n.ts';
import {eventClock} from '../domain/event-time';
import {
  ArrowRight,
  CalendarDays,
  Check,
  ChevronRight,
  Clock3,
  Flag,
  MapPin,
  Navigation,
  Plus,
  Route,
  Users,
} from 'lucide-react';
import { useState } from 'react';
import { Empty, IconButton, MemberStack, RouteMap, Segmented } from '../components';
import { displayDate, SELF_ID, totals, valueLabel } from '../domain/analytics';
import { useApp } from '../store';

export function Events() {
  const { state, setState, today, open, notify } = useApp();
  const [tab, setTab] = useState<'upcoming' | 'finished'>('upcoming');
  const events = state.events
    .filter(
      (event) =>
        event.status === tab &&
        state.groups.some(
          (group) => group.id === event.groupId && group.memberIds.includes(SELF_ID),
        ),
    )
    .sort((a, b) =>
      tab === 'upcoming' ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date),
    );
  function join(id: string) {
    const event = state.events.find((e) => e.id === id)!;
    const joined = event.participantIds.includes(SELF_ID);
    setState((current) => ({
      ...current,
      events: current.events.map((e) =>
        e.id === id
          ? {
              ...e,
              participantIds: joined
                ? e.participantIds.filter((u) => u !== SELF_ID)
                : [...e.participantIds, SELF_ID],
            }
          : e,
      ),
    }));
    notify(joined ? tr('Участие отменено') : tr('Ты в списке. До встречи на старте!'));
  }
  return (
    <div className="page">
      <div className="page-title">
        <div>
          <h1>{tr('Забеги')}</h1>
        </div>
        <IconButton
          label={tr('Создать забег')}
          className="filled"
          onClick={() => open({ type: 'event' })}
        >
          <Plus size={22} />
        </IconButton>
      </div>
      <Segmented
        value={tab}
        onChange={setTab}
        label={tr('События')}
        options={[
          { value: 'upcoming', label: tr('Предстоящие') },
          { value: 'finished', label: tr('Итоги забегов') },
        ]}
      />
      <div className="events-list">
        {events.map((event) => {
          const joined = event.participantIds.includes(SELF_ID);
          const summary = totals(state.trainings.filter((t) => t.eventId === event.id));
          return (
            <article className="card event-card" key={event.id}>
              <button
                type="button"
                className="event-map-button"
                aria-label={`${tr('Открыть забег ')}${event.title}`}
                onClick={() => open({ type: 'event-detail', id: event.id })}
              >
                <RouteMap height={175} point={event.point} />
                <span className="event-map-date">
                  <b>{displayDate(eventClock(event).date, { day: 'numeric' })}</b>
                  <span>{displayDate(eventClock(event).date, { month: 'short' })}</span>
                </span>
                <span
                  className={`event-map-badge ${event.status === 'finished' ? 'finished' : ''}`}
                >
                  {event.status === 'finished' ? (
                    <>
                      <Check size={12} />
                      {tr('Завершён')}
                    </>
                  ) : (
                    <>
                      <Users size={12} />
                      {event.participantIds.length}{tr(' с нами')}
                    </>
                  )}
                </span>
              </button>
              <div className="event-card-content">
                <button
                  type="button"
                  className="event-title-button"
                  onClick={() => open({ type: 'event-detail', id: event.id })}
                >
                  <h2>{event.title}</h2>
                  <ChevronRight size={18} />
                </button>
                <div className="event-meta">
                  <span>
                    <Clock3 size={14} />
                    {eventClock(event).clock}
                  </span>
                  <span>
                    <Route size={14} />
                    {event.distanceKm}{tr(' км')}
                  </span>
                  <span>
                    <MapPin size={14} />
                    {event.location.split(' · ')[0]}
                  </span>
                </div>
                {event.status === 'finished' ? (
                  <div className="event-card-summary">
                    <strong>{valueLabel('distance', summary.distance)}</strong>
                    <span>
                      {tr('вместе ·')}{' '}
                      {
                        new Set(
                          state.trainings
                            .filter((t) => t.eventId === event.id)
                            .map((t) => t.userId),
                        ).size
                      }{' '}
                      {tr('финишировали')}
                    </span>
                    <button
                      type="button"
                      className="text-button"
                      onClick={() => open({ type: 'event-detail', id: event.id })}
                    >
                      {tr('Итоги')}
                      <ArrowRight size={14} />
                    </button>
                  </div>
                ) : (
                  <div className="row between event-card-footer">
                    <MemberStack
                      users={state.users.filter((u) => event.participantIds.includes(u.id))}
                    />
                    <button
                      type="button"
                      className={`button button-small ${joined ? 'button-secondary' : 'button-primary'}`}
                      onClick={() => join(event.id)}
                      disabled={event.date < today}
                    >
                      {joined ? (
                        <>
                          <Check size={15} />{tr('Я участвую')}
                        </>
                      ) : (
                        <>
                          {tr('Присоединиться')}
                          <Plus size={15} />
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>
            </article>
          );
        })}
      </div>
      {!events.length && (
        <Empty
          icon={<CalendarDays size={28} />}
          title={tab === 'upcoming' ? tr('Встретимся на старте?') : tr('История ещё впереди')}
          action={tab === 'upcoming' ? tr('Создать забег') : undefined}
          onAction={() => open({ type: 'event' })}
        >
          {tab === 'upcoming'
            ? tr('Отметь место встречи и позови свою команду.')
            : tr('Здесь будут ваши общие километры и личные результаты.')}
        </Empty>
      )}
    </div>
  );
}

export function ActivityMap() {
  const { state, open, today, navigate } = useApp();
  const [layer, setLayer] = useState<'own' | 'group' | 'events'>('events');
  const events = state.events.filter(
    (e) =>
      e.status === 'upcoming' &&
      e.date >= today &&
      state.groups.some((g) => g.id === e.groupId && g.memberIds.includes(SELF_ID)),
  );
  return (
    <div className="page map-page">
      <div className="page-title">
        <div>
          <h1>{tr('Карта активности')}</h1>
        </div>
        <span className="mini-icon sage">
          <Navigation size={20} />
        </span>
      </div>
      <Segmented
        value={layer}
        onChange={setLayer}
        label={tr('Слои карты')}
        options={[
          { value: 'own', label: tr('Мои пробежки') },
          { value: 'group', label: tr('Команда') },
          { value: 'events', label: tr('Забеги') },
        ]}
      />
      <div className="full-map-wrap">
        <RouteMap height="clamp(225px, 55dvh, 640px)" showTrack={layer !== 'events'}>
          {layer === 'events' &&
            events.map((event) => (
              <button
                type="button"
                key={event.id}
                className="event-map-marker"
                style={{ left: `${(event.point?.x??50)}%`, top: `${(event.point?.y??50)}%` }}
                onClick={() => open({ type: 'event-detail', id: event.id })}
                aria-label={`${event.title}, ${event.participantIds.length}${tr(' участников')}`}
              >
                <Flag size={18} />
                <span>{event.participantIds.length}</span>
              </button>
            ))}
          <span className="map-view-label">{tr('2D · предпросмотр')}</span>
        </RouteMap>
      </div>
      {layer === 'events' ? (
        <>
          <div className="row between map-caption-row">
            <h2>{tr('Ближайшие старты')}</h2>
            <button type="button" className="text-button" onClick={() => open({ type: 'event' })}>
              {tr('Создать')}
              <Plus size={14} />
            </button>
          </div>
          {events.map((event) => (
            <button
              type="button"
              className="card map-event-row"
              key={event.id}
              onClick={() => open({ type: 'event-detail', id: event.id })}
            >
              <span className="mini-icon sage">
                <Flag size={20} />
              </span>
              <span>
                <strong>{event.title}</strong>
                <small>
                  {displayDate(eventClock(event).date)} · {eventClock(event).clock} · {event.participantIds.length}{tr(' с нами')}
                </small>
              </span>
              <ChevronRight size={17} />
            </button>
          ))}
        </>
      ) : (
        <div className="info-card">
          <Route size={21} />
          <div>
            <strong>{layer === 'own' ? tr('Твои маршруты') : tr('Рядом со своими')}</strong>
            <p>
              {tr('На схеме показан пример трека. Настоящая карта, GPS и видимость маршрутов группы подключаются на этапе MVP.')}
            </p>
            <button type="button" className="text-button" onClick={() => navigate('trainings')}>
              {tr('Мои тренировки')}
              <ArrowRight size={14} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
