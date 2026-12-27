import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../App.jsx';
import { Alert } from '../ui.jsx';

export default function Login() {
  const { me, loading, setMe } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (!loading && me) return <Navigate to="/decouvrir" replace />;

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const data = await api('/api/auth/login', { method: 'POST', body: { email, password } });
      setMe(data);
      navigate(location.state?.from || '/decouvrir', { replace: true });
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
        <h1>Connexion</h1>
        <p>Ravi de vous revoir. Votre session est sécurisée par un cookie chiffré, inaccessible au JavaScript.</p>
      </div>

      <form onSubmit={submit} noValidate>
        <Alert kind="error">{error}</Alert>
        <div className="field">
          <label htmlFor="email">Adresse e-mail</label>
          <input
            id="email"
            className="input"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="vous@exemple.fr"
          />
        </div>
        <div className="field">
          <label htmlFor="password">Mot de passe</label>
          <input
            id="password"
            className="input"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
          />
        </div>
        <button className="btn block" type="submit" disabled={busy}>
          {busy ? 'Connexion…' : 'Me connecter'}
        </button>
      </form>

      <p className="auth-switch">
        Pas encore de compte ? <Link to="/inscription">Créer un compte</Link>
      </p>
      <p className="legal-note" style={{ marginTop: 22 }}>
        Réservé aux personnes de 18 ans et plus. Vos identifiants ne sont jamais partagés avec d’autres membres.
      </p>
    </div>
  );
}
