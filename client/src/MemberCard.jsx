import { Link } from 'react-router-dom';
import { IconHeart, IconHeartFill, IconStar, IconStarFill, IconPin } from './icons.jsx';
import { RELATION_LABELS } from './ui.jsx';

/** Carte de membre réutilisée par Découvrir, Likes et Favoris. */
export default function MemberCard({ member, onToggleLike, onToggleFavorite, busy = false }) {
  const { id, display_name, age, city, bio, relation_type, avatar, is_premium, liked, favorited, matched, likes_me } = member;
  const initial = String(display_name || '?').trim().charAt(0).toUpperCase();

  return (
    <article className="member-card">
      <Link to={`/membres/${id}`} className="member-photo" style={{ display: 'block' }} aria-label={`Profil de ${display_name}`}>
        {avatar ? (
          <img src={avatar} alt={`Photo de ${display_name}`} loading="lazy" />
        ) : (
          <span className="photo-fallback" aria-hidden="true">{initial}</span>
        )}
        <div className="member-photo-top">
          <span>
            {is_premium ? <span className="badge badge-gold">★ Premium</span> : null}
          </span>
          <span>
            {matched ? <span className="badge badge-ok">Match</span> : likes_me ? <span className="badge badge-blush">Vous a liké</span> : null}
          </span>
        </div>
      </Link>
      <div className="member-info">
        <div className="member-name">
          <strong>{display_name}</strong>
          <span>{age} ans</span>
        </div>
        <div className="meta-line">
          <IconPin size={13} />
          <span>{city} · {RELATION_LABELS[relation_type] || 'Rencontre'}</span>
        </div>
        {bio ? <p className="bio-clamp">{bio}</p> : null}
      </div>
      <div className="member-actions">
        {onToggleLike ? (
          <button
            type="button"
            className={`icon-btn${liked ? ' active' : ''}`}
            onClick={() => onToggleLike(member)}
            disabled={busy}
            aria-pressed={Boolean(liked)}
            aria-label={liked ? `Retirer mon like à ${display_name}` : `Liker ${display_name}`}
          >
            {liked ? <IconHeartFill size={18} /> : <IconHeart size={18} />}
          </button>
        ) : null}
        {onToggleFavorite ? (
          <button
            type="button"
            className={`icon-btn${favorited ? ' active' : ''}`}
            onClick={() => onToggleFavorite(member)}
            disabled={busy}
            aria-pressed={Boolean(favorited)}
            aria-label={favorited ? `Retirer ${display_name} des favoris` : `Ajouter ${display_name} aux favoris`}
          >
            {favorited ? <IconStarFill size={18} /> : <IconStar size={18} />}
          </button>
        ) : null}
        <span className="spacer" />
        <Link className="btn small ghost" to={`/membres/${id}`}>Voir le profil</Link>
      </div>
    </article>
  );
}
