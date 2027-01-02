// Fonction de référence Supabase Edge Function : create-portal-session
// Ouvre le portail client Stripe officiel pour gérer le moyen de paiement,
// consulter les factures, changer de formule (mensuel/annuel) ou annuler l'abonnement.
//
// Secrets serveur requis :
// STRIPE_SECRET_KEY, APP_URL, SUPABASE_URL, SUPABASE_ANON_KEY

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import Stripe from 'https://esm.sh/stripe@17.7.0?target=deno';

const STRIPE_API_VERSION = '2025-02-24.acacia';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ALLOWED_ORIGINS = (Deno.env.get('APP_URL') ?? '')
  .split(',')
  .map((value) => value.trim().replace(/\/+$/, ''))
  .filter(Boolean);

function normalizeUserId(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().toLowerCase();
  return UUID_RE.test(trimmed) ? trimmed : null;
}

function isSafeHttpsUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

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

function isStripeResourceMissing(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const record = err as { code?: unknown; statusCode?: unknown; type?: unknown };
  return (
    record.code === 'resource_missing' ||
    record.statusCode === 404 ||
    record.type === 'StripeInvalidRequestError' && record.code === 'resource_missing'
  );
}

Deno.serve(async (req: Request) => {
  const rawOrigin = (req.headers.get('Origin') ?? '').trim().replace(/\/+$/, '');
  const originAllowed = rawOrigin !== '' && ALLOWED_ORIGINS.includes(rawOrigin);
  const allowOrigin = originAllowed ? rawOrigin : '';

  if (req.method === 'OPTIONS') {
    if (rawOrigin && !originAllowed) {
      return new Response(null, { status: 403, headers: buildCorsHeaders('') });
    }
    return new Response(null, {
      status: 204,
      headers: buildCorsHeaders(allowOrigin),
    });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Méthode non autorisée.' }, 405, allowOrigin);
  }

  if (rawOrigin && !originAllowed) {
    return jsonResponse({ error: 'Origine non autorisée.' }, 403, '');
  }

  const stripeSecret = (Deno.env.get('STRIPE_SECRET_KEY') ?? '').trim();
  const supabaseUrl = (Deno.env.get('SUPABASE_URL') ?? '').trim();
  const supabaseAnonKey = (Deno.env.get('SUPABASE_ANON_KEY') ?? '').trim();
  const returnBase = originAllowed ? rawOrigin : ALLOWED_ORIGINS[0] ?? '';

  if (!stripeSecret || !supabaseUrl || !supabaseAnonKey || !returnBase) {
    return jsonResponse(
      { error: 'Le portail de gestion Stripe ou APP_URL n’est pas encore configuré côté serveur.' },
      503,
      allowOrigin
    );
  }

  const authHeader = (req.headers.get('Authorization') ?? '').trim();
  if (!authHeader.toLowerCase().startsWith('bearer ') || authHeader.length <= 7) {
    return jsonResponse({ error: 'Authentification requise.' }, 401, allowOrigin);
  }

  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authHeader } },
  });

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  const currentUserId = normalizeUserId(user?.id);
  if (authError || !user || !currentUserId) {
    return jsonResponse({ error: 'Authentification requise.' }, 401, allowOrigin);
  }

  // Politique RLS subscriptions_select_own : ne retourne que la ligne du membre authentifié
  const { data: subRow, error: subError } = await supabase
    .from('subscriptions')
    .select('stripe_customer_id')
    .eq('user_id', currentUserId)
    .maybeSingle();

  if (subError) {
    return jsonResponse(
      { error: 'Impossible de consulter votre abonnement dans Supabase.' },
      500,
      allowOrigin
    );
  }

  const customerId =
    typeof subRow?.stripe_customer_id === 'string' ? subRow.stripe_customer_id.trim() : '';

  if (!customerId) {
    return jsonResponse(
      { error: 'Aucun profil de facturation Stripe n’est associé à ce compte.' },
      404,
      allowOrigin
    );
  }

  const stripe = new Stripe(stripeSecret, { apiVersion: STRIPE_API_VERSION });

  try {
    const customer = await stripe.customers.retrieve(customerId);
    if ('deleted' in customer && customer.deleted) {
      return jsonResponse(
        { error: 'Ce profil de facturation Stripe n’est plus actif.' },
        404,
        allowOrigin
      );
    }

    const ownerMetaRaw =
      typeof customer.metadata?.user_id === 'string' ? customer.metadata.user_id.trim() : '';
    if (ownerMetaRaw) {
      const ownerMetaId = normalizeUserId(ownerMetaRaw);
      if (!ownerMetaId || ownerMetaId !== currentUserId) {
        return jsonResponse(
          { error: 'Conflit de propriété détecté sur le profil de facturation Stripe.' },
          409,
          allowOrigin
        );
      }
    }

    const portalSession = await stripe.billingPortal.sessions.create({
      customer: customer.id,
      return_url: `${returnBase}/#abonnement`,
      locale: 'fr',
    });

    if (!portalSession.url || !isSafeHttpsUrl(portalSession.url)) {
      return jsonResponse(
        { error: 'Impossible d’ouvrir le portail client Stripe.' },
        502,
        allowOrigin
      );
    }

    return jsonResponse({ url: portalSession.url }, 200, allowOrigin);
  } catch (err) {
    if (isStripeResourceMissing(err)) {
      return jsonResponse(
        { error: 'Aucun profil de facturation Stripe valide n’est associé à ce compte.' },
        404,
        allowOrigin
      );
    }
    return jsonResponse(
      { error: 'Erreur temporaire lors de l’ouverture du portail Stripe.' },
      502,
      allowOrigin
    );
  }
});
