// Fonction de référence Supabase Edge Function : stripe-webhook
// Met à jour public.subscriptions uniquement après vérification cryptographique
// de la signature Stripe (STRIPE_WEBHOOK_SECRET) avec protection d'idempotence.
//
// Secrets serveur requis :
// STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY,
// STRIPE_PRICE_MONTHLY_ID, STRIPE_PRICE_ANNUAL_ID

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import Stripe from 'https://esm.sh/stripe@17.7.0?target=deno';

const STRIPE_API_VERSION = '2025-02-24.acacia';
const PENDING_EVENT_PREFIX = 'pending:';
const STALE_EVENT_LEASE_MS = 2 * 60 * 1000;

type DbSubscriptionStatus =
  | 'active'
  | 'trialing'
  | 'past_due'
  | 'canceled'
  | 'incomplete'
  | 'unpaid';

type ExistingSubscription = {
  user_id: string;
  plan: string | null;
  status: string | null;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  updated_at: string | null;
};

type MetadataUserIdResult = {
  userId: string | undefined;
  conflict?: 'invalid_user_id' | 'user_id_mismatch';
};

type EventClaimResult =
  | { status: 'claimed'; claimProcessedAt: string }
  | { status: 'duplicate' }
  | { status: 'in_progress' }
  | { status: 'error' };

const ALLOWED_DB_STATUSES = new Set<DbSubscriptionStatus>([
  'active',
  'trialing',
  'past_due',
  'canceled',
  'incomplete',
  'unpaid',
]);

const LIVE_OR_PENDING_DB_STATUSES = new Set([
  'active',
  'trialing',
  'incomplete',
  'past_due',
  'unpaid',
]);

const HANDLED_EVENT_TYPES = new Set([
  'checkout.session.completed',
  'checkout.session.async_payment_succeeded',
  'checkout.session.async_payment_failed',
  'customer.subscription.created',
  'customer.subscription.updated',
  'customer.subscription.paused',
  'customer.subscription.resumed',
  'customer.subscription.deleted',
  'invoice.paid',
  'invoice.payment_succeeded',
  'invoice.payment_failed',
]);

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isValidUuid(value: string | undefined | null): value is string {
  return typeof value === 'string' && UUID_REGEX.test(value.trim());
}

function normalizeDbStatus(stripeStatus: string, forceInactive: boolean): DbSubscriptionStatus {
  if (forceInactive) return 'canceled';
  if (ALLOWED_DB_STATUSES.has(stripeStatus as DbSubscriptionStatus)) {
    return stripeStatus as DbSubscriptionStatus;
  }
  // Le CHECK SQL existant n'inclut pas 'paused' ni 'incomplete_expired' :
  // ils sont clôturés en 'canceled' (plan = 'free') pour respecter la contrainte.
  return 'canceled';
}

function toIsoFromUnixSeconds(seconds: number | null | undefined): string | null {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) {
    return null;
  }
  return new Date(seconds * 1000).toISOString();
}

function getStripeObjectId(value: string | { id?: string } | null | undefined): string {
  if (typeof value === 'string') return value.trim();
  if (value && typeof value === 'object' && typeof value.id === 'string') {
    return value.id.trim();
  }
  return '';
}

function resolveConsistentMetadataUserId(
  candidates: Array<string | undefined | null>
): MetadataUserIdResult {
  const normalizedValues: string[] = [];
  for (const raw of candidates) {
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim();
    if (!trimmed) continue;
    if (!isValidUuid(trimmed)) {
      return { userId: undefined, conflict: 'invalid_user_id' };
    }
    normalizedValues.push(trimmed.toLowerCase());
  }

  const uniqueValues = new Set(normalizedValues);
  if (uniqueValues.size > 1) {
    return { userId: undefined, conflict: 'user_id_mismatch' };
  }
  if (uniqueValues.size === 1) {
    return { userId: normalizedValues[0] };
  }
  return { userId: undefined };
}

function resolveAllowedInterval(
  sub: Stripe.Subscription,
  monthlyPriceId: string,
  annualPriceId: string
): 'month' | 'year' | null {
  const items = sub.items?.data ?? [];
  if (items.length !== 1) return null;

  const item = items[0];
  // Vérification explicite de la quantité (forfait unitaire strict : quantité === 1)
  if (
    !item ||
    typeof item.quantity !== 'number' ||
    !Number.isInteger(item.quantity) ||
    item.quantity !== 1
  ) {
    return null;
  }

  const price = item.price;
  const priceId = price?.id?.trim() ?? '';
  if (!price || !priceId) return null;

  if (price.type && price.type !== 'recurring') {
    return null;
  }

  const recurring = price.recurring;
  if (!recurring || typeof recurring.interval !== 'string') {
    return null;
  }
  if (typeof recurring.interval_count === 'number' && recurring.interval_count !== 1) {
    return null;
  }
  if (recurring.usage_type && recurring.usage_type !== 'licensed') {
    return null;
  }

  if (monthlyPriceId && priceId === monthlyPriceId) {
    return recurring.interval === 'month' ? 'month' : null;
  }
  if (annualPriceId && priceId === annualPriceId) {
    return recurring.interval === 'year' ? 'year' : null;
  }
  return null;
}

