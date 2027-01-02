import { useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  Crown,
  Heart,
  ImagePlus,
  Loader2,
  Lock,
  MessageSquare,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { subscriptionService } from '../services';
import type { BillingInterval } from '../types';
import {
  FREE_DAILY_MESSAGES_LIMIT,
  FREE_MAX_PHOTOS,
  PREMIUM_MAX_PHOTOS,
  PREMIUM_PRICING,
  STRIPE_MONTHLY_PAYMENT_LINK,
  buildStripeMonthlyPaymentUrl,
  isPremiumActive,
} from '../utils/subscription';

interface SubscriptionPageProps {
  embedded?: boolean;
  onBack?: () => void;
  onOpenAuth?: (mode: 'register' | 'login') => void;
}

const FREE_FEATURES = [
  {
    icon: Check,
    label: 'Créer et personnaliser votre profil membre 18+',
  },
  {
    icon: ImagePlus,
    label: `Ajouter ${FREE_MAX_PHOTOS} photo de profil`,
  },
  {
    icon: Heart,
    label: 'Découvrir les membres par ville, âge et type de rencontre',
  },
  {
    icon: MessageSquare,
    label: `Envoyer jusqu’à ${FREE_DAILY_MESSAGES_LIMIT} messages privés par jour`,
  },
];

const PREMIUM_FEATURES = [
  {
    icon: Sparkles,
    label: 'Profil mis en avant dans la recherche de membres',
  },
  {
    icon: ImagePlus,
    label: `Photos supplémentaires (jusqu’à ${PREMIUM_MAX_PHOTOS} photos)`,
  },
  {
    icon: MessageSquare,
    label: 'Messages privés illimités en temps réel',
  },
  {
    icon: SlidersHorizontal,
    label: 'Filtres de recherche avancés (avec photo, description, intérêts communs)',
  },
  {
    icon: Heart,
    label: 'Voir les membres qui ont ajouté votre profil en favoris',
  },
  {
    icon: Crown,
    label: 'Badge Premium discret sur votre profil',
  },
];

const FAQ_ITEMS = [
  {
    question: 'Comment sont gérés les paiements et la sécurité ?',
    answer:
      'Les paiements par carte sont traités exclusivement par Stripe sur une page chiffrée. Entre adultes ne stocke jamais vos coordonnées bancaires.',
  },
  {
    question: 'Quand l’offre Premium est-elle activée ?',
    answer:
      'Uniquement après confirmation cryptographique du paiement par Stripe auprès de Supabase. Aucune activation n’est jamais simulée côté navigateur.',
  },
  {
    question: 'Puis-je annuler mon abonnement à tout moment ?',
    answer:
      'Oui. La résiliation prend effet à la fin de la période mensuelle ou annuelle déjà réglée, et votre compte repasse automatiquement en offre Gratuite sans perte de profil.',
  },
];

function isSafeStripeEndpointConfigured(raw: string | undefined): boolean {
  const endpoint = raw?.trim();
  if (!endpoint) return false;
  try {
    const parsed = new URL(endpoint);
    return (
      parsed.protocol === 'https:' ||
      (parsed.protocol === 'http:' && parsed.hostname === 'localhost')
    );
  } catch {
    return false;
  }
}

function isStripeCheckoutConfigured(): boolean {
  return isSafeStripeEndpointConfigured(import.meta.env.VITE_STRIPE_CHECKOUT_URL as string | undefined);
}

function isStripePortalConfigured(): boolean {
  return isSafeStripeEndpointConfigured(import.meta.env.VITE_STRIPE_PORTAL_URL as string | undefined);
}

function formatFrenchDate(isoDate: string | null): string | null {
  if (!isoDate) return null;
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Intl.DateTimeFormat('fr-FR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(parsed);
}

export function SubscriptionPage({
  embedded = false,
  onBack,
  onOpenAuth,
}: SubscriptionPageProps) {
  const {
    user,
    subscription,
    subscriptionError,
    entitlements,
    isPremium,
    dailySentMessages,
    isSupabaseReady,
    refreshSubscription,
  } = useAuth();

  const [interval, setInterval] = useState<BillingInterval>('month');
  const [isStartingCheckout, setIsStartingCheckout] = useState(false);
  const [isOpeningPortal, setIsOpeningPortal] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [checkoutMessage, setCheckoutMessage] = useState<{
    type: 'error' | 'info';
    text: string;
  } | null>(null);

  const selectedPricing = PREMIUM_PRICING[interval];
  const stripeReady = isStripeCheckoutConfigured();
  const portalReady = isStripePortalConfigured();
  const useDirectPaymentLink = !stripeReady && interval === 'month';
  const directPaymentUrl = user
    ? buildStripeMonthlyPaymentUrl(user)
    : STRIPE_MONTHLY_PAYMENT_LINK;
  const formattedPeriodEnd = formatFrenchDate(subscription?.currentPeriodEnd ?? null);
  const photoCount = user?.photos.length ?? 0;
  const hasPaymentIssue =
    subscription?.status === 'past_due' ||
    subscription?.status === 'unpaid' ||
    subscription?.status === 'incomplete';
  const canOpenPortal = Boolean(
    user &&
      (isPremium ||
        hasPaymentIssue ||
        subscription?.cancelAtPeriodEnd ||
        subscription?.status === 'canceled')
  );

  async function handleStartCheckout() {
    setCheckoutMessage(null);

    if (!user) {
      if (onOpenAuth) {
        onOpenAuth('register');
      } else {
        setCheckoutMessage({
          type: 'info',
          text: 'Connectez-vous ou créez un compte gratuit avant de souscrire à l’offre Premium.',
        });
      }
      return;
    }

    if (isPremium) {
      setCheckoutMessage({
        type: 'info',
        text: 'Votre abonnement Premium est déjà actif sur ce compte.',
      });
      return;
    }

    setIsStartingCheckout(true);
    try {
      const { url } = await subscriptionService.startCheckoutSession(interval);
      window.location.assign(url);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Impossible d’ouvrir la session Stripe pour le moment. Aucun débit n’a été effectué.';
      setCheckoutMessage({ type: 'error', text: message });
    } finally {
      setIsStartingCheckout(false);
    }
  }

  async function handleRefreshStatus() {
    if (!user) return;
    setIsRefreshing(true);
    setCheckoutMessage(null);
    try {
      const freshSub = await refreshSubscription();
      if (!freshSub) {
        setCheckoutMessage({
          type: 'error',
          text: 'Impossible de vérifier votre statut d’abonnement auprès du serveur pour le moment. Veuillez réessayer dans un instant.',
        });
        return;
      }
      const freshIsPremium = isPremiumActive(freshSub);
      setCheckoutMessage({
        type: 'info',
        text: freshIsPremium
          ? 'Votre statut Premium confirmé est à jour.'
          : 'Statut vérifié : votre compte est actuellement sur l’offre Gratuite.',
      });
    } catch (err) {
      setCheckoutMessage({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Impossible de vérifier votre statut d’abonnement pour le moment.',
      });
    } finally {
      setIsRefreshing(false);
    }
  }

  async function handleOpenPortal() {
    setCheckoutMessage(null);
    if (!user) return;
    setIsOpeningPortal(true);
    try {
      const { url } = await subscriptionService.startPortalSession();
      window.location.assign(url);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Impossible d’ouvrir le portail de gestion Stripe pour le moment.';
      setCheckoutMessage({ type: 'error', text: message });
    } finally {
      setIsOpeningPortal(false);
    }
  }

  return (
    <div
      className={
        embedded
          ? 'w-full'
          : 'mx-auto w-full max-w-6xl px-5 pb-20 pt-24 sm:px-8 sm:pt-28 lg:px-10'
      }
    >
      {!embedded && onBack && (
        <button
          type="button"
          onClick={onBack}
          className="mb-8 inline-flex min-h-[40px] items-center gap-2 text-sm font-medium text-[#C9BDAF] transition hover:text-[#F5ECE0] cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4 text-[#C9A461]" />
          Retour à l’accueil
        </button>
      )}

      {/* En-tête de la page Abonnement */}
      <div className={embedded ? 'mb-8' : 'mx-auto mb-12 max-w-2xl text-center'}>
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#C9A461]">
          Abonnement
        </p>
        <h2
          className={`mt-3 font-display font-semibold leading-[1.08] text-[#F5ECE0] ${
            embedded ? 'text-3xl sm:text-4xl' : 'text-4xl sm:text-5xl lg:text-[3.4rem]'
          }`}
        >
          Choisissez l’expérience{' '}
          <span className="italic font-medium text-[#E8D5B5]">qui vous correspond.</span>
        </h2>
        <p className="mt-4 text-base leading-relaxed text-[#C9BDAF]">
          Commencez librement avec l’offre Gratuite ou passez à Premium pour profiter d’une
          visibilité accrue, de messages illimités et de filtres avancés.
        </p>

        {/* Sélecteur Mensuel / Annuel */}
        <div
          className={`mt-7 inline-flex items-center rounded-xl border border-[#E8D5B5]/14 bg-[#120D10] p-1 ${
            embedded ? '' : 'mx-auto'
          }`}
          role="tablist"
          aria-label="Fréquence de facturation"
        >
          <button
            type="button"
            role="tab"
            aria-selected={interval === 'month'}
            onClick={() => {
              setInterval('month');
              setCheckoutMessage(null);
            }}
            className={`min-h-[42px] rounded-lg px-5 py-2 text-sm font-semibold transition cursor-pointer ${
              interval === 'month'
                ? 'bg-[#6E182D] text-[#F5ECE0] border border-[#E8D5B5]/20'
                : 'text-[#C9BDAF] hover:text-[#F5ECE0] border border-transparent'
            }`}
          >
            Mensuel
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={interval === 'year'}
            onClick={() => {
              setInterval('year');
              setCheckoutMessage(null);
            }}
            className={`inline-flex min-h-[42px] items-center gap-2 rounded-lg px-5 py-2 text-sm font-semibold transition cursor-pointer ${
              interval === 'year'
                ? 'bg-[#6E182D] text-[#F5ECE0] border border-[#E8D5B5]/20'
                : 'text-[#C9BDAF] hover:text-[#F5ECE0] border border-transparent'
            }`}
          >
            <span>Annuel</span>
            <span
              className={`text-xs font-semibold ${
                interval === 'year' ? 'text-[#DFBC7C]' : 'text-[#C9A461]'
              }`}
            >
              -33 %
            </span>
          </button>
        </div>
      </div>

      {/* Résumé du forfait actif si connecté */}
      {user && (
        <div className="mb-8 rounded-2xl border border-[#E8D5B5]/14 bg-[#120D10] p-5 sm:p-6">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <div className="flex items-center gap-2.5">
                <span className="text-xs font-semibold uppercase tracking-[0.16em] text-[#C9A461]">
                  Votre offre actuelle
                </span>
                {isPremium ? (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#DFBC7C]">
                    <Crown className="h-3.5 w-3.5 text-[#C9A461]" />
                    Premium actif
                  </span>
                ) : (
                  <span className="text-xs font-semibold text-[#C9BDAF]">Gratuite</span>
                )}
              </div>
              <p className="mt-1.5 text-sm text-[#E8D5B5]">
                {isPremium
                  ? formattedPeriodEnd
                    ? subscription?.cancelAtPeriodEnd
                      ? `Votre accès Premium restera actif jusqu’au ${formattedPeriodEnd}.`
                      : `Renouvellement géré par Stripe · échéance le ${formattedPeriodEnd}.`
                    : 'Votre abonnement Premium est actif et vérifié par Supabase.'
                  : 'Votre compte utilise l’offre Gratuite. Aucun abonnement payant n’est actif.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-6 text-sm">
              <div>
                <p className="text-xs text-[#9F9286]">Photos de profil</p>
                <p className="mt-0.5 font-semibold tabular-nums text-[#F5ECE0]">
                  {photoCount} / {entitlements.maxPhotos}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#9F9286]">Messages (24 h)</p>
                <p className="mt-0.5 font-semibold tabular-nums text-[#F5ECE0]">
                  {entitlements.dailyMessagesLimit === null
                    ? `${dailySentMessages} · Illimités`
                    : `${dailySentMessages} / ${entitlements.dailyMessagesLimit}`}
                </p>
              </div>
              <button
                type="button"
                onClick={handleRefreshStatus}
                disabled={isRefreshing}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#E8D5B5]/18 bg-[#1A1216] px-3.5 py-2 text-xs font-medium text-[#E8D5B5] transition hover:border-[#C9A461]/50 hover:text-[#F5ECE0] disabled:opacity-60 cursor-pointer"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 text-[#C9A461] ${isRefreshing ? 'animate-spin' : ''}`}
                />
                Actualiser le statut
              </button>
              {canOpenPortal && (
                <button
                  type="button"
                  onClick={handleOpenPortal}
                  disabled={isOpeningPortal}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#C9A461]/45 bg-[#23141B] px-3.5 py-2 text-xs font-semibold text-[#F5ECE0] transition hover:border-[#C9A461]/75 hover:bg-[#6E182D]/35 disabled:opacity-60 cursor-pointer"
                >
                  {isOpeningPortal ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Lock className="h-3.5 w-3.5 text-[#C9A461]" />
                  )}
                  Gérer ou annuler
                </button>
              )}
            </div>
          </div>

          {subscriptionError && (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#C9A461]/40 bg-[#C9A461]/10 px-4 py-3 text-xs leading-relaxed text-[#F5ECE0]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#DFBC7C]" />
              <p>
                {subscriptionError} Votre offre affichée peut être temporairement indisponible.
              </p>
            </div>
          )}

          {hasPaymentIssue && (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#D995A7]/40 bg-[#6E182D]/25 px-4 py-3 text-xs leading-relaxed text-[#FCE8ED]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#D995A7]" />
              <p>
                Votre dernier paiement n’a pas pu être validé par Stripe.{' '}
                {portalReady
                  ? 'Cliquez sur « Gérer ou annuler » pour mettre à jour votre moyen de paiement et réactiver l’offre Premium.'
                  : 'Dès que le portail client Stripe sera raccordé, vous pourrez y mettre à jour votre moyen de paiement en toute sécurité.'}
              </p>
            </div>
          )}

          {isPremium && subscription?.cancelAtPeriodEnd && formattedPeriodEnd && (
            <div
              role="status"
              className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#C9A461]/35 bg-[#C9A461]/10 px-4 py-3 text-xs leading-relaxed text-[#F5ECE0]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#DFBC7C]" />
              <p>
                Résiliation programmée : aucun renouvellement automatique ne sera effectué. Votre
                accès Premium reste actif jusqu’au {formattedPeriodEnd}.
              </p>
            </div>
          )}
        </div>
      )}

      {/* Information claire selon le mode de paiement actif */}
      {!stripeReady && interval === 'month' ? (
        <div
          role="status"
          className="mb-8 flex items-start gap-3 rounded-2xl border border-[#C9A461]/30 bg-[#1A1216] px-5 py-4 text-sm leading-relaxed text-[#E8D5B5]"
        >
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#C9A461]" />
          <div>
            <p className="font-semibold text-[#F5ECE0]">
              Paiement Stripe sécurisé — 9,99 € / mois
            </p>
            <p className="mt-1 text-[#C9BDAF]">
              Cliquez sur « Passer à Premium » pour régler votre abonnement sur la page chiffrée de
              Stripe. L’activation automatique de Premium dans votre compte nécessite ensuite la
              synchronisation du webhook Stripe côté Supabase.
            </p>
          </div>
        </div>
      ) : !stripeReady ? (
        <div
          role="status"
          className="mb-8 flex items-start gap-3 rounded-2xl border border-[#C9A461]/30 bg-[#1A1216] px-5 py-4 text-sm leading-relaxed text-[#E8D5B5]"
        >
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#C9A461]" />
          <div>
            <p className="font-semibold text-[#F5ECE0]">
              Offre mensuelle 9,99 € disponible via lien Stripe
            </p>
            <p className="mt-1 text-[#C9BDAF]">
              Sélectionnez l’onglet Mensuel pour payer directement par lien Stripe (9,99 €/mois).
              L’offre annuelle sera activée dès le raccordement de l’endpoint Stripe Checkout.
            </p>
          </div>
        </div>
      ) : null}

      {/* Retour d'erreur / info lors du clic sur s'abonner */}
      {checkoutMessage && (
        <div
          role="alert"
          className={`mb-8 flex items-start gap-3 rounded-2xl border px-5 py-4 text-sm leading-relaxed ${
            checkoutMessage.type === 'error'
              ? 'border-[#D995A7]/40 bg-[#6E182D]/25 text-[#FCE8ED]'
              : 'border-[#C9A461]/40 bg-[#1A1216] text-[#F5ECE0]'
          }`}
        >
          <AlertCircle
            className={`mt-0.5 h-4 w-4 shrink-0 ${
              checkoutMessage.type === 'error' ? 'text-[#D995A7]' : 'text-[#C9A461]'
            }`}
          />
          <p>{checkoutMessage.text}</p>
        </div>
      )}

      {/* Comparatif des 2 offres */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:items-stretch">
        {/* OFFRE GRATUITE */}
        <article className="flex flex-col rounded-3xl border border-[#E8D5B5]/14 bg-[#120D10] p-7 sm:p-9">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h3 className="font-display text-3xl font-semibold text-[#F5ECE0]">Offre Gratuite</h3>
              <p className="mt-1.5 text-sm text-[#C9BDAF]">
                L’essentiel pour découvrir Entre adultes en toute sérénité.
              </p>
            </div>
            {user && !isPremium && (
              <span className="shrink-0 text-xs font-semibold uppercase tracking-[0.12em] text-[#DFBC7C]">
                Actuelle
              </span>
            )}
          </div>

          <div className="mt-7 flex items-baseline gap-1.5 border-b border-[#E8D5B5]/12 pb-7">
            <span className="font-display text-5xl font-semibold tracking-tight tabular-nums text-[#F5ECE0]">
              0 €
            </span>
            <span className="text-sm text-[#9F9286]">/ pour toujours</span>
          </div>

          <ul className="mt-7 flex-1 space-y-4">
            {FREE_FEATURES.map((item) => {
              const Icon = item.icon;
              return (
                <li key={item.label} className="flex items-start gap-3 text-sm text-[#E8D5B5]">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[#1A1216] text-[#C9A461]">
                    <Icon className="h-3.5 w-3.5" />
                  </span>
                  <span className="leading-relaxed">{item.label}</span>
                </li>
              );
            })}
          </ul>

          <div className="mt-8 pt-4">
            {user ? (
              <div className="w-full rounded-xl border border-[#E8D5B5]/14 bg-[#090708]/70 px-5 py-3.5 text-center text-sm font-semibold text-[#C9BDAF]">
                {!isPremium ? 'Votre offre active' : 'Incluse dans votre compte'}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => onOpenAuth?.('register')}
                className="inline-flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl border border-[#E8D5B5]/24 bg-[#1A1216] px-5 py-3 text-sm font-semibold text-[#F5ECE0] transition hover:border-[#C9A461]/55 hover:bg-[#23141B] cursor-pointer"
              >
                Créer un compte gratuit
              </button>
            )}
          </div>
        </article>

        {/* OFFRE PREMIUM */}
        <article className="relative flex flex-col overflow-hidden rounded-3xl border border-[#C9A461]/45 bg-[linear-gradient(155deg,rgba(110,24,45,0.42),rgba(18,13,16,0.98)_55%,rgba(201,164,97,0.1))] p-7 shadow-[0_28px_72px_-30px_rgba(110,24,45,0.65)] sm:p-9">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-2">
                <Crown className="h-5 w-5 text-[#DFBC7C]" />
                <h3 className="font-display text-3xl font-semibold text-[#F5ECE0]">
                  Offre Premium
                </h3>
              </div>
              <p className="mt-1.5 text-sm text-[#E8D5B5]">
                Plus de visibilité, d’échanges et de contrôle sur vos rencontres.
              </p>
            </div>
            {user && isPremium ? (
              <span className="shrink-0 text-xs font-semibold uppercase tracking-[0.12em] text-[#DFBC7C]">
                Actuelle
              </span>
            ) : (
              selectedPricing.savingsLabel && (
                <span className="shrink-0 text-xs font-semibold text-[#DFBC7C]">
                  {selectedPricing.savingsLabel}
                </span>
              )
            )}
          </div>

          <div className="mt-7 border-b border-[#E8D5B5]/14 pb-7">
            <div className="flex items-baseline gap-1.5">
              <span className="font-display text-5xl font-semibold tracking-tight tabular-nums text-[#F5ECE0]">
                {selectedPricing.priceLabel}
              </span>
              <span className="text-sm text-[#E8D5B5]">{selectedPricing.periodLabel}</span>
            </div>
            <p className="mt-2 text-xs text-[#C9BDAF]">{selectedPricing.detail}</p>
          </div>

          <ul className="mt-7 flex-1 space-y-4">
            {PREMIUM_FEATURES.map((item) => {
              const Icon = item.icon;
              return (
                <li key={item.label} className="flex items-start gap-3 text-sm text-[#F5ECE0]">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[#C9A461]/20 text-[#DFBC7C]">
                    <Icon className="h-3.5 w-3.5" />
                  </span>
                  <span className="leading-relaxed">{item.label}</span>
                </li>
              );
            })}
          </ul>

          <div className="mt-8 pt-4">
            {useDirectPaymentLink && user && !isPremium ? (
              <a
                href={directPaymentUrl}
                rel="noopener noreferrer"
                className="gold-cta-gradient inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl px-5 py-3.5 text-sm font-semibold text-[#0E090B] transition hover:brightness-105 cursor-pointer"
              >
                <Crown className="h-4 w-4" aria-hidden="true" />
                <span>Passer à Premium</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </a>
            ) : (
              <button
                type="button"
                onClick={handleStartCheckout}
                disabled={isStartingCheckout || isPremium}
                className="gold-cta-gradient inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl px-5 py-3.5 text-sm font-semibold text-[#0E090B] transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-65 cursor-pointer"
              >
                {isStartingCheckout ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Ouverture de Stripe...
                  </>
                ) : isPremium ? (
                  <>
                    <Check className="h-4 w-4" />
                    Abonnement Premium actif
                  </>
                ) : !user ? (
                  <>
                    Passer à Premium
                    <ArrowRight className="h-4 w-4" />
                  </>
                ) : (
                  <>
                    Passer à Premium ({interval === 'month' ? 'mensuel' : 'annuel'})
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>
            )}
            {useDirectPaymentLink && !user && (
              <div className="mt-3 text-center">
                <a
                  href={STRIPE_MONTHLY_PAYMENT_LINK}
                  rel="noopener noreferrer"
                  className="text-xs font-medium text-[#DFBC7C] underline decoration-[#C9A461]/50 underline-offset-4 hover:text-[#F5ECE0] transition-colors"
                >
                  Accéder directement au paiement Stripe (9,99 € / mois)
                </a>
              </div>
            )}
            <p className="mt-3 flex items-center justify-center gap-1.5 text-center text-xs text-[#C9BDAF]">
              <ShieldCheck className="h-3.5 w-3.5 text-[#C9A461]" />
              {useDirectPaymentLink
                ? 'Paiement sécurisé par Stripe · 9,99 € / mois · activation après confirmation webhook'
                : isSupabaseReady
                ? 'Paiement sécurisé par Stripe · activation vérifiée automatiquement'
                : 'En attente de configuration du paiement · aucun débit'}
            </p>
          </div>
        </article>
      </div>

      {/* Questions fréquentes */}
      <section className="mt-14 border-t border-[#E8D5B5]/12 pt-10">
        <h3 className="font-display text-2xl font-semibold text-[#F5ECE0]">Questions fréquentes</h3>
        <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-3">
          {FAQ_ITEMS.map((item) => (
            <div key={item.question} className="space-y-2">
              <h4 className="font-display text-xl font-semibold text-[#E8D5B5]">{item.question}</h4>
              <p className="text-sm leading-relaxed text-[#C9BDAF]">{item.answer}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
