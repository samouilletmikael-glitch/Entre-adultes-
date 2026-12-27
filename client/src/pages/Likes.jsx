import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../App.jsx';
import { Shell, PageHead, BellButton } from '../Shell.jsx';
import { Alert, Avatar, Empty, Spinner, timeAgo } from '../ui.jsx';
import { IconHeart, IconLock, IconX } from '../icons.jsx';
import AdSlot from '../AdSlot.jsx';

export default function Likes() {
  const { me, refresh } = useAuth();
  const [tab, setTab] = useState('received');
  const [received, setReceived] = useState(null);
  const [sent, setSent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [match, setMatch] = useState(null);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    Promise.all([api('/api/likes/received'), api('/api/likes/sent')])
      .then(([r, s]) => {
        if (!alive) return;
        setReceived(r);
        setSent(s);
        setError('');
      })
      .catch((err) => {
        if (alive) setError(err.message || 'Chargement des likes impossible.');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  async function likeBack(item) {
    if (!item?.id) return;
    setBusyId(item.id);
    setNotice('');
    setError('');
    try {
      const res = await api(`/api/likes/${item.id}`, { method: 'POST', body: {} });
      const matched = Boolean(res.matched);
      setReceived((r) =>
        r ? { ...r, items: r.items.map((it) => (it.id === item.id ? { ...it, liked_back: true, matched } : it)) } : r,
      );
      setSent((s) =>
        s && typeof s.likes_remaining === 'number'
          ? { ...s, likes_remaining: Math.max(0, s.likes_remaining - 1) }
          : s,
      );
      if (matched) {
        setMatch(item);
        setNotice('');
      }
      refresh();
    } catch (err) {
      setError(err.message || 'Action impossible pour le moment.');
    } finally {
      setBusyId(null);
    }
  }

  async function unlikeSent(item) {
    setBusyId(item.id);
    setError('');
    setNotice('');
    try {
      await api(`/api/likes/${item.id}`, { method: 'DELETE' });
      setSent((s) =>
        s
          ? {
              ...s,
              items: s.items.filter((it) => it.id !== item.id),
              likes_remaining:
                typeof s.likes_remaining === 'number' && s.likes_limit
                  ? Math.min(s.likes_limit, s.likes_remaining + 1)
                  : s.likes_remaining,
            }
          : s,
      );
      refresh();
    } catch (err) {
      setError(err.message || 'Action impossible pour le moment.');
    } finally {
      setBusyId(null);
    }
  }

  const receivedItems = received?.items ?? [];
  const sentItems = sent?.items ?? [];

  return (
    <Shell stats={me.stats} user={me.user}>
      {match ? (
        <div className="match-toast" role="status">
          <Avatar src={match.avatar} name={match.display_name} size={46} ring />
          <div className="grow">
            <strong>C’est un match avec {match.display_name} !</strong>
            <Link to="/messages">Ouvrir la conversation →</Link>
          </div>
          <button type="button" className="icon-btn" onClick={() => setMatch(null)} aria-label="Fermer la notification de match">
            <IconX size={18} />
          </button>
        </div>
      ) : null}

      <div className="page">
        <PageHead
          title="Likes"
          subtitle="Les personnes qui vous ont liké et celles que vous avez likées."
          right={<BellButton unread={me.stats?.unread_notifications} />}
        />

        {error ? <Alert kind="error">{error}</Alert> : null}
        {notice ? <Alert kind="success">{notice}</Alert> : null}

        <div className="tabs" role="tablist" aria-label="Likes reçus et envoyés">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'received'}
            className={tab === 'received' ? 'active' : ''}
            onClick={() => setTab('received')}
          >
            Reçus {received ? <span className="badge badge-blush">{received.count}</span> : null}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'sent'}
            className={tab === 'sent' ? 'active' : ''}
            onClick={() => setTab('sent')}
          >
            Envoyés {sent ? <span className="badge">{sent.items.length}</span> : null}
          </button>
        </div>

        {loading && !received ? <Spinner label="Chargement des likes…" /> : null}

        {tab === 'received' && received ? (
          <>
            {received.count > 0 && !received.premium ? (
              <div className="premium-lock">
                <span>
                  <IconLock size={14} /> {received.count} like{received.count > 1 ? 's' : ''} reçu
                  {received.count > 1 ? 's' : ''} — identités et photos floutées en version gratuite.
                </span>
                <Link to="/premium">Passer Premium</Link>
              </div>
            ) : null}

            {!received.premium ? <AdSlot /> : null}

            {receivedItems.length === 0 ? (
              <Empty
                icon={<IconHeart size={26} />}
                title="Aucun like reçu pour le moment"
                text="Complétez votre profil et parcourez la découverte pour recevoir des likes."
              >
                <Link className="btn" to="/decouvrir">Découvrir des membres</Link>
              </Empty>
            ) : (
              <ul className="person-list">
                {receivedItems.map((item, index) => (
                  <li key={`${item.liked_at}-${item.id ?? `locked-${index}`}`} className="person-row">
                    <div className={item.locked ? 'locked-photo' : ''} style={{ flexShrink: 0, borderRadius: '50%' }}>
                      <Avatar src={item.avatar} name={item.display_name} size={52} />
                    </div>
                    <div className="grow">
                      {item.id ? (
                        <Link to={`/membres/${item.id}`} className="strong-link">{item.display_name}</Link>
                      ) : (
                        <strong>{item.display_name}</strong>
                      )}
                      <span className="sub">
                        {item.age} ans · {item.city} · vous a liké {timeAgo(item.liked_at)}
                      </span>
                    </div>
                    {item.locked ? (
                      <span className="lock-chip">
                        <IconLock size={13} /> Premium
                      </span>
                    ) : item.matched ? (
                      <span className="badge badge-ok">Match</span>
                    ) : (
                      <button
                        type="button"
                        className="btn small"
                        onClick={() => likeBack(item)}
                        disabled={busyId === item.id}
                        aria-label={`Liker ${item.display_name} en retour`}
                      >
                        <IconHeart size={15} /> Liker en retour
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : null}

        {tab === 'sent' && sent ? (
          <>
            {sent.premium ? (
              <div className="quota-note">
                <span>
                  <IconHeart size={14} /> Likes illimités avec votre abonnement Premium.
                </span>
              </div>
            ) : sent.likes_limit ? (
              <div className={sent.likes_remaining === 0 ? 'premium-lock' : 'quota-note'}>
                <span>
                  <IconHeart size={14} /> Il vous reste {sent.likes_remaining} like
                  {sent.likes_remaining > 1 ? 's' : ''} sur {sent.likes_limit} par 24 h.
                </span>
                <Link to="/premium">Likes illimités</Link>
              </div>
            ) : null}

            {sentItems.length === 0 ? (
              <Empty
                icon={<IconHeart size={26} />}
                title="Vous n’avez encore liké personne"
                text="Envoyez des likes depuis la découverte pour initier des matchs."
              >
                <Link className="btn" to="/decouvrir">Découvrir des membres</Link>
              </Empty>
            ) : (
              <ul className="person-list">
                {sentItems.map((item) => (
                  <li key={item.id} className="person-row">
                    <Link to={`/membres/${item.id}`} style={{ flexShrink: 0, borderRadius: '50%' }}>
                      <Avatar src={item.avatar} name={item.display_name} size={52} />
                    </Link>
                    <div className="grow">
                      <Link to={`/membres/${item.id}`} className="strong-link">{item.display_name}</Link>
                      <span className="sub">
                        {item.age} ans · {item.city} · liké {timeAgo(item.liked_at)}
                      </span>
                    </div>
                    {item.matched ? <span className="badge badge-ok">Match</span> : null}
                    <button
                      type="button"
                      className="btn small ghost"
                      onClick={() => unlikeSent(item)}
                      disabled={busyId === item.id}
                      aria-label={`Retirer le like envoyé à ${item.display_name}`}
                    >
                      Retirer
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : null}
      </div>
    </Shell>
  );
}
