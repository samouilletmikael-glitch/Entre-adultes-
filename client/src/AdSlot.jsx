import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from './api.js';

/**
 * Emplacements publicitaires de la version gratuite.
 * Le serveur renvoie une liste vide pour les abonnés Premium : l’expérience
 * sans publicité est donc garantie côté serveur, pas seulement masquée ici.
 */
export default function AdSlot({ count = 1 }) {
  const [ads, setAds] = useState([]);

  useEffect(() => {
    let alive = true;
    api('/api/ads')
      .then((res) => {
        if (alive) setAds(Array.isArray(res?.ads) ? res.ads : []);
      })
      .catch(() => {
        /* publicité non essentielle : on n’affiche rien en cas d’échec */
      });
    return () => {
      alive = false;
    };
  }, []);

  if (!ads.length) return null;
  return (
    <section className="ad-slot card" aria-label="Publicité">
      {ads.slice(0, count).map((ad) => (
        <article key={ad.id} className="ad-item">
          <span className="ad-label">Publicité · {ad.sponsor}</span>
          <strong>{ad.title}</strong>
          <p className="sub">{ad.text}</p>
          <Link className="btn small ghost" to={ad.link}>
            {ad.cta}
          </Link>
        </article>
      ))}
    </section>
  );
}
