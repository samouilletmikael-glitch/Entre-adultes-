import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../App.jsx';
import { Shell, PageHead, BellButton } from '../Shell.jsx';
import { Alert, Avatar, Empty, Spinner, formatStamp } from '../ui.jsx';
import { IconChat, IconMore } from '../icons.jsx';
import { ThreadMenuModal } from '../moderation.jsx';

export default function Messages() {
  const { me, refresh } = useAuth();
  const [threads, setThreads] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [menuFor, setMenuFor] = useState(null);

  const load = useCallback(async (silent = false) => {
    try {
      const res = await api('/api/messages');
      setThreads(res.items);
      setError('');
      return res.items;
    } catch (err) {
      if (!silent) setError(err.message || 'Chargement de la messagerie impossible.');
      return null;
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    let alive = true;
    load(false).then((items) => {
      if (alive && items) refresh?.();
    });
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') load(true);
    }, 20000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [load, refresh]);

  const items = threads ?? [];
  const unreadTotal = items.reduce((total, thread) => total + (thread.unread || 0), 0);
  const visible = onlyUnread ? items.filter((thread) => thread.unread > 0) : items;

  async function afterDeleted(thread) {
    setMenuFor(null);
    setNotice(`Conversation avec ${thread.member.display_name} supprimée de votre liste. Elle réapparaîtra s’il vous réécrit.`);
    await load(true);
    refresh?.();
  }

  async function afterBlocked() {
    setMenuFor(null);
    setNotice('Membre bloqué. Le match et la conversation ont été retirés.');
    await load(true);
    refresh?.();
  }

  const subtitle =
    unreadTotal > 0
      ? `${unreadTotal} nouveau${unreadTotal > 1 ? 'x' : ''} message${unreadTotal > 1 ? 's' : ''} non lu${unreadTotal > 1 ? 's' : ''}`
      : 'Vos échanges privés, réservés aux matchs.';

  return (
    <Shell stats={me.stats} user={me.user}>
      <div className="page">
        <PageHead
          title="Messages"
          subtitle={subtitle}
          right={<BellButton unread={me.stats?.unread_notifications} />}
        />

        {error ? <Alert kind="error">{error}</Alert> : null}
        {notice ? <Alert kind="info">{notice}</Alert> : null}

        {threads && items.length > 0 ? (
          <div className="thread-filters">
            <button
              type="button"
              className={`chip-filter${onlyUnread ? '' : ' active'}`}
              aria-pressed={!onlyUnread}
              onClick={() => setOnlyUnread(false)}
            >
              Toutes ({items.length})
            </button>
            <button
              type="button"
              className={`chip-filter${onlyUnread ? ' active' : ''}`}
              aria-pressed={onlyUnread}
              onClick={() => setOnlyUnread(true)}
            >
              Non lues ({items.filter((thread) => thread.unread > 0).length})
            </button>
          </div>
        ) : null}

        {loading && !threads ? <Spinner label="Chargement des conversations…" /> : null}

        {threads && !loading && items.length === 0 ? (
          <Empty
            icon={<IconChat size={26} />}
            title="Aucune conversation"
            text="La messagerie privée s’ouvre automatiquement lorsque vous et un membre vous likez mutuellement."
          >
            <Link className="btn" to="/decouvrir">Découvrir des membres</Link>
          </Empty>
        ) : null}

        {threads && items.length > 0 && visible.length === 0 ? (
          <Empty icon={<IconChat size={26} />} title="Aucun message non lu" text="Toutes vos conversations sont à jour.">
            <button type="button" className="btn ghost" onClick={() => setOnlyUnread(false)}>
              Voir toutes les conversations
            </button>
          </Empty>
        ) : null}

        {visible.length > 0 ? (
          <ul className="thread-list">
            {visible.map((thread) => {
              const stamp = thread.last_message?.created_at || thread.matched_at;
              return (
                <li key={thread.id} className="thread-item">
                  <Link to={`/messages/${thread.id}`} className={`thread-row${thread.unread ? ' unread' : ''}`}>
                    <Avatar src={thread.member.avatar} name={thread.member.display_name} size={54} />
                    <div className="grow thread-info">
                      <div className="thread-top">
                        <strong className="thread-name">{thread.member.display_name}</strong>
                        <time className="thread-time" dateTime={stamp} title={formatStamp(stamp)}>
                          {formatStamp(stamp)}
                        </time>
                      </div>
                      <div className="thread-bottom">
                        <span className="thread-preview">
                          {thread.last_message
                            ? `${thread.last_message.from_me ? 'Vous : ' : ''}${thread.last_message.body}`
                            : 'Nouveau match — écrivez le premier message !'}
                        </span>
                        {thread.unread ? (
                          <span
                            className="unread-pill"
                            aria-label={`${thread.unread} message${thread.unread > 1 ? 's' : ''} non lu${thread.unread > 1 ? 's' : ''}`}
                          >
                            {thread.unread > 9 ? '9+' : thread.unread}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </Link>
                  <button
                    type="button"
                    className="icon-btn thread-more"
                    aria-label={`Actions de la conversation avec ${thread.member.display_name}`}
                    onClick={() => setMenuFor(thread)}
                  >
                    <IconMore size={18} />
                  </button>
                </li>
              );
            })}
          </ul>
        ) : null}
      </div>

      {menuFor ? (
        <ThreadMenuModal
          member={menuFor.member}
          conversationId={menuFor.id}
          onClose={() => setMenuFor(null)}
          onDeleted={() => afterDeleted(menuFor)}
          onBlocked={() => afterBlocked()}
        />
      ) : null}
    </Shell>
  );
}
