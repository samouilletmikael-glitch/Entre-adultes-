import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { api } from './api.js';
import { Empty, Spinner } from './ui.jsx';
import Landing from './pages/Landing.jsx';
import Login from './pages/Login.jsx';
import Register from './pages/Register.jsx';
import Discover from './pages/Discover.jsx';
import Rencontres from './pages/Rencontres.jsx';
import Matches from './pages/Matches.jsx';
import MemberProfile from './pages/MemberProfile.jsx';
import Likes from './pages/Likes.jsx';
import Favorites from './pages/Favorites.jsx';
import Messages from './pages/Messages.jsx';
import Chat from './pages/Chat.jsx';
import Notifications from './pages/Notifications.jsx';
import Premium from './pages/Premium.jsx';
import Account from './pages/Account.jsx';

const AuthContext = createContext(null);

export function useAuth() {
  return useContext(AuthContext);
}

function AuthProvider({ children }) {
  const [me, setMe] = useState(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const data = await api('/api/me');
      setMe(data);
      return data;
    } catch (err) {
      if (err.status === 401) setMe(null);
      return null;
    }
  }, []);

  useEffect(() => {
    let alive = true;
    refresh().finally(() => {
      if (alive) setLoading(false);
    });
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') refresh();
    }, 30000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [refresh]);

  const logout = useCallback(async () => {
    try {
      await api('/api/auth/logout', { method: 'POST', body: {} });
    } catch {
      /* session déjà fermée côté serveur */
    }
    setMe(null);
  }, []);

  return <AuthContext.Provider value={{ me, setMe, loading, refresh, logout }}>{children}</AuthContext.Provider>;
}

function Splash() {
  return (
    <div className="shell">
      <div className="shell-inner">
        <Spinner label="Un instant…" />
      </div>
    </div>
  );
}

function Protected({ children }) {
  const { me, loading } = useAuth();
  const location = useLocation();
  if (loading) return <Splash />;
  if (!me) return <Navigate to="/connexion" replace state={{ from: location.pathname + location.search }} />;
  return children;
}

function NotFound() {
  return (
    <div className="shell">
      <div className="shell-inner page">
        <Empty icon="✦" title="Page introuvable" text="Cette page n’existe pas ou a été déplacée.">
          <a className="btn" href="/decouvrir">
            Revenir à l’accueil
          </a>
        </Empty>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/connexion" element={<Login />} />
        <Route path="/inscription" element={<Register />} />
        <Route path="/decouvrir" element={<Protected><Rencontres /></Protected>} />
        <Route path="/recherche" element={<Protected><Discover /></Protected>} />
        <Route path="/matchs" element={<Protected><Matches /></Protected>} />
        <Route path="/membres/:id" element={<Protected><MemberProfile /></Protected>} />
        <Route path="/likes" element={<Protected><Likes /></Protected>} />
        <Route path="/favoris" element={<Protected><Favorites /></Protected>} />
        <Route path="/messages" element={<Protected><Messages /></Protected>} />
        <Route path="/messages/:id" element={<Protected><Chat /></Protected>} />
        <Route path="/notifications" element={<Protected><Notifications /></Protected>} />
        <Route path="/premium" element={<Protected><Premium /></Protected>} />
        <Route path="/profil" element={<Protected><Account /></Protected>} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </AuthProvider>
  );
}
