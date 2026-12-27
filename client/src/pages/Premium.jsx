import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../App.jsx';
import { Shell, PageHead, BellButton } from '../Shell.jsx';
import { Alert, Empty, PremiumBadge, Spinner, formatDate } from '../ui.jsx';
import { IconCrown, IconLock, IconShield, IconSpark } from '../icons.jsx';

const COMPARE_ROWS = [
  ['Likes envoyés', '10 par 24 h', 'Illimités'],
  ['Voir qui vous a liké', 'Aperçu flouté', 'Liste complète'],
  ['Filtres de recherche avancés (type de rencontre, centres d’intérêt, tri par affinité)', '—', 'Inclus'],
  ['Boosts de visibilité (24 h)', '—', '1 toutes les 24 h'],
  ['Publicités', 'Affichées', 'Aucune'],
  ['Favoris', '10 maximum', 'Illimités'],
  ['Badge Premium sur votre profil', '—', 'Inclus'],
  ['Profil, matchs, messagerie privée et notifications', 'Inclus', 'Inclus'],
];

const CONDITION_LABELS = [
  ['price', 'Prix'],
  ['renewal', 'Renouvellement'],
  ['cancellation', 'Résiliation'],
  ['activation', 'Activation'],
  ['payment', 'Paiement'],
  ['free', 'Offre gratuite'],
];

