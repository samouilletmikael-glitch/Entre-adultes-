import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from './api.js';
import { useAuth } from './App.jsx';
import { Alert, Avatar, Empty, Modal, RELATION_LABELS, Spinner } from './ui.jsx';
import { IconHeart, IconHeartFill, IconPin, IconSpark, IconUndo, IconX } from './icons.jsx';

const DECK_SIZE = 12;

export default function Deck({ onSwitchSearch }) {
  const { me, refresh } = useAuth();
  const [items, setItems] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [hasMore, setHasMore] = useState(false);
  const [passedCount, setPassedCount] = useState(0);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [photo, setPhoto] = useState(0);
  const [match, setMatch] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api(`/api/deck?limit=${DECK_SIZE}`);
      setItems(res.items || []);
      setHasMore(Boolean(res.has_more));
      setPassedCount(res.passed_count || 0);
      setPhoto(0);
    } catch (err) {
      setError(err.message || 'Chargement des profils impossible pour le moment.');
    } finally {
      setLoading(false);
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const current = items[0] || null;
  const photos = current ? (current.photos?.length ? current.photos : current.avatar ? [current.avatar] : []) : [];
  const totalPhotos = photos.length;
  const safePhoto = totalPhotos ? Math.min(photo, totalPhotos - 1) : 0;

  // Recharge automatiquement la file quand elle se vide mais que d'autres profils existent.
  useEffect(() => {
    if (loaded && !loading && items.length === 0 && hasMore) load();
  }, [loaded, loading, items.length, hasMore, load]);

  function shift(extraPassed = 0) {
    setItems((prev) => prev.slice(1));
    setPhoto(0);
    if (extraPassed) setPassedCount((n) => n + extraPassed);
  }

  async function like() {
    if (!current || busy) return;
    const target = current;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      let res;
      try {
        res = await api(`/api/likes/${target.id}`, { method: 'POST', body: {} });
      } catch (err) {
        if (err.status === 409 && err.code === 'ALREADY_LIKED') {
          shift();
          setNotice('Vous avez déjà liké ce profil : il a été retiré du deck.');
          return;
        }
        throw err;
      }
      shift();
      if (res.matched) {
        setMatch({ member: target, conversationId: res.conversation_id ?? null });
      } else {
        setNotice(`Like envoyé à ${target.display_name}. Un match sera créé automatiquement si la personne vous like aussi.`);
      }
      refresh();
    } catch (err) {
      setError(err.message || 'Action impossible pour le moment.');
    } finally {
      setBusy(false);
    }
  }

  async function pass() {
    if (!current || busy) return;
    const target = current;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      try {
        await api(`/api/passes/${target.id}`, { method: 'POST', body: {} });
      } catch (err) {
        if (err.status === 409 && err.code === 'ALREADY_LIKED') {
          setNotice('Ce profil figure déjà dans vos likes : retirez votre like depuis son profil pour pouvoir le passer.');
          return;
        }
        throw err;
      }
      shift(1);
      refresh();
    } catch (err) {
      setError(err.message || 'Action impossible pour le moment.');
    } finally {
      setBusy(false);
    }
  }

  async function resetPasses() {
    if (busy) return;
    setBusy(true);
    setResetting(true);
    setError('');
    setNotice('');
    try {
      await api('/api/passes', { method: 'DELETE' });
      await load();
      setNotice('Les profils passés sont de nouveau proposés.');
    } catch (err) {
      setError(err.message || 'Action impossible pour le moment.');
    } finally {
      setResetting(false);
      setBusy(false);
    }
  }

  // Raccourcis clavier (utiles aussi pour les tests d'accessibilité sur ordinateur).
  useEffect(() => {
    function onKey(e) {
      const el = e.target;
      const tag = el?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el?.isContentEditable) return;
      if (match || !current || busy) return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        pass();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        like();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const initial = current ? String(current.display_name || '?').trim().charAt(0).toUpperCase() : '?';
  const relation = current ? RELATION_LABELS?.[current.relation_type] : '';

  return (
    <section className="deck" aria-label="Rencontres à découvrir">
      {error ? <Alert kind="error">{error}</Alert> : null}
      {notice ? <Alert kind="success">{notice}</Alert> : null}
      {loading && !loaded ? <Spinner label="Recherche de profils pour vous…" /> : null}

      {loaded && !current && !loading ? (
        <Empty
          icon={<IconSpark size={26} />}
          title={passedCount > 0 ? 'Vous avez parcouru tous les profils' : 'Aucun nouveau profil pour le moment'}
          text={
            passedCount > 0
              ? `${passedCount} profil${passedCount > 1 ? 's' : ''} passé${passedCount > 1 ? 's' : ''}. Revenez-les voir pour leur donner une seconde chance, ou élargissez votre recherche.`
              : 'De nouveaux membres arrivent régulièrement. En attendant, recherchez un profil précis ou consultez vos matchs.'
          }
        >
          {passedCount > 0 ? (
            <button type="button" className="btn" onClick={resetPasses} disabled={busy}>
              <IconUndo size={17} />
              {resetting ? 'Chargement…' : `Revoir les profils passés (${passedCount})`}
            </button>
          ) : null}
          <button type="button" className="btn ghost" onClick={() => onSwitchSearch?.()}>
            Rechercher un membre
          </button>
          <Link className="btn ghost" to="/matchs">
            Voir mes matchs
          </Link>
        </Empty>
      ) : null}

      {current ? (
        <article className="deck-card" key={current.id}>
          <div className="deck-photo">
            {totalPhotos ? (
              <img src={photos[safePhoto]} alt={`Photo de ${current.display_name}`} draggable="false" />
            ) : (
              <span className="deck-photo-fallback" aria-hidden="true">
                {initial}
              </span>
            )}
            <div className="deck-photo-top">
              <div className="deck-flags">
                {current.is_premium ? <span className="deck-flag gold">★ Premium</span> : null}
                {current.likes_me ? <span className="deck-flag rose">Vous a liké</span> : null}
              </div>
              {totalPhotos > 1 ? (
                <div className="deck-dots">
                  {photos.map((src, i) => (
                    <button
                      key={src || i}
                      type="button"
                      className={`deck-dot${i === safePhoto ? ' active' : ''}`}
                      onClick={() => setPhoto(i)}
                      aria-label={`Photo ${i + 1} sur ${totalPhotos}`}
                    />
                  ))}
                </div>
              ) : null}
            </div>
            {totalPhotos > 1 ? (
              <>
                <button
                  type="button"
                  className="deck-photo-btn prev"
                  onClick={() => setPhoto((safePhoto - 1 + totalPhotos) % totalPhotos)}
                  aria-label="Photo précédente"
                >
                  ‹
                </button>
                <button
                  type="button"
                  className="deck-photo-btn next"
                  onClick={() => setPhoto((safePhoto + 1) % totalPhotos)}
                  aria-label="Photo suivante"
                >
                  ›
                </button>
              </>
            ) : null}
          </div>

          <div className="deck-body">
            <h2 className="deck-name">
              {current.display_name}
              <span>{current.age} ans</span>
            </h2>
            <p className="deck-meta">
              <IconPin size={15} />
              <span>
                {current.city}
                {relation ? ` · ${relation}` : ''}
              </span>
            </p>
            {current.bio ? <p className="deck-bio">{current.bio}</p> : null}
            {current.prefs?.length ? (
              <div className="deck-chips">
                {current.prefs.slice(0, 5).map((p) => (
                  <span key={p} className="deck-chip">
                    {p}
                  </span>
                ))}
              </div>
            ) : null}
            <Link className="deck-profile-link" to={`/membres/${current.id}`}>
              Voir le profil complet
            </Link>
          </div>

          <div className="deck-actions">
            <button
              type="button"
              className="deck-action pass"
              onClick={pass}
              disabled={busy}
              aria-label={`Passer le profil de ${current.display_name}`}
            >
              <IconX size={24} />
              <span>Passer</span>
            </button>
            <button
              type="button"
              className="deck-action like"
              onClick={like}
              disabled={busy}
              aria-label={`Aimer le profil de ${current.display_name}`}
            >
              <IconHeart size={24} />
              <span>Aimer</span>
            </button>
          </div>
        </article>
      ) : null}

      {current && items.length > 1 ? (
        <p className="deck-count">
          {items.length} profils dans la file <span aria-hidden="true">·</span> ← Passer <span aria-hidden="true">·</span> → Aimer
        </p>
      ) : null}

      {match ? (
        <Modal title="C’est un match !" onClose={() => setMatch(null)}>
          <div className="match-modal">
            <div className="match-modal-avatars">
              <Avatar src={me.user.avatar} name={me.user.display_name} size={86} ring />
              <span className="match-modal-heart" aria-hidden="true">
                <IconHeartFill size={26} />
              </span>
              <Avatar src={match.member.avatar} name={match.member.display_name} size={86} ring />
            </div>
            <p className="match-modal-text">
              <strong>{match.member.display_name}</strong> et vous vous êtes aimés mutuellement. Le match a été créé
              automatiquement : vous pouvez lui écrire dès maintenant.
            </p>
            <Link
              className="btn block"
              to={match.conversationId ? `/messages/${match.conversationId}` : '/messages'}
              onClick={() => setMatch(null)}
            >
              Envoyer un message
            </Link>
            <Link className="btn ghost block" to="/matchs" onClick={() => setMatch(null)}>
              Voir mes matchs
            </Link>
            <button type="button" className="btn outline block" onClick={() => setMatch(null)}>
              Continuer à découvrir
            </button>
          </div>
        </Modal>
      ) : null}
    </section>
  );
}
