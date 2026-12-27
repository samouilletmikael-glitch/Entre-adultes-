import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../App.jsx';
import { Shell, PageHead, BellButton } from '../Shell.jsx';
import {
  Alert,
  Avatar,
  Empty,
  GENDER_LABELS,
  LOOKING_LABELS,
  Modal,
  PREFS,
  PremiumBadge,
  RELATION_LABELS,
  Spinner,
  formatDate,
} from '../ui.jsx';
import {
  IconBlock,
  IconCamera,
  IconCrown,
  IconLock,
  IconLogout,
  IconPlus,
  IconShield,
  IconX,
} from '../icons.jsx';

const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
const MAX_PHOTOS = 6;

function readAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Lecture du fichier impossible.'));
    reader.readAsDataURL(file);
  });
}

export default function Account() {
  const navigate = useNavigate();
  const { me, setMe, refresh, logout } = useAuth();
  const fileRef = useRef(null);
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [blocked, setBlocked] = useState(null);
  const [blocksLoading, setBlocksLoading] = useState(true);
  const [blocksError, setBlocksError] = useState('');
  const [unblockBusy, setUnblockBusy] = useState(null);

  useEffect(() => {
    if (!me?.user || form) return;
    setForm({
      display_name: me.user.display_name || '',
      city: me.user.city || '',
      bio: me.user.bio || '',
      gender: me.user.gender || 'femme',
      looking_for: me.user.looking_for || 'homme',
      relation_type: me.user.relation_type || 'rencontre',
      prefs: Array.isArray(me.user.prefs) ? me.user.prefs : [],
    });
  }, [me, form]);

  useEffect(() => {
    let alive = true;
    api('/api/blocks')
      .then((res) => {
        if (!alive) return;
        setBlocked(res.items || []);
        setBlocksError('');
      })
      .catch((err) => {
        if (alive) setBlocksError(err.message || 'Liste des membres bloqués indisponible.');
      })
      .finally(() => {
        if (alive) setBlocksLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  const set = (key, value) => setForm((prev) => ({ ...prev, [key]: value }));
  const togglePref = (pref) =>
    setForm((prev) => ({
      ...prev,
      prefs: prev.prefs.includes(pref) ? prev.prefs.filter((p) => p !== pref) : [...prev.prefs, pref],
    }));

  async function saveProfile(event) {
    event.preventDefault();
    setError('');
    setNotice('');
    setSaving(true);
    try {
      const data = await api('/api/me', { method: 'PUT', body: form });
      setMe(data);
      setNotice('Votre profil a été mis à jour.');
    } catch (err) {
      setError(err.message || 'Enregistrement impossible.');
    } finally {
      setSaving(false);
    }
  }

  async function onPickPhoto(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setError('');
    setNotice('');
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      return setError('Format d’image non accepté (JPEG, PNG ou WebP).');
    }
    if (file.size > MAX_PHOTO_BYTES) {
      return setError('Image trop lourde (2 Mo maximum).');
    }
    setUploading(true);
    try {
      const image = await readAsDataUrl(file);
      const data = await api('/api/me/photos', { method: 'POST', body: { image } });
      setMe(data);
      setNotice('Photo ajoutée à votre profil.');
    } catch (err) {
      setError(err.message || 'Ajout de la photo impossible.');
    } finally {
      setUploading(false);
    }
  }

  async function removePhoto(photo) {
    setError('');
    setNotice('');
    try {
      const data = await api(`/api/me/photos/${photo.id}`, { method: 'DELETE' });
      setMe(data);
      setNotice('Photo supprimée.');
    } catch (err) {
      setError(err.message || 'Suppression impossible.');
    }
  }

  async function unblock(member) {
    setUnblockBusy(member.id);
    setBlocksError('');
    try {
      await api(`/api/blocks/${member.id}`, { method: 'DELETE' });
      setBlocked((list) => (list || []).filter((it) => it.id !== member.id));
      refresh();
    } catch (err) {
      setBlocksError(err.message || 'Déblocage impossible.');
    } finally {
      setUnblockBusy(null);
    }
  }

  async function handleLogout() {
    await logout();
    navigate('/', { replace: true });
  }

  const user = me.user;
  const photos = user.photos || [];
  const premiumActive = Boolean(me.premium?.active);
  const stats = me.stats || {};

  return (
    <Shell stats={me.stats} user={me.user}>
      <div className="page">
        <PageHead
          title="Mon profil"
          subtitle="Gérez vos informations, vos photos et votre confidentialité."
          right={<BellButton unread={stats.unread_notifications} />}
        />

        {error ? <Alert kind="error">{error}</Alert> : null}
        {notice ? <Alert kind="success">{notice}</Alert> : null}

        <section className="card card-pad account-head">
          <Avatar src={user.avatar} name={user.display_name} size={76} ring />
          <div className="grow">
            <h2 className="row-between">
              <span>{user.display_name}</span>
              {premiumActive ? <PremiumBadge /> : null}
            </h2>
            <p className="sub">
              {user.age} ans · {user.city}
            </p>
            <p className="sub">Membre depuis {formatDate(user.created_at)}</p>
          </div>
        </section>

        <div className="stat-grid" style={{ marginTop: 14 }}>
          <Link to="/likes" className="stat">
            <strong>{stats.likes_received ?? 0}</strong>
            <span>Likes reçus</span>
          </Link>
          <div className="stat">
            <strong>{stats.matches ?? 0}</strong>
            <span>Matchs</span>
          </div>
          <Link to="/favoris" className="stat">
            <strong>{stats.favorites ?? 0}</strong>
            <span>Favoris</span>
          </Link>
          <Link to="/messages" className="stat">
            <strong>{stats.unread_messages ?? 0}</strong>
            <span>Messages non lus</span>
          </Link>
        </div>

        <h3 className="form-section">
          <IconCamera size={16} /> Photos ({photos.length}/{MAX_PHOTOS})
        </h3>
        <div className="photo-grid">
          {photos.map((photo) => (
            <div className="photo-tile" key={photo.id}>
              <img src={photo.url} alt={`Photo de ${user.display_name}`} loading="lazy" />
              <button
                type="button"
                className="remove"
                aria-label="Supprimer cette photo"
                onClick={() => removePhoto(photo)}
              >
                <IconX size={14} />
              </button>
            </div>
          ))}
          {photos.length < MAX_PHOTOS ? (
            <button
              type="button"
              className="photo-add"
              onClick={() => fileRef.current?.click()}
              disabled={uploading}
              aria-label="Ajouter une photo"
            >
              {uploading ? (
                <span>Envoi…</span>
              ) : (
                <>
                  <IconPlus size={22} />
                  <span>Ajouter</span>
                </>
              )}
            </button>
          ) : null}
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          hidden
          onChange={onPickPhoto}
        />
        <p className="sub" style={{ marginTop: 8 }}>
          JPEG, PNG ou WebP — 2 Mo maximum par photo. Vos photos ne sont visibles que par les membres connectés.
        </p>

        <h3 className="form-section">Mes préférences</h3>
        {!premiumActive ? (
          <div className="premium-lock" style={{ marginBottom: 12 }}>
            <span>
              <IconLock size={16} /> Les filtres avancés et les favoris illimités sont réservés aux membres Premium.
            </span>
            <Link className="btn small gold" to="/premium">
              Premium
            </Link>
          </div>
        ) : null}
        {form ? (
          <form onSubmit={saveProfile} noValidate>
            <div className="row">
              <div className="field">
                <label htmlFor="acc-name">Prénom ou pseudo</label>
                <input
                  id="acc-name"
                  className="input"
                  required
                  minLength={2}
                  maxLength={40}
                  value={form.display_name}
                  onChange={(e) => set('display_name', e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="acc-city">Ville</label>
                <input
                  id="acc-city"
                  className="input"
                  required
                  minLength={2}
                  maxLength={60}
                  value={form.city}
                  onChange={(e) => set('city', e.target.value)}
                />
              </div>
            </div>
            <div className="field">
              <label htmlFor="acc-bio">Présentation</label>
              <textarea
                id="acc-bio"
                className="textarea"
                maxLength={600}
                value={form.bio}
                onChange={(e) => set('bio', e.target.value)}
                placeholder="Quelques mots sur vous, ce que vous aimez, ce que vous recherchez…"
              />
              <span className="sub">{form.bio.length}/600 caractères</span>
            </div>
            <div className="row">
              <div className="field">
                <label htmlFor="acc-gender">Je suis</label>
                <select id="acc-gender" className="select" value={form.gender} onChange={(e) => set('gender', e.target.value)}>
                  {Object.entries(GENDER_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="acc-looking">Je recherche</label>
                <select
                  id="acc-looking"
                  className="select"
                  value={form.looking_for}
                  onChange={(e) => set('looking_for', e.target.value)}
                >
                  {Object.entries(LOOKING_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="field">
              <label htmlFor="acc-relation">Type de rencontre</label>
              <select
                id="acc-relation"
                className="select"
                value={form.relation_type}
                onChange={(e) => set('relation_type', e.target.value)}
              >
                {Object.entries(RELATION_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <span className="label">Centres d’intérêt</span>
              <div className="chips" role="group" aria-label="Centres d’intérêt">
                {PREFS.map((pref) => (
                  <button
                    type="button"
                    key={pref}
                    className={`chip${form.prefs.includes(pref) ? ' active' : ''}`}
                    onClick={() => togglePref(pref)}
                    aria-pressed={form.prefs.includes(pref)}
                  >
                    {pref}
                  </button>
                ))}
              </div>
            </div>
            <button className="btn block" type="submit" disabled={saving} style={{ marginTop: 16 }}>
              {saving ? 'Enregistrement…' : 'Enregistrer les modifications'}
            </button>
          </form>
        ) : (
          <Spinner label="Chargement de votre profil…" />
        )}

        <h3 className="form-section">
          <IconCrown size={16} /> Abonnement
        </h3>
        <div className="card card-pad row-between">
          <div>
            <strong>{premiumActive ? 'Espace Premium actif' : 'Offre gratuite'}</strong>
            <p className="sub">
              {premiumActive
                ? `9,99 € / mois — ${me.premium?.until ? `actif jusqu’au ${formatDate(me.premium.until)}` : 'sans engagement'}. Renouvellement et résiliation gérés depuis la page Premium.`
                : 'Passez à Premium (9,99 € / mois) pour les likes illimités, voir qui vous a liké, les filtres avancés, les boosts et une expérience sans publicité.'}
            </p>
          </div>
          <Link className={`btn small${premiumActive ? ' ghost' : ' gold'}`} to="/premium">
            {premiumActive ? 'Gérer' : 'Découvrir'}
          </Link>
        </div>

        <h3 className="form-section">
          <IconBlock size={16} /> Membres bloqués
        </h3>
        {blocksError ? <Alert kind="error">{blocksError}</Alert> : null}
        {blocksLoading ? <Spinner label="Chargement des membres bloqués…" /> : null}
        {!blocksLoading && blocked && blocked.length === 0 ? (
          <p className="sub">Vous n’avez bloqué aucun membre.</p>
        ) : null}
        {(blocked || []).map((member) => (
          <div className="person-row" key={member.id}>
            <Avatar src={member.avatar} name={member.display_name} size={44} />
            <div className="grow">
              <strong>{member.display_name}</strong>
              <span className="sub">{member.city}</span>
            </div>
            <button
              type="button"
              className="btn small ghost"
              onClick={() => unblock(member)}
              disabled={unblockBusy === member.id}
            >
              {unblockBusy === member.id ? 'Déblocage…' : 'Débloquer'}
            </button>
          </div>
        ))}
        <p className="sub" style={{ marginTop: 6 }}>
          Un membre bloqué ne peut plus apparaître dans votre recherche, vous liker ni vous écrire.
        </p>

        <h3 className="form-section">
          <IconShield size={16} /> Confidentialité et compte
        </h3>
        <div className="card" style={{ overflow: 'hidden' }}>
          <div className="list-link">
            <IconLock size={20} />
            <span className="grow">
              <strong>Sécurité de vos données</strong>
              <span className="sub">
                Mot de passe haché (scrypt), session par cookie sécurisé, signalements conservés pour la modération.
              </span>
            </span>
          </div>
          <Link className="list-link" to="/notifications">
            <span aria-hidden="true">🔔</span>
            <span className="grow">
              <strong>Notifications</strong>
              <span className="sub">{stats.unread_notifications ? `${stats.unread_notifications} non lues` : 'À jour'}</span>
            </span>
          </Link>
          <button type="button" className="list-link" onClick={handleLogout}>
            <IconLogout size={20} />
            <span className="grow">
              <strong>Se déconnecter</strong>
              <span className="sub">Fermer la session sur cet appareil</span>
            </span>
          </button>
        </div>

        <p className="auth-switch" style={{ marginTop: 18 }}>
          <Link to="/decouvrir">Retour à la découverte</Link>
        </p>
      </div>
    </Shell>
  );
}
