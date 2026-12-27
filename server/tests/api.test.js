import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Configuration de test isolée (base en mémoire, dossier d'uploads temporaire).
process.env.EA_DB_PATH = ':memory:';
process.env.EA_DISABLE_RATE_LIMIT = '1';
process.env.EA_UPLOAD_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ea-uploads-'));

const { createApp } = await import('../app.js');
const { get, run } = await import('../db.js');

const PNG_1PX =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

let server;
let baseUrl;

before(async () => {
  const app = createApp();
  server = await new Promise((resolve) => {
    const s = app.listen(0, '0.0.0.0', () => resolve(s));
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(() => new Promise((resolve) => server.close(resolve)));

async function api(pathname, { method = 'GET', body, cookie } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (cookie) headers.Cookie = cookie;
  const res = await fetch(`${baseUrl}${pathname}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let json = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }
  const setCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  return { status: res.status, json, res, setCookies };
}

function cookieOf(response) {
  const raw = response.setCookies.find((c) => c.startsWith('ea_sid='));
  assert.ok(raw, 'cookie de session attendu');
  return raw.split(';')[0];
}

let counter = 0;
async function register(overrides = {}) {
  counter += 1;
  const email = overrides.email || `test${counter}@exemple.fr`;
  const payload = {
    email,
    password: 'MotDePasse2026',
    display_name: `Membre${counter}`,
    birth_date: '1993-05-20',
    gender: 'femme',
    looking_for: 'homme',
    city: 'Lyon',
    bio: 'Présentation de test.',
    relation_type: 'rencontre',
    prefs: ['Sorties', 'Cuisine'],
    adult_confirmed: true,
    ...overrides,
  };
  const res = await api('/api/auth/register', { method: 'POST', body: payload });
  return { res, cookie: res.status === 201 ? cookieOf(res) : null, payload };
}

// Accorde un droit Premium de test directement en base (compte sans abonnement Stripe).
function grantPremium(userId, days = 30) {
  run('UPDATE users SET premium_until = ? WHERE id = ?', [
    new Date(Date.now() + days * 86400000).toISOString(),
    userId,
  ]);
}

test('inscription refusée pour les mineurs', async () => {
  const { res } = await register({ birth_date: '2012-01-01' });
  assert.equal(res.status, 400);
  assert.match(res.json.error, /18 ans/);
});

test('inscription sans confirmation de majorité refusée', async () => {
  const { res } = await register({ adult_confirmed: false });
  assert.equal(res.status, 400);
  assert.match(res.json.error, /18 ans/);
});

test('inscription valide, session httpOnly et profil personnel', async () => {
  const { res, cookie } = await register({ email: 'alice@exemple.fr' });
  assert.equal(res.status, 201);
  assert.equal(res.json.user.email, 'alice@exemple.fr');
  assert.equal(res.json.premium.price_cents, 999);
  assert.equal(res.json.premium.payment_configured, false);
  assert.equal(JSON.stringify(res.json).includes('password_hash'), false);
  assert.equal(JSON.stringify(res.json).includes('scrypt$'), false);
  const raw = res.setCookies.find((c) => c.startsWith('ea_sid='));
  assert.match(raw, /HttpOnly/);
  assert.match(raw, /SameSite=Lax/);

  const stored = get('SELECT password_hash FROM users WHERE email = ?', ['alice@exemple.fr']);
  assert.match(stored.password_hash, /^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$/);

  const me = await api('/api/me', { cookie });
  assert.equal(me.status, 200);
  assert.equal(me.json.user.age, 33);
  assert.equal(me.json.limits.favorites_limit, 10);
});

test('connexion : mauvais mot de passe refusé, bon mot de passe accepté', async () => {
  const bad = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'alice@exemple.fr', password: 'mauvais-mot-de-passe' },
  });
  assert.equal(bad.status, 401);
  const good = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'alice@exemple.fr', password: 'MotDePasse2026' },
  });
  assert.equal(good.status, 200);
  const cookie = cookieOf(good);
  const me = await api('/api/me', { cookie });
  assert.equal(me.status, 200);
});

test('accès aux membres sans session refusé', async () => {
  const res = await api('/api/members');
  assert.equal(res.status, 401);
});

test('profil : mise à jour, photo, service de la photo', async () => {
  const { res, cookie } = await register();
  assert.equal(res.status, 201);
  const id = res.json.user.id;

  const updated = await api('/api/me', {
    method: 'PUT',
    cookie,
    body: { bio: 'Nouvelle présentation éditée.', city: 'Bordeaux', prefs: ['Sport', 'Voyages'] },
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.json.user.bio, 'Nouvelle présentation éditée.');
  assert.equal(updated.json.user.city, 'Bordeaux');
  assert.deepEqual(updated.json.user.prefs, ['Sport', 'Voyages']);

  const badPhoto = await api('/api/me/photos', { method: 'POST', cookie, body: { image: 'data:text/html;base64,PHNjcmlwdD4=' } });
  assert.equal(badPhoto.status, 400);

  const photo = await api('/api/me/photos', { method: 'POST', cookie, body: { image: PNG_1PX } });
  assert.equal(photo.status, 201);
  assert.equal(photo.json.user.photos.length, 1);

  const photoRes = await fetch(`${baseUrl}${photo.json.user.photos[0]}`, { headers: { Cookie: cookie } });
  assert.equal(photoRes.status, 200);
  assert.equal(photoRes.headers.get('content-type'), 'image/png');
  assert.equal(photoRes.headers.get('x-content-type-options'), 'nosniff');

  const removed = await api(`/api/me/photos/${photo.json.user.photos[0].split('/').pop()}`, { method: 'DELETE', cookie });
  assert.equal(removed.status, 200);
  assert.equal(removed.json.user.photos.length, 0);
  assert.equal(id > 0, true);
});

test('recherche : filtres de base gratuits, filtres avancés réservés au Premium', async () => {
  const viewer = await register({ city: 'Marseille', gender: 'homme', looking_for: 'femme' });
  await register({ display_name: 'CibleÂge', birth_date: '1970-01-01', city: 'Nice', gender: 'femme' });
  await register({ display_name: 'CibleJeune', birth_date: '2004-01-01', city: 'Nice', gender: 'femme' });

  const byCity = await api('/api/members?city=Nice', { cookie: viewer.cookie });
  assert.equal(byCity.status, 200);
  assert.equal(byCity.json.items.every((m) => m.city === 'Nice'), true);
  assert.equal(byCity.json.items.some((m) => m.id === viewer.res.json.user.id), false);

  const byAge = await api('/api/members?age_min=50&age_max=59', { cookie: viewer.cookie });
  assert.equal(byAge.status, 200);
  assert.deepEqual(byAge.json.items.map((m) => m.display_name), ['CibleÂge']);

  const q = await api('/api/members?q=CibleJeune', { cookie: viewer.cookie });
  assert.equal(q.json.items.length, 1);

  const forbidden = await api('/api/members?prefs=Sport', { cookie: viewer.cookie });
  assert.equal(forbidden.status, 403);
  assert.equal(forbidden.json.code, 'PREMIUM_REQUIRED');

  const affinity = await api('/api/members?sort=affinity', { cookie: viewer.cookie });
  assert.equal(affinity.status, 403);

  grantPremium(viewer.res.json.user.id);
  const advanced = await api('/api/members?prefs=Cuisine&sort=affinity', { cookie: viewer.cookie });
  assert.equal(advanced.status, 200);
  assert.equal(advanced.json.items.every((m) => m.prefs.includes('Cuisine')), true);
});

test('likes : notification, match réciproque et messagerie privée', async () => {
  const a = await register();
  const b = await register();

  const like = await api(`/api/likes/${b.res.json.user.id}`, { method: 'POST', cookie: a.cookie });
  assert.equal(like.status, 200);
  assert.equal(like.json.liked, true);
  assert.equal(like.json.matched, false);

  const notifB = await api('/api/notifications', { cookie: b.cookie });
  assert.equal(notifB.json.items[0].type, 'like');
  assert.equal(notifB.json.items[0].read, false);

  const lockedList = await api('/api/likes/received', { cookie: b.cookie });
  assert.equal(lockedList.json.count, 1);
  assert.equal(lockedList.json.items[0].locked, true);
  assert.equal(lockedList.json.items[0].id, null);

  await api(`/api/likes/${a.res.json.user.id}`, { method: 'POST', cookie: b.cookie });
  const threadsA = await api('/api/messages', { cookie: a.cookie });
  assert.equal(threadsA.json.items.length, 1);
  const conversationId = threadsA.json.items[0].id;

  const notifA = await api('/api/notifications', { cookie: a.cookie });
  assert.equal(notifA.json.items.some((n) => n.type === 'match'), true);

  const sent = await api(`/api/conversations/${conversationId}/messages`, {
    method: 'POST',
    cookie: a.cookie,
    body: { body: 'Bonjour, ravie de notre match !' },
  });
  assert.equal(sent.status, 201);

  const inboxB = await api(`/api/conversations/${conversationId}/messages`, { cookie: b.cookie });
  assert.equal(inboxB.status, 200);
  assert.equal(inboxB.json.items.length, 1);
  assert.equal(inboxB.json.items[0].from_me, false);

  // Un membre sans match ne peut pas écrire dans la conversation d'autrui.
  const c = await register();
  const forbidden = await api(`/api/conversations/${conversationId}/messages`, {
    method: 'POST',
    cookie: c.cookie,
    body: { body: 'Intrusion' },
  });
  assert.equal(forbidden.status, 404);

  // Un like non réciproque ne crée pas de match.
  await api(`/api/likes/${c.res.json.user.id}`, { method: 'POST', cookie: a.cookie });
  const threadsC = await api('/api/messages', { cookie: c.cookie });
  assert.equal(threadsC.json.items.length, 0);
});

test('favoris : liste gratuite limitée, illimitée en Premium', async () => {
  const me = await register();
  const targets = [];
  for (let i = 0; i < 11; i += 1) {
    const t = await register();
    targets.push(t.res.json.user.id);
    const add = await api(`/api/favorites/${t.res.json.user.id}`, { method: 'POST', cookie: me.cookie });
    if (i < 10) assert.equal(add.status, 200);
    else {
      assert.equal(add.status, 403);
      assert.equal(add.json.code, 'PREMIUM_REQUIRED');
    }
  }
  const list = await api('/api/favorites', { cookie: me.cookie });
  assert.equal(list.json.items.length, 10);
  assert.equal(list.json.limit, 10);

  grantPremium(me.res.json.user.id);
  const eleventh = await api(`/api/favorites/${targets[10]}`, { method: 'POST', cookie: me.cookie });
  assert.equal(eleventh.status, 200);
  const list2 = await api('/api/favorites', { cookie: me.cookie });
  assert.equal(list2.json.items.length, 11);
  assert.equal(list2.json.limit, null);

  const remove = await api(`/api/favorites/${targets[0]}`, { method: 'DELETE', cookie: me.cookie });
  assert.equal(remove.status, 200);
  const list3 = await api('/api/favorites', { cookie: me.cookie });
  assert.equal(list3.json.items.length, 10);
});

test('Premium : offre 9,99 €/mois, conditions, aucune activation sans paiement', async () => {
  const me = await register();
  const { cookie } = me;
  const info = await api('/api/premium', { cookie });
  assert.equal(info.status, 200);
  assert.equal(info.json.price_cents, 999);
  assert.equal(info.json.price_label, '9,99 €');
  assert.equal(info.json.period, 'mois');
  assert.equal(info.json.active, false);
  assert.equal(info.json.payment_configured, false);
  assert.equal(info.json.payment_provider, 'stripe');
  assert.equal(info.json.benefits.length, 7);
  assert.equal(info.json.benefits.some((b) => b.includes('Likes illimités')), true);
  assert.equal(info.json.benefits.some((b) => b.includes('sans publicité')), true);
  assert.equal(info.json.benefits.some((b) => b.includes('Boosts de visibilité')), true);
  assert.ok(info.json.conditions.renewal.length > 0);
  assert.ok(info.json.conditions.cancellation.length > 0);
  assert.ok(info.json.conditions.payment.length > 0);
  assert.equal(info.json.subscription, null);

  // Sans clés Stripe : le paiement n'est pas déclenché et aucune activation n'est simulée.
  const checkout = await api('/api/premium/checkout', { method: 'POST', cookie });
  assert.equal(checkout.status, 503);
  assert.equal(checkout.json.code, 'PAYMENTS_NOT_CONFIGURED');
  const portalNoSub = await api('/api/premium/portal', { method: 'POST', cookie });
  assert.equal(portalNoSub.status, 503);
  const activation = await api('/api/premium/activate', { method: 'POST', cookie });
  assert.equal(activation.status, 410);
  // L'endpoint protégé exige une session pour toute méthode HTTP, puis refuse toujours l'activation.
  const activationGet = await api('/api/premium/activate', { cookie });
  assert.equal(activationGet.status, 410);
  assert.equal(activationGet.json.code, 'ACTIVATION_DISABLED');
  const activationAnon = await api('/api/premium/activate');
  assert.equal(activationAnon.status, 401);
  const activationAnonPost = await api('/api/premium/activate', { method: 'POST' });
  assert.equal(activationAnonPost.status, 401);
  const cancel = await api('/api/premium/cancel', { method: 'POST', cookie });
  assert.equal(cancel.status, 410);

  const stillFree = await api('/api/me', { cookie });
  assert.equal(stillFree.json.premium.active, false);
  assert.equal(stillFree.json.premium.until, null);
  assert.equal(stillFree.json.limits.likes_limit, 10);
  assert.equal(stillFree.json.limits.likes_remaining, 10);
  assert.equal(stillFree.json.limits.favorites_limit, 10);
  assert.equal(stillFree.json.limits.ads_removed, false);

  const received = await api('/api/likes/received', { cookie });
  assert.equal(received.json.premium, false);

  // Un abonnement expiré ne donne aucun avantage, même sans ligne Stripe.
  run('UPDATE users SET premium_until = ? WHERE id = ?', [
    new Date(Date.now() - 3600000).toISOString(),
    me.res.json.user.id,
  ]);
  const expired = await api('/api/me', { cookie });
  assert.equal(expired.json.premium.active, false);
  assert.equal(expired.json.limits.favorites_limit, 10);

  // Les routes Premium restent fermées aux visiteurs non connectés.
  assert.equal((await api('/api/premium')).status, 401);
  assert.equal((await api('/api/premium/checkout', { method: 'POST' })).status, 401);
  assert.equal((await api('/api/premium/portal', { method: 'POST' })).status, 401);
});

test('likes : quota gratuit de 10 par 24 h, illimité en Premium', async () => {
  const me = await register();
  const targets = [];
  for (let i = 0; i < 10; i += 1) {
    const t = await register();
    targets.push(t.res.json.user.id);
    const like = await api(`/api/likes/${t.res.json.user.id}`, { method: 'POST', cookie: me.cookie });
    assert.equal(like.status, 200);
  }
  const afterTen = await api('/api/me', { cookie: me.cookie });
  assert.equal(afterTen.json.limits.likes_limit, 10);
  assert.equal(afterTen.json.limits.likes_remaining, 0);

  const extra = await register();
  const extraId = extra.res.json.user.id;
  const eleventh = await api(`/api/likes/${extraId}`, { method: 'POST', cookie: me.cookie });
  assert.equal(eleventh.status, 403);
  assert.equal(eleventh.json.code, 'PREMIUM_REQUIRED');
  // Le like refusé n'est ni enregistré ni notifié.
  const extraMe = await api('/api/me', { cookie: extra.cookie });
  assert.equal(extraMe.json.stats.likes_received, 0);
  const sent = await api('/api/likes/sent', { cookie: me.cookie });
  assert.equal(sent.json.items.length, 10);
  assert.equal(sent.json.likes_remaining, 0);

  grantPremium(me.res.json.user.id);
  const unlimited = await api(`/api/likes/${extraId}`, { method: 'POST', cookie: me.cookie });
  assert.equal(unlimited.status, 200);
  const premMe = await api('/api/me', { cookie: me.cookie });
  assert.equal(premMe.json.limits.likes_limit, null);
  assert.equal(premMe.json.limits.likes_remaining, null);
  const sentPrem = await api('/api/likes/sent', { cookie: me.cookie });
  assert.equal(sentPrem.json.likes_limit, null);
  assert.equal(sentPrem.json.likes_remaining, null);
});

test('boosts de visibilité et publicité : protégés et vérifiés côté serveur', async () => {
  const viewer = await register({ city: 'Lille' });
  const boosted = await register({ city: 'Lille', gender: 'femme', looking_for: 'homme' });
  const boostedId = boosted.res.json.user.id;

  // Version gratuite : publicités affichées.
  const freeAds = await api('/api/ads', { cookie: viewer.cookie });
  assert.equal(freeAds.status, 200);
  assert.equal(freeAds.json.ads_removed, false);
  assert.ok(freeAds.json.ads.length > 0);
  assert.equal(freeAds.json.ads.every((a) => a.sponsor && a.title && a.link), true);
  assert.equal((await api('/api/ads')).status, 401);
  assert.equal((await api('/api/boosts')).status, 401);

  // Boost refusé aux membres gratuits.
  const freeBoost = await api('/api/boosts', { method: 'POST', cookie: boosted.cookie, body: {} });
  assert.equal(freeBoost.status, 403);
  assert.equal(freeBoost.json.code, 'PREMIUM_REQUIRED');
  const freeStatus = await api('/api/boosts', { cookie: boosted.cookie });
  assert.equal(freeStatus.json.active_boost, null);
  assert.equal(freeStatus.json.can_boost, false);

  grantPremium(boostedId);
  const status = await api('/api/boosts', { cookie: boosted.cookie });
  assert.equal(status.json.can_boost, true);
  assert.equal(status.json.duration_hours, 24);

  const boost = await api('/api/boosts', { method: 'POST', cookie: boosted.cookie, body: {} });
  assert.equal(boost.status, 201);
  assert.ok(boost.json.active_boost && boost.json.active_boost.expires_at);
  assert.equal(boost.json.can_boost, false);
  const hours = (new Date(boost.json.active_boost.expires_at).getTime() - Date.now()) / 3600000;
  assert.ok(hours > 23 && hours <= 24.1, `durée du boost inattendue : ${hours}`);

  // Un seul boost actif à la fois.
  const again = await api('/api/boosts', { method: 'POST', cookie: boosted.cookie, body: {} });
  assert.equal(again.status, 409);
  assert.equal(again.json.code, 'BOOST_ACTIVE');

  // Expérience sans publicité en Premium.
  const premAds = await api('/api/ads', { cookie: boosted.cookie });
  assert.equal(premAds.status, 200);
  assert.equal(premAds.json.ads_removed, true);
  assert.deepEqual(premAds.json.ads, []);

  // Le profil boosté passe en tête du deck et de la recherche.
  const deck = await api('/api/deck', { cookie: viewer.cookie });
  assert.equal(deck.status, 200);
  assert.equal(deck.json.items[0].id, boostedId);
  assert.equal(deck.json.items[0].boosted, true);
  const members = await api('/api/members?city=Lille', { cookie: viewer.cookie });
  assert.equal(members.status, 200);
  assert.equal(members.json.items[0].id, boostedId);
});

test('Stripe : intégration préparée, webhooks signés et vérification des abonnements', async () => {
  const me = await register();
  const meId = me.res.json.user.id;
  const { signWebhookPayload } = await import('../stripe.js');
  const secret = 'whsec_secret_de_test_uniquement';
  process.env.STRIPE_SECRET_KEY = 'sk_test_non_utilisee';
  process.env.STRIPE_PUBLISHABLE_KEY = 'pk_test_non_utilisee';
  process.env.STRIPE_WEBHOOK_SECRET = secret;

  try {
    const info = await api('/api/premium', { cookie: me.cookie });
    assert.equal(info.json.payment_configured, true);
    assert.equal(info.json.payment_provider, 'stripe');
    assert.equal(info.json.active, false);

    // Aucune activation directe possible, même avec Stripe configuré.
    const direct = await api('/api/premium/activate', { method: 'POST', cookie: me.cookie });
    assert.equal(direct.status, 410);

    async function sendEvent(type, object, id, signature) {
      const event = { id, type, data: { object } };
      const raw = Buffer.from(JSON.stringify(event), 'utf8');
      const res = await fetch(`${baseUrl}/api/stripe/webhook`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Stripe-Signature': signature === undefined ? signWebhookPayload(raw, secret) : signature,
        },
        body: raw,
      });
      return { status: res.status, json: await res.json() };
    }

    // Signature absente ou invalide : événement rejeté.
    const unsigned = await sendEvent('customer.subscription.updated', { id: 'sub_x', status: 'active' }, 'evt_unsigned', '');
    assert.equal(unsigned.status, 400);
    assert.equal(unsigned.json.code, 'INVALID_SIGNATURE');
    const forged = await sendEvent('customer.subscription.updated', { id: 'sub_x', status: 'active' }, 'evt_forged', 't=1,v1=deadbeef');
    assert.equal(forged.status, 400);
    const forgedOk = await api('/api/me', { cookie: me.cookie });
    assert.equal(forgedOk.json.premium.active, false);

    const periodEnd = Math.floor(Date.now() / 1000) + 30 * 86400;
    const sub = (status, extra = {}) => ({
      id: 'sub_test_unique',
      customer: 'cus_test_unique',
      status,
      current_period_end: periodEnd,
      cancel_at_period_end: false,
      metadata: { user_id: String(meId) },
      ...extra,
    });

    // checkout.session.completed seul ne déclenche jamais l’activation Premium.
    const checkoutDone = await sendEvent(
      'checkout.session.completed',
      {
        id: 'cs_test_1',
        mode: 'subscription',
        customer: 'cus_test_unique',
        subscription: 'sub_test_unique',
        metadata: { user_id: String(meId) },
      },
      'evt_checkout_1',
    );
    assert.equal(checkoutDone.status, 200);
    assert.equal((await api('/api/me', { cookie: me.cookie })).json.premium.active, false);

    // Abonnement actif confirmé par événement signé : avantages débloqués.
    const activated = await sendEvent('customer.subscription.updated', sub('active'), 'evt_sub_active_1');
    assert.equal(activated.status, 200);
    const afterActive = await api('/api/me', { cookie: me.cookie });
    assert.equal(afterActive.json.premium.active, true);
    assert.equal(afterActive.json.premium.provider, 'stripe');
    assert.equal(afterActive.json.limits.likes_limit, null);
    assert.equal(afterActive.json.limits.favorites_limit, null);
    assert.equal(afterActive.json.limits.ads_removed, true);
    const premiumInfoNow = await api('/api/premium', { cookie: me.cookie });
    assert.equal(premiumInfoNow.json.active, true);
    assert.equal(premiumInfoNow.json.subscription.status, 'active');
    assert.equal(premiumInfoNow.json.subscription.current_period_end,
      new Date(periodEnd * 1000).toISOString());
    assert.equal(premiumInfoNow.json.subscription.cancel_at_period_end, false);

    // Rejeu du même événement : idempotent.
    const replay = await sendEvent('customer.subscription.updated', sub('active'), 'evt_sub_active_1');
    assert.equal(replay.status, 200);
    assert.equal(replay.json.duplicate, true);

    // Renouvellement (facture payée) : l’abonnement reste actif.
    const invoiceOk = await sendEvent('invoice.paid', { id: 'in_test_ok', subscription: 'sub_test_unique' }, 'evt_invoice_ok');
    assert.equal(invoiceOk.status, 200);
    assert.equal((await api('/api/me', { cookie: me.cookie })).json.premium.active, true);

    // Échec de paiement : avantages suspendus.
    const failed = await sendEvent('invoice.payment_failed', { id: 'in_test_ko', subscription: 'sub_test_unique' }, 'evt_invoice_failed');
    assert.equal(failed.status, 200);
    assert.equal((await api('/api/me', { cookie: me.cookie })).json.premium.active, false);
    const failedPremium = await api('/api/premium', { cookie: me.cookie });
    assert.equal(failedPremium.json.active, false);
    assert.equal(failedPremium.json.subscription.status, 'past_due');

    // Nouvel événement actif : les avantages reviennent…
    const back = await sendEvent('customer.subscription.updated', sub('active'), 'evt_sub_active_2');
    assert.equal(back.status, 200);
    assert.equal((await api('/api/me', { cookie: me.cookie })).json.premium.active, true);

    // Compatibilité API Stripe récente : fin de période portée par les items, plus par la racine.
    const itemsOnly = sub('active', {
      current_period_end: undefined,
      items: { data: [{ current_period_end: periodEnd }] },
    });
    const itemsActive = await sendEvent('customer.subscription.updated', itemsOnly, 'evt_sub_items_active');
    assert.equal(itemsActive.status, 200);
    const afterItems = await api('/api/me', { cookie: me.cookie });
    assert.equal(afterItems.json.premium.active, true);
    assert.equal(afterItems.json.premium.until, new Date(periodEnd * 1000).toISOString());

    // Facture en échec dont l’abonnement est référencé sous parent.subscription_details.
    const failedParent = await sendEvent(
      'invoice.payment_failed',
      { id: 'in_test_parent', parent: { subscription_details: { subscription: 'sub_test_unique' } } },
      'evt_invoice_failed_parent',
    );
    assert.equal(failedParent.status, 200);
    assert.equal((await api('/api/me', { cookie: me.cookie })).json.premium.active, false);
    const restored = await sendEvent('customer.subscription.updated', itemsOnly, 'evt_sub_items_active_2');
    assert.equal(restored.status, 200);
    assert.equal((await api('/api/me', { cookie: me.cookie })).json.premium.active, true);

    // … puis l’abonnement supprimé (résiliation) retire définitivement Premium.
    const deleted = await sendEvent('customer.subscription.deleted', { id: 'sub_test_unique' }, 'evt_sub_deleted');
    assert.equal(deleted.status, 200);
    const afterDeleted = await api('/api/me', { cookie: me.cookie });
    assert.equal(afterDeleted.json.premium.active, false);
    assert.equal(afterDeleted.json.premium.until, null);
    assert.equal(afterDeleted.json.limits.likes_limit, 10);
    assert.equal(afterDeleted.json.limits.favorites_limit, 10);
    assert.equal(get('SELECT premium_until FROM users WHERE id = ?', [meId]).premium_until, null);

    // Un événement non lié à un abonnement de la base ne donne aucun droit.
    const orphan = await sendEvent('customer.subscription.updated', sub('active', { metadata: { user_id: '999999' } }), 'evt_orphan');
    assert.equal(orphan.status, 200);
    assert.equal(orphan.json.duplicate, false);
    assert.equal((await api('/api/me', { cookie: me.cookie })).json.premium.active, false);

    // Un compte gratuit ne peut pas accéder au portail sans abonnement enregistré.
    const other = await register();
    const portal = await api('/api/premium/portal', { method: 'POST', cookie: other.cookie });
    assert.equal(portal.status, 409);
    assert.equal(portal.json.code, 'NO_SUBSCRIPTION');
  } finally {
    delete process.env.STRIPE_SECRET_KEY;
    delete process.env.STRIPE_PUBLISHABLE_KEY;
    delete process.env.STRIPE_WEBHOOK_SECRET;
  }
});

test('blocage : masque le profil, coupe le match et la messagerie', async () => {
  const a = await register();
  const b = await register();
  await api(`/api/likes/${b.res.json.user.id}`, { method: 'POST', cookie: a.cookie });
  await api(`/api/likes/${a.res.json.user.id}`, { method: 'POST', cookie: b.cookie });
  const threads = await api('/api/messages', { cookie: a.cookie });
  const conversationId = threads.json.items[0].id;
  await api(`/api/conversations/${conversationId}/messages`, { method: 'POST', cookie: a.cookie, body: { body: 'Coucou' } });

  const blocked = await api(`/api/blocks/${a.res.json.user.id}`, { method: 'POST', cookie: b.cookie });
  assert.equal(blocked.status, 200);

  const view = await api(`/api/members/${b.res.json.user.id}`, { cookie: a.cookie });
  assert.equal(view.status, 403);
  const likeAfter = await api(`/api/likes/${b.res.json.user.id}`, { method: 'POST', cookie: a.cookie });
  assert.equal(likeAfter.status, 403);
  const threadsAfter = await api('/api/messages', { cookie: a.cookie });
  assert.equal(threadsAfter.json.items.length, 0);
  const searchAfter = await api('/api/members', { cookie: a.cookie });
  assert.equal(searchAfter.json.items.some((m) => m.id === b.res.json.user.id), false);

  const blocks = await api('/api/blocks', { cookie: b.cookie });
  assert.equal(blocks.json.items.length, 1);
  assert.equal(blocks.json.items[0].id, a.res.json.user.id);

  const photoRes = await fetch(`${baseUrl}/api/photos/999999`, { headers: { Cookie: a.cookie } });
  assert.equal(photoRes.status, 404);

  const unblock = await api(`/api/blocks/${a.res.json.user.id}`, { method: 'DELETE', cookie: b.cookie });
  assert.equal(unblock.status, 200);
  const viewAfter = await api(`/api/members/${b.res.json.user.id}`, { cookie: a.cookie });
  assert.equal(viewAfter.status, 200);
});

test('signalement : motif obligatoire, enregistrement en base', async () => {
  const a = await register();
  const b = await register();
  const invalid = await api('/api/reports', { method: 'POST', cookie: a.cookie, body: { target_id: b.res.json.user.id, reason: 'inventé' } });
  assert.equal(invalid.status, 400);
  const ok = await api('/api/reports', {
    method: 'POST',
    cookie: a.cookie,
    body: { target_id: b.res.json.user.id, reason: 'Faux profil', details: 'Photos volées.' },
  });
  assert.equal(ok.status, 201);
  const row = get('SELECT * FROM reports WHERE target_id = ?', [b.res.json.user.id]);
  assert.equal(row.reason, 'Faux profil');
  assert.equal(row.status, 'open');
  assert.equal(row.reporter_id, a.res.json.user.id);
});

test("déconnexion : la session n'est plus valide", async () => {
  const { cookie } = await register();
  const out = await api('/api/auth/logout', { method: 'POST', cookie, body: {} });
  assert.equal(out.status, 200);
  const me = await api('/api/me', { cookie });
  assert.equal(me.status, 401);
});

test('requête JSON exigée et origine externe refusée', async () => {
  const { cookie } = await register();
  const wrongOrigin = await fetch(`${baseUrl}/api/likes/1`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'https://site-malveillant.example', Cookie: cookie },
    body: '{}',
  });
  assert.equal(wrongOrigin.status, 403);
  const wrongType = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain' },
    body: 'email=a&password=b',
  });
  assert.equal(wrongType.status, 415);
});

test('like unique : un second like sur le même profil est refusé sans doublon', async () => {
  const a = await register({ display_name: 'LikerUniqueA' });
  const b = await register({ display_name: 'LikerUniqueB' });
  const aId = a.res.json.user.id;
  const bId = b.res.json.user.id;

  const first = await api(`/api/likes/${bId}`, { method: 'POST', cookie: a.cookie });
  assert.equal(first.status, 200);
  assert.equal(first.json.liked, true);

  const second = await api(`/api/likes/${bId}`, { method: 'POST', cookie: a.cookie });
  assert.equal(second.status, 409);
  assert.equal(second.json.code, 'ALREADY_LIKED');
  assert.equal(second.json.liked, true);
  assert.equal(second.json.matched, false);

  const row = get('SELECT COUNT(*) AS n FROM likes WHERE from_id = ? AND to_id = ?', [aId, bId]);
  assert.equal(Number(row.n), 1);

  const notifs = await api('/api/notifications', { cookie: b.cookie });
  assert.equal(notifs.json.items.filter((n) => n.type === 'like').length, 1);

  // Auto-like refusé, membre inconnu refusé.
  const self = await api(`/api/likes/${aId}`, { method: 'POST', cookie: a.cookie });
  assert.equal(self.status, 400);
  const ghost = await api('/api/likes/999999', { method: 'POST', cookie: a.cookie });
  assert.equal(ghost.status, 404);
});

test('passer un profil : sort du deck et de la recherche, réversible', async () => {
  const a = await register({ display_name: 'DeckA' });
  const b = await register({ display_name: 'DeckB' });
  const c = await register({ display_name: 'DeckC' });
  const bId = b.res.json.user.id;
  const cId = c.res.json.user.id;

  const deck1 = await api('/api/deck', { cookie: a.cookie });
  assert.equal(deck1.status, 200);
  const ids1 = deck1.json.items.map((m) => m.id);
  assert.equal(ids1.includes(bId), true);
  assert.equal(ids1.includes(cId), true);
  assert.equal(JSON.stringify(deck1.json).includes('@exemple.fr'), false);

  const pass = await api(`/api/passes/${bId}`, { method: 'POST', cookie: a.cookie, body: {} });
  assert.equal(pass.status, 200);
  assert.equal(pass.json.passed, true);
  const passAgain = await api(`/api/passes/${bId}`, { method: 'POST', cookie: a.cookie, body: {} });
  assert.equal(passAgain.status, 200);
  assert.equal(Number(get('SELECT COUNT(*) AS n FROM passes WHERE from_id = ? AND to_id = ?', [a.res.json.user.id, bId]).n), 1);

  const deck2 = await api('/api/deck', { cookie: a.cookie });
  assert.equal(deck2.json.items.some((m) => m.id === bId), false);
  assert.equal(deck2.json.items.some((m) => m.id === cId), true);
  assert.equal(deck2.json.passed_count, 1);

  const hidden = await api('/api/members?exclude_seen=1&per_page=24', { cookie: a.cookie });
  assert.equal(hidden.json.items.some((m) => m.id === bId), false);
  assert.equal(hidden.json.items.some((m) => m.id === cId), true);
  const searchB = await api('/api/members?q=DeckB', { cookie: a.cookie });
  assert.equal(searchB.json.items[0].passed, true);

  // Passer un profil déjà liké est refusé : il faut d'abord retirer son like.
  await api(`/api/likes/${cId}`, { method: 'POST', cookie: a.cookie });
  const passLiked = await api(`/api/passes/${cId}`, { method: 'POST', cookie: a.cookie, body: {} });
  assert.equal(passLiked.status, 409);
  assert.equal(passLiked.json.code, 'ALREADY_LIKED');

  // Liker un profil passé le fait sortir des profils passés.
  const like = await api(`/api/likes/${bId}`, { method: 'POST', cookie: a.cookie });
  assert.equal(like.status, 200);
  assert.equal(Number(get('SELECT COUNT(*) AS n FROM passes WHERE from_id = ? AND to_id = ?', [a.res.json.user.id, bId]).n), 0);

  // Annulation : retrait d'un passe et réinitialisation complète (profil non liké).
  const d = await register({ display_name: 'DeckD' });
  const dId = d.res.json.user.id;
  await api(`/api/passes/${dId}`, { method: 'POST', cookie: a.cookie, body: {} });
  const deck3 = await api('/api/deck', { cookie: a.cookie });
  assert.equal(deck3.json.items.some((m) => m.id === dId), false);
  await api(`/api/passes/${dId}`, { method: 'DELETE', cookie: a.cookie });
  const deck4 = await api('/api/deck', { cookie: a.cookie });
  assert.equal(deck4.json.items.some((m) => m.id === dId), true);
  await api(`/api/passes/${dId}`, { method: 'POST', cookie: a.cookie, body: {} });
  const reset = await api('/api/passes', { method: 'DELETE', cookie: a.cookie });
  assert.equal(reset.status, 200);
  assert.equal(Number(get('SELECT COUNT(*) AS n FROM passes WHERE from_id = ?', [a.res.json.user.id]).n), 0);
  const deck5 = await api('/api/deck', { cookie: a.cookie });
  assert.equal(deck5.json.items.some((m) => m.id === dId), true);
});

test('match automatique : like réciproque, création unique et page Mes Matchs', async () => {
  const a = await register({ display_name: 'MatchAlice' });
  const b = await register({ display_name: 'MatchBruno' });
  const aId = a.res.json.user.id;
  const bId = b.res.json.user.id;
  await api('/api/me/photos', { method: 'POST', cookie: b.cookie, body: { image: PNG_1PX } });

  const oneWay = await api(`/api/likes/${bId}`, { method: 'POST', cookie: a.cookie });
  assert.equal(oneWay.json.matched, false);
  assert.equal(oneWay.json.conversation_id, null);
  const before = await api('/api/matches', { cookie: a.cookie });
  assert.equal(before.json.items.length, 0);
  const beforeB = await api('/api/matches', { cookie: b.cookie });
  assert.equal(beforeB.json.items.length, 0);

  const back = await api(`/api/likes/${aId}`, { method: 'POST', cookie: b.cookie });
  assert.equal(back.status, 200);
  assert.equal(back.json.matched, true);
  assert.ok(Number.isInteger(back.json.conversation_id) && back.json.conversation_id > 0);

  const again = await api(`/api/likes/${aId}`, { method: 'POST', cookie: b.cookie });
  assert.equal(again.status, 409);
  assert.equal(again.json.matched, true);
  assert.equal(again.json.conversation_id, back.json.conversation_id);
  const pair = [Math.min(aId, bId), Math.max(aId, bId)];
  assert.equal(Number(get('SELECT COUNT(*) AS n FROM matches WHERE user_a = ? AND user_b = ?', pair).n), 1);

  const listA = await api('/api/matches', { cookie: a.cookie });
  assert.equal(listA.status, 200);
  assert.equal(listA.json.count, 1);
  assert.equal(listA.json.items.length, 1);
  const entry = listA.json.items[0];
  assert.equal(entry.id, bId);
  assert.equal(entry.display_name, 'MatchBruno');
  assert.equal(entry.matched, true);
  assert.equal(typeof entry.matched_at, 'string');
  assert.equal(entry.conversation_id, back.json.conversation_id);
  assert.equal(entry.avatar, entry.photos[0]);
  assert.ok(entry.avatar, 'photo de profil attendue dans Mes Matchs');
  assert.equal(JSON.stringify(listA.json).includes('@exemple.fr'), false);
  assert.equal(JSON.stringify(listA.json).includes('password_hash'), false);
  assert.equal('birth_date' in entry, false);

  const listB = await api('/api/matches', { cookie: b.cookie });
  assert.equal(listB.json.items[0].id, aId);
  assert.equal(listB.json.items[0].display_name, 'MatchAlice');

  const me = await api('/api/me', { cookie: a.cookie });
  assert.equal(me.json.stats.matches, 1);

  const notifs = await api('/api/notifications', { cookie: a.cookie });
  const notifMatch = notifs.json.items.find((n) => n.type === 'match');
  assert.ok(notifMatch);
  assert.equal(notifMatch.link, `/messages/${back.json.conversation_id}`);
});

test('retrait d’un match : likes supprimés, conversation fermée, blocage depuis le match', async () => {
  const a = await register({ display_name: 'RetraitA' });
  const b = await register({ display_name: 'RetraitB' });
  const c = await register({ display_name: 'RetraitC' });
  const aId = a.res.json.user.id;
  const bId = b.res.json.user.id;

  await api(`/api/likes/${bId}`, { method: 'POST', cookie: a.cookie });
  const matched = await api(`/api/likes/${aId}`, { method: 'POST', cookie: b.cookie });
  const conversationId = matched.json.conversation_id;
  await api(`/api/conversations/${conversationId}/messages`, { method: 'POST', cookie: a.cookie, body: { body: 'Bonjour !' } });

  const removed = await api(`/api/matches/${bId}`, { method: 'DELETE', cookie: a.cookie });
  assert.equal(removed.status, 200);
  assert.equal(removed.json.matched, false);

  const listA = await api('/api/matches', { cookie: a.cookie });
  assert.equal(listA.json.items.length, 0);
  const listB = await api('/api/matches', { cookie: b.cookie });
  assert.equal(listB.json.items.length, 0);
  const threadsA = await api('/api/messages', { cookie: a.cookie });
  assert.equal(threadsA.json.items.length, 0);
  const threadsB = await api('/api/messages', { cookie: b.cookie });
  assert.equal(threadsB.json.items.length, 0);
  const closed = await api(`/api/conversations/${conversationId}/messages`, { cookie: a.cookie });
  assert.equal(closed.status, 404);
  const writeClosed = await api(`/api/conversations/${conversationId}/messages`, {
    method: 'POST',
    cookie: a.cookie,
    body: { body: 'Après retrait' },
  });
  assert.equal(writeClosed.status, 404);
  assert.equal(Number(get('SELECT COUNT(*) AS n FROM likes WHERE from_id = ? AND to_id = ?', [aId, bId]).n), 0);
  assert.equal(Number(get('SELECT COUNT(*) AS n FROM likes WHERE from_id = ? AND to_id = ?', [bId, aId]).n), 1);
  const me = await api('/api/me', { cookie: a.cookie });
  assert.equal(me.json.stats.matches, 0);

  // Un membre sans match ne peut pas retirer le match d'autrui ni un match inexistant.
  const notMine = await api(`/api/matches/${bId}`, { method: 'DELETE', cookie: c.cookie });
  assert.equal(notMine.status, 404);
  const self = await api(`/api/matches/${aId}`, { method: 'DELETE', cookie: a.cookie });
  assert.equal(self.status, 400);
  const bad = await api('/api/matches/abc', { method: 'DELETE', cookie: a.cookie });
  assert.equal(bad.status, 400);

  // Nouveau like réciproque : un nouveau match est créé et la conversation rouvre.
  const relike = await api(`/api/likes/${bId}`, { method: 'POST', cookie: a.cookie });
  assert.equal(relike.status, 200);
  assert.equal(relike.json.matched, true);
  assert.ok(Number.isInteger(relike.json.conversation_id));

  // Bloquer un membre depuis un match coupe le match et la messagerie des deux côtés.
  const blocked = await api(`/api/blocks/${aId}`, { method: 'POST', cookie: b.cookie, body: {} });
  assert.equal(blocked.status, 200);
  const afterBlockA = await api('/api/matches', { cookie: a.cookie });
  assert.equal(afterBlockA.json.items.length, 0);
  const afterBlockB = await api('/api/matches', { cookie: b.cookie });
  assert.equal(afterBlockB.json.items.length, 0);
  const pair = [Math.min(aId, bId), Math.max(aId, bId)];
  assert.equal(Number(get('SELECT COUNT(*) AS n FROM matches WHERE user_a = ? AND user_b = ?', pair).n), 0);
  const deckB = await api('/api/deck', { cookie: b.cookie });
  assert.equal(deckB.json.items.some((m) => m.id === aId), false);

  // Signaler un membre reste possible avec un motif valide.
  const d = await register({ display_name: 'Signalé' });
  await api(`/api/likes/${d.res.json.user.id}`, { method: 'POST', cookie: c.cookie });
  await api(`/api/likes/${c.res.json.user.id}`, { method: 'POST', cookie: d.cookie });
  const report = await api('/api/reports', {
    method: 'POST',
    cookie: c.cookie,
    body: { target_id: d.res.json.user.id, reason: 'Harcèlement ou insultes', details: 'Messages insistants.' },
  });
  assert.equal(report.status, 201);
  const row = get('SELECT * FROM reports WHERE reporter_id = ? AND target_id = ?', [c.res.json.user.id, d.res.json.user.id]);
  assert.equal(row.reason, 'Harcèlement ou insultes');
});

test('confidentialité : deck, passes et matchs réservés aux membres connectés', async () => {
  const { cookie } = await register({ display_name: 'AuthCheck' });
  const checks = [
    ['GET', '/api/deck'],
    ['GET', '/api/matches'],
    ['POST', '/api/passes/1'],
    ['DELETE', '/api/passes/1'],
    ['DELETE', '/api/passes'],
    ['DELETE', '/api/matches/1'],
    ['POST', '/api/likes/1'],
    ['DELETE', '/api/likes/1'],
    ['POST', '/api/blocks/1'],
    ['POST', '/api/reports'],
  ];
  for (const [method, pathname] of checks) {
    const res = await api(pathname, { method, body: method === 'GET' || method === 'DELETE' ? undefined : {} });
    assert.equal(res.status, 401, `${method} ${pathname} doit exiger une session`);
  }
  // Avec session, aucun e-mail d'un autre membre ne fuit dans le deck ou les matchs.
  const deck = await api('/api/deck', { cookie });
  assert.equal(deck.status, 200);
  assert.equal(JSON.stringify(deck.json).includes('@exemple.fr'), false);
  const matches = await api('/api/matches', { cookie });
  assert.equal(matches.status, 200);
  assert.equal(JSON.stringify(matches.json).includes('@exemple.fr'), false);
});

test('messagerie : photo et pseudonyme, dates, non lus, confidentialité stricte et suppression de sa liste', async () => {
  const a = await register({ display_name: 'MsgAlice' });
  const b = await register({ display_name: 'MsgBruno' });
  const intruder = await register({ display_name: 'MsgIntrus' });
  const aId = a.res.json.user.id;
  const bId = b.res.json.user.id;
  await api('/api/me/photos', { method: 'POST', cookie: a.cookie, body: { image: PNG_1PX } });

  // Sans match réciproque, aucune conversation n'existe.
  await api(`/api/likes/${bId}`, { method: 'POST', cookie: a.cookie });
  const threadsAOneWay = await api('/api/messages', { cookie: a.cookie });
  assert.equal(threadsAOneWay.json.items.length, 0);
  const noConv = await api('/api/conversations/999999/messages', { cookie: a.cookie });
  assert.equal(noConv.status, 404);

  const matched = await api(`/api/likes/${aId}`, { method: 'POST', cookie: b.cookie });
  assert.equal(matched.json.matched, true);
  const convId = matched.json.conversation_id;

  const first = await api(`/api/conversations/${convId}/messages`, {
    method: 'POST',
    cookie: a.cookie,
    body: { body: 'Bonjour Bruno' },
  });
  assert.equal(first.status, 201);
  assert.equal(first.json.from_me, true);
  assert.ok(!Number.isNaN(Date.parse(first.json.created_at)), 'date ISO attendue à la création');
  const second = await api(`/api/conversations/${convId}/messages`, {
    method: 'POST',
    cookie: b.cookie,
    body: { body: 'Salut Alice' },
  });
  assert.equal(second.status, 201);
  assert.equal(second.json.from_me, true);

  // Liste de Bruno : non lu, photo + pseudonyme du correspondant, aperçu daté.
  const threadsB = await api('/api/messages', { cookie: b.cookie });
  const threadB = threadsB.json.items.find((t) => t.id === convId);
  assert.ok(threadB, 'conversation attendue dans la liste de Bruno');
  assert.equal(threadB.unread, 1);
  assert.equal(threadB.member.display_name, 'MsgAlice');
  assert.ok(threadB.member.avatar, 'photo de profil attendue dans la conversation');
  // Le dernier message est la réponse de Bruno ; le message d'Alice reste non lu.
  assert.equal(threadB.last_message.body, 'Salut Alice');
  assert.equal(threadB.last_message.from_me, true);
  assert.ok(!Number.isNaN(Date.parse(threadB.last_message.created_at)));
  assert.equal(JSON.stringify(threadsB.json).includes('@exemple.fr'), false);
  const meB = await api('/api/me', { cookie: b.cookie });
  assert.equal(meB.json.stats.unread_messages, 1);

  // Un tiers ne peut ni lire, ni écrire, ni supprimer ; un visiteur non connecté est refusé.
  const readByIntruder = await api(`/api/conversations/${convId}/messages`, { cookie: intruder.cookie });
  assert.equal(readByIntruder.status, 404);
  const writeByIntruder = await api(`/api/conversations/${convId}/messages`, {
    method: 'POST',
    cookie: intruder.cookie,
    body: { body: 'Intrusion' },
  });
  assert.equal(writeByIntruder.status, 404);
  const listIntruder = await api('/api/messages', { cookie: intruder.cookie });
  assert.equal(listIntruder.json.items.length, 0);
  const anonRead = await api(`/api/conversations/${convId}/messages`);
  assert.equal(anonRead.status, 401);
  const anonList = await api('/api/messages');
  assert.equal(anonList.status, 401);
  const anonDelete = await api(`/api/conversations/${convId}`, { method: 'DELETE' });
  assert.equal(anonDelete.status, 401);
  const anonWrite = await api(`/api/conversations/${convId}/messages`, { method: 'POST', body: { body: 'x' } });
  assert.equal(anonWrite.status, 401);

  // Ouverture par Bruno : premier message non lu signalé, messages datés, puis marqués comme lus.
  const opened = await api(`/api/conversations/${convId}/messages`, { cookie: b.cookie });
  assert.equal(opened.status, 200);
  assert.equal(opened.json.first_unread_id, first.json.id);
  assert.equal(opened.json.items.length, 2);
  assert.equal(opened.json.items.every((m) => !Number.isNaN(Date.parse(m.created_at))), true);
  assert.equal(opened.json.items[0].from_me, false);
  assert.equal(opened.json.member.display_name, 'MsgAlice');
  assert.ok(opened.json.member.avatar);
  assert.equal(JSON.stringify(opened.json).includes('@exemple.fr'), false);
  assert.equal(JSON.stringify(opened.json).includes('password_hash'), false);

  const threadsBAfter = await api('/api/messages', { cookie: b.cookie });
  assert.equal(threadsBAfter.json.items.find((t) => t.id === convId).unread, 0);
  const meBAfter = await api('/api/me', { cookie: b.cookie });
  assert.equal(meBAfter.json.stats.unread_messages, 0);

  // Suppression par Bruno de sa propre liste : masquée pour lui, conservée pour Alice.
  const hidden = await api(`/api/conversations/${convId}`, { method: 'DELETE', cookie: b.cookie });
  assert.equal(hidden.status, 200);
  assert.equal(hidden.json.hidden, true);
  const listB = await api('/api/messages', { cookie: b.cookie });
  assert.equal(listB.json.items.some((t) => t.id === convId), false);
  const listA = await api('/api/messages', { cookie: a.cookie });
  assert.equal(listA.json.items.some((t) => t.id === convId), true);
  const stillReadableA = await api(`/api/conversations/${convId}/messages`, { cookie: a.cookie });
  assert.equal(stillReadableA.status, 200);
  assert.equal(stillReadableA.json.items.length, 2);
  const intruderDelete = await api(`/api/conversations/${convId}`, { method: 'DELETE', cookie: intruder.cookie });
  assert.equal(intruderDelete.status, 404);

  // Un nouveau message d'Alice fait réapparaître la conversation chez Bruno avec un non lu.
  const again = await api(`/api/conversations/${convId}/messages`, {
    method: 'POST',
    cookie: a.cookie,
    body: { body: 'Tu es toujours là ?' },
  });
  assert.equal(again.status, 201);
  const listB2 = await api('/api/messages', { cookie: b.cookie });
  const back = listB2.json.items.find((t) => t.id === convId);
  assert.ok(back, 'la conversation doit réapparaître après un nouveau message');
  assert.equal(back.unread, 1);
  assert.equal(back.last_message.body, 'Tu es toujours là ?');
  const meB2 = await api('/api/me', { cookie: b.cookie });
  assert.equal(meB2.json.stats.unread_messages, 1);
  const notifsB = await api('/api/notifications', { cookie: b.cookie });
  assert.equal(notifsB.json.items.some((n) => n.type === 'message'), true);
});

test('messagerie : signaler ou bloquer un membre depuis une conversation', async () => {
  const a = await register({ display_name: 'ModAlice' });
  const b = await register({ display_name: 'ModBruno' });
  const aId = a.res.json.user.id;
  const bId = b.res.json.user.id;
  await api(`/api/likes/${bId}`, { method: 'POST', cookie: a.cookie });
  const matched = await api(`/api/likes/${aId}`, { method: 'POST', cookie: b.cookie });
  const convId = matched.json.conversation_id;
  await api(`/api/conversations/${convId}/messages`, { method: 'POST', cookie: a.cookie, body: { body: 'Message déplacé' } });
  await api(`/api/conversations/${convId}/messages`, { method: 'POST', cookie: b.cookie, body: { body: 'Réponse' } });

  // Signalement depuis la conversation, avec motif et détails.
  const report = await api('/api/reports', {
    method: 'POST',
    cookie: b.cookie,
    body: { target_id: aId, reason: 'Harcèlement ou insultes', details: 'Depuis la messagerie.' },
  });
  assert.equal(report.status, 201);
  const row = get('SELECT * FROM reports WHERE reporter_id = ? AND target_id = ?', [bId, aId]);
  assert.equal(row.reason, 'Harcèlement ou insultes');
  assert.equal(row.details, 'Depuis la messagerie.');
  // Signaler ne coupe pas la conversation.
  const stillOpen = await api(`/api/conversations/${convId}/messages`, { cookie: b.cookie });
  assert.equal(stillOpen.status, 200);

  // Blocage depuis la conversation : le match et la conversation sont supprimés.
  const blocked = await api(`/api/blocks/${aId}`, { method: 'POST', cookie: b.cookie, body: {} });
  assert.equal(blocked.status, 200);
  const afterA = await api(`/api/conversations/${convId}/messages`, { cookie: a.cookie });
  assert.equal(afterA.status, 404);
  const afterB = await api(`/api/conversations/${convId}/messages`, { cookie: b.cookie });
  assert.equal(afterB.status, 404);
  const writeAfter = await api(`/api/conversations/${convId}/messages`, {
    method: 'POST',
    cookie: a.cookie,
    body: { body: 'Encore un message' },
  });
  assert.equal(writeAfter.status, 404);
  const listA = await api('/api/messages', { cookie: a.cookie });
  assert.equal(listA.json.items.length, 0);
  const listB = await api('/api/messages', { cookie: b.cookie });
  assert.equal(listB.json.items.length, 0);
  const meA = await api('/api/me', { cookie: a.cookie });
  assert.equal(meA.json.stats.unread_messages, 0);
});

test('centre de notifications : like selon abonnement, match, message, compteur et lecture', async () => {
  const a = await register();
  const b = await register();
  const c = await register();
  const cId = c.res.json.user.id;

  // Un like reçu prévient le membre, sans révéler l'auteur tant qu'il n'est pas Premium.
  const like = await api(`/api/likes/${cId}`, { method: 'POST', cookie: a.cookie });
  assert.equal(like.status, 200);

  assert.equal((await api('/api/notifications')).status, 401);
  assert.equal((await api('/api/notifications/read', { method: 'POST', body: {} })).status, 401);
  assert.equal((await api('/api/notifications', { method: 'DELETE' })).status, 401);

  const freeC = await api('/api/notifications', { cookie: c.cookie });
  assert.equal(freeC.status, 200);
  assert.equal(freeC.json.premium, false);
  const lockedLike = freeC.json.items.find((n) => n.type === 'like');
  assert.ok(lockedLike);
  assert.equal(lockedLike.locked, true);
  assert.equal(lockedLike.actor, null);
  assert.equal(lockedLike.link, '/premium');
  assert.equal(lockedLike.body.includes(a.payload.display_name), false);
  assert.equal(lockedLike.body.includes(a.payload.email), false);
  const cMe = await api('/api/me', { cookie: c.cookie });
  assert.equal(cMe.json.stats.unread_notifications, freeC.json.unread);
  assert.ok(freeC.json.unread >= 1);

  // Une fois Premium, le like devient nominatif (pseudonyme, photo, lien vers le profil).
  grantPremium(c.res.json.user.id);
  const premC = await api('/api/notifications', { cookie: c.cookie });
  assert.equal(premC.json.premium, true);
  const namedLike = premC.json.items.find((n) => n.type === 'like');
  assert.equal(namedLike.locked, false);
  assert.equal(namedLike.actor.id, a.res.json.user.id);
  assert.equal(namedLike.actor.display_name, a.payload.display_name);
  assert.equal(namedLike.link, `/membres/${a.res.json.user.id}`);

  // Like réciproque entre deux membres gratuits : chacun reçoit une notification de Match.
  await api(`/api/likes/${b.res.json.user.id}`, { method: 'POST', cookie: a.cookie });
  const second = await api(`/api/likes/${a.res.json.user.id}`, { method: 'POST', cookie: b.cookie });
  assert.equal(second.json.matched, true);
  const convId = second.json.conversation_id;
  assert.ok(convId);

  const notifsA = await api('/api/notifications', { cookie: a.cookie });
  const matchA = notifsA.json.items.find((n) => n.type === 'match');
  assert.ok(matchA);
  assert.equal(matchA.actor.id, b.res.json.user.id);
  assert.equal(matchA.actor.avatar !== undefined, true);
  assert.equal(matchA.body.includes(b.payload.display_name), true);
  assert.equal(matchA.link, `/messages/${convId}`);
  assert.equal(matchA.read, false);

  const notifsB = await api('/api/notifications', { cookie: b.cookie });
  const matchB = notifsB.json.items.find((n) => n.type === 'match' && n.actor.id === a.res.json.user.id);
  assert.ok(matchB);
  assert.equal(matchB.link, `/messages/${convId}`);

  // Nouveau message : notification pour le destinataire, compteur +1, pas de doublon avant lecture.
  const beforeB = await api('/api/notifications', { cookie: b.cookie });
  const beforeUnread = beforeB.json.unread;
  const m1 = await api(`/api/conversations/${convId}/messages`, { method: 'POST', cookie: a.cookie, body: { body: 'Premier message' } });
  assert.equal(m1.status, 201);
  const afterB1 = await api('/api/notifications', { cookie: b.cookie });
  const msgNotif = afterB1.json.items.find((n) => n.type === 'message');
  assert.ok(msgNotif);
  assert.equal(msgNotif.actor.id, a.res.json.user.id);
  assert.equal(msgNotif.link, `/messages/${convId}`);
  assert.equal(afterB1.json.unread, beforeUnread + 1);

  await api(`/api/conversations/${convId}/messages`, { method: 'POST', cookie: a.cookie, body: { body: 'Deuxième message' } });
  const afterB2 = await api('/api/notifications', { cookie: b.cookie });
  assert.equal(afterB2.json.items.filter((n) => n.type === 'message').length, 1);
  assert.equal(afterB2.json.unread, afterB1.json.unread);

  // Marquer une notification comme lue : une ligne marquée et compteur moins un.
  const marked = await api('/api/notifications/read', { method: 'POST', cookie: b.cookie, body: { id: msgNotif.id } });
  assert.equal(marked.status, 200);
  assert.equal(marked.json.unread, afterB1.json.unread - 1);
  const afterRead = await api('/api/notifications', { cookie: b.cookie });
  assert.equal(afterRead.json.items.find((n) => n.id === msgNotif.id).read, true);
  assert.equal(afterRead.json.items.find((n) => n.id === msgNotif.id).link, `/messages/${convId}`);

  // Tout marquer comme lu : compteur à zéro côté page et côté /api/me.
  const allRead = await api('/api/notifications/read', { method: 'POST', cookie: b.cookie, body: {} });
  assert.equal(allRead.json.unread, 0);
  const meB = await api('/api/me', { cookie: b.cookie });
  assert.equal(meB.json.stats.unread_notifications, 0);
  const zeroList = await api('/api/notifications', { cookie: b.cookie });
  assert.equal(zeroList.json.items.every((n) => n.read), true);

  // Un membre ne peut ni lire ni supprimer les notifications d'un autre.
  const notifCId = namedLike.id;
  const cross = await api(`/api/notifications/${notifCId}`, { method: 'DELETE', cookie: a.cookie });
  assert.equal(cross.status, 200);
  assert.equal(cross.json.deleted, 0);
  await api('/api/notifications/read', { method: 'POST', cookie: a.cookie, body: { id: notifCId } });
  const stillC = await api('/api/notifications', { cookie: c.cookie });
  const keptC = stillC.json.items.find((n) => n.id === notifCId);
  assert.ok(keptC);

  // Suppression unitaire par le propriétaire.
  const own = await api(`/api/notifications/${notifCId}`, { method: 'DELETE', cookie: c.cookie });
  assert.equal(own.json.deleted, 1);
  const afterDelC = await api('/api/notifications', { cookie: c.cookie });
  assert.equal(afterDelC.json.items.some((n) => n.id === notifCId), false);

  // Suppression de toutes ses notifications : la conversation n'est pas touchée.
  const clearB = await api('/api/notifications', { method: 'DELETE', cookie: b.cookie });
  assert.equal(clearB.status, 200);
  assert.equal(clearB.json.unread, 0);
  const emptyB = await api('/api/notifications', { cookie: b.cookie });
  assert.equal(emptyB.json.items.length, 0);
  assert.equal((await api(`/api/conversations/${convId}/messages`, { cookie: b.cookie })).status, 200);
});

test('notifications : confidentialité des données privées et nettoyage au blocage', async () => {
  const a = await register();
  const b = await register();
  const aId = a.res.json.user.id;
  const bId = b.res.json.user.id;

  await api(`/api/likes/${bId}`, { method: 'POST', cookie: a.cookie });
  await api(`/api/likes/${aId}`, { method: 'POST', cookie: b.cookie });
  const threads = await api('/api/messages', { cookie: a.cookie });
  const convId = threads.json.items[0].id;
  await api(`/api/conversations/${convId}/messages`, { method: 'POST', cookie: a.cookie, body: { body: 'Coucou' } });

  const beforeB = await api('/api/notifications', { cookie: b.cookie });
  assert.equal(beforeB.json.items.some((n) => n.type === 'message'), true);
  assert.equal(beforeB.json.items.some((n) => n.type === 'match'), true);
  // Aucune notification ne révèle l'adresse e-mail ou le mot de passe de l'autre membre.
  assert.equal(beforeB.json.items.some((n) => n.body.includes(a.payload.email)), false);
  assert.equal(beforeB.json.items.some((n) => n.body.includes(a.payload.password)), false);
  assert.equal(JSON.stringify(beforeB.json).includes('password_hash'), false);

  // Bloquer un membre retire ses alertes (like, match, message) de la liste et du compteur.
  const blocked = await api(`/api/blocks/${aId}`, { method: 'POST', cookie: b.cookie, body: {} });
  assert.equal(blocked.status, 200);
  const afterB = await api('/api/notifications', { cookie: b.cookie });
  assert.equal(afterB.json.items.some((n) => n.actor && n.actor.id === aId), false);
  assert.equal(afterB.json.items.some((n) => ['like', 'match', 'message'].includes(n.type)), false);
  const meB = await api('/api/me', { cookie: b.cookie });
  assert.equal(meB.json.stats.unread_notifications, afterB.json.unread);

  // Un membre bloqué n'est pas notifié des likes qu'il ne peut plus recevoir, et un tiers ne voit rien.
  const c = await register();
  const cNotifs = await api('/api/notifications', { cookie: c.cookie });
  assert.equal(cNotifs.json.items.length, 1);
  assert.equal(cNotifs.json.items[0].type, 'system');
  assert.equal(cNotifs.json.items.some((n) => n.actor_id !== undefined), false);
});
