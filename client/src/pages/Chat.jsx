import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../App.jsx';
import { BellButton, Shell } from '../Shell.jsx';
import { Alert, Avatar, Empty, Spinner, clockTime, dayKey, formatDay, formatStamp, timeAgo } from '../ui.jsx';
import { IconArrowLeft, IconMore, IconSend } from '../icons.jsx';
import { ThreadMenuModal } from '../moderation.jsx';

export default function Chat() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { me, refresh } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [firstUnreadId, setFirstUnreadId] = useState(null);
  const bodyRef = useRef(null);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError('');
    setNotice('');
    setData(null);
    setFirstUnreadId(null);
    setMenuOpen(false);
    api(`/api/conversations/${id}/messages`)
      .then((res) => {
        if (!alive) return;
        setData(res);
        setFirstUnreadId(res.first_unread_id ?? null);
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

  // Reçoit les nouveaux messages pendant que la conversation reste ouverte.
  const memberId = data?.member?.id;
  useEffect(() => {
    if (!memberId) return undefined;
    let alive = true;
    const timer = setInterval(async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const res = await api(`/api/conversations/${id}/messages`);
        if (!alive) return;
        setData((current) => {
          if (!current) return current;
          const lastKnown = current.items[current.items.length - 1]?.id ?? 0;
          const lastIncoming = res.items[res.items.length - 1]?.id ?? 0;
          if (lastIncoming <= lastKnown) return current;
          return { ...current, items: res.items, member: res.member };
        });
      } catch {
        /* reprise au prochain passage */
      }
    }, 12000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [id, memberId]);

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
      setData((current) => (current ? { ...current, items: [...current.items, message] } : current));
      setFirstUnreadId(null);
      setText('');
      refresh?.();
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

  const rows = [];
  let lastDay = '';
  for (const message of items) {
    const key = dayKey(message.created_at);
    if (key !== lastDay) {
      rows.push(
        <div className="chat-day" key={`day-${key}-${message.id}`}>
          {formatDay(message.created_at)}
        </div>,
      );
      lastDay = key;
    }
    if (firstUnreadId && message.id === firstUnreadId) {
      rows.push(
        <div className="chat-day unread-divider" key="unread-divider">
          Nouveaux messages
        </div>,
      );
    }
    rows.push(
      <div key={message.id} className={`bubble-row ${message.from_me ? 'me' : 'them'}`}>
        <div className={`bubble ${message.from_me ? 'me' : 'them'}`} title={formatStamp(message.created_at)}>
          <span className="bubble-text">{message.body}</span>
          <span className="bubble-time">{clockTime(message.created_at)}</span>
        </div>
      </div>,
    );
  }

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
                <span className="sub">
                  {member.city ? `${member.city} · ` : ''}
                  {timeAgo(member.last_active)}
                </span>
              </span>
            </Link>
          ) : (
            <div className="grow">
              <strong>Conversation</strong>
            </div>
          )}
          <BellButton unread={me.stats?.unread_notifications || 0} />
          {member ? (
            <button
              type="button"
              className="icon-btn"
              aria-label={`Actions de la conversation avec ${member.display_name}`}
              onClick={() => setMenuOpen(true)}
            >
              <IconMore size={20} />
            </button>
          ) : null}
        </header>

        {error ? <Alert kind="error">{error}</Alert> : null}
        {notice ? <Alert kind="info">{notice}</Alert> : null}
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
              {rows}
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

      {menuOpen && member ? (
        <ThreadMenuModal
          member={member}
          conversationId={id}
          onClose={() => setMenuOpen(false)}
          onDeleted={() => {
            refresh?.();
            navigate('/messages', { replace: true });
          }}
          onBlocked={() => {
            refresh?.();
            navigate('/messages', { replace: true });
          }}
          onReported={() => setNotice('Signalement envoyé. Notre équipe l’examine de façon confidentielle.')}
        />
      ) : null}
    </Shell>
  );
}