export default function Premium() {
  const { me, setMe, refresh } = useAuth();
  const [searchParams] = useSearchParams();
  const checkoutState = searchParams.get('checkout');
  const [info, setInfo] = useState(null);
  const [boost, setBoost] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState('');

  useEffect(() => {
    let alive = true;
    Promise.all([api('/api/premium'), api('/api/boosts').catch(() => null)])
      .then(([premiumInfo, boostInfo]) => {
        if (!alive) return;
        setInfo(premiumInfo);
        if (boostInfo) setBoost(boostInfo);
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

  useEffect(() => {
    if (checkoutState === 'success') {
      setNotice(
        'Paiement transmis à Stripe. Votre abonnement Premium sera activé dès que Stripe aura confirmé le paiement par webhook signé.',
      );
      refresh();
    } else if (checkoutState === 'cancel') {
      setNotice('Paiement annulé : aucun montant n’a été prélevé et aucun abonnement n’a été activé.');
    }
  }, [checkoutState, refresh]);

  async function subscribe() {
    setBusy('checkout');
    setError('');
    setNotice('');
    try {
      const data = await api('/api/premium/checkout', { method: 'POST', body: {} });
      if (data?.url) {
        window.location.assign(data.url);
        return;
      }
      setNotice(data?.note || 'Session de paiement créée.');
    } catch (err) {
      if (err.code === 'PAYMENTS_NOT_CONFIGURED') {
        setNotice(
          err.message ||
            'Paiements Stripe non configurés : aucun paiement n’est déclenché et aucune activation n’est effectuée.',
        );
      } else if (err.code === 'ALREADY_SUBSCRIBED') {
        setNotice(err.message || 'Votre abonnement est déjà actif.');
        const fresh = await api('/api/premium').catch(() => null);
        if (fresh) setInfo(fresh);
      } else {
        setError(err.message || 'Impossible de démarrer le paiement sécurisé pour le moment.');
      }
    } finally {
      setBusy('');
    }
  }

  async function manage() {
    setBusy('portal');
    setError('');
    setNotice('');
    try {
      const data = await api('/api/premium/portal', { method: 'POST', body: {} });
      if (data?.url) {
        window.location.assign(data.url);
        return;
      }
      setNotice('Portail de facturation indisponible.');
    } catch (err) {
      if (err.code === 'PAYMENTS_NOT_CONFIGURED' || err.code === 'NO_SUBSCRIPTION') {
        setNotice(err.message || 'Gestion de l’abonnement indisponible.');
      } else {
        setError(err.message || 'Impossible d’ouvrir la gestion de l’abonnement pour le moment.');
      }
    } finally {
      setBusy('');
    }
  }

  async function boostProfile() {
    setBusy('boost');
    setError('');
    setNotice('');
    try {
      const data = await api('/api/boosts', { method: 'POST', body: {} });
      setBoost(data);
      const until = data?.active_boost?.expires_at;
      setNotice(
        until
          ? `Votre profil est boosté : il apparaît en tête du deck et des recherches jusqu’au ${formatDate(until)}.`
          : 'Votre profil est boosté pour 24 h.',
      );
      refresh();
    } catch (err) {
      if (err.code === 'BOOST_ACTIVE' || err.code === 'BOOST_COOLDOWN') {
        setNotice(err.message || 'Un boost est déjà en cours ou en attente.');
        const fresh = await api('/api/boosts').catch(() => null);
        if (fresh) setBoost(fresh);
      } else if (err.code === 'PREMIUM_REQUIRED') {
        setNotice(err.message || 'Les boosts sont réservés aux membres Premium.');
      } else {
        setError(err.message || 'Impossible de lancer le boost pour le moment.');
      }
    } finally {
      setBusy('');
    }
  }

  const active = Boolean(info?.active ?? me?.premium?.active);
  const priceLabel = info?.price_label || me?.premium?.price_label || '9,99 €';
  const benefits = info?.benefits || me?.premium?.benefits || COMPARE_ROWS.slice(0, 6).map((row) => row[0]);
  const until = info?.until || me?.premium?.until || null;
  const paymentConfigured = Boolean(info?.payment_configured ?? me?.premium?.payment_configured);
  const payProvider = info?.payment_provider || 'stripe';
  const paymentNote =
    info?.payment_note ||
    me?.premium?.payment_note ||
    'Intégration Stripe préparée mais non configurée : aucun paiement réel n’est déclenché et aucune activation Premium n’est simulée.';
  const subscription = info?.subscription || me?.premium?.subscription || null;
  const cancelAtPeriodEnd = Boolean(
    subscription?.cancel_at_period_end ?? info?.cancel_at_period_end ?? me?.premium?.cancel_at_period_end,
  );
  const conditions = info?.conditions || me?.premium?.conditions || {};
  const activeBoost = boost?.active_boost || null;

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

        {!info && !loading ? (
          <Empty icon={<IconCrown size={26} />} title="Offre indisponible" text="Réessayez dans quelques instants.">
            <button type="button" className="btn" onClick={() => window.location.reload()}>
              Réessayer
            </button>
          </Empty>
        ) : null}

        {info ? (
          <>
            <section className="premium-hero card">
              <span className="crown" aria-hidden="true">
                <IconCrown size={26} />
              </span>
              <p className="eyebrow">{active ? 'Votre abonnement' : 'Entre adultes Premium'}</p>
              <h2>{active ? 'Vous êtes Premium' : 'Passez à Premium'}</h2>
              <div className="premium-price">
                <strong>{priceLabel}</strong>
                <span>TTC / mois</span>
              </div>
              <p className="sub">
                {active
                  ? cancelAtPeriodEnd
                    ? `Résiliation programmée : vos avantages restent actifs jusqu’au ${until ? formatDate(until) : 'terme de la période'} puis ne seront pas renouvelés.`
                    : `Abonnement mensuel sans engagement, renouvelé automatiquement chaque mois${until ? ` — prochain terme le ${formatDate(until)}` : ''}.`
                  : 'Abonnement mensuel à 9,99 € TTC, sans engagement. Résiliable à tout moment.'}
              </p>

              {active ? (
                <>
                  {paymentConfigured ? (
                    <button type="button" className="btn gold block" style={{ marginTop: 16 }} onClick={manage} disabled={busy === 'portal'}>
                      {busy === 'portal' ? 'Ouverture…' : 'Gérer mon abonnement'}
                    </button>
                  ) : null}
                  <p className="sub" style={{ marginTop: 10 }}>
                    {paymentConfigured
                      ? 'Gérez votre moyen de paiement et résiliez votre abonnement depuis le portail de facturation Stripe. La résiliation prend effet à la fin de la période déjà payée.'
                      : paymentNote}
                  </p>
                </>
              ) : (
                <>
                  <button type="button" className="btn gold block" style={{ marginTop: 16 }} onClick={subscribe} disabled={busy === 'checkout'}>
                    {busy === 'checkout' ? 'Ouverture du paiement…' : `Souscrire Premium — ${priceLabel} / mois`}
                  </button>
                  <p className="sub" style={{ marginTop: 10 }}>{paymentNote}</p>
                </>
              )}

              <div className="premium-status">
                {paymentConfigured ? (
                  <span className="chip chip-ok">
                    <IconShield size={13} /> Paiement {payProvider === 'stripe' ? 'Stripe' : payProvider} configuré
                  </span>
                ) : (
                  <span className="chip">
                    <IconLock size={13} /> Intégration Stripe préparée — paiement non configuré
                  </span>
                )}
                {active ? <span className="chip chip-ok"><PremiumBadge /></span> : null}
              </div>
            </section>

            <section className="card card-pad" style={{ marginTop: 16 }}>
              <h3 className="row-between">
                <span>Ce que Premium débloque</span>
                <IconSpark size={20} />
              </h3>
              <ul className="benefit-list">
                {benefits.map((benefit) => (
                  <li key={benefit}>
                    <span className="tick" aria-hidden="true">✓</span>
                    <span>{benefit}</span>
                  </li>
                ))}
              </ul>
            </section>

            <section className="card card-pad" style={{ marginTop: 16 }}>
              <h3 className="row-between">
                <span>Boost de visibilité</span>
                <IconSpark size={20} />
              </h3>
              <p className="sub">
                Un boost place votre profil en tête du deck et des recherches pendant 24 h. Un boost maximum toutes les
                24 h, réservé aux membres Premium.
              </p>
              {activeBoost ? (
                <div className="quota-note" style={{ marginTop: 12 }}>
                  <span>
                    Boost actif jusqu’au {formatDate(activeBoost.expires_at)}.
                  </span>
                  <span className="badge badge-ok">En cours</span>
                </div>
              ) : boost?.premium ? (
                boost?.can_boost ? (
                  <button type="button" className="btn block gold" style={{ marginTop: 12 }} onClick={boostProfile} disabled={busy === 'boost'}>
                    {busy === 'boost' ? 'Activation du boost…' : 'Booster mon profil pendant 24 h'}
                  </button>
                ) : (
                  <p className="sub" style={{ marginTop: 12 }}>
                    {boost?.next_available_at
                      ? `Prochain boost possible le ${formatDate(boost.next_available_at)}.`
                      : 'Boost temporairement indisponible.'}
                  </p>
                )
              ) : (
                <div className="premium-lock" style={{ marginTop: 12 }}>
                  <span>
                    <IconLock size={14} /> Les boosts de visibilité sont réservés aux membres Premium.
                  </span>
                  <Link to="/premium">Voir Premium</Link>
                </div>
              )}
            </section>

            <h3 className="form-section">Gratuit ou Premium</h3>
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

            <h3 className="form-section">Conditions de l’abonnement</h3>
            <section className="card card-pad">
              <ul className="benefit-list conditions-list">
                {CONDITION_LABELS.map(([key, label]) =>
                  conditions[key] ? (
                    <li key={key}>
                      <span className="tick" aria-hidden="true">•</span>
                      <span>
                        <strong>{label} :</strong> {conditions[key]}
                      </span>
                    </li>
                  ) : null,
                )}
              </ul>
              <p className="sub" style={{ marginTop: 10 }}>
                Aucun paiement n’est déclenché sans votre action sur le bouton de souscription, et aucun avantage
                Premium n’est activé sans paiement réel confirmé par Stripe. Aucune donnée bancaire n’est stockée par
                Entre adultes.
              </p>
            </section>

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
          </>
        ) : null}
      </div>
    </Shell>
  );
}
