import crypto from 'node:crypto';

/**
 * Intégration Stripe préparée, sans SDK ni dépendance externe : appels REST
 * directs et vérification locale des signatures de webhooks.
 *
 * Aucune activation Premium n'est jamais décidée par le navigateur : seuls les
 * webhooks signés par Stripe (et vérifiés ici) mettent à jour l'abonnement.
 * Sans variables d'environnement, aucune requête de paiement n'est envoyée.
 */

export const STRIPE_API_BASE = 'https://api.stripe.com/v1';
const WEBHOOK_TOLERANCE_SECONDS = 300;
const PRODUCT_NAME = 'Entre adultes Premium — abonnement mensuel';

export class StripeError extends Error {
  constructor(message, status = 502, code = 'STRIPE_ERROR') {
    super(message);
    this.name = 'StripeError';
    this.status = status;
    this.code = code;
  }
}

export function stripeConfig() {
  const secret = String(process.env.STRIPE_SECRET_KEY || '').trim();
  const publishable = String(process.env.STRIPE_PUBLISHABLE_KEY || '').trim();
  const webhookSecret = String(process.env.STRIPE_WEBHOOK_SECRET || '').trim();
  const priceId = String(process.env.STRIPE_PRICE_ID || '').trim();
  const mode = secret.startsWith('sk_live_') ? 'live' : secret.startsWith('sk_test_') ? 'test' : secret ? 'unknown' : null;
  return {
    configured: Boolean(secret),
    secret,
    publishableKey: publishable || null,
    webhookConfigured: Boolean(secret && webhookSecret),
    webhookSecret,
    priceId: priceId || null,
    mode,
  };
}

/** Aplatit un objet en paires de formulaire Stripe (clé[clé][...]=valeur). */
function flattenParams(params, prefix = '', out = new URLSearchParams()) {
  for (const [key, value] of Object.entries(params || {})) {
    if (value === undefined || value === null) continue;
    const name = prefix ? `${prefix}[${key}]` : key;
    if (typeof value === 'object') {
      flattenParams(value, name, out);
    } else {
      out.append(name, String(value));
    }
  }
  return out;
}

async function stripeRequest(pathname, { method = 'POST', params, query } = {}) {
  const cfg = stripeConfig();
  if (!cfg.configured) {
    throw new StripeError('Paiements Stripe non configurés.', 503, 'PAYMENTS_NOT_CONFIGURED');
  }
  let url = `${STRIPE_API_BASE}${pathname}`;
  const headers = {
    Authorization: `Bearer ${cfg.secret}`,
    Accept: 'application/json',
  };
  let body;
  if (method === 'POST') {
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
    body = flattenParams(params).toString();
  } else if (query) {
    const qs = flattenParams(query).toString();
    if (qs) url += `?${qs}`;
  }
  let res;
  try {
    res = await fetch(url, { method, headers, body });
  } catch {
    throw new StripeError('Stripe est injoignable pour le moment.', 502, 'STRIPE_UNREACHABLE');
  }
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok) {
    const message = data?.error?.message || 'Stripe a refusé la requête.';
    throw new StripeError(message, res.status === 400 ? 400 : 502, data?.error?.code || 'STRIPE_ERROR');
  }
  return data;
}

/** Crée une session Stripe Checkout (abonnement mensuel) et renvoie son URL hébergée. */
export async function createCheckoutSession({ user, origin, amountCents, currency = 'eur' }) {
  const cfg = stripeConfig();
  const successUrl = `${origin}/premium?checkout=success&session_id={CHECKOUT_SESSION_ID}`;
  const cancelUrl = `${origin}/premium?checkout=cancel`;
  const lineItem = cfg.priceId
    ? { price: cfg.priceId, quantity: 1 }
    : {
        quantity: 1,
        price_data: {
          currency,
          unit_amount: amountCents,
          recurring: { interval: 'month' },
          product_data: { name: PRODUCT_NAME },
        },
      };
  const params = {
    mode: 'subscription',
    success_url: successUrl,
    cancel_url: cancelUrl,
    client_reference_id: String(user.id),
    metadata: { user_id: String(user.id) },
    subscription_data: { metadata: { user_id: String(user.id) } },
    line_items: [lineItem],
  };
  if (user.stripe_customer_id) {
    params.customer = user.stripe_customer_id;
  } else {
    params.customer_email = user.email;
  }
  const session = await stripeRequest('/checkout/sessions', { params });
  if (!session?.url) throw new StripeError('Session de paiement indisponible.', 502, 'STRIPE_ERROR');
  return { id: session.id, url: session.url };
}

