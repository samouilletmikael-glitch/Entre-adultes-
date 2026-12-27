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
const { get } = await import('../db.js');

const PNG_1PX =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

let server;
let baseUrl;

before(async () => {
  const app = createApp();
  server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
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

  const activation = await api('/api/premium/activate', { method: 'POST', cookie: viewer.cookie });
  assert.equal(activation.status, 200);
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

  await api('/api/premium/activate', { method: 'POST', cookie: me.cookie });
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

test('Premium : 9,99 €/mois, activation de démonstration sans paiement, résiliation', async () => {
  const { cookie } = await register();
  const info = await api('/api/premium', { cookie });
  assert.equal(info.status, 200);
  assert.equal(info.json.price_cents, 999);
  assert.equal(info.json.price_label, '9,99 €');
  assert.equal(info.json.period, 'mois');
  assert.equal(info.json.active, false);
  assert.equal(info.json.payment_configured, false);

  const activated = await api('/api/premium/activate', { method: 'POST', cookie });
  assert.equal(activated.status, 200);
  assert.equal(activated.json.premium.active, true);
  assert.equal(activated.json.limits.favorites_limit, null);
  const days = (new Date(activated.json.premium.until).getTime() - Date.now()) / 86400000;
  assert.ok(days > 29 && days < 31, `durée Premium inattendue : ${days}`);

  const received = await api('/api/likes/received', { cookie });
  assert.equal(received.json.premium, true);

  const cancelled = await api('/api/premium/cancel', { method: 'POST', cookie });
  assert.equal(cancelled.status, 200);
  assert.equal(cancelled.json.premium.active, false);
  assert.equal(cancelled.json.limits.favorites_limit, 10);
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
