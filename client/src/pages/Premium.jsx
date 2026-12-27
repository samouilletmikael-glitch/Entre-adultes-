import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../App.jsx';
import { Shell, PageHead, BellButton } from '../Shell.jsx';
import { Alert, Empty, PremiumBadge, Spinner, formatDate } from '../ui.jsx';
import { IconCrown, IconSpark, IconShield } from '../icons.jsx';

const COMPARE_ROWS = [
  ['Voir qui vous a liké', 'Aperçu flouté', 'Liste complète'],
  ['Filtres avancés (type de rencontre, centres d’intérêt, tri par affinité)', '—', 'Inclus'],
  ['Favoris', '10 maximum', 'Illimités'],
  ['Mise en avant de votre profil', '—', 'Inclus'],
  ['Badge Premium sur votre profil', '—', 'Inclus'],
  ['Recherche et messagerie privée', 'Inclus', 'Inclus'],
];

export default function Premium() {
  const { me, setMe, refresh } = useAuth();
  const [info, setInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    api('/api/premium')
      .then((res) => {
        if (alive) setInfo(res);
      })
      .catch((err) => {
        if (alive) setError(err.message || 'Chargement de l’offre Premium impossible.');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  async function activate() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const data = await api('/api/premium/activate', { method: 'POST', body: {} });
      if (data?.premium) setInfo(data.premium);
      if (data?.user) setMe(data);
      setNotice(
        data?.activated_until
          ? `Espace Premium activé en mode démonstration jusqu’au ${formatDate(data.activated_until)}. Aucun paiement réel n’a été effectué.`
          : 'Espace Premium activé en mode démonstration. Aucun paiement réel n’a été effectué.',
      );
      refresh();
    } catch (err) {
      setError(err.message || 'Activation impossible pour le moment.');
    } finally {
      setBusy(false);
    }
  }

  async function cancel() {
    if (typeof window !== 'undefined' && !window.confirm('Résilier votre espace Premium de démonstration ?')) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const data = await api('/api/premium/cancel', { method: 'POST', body: {} });
      if (data?.premium) setInfo(data.premium);
      if (data?.user) setMe(data);
      setNotice('Espace Premium résilié. Votre compte reste actif avec l’offre gratuite.');
      refresh();
    } catch (err) {
      setError(err.message || 'Résiliation impossible pour le moment.');
    } finally {
      setBusy(false);
    }
  }

  const active = Boolean(info?.active ?? me?.premium?.active);
  const priceLabel = info?.price_label || me?.premium?.price_label || '9,99 €';
  const benefits = info?.benefits || me?.premium?.benefits || [];
  const until = info?.until || info?.active_until || me?.premium?.until || me?.premium?.active_until;
  const paymentNote =
    info?.payment_note ||
    me?.premium?.payment_note ||
    'Aucun paiement réel n’est configuré pour le moment : l’activation et la résiliation sont des simulations gratuites.';

  return (
    <Shell stats={me.stats} user={me.user}>
      <div className="page">
        <PageHead
          title="Premium"
          subtitle="Plus de visibilité, plus de possibilités."
          right={<BellButton unread={me.stats?.unread_notifications} />}
        />

        {error ? <Alert kind="error">{error}</Alert> : null}
        {notice ? <Alert kind="success">{notice}</Alert> : null}
        {loading && !info ? <Spinner label="Chargement de l’offre Premium…" /> : null}

        {!info && !loading && !me?.premium ? (
          <Empty icon={<IconCrown size={26} />} title="Offre indisponible" text="Réessayez dans quelques instants.">
            <button type="button" className="btn" onClick={() => window.location.reload()}>Réessayer</button>
          </Empty>
        ) : null}

        <section className="premium-hero card">
          <span className="crown" aria-hidden="true">
            <IconCrown size={26} />
          </span>
          <p className="eyebrow">{active ? 'Votre abonnement' : 'Espace Premium'}</p>
          <h2>{active ? 'Vous êtes Premium' : 'Entre adultes Premium'}</h2>
          <div className="premium-price">
            <strong>{priceLabel}</strong>
            <span>/ mois</span>
          </div>
          <p className="sub">Sans engagement. {active && until ? `Actif jusqu’au ${formatDate(until)}.` : 'Résiliable à tout moment.'}</p>

          {active ? (
            <button type="button" className="btn ghost block" style={{ marginTop: 16 }} onClick={cancel} disabled={busy}>
              {busy ? 'Résiliation…' : 'Résilier l’espace Premium'}
            </button>
          ) : (
            <button type="button" className="btn gold block" style={{ marginTop: 16 }} onClick={activate} disabled={busy}>
              {busy ? 'Activation…' : `Activer Premium — ${priceLabel} / mois`}
            </button>
          )}
        </section>

        <section className="card card-pad" style={{ marginTop: 16 }}>
          <h3 className="row-between">
            <span>Ce que Premium débloque</span>
            <IconSpark size={20} />
          </h3>
          <ul className="benefit-list">
            {(benefits.length ? benefits : COMPARE_ROWS.slice(0, 5).map((row) => row[0])).map((benefit) => (
              <li key={benefit}>
                <span className="tick" aria-hidden="true">✓</span>
                <span>{benefit}</span>
              </li>
            ))}
          </ul>
        </section>

        <h3 className="form-section">
          Gratuit ou Premium
        </h3>
        <div className="compare" role="table" aria-label="Comparaison des offres gratuite et Premium">
          <div role="row">
            <div className="strong" role="columnheader">Fonctionnalité</div>
            <div role="columnheader">Gratuit</div>
            <div className="premium-col" role="columnheader">Premium</div>
          </div>
          {COMPARE_ROWS.map(([feature, free, premium]) => (
            <div role="row" key={feature}>
              <div role="cell">{feature}</div>
              <div role="cell" className="sub">{free}</div>
              <div role="cell" className="premium-col strong">{premium}</div>
            </div>
          ))}
        </div>

        <div className="premium-lock" style={{ marginTop: 16 }}>
          <span>
            <IconShield size={16} /> {paymentNote}
          </span>
        </div>

        {active ? (
          <p className="auth-switch" style={{ marginTop: 14 }}>
            <PremiumBadge /> Votre badge est visible sur votre profil.
          </p>
        ) : (
          <p className="auth-switch" style={{ marginTop: 14 }}>
            Envie de comparer ? <Link to="/likes">Voir vos likes</Link>
          </p>
        )}
      </div>
    </Shell>
  );
}
