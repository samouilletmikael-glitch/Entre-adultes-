import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../App.jsx';
import { Shell, PageHead, BellButton } from '../Shell.jsx';
import { Alert, Avatar, Empty, Spinner } from '../ui.jsx';
import { IconLock, IconStar, IconX } from '../icons.jsx';
import MemberCard from '../MemberCard.jsx';

export default function Favorites() {
  const { me, refresh } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [match, setMatch] = useState(null);

  useEffect(() => {
    let alive = true;
    api('/api/favorites')
      .then((res) => {
        if (alive) {
          setData(res);
          setError('');
        }
      })
      .catch((err) => {
        if (alive) setError(err.message || 'Chargement des favoris impossible.');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  function patchItem(id, patch) {
    setData((d) => (d ? { ...d, items: d.items.map((it) => (it.id === id ? { ...it, ...patch } : it)) } : d));
  }

  async function removeFavorite(member) {
    setBusyId(member.id);
    setNotice(null);
    try {
      await api(`/api/favorites/${member.id}`, { method: 'DELETE' });
      setData((d) => (d ? { ...d, items: d.items.filter((it) => it.id !== member.id) } : d));
      refresh();
    } catch (err) {
      setNotice({ text: err.message || 'Action impossible pour le moment.' });
    } finally {
      setBusyId(null);
    }
  }

  async function toggleLike(member) {
    setBusyId(member.id);
    setNotice(null);
    try {
      if (member.liked) {
        await api(`/api/likes/${member.id}`, { method: 'DELETE' });
        patchItem(member.id, { liked: false, matched: false });
      } else {
        const res = await api(`/api/likes/${member.id}`, { method: 'POST', body: {} });
        patchItem(member.id, { liked: true, matched: Boolean(res.matched) });
        if (res.matched) setMatch(member);
      }
      refresh();
    } catch (err) {
      setNotice({ text: err.message || 'Action impossible pour le moment.' });
    } finally {
      setBusyId(null);
    }
  }

  const items = data?.items ?? [];
  const limitReached = Boolean(data?.limit && items.length >= data.limit);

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
          title="Favoris"
          subtitle="Vos profils enregistrés pour les retrouver en un instant."
          right={<BellButton unread={me.stats?.unread_notifications} />}
        />

        {error ? <Alert kind="error">{error}</Alert> : null}
        {notice ? <Alert kind="error">{notice.text}</Alert> : null}

        {loading && !data ? <Spinner label="Chargement des favoris…" /> : null}

        {data ? (
          <p className="result-count">
            {items.length} favori{items.length > 1 ? 's' : ''}
            {data.limit ? ` sur ${data.limit} (version gratuite)` : ' · favoris illimités avec Premium'}
          </p>
        ) : null}

        {data && data.limit && !limitReached ? (
          <p className="page-sub">
            La version gratuite permet {data.limit} favoris. <Link to="/premium">Premium (9,99 €/mois)</Link> débloque les favoris illimités.
          </p>
        ) : null}

        {limitReached ? (
          <div className="premium-lock">
            <span>
              <IconLock size={14} /> Limite de {data.limit} favoris atteinte en version gratuite.
            </span>
            <Link to="/premium">Passer Premium</Link>
          </div>
        ) : null}

        {data && items.length === 0 && !loading ? (
          <Empty
            icon={<IconStar size={26} />}
            title="Aucun favori enregistré"
            text="Touchez l’étoile d’un profil pour l’enregistrer ici et le retrouver plus tard."
          >
            <Link className="btn" to="/decouvrir">Découvrir des membres</Link>
          </Empty>
        ) : null}

        {data && items.length > 0 ? (
          <div className="member-grid">
            {items.map((member) => (
              <MemberCard
                key={member.id}
                member={member}
                onToggleLike={toggleLike}
                onToggleFavorite={removeFavorite}
                busy={busyId === member.id}
              />
            ))}
          </div>
        ) : null}
      </div>
    </Shell>
  );
}