async function safeRetrieveSubscription(
  stripe: Stripe,
  subscriptionId: string,
  expand?: string[]
): Promise<{ sub: Stripe.Subscription | null; notFound: boolean; failed: boolean }> {
  try {
    const sub = expand?.length
      ? await stripe.subscriptions.retrieve(subscriptionId, { expand })
      : await stripe.subscriptions.retrieve(subscriptionId);
    return { sub, notFound: false, failed: false };
  } catch (err) {
    const e = err as { code?: string; statusCode?: number };
    if (e?.code === 'resource_missing' || e?.statusCode === 404) {
      return { sub: null, notFound: true, failed: false };
    }
    return { sub: null, notFound: false, failed: true };
  }
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return new Response('Method not allowed', { status: 405 });
  }

  const stripeSecret = Deno.env.get('STRIPE_SECRET_KEY')?.trim();
  const webhookSecret = Deno.env.get('STRIPE_WEBHOOK_SECRET')?.trim();
  const supabaseUrl = Deno.env.get('SUPABASE_URL')?.trim();
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')?.trim();
  const monthlyPriceId = Deno.env.get('STRIPE_PRICE_MONTHLY_ID')?.trim() ?? '';
  const annualPriceId = Deno.env.get('STRIPE_PRICE_ANNUAL_ID')?.trim() ?? '';

  if (
    !stripeSecret ||
    !webhookSecret ||
    !supabaseUrl ||
    !serviceRoleKey ||
    (!monthlyPriceId && !annualPriceId)
  ) {
    return new Response('Configuration manquante', { status: 503 });
  }

  const signature = req.headers.get('stripe-signature');
  if (!signature) {
    return new Response('Signature Stripe absente', { status: 400 });
  }

  let rawBody: string;
  try {
    rawBody = await req.text();
  } catch {
    return new Response('Corps de requête illisible', { status: 400 });
  }

  // stripe@17.7.0 est la version SDK épinglée correspondant à l'API 2025-02-24.acacia
  const stripe = new Stripe(stripeSecret, { apiVersion: STRIPE_API_VERSION });

  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(rawBody, signature, webhookSecret);
  } catch {
    return new Response('Signature Stripe invalide', { status: 400 });
  }

  if (typeof event.created !== 'number' || !Number.isFinite(event.created) || event.created <= 0) {
    return new Response('Horodatage Stripe invalide', { status: 400 });
  }

  if (!HANDLED_EVENT_TYPES.has(event.type)) {
    return new Response(JSON.stringify({ received: true, ignored: 'unhandled_event_type' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const eventCreatedMs = event.created * 1000;
  const eventCreatedIso = new Date(eventCreatedMs).toISOString();
  const pendingEventType = `${PENDING_EVENT_PREFIX}${event.type}`;
  const supabase = createClient(supabaseUrl, serviceRoleKey);

  // Idempotence atomique récupérable après arrêt brutal sans modifier le schéma SQL :
  // - Insertion initiale avec event_type = 'pending:<type>' et processed_at = NOW()
  // - Finalisation en event_type = '<type>' uniquement après traitement réussi
  // - Reprise atomique autorisée si un verrou 'pending:' est plus ancien que STALE_EVENT_LEASE_MS
  async function claimWebhookEvent(): Promise<EventClaimResult> {
    const initialIso = new Date().toISOString();
    const { data: inserted, error: claimError } = await supabase
      .from('stripe_webhook_events')
      .insert({
        event_id: event.id,
        event_type: pendingEventType,
        processed_at: initialIso,
      })
      .select('processed_at')
      .maybeSingle();

    if (!claimError) {
      if (inserted && typeof inserted.processed_at === 'string') {
        return { status: 'claimed', claimProcessedAt: inserted.processed_at };
      }
      return { status: 'error' };
    }

    if (claimError.code !== '23505') {
      return { status: 'error' };
    }

    const { data: existingEvent, error: readError } = await supabase
      .from('stripe_webhook_events')
      .select('event_type, processed_at')
      .eq('event_id', event.id)
      .maybeSingle();

    if (readError) {
      return { status: 'error' };
    }

    if (!existingEvent) {
      // Le verrou précédent vient d'être supprimé entre l'insert et le select : demander une relivraison
      return { status: 'in_progress' };
    }

    const storedEventType =
      typeof existingEvent.event_type === 'string' ? existingEvent.event_type : '';
    const storedProcessedAt =
      typeof existingEvent.processed_at === 'string' ? existingEvent.processed_at : '';

    // Lignes déjà finalisées (y compris celles enregistrées par les versions précédentes)
    if (!storedEventType.startsWith(PENDING_EVENT_PREFIX)) {
      return { status: 'duplicate' };
    }

    const processedMs = new Date(storedProcessedAt).getTime();
    if (!Number.isNaN(processedMs) && Date.now() - processedMs < STALE_EVENT_LEASE_MS) {
      return { status: 'in_progress' };
    }

    // Verrou 'pending:' expiré (arrêt brutal ou timeout) : reprise atomique conditionnée
    const reclaimIso = new Date().toISOString();
    const { data: reclaimed, error: reclaimError } = await supabase
      .from('stripe_webhook_events')
      .update({
        event_type: pendingEventType,
        processed_at: reclaimIso,
      })
      .eq('event_id', event.id)
      .eq('event_type', storedEventType)
      .eq('processed_at', storedProcessedAt)
      .select('processed_at')
      .maybeSingle();

    if (reclaimError) {
      return { status: 'error' };
    }
    if (reclaimed && typeof reclaimed.processed_at === 'string') {
      return { status: 'claimed', claimProcessedAt: reclaimed.processed_at };
    }
    return { status: 'in_progress' };
  }

  const claim = await claimWebhookEvent();
  if (claim.status === 'duplicate') {
    return new Response(JSON.stringify({ received: true, duplicate: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }
  if (claim.status === 'in_progress') {
    return new Response('Événement en cours de traitement', {
      status: 503,
      headers: { 'Retry-After': '30' },
    });
  }
  if (claim.status === 'error') {
    return new Response('Erreur idempotence Supabase', { status: 500 });
  }

  const claimProcessedAt = claim.claimProcessedAt;

  async function finalizeEventClaim(): Promise<boolean> {
    const { data, error } = await supabase
      .from('stripe_webhook_events')
      .update({
        event_type: event.type,
        processed_at: new Date().toISOString(),
      })
      .eq('event_id', event.id)
      .eq('event_type', pendingEventType)
      .eq('processed_at', claimProcessedAt)
      .select('event_id');

    if (error) return false;
    return Array.isArray(data) && data.length > 0;
  }

  async function releaseEventClaim(): Promise<boolean> {
    const { error } = await supabase
      .from('stripe_webhook_events')
      .delete()
      .eq('event_id', event.id)
      .eq('event_type', pendingEventType)
      .eq('processed_at', claimProcessedAt);
    return !error;
  }

  async function findOwnerUserIdByStripeField(
    column: 'stripe_subscription_id' | 'stripe_customer_id',
    value: string
  ): Promise<{ userId: string | null; failed: boolean }> {
    if (!value) return { userId: null, failed: false };
    const { data, error } = await supabase
      .from('subscriptions')
      .select('user_id')
      .eq(column, value)
      .maybeSingle();

    if (error) return { userId: null, failed: true };
    if (!data?.user_id) return { userId: null, failed: false };
    return { userId: String(data.user_id).toLowerCase(), failed: false };
  }

  async function resolveUserIdFromStripe(
    metadataUserId: string | undefined,
    subscriptionId: string,
    customerId: string
  ): Promise<{ userId: string | null; failed: boolean; ignored?: string }> {
    const trimmedMeta = typeof metadataUserId === 'string' ? metadataUserId.trim().toLowerCase() : '';
    const hasMeta = trimmedMeta.length > 0;
    if (hasMeta && !isValidUuid(trimmedMeta)) {
      return { userId: null, failed: false, ignored: 'invalid_user_id' };
    }

    const bySub = await findOwnerUserIdByStripeField('stripe_subscription_id', subscriptionId);
    if (bySub.failed) return { userId: null, failed: true };

    const byCustomer = await findOwnerUserIdByStripeField('stripe_customer_id', customerId);
    if (byCustomer.failed) return { userId: null, failed: true };

    if (bySub.userId && byCustomer.userId && bySub.userId !== byCustomer.userId) {
      return { userId: null, failed: false, ignored: 'ownership_conflict' };
    }

    if (hasMeta) {
      if (
        (bySub.userId && bySub.userId !== trimmedMeta) ||
        (byCustomer.userId && byCustomer.userId !== trimmedMeta)
      ) {
        return { userId: null, failed: false, ignored: 'ownership_conflict' };
      }
      return { userId: trimmedMeta, failed: false };
    }

    const resolved = bySub.userId ?? byCustomer.userId;
    if (!resolved) return { userId: null, failed: false, ignored: 'user_not_found' };
    return { userId: resolved, failed: false };
  }

  async function fetchExistingSubscription(
    userId: string
  ): Promise<{ row: ExistingSubscription | null; failed: boolean }> {
    const { data, error } = await supabase
      .from('subscriptions')
      .select('user_id, plan, status, stripe_customer_id, stripe_subscription_id, updated_at')
      .eq('user_id', userId)
      .maybeSingle();

    if (error) return { row: null, failed: true };
    if (!data) return { row: null, failed: false };

    return {
      failed: false,
      row: {
        user_id: String(data.user_id).toLowerCase(),
        plan: typeof data.plan === 'string' ? data.plan : null,
        status: typeof data.status === 'string' ? data.status : null,
        stripe_customer_id:
          typeof data.stripe_customer_id === 'string' ? data.stripe_customer_id : null,
        stripe_subscription_id:
          typeof data.stripe_subscription_id === 'string' ? data.stripe_subscription_id : null,
        updated_at: typeof data.updated_at === 'string' ? data.updated_at : null,
      },
    };
  }

  function isEventBlockedByExistingTimestampOrState(
    existing: ExistingSubscription,
    incomingSubId: string,
    incomingDbStatus: DbSubscriptionStatus,
    forceInactive: boolean
  ): boolean {
    const isIncomingInactive =
      forceInactive ||
      incomingDbStatus === 'canceled' ||
      incomingDbStatus === 'unpaid' ||
      incomingDbStatus === 'past_due' ||
      incomingDbStatus === 'incomplete';

    // Un événement inactif ou non confirmé provenant d'un autre abonnement ne doit jamais écraser l'existant
    if (
      existing.stripe_subscription_id &&
      incomingSubId &&
      existing.stripe_subscription_id !== incomingSubId &&
      isIncomingInactive
    ) {
      return true;
    }

    if (!existing.updated_at) return false;
    const existingMs = new Date(existing.updated_at).getTime();
    if (Number.isNaN(existingMs)) return false;

    // Rejette strictement tout événement Stripe antérieur à l'état enregistré
    if (existingMs > eventCreatedMs) {
      return true;
    }

    // Garde-fou en cas de même seconde Unix sur le même abonnement :
    // - ne jamais ressusciter un abonnement déjà clôturé ('canceled')
    // - ne jamais rétrograder un abonnement 'active'/'trialing' vers 'incomplete'
    if (existingMs === eventCreatedMs && existing.stripe_subscription_id === incomingSubId) {
      if (existing.status === 'canceled' && incomingDbStatus !== 'canceled') {
        return true;
      }
      if (
        (existing.status === 'active' || existing.status === 'trialing') &&
        incomingDbStatus === 'incomplete'
      ) {
        return true;
      }
    }

    return false;
  }

  // Règle explicite et vérifiée de remplacement lorsqu'un autre stripe_subscription_id est déjà enregistré
  async function canReplaceDifferentSubscription(
    existing: ExistingSubscription,
    incomingSub: Stripe.Subscription,
    incomingDbStatus: DbSubscriptionStatus,
    forceInactive: boolean
  ): Promise<{ allowed: boolean; failed: boolean; ignored?: string }> {
    const existingSubId = existing.stripe_subscription_id;
    if (!existingSubId || !incomingSub.id || existingSubId === incomingSub.id) {
      return { allowed: true, failed: false };
    }

    const isIncomingInactive =
      forceInactive ||
      incomingDbStatus === 'canceled' ||
      incomingDbStatus === 'unpaid' ||
      incomingDbStatus === 'past_due' ||
      incomingDbStatus === 'incomplete';

    if (isIncomingInactive) {
      return { allowed: false, failed: false, ignored: 'different_subscription_inactive_ignored' };
    }

    // Vérifie directement chez Stripe l'état et la date de création de l'abonnement déjà enregistré
    const currentStripeSub = await safeRetrieveSubscription(stripe, existingSubId);
    if (currentStripeSub.failed) {
      return { allowed: false, failed: true };
    }

    // Si l'abonnement enregistré est encore vivant, en attente ou suspendu chez Stripe, refuser le remplacement
    if (
      !currentStripeSub.notFound &&
      currentStripeSub.sub &&
      currentStripeSub.sub.status !== 'canceled' &&
      currentStripeSub.sub.status !== 'incomplete_expired'
    ) {
      return { allowed: false, failed: false, ignored: 'different_active_subscription_exists' };
    }

    // Même si l'abonnement enregistré est clôturé, empêcher un abonnement créé plus tôt de le remplacer
    if (
      currentStripeSub.sub &&
      typeof currentStripeSub.sub.created === 'number' &&
      typeof incomingSub.created === 'number' &&
      incomingSub.created < currentStripeSub.sub.created
    ) {
      return { allowed: false, failed: false, ignored: 'older_subscription_cannot_replace' };
    }

    return { allowed: true, failed: false };
  }

  async function verifyOwnershipConflictForInsert(
    userId: string,
    subscriptionId: string,
    customerId: string | null
  ): Promise<{ conflict: boolean; failed: boolean }> {
    const bySub = await findOwnerUserIdByStripeField('stripe_subscription_id', subscriptionId);
    if (bySub.failed) return { conflict: false, failed: true };
    if (bySub.userId && bySub.userId !== userId) return { conflict: true, failed: false };

    if (customerId) {
      const byCustomer = await findOwnerUserIdByStripeField('stripe_customer_id', customerId);
      if (byCustomer.failed) return { conflict: false, failed: true };
      if (byCustomer.userId && byCustomer.userId !== userId) {
        return { conflict: true, failed: false };
      }
    }

    return { conflict: false, failed: false };
  }

  async function conditionalUpdateAndVerify(
    userId: string,
    record: Record<string, unknown>,
    incomingSub: Stripe.Subscription,
    incomingDbStatus: DbSubscriptionStatus,
    forceInactive: boolean,
    expectedExistingSubId: string | null | undefined
  ): Promise<{ ok: boolean; ignored?: string }> {
    let query = supabase
      .from('subscriptions')
      .update(record)
      .eq('user_id', userId)
      .or(`updated_at.is.null,updated_at.lte.${eventCreatedIso}`);

    // Garde-fou optimiste sur l'abonnement attendu afin d'éviter un écrasement concurrent
    if (expectedExistingSubId === null) {
      query = query.is('stripe_subscription_id', null);
    } else if (typeof expectedExistingSubId === 'string' && expectedExistingSubId.length > 0) {
      query = query.eq('stripe_subscription_id', expectedExistingSubId);
    }

    const { data: updatedRows, error: updateError } = await query.select('user_id');

    if (updateError) {
      if (updateError.code === '23505') {
        const customerId =
          typeof record.stripe_customer_id === 'string' ? record.stripe_customer_id : null;
        const ownership = await verifyOwnershipConflictForInsert(userId, incomingSub.id, customerId);
        if (ownership.failed) return { ok: false };
        if (ownership.conflict) return { ok: true, ignored: 'ownership_conflict' };
      }
      return { ok: false };
    }

    if (Array.isArray(updatedRows) && updatedRows.length > 0) {
      return { ok: true };
    }

    // 0 ligne affectée : relecture obligatoire pour distinguer une course légitime d'une anomalie
    const recheck = await fetchExistingSubscription(userId);
    if (recheck.failed) return { ok: false };
    if (!recheck.row) return { ok: true, ignored: 'subscription_row_missing' };

    if (
      isEventBlockedByExistingTimestampOrState(
        recheck.row,
        incomingSub.id,
        incomingDbStatus,
        forceInactive
      )
    ) {
      return { ok: true, ignored: 'stale_or_superseded_event' };
    }

    if (recheck.row.stripe_subscription_id !== incomingSub.id) {
      const replacement = await canReplaceDifferentSubscription(
        recheck.row,
        incomingSub,
        incomingDbStatus,
        forceInactive
      );
      if (replacement.failed) return { ok: false };
      if (!replacement.allowed) {
        return { ok: true, ignored: replacement.ignored ?? 'different_active_subscription_exists' };
      }
    }

    // La ligne existe et reste éligible mais n'a pas été modifiée : déclenche une nouvelle tentative
    return { ok: false };
  }

  async function syncSubscriptionRecord(
    userId: string,
    sub: Stripe.Subscription,
    options?: {
      forceInactive?: boolean;
      overrideStatus?: DbSubscriptionStatus;
    }
  ): Promise<{ ok: boolean; ignored?: string }> {
    if (!isValidUuid(userId)) {
      return { ok: true, ignored: 'invalid_user_id' };
    }
    const normalizedUserId = userId.trim().toLowerCase();

    const forceInactive = Boolean(options?.forceInactive);
    const allowedInterval = resolveAllowedInterval(sub, monthlyPriceId, annualPriceId);
    const existingResult = await fetchExistingSubscription(normalizedUserId);
    if (existingResult.failed) return { ok: false };

    const existing = existingResult.row;
    const customerId = getStripeObjectId(sub.customer) || null;

    // Vérifie qu'aucun autre compte utilisateur ne détient déjà cet ID client ou abonnement
    const ownership = await verifyOwnershipConflictForInsert(normalizedUserId, sub.id, customerId);
    if (ownership.failed) return { ok: false };
    if (ownership.conflict) return { ok: true, ignored: 'ownership_conflict' };

    const dbStatus = options?.overrideStatus ?? normalizeDbStatus(sub.status, forceInactive);

    // Refuse d'activer ou synchroniser un tarif/quantité non autorisé ; autorise toutefois la clôture
    // d'un abonnement déjà enregistré pour éviter de laisser un compte bloqué Premium.
    if (!allowedInterval) {
      const canDeactivateExisting =
        existing?.stripe_subscription_id === sub.id &&
        (forceInactive ||
          dbStatus === 'canceled' ||
          dbStatus === 'unpaid' ||
          dbStatus === 'past_due');
      if (!canDeactivateExisting) {
        return { ok: true, ignored: 'unauthorized_price_or_quantity' };
      }
    }

    if (
      existing &&
      isEventBlockedByExistingTimestampOrState(existing, sub.id, dbStatus, forceInactive)
    ) {
      return { ok: true, ignored: 'stale_or_superseded_event' };
    }

    if (existing) {
      const replacement = await canReplaceDifferentSubscription(
        existing,
        sub,
        dbStatus,
        forceInactive
      );
      if (replacement.failed) return { ok: false };
      if (!replacement.allowed) {
        return { ok: true, ignored: replacement.ignored ?? 'different_active_subscription_exists' };
      }
    }

    const periodEndIso = toIsoFromUnixSeconds(sub.current_period_end);
    const isPeriodExpired =
      typeof sub.current_period_end === 'number' &&
      Number.isFinite(sub.current_period_end) &&
      sub.current_period_end * 1000 <= Date.now();

    const isActive =
      Boolean(allowedInterval) &&
      !forceInactive &&
      !isPeriodExpired &&
      (dbStatus === 'active' || dbStatus === 'trialing');

    const record = {
      plan: isActive ? 'premium' : 'free',
      status: dbStatus,
      billing_interval: allowedInterval ?? null,
      stripe_customer_id: customerId,
      stripe_subscription_id: sub.id,
      current_period_end: periodEndIso,
      cancel_at_period_end: Boolean(sub.cancel_at_period_end),
      // Stocke l'horodatage de l'événement Stripe (seule colonne temporelle existante dans le schéma SQL)
      updated_at: eventCreatedIso,
    };

    if (!existing) {
      const { data: insertedRows, error: insertError } = await supabase
        .from('subscriptions')
        .insert({ user_id: normalizedUserId, ...record })
        .select('user_id');

      if (!insertError) {
        if (Array.isArray(insertedRows) && insertedRows.length > 0) {
          return { ok: true };
        }
        return { ok: false };
      }

      if (insertError.code !== '23505') return { ok: false };

      // Conflit 23505 : vérifier d'abord s'il s'agit d'un autre utilisateur (customer/subscription unique)
      const insertOwnership = await verifyOwnershipConflictForInsert(
        normalizedUserId,
        sub.id,
        customerId
      );
      if (insertOwnership.failed) return { ok: false };
      if (insertOwnership.conflict) return { ok: true, ignored: 'ownership_conflict' };

      // Sinon course concurrente sur le même user_id : relecture + règle explicite de remplacement
      const raceExisting = await fetchExistingSubscription(normalizedUserId);
      if (raceExisting.failed) return { ok: false };
      if (!raceExisting.row) return { ok: false };

      if (
        isEventBlockedByExistingTimestampOrState(raceExisting.row, sub.id, dbStatus, forceInactive)
      ) {
        return { ok: true, ignored: 'stale_or_superseded_event' };
      }

      const raceReplacement = await canReplaceDifferentSubscription(
        raceExisting.row,
        sub,
        dbStatus,
        forceInactive
      );
      if (raceReplacement.failed) return { ok: false };
      if (!raceReplacement.allowed) {
        return {
          ok: true,
          ignored: raceReplacement.ignored ?? 'different_active_subscription_exists',
        };
      }

      return await conditionalUpdateAndVerify(
        normalizedUserId,
        record,
        sub,
        dbStatus,
        forceInactive,
        raceExisting.row.stripe_subscription_id
      );
    }

    return await conditionalUpdateAndVerify(
      normalizedUserId,
      record,
      sub,
      dbStatus,
      forceInactive,
      existing.stripe_subscription_id
    );
  }

  let ok = true;
  let ignored: string | undefined;

  try {
    // 1. Activation après paiement Checkout confirmé (immédiat ou différé)
    if (
      event.type === 'checkout.session.completed' ||
      event.type === 'checkout.session.async_payment_succeeded'
    ) {
      const session = event.data.object as Stripe.Checkout.Session;
      if (session.mode !== 'subscription') {
        ignored = 'not_subscription_session';
      } else {
        const isPaid =
          session.payment_status === 'paid' || session.payment_status === 'no_payment_required';
        const subscriptionId = getStripeObjectId(session.subscription);
        const customerId = getStripeObjectId(session.customer);

        if (!isPaid) {
          ignored = 'payment_not_confirmed';
        } else if (!subscriptionId) {
          ignored = 'missing_subscription_id';
        } else {
          const retrieved = await safeRetrieveSubscription(stripe, subscriptionId);
          if (retrieved.failed) {
            ok = false;
          } else if (retrieved.notFound || !retrieved.sub) {
            ignored = 'subscription_not_found';
          } else {
            const consistentMeta = resolveConsistentMetadataUserId([
              session.metadata?.user_id,
              session.client_reference_id,
              retrieved.sub.metadata?.user_id,
            ]);
            if (consistentMeta.conflict) {
              ignored = consistentMeta.conflict;
            } else {
              const resolved = await resolveUserIdFromStripe(
                consistentMeta.userId,
                subscriptionId,
                customerId || getStripeObjectId(retrieved.sub.customer)
              );
              if (resolved.failed) {
                ok = false;
              } else if (!resolved.userId) {
                ignored = resolved.ignored ?? 'user_not_found';
              } else {
                const result = await syncSubscriptionRecord(resolved.userId, retrieved.sub);
                ok = result.ok;
                ignored = result.ignored;
              }
            }
          }
        }
      }
    }

    // 1b. Paiement différé Checkout échoué
    if (event.type === 'checkout.session.async_payment_failed') {
      const session = event.data.object as Stripe.Checkout.Session;
      if (session.mode !== 'subscription') {
        ignored = 'not_subscription_session';
      } else {
        const subscriptionId = getStripeObjectId(session.subscription);
        const customerId = getStripeObjectId(session.customer);
        if (!subscriptionId) {
          ignored = 'missing_subscription_id';
        } else {
          const retrieved = await safeRetrieveSubscription(stripe, subscriptionId, [
            'latest_invoice',
          ]);
          if (retrieved.failed) {
            ok = false;
          } else if (retrieved.notFound || !retrieved.sub) {
            ignored = 'subscription_not_found';
          } else {
            const consistentMeta = resolveConsistentMetadataUserId([
              session.metadata?.user_id,
              session.client_reference_id,
              retrieved.sub.metadata?.user_id,
            ]);
            if (consistentMeta.conflict) {
              ignored = consistentMeta.conflict;
            } else {
              const resolved = await resolveUserIdFromStripe(
                consistentMeta.userId,
                subscriptionId,
                customerId || getStripeObjectId(retrieved.sub.customer)
              );
              if (resolved.failed) {
                ok = false;
              } else if (!resolved.userId) {
                ignored = resolved.ignored ?? 'user_not_found';
              } else {
                const latestInv = retrieved.sub.latest_invoice;
                const isAlreadyPaid =
                  typeof latestInv === 'object' &&
                  latestInv !== null &&
                  latestInv.status === 'paid' &&
                  (retrieved.sub.status === 'active' || retrieved.sub.status === 'trialing');

                if (isAlreadyPaid) {
                  ignored = 'payment_already_recovered';
                } else {
                  const overrideStatus: DbSubscriptionStatus =
                    retrieved.sub.status === 'active' || retrieved.sub.status === 'trialing'
                      ? 'past_due'
                      : normalizeDbStatus(retrieved.sub.status, false);
                  const result = await syncSubscriptionRecord(resolved.userId, retrieved.sub, {
                    overrideStatus,
                  });
                  ok = result.ok;
                  ignored = result.ignored;
                }
              }
            }
          }
        }
      }
    }

    // 2. Création, mise à jour, pause, reprise ou suppression d'abonnement
    if (
      event.type === 'customer.subscription.created' ||
      event.type === 'customer.subscription.updated' ||
      event.type === 'customer.subscription.paused' ||
      event.type === 'customer.subscription.resumed' ||
      event.type === 'customer.subscription.deleted'
    ) {
      const subscription = event.data.object as Stripe.Subscription;
      const customerId = getStripeObjectId(subscription.customer);
      const consistentMeta = resolveConsistentMetadataUserId([subscription.metadata?.user_id]);
      if (consistentMeta.conflict) {
        ignored = consistentMeta.conflict;
      } else {
        const resolved = await resolveUserIdFromStripe(
          consistentMeta.userId,
          subscription.id,
          customerId
        );
        if (resolved.failed) {
          ok = false;
        } else if (!resolved.userId) {
          ignored = resolved.ignored ?? 'user_not_found';
        } else {
          const forceInactive =
            event.type === 'customer.subscription.deleted' ||
            event.type === 'customer.subscription.paused';
          const result = await syncSubscriptionRecord(resolved.userId, subscription, {
            forceInactive,
          });
          ok = result.ok;
          ignored = result.ignored;
        }
      }
    }

    // 3. Renouvellements réussis (facture payée)
    if (event.type === 'invoice.paid' || event.type === 'invoice.payment_succeeded') {
      const invoice = event.data.object as Stripe.Invoice;
      const subscriptionId = getStripeObjectId(invoice.subscription);
      const customerId = getStripeObjectId(invoice.customer);
      if (!subscriptionId) {
        ignored = 'non_subscription_invoice';
      } else {
        const retrieved = await safeRetrieveSubscription(stripe, subscriptionId);
        if (retrieved.failed) {
          ok = false;
        } else if (retrieved.notFound || !retrieved.sub) {
          ignored = 'subscription_not_found';
        } else {
          const consistentMeta = resolveConsistentMetadataUserId([
            retrieved.sub.metadata?.user_id,
            invoice.subscription_details?.metadata?.user_id,
            invoice.metadata?.user_id,
          ]);
          if (consistentMeta.conflict) {
            ignored = consistentMeta.conflict;
          } else {
            const resolved = await resolveUserIdFromStripe(
              consistentMeta.userId,
              subscriptionId,
              customerId || getStripeObjectId(retrieved.sub.customer)
            );
            if (resolved.failed) {
              ok = false;
            } else if (!resolved.userId) {
              ignored = resolved.ignored ?? 'user_not_found';
            } else {
              const result = await syncSubscriptionRecord(resolved.userId, retrieved.sub);
              ok = result.ok;
              ignored = result.ignored;
            }
          }
        }
      }
    }

    // 4. Paiement refusé / échoué : désactivation propre sans écraser une facture déjà régularisée
    if (event.type === 'invoice.payment_failed') {
      const invoice = event.data.object as Stripe.Invoice;
      const subscriptionId = getStripeObjectId(invoice.subscription);
      const customerId = getStripeObjectId(invoice.customer);

      if (!subscriptionId) {
        ignored = 'non_subscription_invoice';
      } else {
        const retrieved = await safeRetrieveSubscription(stripe, subscriptionId, [
          'latest_invoice',
        ]);
        if (retrieved.failed) {
          ok = false;
        } else if (retrieved.notFound || !retrieved.sub) {
          ignored = 'subscription_not_found';
        } else {
          const consistentMeta = resolveConsistentMetadataUserId([
            retrieved.sub.metadata?.user_id,
            invoice.subscription_details?.metadata?.user_id,
            invoice.metadata?.user_id,
          ]);
          if (consistentMeta.conflict) {
            ignored = consistentMeta.conflict;
          } else {
            const resolved = await resolveUserIdFromStripe(
              consistentMeta.userId,
              subscriptionId,
              customerId || getStripeObjectId(retrieved.sub.customer)
            );
            if (resolved.failed) {
              ok = false;
            } else if (!resolved.userId) {
              ignored = resolved.ignored ?? 'user_not_found';
            } else {
              const latestInv = retrieved.sub.latest_invoice;
              const latestInvId = getStripeObjectId(latestInv);
              const sameInvoiceAlreadyPaid =
                typeof latestInv === 'object' &&
                latestInv !== null &&
                latestInv.id === invoice.id &&
                latestInv.status === 'paid';
              const newerInvoiceAndActive =
                Boolean(latestInvId) &&
                latestInvId !== invoice.id &&
                (retrieved.sub.status === 'active' || retrieved.sub.status === 'trialing');

              if (sameInvoiceAlreadyPaid) {
                ignored = 'invoice_already_paid';
              } else if (newerInvoiceAndActive) {
                const result = await syncSubscriptionRecord(resolved.userId, retrieved.sub);
                ok = result.ok;
                ignored = result.ignored;
              } else {
                const targetStatus: DbSubscriptionStatus =
                  retrieved.sub.status === 'active' || retrieved.sub.status === 'trialing'
                    ? 'past_due'
                    : normalizeDbStatus(retrieved.sub.status, false);
                const result = await syncSubscriptionRecord(resolved.userId, retrieved.sub, {
                  overrideStatus: targetStatus,
                });
                ok = result.ok;
                ignored = result.ignored;
              }
            }
          }
        }
      }
    }
  } catch {
    ok = false;
  }

  if (!ok) {
    // Libère le bail 'pending:' pour permettre à Stripe de relivrer l'événement immédiatement
    const claimReleased = await releaseEventClaim();
    return new Response(
      claimReleased
        ? 'Erreur de synchronisation Supabase'
        : 'Erreur de synchronisation Supabase et libération idempotence',
      { status: 500 }
    );
  }

  const finalized = await finalizeEventClaim();
  if (!finalized) {
    return new Response('Erreur finalisation idempotence Supabase', { status: 500 });
  }

  return new Response(
    JSON.stringify(ignored ? { received: true, ignored } : { received: true }),
    {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }
  );
});
