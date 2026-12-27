import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../App.jsx';
import { Alert } from '../ui.jsx';
import { GENDER_LABELS, LOOKING_LABELS, RELATION_LABELS } from '../ui.jsx';

const PREFS = ['Sorties', 'Sport', 'Voyages', 'Culture', 'Cuisine', 'Nature', 'Musique', 'Animaux', 'Bien-être', 'Jeux'];

function ageOf(birthDate) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) return null;
  const birth = new Date(`${birthDate}T00:00:00Z`);
  if (Number.isNaN(birth.getTime())) return null;
  const now = new Date();
  let age = now.getUTCFullYear() - birth.getUTCFullYear();
  const md = now.getUTCMonth() - birth.getUTCMonth();
  if (md < 0 || (md === 0 && now.getUTCDate() < birth.getUTCDate())) age -= 1;
  return age;
}

export default function Register() {
  const { me, loading, setMe } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({
    email: '',
    password: '',
    confirm: '',
    display_name: '',
    birth_date: '',
    gender: 'femme',
    looking_for: 'homme',
    relation_type: 'rencontre',
    city: '',
    bio: '',
    prefs: [] as unknown as string[],
    adult: false,
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (!loading && me) return <Navigate to="/decouvrir" replace />;

  const set = (key, value) => setForm((prev) => ({ ...prev, [key]: value }));
  const togglePref = (pref) =>
    setForm((prev) => ({
      ...prev,
      prefs: prev.prefs.includes(pref) ? prev.prefs.filter((p) => p !== pref) : [...prev.prefs, pref],
    }));

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    const age = ageOf(form.birth_date);
    if (age === null) return setError('Indiquez une date de naissance valide.');
    if (age < 18) return setError('Entre adultes est strictement réservé aux personnes de 18 ans et plus.');
    if (!form.adult) return setError('Vous devez confirmer avoir 18 ans ou plus pour vous inscrire.');
    if (form.password !== form.confirm) return setError('Les deux mots de passe ne sont pas identiques.');
    setBusy(true);
    try {
      const data = await api('/api/auth/register', {
        method: 'POST',
        body: {
          email: form.email,
          password: form.password,
          display_name: form.display_name,
          birth_date: form.birth_date,
          gender: form.gender,
          looking_for: form.looking_for,
          relation_type: form.relation_type,
          city: form.city,
          bio: form.bio,
          prefs: form.prefs,
          adult_confirmed: form.adult,
        },
      });
      setMe(data);
      navigate('/decouvrir', { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-top">
        <Link className="brand" to="/">
          <span className="brand-mark">EA</span>
          <span>Entre adultes</span>
        </Link>
        <span className="badge badge-blush">18+</span>
      </div>

      <div className="auth-hero">
        <h1>Créer un compte</h1>
        <p>Rejoignez une communauté d’adultes célibataires exigeants. L’inscription est gratuite.</p>
      </div>

      <form onSubmit={submit} noValidate>
        <Alert kind="error">{error}</Alert>

        <div className="form-section">Votre compte</div>
        <div className="field">
          <label htmlFor="reg-email">Adresse e-mail</label>
          <input
            id="reg-email"
            className="input"
            type="email"
            autoComplete="email"
            required
            value={form.email}
            onChange={(e) => set('email', e.target.value)}
            placeholder="vous@exemple.fr"
          />
        </div>
        <div className="row">
          <div className="field">
            <label htmlFor="reg-password">Mot de passe</label>
            <input
              id="reg-password"
              className="input"
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
              value={form.password}
              onChange={(e) => set('password', e.target.value)}
              placeholder="8 caractères min."
            />
          </div>
          <div className="field">
            <label htmlFor="reg-confirm">Confirmation</label>
            <input
              id="reg-confirm"
              className="input"
              type="password"
              autoComplete="new-password"
              required
              value={form.confirm}
              onChange={(e) => set('confirm', e.target.value)}
              placeholder="Répétez"
            />
          </div>
        </div>
        <p className="hint" style={{ marginTop: -6, marginBottom: 10, color: 'var(--faint)', fontSize: '0.78rem' }}>
          Minimum 8 caractères, avec au moins une lettre et un chiffre. Stocké sous forme de hachage scrypt.
        </p>

        <div className="form-section">Votre profil</div>
        <div className="row">
          <div className="field">
            <label htmlFor="reg-name">Prénom ou pseudo</label>
            <input
              id="reg-name"
              className="input"
              required
              maxLength={40}
              value={form.display_name}
              onChange={(e) => set('display_name', e.target.value)}
              placeholder="Camille"
            />
          </div>
          <div className="field">
            <label htmlFor="reg-birth">Date de naissance</label>
            <input
              id="reg-birth"
              className="input"
              type="date"
              required
              value={form.birth_date}
              onChange={(e) => set('birth_date', e.target.value)}
            />
          </div>
        </div>
        <div className="row">
          <div className="field">
            <label htmlFor="reg-city">Ville</label>
            <input
              id="reg-city"
              className="input"
              required
              value={form.city}
              onChange={(e) => set('city', e.target.value)}
              placeholder="Lyon"
            />
          </div>
          <div className="field">
            <label htmlFor="reg-gender">Je suis</label>
            <select id="reg-gender" className="select" value={form.gender} onChange={(e) => set('gender', e.target.value)}>
              {Object.entries(GENDER_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="field">
          <label htmlFor="reg-bio">Présentation (facultatif)</label>
          <textarea
            id="reg-bio"
            className="textarea"
            maxLength={600}
            value={form.bio}
            onChange={(e) => set('bio', e.target.value)}
            placeholder="Quelques mots sur vous, ce que vous aimez, ce que vous recherchez…"
          />
        </div>

        <div className="form-section">Vos préférences de rencontres</div>
        <div className="row">
          <div className="field">
            <label htmlFor="reg-looking">Je recherche</label>
            <select
              id="reg-looking"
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
          <div className="field">
            <label htmlFor="reg-relation">Type de rencontre</label>
            <select
              id="reg-relation"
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

        <label className="checkbox" htmlFor="reg-adult">
          <input id="reg-adult" type="checkbox" checked={form.adult} onChange={(e) => set('adult', e.target.checked)} />
          <span>
            Je certifie avoir <strong>18 ans ou plus</strong> et j’accepte que mon profil soit visible par les autres
            membres. Les comptes de mineurs sont supprimés sans préavis.
          </span>
        </label>

        <button className="btn block" type="submit" disabled={busy} style={{ marginTop: 18 }}>
          {busy ? 'Création du compte…' : 'Créer mon compte'}
        </button>
      </form>

      <p className="auth-switch">
        Déjà membre ? <Link to="/connexion">Se connecter</Link>
      </p>
    </div>
  );
}
