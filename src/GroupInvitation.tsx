import { tr } from './domain/i18n.ts';
import {AppDownload} from './InstallApp';
import { useEffect, useState } from 'react';
import { Modal } from './components';
import { api, connectionMessage } from './account';
import { useApp } from './store';
export function GroupInvitation({ code, onClose }: { code: string; onClose: () => void }) {
  const { commit, navigate, setGroupId, setGroupTab, account, state,notify } = useApp();
  const [info, setInfo] = useState<{ id: string; name: string; members: number; approval?:boolean } | null>(null),
    [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    setError('');
    setInfo(null);
    api<{ id: string; name: string; members: number; approval?:boolean }>('invites/' + encodeURIComponent(code))
      .then((g) => {
        if (active) setInfo(g);
      })
      .catch((e) => {
        if (active) setError(connectionMessage(e));
      });
    return () => {
      active = false;
    };
  }, [code]);
  async function accept() {
    if (!info) return;
    if (!(await commit({ type: 'group.join', code }, (s) => s))) return;
    if(info.approval&&!state.groups.some(g=>g.id===info.id)){notify(tr('Заявка отправлена администратору'));onClose();return;}
    setGroupId(info.id);
    setGroupTab('rating');
    navigate('groups');
    onClose();
  }
  return (
    <Modal title={tr('Приглашение в группу')} onClose={onClose}>
      <div className="detail-stack">
        {info ? (
          <>
            <h2>{info.name}</h2>
            <p>{tr('Участников: ')}{info.members}{info.approval ? tr(' · Вступление по заявке') : ''}</p>
            <button className="button button-primary" disabled={account?.saving||state.joinRequests?.some(r=>r.id===info.id)} onClick={accept}>
              {state.groups.some((g) => g.id === info.id)
                ? tr('Открыть группу')
                : state.joinRequests?.some(r=>r.id===info.id)?tr('Заявка отправлена'):info.approval?tr('Подать заявку'):tr('Присоединиться к группе')}
            </button>
          </>
        ) : (
          <p role="status">{error || tr('Загружаем приглашение…')}</p>
        )}
        <AppDownload compact invite={{kind:'join',code}}/>
      </div>
    </Modal>
  );
}
