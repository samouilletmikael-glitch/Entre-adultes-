import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../App.jsx';
import { Shell, PageHead, BellButton, Badge } from '../Shell.jsx';
import { Alert, Avatar, Empty, Spinner, timeAgo } from '../ui.jsx';
import { IconChat } from '../icons.jsx';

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
          title="Messages"
          subtitle="Vos échanges privés, réservés aux matchs."
          right={<BellButton unread={me.stats?.unread_notifications} />}
        />

        {error ? <Alert kind="error">{error}</Alert> : null}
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

        {items.length > 0 ? (
          <ul className="thread-list" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {items.map((thread) => (
              <li key={thread.id}>
                <Link to={`/messages/${thread.id}`} className="thread-row">
                  <Avatar src={thread.member.avatar} name={thread.member.display_name} size={54} />
                  <div className="grow thread-info">
                    <div className="thread-top">
                      <strong>{thread.member.display_name}</strong>
                      <time className="sub" dateTime={thread.last_message?.created_at || thread.matched_at}>
                        {timeAgo(thread.last_message?.created_at || thread.matched_at)}
                      </time>
                    </div>
                    <span className="sub thread-preview">
                      {thread.last_message
                        ? `${thread.last_message.from_me ? 'Vous : ' : ''}${thread.last_message.body}`
                        : 'Nouveau match — écrivez le premier message !'}
                    </span>
                  </div>
                  <Badge count={thread.unread} />
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </Shell>
  );
}
