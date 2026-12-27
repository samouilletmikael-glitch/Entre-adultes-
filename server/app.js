import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { all, get, run, UPLOAD_DIR } from './db.js';
import * as V from './validate.js';
import {
  clearSessionCookie,
  createSession,
  destroySession,
  hashPassword,
  nowIso,
  setSessionCookie,
  userFromRequest,
  verifyPassword,
} from './auth.js';
import {
  createCheckoutSession,
  createPortalSession,
  stripeConfig,
  StripeError,
  verifyWebhookSignature,
} from './stripe.js';

export const PREMIUM_PRICE_CENTS = 999;
export const FREE_FAVORITES_LIMIT = 10;
export const FREE_LIKES_PER_DAY = 10;
export const LIKE_WINDOW_MS = 24 * 3600_000;
export const BOOST_DURATION_HOURS = 24;
export const BOOST_COOLDOWN_HOURS = 24;
export const MAX_PHOTOS = 6;
const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
const PER_PAGE = 12;

const PREMIUM_BENEFITS = [
  'Likes illimités (la version gratuite permet 10 likes par 24 h)',
  'Liste complète des personnes qui aiment votre profil (floutée en version gratuite)',
  'Filtres de recherche avancés : type de rencontre, centres d’intérêt, tri par affinité',
  'Boosts de visibilité : votre profil passe en tête du deck et des recherches (24 h par boost, une fois toutes les 24 h)',
  'Expérience sans publicité',
  'Favoris illimités (10 maximum en version gratuite)',
  'Badge Premium visible sur votre profil',
];

const PREMIUM_CONDITIONS = {
  summary: 'Abonnement mensuel Entre adultes Premium à 9,99 € TTC, sans engagement.',
  price: '9,99 € par mois, toutes taxes comprises.',
  renewal: 'Renouvellement automatique chaque mois à la date anniversaire, jusqu’à résiliation.',
  cancellation:
    'Résiliation possible à tout moment depuis la page Premium (portail de facturation Stripe) : les avantages restent actifs jusqu’à la fin de la période déjà payée, puis ne sont pas renouvelés et aucun nouveau prélèvement n’a lieu.',
  activation:
    'L’abonnement n’est activé qu’après un paiement réel confirmé par un webhook signé de Stripe. Sans configuration Stripe, aucun paiement n’est déclenché et aucune activation n’est simulée.',
  payment:
    'Paiement sécurisé par carte bancaire via Stripe ; aucune donnée bancaire n’est stockée par Entre adultes.',
  free:
    'La version gratuite conserve les fonctions essentielles : profil, recherche, likes (10 par 24 h), matchs, messagerie privée, favoris (10) et notifications.',
};

// Seuls ces statuts Stripe donnent droit aux avantages payants.
const ACTIVE_SUB_STATUSES = new Set(['active', 'trialing']);

function subscriptionFor(userId) {
  return get('SELECT * FROM subscriptions WHERE user_id = ? ORDER BY id DESC LIMIT 1', [userId]) || null;
}

/** Vérifie l'abonnement : date de fin valide ET, si un abonnement est enregistré, statut Stripe actif. */
function isPremium(user) {
  if (!user?.premium_until || new Date(user.premium_until).getTime() <= Date.now()) return false;
  const sub = subscriptionFor(user.id);
  if (!sub) return true; // profils de démonstration (badge), sans abonnement enregistré
  return ACTIVE_SUB_STATUSES.has(String(sub.status || ''));
}

function likesUsedInWindow(userId) {
  const since = new Date(Date.now() - LIKE_WINDOW_MS).toISOString();
  return Number(get('SELECT COUNT(*) AS n FROM like_log WHERE from_id = ? AND created_at > ?', [userId, since])?.n ?? 0);
}

function likesRemaining(user) {
  if (isPremium(user)) return null;
  return Math.max(0, FREE_LIKES_PER_DAY - likesUsedInWindow(user.id));
}

function premiumInfo(user) {
  const active = isPremium(user);
  const cfg = stripeConfig();
  const sub = subscriptionFor(user.id);
  const stripeSub = sub && sub.payment_provider === 'stripe' ? sub : null;
  return {
    active,
    until: active ? user.premium_until : null,
    price_cents: PREMIUM_PRICE_CENTS,
    price_label: '9,99 €',
    currency: 'EUR',
    period: 'mois',
    payment_configured: cfg.configured,
    payment_provider: 'stripe',
    provider: stripeSub ? stripeSub.payment_provider : null,
    payment_mode: cfg.configured ? cfg.mode : null,
    publishable_key: cfg.publishableKey,
    payment_note: cfg.configured
      ? 'Paiement géré par Stripe. L’abonnement n’est activé qu’après confirmation signée par Stripe (webhook) ; aucune activation n’est possible sans paiement.'
      : 'Intégration Stripe préparée mais non configurée : aucun paiement réel n’est déclenché et aucune activation Premium n’est simulée pour le moment.',
    benefits: PREMIUM_BENEFITS,
    conditions: PREMIUM_CONDITIONS,
    subscription: stripeSub
      ? {
          status: stripeSub.status,
          current_period_end: stripeSub.current_period_end || user.premium_until || null,
          cancel_at_period_end: Boolean(stripeSub.cancel_at_period_end),
        }
      : null,
    cancel_at_period_end: Boolean(stripeSub?.cancel_at_period_end),
  };
}

/* ----------------------- Traitement des événements Stripe ---------------------- */

function subscriptionRowByProvider(providerSubscriptionId) {
  if (!providerSubscriptionId) return null;
  return (
    get('SELECT * FROM subscriptions WHERE provider_subscription_id = ? ORDER BY id DESC LIMIT 1', [
      providerSubscriptionId,
    ]) || null
  );
}

function ensureStripeSubscriptionRow({ userId, customerId, subscriptionId }) {
  const existing = subscriptionRowByProvider(subscriptionId);
  if (existing) return existing;
  const now = nowIso();
  const id = run(
    `INSERT INTO subscriptions (user_id, plan, price_cents, currency, status, payment_provider, provider_customer_id, provider_subscription_id, started_at, ends_at, updated_at)
     VALUES (?, 'monthly', ?, 'EUR', 'pending', 'stripe', ?, ?, ?, ?, ?)`,
    [userId, PREMIUM_PRICE_CENTS, customerId || null, subscriptionId || null, now, now, now],
  ).id;
  return get('SELECT * FROM subscriptions WHERE id = ?', [id]);
}

function userIdForStripeObject(obj) {
  const fromMeta = Number(obj?.metadata?.user_id);
  if (Number.isInteger(fromMeta) && fromMeta > 0) return fromMeta;
  const ref = Number(obj?.client_reference_id);
  if (Number.isInteger(ref) && ref > 0) return ref;
  const row = subscriptionRowByProvider(obj?.subscription || obj?.parent?.subscription_details?.subscription || obj?.id);
  if (row) return row.user_id;
  if (obj?.customer) {
    const byCustomer = get('SELECT user_id FROM subscriptions WHERE provider_customer_id = ? ORDER BY id DESC LIMIT 1', [
      obj.customer,
    ]);
    if (byCustomer) return byCustomer.user_id;
  }
  return null;
}

/**
 * Applique un événement Stripe déjà vérifié. Idempotent (chaque événement n'est
 * traité qu'une fois) et ne s'appuie jamais sur une décision du navigateur.
 */
