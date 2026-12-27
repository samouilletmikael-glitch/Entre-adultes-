import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../App.jsx';
import { Shell } from '../Shell.jsx';
import { Alert, Avatar, Empty, Spinner, clockTime, timeAgo } from '../ui.jsx';
import { IconArrowLeft, IconSend, IconChevron } from '../icons.jsx';

export default function Chat() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { me, refresh } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const bodyRef = useRef(null);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError('');
    setData(null);
    api(`/api/conversations/${id}/messages`)
      .then((res) => {
        if (!alive) return;
        setData(res);
        refresh();
      })
      .catch((err) => {
        if (alive) setError(err.message || 'Conversation introuvable.');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [id, refresh]);

  useEffect(() => {
    const el = bodyRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [data?.items?.length]);

  async function send(event) {
    event?.preventDefault();
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    setError('');
    try {
      const message = await api(`/api/conversations/${id}/messages`, { method: 'POST', body: { body } });
      setData((d) => (d ? { ...d, items: [...d.items, message] } : d));
      setText('');
    } catch (err) {
      setError(err.message || 'Envoi impossible pour le moment.');
    } finally {
      setSending(false);
    }
  }

  function onKeyDown(event) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      send();
    }
  }

  const member = data?.member;
  const items = data?.items ?? [];

  return (
    <Shell stats={me.stats} user={me.user}>
      <div className="page chat">
        <header className="chat-head">
          <button
            type="button"
            className="icon-btn"
            aria-label="Retour à la messagerie"
            onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/messages'))}
          >
            <IconArrowLeft size={22} />
          </button>
          {member ? (
            <Link to={`/membres/${member.id}`} className="chat-who">
              <Avatar src={member.avatar} name={member.display_name} size={44} />
              <span className="chat-who-text">
                <strong>{member.display_name}</strong>
                <span className="sub">{timeAgo(member.last_active)}</span>
              </span>
            </Link>
          ) : (
            <div className="grow">
              <strong>Conversation</strong>
            </div>
          )}
          {member ? (
            <Link to={`/membres/${member.id}`} className="icon-btn" aria-label={`Voir le profil de ${member.display_name}`}>
              <IconChevron size={20} />
            </Link>
          ) : null}
        </header>

        {error ? <Alert kind="error">{error}</Alert> : null}
        {loading ? <Spinner label="Chargement de la conversation…" /> : null}

        {!loading && !member ? (
          <Empty icon="✦" title="Conversation indisponible" text={error || 'Cette conversation n’existe plus.'}>
            <Link className="btn" to="/messages">Retour à la messagerie</Link>
          </Empty>
        ) : null}

        {member ? (
          <>
            <div className="chat-body" ref={bodyRef}>
              {items.length === 0 ? (
                <div className="chat-intro">
                  <Avatar src={member.avatar} name={member.display_name} size={64} ring />
                  <strong>Vous et {member.display_name} vous êtes likés !</strong>
                  <p className="sub">Écrivez le premier message pour lancer la conversation.</p>
                </div>
              ) : null}
              {items.map((message) => (
                <div key={message.id} className={`bubble-row ${message.from_me ? 'me' : 'them'}`}>
                  <div className="bubble">
                    {message.body}
                    <span className="bubble-time">{clockTime(message.created_at)}</span>
                  </div>
                </div>
              ))}
            </div>

            <form className="chat-form" onSubmit={send}>
              <textarea
                className="textarea"
                rows={1}
                maxLength={2000}
                placeholder={`Écrire à ${member.display_name}…`}
                aria-label="Votre message"
                value={text}
                onChange={(event) => setText(event.target.value)}
                onKeyDown={onKeyDown}
              />
              <button type="submit" className="send-btn" disabled={sending || !text.trim()} aria-label="Envoyer le message">
                <IconSend size={20} />
              </button>
            </form>
          </>
        ) : null}
      </div>
    </Shell>
  );
}
