import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../App.jsx';
import { Shell, PageHead } from '../Shell.jsx';
import {
  Alert,
  Avatar,
  Empty,
  GENDER_LABELS,
  LOOKING_LABELS,
  Modal,
  PremiumBadge,
  RELATION_LABELS,
  Spinner,
  timeAgo,
} from '../ui.jsx';
import {
  IconBlock,
  IconChevron,
  IconFlag,
  IconHeart,
  IconHeartFill,
  IconPin,
  IconStar,
  IconStarFill,
  IconUnlink,
  IconX,
} from '../icons.jsx';

const REPORT_REASONS = [
  'Faux profil',
  'Harcèlement ou insultes',
  'Contenu inapproprié',
  'Spam ou publicité',
  'Personne mineure',
  'Autre',
];

export default function MemberProfile() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { me, refresh } = useAuth();
  const [member, setMember] = useState(null);
  const [conversationId, setConversationId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [photoIndex, setPhotoIndex] = useState(0);
  const [busy, setBusy] = useState('');
  const [showMatch, setShowMatch] = useState(false);
  const [blockOpen, setBlockOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState(REPORT_REASONS[0]);
  const [reportDetails, setReportDetails] = useState('');

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setLoadError('');
    setMember(null);
    setPhotoIndex(0);
    setShowMatch(false);
    api(`/api/members/${id}`)
      .then((data) => {
        if (!alive) return;
        setMember(data.member);
        setConversationId(data.conversation_id ?? null);
      })
      .catch((err) => {
        if (alive) setLoadError(err.message || 'Ce profil est introuvable.');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [id]);

  async function toggleLike() {
    if (!member) return;
    setBusy('like');
    setError('');
    setNotice('');
    try {
      if (member.liked) {
        await api(`/api/likes/${member.id}`, { method: 'DELETE' });
        setMember((m) => ({ ...m, liked: false, matched: false }));
        setConversationId(null);
        setNotice('Votre like a été retiré.');
      } else {
        const res = await api(`/api/likes/${member.id}`, { method: 'POST', body: {} });
        const matched = Boolean(res.matched);
        setMember((m) => ({ ...m, liked: true, matched }));
        if (matched) {
          setShowMatch(true);
          try {
            const fresh = await api(`/api/members/${member.id}`);
            setConversationId(fresh.conversation_id ?? null);
          } catch {
            /* la conversation reste accessible depuis la messagerie */
          }
        } else {
          setNotice('Like envoyé. Si ce membre vous like aussi, la conversation s’ouvrira.');
        }
      }
      refresh();
    } catch (err) {
      if (err.status === 409 && err.code === 'ALREADY_LIKED') {
        setMember((m) => ({ ...m, liked: true }));
        setNotice('Vous avez déjà liké ce profil : un seul like par membre est autorisé.');
        refresh();
      } else {
        setError(err.message || 'Action impossible pour le moment.');
      }
    } finally {
      setBusy('');
    }
  }

  async function removeMatch() {
    if (!member || !member.matched) return;
    setBusy('unmatch');
    setError('');
    setNotice('');
    try {
      await api(`/api/matches/${member.id}`, { method: 'DELETE' });
      setMember((m) => ({ ...m, matched: false, liked: false }));
      setConversationId(null);
      setShowMatch(false);
      setNotice(`Le match avec ${member.display_name} a été retiré.`);
      refresh();
    } catch (err) {
      setError(err.message || 'Retrait du match impossible pour le moment.');
    } finally {
      setBusy('');
    }
  }

  async function toggleFavorite() {
    if (!member) return;
    setBusy('favorite');
    setError('');
    setNotice('');
    try {
      if (member.favorited) {
        await api(`/api/favorites/${member.id}`, { method: 'DELETE' });
        setMember((m) => ({ ...m, favorited: false }));
        setNotice('Retiré de vos favoris.');
      } else {
        await api(`/api/favorites/${member.id}`, { method: 'POST', body: {} });
        setMember((m) => ({ ...m, favorited: true }));
        setNotice('Ajouté à vos favoris.');
      }
      refresh();
    } catch (err) {
      setError(err.message || 'Action impossible pour le moment.');
    } finally {
      setBusy('');
    }
  }

  async function confirmBlock() {
    if (!member) return;
    setBusy('block');
    setError('');
    try {
      await api(`/api/blocks/${member.id}`, { method: 'POST', body: {} });
      refresh();
      navigate('/decouvrir', { replace: true });
    } catch (err) {
      setError(err.message || 'Blocage impossible pour le moment.');
      setBlockOpen(false);
    } finally {
      setBusy('');
    }
  }

  async function submitReport(event) {
    event.preventDefault();
    if (!member) return;
    setBusy('report');
    setError('');
    try {
      await api('/api/reports', {
        method: 'POST',
        body: { target_id: member.id, reason: reportReason, details: reportDetails.trim() },
      });
      setReportOpen(false);
      setReportDetails('');
      setNotice('Signalement transmis à notre équipe de modération. Merci.');
    } catch (err) {
      setError(err.message || 'Signalement impossible pour le moment.');
      setReportOpen(false);
    } finally {
      setBusy('');
    }
  }

  if (loading) {
    return (
      <Shell stats={me.stats} user={me.user}>
        <div className="page">
          <PageHead title="Profil" back="/decouvrir" />
          <Spinner label="Chargement du profil…" />
        </div>
      </Shell>
    );
  }

  if (loadError || !member) {
    return (
      <Shell stats={me.stats} user={me.user}>
        <div className="page">
          <PageHead title="Profil" back="/decouvrir" />
          <Empty icon="✦" title="Profil indisponible" text={loadError || 'Ce membre n’existe plus ou vous a bloqué.'}>
            <Link className="btn" to="/decouvrir">Retour à la découverte</Link>
          </Empty>
        </div>
      </Shell>
    );
  }

  const photos = member.photos?.length ? member.photos : member.avatar ? [member.avatar] : [];
  const safeIndex = photos.length ? Math.min(photoIndex, photos.length - 1) : 0;
  const initial = String(member.display_name || '?').trim().charAt(0).toUpperCase();
  const showPrev = () => setPhotoIndex(safeIndex <= 0 ? photos.length - 1 : safeIndex - 1);
  const showNext = () => setPhotoIndex(safeIndex >= photos.length - 1 ? 0 : safeIndex + 1);

  return (
    <Shell stats={me.stats} user={me.user}>
      {showMatch ? (
        <div className="match-toast" role="status">
          <Avatar src={member.avatar} name={member.display_name} size={46} ring />
          <div className="grow">
            <strong>C’est un match avec {member.display_name} !</strong>
            <Link to={conversationId ? `/messages/${conversationId}` : '/messages'}>Écrire un message →</Link>
          </div>
          <button type="button" className="icon-btn" onClick={() => setShowMatch(false)} aria-label="Fermer la notification de match">
            <IconX size={18} />
          </button>
        </div>
      ) : null}

      <div className="page">
        <PageHead title="Profil membre" subtitle={timeAgo(member.last_active)} back="/decouvrir" />

        {error ? <Alert kind="error">{error}</Alert> : null}
        {notice ? <Alert kind="success">{notice}</Alert> : null}

        <div className="profile-gallery">
          {photos.length ? (
            <img src={photos[safeIndex]} alt={`Photo ${safeIndex + 1} de ${member.display_name}`} />
          ) : (
            <span
              className="photo-fallback"
              aria-hidden="true"
              style={{ width: '100%', height: '100%', display: 'grid', placeItems: 'center', fontSize: '4rem', color: 'var(--blush)' }}
            >
              {initial}
            </span>
          )}
          {photos.length > 1 ? (
            <>
              <button type="button" className="gallery-nav prev" onClick={showPrev} aria-label="Photo précédente">
                <IconChevron size={18} style={{ transform: 'rotate(180deg)' }} />
              </button>
              <button type="button" className="gallery-nav next" onClick={showNext} aria-label="Photo suivante">
                <IconChevron size={18} />
              </button>
              <div className="gallery-dots">
                {photos.map((src, index) => (
                  <button
                    key={src}
                    type="button"
                    className={index === safeIndex ? 'active' : ''}
                    onClick={() => setPhotoIndex(index)}
                    aria-label={`Afficher la photo ${index + 1}`}
                    aria-current={index === safeIndex}
                  />
                ))}
              </div>
            </>
          ) : null}
        </div>

        <div className="profile-head">
          <h1>
            {member.display_name}
            <span>{member.age} ans</span>
          </h1>
          {member.is_premium ? <PremiumBadge /> : null}
        </div>

        <div className="meta-line">
          <IconPin size={14} />
          <span>{member.city}</span>
        </div>

        <div className="profile-badges">
          {member.matched ? <span className="badge badge-ok">Match</span> : null}
          {member.likes_me && !member.matched ? <span className="badge badge-blush">Vous a liké</span> : null}
          {member.liked ? <span className="badge">Like envoyé</span> : null}
          <span className="badge">{GENDER_LABELS[member.gender] || 'Profil'}</span>
          <span className="badge">{RELATION_LABELS[member.relation_type] || 'Rencontre'}</span>
          <span className="badge">Recherche : {LOOKING_LABELS[member.looking_for] || 'Tout le monde'}</span>
        </div>

        <section className="profile-section">
          <h2>Présentation</h2>
          <p className="profile-bio">{member.bio || 'Ce membre n’a pas encore rédigé de présentation.'}</p>
        </section>

        {member.prefs?.length ? (
          <section className="profile-section">
            <h2>Centres d’intérêt</h2>
            <div className="chips">
              {member.prefs.map((pref) => (
                <span key={pref} className="chip static">{pref}</span>
              ))}
            </div>
          </section>
        ) : null}

        <div className="action-bar">
          {member.matched ? (
            <button type="button" className="btn danger full" onClick={removeMatch} disabled={busy !== ''}>
              <IconUnlink size={18} /> {busy === 'unmatch' ? 'Retrait du match…' : 'Retirer le match'}
            </button>
          ) : (
            <button type="button" className="btn full" onClick={toggleLike} disabled={busy !== ''} aria-pressed={Boolean(member.liked)}>
              {member.liked ? (
                <>
                  <IconHeartFill size={18} /> Like envoyé
                </>
              ) : (
                <>
                  <IconHeart size={18} /> Liker {member.display_name}
                </>
              )}
            </button>
          )}
          <button type="button" className="btn ghost" onClick={toggleFavorite} disabled={busy !== ''} aria-pressed={Boolean(member.favorited)}>
            {member.favorited ? (
              <>
                <IconStarFill size={18} /> Dans mes favoris
              </>
            ) : (
              <>
                <IconStar size={18} /> Ajouter aux favoris
              </>
            )}
          </button>
          {member.matched ? (
            <Link className="btn outline" to={conversationId ? `/messages/${conversationId}` : '/messages'}>
              Envoyer un message
            </Link>
          ) : (
            <button type="button" className="btn outline" disabled title="La messagerie s’ouvre après un like réciproque">
              Message après match
            </button>
          )}
        </div>

        <div className="action-row">
          <button type="button" className="btn ghost small" onClick={() => setBlockOpen(true)}>
            <IconBlock size={16} /> Bloquer
          </button>
          <button type="button" className="btn ghost small" onClick={() => setReportOpen(true)}>
            <IconFlag size={16} /> Signaler
          </button>
        </div>

        <p className="page-sub" style={{ marginTop: 12 }}>
          La messagerie privée s’ouvre automatiquement lorsque vous et {member.display_name} vous likez mutuellement.
        </p>
      </div>

      {blockOpen ? (
        <Modal title={`Bloquer ${member.display_name}`} onClose={() => setBlockOpen(false)}>
          <p style={{ color: 'var(--muted)', fontSize: '0.92rem', lineHeight: 1.55, marginBottom: 16 }}>
            {member.display_name} ne pourra plus voir votre profil, vous liker ni vous écrire. La conversation et les likes
            échangés seront masqués. Vous pourrez débloquer ce membre plus tard depuis votre compte.
          </p>
          <button type="button" className="btn danger block" onClick={confirmBlock} disabled={busy === 'block'}>
            {busy === 'block' ? 'Blocage…' : 'Bloquer ce membre'}
          </button>
          <button type="button" className="btn ghost block" style={{ marginTop: 8 }} onClick={() => setBlockOpen(false)}>
            Annuler
          </button>
        </Modal>
      ) : null}

      {reportOpen ? (
        <Modal title={`Signaler ${member.display_name}`} onClose={() => setReportOpen(false)}>
          <form onSubmit={submitReport}>
            <div className="field">
              <label htmlFor="report-reason">Motif du signalement</label>
              <select
                id="report-reason"
                className="select"
                value={reportReason}
                onChange={(event) => setReportReason(event.target.value)}
              >
                {REPORT_REASONS.map((reason) => (
                  <option key={reason} value={reason}>{reason}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="report-details">Précisions (facultatif)</label>
              <textarea
                id="report-details"
                className="textarea"
                maxLength={500}
                rows={4}
                value={reportDetails}
                placeholder="Décrivez le problème rencontré…"
                onChange={(event) => setReportDetails(event.target.value)}
              />
              <span className="hint">Ce signalement est confidentiel et traité par notre équipe de modération.</span>
            </div>
            <button type="submit" className="btn block" disabled={busy === 'report'}>
              {busy === 'report' ? 'Envoi…' : 'Envoyer le signalement'}
            </button>
          </form>
        </Modal>
      ) : null}
    </Shell>
  );
}