/** Ouvre le portail de facturation Stripe (gestion, moyens de paiement, résiliation). */
export async function createPortalSession({ customerId, origin }) {
  const session = await stripeRequest('/billing_portal/sessions', {
    params: { customer: customerId, return_url: `${origin}/premium` },
  });
  if (!session?.url) throw new StripeError('Portail de facturation indisponible.', 502, 'STRIPE_ERROR');
  return { id: session.id, url: session.url };
}

/** Récupère un abonnement Stripe (utilisé uniquement côté serveur pour vérifier l'état réel). */
export async function retrieveSubscription(subscriptionId) {
  return stripeRequest(`/subscriptions/${encodeURIComponent(subscriptionId)}`, { method: 'GET' });
}

/**
 * Vérifie la signature `Stripe-Signature` d'un webhook (schéma officiel v1) :
 * HMAC-SHA256 de "{timestamp}.{corps brut}" avec le secret de endpoint.
 * Retourne l'événement analysé uniquement si la signature est valide et récente.
 */
export function verifyWebhookSignature(rawBody, signatureHeader) {
  const cfg = stripeConfig();
  if (!cfg.webhookConfigured) {
    return { ok: false, status: 503, code: 'WEBHOOK_NOT_CONFIGURED', error: 'Webhook Stripe non configuré.' };
  }
  if (!rawBody || !Buffer.isBuffer(rawBody) || !signatureHeader) {
    return { ok: false, status: 400, code: 'INVALID_SIGNATURE', error: 'Signature Stripe manquante.' };
  }
  const parts = String(signatureHeader)
    .split(',')
    .map((part) => part.trim().split('='));
  let timestamp = null;
  const signatures = [];
  for (const [key, value] of parts) {
    if (key === 't') timestamp = value;
    if (key === 'v1' && value) signatures.push(value);
  }
  const ts = Number(timestamp);
  if (!timestamp || !Number.isFinite(ts) || signatures.length === 0) {
    return { ok: false, status: 400, code: 'INVALID_SIGNATURE', error: 'En-tête de signature Stripe invalide.' };
  }
  if (Math.abs(Math.floor(Date.now() / 1000) - ts) > WEBHOOK_TOLERANCE_SECONDS) {
    return { ok: false, status: 400, code: 'SIGNATURE_EXPIRED', error: 'Signature Stripe expirée.' };
  }
  const payload = `${timestamp}.${rawBody.toString('utf8')}`;
  const expected = crypto.createHmac('sha256', cfg.webhookSecret).update(payload, 'utf8').digest('hex');
  const expectedBuf = Buffer.from(expected, 'utf8');
  const matched = signatures.some((sig) => {
    const candidate = Buffer.from(sig, 'utf8');
    return candidate.length === expectedBuf.length && crypto.timingSafeEqual(candidate, expectedBuf);
  });
  if (!matched) {
    return { ok: false, status: 400, code: 'INVALID_SIGNATURE', error: 'Signature Stripe invalide.' };
  }
  let event;
  try {
    event = JSON.parse(rawBody.toString('utf8'));
  } catch {
    return { ok: false, status: 400, code: 'INVALID_PAYLOAD', error: 'Événement Stripe illisible.' };
  }
  if (!event || typeof event !== 'object' || !event.type) {
    return { ok: false, status: 400, code: 'INVALID_PAYLOAD', error: 'Événement Stripe incomplet.' };
  }
  return { ok: true, event };
}

/** Construit l'en-tête de signature (utile aux tests et à la vérification locale). */
export function signWebhookPayload(rawBody, secret, timestamp = Math.floor(Date.now() / 1000)) {
  const payload = `${timestamp}.${Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody)}`;
  const signature = crypto.createHmac('sha256', secret).update(payload, 'utf8').digest('hex');
  return `t=${timestamp},v1=${signature}`;
}
