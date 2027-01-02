// Fonction de référence Supabase Edge Function : create-checkout-session
// À déployer sur votre projet Supabase existant avec les secrets serveur :
// STRIPE_SECRET_KEY, STRIPE_PRICE_MONTHLY_ID, STRIPE_PRICE_ANNUAL_ID,
// APP_URL, SUPABASE_URL, SUPABASE_ANON_KEY
//
// Ce fichier s'exécute exclusivement côté serveur : aucune clé secrète n'est exposée au navigateur.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import Stripe from 'https://esm.sh/stripe@17.7.0?target=deno';

const STRIPE_API_VERSION = '2025-02-24.acacia';

const ALLOWED_ORIGINS = [Deno.env.get('APP_URL') ?? '']
  .map((value) => value.trim().replace(/\/+$/, ''))
  .filter(Boolean);

const BLOCKING_STRIPE_STATUSES = new Set([
  'active',
  'trialing',
  'incomplete',
  'past_due',
  'unpaid',
  'paused',
]);

const DB_PENDING_OR_UNPAID_STATUSES = new Set(['incomplete', 'past_due', 'unpaid']);
const MAX_PAGINATION_PAGES = 10;

function buildCorsHeaders(allowOrigin: string): Record<string, string> {
  const headers: Record<string, string> = {
    'Access-Control-Allow-Headers': 'authorization, content-type, apikey, x-client-info',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
  if (allowOrigin) {
    headers['Access-Control-Allow-Origin'] = allowOrigin;
  }
  return headers;
}

function jsonResponse(
  body: Record<string, unknown>,
  status: number,
  allowOrigin: string
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...buildCorsHeaders(allowOrigin),
    },
  });
}

function isResourceMissingError(err: unknown): boolean {
  const e = err as { code?: string; statusCode?: number };
  return e?.code === 'resource_missing' || e?.statusCode === 404;
}

function getStripeObjectId(value: string | { id?: string } | null | undefined): string {
  if (typeof value === 'string') return value.trim();
  if (value && typeof value === 'object' && typeof value.id === 'string') {
    return value.id.trim();
  }
  return '';
}

