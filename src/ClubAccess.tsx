import { tr } from './domain/i18n.ts';
import {AppDownload} from './InstallApp';
import { useEffect, useState } from 'react';
import { api, connectionMessage } from './account';
import { Modal } from './components';
import { useApp, copyText } from './store';
import { SELF_ID } from './domain/analytics';
import type { Competition, Group } from './domain/types';
export function PrivacyChoice({
  value,
  change,
  locked = false,
}: {
  value: boolean;
  change: (v: boolean) => void;
  locked?: boolean;
}) {
  return (
    <label className="field">
      <span>{tr('Кто может присоединиться')}</span>
      <select
        aria-label={tr('Доступ')}
        disabled={locked}
        value={value ? 'private' : 'public'}
        onChange={(e) => change(e.target.value === 'private')}
      >
        <option value="public">{tr('Открыто · видно всем')}</option>
        <option value="private">{tr('Частно · вход по ссылке')}</option>
      </select>
      {locked && <small>{tr('Соревнование частной группы закрыто для общего каталога.')}</small>}
    </label>
  );
}
type Person = { id: string; name: string; reason?: string };
function Moderation({ id, kind }: { id: string; kind: 'group' | 'contest' }) {
  const { commit, notify } = useApp(),
    [shown, O] = useState(false),
    [version, V] = useState(0),
    [data, D] = useState<{ members: Person[]; blocked: Person[] }>({ members: [], blocked: [] }),
    [selection, P] = useState(''),
    [why, W] = useState(''),
    [confirm, C] = useState(false),
    [error, E] = useState('');
  useEffect(() => {
    if (!shown) return;
    let live = true;
    api<typeof data>('moderation/' + kind + '/' + id)
      .then((d) => {
        if (live) {
          D(d);
          P((v) => (d.members.some((x) => x.id === v) ? v : (d.members[0]?.id ?? '')));
          E('');
        }
      })
      .catch((e) => {
        if (live) E(connectionMessage(e));
      });
    return () => {
      live = false;
    };
  }, [shown, id, kind, version]);
  async function act(userId: string, restore: boolean) {
    if (
      await commit(
        {
          type: kind === 'group' ? 'group.moderate' : 'competition.moderate',
          id,
          userId,
          reason: why,
          restore,
        },
        (s) => s,
      )
    ) {
      C(false);
      W('');
      V((v) => v + 1);
      notify(restore ? tr('Снова можно вступить') : tr('Участник исключён'));
    }
  }
  return (
    <section>
      <button className="text-button" aria-expanded={shown} onClick={() => O(!shown)}>
        {tr('Управление участниками')}
      </button>
      {shown && (
        <div className="form-stack">
          <small>
            {tr('Исключённый участник не сможет вернуться по ссылке, пока ты не разрешишь вступление.')}
          </small>
          {data.members.length > 0 ? (
            <>
              <select
                aria-label={tr('Участник для исключения')}
                value={selection}
                onChange={(e) => {
                  P(e.target.value);
                  C(false);
                }}
              >
                {data.members.map((u) => (
                  <option value={u.id} key={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
              <input
                aria-label={tr('Причина исключения')}
                placeholder={tr('Причина · необязательно')}
                maxLength={180}
                value={why}
                onChange={(e) => W(e.target.value)}
              />
              <button
                className="button button-secondary danger-text"
                onClick={() => (confirm ? void act(selection, false) : C(true))}
              >
                {confirm ? tr('Подтвердить исключение') : tr('Исключить участника')}
              </button>
              {confirm && (
                <button className="text-button" onClick={() => C(false)}>
                  {tr('Отмена')}
                </button>
              )}
            </>
          ) : (
            <small>{tr('Нет участников для исключения.')}</small>
          )}
          {data.blocked.map((x) => (
            <div key={x.id}>
              <b>{x.name}</b> {x.reason}
              <button className="text-button" onClick={() => void act(x.id, true)}>
                {tr('Разрешить вступление')}
              </button>
            </div>
          ))}
          {error && <p role="alert">{error}</p>}
        </div>
      )}
    </section>
  );
}
export function GroupOwnerAccess({ g }: { g: Group }) {
  return g.ownerId === SELF_ID ? <Moderation kind="group" id={g.id} /> : null;
}
export function ContestAccess({ c }: { c: Competition }) {
  const { commit, account, notify } = useApp(),
    [rotate, R] = useState(false);
  if (!account) return null;
  const mine = c.ownerId === SELF_ID || c.ownerId === account.snapshot.viewer.id;
  const url = c.inviteCode ? new URL('contest/' + c.inviteCode, document.baseURI).href : '';
  return (
    <section className="card form-stack" style={{ padding: 12 }}>
      <strong>{c.directoryCompanyId?tr('Соревнование внутри группы'):c.private ? tr('Частное соревнование') : tr('Открытое соревнование')}</strong>
      {c.directoryCompanyId&&<small>{tr('Участвуют подразделения компании «')}{c.directoryCompanyName}{tr('» из этой группы.')}</small>}
      {url && (
        <>
          <button
            className="text-button"
            onClick={async () =>
              notify(
                (await copyText(url))
                  ? tr('Ссылка соревнования скопирована')
                  : tr('Скопируй ссылку из поля ниже'),
              )
            }
          >
            {tr('Скопировать ссылку соревнования')}
          </button>
          <input
            readOnly
            aria-label={tr('Ссылка соревнования')}
            value={url}
            onFocus={(e) => e.target.select()}
          />
        </>
      )}
      {mine && (
        <>
          <button
            className="text-button"
            onClick={async () => {
              if (!rotate) {
                R(true);
                return;
              }
              if (await commit({ type: 'competition.rotate', id: c.id }, (s) => s)) {
                R(false);
                notify(tr('Старая ссылка больше не действует'));
              }
            }}
          >
            {rotate ? tr('Подтвердить замену ссылки') : tr('Заменить ссылку соревнования')}
          </button>
          <Moderation id={c.id} kind="contest" />
        </>
      )}
    </section>
  );
}
import {DirectoryEntry} from './DirectoryEntry';
export function ContestInvitation({ code, close }: { code: string; close: () => void }) {
  const { commit, navigate, open, state } = useApp(),
    [info, I] = useState<{
      id: string;
      title: string;
      private: boolean;
      closed: boolean;
      shared?:boolean;directories?:import('./domain/types').EntryDirectory[];rosterLocked?:boolean;
      options: { id: string; name: string }[];
    } | null>(null),
    [error, E] = useState(''),
    [bucket, B] = useState('');
  useEffect(() => {
    let live = true;
    api<NonNullable<typeof info>>('contest-invites/' + encodeURIComponent(code))
      .then((x) => {
        if (live) {
          I(x);
          B(x.options?.[0]?.id ?? '');
        }
      })
      .catch((e) => {
        if (live) E(connectionMessage(e));
      });
    return () => {
      live = false;
    };
  }, [code]);
  return (
    <Modal title={tr('Приглашение на соревнование')} onClose={close}>
      {info ? (
        <div className="form-stack">
          <h2>{info.title}</h2>
          <small>{info.private ? tr('Частное соревнование') : tr('Открытое соревнование')}</small>
          {!info.shared&&!info.closed&&!!info.options?.length && (
            <label>
              {tr('Лагерь')}
              <select value={bucket} onChange={(e) => B(e.target.value)}>
                {info.options.map((o) => (
                  <option value={o.id} key={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {info.closed?<><small>{tr('Запись закрыта.')}</small>{state.competitions.some(c=>c.id===info.id)&&<button className="button button-secondary" onClick={()=>{close();navigate('competitions');open({type:'competition-detail',id:info.id})}}>{tr('Посмотреть итоги')}</button>}</>:info.shared?<DirectoryEntry directories={info.directories??[]} locked={info.rosterLocked} submit={async(asGroup,directoryOptionId)=>{if(await commit({type:'competition.invite',code,asGroup,directoryOptionId},s=>s)){close();navigate('competitions');open({type:'competition-detail',id:info.id})}}}/>:info.rosterLocked?<small>{tr('Состав зафиксирован на старте.')}</small>:<button
            className="button button-primary"
            onClick={async () => {
              if (await commit({ type: 'competition.invite', code, bucketId: bucket }, (s) => s)) {
                close();
                navigate('competitions');
                open({ type: 'competition-detail', id: info.id });
              }
            }}
          >
            {tr('Присоединиться по ссылке')}
          </button>}
        </div>
      ) : (
        <p>{error || tr('Открываем приглашение…')}</p>
      )}
      <AppDownload compact invite={{kind:'contest',code}}/>
    </Modal>
  );
}
