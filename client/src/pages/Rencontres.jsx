import { Link, useNavigate } from 'react-router-dom';
import { Shell, PageHead, BellButton } from '../Shell.jsx';
import Deck from '../Deck.jsx';
import { useAuth } from '../App.jsx';
import { IconSearch, IconStar } from '../icons.jsx';

export default function Rencontres() {
  const { me } = useAuth();
  const navigate = useNavigate();
  const stats = me?.stats || {};
  return (
    <Shell stats={stats} user={me?.user}>
      <div className="page">
        <PageHead
          title="Découvrir"
          subtitle="Aimez ou passez un profil : un like réciproque crée un match automatiquement."
          right={
            <>
              <Link to="/recherche" className="icon-btn" aria-label="Rechercher un membre">
                <IconSearch size={21} />
              </Link>
              <Link to="/favoris" className="icon-btn" aria-label="Mes favoris">
                <IconStar size={21} />
              </Link>
              <BellButton unread={stats.unread_notifications || 0} />
            </>
          }
        />
        <Deck onSwitchSearch={() => navigate('/recherche')} />
      </div>
    </Shell>
  );
}
