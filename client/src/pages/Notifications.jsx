import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../App.jsx';
import { Shell, PageHead } from '../Shell.jsx';
import { Alert, Avatar, Empty, NOTIF_ICONS, Spinner, timeAgo } from '../ui.jsx';
import { IconBell } from '../icons.jsx';

export default function Notifications() {
  const navigate = useNavigate();
  const { me, refresh } = useAuth();
  const [items, setItems] = useState(null);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    api('/api/notifications')
      .then((res) => {
        if (!alive) return;
        setItems(res.items);
        setUnread(res.unread);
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

  async function openNotification(notif) {
    if (!notif.read) {
      setItems((list) => (list ? list.map((it) => (it.id === notif.id ? { ...it, read: true } : it)) : list));
      setUnread((n) => Math.max(0, n - 1));
      try {
        const res = await api('/api/notifications/read', { method: 'POST', body: { id: notif.id } });
        if (typeof res.unread === 'number') setUnread(res.unread);
        refresh();
      } catch {
        /* la notification reste lisible, l'état sera resynchronisé au prochain chargement */
      }
    }
    if (notif.link) navigate(notif.link);
  }

  async function markAllRead() {
    setBusy(true);
    setError('');
    try {
      const res = await api('/api/notifications/read', { method: 'POST', body: {} });
      setItems((list) => (list ? list.map((it) => ({ ...it, read: true })) : list));
      setUnread(typeof res.unread === 'number' ? res.unread : 0);
      refresh();
    } catch (err) {
      setError(err.message || 'Action impossible pour le moment.');
    } finally {
      setBusy(false);
    }
  }

  const list = items ?? [];

  return (
    <Shell stats={me.stats} user={me.user}>
      <div className="page">
        <PageHead
          title="Notifications"
          subtitle={unread > 0 ? `${unread} notification${unread > 1 ? 's' : ''} non lue${unread > 1 ? 's' : ''}.` : 'Vous êtes à jour.'}
        />

        {error ? <Alert kind="error">{error}</Alert> : null}
        {loading && !items ? <Spinner label="Chargement des notifications…" /> : null}

        {items && unread > 0 ? (
          <div className="row-between" style={{ marginBottom: 12 }}>
            <span className="sub">{list.filter((it) => !it.read).length} non lue{list.filter((it) => !it.read).length > 1 ? 's' : ''}</span>
            <button type="button" className="btn small ghost" onClick={markAllRead} disabled={busy}>
              Tout marquer comme lu
            </button>
          </div>
        ) : null}

        {items && list.length === 0 && !loading ? (
          <Empty
            icon={<IconBell size={26} />}
            title="Aucune notification"
            text="Vous serez prévenu ici des likes, matchs, messages et ajouts en favoris."
          >
            <Link className="btn" to="/decouvrir">Découvrir des membres</Link>
          </Empty>
        ) : null}

        {list.map((notif) =>
          notif.link ? (
            <Link
              key={notif.id}
              to={notif.link}
              className={`notif${notif.read ? '' : ' unread'}`}
              onClick={(event) => {
                event.preventDefault();
                openNotification(notif);
              }}
            >
              <span className="notif-icon">{NOTIF_ICONS[notif.type] || '•'}</span>
              <span className="grow">
                <span className="notif-body">{notif.body}</span>
                <time className="sub" dateTime={notif.created_at}>{timeAgo(notif.created_at)}</time>
              </span>
              {!notif.read ? <span className="unread-pill" aria-label="Non lue" /> : null}
            </Link>
          ) : (
            <button
              key={notif.id}
              type="button"
              className={`notif${notif.read ? '' : ' unread'}`}
              onClick={() => openNotification(notif)}
            >
              <span className="notif-icon">{NOTIF_ICONS[notif.type] || '•'}</span>
              <span className="grow">
                <span className="notif-body">{notif.body}</span>
                <time className="sub" dateTime={notif.created_at}>{timeAgo(notif.created_at)}</time>
              </span>
              {!notif.read ? <span className="unread-pill" aria-label="Non lue" /> : null}
            </button>
          ),
        )}
      </div>
    </Shell>
  );
}