function applyStripeEvent(event) {
  const obj = event?.data?.object || {};
  const type = String(event?.type || '');
  const eventId = String(event?.id || '');
  if (!eventId) return { ok: false, duplicate: false };
  if (get('SELECT id FROM stripe_events WHERE id = ?', [eventId])) return { ok: true, duplicate: true };

  const toIsoFromUnix = (value) => {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? new Date(n * 1000).toISOString() : null;
  };
  let userId = null;

  if (type === 'checkout.session.completed') {
    if (obj.mode === 'subscription') {
      userId = userIdForStripeObject(obj);
      if (userId && get('SELECT 1 AS x FROM users WHERE id = ?', [userId])) {
        const row = ensureStripeSubscriptionRow({
          userId,
          customerId: obj.customer,
          subscriptionId: obj.subscription,
        });
        run(
          'UPDATE subscriptions SET provider_customer_id = ?, provider_subscription_id = ?, status = ?, updated_at = ? WHERE id = ?',
          [obj.customer || row.provider_customer_id, obj.subscription || row.provider_subscription_id, 'checkout_completed', nowIso(), row.id],
        );
      }
      // Aucune activation ici : seul customer.subscription.created/updated avec un statut actif active Premium.
    }
  } else if (type === 'customer.subscription.created' || type === 'customer.subscription.updated') {
    const status = String(obj.status || 'incomplete');
    userId = userIdForStripeObject(obj);
    if (userId && get('SELECT 1 AS x FROM users WHERE id = ?', [userId])) {
      const row = ensureStripeSubscriptionRow({ userId, customerId: obj.customer, subscriptionId: obj.id });
      // Compatibilité avec les versions récentes de l'API Stripe : la fin de période est portée par les items.
      const endIso = toIsoFromUnix(obj.current_period_end ?? obj.items?.data?.[0]?.current_period_end);
      const active = ACTIVE_SUB_STATUSES.has(status);
      run(
        `UPDATE subscriptions
            SET status = ?, provider_customer_id = ?, provider_subscription_id = ?, current_period_end = ?,
                cancel_at_period_end = ?, ends_at = ?, updated_at = ?
          WHERE id = ?`,
        [
          status,
          obj.customer || row.provider_customer_id,
          obj.id,
          endIso || row.current_period_end || null,
          obj.cancel_at_period_end ? 1 : 0,
          endIso || row.ends_at,
          nowIso(),
          row.id,
        ],
      );
      // Avantages accordés uniquement si l'abonnement Stripe est réellement actif (ou en essai).
      const premiumUntil = active ? endIso || row.current_period_end || null : null;
      run('UPDATE users SET premium_until = ? WHERE id = ?', [premiumUntil, userId]);
      if (active && premiumUntil && row.status !== status) {
        notify(
          userId,
          'premium',
          null,
          'Votre abonnement Entre adultes Premium est actif. Merci de votre confiance !',
          '/premium',
        );
      }
    }
  } else if (type === 'invoice.payment_failed') {
    const row = subscriptionRowByProvider(obj.subscription || obj.parent?.subscription_details?.subscription);
    if (row) {
      userId = row.user_id;
      const subRow = get('SELECT 1 AS x FROM users WHERE id = ?', [userId]);
      if (subRow) {
        // Statut non actif : les avantages sont suspendus jusqu'au paiement.
        run("UPDATE subscriptions SET status = 'past_due', updated_at = ? WHERE id = ?", [nowIso(), row.id]);
      }
    }
  } else if (type === 'customer.subscription.deleted') {
    const row = subscriptionRowByProvider(obj.id);
    userId = row?.user_id ?? userIdForStripeObject(obj);
    if (row) {
      run("UPDATE subscriptions SET status = 'canceled', cancel_at_period_end = 0, updated_at = ? WHERE id = ?", [
        nowIso(),
        row.id,
      ]);
    }
    if (userId && get('SELECT 1 AS x FROM users WHERE id = ?', [userId])) {
      run('UPDATE users SET premium_until = NULL WHERE id = ?', [userId]);
      notify(userId, 'premium', null, 'Votre abonnement Premium est terminé. Vous repassez sur la version gratuite.', '/premium');
    }
  }

  run('INSERT OR IGNORE INTO stripe_events (id, type, processed_at) VALUES (?, ?, ?)', [eventId, type, nowIso()]);
  return { ok: true, duplicate: false, type, user_id: userId };
}

