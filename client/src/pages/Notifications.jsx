import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../App.jsx';
import { Shell, PageHead } from '../Shell.jsx';
import { Alert, Avatar, Empty, Modal, NOTIF_ICONS, Spinner, timeAgo } from '../ui.jsx';
import { IconBell, IconCheck, IconLock, IconTrash } from '../icons.jsx';

/**
 * Centre de notifications : liste des alertes (match, message, like selon
 * l'abonnement), compteur de non-lues, filtres Toutes / Non lues, marquage
 * comme lu (une seule ou toutes) et suppression (une seule ou toutes).
 */
export default function Notifications() {
  const navigate = useNavigate();
  const { me, refresh } = useAuth();
  const [items, setItems] = useState(null);
  const [unread, setUnread] = useState(0);
  const [filter, setFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await api('/api/notifications');
      setItems(res.items);
      setUnread(typeof res.unread === 'number' ? res.unread : 0);
      setError('');
    } catch (err) {
      setError(err.message || 'Chargement des notifications impossible.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let alive = true;
    api('/api/notifications')
      .then((res) => {
        if (!alive) return;
        setItems(res.items);
        setUnread(typeof res.unread === 'number' ? res.unread : 0);
        setError('');
      })
      .catch((err) => {
        if (alive) setError(err.message || 'Chargement des notifications impossible.');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  // Resynchronise à chaque retour sur l'onglet (nouvelles alertes reçues entre-temps).
  useEffect(() => {
    function onVisibility() {
      if (document.visibilityState === 'visible') load();
    }
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [load]);

  async function openNotification(notif) {
    if (!notif.read) {
      markRead(notif);
    }
    if (notif.link) navigate(notif.link);
  }

  async function markRead(notif) {
    if (notif.read || busy) return;
    const previousItems = items;
    const previousUnread = unread;
    setError('');
    setItems((list) => (list ? list.map((it) => (it.id === notif.id ? { ...it, read: true } : it)) : list));
    setUnread(Math.max(0, previousUnread - 1));
    try {
      const res = await api('/api/notifications/read', { method: 'POST', body: { id: notif.id } });
      if (typeof res.unread === 'number') setUnread(res.unread);
      refresh?.();
    } catch (err) {
      setItems(previousItems);
      setUnread(previousUnread);
      setError(err.message || 'Action impossible pour le moment.');
    }
  }

  async function markAllRead() {
    if (busy || unread === 0) return;
    const previousItems = items;
    const previousUnread = unread;
    setBusy('read-all');
    setError('');
    setItems((list) => (list ? list.map((it) => ({ ...it, read: true })) : list));
    setUnread(0);
    try {
      const res = await api('/api/notifications/read', { method: 'POST', body: {} });
      if (typeof res.unread === 'number') setUnread(res.unread);
      refresh?.();
    } catch (err) {
      setItems(previousItems);
      setUnread(previousUnread);
      setError(err.message || 'Action impossible pour le moment.');
    } finally {
      setBusy('');
    }
  }

  async function removeOne(notif) {
    if (busy) return;
    const previousItems = items;
    const previousUnread = unread;
    setBusy(`delete:${notif.id}`);
    setError('');
    setItems((list) => (list ? list.filter((it) => it.id !== notif.id) : list));
    if (!notif.read) setUnread(Math.max(0, previousUnread - 1));
    try {
      const res = await api(`/api/notifications/${notif.id}`, { method: 'DELETE' });
      if (typeof res.unread === 'number') setUnread(res.unread);
      refresh?.();
    } catch (err) {
      setItems(previousItems);
      setUnread(previousUnread);
      setError(err.message || 'Suppression impossible pour le moment.');
    } finally {
      setBusy('');
    }
  }

  async function clearAll() {
    if (busy) return;
    setBusy('clear');
    setError('');
    try {
      await api('/api/notifications', { method: 'DELETE' });
      setItems([]);
      setUnread(0);
      setConfirmClear(false);
      refresh?.();
    } catch (err) {
      setError(err.message || 'Suppression impossible pour le moment.');
      setConfirmClear(false);
    } finally {
      setBusy('');
    }
  }

  const list = items ?? [];
  const unreadList = list.filter((it) => !it.read);
  const shown = filter === 'unread' ? unreadList : list;

  return (
    <Shell stats={me.stats} user={me.user}>
      <div className="page">
        <PageHead
          title="Notifications"
          subtitle={
            unread > 0
              ? `${unread} notification${unread > 1 ? 's' : ''} non lue${unread > 1 ? 's' : ''}`
              : 'Vous êtes à jour.'
          }
        />

        {error ? <Alert kind="error">{error}</Alert> : null}
        {loading && !items ? <Spinner label="Chargement des notifications…" /> : null}

        {items ? (
          <div className="notif-toolbar">
            <div className="thread-filters" aria-label="Filtrer les notifications">
              <button
                type="button"
                className={`chip-filter${filter === 'all' ? ' active' : ''}`}
                aria-pressed={filter === 'all'}
                onClick={() => setFilter('all')}
              >
                Toutes ({list.length})
              </button>
              <button
                type="button"
                className={`chip-filter${filter === 'unread' ? ' active' : ''}`}
                aria-pressed={filter === 'unread'}
                onClick={() => setFilter('unread')}
              >
                Non lues ({unreadList.length})
              </button>
            </div>
            {list.length > 0 ? (
              <div className="notif-toolbar-actions">
                <button
                  type="button"
                  className="btn small ghost"
                  onClick={markAllRead}
                  disabled={unreadList.length === 0 || busy !== ''}
                >
                  <IconCheck size={15} />
                  Tout marquer comme lu
                </button>
                <button
                  type="button"
                  className="btn small danger"
                  onClick={() => setConfirmClear(true)}
                  disabled={busy !== ''}
                >
                  <IconTrash size={15} />
                  Tout supprimer
                </button>
              </div>
            ) : null}
          </div>
        ) : null}

        {items && list.length === 0 ? (
          <Empty
            icon={<IconBell size={26} />}
            title="Aucune notification"
            text="Vous serez prévenu ici d’un nouveau match, d’un nouveau message et des likes reçus."
          >
            <Link className="btn" to="/decouvrir">Découvrir des membres</Link>
          </Empty>
        ) : null}

        {items && list.length > 0 && shown.length === 0 ? (
          <Empty
            icon={<IconCheck size={26} />}
            title="Tout est lu"
            text="Vous avez pris connaissance de toutes vos notifications."
          >
            <button type="button" className="btn ghost" onClick={() => setFilter('all')}>
              Voir toutes les notifications
            </button>
          </Empty>
        ) : null}

        {shown.length > 0 ? (
          <ul className="notif-list" aria-label="Vos notifications">
            {shown.map((notif) => (
              <li key={notif.id} className={`notif-item${notif.read ? '' : ' unread'}`}>
                <button
                  type="button"
                  className="notif-main"
                  onClick={() => openNotification(notif)}
                  aria-label={`${notif.read ? '' : 'Non lue : '}${notif.body} (${timeAgo(notif.created_at)})`}
                >
                  {notif.actor && !notif.locked ? (
                    <span className="notif-avatar">
                      <Avatar src={notif.actor.avatar} name={notif.actor.display_name} size={44} />
                      <span className="notif-kind" aria-hidden="true">{NOTIF_ICONS[notif.type] || '•'}</span>
                    </span>
                  ) : (
                    <span className="notif-icon" aria-hidden="true">
                      {notif.locked ? <IconLock size={18} /> : (NOTIF_ICONS[notif.type] || '•')}
                    </span>
                  )}
                  <span className="notif-text">
                    <span className="notif-body">{notif.body}</span>
                    <span className="notif-time">
                      {notif.locked ? <span className="notif-tag">Premium</span> : null}
                      <time dateTime={notif.created_at}>{timeAgo(notif.created_at)}</time>
                    </span>
                  </span>
                  {!notif.read ? <span className="unread-dot" aria-label="Non lue" /> : null}
                </button>
                <div className="notif-actions">
                  {!notif.read ? (
                    <button
                      type="button"
                      className="icon-btn small"
                      aria-label={`Marquer comme lue : ${notif.body}`}
                      title="Marquer comme lue"
                      onClick={() => markRead(notif)}
                      disabled={busy !== ''}
                    >
                      <IconCheck size={17} />
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="icon-btn small"
                    aria-label={`Supprimer la notification : ${notif.body}`}
                    title="Supprimer"
                    onClick={() => removeOne(notif)}
                    disabled={busy !== ''}
                  >
                    <IconTrash size={17} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        ) : null}

        {confirmClear ? (
          <Modal title="Supprimer toutes les notifications" onClose={() => busy !== 'clear' && setConfirmClear(false)}>
            <p className="sub" style={{ marginBottom: 14 }}>
              {list.length} notification{list.length > 1 ? 's' : ''} ser{list.length > 1 ? 'ont' : 'a'} définitivement supprimée{list.length > 1 ? 's' : ''} de votre centre. Les nouvelles alertes continueront d’arriver.
            </p>
            <div className="row-between">
              <button type="button" className="btn ghost" onClick={() => setConfirmClear(false)} disabled={busy === 'clear'}>
                Annuler
              </button>
              <button type="button" className="btn danger" onClick={clearAll} disabled={busy === 'clear'}>
                {busy === 'clear' ? 'Suppression…' : 'Tout supprimer'}
              </button>
            </div>
          </Modal>
        ) : null}
      </div>
    </Shell>
  );
}
