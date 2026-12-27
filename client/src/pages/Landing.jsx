import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '../App.jsx';
import { IconHeart, IconShield, IconSpark, IconChat, IconStar, IconCrown } from '../icons.jsx';

const FEATURES = [
  { icon: <IconHeart size={19} />, title: 'Likes & matchs', text: 'Un like réciproque ouvre la messagerie privée.' },
  { icon: <IconChat size={19} />, title: 'Messages privés', text: 'Des échanges confidentiels, réservés à vos matchs.' },
  { icon: <IconStar size={19} />, title: 'Favoris', text: 'Retrouvez les profils qui vous ont plu.' },
  { icon: <IconShield size={19} />, title: 'Bloquer & signaler', text: 'Vous gardez le contrôle de vos rencontres.' },
  { icon: <IconSpark size={19} />, title: 'Recherche filtrée', text: 'Par ville, âge, centres d’intérêt et plus.' },
  { icon: <IconCrown size={19} />, title: 'Premium 9,99 €/mois', text: 'Likes reçus, filtres avancés, favoris illimités.' },
];

export default function Landing() {
  const { me, loading } = useAuth();
  if (!loading && me) return <Navigate to="/decouvrir" replace />;

  return (
    <div className="landing">
      <div className="brand">
        <span className="brand-mark">EA</span>
        <span>Entre adultes</span>
        <span className="badge badge-blush" style={{ marginLeft: 'auto' }}>
          18 ans et plus
        </span>
      </div>

      <section className="hero">
        <span className="badge badge-blush">Rencontres entre personnes majeures</span>
        <h1>
          Des rencontres <em>vraiment</em> entre adultes.
        </h1>
        <p>
          Un espace élégant et discret pour les 18 ans et plus : profils soignés, préférences claires, messagerie
          privée et zéro faux profil.
        </p>
        <div className="hero-cta">
          <Link className="btn block" to="/inscription">
            Créer mon compte gratuitement
          </Link>
          <Link className="btn ghost block" to="/connexion">
            J’ai déjà un compte
          </Link>
        </div>
      </section>

      <div className="feature-grid">
        {FEATURES.map((feature) => (
          <div className="feature" key={feature.title}>
            <div className="f-icon">{feature.icon}</div>
            <h3>{feature.title}</h3>
            <p>{feature.text}</p>
          </div>
        ))}
      </div>

      <div className="card card-pad">
        <div className="row-between">
          <div>
            <strong style={{ fontFamily: 'var(--display)', fontSize: '1.2rem', fontWeight: 500 }}>Espace Premium</strong>
            <p className="muted small">Likes reçus, filtres avancés, favoris illimités et mise en avant.</p>
          </div>
          <div style={{ textAlign: 'right', flex: 'none' }}>
            <div style={{ fontFamily: 'var(--display)', fontSize: '1.7rem', color: 'var(--gold)', lineHeight: 1 }}>
              9,99 €
            </div>
            <span className="tiny muted">par mois</span>
          </div>
        </div>
      </div>

      <p className="legal-note">
        Entre adultes est strictement réservé aux personnes de 18 ans et plus. Les données personnelles sont protégées
        (mot de passe chiffré, base sécurisée, photos accessibles aux seuls membres connectés). Aucun paiement réel
        n’est configuré pour le moment : l’espace Premium est activable en démonstration.
      </p>
    </div>
  );
}
