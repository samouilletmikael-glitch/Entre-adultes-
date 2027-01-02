import type { BillingInterval, PlanEntitlements, SubscriptionState } from '../types';

export const FREE_MAX_PHOTOS = 1;
export const PREMIUM_MAX_PHOTOS = 6;
export const FREE_DAILY_MESSAGES_LIMIT = 10;

export const STRIPE_MONTHLY_PAYMENT_LINK =
  'https://buy.stripe.com/9B66oG4JA8UV5GgbG8fIs03';

export function buildStripeMonthlyPaymentUrl(
  user?: { id: string; email?: string | null } | null
): string {
  const url = new URL(STRIPE_MONTHLY_PAYMENT_LINK);
  if (user?.id) {
    url.searchParams.set('client_reference_id', user.id);
  }
  if (user?.email) {
    url.searchParams.set('prefilled_email', user.email);
  }
  return url.toString();
}

export const PREMIUM_PRICING: Record<
  BillingInterval,
  { priceLabel: string; periodLabel: string; detail: string; savingsLabel?: string }
> = {
  month: {
    priceLabel: '9,99 €',
    periodLabel: '/ mois',
    detail: 'Sans engagement, résiliable à tout moment depuis votre espace.',
  },
  year: {
    priceLabel: '79,90 €',
    periodLabel: '/ an',
    detail: 'Soit environ 6,66 € par mois, facturé une fois par an.',
    savingsLabel: 'Économisez 33 %',
  },
};

export const FREE_ENTITLEMENTS: PlanEntitlements = {
  maxPhotos: FREE_MAX_PHOTOS,
  dailyMessagesLimit: FREE_DAILY_MESSAGES_LIMIT,
  advancedFilters: false,
  seeAdmirers: false,
  featuredProfile: false,
  premiumBadge: false,
};

export const PREMIUM_ENTITLEMENTS: PlanEntitlements = {
  maxPhotos: PREMIUM_MAX_PHOTOS,
  dailyMessagesLimit: null,
  advancedFilters: true,
  seeAdmirers: true,
  featuredProfile: true,
  premiumBadge: true,
};

export function createDefaultFreeSubscription(userId: string): SubscriptionState {
  return {
    userId,
    plan: 'free',
    status: 'active',
    billingInterval: null,
    currentPeriodEnd: null,
    cancelAtPeriodEnd: false,
  };
}

export function isPremiumActive(subscription: SubscriptionState | null | undefined): boolean {
  if (!subscription) return false;
  if (subscription.plan !== 'premium') return false;
  if (subscription.status !== 'active' && subscription.status !== 'trialing') return false;
  if (subscription.currentPeriodEnd) {
    const expiry = new Date(subscription.currentPeriodEnd).getTime();
    if (!Number.isNaN(expiry) && expiry <= Date.now()) return false;
  }
  return true;
}

export function getEntitlements(
  subscription: SubscriptionState | null | undefined
): PlanEntitlements {
  return isPremiumActive(subscription) ? PREMIUM_ENTITLEMENTS : FREE_ENTITLEMENTS;
}
