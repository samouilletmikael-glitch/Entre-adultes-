import { Link, NavLink, useNavigate } from 'react-router-dom';
import { Avatar } from './ui.jsx';
import {
  IconArrowLeft,
  IconBell,
  IconChat,
  IconHeart,
  IconMatch,
  IconSpark,
  IconUser,
} from './icons.jsx';

export function Badge({ count }) {
  if (!count) return null;
  return <span className="nav-badge">{count > 9 ? '9+' : count}</span>;
}

export function BellButton({ unread }) {
  return (
    <Link to="/notifications" className="icon-btn bell-btn" aria-label={`Notifications${unread ? ` (${unread} non lues)` : ''}`}>
      <IconBell size={22} />
      <Badge count={unread} />
    </Link>
  );
}

export function PageHead({ title, subtitle, back, right }) {
  const navigate = useNavigate();
  return (
    <header className="page-head">
      <div className="page-head-row">
        {back ? (
          <button
            type="button"
            className="icon-btn"
            aria-label="Retour"
            onClick={() => (window.history.length > 1 ? navigate(-1) : navigate(back === true ? '/decouvrir' : back))}
          >
            <IconArrowLeft size={22} />
          </button>
        ) : null}
        <div className="page-head-titles">
          <h1>{title}</h1>
          {subtitle ? <p className="page-sub">{subtitle}</p> : null}
        </div>
        {right ? <div className="page-head-right">{right}</div> : null}
      </div>
    </header>
  );
}

export function BottomNav({ stats, user }) {
  const unread = (stats?.unread_messages || 0) + (stats?.unread_notifications || 0);
  const items = [
    { to: '/decouvrir', label: 'Découvrir', icon: <IconSpark size={22} />, end: true },
    { to: '/matchs', label: 'Matchs', icon: <IconMatch size={22} />, badge: stats?.matches || 0 },
    { to: '/likes', label: 'Likes', icon: <IconHeart size={22} />, badge: stats?.likes_received || 0 },
    { to: '/messages', label: 'Messages', icon: <IconChat size={22} />, badge: stats?.unread_messages || 0 },
    { to: '/profil', label: 'Profil', icon: <IconUser size={22} />, avatar: user?.avatar },
  ];
  return (
    <nav className="bottom-nav" aria-label="Navigation principale">
      {items.map((item) =>
        item.avatar ? (
          <NavLink key={item.to} to={item.to} className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}>
            <span className="nav-avatar">
              <Avatar src={item.avatar} name={user?.display_name} size={22} />
            </span>
            <span>{item.label}</span>
            {unread ? <span className="nav-dot" aria-label={`${unread} non lues`} /> : null}
          </NavLink>
        ) : (
          <NavLink key={item.to} to={item.to} className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`} end={item.end}>
            <span className="nav-icon">
              {item.icon}
              <Badge count={item.badge} />
            </span>
            <span>{item.label}</span>
          </NavLink>
        ),
      )}
    </nav>
  );
}

export function Shell({ children, stats, user }) {
  return (
    <div className="shell">
      <div className="shell-inner">{children}</div>
      <BottomNav stats={stats} user={user} />
    </div>
  );
}
