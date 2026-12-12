import { tr } from './domain/i18n.ts';
import {GroupRequests} from './GroupRequests';
import {Check,ChevronDown,ShieldCheck} from 'lucide-react';
import {GroupOwnerAccess} from './ClubAccess';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { Avatar, Modal, SectionTitle, FormError } from './components';
import { SELF_ID } from './domain/analytics';
import type { Group, GroupAttribute, GroupOption } from './domain/types';
import { uid, useApp } from './store';

export function canManage(group: Group) {
  return group.ownerId === SELF_ID || !!group.adminIds?.includes(SELF_ID);
}

const newOption = (): GroupOption => ({ id: uid('value'), label: '', archived: false });

function AttributeEditor({
  group,
  attribute,
  done,
}: {
  group: Group;
  attribute?: GroupAttribute;
  done: () => void;
}) {
  const { commit } = useApp();
  const [id] = useState(() => attribute?.id ?? uid('attribute'));
  const [name, setName] = useState(attribute?.name ?? '');
  const [options, setOptions] = useState(() => attribute?.options ?? [newOption(), newOption()]);
  const [archived, setArchived] = useState(attribute?.archived ?? false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function save(event: FormEvent) {
    event.preventDefault();
    if (
      !name.trim() ||
      options.some((o) => !o.label.trim()) ||
      (!archived && options.filter((o) => !o.archived).length < 2)
    ) {
      setError(tr('Укажи название и хотя бы два действующих значения'));
      return;
    }
    setBusy(true);
    try {
      if (
        await commit(
          {
            type: 'attribute.save',
            groupId: group.id,
            id,
            name: name.trim(),
            options,
            archived,
            version: attribute?.version,
          },
          (s) => s,
        )
      )
        done();
    } finally {
      setBusy(false);
    }
  }
  function update(id: string, change: Partial<GroupOption>) {
    setOptions((list) => list.map((o) => (o.id === id ? { ...o, ...change } : o)));
  }
  return (
    <Modal title={attribute ? tr('Изменить справочник') : tr('Новый справочник')} onClose={done}>
      <form onSubmit={save} className="form-stack">
        <label className="field">
          <span>{tr('Название справочника')}</span>
          <input
            required
            maxLength={64}
            placeholder={tr('Например, Регионы')}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        {options.map((o, i) => (
          <div className="row" key={o.id}>
            <label className="field grow">
              <span>{tr('Значение ')}{i + 1}</span>
              <input
                required
                maxLength={64}
                value={o.label}
                onChange={(e) => update(o.id, { label: e.target.value })}
              />
            </label>
            {attribute?.options.some((old) => old.id === o.id) ? (
              <label className="option-toggle">
                <input
                  type="checkbox"
                  checked={o.archived}
                  onChange={(e) => update(o.id, { archived: e.target.checked })}
                />
                {tr('В архив')}
              </label>
            ) : (
              options.length > 2 && (
                <button
                  type="button"
                  className="text-button"
                  onClick={() => setOptions((list) => list.filter((v) => v.id !== o.id))}
                >
                  {tr('Убрать')}
                </button>
              )
            )}
          </div>
        ))}
        {options.length < 100 && (
          <button
            type="button"
            className="text-button"
            onClick={() => setOptions((list) => [...list, newOption()])}
          >
            {tr('Добавить значение')}
          </button>
        )}
        {attribute && (
          <label className="option-toggle">
            <input
              type="checkbox"
              checked={archived}
              onChange={(e) => setArchived(e.target.checked)}
            />
            {tr('Справочник в архиве')}
          </label>
        )}
        <FormError text={error} />
        <button type="submit" className="button button-primary" disabled={busy}>
          {tr('Сохранить')}
        </button>
      </form>
    </Modal>
  );
}

export function GroupSettings({ group,directoriesOnly=false }: { group: Group;directoriesOnly?:boolean }) {
  const { state, commit } = useApp();
  const [editing, setEditing] = useState<string | null>(null);
  const [member, setMember] = useState(''),[picking,Pick]=useState(false),[search,Search]=useState('');
  const [busy, setBusy] = useState(false);
  const attributes = group.attributes ?? [];
  const manage = canManage(group);
  const roleUsers = state.users.filter(
    (u) =>
      u.id !== SELF_ID &&
      u.id !== group.ownerId &&
      group.memberIds.includes(u.id) &&
      (group.ownerId === SELF_ID || !group.adminIds?.includes(u.id)),
  );
  const roleUser = roleUsers.find((u) => u.id === member) ?? roleUsers[0];
  const isAdmin = !!roleUser && !!group.adminIds?.includes(roleUser.id);
  async function toggleRole() {
    if (!roleUser || busy) return;
    setBusy(true);
    try {
      await commit(
        { type: 'group.admin', groupId: group.id, userId: roleUser.id, enabled: !isAdmin },
        (s) => s,
      );
    } finally {
      setBusy(false);
    }
  }
  const visible = attributes.filter((a) => manage || !a.archived);
  return (
    <>
      {(manage || visible.length > 0) && (
        <section className="group-settings">
          <SectionTitle action={manage ? tr('Создать справочник') : undefined} onAction={() => setEditing('new')}>
            {tr('Справочники группы')}
          </SectionTitle>
          {visible.map((a) => {
            const current = a.options.find((o) => o.id === a.choices[SELF_ID]);
            return (
              <div className="attribute-field" key={a.id}>
                <label className="field">
                  <span>
                    {a.name}
                    {a.archived ? tr(' · В архиве') : ''}
                  </span>
                  {!a.archived && (
                    <select
                      aria-label={a.name}
                      value={current?.id ?? ''}
                      onChange={(e) =>
                        void commit(
                          { type: 'attribute.choose', id: a.id, valueId: e.target.value || null },
                          (s) => s,
                        )
                      }
                    >
                      <option value="">{tr('Не выбрано')}</option>
                      {a.options
                        .filter((o) => !o.archived || o.id === current?.id)
                        .map((o) => (
                          <option key={o.id} value={o.id} disabled={o.archived}>
                            {o.label}
                            {o.archived ? tr(' · В архиве') : ''}
                          </option>
                        ))}
                    </select>
                  )}
                </label>
                {manage && (
                  <button
                    type="button"
                    className="text-button"
                    aria-label={tr('Изменить справочник ') + a.name}
                    onClick={() => setEditing(a.id)}
                  >
                    {tr('Изменить')}
                  </button>
                )}
              </div>
            );
          })}
        </section>
      )}
      {!directoriesOnly&&manage&&<GroupRequests key={group.id} group={group}/>}
      {!directoriesOnly&&<GroupOwnerAccess g={group}/>}
      {!directoriesOnly&&manage && roleUser && (
        <section className="group-settings">
          <SectionTitle>{tr('Администраторы')}</SectionTitle>
          <div className="role-tile">
            <button type="button" className="role-person" aria-label={tr('Выбрать участника для изменения роли · ')+roleUser.name} aria-expanded={picking} onClick={()=>{Pick(!picking);Search('')}}><Avatar user={roleUser} size="small"/><span><strong>{roleUser.name}</strong><small>{isAdmin?tr('Администратор группы'):tr('Участник группы')}</small></span><ChevronDown size={17}/></button>
            <button className={'role-action'+(isAdmin?' remove':'')} type="button" disabled={busy} onClick={()=>void toggleRole()}><ShieldCheck size={16}/>{isAdmin?tr('Снять роль'):tr('Назначить')}</button>
            {picking&&<div className="role-picker" aria-label={tr('Выбор участника')}>{roleUsers.length>5&&<input aria-label={tr('Поиск участника')} placeholder={tr('Найти участника')} value={search} onChange={e=>Search(e.target.value)}/>}<div>{roleUsers.filter(u=>u.name.toLocaleLowerCase('ru').includes(search.trim().toLocaleLowerCase('ru'))).map(u=><button type="button" key={u.id} aria-pressed={roleUser.id===u.id} onClick={()=>{setMember(u.id);Pick(false)}}><Avatar user={u} size="small"/><span>{u.name}</span>{u.id===roleUser.id&&<Check size={16}/>}</button>)}{!roleUsers.some(u=>u.name.toLocaleLowerCase('ru').includes(search.trim().toLocaleLowerCase('ru')))&&<small>{tr('Никого не нашли')}</small>}</div></div>}
          </div>
        </section>
      )}
      {editing && (
        <AttributeEditor
          group={group}
          attribute={attributes.find((a) => a.id === editing)}
          done={() => setEditing(null)}
        />
      )}
    </>
  );
}
