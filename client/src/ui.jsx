import { useEffect } from 'react';

export function Avatar({ src, name, size = 44, ring = false }) {
  const cls = `avatar${ring ? ' avatar-ring' : ''}`;
  const style = { width: size, height: size, fontSize: Math.max(11, Math.round(size * 0.36)) };
  if (src) {
    return <img className={cls} src={src} alt="" style={style} loading="lazy" />;
  }
  const initials = String(name || '?')
    .trim()
    .split(/\s+/)
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
  return (
    <span className={`${cls} avatar-fallback`} style={style} aria-hidden="true">
      {initials || '?'}
    </span>
  );
}

export function Spinner({ label = 'Chargement…' }) {
  return (
    <div className="spinner-wrap" role="status">
      <span className="spinner" />
      <span>{label}</span>
    </div>
  );
}

export function Alert({ kind = 'info', children }) {
  if (!children) return null;
  return (
    <div className={`alert alert-${kind}`} role={kind === 'error' ? 'alert' : 'status'}>
      {children}
    </div>
  );
}

export function Modal({ title, onClose, children }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose?.();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="modal-backdrop" onClick={onClose} role="presentation">
      <div className="modal" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>{title}</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Fermer">
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Empty({ icon, title, text, children }) {
  return (
    <div className="empty">
      {icon && <div className="empty-icon" aria-hidden="true">{icon}</div>}
      <h3>{title}</h3>
      {text && <p>{text}</p>}
      {children}
    </div>
  );
}

export function PremiumBadge() {
  return <span className="badge badge-gold">★ Premium</span>;
}

export function timeAgo(iso) {
  if (!iso) return '';
  const then = new Date(iso).getTime();
  const diff = Math.max(0, Date.now() - then);
  const min = Math.floor(diff / 60000);
  if (min < 1) return "à l'instant";
  if (min < 60) return `il y a ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `il y a ${h} h`;
  const d = Math.floor(h / 24);
  if (d === 1) return 'hier';
  if (d < 7) return `il y a ${d} j`;
  return new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function formatDate(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
}

export function clockTime(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

export function dayKey(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

export function formatDay(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  const today = startOfDay(new Date());
  const day = startOfDay(d);
  if (day === today) return "Aujourd'hui";
  if (day === today - 86_400_000) return 'Hier';
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString(
    'fr-FR',
    sameYear ? { weekday: 'long', day: 'numeric', month: 'long' } : { day: 'numeric', month: 'long', year: 'numeric' },
  );
}

export function formatStamp(iso) {
  if (!iso) return '';
  return `${formatDay(iso)} · ${clockTime(iso)}`;
}

export const PREFS = [
  'Sorties',
  'Sport',
  'Voyages',
  'Culture',
  'Cuisine',
  'Nature',
  'Musique',
  'Animaux',
  'Bien-être',
  'Jeux',
];
export const GENDER_LABELS = { femme: 'Femme', homme: 'Homme', autre: 'Autre' };
export const LOOKING_LABELS = { femme: 'Femmes', homme: 'Hommes', autre: 'Personnes non binaires', tous: 'Tout le monde' };
export const RELATION_LABELS = {
  rencontre: 'Rencontre',
  amoureuse: 'Relation amoureuse',
  amitie: 'Amitié complice',
  aventure: "Rencontres sans lendemain",
};
export const NOTIF_ICONS = { like: '❤️', match: '✨', message: '💬', favorite: '⭐', system: '👋', premium: '★' };
export const ERROR_MESSAGES = {
  PREMIUM_REQUIRED: "Cet avantage est réservé aux membres Premium.",
  UNAUTHENTICATED: 'Votre session a expiré. Merci de vous reconnecter.',
};