function parsePrefs(value) {
  try {
    const parsed = JSON.parse(value || '[]');
    return Array.isArray(parsed) ? parsed.filter((item) => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

function photosByUser(userIds) {
  const map = new Map();
  if (userIds.length === 0) return map;
  const placeholders = userIds.map(() => '?').join(',');
  const rows = all(`SELECT id, user_id FROM photos WHERE user_id IN (${placeholders}) ORDER BY position, id`, userIds);
  for (const row of rows) {
    if (!map.has(row.user_id)) map.set(row.user_id, []);
    map.get(row.user_id).push(`/api/photos/${row.id}`);
  }
  return map;
}

function serializeMember(user, photoMap, extra = {}) {
  const age = V.ageFromBirthDate(user.birth_date);
  return {
    id: user.id,
    display_name: user.display_name,
    age,
    city: user.city,
    bio: user.bio || '',
    gender: user.gender,
    looking_for: user.looking_for,
    relation_type: user.relation_type,
    prefs: parsePrefs(user.prefs),
    photos: photoMap.get(user.id) || [],
    avatar: (photoMap.get(user.id) || [])[0] || null,
    is_premium: isPremium(user),
    last_active: user.last_active,
    ...extra,
  };
}

function viewerState(me) {
  const liked = new Set(all('SELECT to_id FROM likes WHERE from_id = ?', [me.id]).map((r) => r.to_id));
  const likedMe = new Set(all('SELECT from_id FROM likes WHERE to_id = ?', [me.id]).map((r) => r.from_id));
  const favorites = new Set(all('SELECT target_id FROM favorites WHERE user_id = ?', [me.id]).map((r) => r.target_id));
  const passed = new Set(all('SELECT to_id FROM passes WHERE from_id = ?', [me.id]).map((r) => r.to_id));
  const blocked = new Set([
    ...all('SELECT blocked_id FROM blocks WHERE blocker_id = ?', [me.id]).map((r) => r.blocked_id),
    ...all('SELECT blocker_id FROM blocks WHERE blocked_id = ?', [me.id]).map((r) => r.blocker_id),
  ]);
  const boosted = new Set(
    all('SELECT DISTINCT user_id FROM boosts WHERE expires_at > ?', [nowIso()]).map((r) => r.user_id),
  );
  return { liked, likedMe, favorites, blocked, passed, boosted };
}

function isBlockedBetween(a, b) {
  return Boolean(
    get('SELECT 1 AS b FROM blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)', [a, b, b, a]),
  );
}

function orderedPair(a, b) {
  return a < b ? [a, b] : [b, a];
}

// Crée une notification pour un membre. Un membre n'est jamais notifié de sa
// propre activité, ni d'un membre qu'il a bloqué (ou qui l'a bloqué). Une
// notification non lue identique (même type, même auteur, même lien) est
// conservée telle quelle plutôt que dupliquée : plusieurs messages reçus avant
// lecture donnent une seule alerte.
function notify(userId, type, actorId, body, link = '') {
  const actor = actorId ?? null;
  if (actor && actor === userId) return;
  if (actor && isBlockedBetween(userId, actor)) return;
  if (actor) {
    const existing = get(
      'SELECT id FROM notifications WHERE user_id = ? AND type = ? AND actor_id = ? AND link = ? AND read_at IS NULL',
      [userId, type, actor, link],
    );
    if (existing) return;
  }
  run('INSERT INTO notifications (user_id, type, actor_id, body, link, created_at) VALUES (?, ?, ?, ?, ?, ?)', [
    userId,
    type,
    actor,
    body,
    link,
    nowIso(),
  ]);
}

// Un auteur bloqué (dans un sens ou dans l'autre) disparaît des notifications :
// ni visible, ni compté dans les non-lus.
const NOTIF_VISIBLE = `NOT EXISTS (
  SELECT 1 FROM blocks b
   WHERE (b.blocker_id = n.user_id AND b.blocked_id = n.actor_id)
      OR (b.blocker_id = n.actor_id AND b.blocked_id = n.user_id)
)`;

function unreadNotificationsFor(userId) {
  return Number(
    get(
      `SELECT COUNT(*) AS n FROM notifications n
        WHERE n.user_id = ? AND n.read_at IS NULL AND ${NOTIF_VISIBLE}`,
      [userId],
    )?.n ?? 0,
  );
}

function deleteNotificationsBetween(a, b, types = null) {
  if (types && types.length) {
    const marks = types.map(() => '?').join(', ');
    run(
      `DELETE FROM notifications
        WHERE ((user_id = ? AND actor_id = ?) OR (user_id = ? AND actor_id = ?))
          AND type IN (${marks})`,
      [a, b, b, a, ...types],
    );
  } else {
    run(
      'DELETE FROM notifications WHERE (user_id = ? AND actor_id = ?) OR (user_id = ? AND actor_id = ?)',
      [a, b, b, a],
    );
  }
}

function ensureMatch(a, b) {
  const [x, y] = orderedPair(a, b);
  const existing = get('SELECT id FROM matches WHERE user_a = ? AND user_b = ?', [x, y]);
  if (!existing) run('INSERT INTO matches (user_a, user_b, created_at) VALUES (?, ?, ?)', [x, y, nowIso()]);
  const conv = get('SELECT id FROM conversations WHERE user_a = ? AND user_b = ?', [x, y]);
  if (!conv) run('INSERT INTO conversations (user_a, user_b, created_at) VALUES (?, ?, ?)', [x, y, nowIso()]);
  return !existing;
}

function removeMatch(a, b) {
  const [x, y] = orderedPair(a, b);
  run('DELETE FROM matches WHERE user_a = ? AND user_b = ?', [x, y]);
  // Les alertes de match et de message liées à cette paire n'ont plus d'objet.
  deleteNotificationsBetween(x, y, ['match', 'message']);
  const conv = get('SELECT id FROM conversations WHERE user_a = ? AND user_b = ?', [x, y]);
  if (conv) {
    run('DELETE FROM messages WHERE conversation_id = ?', [conv.id]);
    run('DELETE FROM conversation_hides WHERE conversation_id = ?', [conv.id]);
    run('DELETE FROM conversations WHERE id = ?', [conv.id]);
  }
}

function hideConversationFor(userId, conversationId) {
  run('INSERT OR REPLACE INTO conversation_hides (user_id, conversation_id, hidden_at) VALUES (?, ?, ?)', [
    userId,
    conversationId,
    nowIso(),
  ]);
}

function unhideConversationFor(userId, conversationId) {
  run('DELETE FROM conversation_hides WHERE user_id = ? AND conversation_id = ?', [userId, conversationId]);
}

function isConversationHidden(userId, conversationId) {
  return Boolean(
    get('SELECT 1 AS x FROM conversation_hides WHERE user_id = ? AND conversation_id = ?', [userId, conversationId]),
  );
}

function unreadMessagesFor(userId) {
  return Number(
    get(
      `SELECT COUNT(*) AS n
         FROM messages m
         JOIN conversations c ON c.id = m.conversation_id
        WHERE (c.user_a = ? OR c.user_b = ?)
          AND m.sender_id <> ?
          AND m.read_at IS NULL
          AND NOT EXISTS (SELECT 1 FROM conversation_hides h WHERE h.conversation_id = c.id AND h.user_id = ?)`,
      [userId, userId, userId, userId],
    )?.n ?? 0,
  );
}

function mePayload(user) {
  const photoMap = photosByUser([user.id]);
  const member = serializeMember(user, photoMap);
  return {
    user: {
      ...member,
      email: user.email,
      birth_date: user.birth_date,
      created_at: user.created_at,
    },
    stats: {
      likes_received: Number(get('SELECT COUNT(*) AS n FROM likes WHERE to_id = ?', [user.id])?.n ?? 0),
      likes_sent: Number(get('SELECT COUNT(*) AS n FROM likes WHERE from_id = ?', [user.id])?.n ?? 0),
      matches: Number(
        get(
          `SELECT COUNT(*) AS n
             FROM matches m
             JOIN users u ON u.id = CASE WHEN m.user_a = ? THEN m.user_b ELSE m.user_a END
            WHERE (m.user_a = ? OR m.user_b = ?)
              AND EXISTS (SELECT 1 FROM likes l WHERE l.from_id = ? AND l.to_id = u.id)
              AND EXISTS (SELECT 1 FROM likes l2 WHERE l2.from_id = u.id AND l2.to_id = ?)
              AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = ? AND b.blocked_id = u.id) OR (b.blocker_id = u.id AND b.blocked_id = ?))`,
          [user.id, user.id, user.id, user.id, user.id, user.id, user.id],
        )?.n ?? 0,
      ),
      favorites: Number(get('SELECT COUNT(*) AS n FROM favorites WHERE user_id = ?', [user.id])?.n ?? 0),
      unread_notifications: unreadNotificationsFor(user.id),
      unread_messages: unreadMessagesFor(user.id),
    },
    limits: {
      favorites_limit: isPremium(user) ? null : FREE_FAVORITES_LIMIT,
      likes_limit: isPremium(user) ? null : FREE_LIKES_PER_DAY,
      likes_window_hours: 24,
      likes_remaining: likesRemaining(user),
      ads_removed: isPremium(user),
      max_photos: MAX_PHOTOS,
    },
    premium: premiumInfo(user),
  };
}

function safeJson(res, status, payload) {
  res.status(status).json(payload);
}

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  // Le corps brut est conservé pour vérifier la signature des webhooks Stripe.
  app.use(
    express.json({
      limit: '4mb',
      verify: (req, _res, buf) => {
        req.rawBody = buf;
      },
    }),
  );

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
    );
    next();
  });

  // Protection CSRF : origine identique + JSON uniquement pour les requêtes d'écriture.
  app.use('/api', (req, res, next) => {
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
      const origin = req.headers.origin;
      if (origin) {
        const host = req.headers['x-forwarded-host'] || req.headers.host;
        try {
          if (new URL(origin).host !== host) return safeJson(res, 403, { error: 'Origine non autorisée.' });
        } catch {
          return safeJson(res, 403, { error: 'Origine non autorisée.' });
        }
      }
      const type = String(req.headers['content-type'] || '');
      if (req.method !== 'DELETE' && type && !type.startsWith('application/json')) {
        return safeJson(res, 415, { error: 'Content-Type application/json requis.' });
      }
    }
    next();
  });

  const attempts = new Map();
  const rateLimitEnabled = process.env.EA_DISABLE_RATE_LIMIT !== '1';
  function rateLimit(key, max, windowMs) {
    if (!rateLimitEnabled) return true;
    const now = Date.now();
    const entry = attempts.get(key);
    if (!entry || entry.resetAt < now) {
      attempts.set(key, { count: 1, resetAt: now + windowMs });
      return true;
    }
    if (entry.count >= max) return false;
    entry.count += 1;
    return true;
  }

  function requireAuth(req, res, next) {
    const user = userFromRequest(req);
    if (!user) return safeJson(res, 401, { error: 'Session expirée. Merci de vous reconnecter.' });
    req.user = user;
    // Présence : mise à jour au maximum toutes les 5 minutes (limite les écritures disque).
    if (Date.now() - new Date(user.last_active).getTime() > 5 * 60_000) {
      const iso = nowIso();
      run('UPDATE users SET last_active = ? WHERE id = ?', [iso, user.id]);
      user.last_active = iso;
    }
    next();
  }

  function loadTarget(req, res) {
    const targetId = Number(req.params.id);
    if (!Number.isInteger(targetId) || targetId <= 0) {
      safeJson(res, 400, { error: 'Membre introuvable.' });
      return null;
    }
    const target = get('SELECT * FROM users WHERE id = ?', [targetId]);
    if (!target) {
      safeJson(res, 404, { error: 'Ce profil n’existe plus.' });
      return null;
    }
    if (isBlockedBetween(req.user.id, target.id)) {
      safeJson(res, 403, { error: 'Interaction impossible avec ce membre.' });
      return null;
    }
    return target;
  }

  /* ------------------------------- Authentification ------------------------------ */

  app.post('/api/auth/register', (req, res) => {
    const ip = req.ip || 'local';
    if (!rateLimit(`register:${ip}`, 12, 15 * 60_000)) {
      return safeJson(res, 429, { error: 'Trop de tentatives. Réessayez dans quelques minutes.' });
    }
    const parsed = V.validateRegistration(req.body || {});
    if (!parsed.ok) return safeJson(res, 400, { error: parsed.error, code: 'VALIDATION' });
    const d = parsed.data;
    if (get('SELECT id FROM users WHERE email = ?', [d.email])) {
      return safeJson(res, 409, { error: 'Un compte existe déjà avec cette adresse e-mail.' });
    }
    const iso = nowIso();
    const result = run(
      `INSERT INTO users (email, password_hash, display_name, birth_date, gender, looking_for, city, bio, relation_type, prefs, premium_until, last_active, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        d.email,
        hashPassword(d.password),
        d.display_name,
        d.birth_date,
        d.gender,
        d.looking_for,
        d.city,
        d.bio,
        d.relation_type,
        JSON.stringify(d.prefs),
        null,
        iso,
        iso,
      ],
    );
    const user = get('SELECT * FROM users WHERE id = ?', [result.id]);
    notify(user.id, 'system', null, 'Bienvenue sur Entre adultes. Complétez votre profil et ajoutez une photo pour inspirer confiance.', '/profil');
    const { token } = createSession(user.id);
    setSessionCookie(res, req, token);
    safeJson(res, 201, mePayload(user));
  });

  app.post('/api/auth/login', (req, res) => {
    const email = V.cleanString(req.body?.email, 254).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const ip = req.ip || 'local';
    if (!rateLimit(`login:${ip}:${email}`, 8, 15 * 60_000)) {
      return safeJson(res, 429, { error: 'Trop de tentatives de connexion. Réessayez dans quelques minutes.' });
    }
    const user = email ? get('SELECT * FROM users WHERE email = ?', [email]) : null;
    if (!user || !verifyPassword(password, user.password_hash)) {
      return safeJson(res, 401, { error: 'E-mail ou mot de passe incorrect.' });
    }
    const iso = nowIso();
    run('UPDATE users SET last_active = ? WHERE id = ?', [iso, user.id]);
    user.last_active = iso;
    const { token } = createSession(user.id);
    setSessionCookie(res, req, token);
    safeJson(res, 200, mePayload(user));
  });

  app.post('/api/auth/logout', (req, res) => {
    destroySession(req);
    clearSessionCookie(res, req);
    safeJson(res, 200, { ok: true });
  });

  app.get('/api/me', requireAuth, (req, res) => {
    safeJson(res, 200, mePayload(req.user));
  });

  app.put('/api/me', requireAuth, (req, res) => {
    const parsed = V.validateProfileUpdate(req.body || {});
    if (!parsed.ok) return safeJson(res, 400, { error: parsed.error });
    const keys = Object.keys(parsed.data);
    const values = keys.map((key) => (key === 'prefs' ? JSON.stringify(parsed.data[key]) : parsed.data[key]));
    const assignments = keys.map((key) => `${key} = ?`).join(', ');
    run(`UPDATE users SET ${assignments} WHERE id = ?`, [...values, req.user.id]);
    const updated = get('SELECT * FROM users WHERE id = ?', [req.user.id]);
    safeJson(res, 200, mePayload(updated));
  });

  /* ---------------------------------- Photos ----------------------------------- */

  const MAGIC = {
    'image/jpeg': [0xff, 0xd8, 0xff],
    'image/png': [0x89, 0x50, 0x4e, 0x47],
  };

  app.post('/api/me/photos', requireAuth, (req, res) => {
    const count = Number(get('SELECT COUNT(*) AS n FROM photos WHERE user_id = ?', [req.user.id])?.n ?? 0);
    if (count >= MAX_PHOTOS) {
      return safeJson(res, 400, { error: `Vous pouvez publier ${MAX_PHOTOS} photos au maximum.` });
    }
    const dataUrl = req.body?.image;
    const match = typeof dataUrl === 'string' ? /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl) : null;
    if (!match) return safeJson(res, 400, { error: 'Format d’image non accepté (JPEG, PNG ou WebP).' });
    const mime = match[1];
    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length === 0) return safeJson(res, 400, { error: 'Image vide.' });
    if (buffer.length > MAX_PHOTO_BYTES) return safeJson(res, 413, { error: 'Image trop lourde (2 Mo maximum).' });
    const validSignature =
      mime === 'image/webp'
        ? buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP'
        : MAGIC[mime].every((byte, index) => buffer[index] === byte);
    if (!validSignature) return safeJson(res, 400, { error: 'Le fichier envoyé n’est pas une image valide.' });

    const ext = mime === 'image/jpeg' ? 'jpg' : mime === 'image/png' ? 'png' : 'webp';
    const filename = `${crypto.randomUUID()}.${ext}`;
    fs.writeFileSync(path.join(UPLOAD_DIR, filename), buffer);
    run('INSERT INTO photos (user_id, filename, mime, position, created_at) VALUES (?, ?, ?, ?, ?)', [
      req.user.id,
      filename,
      mime,
      count,
      nowIso(),
    ]);
    const user = get('SELECT * FROM users WHERE id = ?', [req.user.id]);
    safeJson(res, 201, mePayload(user));
  });

  app.delete('/api/me/photos/:id', requireAuth, (req, res) => {
    const id = Number(req.params.id);
    const photo = get('SELECT * FROM photos WHERE id = ? AND user_id = ?', [id, req.user.id]);
    if (!photo) return safeJson(res, 404, { error: 'Photo introuvable.' });
    run('DELETE FROM photos WHERE id = ?', [id]);
    try {
      fs.unlinkSync(path.join(UPLOAD_DIR, photo.filename));
    } catch {
      /* fichier déjà absent */
    }
    const remaining = all('SELECT id FROM photos WHERE user_id = ? ORDER BY position, id', [req.user.id]);
    remaining.forEach((row, index) => run('UPDATE photos SET position = ? WHERE id = ?', [index, row.id]));
    safeJson(res, 200, mePayload(get('SELECT * FROM users WHERE id = ?', [req.user.id])));
  });

  app.get('/api/photos/:id', requireAuth, (req, res) => {
    const id = Number(req.params.id);
    const photo = Number.isInteger(id) ? get('SELECT * FROM photos WHERE id = ?', [id]) : null;
    if (!photo) return safeJson(res, 404, { error: 'Photo introuvable.' });
    if (isBlockedBetween(req.user.id, photo.user_id)) {
      return safeJson(res, 403, { error: 'Photo indisponible.' });
    }
    const filePath = path.join(UPLOAD_DIR, path.basename(photo.filename));
    if (!fs.existsSync(filePath)) return safeJson(res, 404, { error: 'Photo introuvable.' });
    res.setHeader('Content-Type', photo.mime);
    res.setHeader('Cache-Control', 'private, max-age=3600');
    if (photo.mime === 'image/svg+xml') {
      res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox");
    }
    res.sendFile(filePath);
  });

  /* ------------------------------ Recherche membres ---------------------------- */

  function clampInt(value, min, max, fallback) {
    const num = Number.parseInt(value, 10);
    if (!Number.isFinite(num)) return fallback;
    return Math.min(max, Math.max(min, num));
  }

  const stripWildcards = (value) => value.replace(/[%_\\]/g, '');

  app.get('/api/members', requireAuth, (req, res) => {
    const me = req.user;
    const premium = isPremium(me);
    const q = stripWildcards(V.cleanString(req.query.q, 60));
    const city = stripWildcards(V.cleanString(req.query.city, 60));
    const gender = V.GENDERS.includes(req.query.gender) ? req.query.gender : null;
    const relation = V.RELATION_TYPES.includes(req.query.relation) ? req.query.relation : null;
    const prefs = V.sanitizePrefs(String(req.query.prefs || '').split(',').filter(Boolean));
    const sort = ['recent', 'new', 'affinity'].includes(req.query.sort) ? req.query.sort : 'recent';
    const ageMin = clampInt(req.query.age_min, V.MIN_AGE, V.MAX_AGE, V.MIN_AGE);
    const ageMax = clampInt(req.query.age_max, V.MIN_AGE, V.MAX_AGE, V.MAX_AGE);
    const page = clampInt(req.query.page, 1, 500, 1);
    const perPage = clampInt(req.query.per_page, 1, 24, PER_PAGE);
    const excludeSeen = req.query.exclude_seen === '1';

    if ((relation || prefs.length > 0 || sort === 'affinity') && !premium) {
      return safeJson(res, 403, {
        error: 'Les filtres avancés (type de rencontre, centres d’intérêt, affinité) sont réservés aux membres Premium.',
        code: 'PREMIUM_REQUIRED',
      });
    }

    const where = ['u.id <> ?'];
    const params = [me.id];
    if (ageMin > V.MIN_AGE) {
      where.push("u.birth_date <= date('now', ?)");
      params.push(`-${ageMin} years`);
    }
    if (ageMax < V.MAX_AGE) {
      where.push("u.birth_date > date('now', ?)");
      params.push(`-${ageMax + 1} years`);
    }
    if (city) {
      where.push('u.city LIKE ?');
      params.push(`%${city}%`);
    }
    if (gender) {
      where.push('u.gender = ?');
      params.push(gender);
    }
    if (relation) {
      where.push('u.relation_type = ?');
      params.push(relation);
    }
    for (const pref of prefs) {
      where.push('u.prefs LIKE ?');
      params.push(`%"${pref}"%`);
    }
    if (q) {
      where.push('(u.display_name LIKE ? OR u.city LIKE ? OR u.bio LIKE ?)');
      params.push(`%${q}%`, `%${q}%`, `%${q}%`);
    }
    where.push(
      'NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = ? AND b.blocked_id = u.id) OR (b.blocker_id = u.id AND b.blocked_id = ?))',
    );
    params.push(me.id, me.id);
    if (excludeSeen) {
      where.push('NOT EXISTS (SELECT 1 FROM likes l WHERE l.from_id = ? AND l.to_id = u.id)');
      where.push('NOT EXISTS (SELECT 1 FROM passes p WHERE p.from_id = ? AND p.to_id = u.id)');
      where.push(
        'NOT EXISTS (SELECT 1 FROM matches m WHERE (m.user_a = ? AND m.user_b = u.id) OR (m.user_a = u.id AND m.user_b = ?))',
      );
      params.push(me.id, me.id, me.id, me.id);
    }

    let rows = all(`SELECT u.* FROM users u WHERE ${where.join(' AND ')}`, params);
    const myPrefs = new Set(parsePrefs(me.prefs));
    const score = (row) => {
      let s = 0;
      for (const pref of parsePrefs(row.prefs)) if (myPrefs.has(pref)) s += 2;
      if (row.city.toLowerCase() === me.city.toLowerCase()) s += 1;
      return s;
    };
    const boostedSet = new Set(
      all('SELECT DISTINCT user_id FROM boosts WHERE expires_at > ?', [nowIso()]).map((r) => r.user_id),
    );
    rows.sort((a, b) => {
      // Boost de visibilité : les profils boostés passent en tête, puis les Premium.
      const ba = boostedSet.has(a.id) ? 1 : 0;
      const bb = boostedSet.has(b.id) ? 1 : 0;
      if (bb !== ba) return bb - ba;
      const pa = isPremium(a) ? 1 : 0;
      const pb = isPremium(b) ? 1 : 0;
      if (pb !== pa) return pb - pa;
      if (sort === 'new') return String(b.created_at).localeCompare(String(a.created_at));
      if (sort === 'affinity') {
        const diff = score(b) - score(a);
        if (diff !== 0) return diff;
      }
      return String(b.last_active).localeCompare(String(a.last_active));
    });

    const total = rows.length;
    const pages = Math.max(1, Math.ceil(total / perPage));
    const slice = rows.slice((page - 1) * perPage, page * perPage);
    const photoMap = photosByUser(slice.map((row) => row.id));
    const state = viewerState(me);
    const items = slice.map((row) =>
      serializeMember(row, photoMap, {
        liked: state.liked.has(row.id),
        likes_me: state.likedMe.has(row.id),
        favorited: state.favorites.has(row.id),
        matched: state.liked.has(row.id) && state.likedMe.has(row.id),
        passed: state.passed.has(row.id),
      }),
    );
    safeJson(res, 200, { items, total, page, pages, per_page: perPage, premium_decoded: premium });
  });

  app.get('/api/members/:id', requireAuth, (req, res) => {
    const target = loadTarget(req, res);
    if (!target) return;
    const me = req.user;
    const state = viewerState(me);
    const photoMap = photosByUser([target.id]);
    const matched = state.liked.has(target.id) && state.likedMe.has(target.id);
    const conversation = matched
      ? get('SELECT id FROM conversations WHERE user_a = ? AND user_b = ? AND created_at IS NOT NULL', orderedPair(me.id, target.id))
      : null;
    safeJson(res, 200, {
      member: serializeMember(target, photoMap, {
        liked: state.liked.has(target.id),
        likes_me: state.likedMe.has(target.id),
        favorited: state.favorites.has(target.id),
        matched,
        passed: state.passed.has(target.id),
        blocked: state.blocked.has(target.id),
      }),
      conversation_id: conversation?.id ?? null,
    });
  });

  /* --------------------------- Likes, matchs, favoris -------------------------- */

  function conversationIdFor(a, b) {
    return get('SELECT id FROM conversations WHERE user_a = ? AND user_b = ?', orderedPair(a, b))?.id ?? null;
  }

  app.post('/api/likes/:id', requireAuth, (req, res) => {
    const target = loadTarget(req, res);
    if (!target) return;
    const me = req.user;
    if (target.id === me.id) return safeJson(res, 400, { error: 'Vous ne pouvez pas vous liker vous-même.' });
    const already = get('SELECT 1 AS x FROM likes WHERE from_id = ? AND to_id = ?', [me.id, target.id]);
    const reciprocal = get('SELECT 1 AS x FROM likes WHERE from_id = ? AND to_id = ?', [target.id, me.id]);
    if (already) {
      const existingMatch = get('SELECT id FROM matches WHERE user_a = ? AND user_b = ?', orderedPair(me.id, target.id));
      const isMatched = Boolean(existingMatch && reciprocal);
      return safeJson(res, 409, {
        error: 'Vous avez déjà liké ce profil.',
        code: 'ALREADY_LIKED',
        liked: true,
        matched: isMatched,
        conversation_id: isMatched ? conversationIdFor(me.id, target.id) : null,
      });
    }
    // Quota gratuit : 10 likes par fenêtre glissante de 24 h ; illimité en Premium.
    if (!isPremium(me)) {
      const used = likesUsedInWindow(me.id);
      if (used >= FREE_LIKES_PER_DAY) {
        const oldest = get('SELECT created_at FROM like_log WHERE from_id = ? ORDER BY created_at ASC LIMIT 1', [me.id]);
        const retryAt = oldest ? new Date(new Date(oldest.created_at).getTime() + LIKE_WINDOW_MS).toISOString() : null;
        return safeJson(res, 403, {
          error: `La version gratuite permet ${FREE_LIKES_PER_DAY} likes par 24 h. Passez à Premium pour des likes illimités.`,
          code: 'PREMIUM_REQUIRED',
          likes_limit: FREE_LIKES_PER_DAY,
          likes_remaining: 0,
          next_available_at: retryAt,
        });
      }
    }
    run('INSERT INTO likes (from_id, to_id, created_at) VALUES (?, ?, ?)', [me.id, target.id, nowIso()]);
    run('INSERT INTO like_log (from_id, to_id, created_at) VALUES (?, ?, ?)', [me.id, target.id, nowIso()]);
    run('DELETE FROM passes WHERE from_id = ? AND to_id = ?', [me.id, target.id]);
    notify(target.id, 'like', me.id, `${me.display_name} vous a envoyé un like.`, `/membres/${me.id}`);
    let matched = false;
    let conversationId = null;
    if (reciprocal) {
      const created = ensureMatch(me.id, target.id);
      matched = true;
      conversationId = conversationIdFor(me.id, target.id);
      const link = conversationId ? `/messages/${conversationId}` : '/messages';
      if (created) {
        notify(me.id, 'match', target.id, `C’est un match avec ${target.display_name} ! Vous pouvez échanger en privé.`, link);
        notify(target.id, 'match', me.id, `C’est un match avec ${me.display_name} ! Vous pouvez échanger en privé.`, link);
      }
    }
    safeJson(res, 200, { liked: true, matched, conversation_id: conversationId });
  });

  app.delete('/api/likes/:id', requireAuth, (req, res) => {
    const target = loadTarget(req, res);
    if (!target) return;
    const me = req.user;
    run('DELETE FROM likes WHERE from_id = ? AND to_id = ?', [me.id, target.id]);
    deleteNotificationsBetween(me.id, target.id, ['like']);
    // Un match ne survit pas au retrait du like qui l’a créé : la conversation est également fermée.
    removeMatch(me.id, target.id);
    safeJson(res, 200, { liked: false, matched: false });
  });

  /* --------------------------- Passer un profil (deck) -------------------------- */

  app.get('/api/deck', requireAuth, (req, res) => {
    const me = req.user;
    const limit = clampInt(req.query.limit, 1, 20, 12);
    const rows = all(
      `SELECT u.* FROM users u
        WHERE u.id <> ?
          AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = ? AND b.blocked_id = u.id) OR (b.blocker_id = u.id AND b.blocked_id = ?))
          AND NOT EXISTS (SELECT 1 FROM likes l WHERE l.from_id = ? AND l.to_id = u.id)
          AND NOT EXISTS (SELECT 1 FROM passes p WHERE p.from_id = ? AND p.to_id = u.id)
          AND NOT EXISTS (SELECT 1 FROM matches m WHERE (m.user_a = ? AND m.user_b = u.id) OR (m.user_a = u.id AND m.user_b = ?))
        ORDER BY EXISTS (SELECT 1 FROM boosts bo WHERE bo.user_id = u.id AND bo.expires_at > ?) DESC, u.last_active DESC
        LIMIT ?`,
      [me.id, me.id, me.id, me.id, me.id, me.id, me.id, nowIso(), limit],
    );
    const state = viewerState(me);
    const photoMap = photosByUser(rows.map((r) => r.id));
    const passedCount = Number(get('SELECT COUNT(*) AS n FROM passes WHERE from_id = ?', [me.id])?.n ?? 0);
    safeJson(res, 200, {
      items: rows.map((row) =>
        serializeMember(row, photoMap, {
          liked: state.liked.has(row.id),
          likes_me: state.likedMe.has(row.id),
          favorited: state.favorites.has(row.id),
          boosted: state.boosted.has(row.id),
          passed: false,
          matched: false,
        }),
      ),
      has_more: rows.length === limit,
      passed_count: passedCount,
    });
  });

  app.post('/api/passes/:id', requireAuth, (req, res) => {
    const target = loadTarget(req, res);
    if (!target) return;
    const me = req.user;
    if (target.id === me.id) return safeJson(res, 400, { error: 'Vous ne pouvez pas passer votre propre profil.' });
    if (get('SELECT 1 AS x FROM likes WHERE from_id = ? AND to_id = ?', [me.id, target.id])) {
      return safeJson(res, 409, {
        error: 'Vous avez déjà liké ce profil : retirez votre like avant de le passer.',
        code: 'ALREADY_LIKED',
        liked: true,
      });
    }
    run('INSERT OR IGNORE INTO passes (from_id, to_id, created_at) VALUES (?, ?, ?)', [me.id, target.id, nowIso()]);
    safeJson(res, 200, { passed: true });
  });

  app.delete('/api/passes/:id', requireAuth, (req, res) => {
    const target = loadTarget(req, res);
    if (!target) return;
    run('DELETE FROM passes WHERE from_id = ? AND to_id = ?', [req.user.id, target.id]);
    safeJson(res, 200, { passed: false });
  });

  app.delete('/api/passes', requireAuth, (req, res) => {
    run('DELETE FROM passes WHERE from_id = ?', [req.user.id]);
    safeJson(res, 200, { ok: true });
  });

  app.get('/api/likes/received', requireAuth, (req, res) => {
    const me = req.user;
    const premium = isPremium(me);
    const rows = all(
      `SELECT u.*, l.created_at AS liked_at
         FROM likes l JOIN users u ON u.id = l.from_id
        WHERE l.to_id = ?
          AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = ? AND b.blocked_id = u.id) OR (b.blocker_id = u.id AND b.blocked_id = ?))
        ORDER BY l.created_at DESC`,
      [me.id, me.id, me.id],
    );
    const photoMap = photosByUser(rows.map((r) => r.id));
    const state = viewerState(me);
    const items = rows.map((row) => {
      const extra = {
        liked_at: row.liked_at,
        liked_back: state.liked.has(row.id),
        matched: state.liked.has(row.id),
        locked: !premium,
      };
      if (!premium) {
        const avatar = (photoMap.get(row.id) || [])[0] || null;
        return {
          id: null,
          display_name: `${String(row.display_name).charAt(0)}${'•'.repeat(6)}`,
          age: V.ageFromBirthDate(row.birth_date),
          city: row.city,
          avatar,
          photos: avatar ? [avatar] : [],
          prefs: [],
          bio: '',
          is_premium: isPremium(row),
          ...extra,
        };
      }
      return serializeMember(row, photoMap, extra);
    });
    safeJson(res, 200, { count: rows.length, premium, items });
  });

  app.get('/api/likes/sent', requireAuth, (req, res) => {
    const me = req.user;
    const rows = all(
      `SELECT u.*, l.created_at AS liked_at
         FROM likes l JOIN users u ON u.id = l.to_id
        WHERE l.from_id = ?
          AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = ? AND b.blocked_id = u.id) OR (b.blocker_id = u.id AND b.blocked_id = ?))
        ORDER BY l.created_at DESC`,
      [me.id, me.id, me.id],
    );
    const photoMap = photosByUser(rows.map((r) => r.id));
    const state = viewerState(me);
    safeJson(res, 200, {
      items: rows.map((row) =>
        serializeMember(row, photoMap, {
          liked_at: row.liked_at,
          matched: state.likedMe.has(row.id),
        }),
      ),
      premium: isPremium(me),
      likes_limit: isPremium(me) ? null : FREE_LIKES_PER_DAY,
      likes_remaining: likesRemaining(me),
      likes_window_hours: 24,
    });
  });

  app.get('/api/matches', requireAuth, (req, res) => {
    const me = req.user;
    const rows = all(
      `SELECT m.created_at AS matched_at, m.id AS match_id,
              (SELECT c.id FROM conversations c
                WHERE (c.user_a = m.user_a AND c.user_b = m.user_b) OR (c.user_a = m.user_b AND c.user_b = m.user_a)) AS conversation_id,
              u.*
         FROM matches m
         JOIN users u ON u.id = CASE WHEN m.user_a = ? THEN m.user_b ELSE m.user_a END
        WHERE (m.user_a = ? OR m.user_b = ?)
          AND EXISTS (SELECT 1 FROM likes l WHERE l.from_id = ? AND l.to_id = u.id)
          AND EXISTS (SELECT 1 FROM likes l2 WHERE l2.from_id = u.id AND l2.to_id = ?)
          AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = ? AND b.blocked_id = u.id) OR (b.blocker_id = u.id AND b.blocked_id = ?))
        ORDER BY m.created_at DESC`,
      [me.id, me.id, me.id, me.id, me.id, me.id, me.id],
    );
    const photoMap = photosByUser(rows.map((r) => r.id));
    const items = rows.map((row) => {
      const unread = row.conversation_id
        ? Number(
            get('SELECT COUNT(*) AS n FROM messages WHERE conversation_id = ? AND sender_id <> ? AND read_at IS NULL', [
              row.conversation_id,
              me.id,
            ])?.n ?? 0,
          )
        : 0;
      return serializeMember(row, photoMap, {
        matched: true,
        matched_at: row.matched_at,
        conversation_id: row.conversation_id ?? null,
        unread,
      });
    });
    safeJson(res, 200, { count: items.length, items });
  });

  app.delete('/api/matches/:id', requireAuth, (req, res) => {
    const targetId = Number(req.params.id);
    if (!Number.isInteger(targetId) || targetId <= 0) return safeJson(res, 400, { error: 'Membre invalide.' });
    const me = req.user;
    if (targetId === me.id) return safeJson(res, 400, { error: 'Membre invalide.' });
    if (!get('SELECT 1 AS x FROM users WHERE id = ?', [targetId])) {
      return safeJson(res, 404, { error: 'Ce profil n’existe plus.' });
    }
    const existing = get('SELECT id FROM matches WHERE user_a = ? AND user_b = ?', orderedPair(me.id, targetId));
    if (!existing) return safeJson(res, 404, { error: 'Match introuvable.' });
    removeMatch(me.id, targetId);
    // Le like envoyé est retiré : la réciproque disparaît et le profil redevient disponible.
    run('DELETE FROM likes WHERE from_id = ? AND to_id = ?', [me.id, targetId]);
    safeJson(res, 200, { ok: true, matched: false });
  });

  app.get('/api/favorites', requireAuth, (req, res) => {
    const me = req.user;
    const rows = all(
      `SELECT u.*, f.created_at AS favorited_at
         FROM favorites f JOIN users u ON u.id = f.target_id
        WHERE f.user_id = ?
          AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = ? AND b.blocked_id = u.id) OR (b.blocker_id = u.id AND b.blocked_id = ?))
        ORDER BY f.created_at DESC`,
      [me.id, me.id, me.id],
    );
    const photoMap = photosByUser(rows.map((r) => r.id));
    const state = viewerState(me);
    safeJson(res, 200, {
      items: rows.map((row) =>
        serializeMember(row, photoMap, {
          favorited: true,
          favorited_at: row.favorited_at,
          liked: state.liked.has(row.id),
          matched: state.liked.has(row.id) && state.likedMe.has(row.id),
        }),
      ),
      limit: isPremium(me) ? null : FREE_FAVORITES_LIMIT,
    });
  });

  app.post('/api/favorites/:id', requireAuth, (req, res) => {
    const target = loadTarget(req, res);
    if (!target) return;
    const me = req.user;
    const existing = get('SELECT 1 AS x FROM favorites WHERE user_id = ? AND target_id = ?', [me.id, target.id]);
    if (existing) return safeJson(res, 200, { favorited: true });
    const count = Number(get('SELECT COUNT(*) AS n FROM favorites WHERE user_id = ?', [me.id])?.n ?? 0);
    if (!isPremium(me) && count >= FREE_FAVORITES_LIMIT) {
      return safeJson(res, 403, {
        error: `La version gratuite permet ${FREE_FAVORITES_LIMIT} favoris. Passez Premium pour enregistrer des favoris illimités.`,
        code: 'PREMIUM_REQUIRED',
      });
    }
    run('INSERT INTO favorites (user_id, target_id, created_at) VALUES (?, ?, ?)', [me.id, target.id, nowIso()]);
    notify(target.id, 'favorite', me.id, `${me.display_name} vous a ajouté à ses favoris.`, `/membres/${me.id}`);
    safeJson(res, 200, { favorited: true });
  });

  app.delete('/api/favorites/:id', requireAuth, (req, res) => {
    const target = loadTarget(req, res);
    if (!target) return;
    run('DELETE FROM favorites WHERE user_id = ? AND target_id = ?', [req.user.id, target.id]);
    safeJson(res, 200, { favorited: false });
  });

  /* --------------------------------- Messagerie ------------------------------- */

  function conversationFor(meId, conversationId) {
    const conv = get('SELECT * FROM conversations WHERE id = ?', [conversationId]);
    if (!conv) return { error: 'Conversation introuvable.' };
    if (conv.user_a !== meId && conv.user_b !== meId) return { error: 'Conversation introuvable.' };
    const otherId = conv.user_a === meId ? conv.user_b : conv.user_a;
    return { conv, otherId };
  }

  app.get('/api/messages', requireAuth, (req, res) => {
    const me = req.user;
    const matches = all(
      `SELECT m.created_at AS matched_at, u.*
         FROM matches m
         JOIN users u ON u.id = CASE WHEN m.user_a = ? THEN m.user_b ELSE m.user_a END
        WHERE (m.user_a = ? OR m.user_b = ?)
          AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = ? AND b.blocked_id = u.id) OR (b.blocker_id = u.id AND b.blocked_id = ?))
        ORDER BY m.created_at DESC`,
      [me.id, me.id, me.id, me.id, me.id],
    );
    const photoMap = photosByUser(matches.map((r) => r.id));
    const threads = matches.map((row) => {
      const [x, y] = orderedPair(me.id, row.id);
      let conv = get('SELECT * FROM conversations WHERE user_a = ? AND user_b = ?', [x, y]);
      if (!conv) {
        run('INSERT INTO conversations (user_a, user_b, created_at) VALUES (?, ?, ?)', [x, y, nowIso()]);
        conv = get('SELECT * FROM conversations WHERE user_a = ? AND user_b = ?', [x, y]);
      }
      if (isConversationHidden(me.id, conv.id)) return null;
      const last = get('SELECT body, sender_id, created_at FROM messages WHERE conversation_id = ? ORDER BY id DESC LIMIT 1', [conv.id]);
      const unread = Number(
        get('SELECT COUNT(*) AS n FROM messages WHERE conversation_id = ? AND sender_id <> ? AND read_at IS NULL', [conv.id, me.id])?.n ?? 0,
      );
      return {
        id: conv.id,
        member: serializeMember(row, photoMap, { matched: true }),
        matched_at: row.matched_at,
        last_message: last
          ? { body: last.body, from_me: last.sender_id === me.id, created_at: last.created_at }
          : null,
        unread,
      };
    }).filter(Boolean);
    threads.sort((a, b) => {
      const ta = a.last_message?.created_at || a.matched_at;
      const tb = b.last_message?.created_at || b.matched_at;
      return String(tb).localeCompare(String(ta));
    });
    safeJson(res, 200, { items: threads });
  });

  app.get('/api/conversations/:id/messages', requireAuth, (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return safeJson(res, 400, { error: 'Conversation invalide.' });
    const found = conversationFor(req.user.id, id);
    if (found.error) return safeJson(res, 404, { error: found.error });
    const { conv, otherId } = found;
    if (isBlockedBetween(req.user.id, otherId)) return safeJson(res, 403, { error: 'Interaction impossible avec ce membre.' });
    if (!get('SELECT 1 AS x FROM matches WHERE user_a = ? AND user_b = ?', orderedPair(req.user.id, otherId))) {
      return safeJson(res, 403, { error: 'La messagerie privée est réservée aux profils avec lesquels vous avez un match.' });
    }
    unhideConversationFor(req.user.id, id);
    const messages = all('SELECT id, sender_id, body, read_at, created_at FROM messages WHERE conversation_id = ? ORDER BY id ASC', [id]);
    const firstUnread = messages.find((m) => m.sender_id !== req.user.id && !m.read_at) || null;
    run('UPDATE messages SET read_at = ? WHERE conversation_id = ? AND sender_id <> ? AND read_at IS NULL', [
      nowIso(),
      id,
      req.user.id,
    ]);
    run('UPDATE notifications SET read_at = ? WHERE user_id = ? AND type = ? AND read_at IS NULL AND link = ?', [
      nowIso(),
      req.user.id,
      'message',
      `/messages/${id}`,
    ]);
    const other = get('SELECT * FROM users WHERE id = ?', [otherId]);
    const photoMap = photosByUser([otherId]);
    safeJson(res, 200, {
      conversation_id: id,
      member: serializeMember(other, photoMap, { matched: true }),
      first_unread_id: firstUnread ? firstUnread.id : null,
      items: messages.map((m) => ({
        id: m.id,
        from_me: m.sender_id === req.user.id,
        body: m.body,
        created_at: m.created_at,
        read: Boolean(m.read_at),
      })),
    });
  });

  app.post('/api/conversations/:id/messages', requireAuth, (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return safeJson(res, 400, { error: 'Conversation invalide.' });
    const found = conversationFor(req.user.id, id);
    if (found.error) return safeJson(res, 404, { error: found.error });
    const { conv, otherId } = found;
    if (isBlockedBetween(req.user.id, otherId)) return safeJson(res, 403, { error: 'Interaction impossible avec ce membre.' });
    if (!get('SELECT 1 AS x FROM matches WHERE user_a = ? AND user_b = ?', orderedPair(req.user.id, otherId))) {
      return safeJson(res, 403, { error: 'La messagerie privée est réservée aux profils avec lesquels vous avez un match.' });
    }
    const body = V.cleanString(req.body?.body, 2000);
    if (body.length < 1) return safeJson(res, 400, { error: 'Votre message est vide.' });
    if (!rateLimit(`msg:${req.user.id}`, 40, 60_000)) {
      return safeJson(res, 429, { error: 'Vous envoyez des messages trop rapidement. Patientez un instant.' });
    }
    const iso = nowIso();
    const result = run('INSERT INTO messages (conversation_id, sender_id, body, created_at) VALUES (?, ?, ?, ?)', [
      conv.id,
      req.user.id,
      body,
      iso,
    ]);
    unhideConversationFor(otherId, conv.id);
    unhideConversationFor(req.user.id, conv.id);
    const link = `/messages/${conv.id}`;
    const existingNotif = get(
      "SELECT id FROM notifications WHERE user_id = ? AND type = 'message' AND actor_id = ? AND read_at IS NULL AND link = ?",
      [otherId, req.user.id, link],
    );
    if (!existingNotif) notify(otherId, 'message', req.user.id, `${req.user.display_name} vous a écrit.`, link);
    safeJson(res, 201, { id: result.id, from_me: true, body, created_at: iso, read: false });
  });

  app.delete('/api/conversations/:id', requireAuth, (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return safeJson(res, 400, { error: 'Conversation invalide.' });
    const found = conversationFor(req.user.id, id);
    if (found.error) return safeJson(res, 404, { error: found.error });
    const { conv } = found;
    hideConversationFor(req.user.id, conv.id);
    const iso = nowIso();
    run('UPDATE messages SET read_at = ? WHERE conversation_id = ? AND sender_id <> ? AND read_at IS NULL', [
      iso,
      conv.id,
      req.user.id,
    ]);
    run("UPDATE notifications SET read_at = ? WHERE user_id = ? AND type = 'message' AND read_at IS NULL AND link = ?", [
      iso,
      req.user.id,
      `/messages/${conv.id}`,
    ]);
    safeJson(res, 200, { hidden: true });
  });

  /* ------------------------------ Notifications ------------------------------- */

  // Un like reçu n'est nominatif que pour un abonné Premium, comme dans la liste
  // des likes reçus : en espace gratuit, le membre est prévenu d'un like sans
  // savoir qui l'a envoyé, et la notification renvoie vers l'offre Premium. Matchs
  // et messages, eux, sont accessibles à tous les abonnements.
  function serializeNotification(row, premium, photoMap) {
    let body = row.body;
    let link = row.link;
    let locked = false;
    let actor = row.actor_id && row.actor_name
      ? {
          id: row.actor_id,
          display_name: row.actor_name,
          avatar: (photoMap.get(row.actor_id) || [])[0] || null,
        }
      : null;

    if (row.type === 'like') {
      if (premium && actor) {
        body = `${actor.display_name} vous a envoyé un like.`;
        link = `/membres/${actor.id}`;
      } else {
        body = 'Un membre vous a envoyé un like. Passez Premium pour découvrir qui.';
        link = '/premium';
        locked = true;
        actor = null;
      }
    }

    return {
      id: row.id,
      type: row.type,
      body,
      link,
      read: Boolean(row.read_at),
      created_at: row.created_at,
      locked,
      actor,
    };
  }

  app.get('/api/notifications', requireAuth, (req, res) => {
    const me = req.user;
    const rows = all(
      `SELECT n.id, n.type, n.body, n.link, n.read_at, n.created_at, n.actor_id,
              u.display_name AS actor_name
         FROM notifications n
         LEFT JOIN users u ON u.id = n.actor_id
        WHERE n.user_id = ? AND ${NOTIF_VISIBLE}
        ORDER BY n.id DESC
        LIMIT 60`,
      [me.id],
    );
    const photoMap = photosByUser(rows.map((r) => r.actor_id).filter(Boolean));
    const premium = isPremium(me);
    safeJson(res, 200, {
      items: rows.map((row) => serializeNotification(row, premium, photoMap)),
      unread: unreadNotificationsFor(me.id),
      premium,
    });
  });

  app.post('/api/notifications/read', requireAuth, (req, res) => {
    const iso = nowIso();
    const id = Number(req.body?.id);
    if (Number.isInteger(id) && id > 0) {
      run('UPDATE notifications SET read_at = ? WHERE id = ? AND user_id = ? AND read_at IS NULL', [iso, id, req.user.id]);
    } else {
      run('UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL', [iso, req.user.id]);
    }
    safeJson(res, 200, { ok: true, unread: unreadNotificationsFor(req.user.id) });
  });

  app.delete('/api/notifications', requireAuth, (req, res) => {
    const result = run('DELETE FROM notifications WHERE user_id = ?', [req.user.id]);
    safeJson(res, 200, { ok: true, deleted: result.changes ?? 0, unread: 0 });
  });

  app.delete('/api/notifications/:id', requireAuth, (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return safeJson(res, 400, { error: 'Notification invalide.' });
    // La condition user_id = ? garantit qu'un membre ne peut supprimer que ses propres notifications.
    const result = run('DELETE FROM notifications WHERE id = ? AND user_id = ?', [id, req.user.id]);
    safeJson(res, 200, { ok: true, deleted: result.changes ?? 0, unread: unreadNotificationsFor(req.user.id) });
  });

  /* -------------------------- Blocage et signalement --------------------------- */

  app.get('/api/blocks', requireAuth, (req, res) => {
    const rows = all(
      `SELECT u.*, b.created_at AS blocked_at
         FROM blocks b JOIN users u ON u.id = b.blocked_id
        WHERE b.blocker_id = ?
        ORDER BY b.created_at DESC`,
      [req.user.id],
    );
    const photoMap = photosByUser(rows.map((r) => r.id));
    safeJson(res, 200, { items: rows.map((row) => serializeMember(row, photoMap, { blocked_at: row.blocked_at })) });
  });

  app.post('/api/blocks/:id', requireAuth, (req, res) => {
    const target = Number(req.params.id);
    const me = req.user;
    if (!Number.isInteger(target) || target <= 0 || target === me.id) {
      return safeJson(res, 400, { error: 'Membre invalide.' });
    }
    if (!get('SELECT 1 AS x FROM users WHERE id = ?', [target])) {
      return safeJson(res, 404, { error: 'Ce profil n’existe plus.' });
    }
    const iso = nowIso();
    run('INSERT OR IGNORE INTO blocks (blocker_id, blocked_id, created_at) VALUES (?, ?, ?)', [me.id, target, iso]);
    run('DELETE FROM likes WHERE (from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)', [me.id, target, target, me.id]);
    run('DELETE FROM favorites WHERE (user_id = ? AND target_id = ?) OR (user_id = ? AND target_id = ?)', [me.id, target, target, me.id]);
    run('DELETE FROM passes WHERE (from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)', [me.id, target, target, me.id]);
    removeMatch(me.id, target);
    deleteNotificationsBetween(me.id, target);
    safeJson(res, 200, { blocked: true });
  });

  app.delete('/api/blocks/:id', requireAuth, (req, res) => {
    const target = Number(req.params.id);
    if (!Number.isInteger(target) || target <= 0) return safeJson(res, 400, { error: 'Membre invalide.' });
    run('DELETE FROM blocks WHERE blocker_id = ? AND blocked_id = ?', [req.user.id, target]);
    safeJson(res, 200, { blocked: false });
  });

  app.post('/api/reports', requireAuth, (req, res) => {
    const targetId = Number(req.body?.target_id);
    const reason = V.REPORT_REASONS.includes(req.body?.reason) ? req.body.reason : null;
    const details = V.cleanString(req.body?.details, 800);
    if (!Number.isInteger(targetId) || targetId <= 0 || targetId === req.user.id) {
      return safeJson(res, 400, { error: 'Membre invalide.' });
    }
    if (!reason) return safeJson(res, 400, { error: 'Merci de choisir un motif de signalement.' });
    if (!get('SELECT 1 AS x FROM users WHERE id = ?', [targetId])) {
      return safeJson(res, 404, { error: 'Ce profil n’existe plus.' });
    }
    if (!rateLimit(`report:${req.user.id}`, 10, 60 * 60_000)) {
      return safeJson(res, 429, { error: 'Trop de signalements envoyés. Réessayez plus tard.' });
    }
    run('INSERT INTO reports (reporter_id, target_id, reason, details, status, created_at) VALUES (?, ?, ?, ?, ?, ?)', [
      req.user.id,
      targetId,
      reason,
      details,
      'open',
      nowIso(),
    ]);
    safeJson(res, 201, { ok: true, message: 'Votre signalement a été enregistré. Notre équipe de modération le traitera rapidement.' });
  });

  /* ---------------------------------- Premium ---------------------------------- */

  function requestOrigin(req) {
    const origin = req.headers.origin;
    if (origin) {
      try {
        const url = new URL(origin);
        return `${url.protocol}//${url.host}`;
      } catch {
        /* origine illisible : on retombe sur l’hôte de la requête */
      }
    }
    const host = req.headers['x-forwarded-host'] || req.headers.host;
    return `${req.protocol || 'https'}://${host}`;
  }

  app.get('/api/premium', requireAuth, (req, res) => {
    safeJson(res, 200, premiumInfo(req.user));
  });

  // L'activation de démonstration est désactivée : aucun avantage sans paiement réel vérifié.
  // Toute méthode HTTP exige d'abord une session (401 sans connexion), puis se voit refuser l'activation (410).
  app.all('/api/premium/activate', requireAuth, (req, res) => {
    safeJson(res, 410, {
      error:
        'L’activation de démonstration n’existe plus : un abonnement Premium ne s’active qu’après un paiement réel confirmé par Stripe.',
      code: 'ACTIVATION_DISABLED',
    });
  });

  app.post('/api/premium/cancel', requireAuth, (req, res) => {
    safeJson(res, 410, {
      error: 'La résiliation s’effectue depuis le portail de facturation Stripe (bouton « Gérer mon abonnement » sur la page Premium).',
      code: 'USE_BILLING_PORTAL',
    });
  });

  // Crée une session Stripe Checkout : n'active rien, seul le webhook signé active l'abonnement.
  app.post('/api/premium/checkout', requireAuth, async (req, res) => {
    const me = req.user;
    const cfg = stripeConfig();
    if (!cfg.configured) {
      return safeJson(res, 503, {
        error: 'Paiements Stripe non configurés : aucun paiement ne peut être déclenché et aucune activation n’est effectuée.',
        code: 'PAYMENTS_NOT_CONFIGURED',
      });
    }
    if (isPremium(me)) {
      return safeJson(res, 409, {
        error: 'Votre abonnement Premium est déjà actif. Utilisez « Gérer mon abonnement » pour le modifier ou le résilier.',
        code: 'ALREADY_SUBSCRIBED',
      });
    }
    if (!rateLimit(`checkout:${me.id}`, 8, 10 * 60_000)) {
      return safeJson(res, 429, { error: 'Trop de tentatives. Merci de réessayer dans quelques minutes.' });
    }
    try {
      const session = await createCheckoutSession({
        user: me,
        origin: requestOrigin(req),
        amountCents: PREMIUM_PRICE_CENTS,
        currency: 'eur',
      });
      safeJson(res, 200, {
        url: session.url,
        session_id: session.id,
        mode: cfg.mode,
        activated: false,
        note: 'Paiement sécurisé hébergé par Stripe. L’abonnement ne sera activé qu’après confirmation signée de Stripe.',
      });
    } catch (err) {
      if (err instanceof StripeError) return safeJson(res, err.status, { error: err.message, code: err.code });
      throw err;
    }
  });

  // Portail de facturation Stripe : gestion du moyen de paiement et résiliation.
  app.post('/api/premium/portal', requireAuth, async (req, res) => {
    const me = req.user;
    const cfg = stripeConfig();
    if (!cfg.configured) {
      return safeJson(res, 503, {
        error: 'Paiements Stripe non configurés : la gestion de l’abonnement est indisponible.',
        code: 'PAYMENTS_NOT_CONFIGURED',
      });
    }
    const sub = subscriptionFor(me.id);
    if (!sub?.provider_customer_id) {
      return safeJson(res, 409, {
        error: 'Aucun abonnement Stripe n’est associé à votre compte.',
        code: 'NO_SUBSCRIPTION',
      });
    }
    try {
      const session = await createPortalSession({ customerId: sub.provider_customer_id, origin: requestOrigin(req) });
      safeJson(res, 200, { url: session.url, session_id: session.id });
    } catch (err) {
      if (err instanceof StripeError) return safeJson(res, err.status, { error: err.message, code: err.code });
      throw err;
    }
  });

  // Webhook Stripe : seule source d'activation ou de retrait des avantages payants.
  app.post('/api/stripe/webhook', (req, res) => {
    const verified = verifyWebhookSignature(req.rawBody, req.headers['stripe-signature']);
    if (!verified.ok) {
      return safeJson(res, verified.status || 400, { error: verified.error, code: verified.code });
    }
    const result = applyStripeEvent(verified.event);
    safeJson(res, 200, { received: true, duplicate: result.duplicate });
  });

  /* --------------------------- Boosts de visibilité ---------------------------- */

  function boostInfo(user) {
    const premium = isPremium(user);
    const now = nowIso();
    const activeBoost =
      get('SELECT * FROM boosts WHERE user_id = ? AND expires_at > ? ORDER BY id DESC LIMIT 1', [user.id, now]) || null;
    const lastBoost = get('SELECT * FROM boosts WHERE user_id = ? ORDER BY id DESC LIMIT 1', [user.id]) || null;
    const cooldownEnd = lastBoost
      ? new Date(new Date(lastBoost.started_at).getTime() + BOOST_COOLDOWN_HOURS * 3600_000).toISOString()
      : null;
    const cooldownActive = Boolean(cooldownEnd && new Date(cooldownEnd).getTime() > Date.now());
    return {
      premium,
      duration_hours: BOOST_DURATION_HOURS,
      cooldown_hours: BOOST_COOLDOWN_HOURS,
      active_boost: activeBoost ? { started_at: activeBoost.started_at, expires_at: activeBoost.expires_at } : null,
      next_available_at: cooldownActive ? cooldownEnd : null,
      can_boost: premium && !activeBoost && !cooldownActive,
    };
  }

  app.get('/api/boosts', requireAuth, (req, res) => {
    safeJson(res, 200, boostInfo(req.user));
  });

  app.post('/api/boosts', requireAuth, (req, res) => {
    const me = req.user;
    if (!isPremium(me)) {
      return safeJson(res, 403, {
        error: 'Les boosts de visibilité sont réservés aux membres Premium.',
        code: 'PREMIUM_REQUIRED',
      });
    }
    const info = boostInfo(me);
    if (info.active_boost) {
      return safeJson(res, 409, {
        error: 'Un boost est déjà actif sur votre profil.',
        code: 'BOOST_ACTIVE',
        active_boost: info.active_boost,
      });
    }
    if (info.next_available_at) {
      return safeJson(res, 409, {
        error: `Vous pourrez relancer un boost à partir du ${info.next_available_at.slice(0, 10)}.`,
        code: 'BOOST_COOLDOWN',
        next_available_at: info.next_available_at,
      });
    }
    const startedAt = nowIso();
    const expiresAt = new Date(Date.parse(startedAt) + BOOST_DURATION_HOURS * 3600_000).toISOString();
    run('INSERT INTO boosts (user_id, started_at, expires_at) VALUES (?, ?, ?)', [me.id, startedAt, expiresAt]);
    safeJson(res, 201, {
      message: `Boost activé : votre profil est mis en avant pendant ${BOOST_DURATION_HOURS} h.`,
      ...boostInfo(me),
    });
  });

  /* ------------------------------- Publicité (gratuit) ------------------------- */

  const FREE_ADS = [
    {
      id: 'premium-promo',
      sponsor: 'Entre adultes',
      title: 'Entre adultes Premium — 9,99 € / mois',
      text: 'Likes illimités, liste des personnes qui vous aiment, filtres avancés, boosts de visibilité et aucune publicité.',
      cta: 'Découvrir Premium',
      link: '/premium',
    },
    {
      id: 'boost-promo',
      sponsor: 'Entre adultes',
      title: 'Envie d’être plus visible ?',
      text: 'Avec Premium, boostez votre profil pour apparaître en tête du deck et des recherches.',
      cta: 'Voir les avantages',
      link: '/premium',
    },
  ];

  app.get('/api/ads', requireAuth, (req, res) => {
    const premium = isPremium(req.user);
    safeJson(res, 200, {
      premium,
      ads_removed: premium,
      ads: premium ? [] : FREE_ADS,
    });
  });

  /* ---------------------------------- Divers ----------------------------------- */

  app.get('/api/health', (req, res) => {
    safeJson(res, 200, { ok: true, service: 'entre-adultes', time: nowIso() });
  });

  app.use('/api', (req, res) => safeJson(res, 404, { error: 'Ressource introuvable.' }));

  const distDir = path.join(process.cwd(), 'dist');
  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir, { index: false, maxAge: '1h' }));
    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') return next();
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    app.use((req, res) => res.status(503).type('text/plain; charset=utf-8').send(
      "Interface non compilée : lancez « npm run build » puis redémarrez le serveur.",
    ));
  }

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    const status = err?.status || err?.statusCode || 500;
    if (status >= 500) console.error('[erreur serveur]', err);
    safeJson(res, status >= 400 && status < 600 ? status : 500, {
      error: status === 413 ? 'Contenu trop volumineux.' : 'Une erreur est survenue. Merci de réessayer.',
    });
  });

  return app;
}
