import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../App.jsx';
import { Shell, PageHead, BellButton } from '../Shell.jsx';
import { Alert, Avatar, Empty, Spinner, timeAgo } from '../ui.jsx';
import { IconHeart, IconX } from '../icons.jsx';

export default function Messages() {
  const { me } = useAuth();
  const [threads, setThreads] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    api('/api/messages')
      .then((res) => {
        if (alive) {
          setThreads(res.items);
          setError('');
        }
      })
      .catch((err) => {
        if (alive) setError(err.message || 'Chargement de la messagerie impossible.');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  const items = threads ?? [];

  return (
    <Shell stats={me.stats} user={me.user}>
      <div className="page">
        <PageHead
          title="Messagerie"
          subtitle="Vos conversations privées avec vos matchs."
          right={<BellButton unread={me.stats?.unread_notifications} />}
        />

        {error ? <Alert kind="error">{error}</Alert> : null}
        {loading && !threads ? <Spinner label="Chargement des conversations…" /> : null}

        {threads && items.length === 0 && !loading ? (
          <Empty
            icon={<IconHeart size={26} />}
            title="Aucune conversation"
            text="La messagerie privée s’ouvre dès que vous likez mutuellement un membre."
          >
            <Link className="btn" to="/decouvrir">Découvrir des membres</Link>
          </Empty>
        ) : null}

        {items.length > 0 ? (
          <ul className="person-list">
            {items.map((thread) => (
              <li key={thread.id}>
                <Link to={`/messages/${thread.id}`} className="person-row thread-row">
                  <Avatar src={thread.member.avatar} name={thread.member.display_name} size={54} />
                  <div className="grow">
                    <div className="thread-top">
                      <strong>{thread.member.display_name}</strong>
                      <span className="sub">
                        {timeAgo(thread.last_message?.created_at || thread.matched_at)}
                      </span>
                    </div>
                    <span className="sub thread-preview">
                      {thread.last_message
                        ? `${thread.last_message.from_me ? 'Vous : ' : ''}${thread.last_message.body}`
                        : 'Nouveau match — écrivez le premier message !'}
                    </span>
                  </div>
                  {thread.unread > 0 ? <span className="nav-badge">{thread.unread}</span> : null}
                </Link>
              </li>
            ))}
          </ul>
        ) : null}

        {threads && items.length > 0 ? (
          <p className="page-sub" style={{ marginTop: 14, textAlign: 'center' }}>
            <IconX size={12} aria-hidden="true" /> {items.length} conversation{items.length > 1 ? 's' : ''} réservée
            {items.length > 1 ? 's' : ''} aux échanges entre membres bloqués ? Non : entre membres avec un match.
          </p>
        ) : null}
      </div>
    </Shell>
  );
}