function normalizeOwnerId(value: string | null | undefined): string {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function hasSessionOwnershipConflict(
  session: Stripe.Checkout.Session,
  currentUserId: string
): boolean {
  const owners = [
    normalizeOwnerId(session.metadata?.user_id),
    normalizeOwnerId(session.client_reference_id),
  ].filter(Boolean);
  return owners.some((owner) => owner !== currentUserId);
}

async function listAllSubscriptionsForCustomer(
  stripe: Stripe,
  customerId: string
): Promise<Stripe.Subscription[]> {
  const results: Stripe.Subscription[] = [];
  let startingAfter: string | undefined;

  for (let page = 0; page < MAX_PAGINATION_PAGES; page += 1) {
    const response = await stripe.subscriptions.list({
      customer: customerId,
      status: 'all',
      limit: 100,
      ...(startingAfter ? { starting_after: startingAfter } : {}),
    });

    results.push(...response.data);
    if (!response.has_more) {
      return results;
    }

    const last = response.data[response.data.length - 1];
    if (!last?.id) {
      throw new Error('Pagination Stripe incomplète (identifiant manquant).');
    }
    startingAfter = last.id;
  }

  throw new Error('Trop d’abonnements historiques pour vérifier le compte en toute sécurité.');
}

async function listAllOpenCheckoutSessionsForCustomer(
  stripe: Stripe,
  customerId: string
): Promise<Stripe.Checkout.Session[]> {
  const results: Stripe.Checkout.Session[] = [];
  let startingAfter: string | undefined;

  for (let page = 0; page < MAX_PAGINATION_PAGES; page += 1) {
    const response = await stripe.checkout.sessions.list({
      customer: customerId,
      status: 'open',
      limit: 100,
      ...(startingAfter ? { starting_after: startingAfter } : {}),
    });

    results.push(...response.data);
    if (!response.has_more) {
      return results;
    }

    const last = response.data[response.data.length - 1];
    if (!last?.id) {
      throw new Error('Pagination des sessions Checkout incomplète.');
    }
    startingAfter = last.id;
  }

  throw new Error('Trop de sessions Checkout ouvertes pour vérifier le compte en toute sécurité.');
}

async function listMatchingCustomersByEmail(
  stripe: Stripe,
  email: string
): Promise<Stripe.Customer[]> {
  const results: Stripe.Customer[] = [];
  let startingAfter: string | undefined;

  for (let page = 0; page < MAX_PAGINATION_PAGES; page += 1) {
    const response = await stripe.customers.list({
      email,
      limit: 100,
      ...(startingAfter ? { starting_after: startingAfter } : {}),
    });

    for (const customer of response.data) {
      if (!('deleted' in customer && customer.deleted)) {
        results.push(customer);
      }
    }

    if (!response.has_more) {
      return results;
    }

    const last = response.data[response.data.length - 1];
    if (!last?.id) {
      throw new Error('Pagination des clients Stripe incomplète.');
    }
    startingAfter = last.id;
  }

  throw new Error('Trop de clients Stripe associés à cette adresse e-mail.');
}

function getBlockingErrorMessage(status: string): string {
  if (status === 'active' || status === 'trialing') {
    return 'Votre abonnement Premium est déjà actif. Utilisez la gestion d’abonnement pour modifier ou annuler votre formule.';
  }
  if (status === 'paused') {
    return 'Un abonnement Stripe est actuellement suspendu sur votre compte. Utilisez la gestion d’abonnement pour le reprendre ou le résilier avant d’en souscrire un nouveau.';
  }
  return 'Un abonnement est déjà en cours de paiement ou en attente de régularisation. Utilisez la gestion d’abonnement pour mettre à jour votre moyen de paiement.';
}

function isSessionUsable(session: Stripe.Checkout.Session, minTtlMs: number): boolean {
  return (
    typeof session.url === 'string' &&
    session.url.length > 0 &&
    typeof session.expires_at === 'number' &&
    session.expires_at * 1000 > Date.now() + minTtlMs
  );
}

Deno.serve(async (req: Request) => {
  const origin = (req.headers.get('Origin') ?? '').replace(/\/+$/, '');
  const allowOrigin = ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0] ?? '';

  if (req.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: buildCorsHeaders(allowOrigin),
    });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Méthode non autorisée.' }, 405, allowOrigin);
  }

  const stripeSecret = Deno.env.get('STRIPE_SECRET_KEY')?.trim();
  const supabaseUrl = Deno.env.get('SUPABASE_URL')?.trim();
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')?.trim();
  const returnBase = ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0] ?? '';

  if (!stripeSecret || !supabaseUrl || !supabaseAnonKey || !returnBase) {
    return jsonResponse(
      { error: 'Stripe ou APP_URL n’est pas encore configuré côté serveur.' },
      503,
      allowOrigin
    );
  }

  const authHeader = req.headers.get('Authorization') ?? '';
  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authHeader } },
  });

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return jsonResponse({ error: 'Authentification requise.' }, 401, allowOrigin);
  }

  const currentUserId = normalizeOwnerId(user.id);

  const rawBody = await req.json().catch(() => null);
  const body =
    rawBody && typeof rawBody === 'object' && !Array.isArray(rawBody)
      ? (rawBody as { interval?: unknown })
      : {};

  if (body.interval !== 'month' && body.interval !== 'year') {
    return jsonResponse(
      { error: 'Fréquence d’abonnement invalide (mensuel ou annuel requis).' },
      400,
      allowOrigin
    );
  }

  const interval = body.interval;
  const priceId = (
    interval === 'year'
      ? Deno.env.get('STRIPE_PRICE_ANNUAL_ID')
      : Deno.env.get('STRIPE_PRICE_MONTHLY_ID')
  )?.trim();

  if (!priceId) {
    return jsonResponse(
      { error: 'Tarif Stripe non configuré pour cette formule.' },
      503,
      allowOrigin
    );
  }

  // Lecture stricte de la ligne d'abonnement existante dans Supabase (colonnes réelles uniquement)
  const { data: existingSub, error: existingSubError } = await supabase
    .from('subscriptions')
    .select('plan, status, stripe_customer_id, stripe_subscription_id, current_period_end')
    .eq('user_id', user.id)
    .maybeSingle();

  if (existingSubError) {
    return jsonResponse(
      { error: 'Impossible de vérifier votre statut d’abonnement pour le moment.' },
      500,
      allowOrigin
    );
  }

  // Ne bloque immédiatement sur Supabase que si current_period_end est présent, valide et futur.
  // Une date current_period_end absente ou expirée impose une vérification directe chez Stripe.
  const hasValidFuturePeriodEnd = (() => {
    if (!existingSub?.current_period_end) return false;
    const ms = new Date(existingSub.current_period_end).getTime();
    return !Number.isNaN(ms) && ms > Date.now();
  })();

  if (
    existingSub?.plan === 'premium' &&
    (existingSub.status === 'active' || existingSub.status === 'trialing') &&
    hasValidFuturePeriodEnd
  ) {
    return jsonResponse(
      { error: getBlockingErrorMessage(existingSub.status) },
      409,
      allowOrigin
    );
  }

  const storedCustomerId =
    typeof existingSub?.stripe_customer_id === 'string' && existingSub.stripe_customer_id.trim()
      ? existingSub.stripe_customer_id.trim()
      : undefined;
  const storedSubscriptionId =
    typeof existingSub?.stripe_subscription_id === 'string' &&
    existingSub.stripe_subscription_id.trim()
      ? existingSub.stripe_subscription_id.trim()
      : undefined;

  const dbReportsUnverifiedActiveOrPending =
    (existingSub?.plan === 'premium' &&
      (existingSub.status === 'active' || existingSub.status === 'trialing')) ||
    Boolean(existingSub?.status && DB_PENDING_OR_UNPAID_STATUSES.has(existingSub.status));

  try {
    // stripe@17.7.0 est la version SDK épinglée correspondant à l'API 2025-02-24.acacia
    const stripe = new Stripe(stripeSecret, { apiVersion: STRIPE_API_VERSION });

    // 0. Vérifie auprès de Stripe que le tarif choisi est actif, récurrent et de la bonne périodicité
    let retrievedPrice: Stripe.Price;
    try {
      retrievedPrice = await stripe.prices.retrieve(priceId);
    } catch (priceErr) {
      if (isResourceMissingError(priceErr)) {
        return jsonResponse(
          { error: 'Le tarif Stripe configuré pour cette formule est introuvable.' },
          503,
          allowOrigin
        );
      }
      throw priceErr;
    }

    const isValidPrice =
      retrievedPrice.active === true &&
      retrievedPrice.type === 'recurring' &&
      retrievedPrice.recurring?.interval === interval &&
      retrievedPrice.recurring?.interval_count === 1 &&
      retrievedPrice.recurring?.usage_type !== 'metered';

    if (!isValidPrice) {
      return jsonResponse(
        {
          error:
            'Le tarif Stripe configuré pour cette formule est inactif ou ne correspond pas à la périodicité demandée.',
        },
        503,
        allowOrigin
      );
    }

    const customerIdsToCheck = new Set<string>();
    const checkedCustomerIds = new Set<string>();
    const verifiedCustomerOwners = new Map<string, string>();
    let validCustomerId: string | undefined;
    let verifiedAnyStripeRecord = false;

    // 1. Vérifie l'ancien client Stripe enregistré en base avant d'en créer un nouveau
    if (storedCustomerId) {
      try {
        const retrievedCustomer = await stripe.customers.retrieve(storedCustomerId);
        if (!('deleted' in retrievedCustomer && retrievedCustomer.deleted)) {
          verifiedAnyStripeRecord = true;
          const customerOwner = normalizeOwnerId(retrievedCustomer.metadata?.user_id);
          if (customerOwner && customerOwner !== currentUserId) {
            return jsonResponse(
              {
                error:
                  'Conflit de propriété détecté sur le compte client Stripe enregistré. Veuillez contacter le support.',
              },
              409,
              allowOrigin
            );
          }
          validCustomerId = retrievedCustomer.id;
          customerIdsToCheck.add(retrievedCustomer.id);
          verifiedCustomerOwners.set(retrievedCustomer.id, customerOwner);
        }
      } catch (customerErr) {
        if (!isResourceMissingError(customerErr)) {
          throw customerErr;
        }
      }
    }

    // 2. Vérifie TOUJOURS l'abonnement Stripe enregistré en base (même si validCustomerId est déjà trouvé)
    if (storedSubscriptionId) {
      try {
        const retrievedSub = await stripe.subscriptions.retrieve(storedSubscriptionId);
        verifiedAnyStripeRecord = true;
        const subOwner = normalizeOwnerId(retrievedSub.metadata?.user_id);
        if (subOwner && subOwner !== currentUserId) {
          return jsonResponse(
            {
              error:
                'L’abonnement Stripe enregistré sur votre compte appartient à un autre utilisateur. Veuillez contacter le support.',
            },
            409,
            allowOrigin
          );
        }

        const subCustomerId = getStripeObjectId(retrievedSub.customer);
        if (validCustomerId && subCustomerId && subCustomerId !== validCustomerId) {
          return jsonResponse(
            {
              error:
                'Incohérence détectée entre votre client Stripe et votre abonnement enregistré. Veuillez contacter le support.',
            },
            409,
            allowOrigin
          );
        }

        if (subCustomerId) {
          try {
            const subCustomer = await stripe.customers.retrieve(subCustomerId);
            if (!('deleted' in subCustomer && subCustomer.deleted)) {
              const subCustomerOwner = normalizeOwnerId(subCustomer.metadata?.user_id);
              if (
                (subCustomerOwner && subCustomerOwner !== currentUserId) ||
                (subCustomerOwner && subOwner && subCustomerOwner !== subOwner)
              ) {
                return jsonResponse(
                  {
                    error:
                      'Conflit de propriété entre le client Stripe et l’abonnement enregistré. Veuillez contacter le support.',
                  },
                  409,
                  allowOrigin
                );
              }
              if (!validCustomerId) {
                validCustomerId = subCustomer.id;
              }
              customerIdsToCheck.add(subCustomer.id);
              verifiedCustomerOwners.set(subCustomer.id, subCustomerOwner);
            }
          } catch (subCustErr) {
            if (!isResourceMissingError(subCustErr)) {
              throw subCustErr;
            }
          }
        }

        if (BLOCKING_STRIPE_STATUSES.has(retrievedSub.status)) {
          return jsonResponse(
            { error: getBlockingErrorMessage(retrievedSub.status) },
            409,
            allowOrigin
          );
        }
      } catch (subErr) {
        if (!isResourceMissingError(subErr)) {
          throw subErr;
        }
      }
    }

    // 3. Sans client vérifié, recherche les clients Stripe existants avec la même adresse e-mail
    // rattachés explicitement à cet utilisateur (éviter tout doublon ou conflit cross-compte)
    const normalizedEmail = user.email?.trim() ?? '';
    if (!validCustomerId && normalizedEmail) {
      const candidateCustomers = await listMatchingCustomersByEmail(stripe, normalizedEmail);
      for (const candidate of candidateCustomers) {
        const candidateOwner = normalizeOwnerId(candidate.metadata?.user_id);
        if (candidateOwner && candidateOwner !== currentUserId) {
          continue;
        }

        const candidateSubs = await listAllSubscriptionsForCustomer(stripe, candidate.id);
        checkedCustomerIds.add(candidate.id);

        const ownedSubs = candidateSubs.filter((sub) => {
          const subOwner = normalizeOwnerId(sub.metadata?.user_id);
          return candidateOwner === currentUserId || subOwner === currentUserId;
        });

        if (candidateOwner !== currentUserId && ownedSubs.length === 0) {
          continue;
        }

        // Conflit explicite si le client ou ses abonnements mêlent deux propriétaires différents
        const foreignOwnedSub = candidateSubs.find((sub) => {
          const subOwner = normalizeOwnerId(sub.metadata?.user_id);
          return Boolean(subOwner && subOwner !== currentUserId);
        });
        if (foreignOwnedSub) {
          return jsonResponse(
            {
              error:
                'Conflit de propriété détecté entre un client Stripe et un abonnement associé. Veuillez contacter le support.',
            },
            409,
            allowOrigin
          );
        }

        verifiedAnyStripeRecord = true;
        verifiedCustomerOwners.set(candidate.id, candidateOwner);

        const blockingSub = candidateSubs.find((sub) => BLOCKING_STRIPE_STATUSES.has(sub.status));
        if (blockingSub) {
          return jsonResponse(
            { error: getBlockingErrorMessage(blockingSub.status) },
            409,
            allowOrigin
          );
        }

        if (!validCustomerId) {
          validCustomerId = candidate.id;
        }
        customerIdsToCheck.add(candidate.id);
      }
    }

    // 4. Vérifie intégralement (avec pagination) les abonnements et propriétaires des clients non encore contrôlés
    for (const customerId of customerIdsToCheck) {
      if (checkedCustomerIds.has(customerId)) continue;
      const stripeSubs = await listAllSubscriptionsForCustomer(stripe, customerId);
      checkedCustomerIds.add(customerId);
      const customerOwner = verifiedCustomerOwners.get(customerId) ?? '';

      for (const sub of stripeSubs) {
        const subOwner = normalizeOwnerId(sub.metadata?.user_id);
        if (subOwner && (subOwner !== currentUserId || (customerOwner && subOwner !== customerOwner))) {
          return jsonResponse(
            {
              error:
                'Conflit de propriété détecté entre le client Stripe et un abonnement associé. Veuillez contacter le support.',
            },
            409,
            allowOrigin
          );
        }
      }

      const blockingSub = stripeSubs.find((sub) => BLOCKING_STRIPE_STATUSES.has(sub.status));
      if (blockingSub) {
        return jsonResponse(
          { error: getBlockingErrorMessage(blockingSub.status) },
          409,
          allowOrigin
        );
      }
    }

    // Fail-closed si Supabase signale un statut actif/en attente sans date future vérifiée
    // et qu'aucun enregistrement Stripe n'a pu être vérifié pour confirmer la résiliation.
    if (dbReportsUnverifiedActiveOrPending && !verifiedAnyStripeRecord) {
      return jsonResponse(
        { error: getBlockingErrorMessage(existingSub?.status ?? 'incomplete') },
        409,
        allowOrigin
      );
    }

    // 5. Assure l'existence d'un client Stripe unique AVANT la création Checkout afin que deux
    // requêtes simultanées (même de part et d'autre d'une fenêtre de 10 s) convergent vers le même client.
    if (!validCustomerId) {
      const dayBucket = Math.floor(Date.now() / 86_400_000);
      const createdCustomer = await stripe.customers.create(
        {
          ...(normalizedEmail ? { email: normalizedEmail } : {}),
          metadata: { user_id: user.id },
        },
        { idempotencyKey: `customer-create:${user.id}:${normalizedEmail || 'no-email'}:${dayBucket}` }
      );
      if ('deleted' in createdCustomer && createdCustomer.deleted) {
        return jsonResponse(
          { error: 'Impossible de préparer votre compte client Stripe. Veuillez réessayer.' },
          409,
          allowOrigin
        );
      }
      const createdOwner = normalizeOwnerId(createdCustomer.metadata?.user_id);
      if (createdOwner && createdOwner !== currentUserId) {
        return jsonResponse(
          {
            error:
              'Conflit de propriété détecté lors de la préparation du compte client Stripe. Veuillez contacter le support.',
          },
          409,
          allowOrigin
        );
      }
      validCustomerId = createdCustomer.id;
    }

    // 6. Contrôle des sessions Checkout ouvertes existantes pour ce client unique
    const openSessions = await listAllOpenCheckoutSessionsForCustomer(stripe, validCustomerId);
    for (const openSession of openSessions) {
      if (openSession.mode !== 'subscription') continue;

      if (hasSessionOwnershipConflict(openSession, currentUserId)) {
        return jsonResponse(
          {
            error:
              'Conflit de propriété détecté sur une session de paiement Stripe en cours. Veuillez contacter le support.',
          },
          409,
          allowOrigin
        );
      }

      if (
        openSession.metadata?.billing_interval === interval &&
        isSessionUsable(openSession, 60_000)
      ) {
        return jsonResponse({ url: openSession.url as string }, 200, allowOrigin);
      }

      // L'utilisateur change de formule ou la session est sur le point d'expirer : clôture propre
      try {
        await stripe.checkout.sessions.expire(openSession.id);
      } catch (expireErr) {
        if (!isResourceMissingError(expireErr)) {
          return jsonResponse(
            {
              error:
                'Une session de paiement est déjà en cours. Veuillez la finaliser ou réessayer dans quelques instants.',
            },
            409,
            allowOrigin
          );
        }
      }
    }

    // Clé d'idempotence courte contre les doubles-clics immédiats + élection canonique post-création
    // pour empêcher les créations simultanées même à cheval sur la fenêtre de 10 secondes.
    const idempotencyWindow = Math.floor(Date.now() / 10_000);
    const idempotencyKey = `checkout:${user.id}:${interval}:${priceId}:${validCustomerId}:${idempotencyWindow}`;

    const session = await stripe.checkout.sessions.create(
      {
        mode: 'subscription',
        customer: validCustomerId,
        line_items: [{ price: priceId, quantity: 1 }],
        client_reference_id: user.id,
        metadata: { user_id: user.id, billing_interval: interval },
        subscription_data: {
          metadata: { user_id: user.id, billing_interval: interval },
        },
        success_url: `${returnBase}/#abonnement-confirme`,
        cancel_url: `${returnBase}/#abonnement-annule`,
        locale: 'fr',
      },
      { idempotencyKey }
    );

    if (!session.url) {
      return jsonResponse(
        { error: 'Impossible de générer la session de paiement Stripe.' },
        502,
        allowOrigin
      );
    }

    // 7. Relecture immédiate post-création : élection déterministe d'une unique session canonique
    // (created croissant, puis id croissant) afin d'éliminer les doublons simultanés inter-fenêtres.
    const openSessionsAfter = await listAllOpenCheckoutSessionsForCustomer(stripe, validCustomerId);
    const eligibleOpenSessions: Stripe.Checkout.Session[] = [];
    for (const candidateSession of openSessionsAfter) {
      if (candidateSession.mode !== 'subscription') continue;
      if (hasSessionOwnershipConflict(candidateSession, currentUserId)) {
        return jsonResponse(
          {
            error:
              'Conflit de propriété détecté sur une session de paiement Stripe. Veuillez contacter le support.',
          },
          409,
          allowOrigin
        );
      }
      eligibleOpenSessions.push(candidateSession);
    }

    eligibleOpenSessions.sort((a, b) => {
      const createdDiff = (a.created ?? 0) - (b.created ?? 0);
      if (createdDiff !== 0) return createdDiff;
      return a.id.localeCompare(b.id);
    });

    const winner = eligibleOpenSessions[0];
    if (winner && winner.id !== session.id) {
      try {
        await stripe.checkout.sessions.expire(session.id);
      } catch (expireErr) {
        if (!isResourceMissingError(expireErr)) {
          throw expireErr;
        }
      }

      if (winner.metadata?.billing_interval === interval && isSessionUsable(winner, 30_000)) {
        return jsonResponse({ url: winner.url as string }, 200, allowOrigin);
      }

      return jsonResponse(
        {
          error:
            'Une session de paiement est déjà en cours pour votre compte. Veuillez la finaliser ou réessayer dans quelques instants.',
        },
        409,
        allowOrigin
      );
    }

    return jsonResponse({ url: session.url }, 200, allowOrigin);
  } catch {
    return jsonResponse(
      { error: 'Erreur temporaire lors de la création de la session Stripe.' },
      502,
      allowOrigin
    );
  }
});
