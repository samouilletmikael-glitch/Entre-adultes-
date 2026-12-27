import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../App.jsx';
import { Shell, PageHead, BellButton } from '../Shell.jsx';
import { Alert, Avatar, Empty, Spinner } from '../ui.jsx';
import { IconSearch, IconSliders, IconX, IconLock } from '../icons.jsx';
import MemberCard from '../MemberCard.jsx';
import AdSlot from '../AdSlot.jsx';

const PREFS = ['Sorties', 'Sport', 'Voyages', 'Culture', 'Cuisine', 'Nature', 'Musique', 'Animaux', 'Bien-être', 'Jeux'];
const GENDER_OPTS = [
  { value: '', label: 'Tous les profils' },
  { value: 'femme', label: 'Femmes' },
  { value: 'homme', label: 'Hommes' },
  { value: 'autre', label: 'Autres' },
];
const RELATION_OPTS = [
  { value: '', label: 'Tous types de rencontre' },
  { value: 'rencontre', label: 'Rencontre' },
  { value: 'amoureuse', label: 'Relation amoureuse' },
  { value: 'amitie', label: 'Amitié complice' },
  { value: 'aventure', label: 'Sans lendemain' },
];
const SORT_OPTS = [
  { value: 'recent', label: 'Actifs récemment' },
  { value: 'new', label: 'Nouveaux membres' },
  { value: 'affinity', label: 'Affinité (centres d’intérêt)' },
];

const EMPTY_FILTERS = { q: '', city: '', gender: '', age_min: 18, age_max: 99, relation: '', prefs: [], sort: 'recent' };
const EMPTY_DRAFT = { city: '', gender: '', age_min: '18', age_max: '99', relation: '', prefs: [], sort: 'recent' };

function queryFor(filters, page, premium) {
  const q = new URLSearchParams();
  if (filters.q.trim()) q.set('q', filters.q.trim());
  if (filters.city.trim()) q.set('city', filters.city.trim());
  if (filters.gender) q.set('gender', filters.gender);
  if (filters.age_min !== 18) q.set('age_min', String(filters.age_min));
  if (filters.age_max !== 99) q.set('age_max', String(filters.age_max));
  if (premium) {
    if (filters.relation) q.set('relation', filters.relation);
    if (filters.prefs.length) q.set('prefs', filters.prefs.join(','));
    if (filters.sort && filters.sort !== 'recent') q.set('sort', filters.sort);
  }
  q.set('page', String(page));
  return q.toString();
}

export default function Discover() {
  const { me, refresh } = useAuth();
  const premium = Boolean(me.premium?.active);
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const [showFilters, setShowFilters] = useState(false);
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [match, setMatch] = useState(null);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    const timer = setTimeout(() => {
      api(`/api/members?${queryFor(filters, page, premium)}`)
        .then((res) => {
          if (!alive) return;
          setData(res);
          setError('');
        })
        .catch((err) => {
          if (alive) setError(err.message || 'Recherche impossible pour le moment.');
        })
        .finally(() => {
          if (alive) setLoading(false);
        });
    }, 280);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [filters, page, premium]);

  function patchItem(id, patch) {
    setData((d) => (d ? { ...d, items: d.items.map((it) => (it.id === id ? { ...it, ...patch } : it)) } : d));
  }

  function openFilters() {
    setDraft({
      city: filters.city,
      gender: filters.gender,
      age_min: String(filters.age_min),
      age_max: String(filters.age_max),
      relation: filters.relation,
      prefs: filters.prefs,
      sort: filters.sort,
    });
    setShowFilters((v) => !v);
  }

  function applyDraft(event) {
    event?.preventDefault();
    const min = Math.max(18, Math.min(99, Number(draft.age_min) || 18));
    const max = Math.max(min, Math.min(99, Number(draft.age_max) || 99));
    setFilters((f) => ({
      ...f,
      city: draft.city.trim(),
      gender: draft.gender,
      age_min: min,
      age_max: max,
      relation: premium ? draft.relation : '',
      prefs: premium ? draft.prefs : [],
      sort: premium ? draft.sort : 'recent',
    }));
    setPage(1);
    setShowFilters(false);
  }

  function resetAll() {
    setFilters(EMPTY_FILTERS);
    setDraft(EMPTY_DRAFT);
    setPage(1);
    setShowFilters(false);
  }

  function toggleDraftPref(pref) {
    setDraft((d) => ({
      ...d,
      prefs: d.prefs.includes(pref) ? d.prefs.filter((p) => p !== pref) : [...d.prefs, pref],
    }));
  }

  async function toggleLike(member) {
    setBusyId(member.id);
    setNotice(null);
    try {
      if (member.liked) {
        await api(`/api/likes/${member.id}`, { method: 'DELETE' });
        patchItem(member.id, { liked: false, matched: false });
      } else {
        const res = await api(`/api/likes/${member.id}`, { method: 'POST', body: {} });
        patchItem(member.id, { liked: true, matched: Boolean(res.matched) });
        if (res.matched) setMatch(member);
      }
      refresh();
    } catch (err) {
      setNotice({
        text: err.message || 'Action impossible pour le moment.',
        premium: err.code === 'PREMIUM_REQUIRED',
      });
    } finally {
      setBusyId(null);
    }
  }

  async function toggleFavorite(member) {
    setBusyId(member.id);
    setNotice(null);
    try {
      if (member.favorited) {
        await api(`/api/favorites/${member.id}`, { method: 'DELETE' });
        patchItem(member.id, { favorited: false });
      } else {
        await api(`/api/favorites/${member.id}`, { method: 'POST', body: {} });
        patchItem(member.id, { favorited: true });
      }
      refresh();
    } catch (err) {
      setNotice({ text: err.message || 'Action impossible pour le moment.', premium: err.code === 'PREMIUM_REQUIRED' });
    } finally {
      setBusyId(null);
    }
  }

  const activeFilterCount =
    (filters.city ? 1 : 0) +
    (filters.gender ? 1 : 0) +
    (filters.age_min !== 18 || filters.age_max !== 99 ? 1 : 0) +
    (filters.relation ? 1 : 0) +
    (filters.prefs.length ? 1 : 0) +
    (filters.sort !== 'recent' ? 1 : 0);

  return (
    <Shell stats={me.stats} user={me.user}>
      {match ? (
        <div className="match-toast" role="status">
          <Avatar src={match.avatar} name={match.display_name} size={46} ring />
          <div className="grow">
            <strong>C’est un match avec {match.display_name} !</strong>
            <Link to="/messages">Ouvrir la conversation →</Link>
          </div>
          <button type="button" className="icon-btn" onClick={() => setMatch(null)} aria-label="Fermer la notification de match">
            <IconX size={18} />
          </button>
        </div>
      ) : null}

      <div className="page">
        <PageHead
          title="Découvrir"
          subtitle="Des membres réels, tous majeurs et proches de vous."
          right={<BellButton unread={me.stats?.unread_notifications} />}
        />

        {!premium ? <AdSlot /> : null}

        <div className="search-bar">
          <IconSearch size={18} />
          <input
            type="search"
            value={filters.q}
            placeholder="Prénom, ville, mots-clés…"
            aria-label="Rechercher un membre"
            onChange={(event) => {
              const value = event.target.value;
              setFilters((f) => ({ ...f, q: value }));
              setPage(1);
            }}
          />
          <button
            type="button"
            className={`icon-btn${showFilters || activeFilterCount ? ' active' : ''}`}
            onClick={openFilters}
            aria-expanded={showFilters}
            aria-label="Filtres de recherche"
          >
            <IconSliders size={19} />
            {activeFilterCount ? <span className="nav-badge">{activeFilterCount}</span> : null}
          </button>
        </div>

        {showFilters ? (
          <form className="card filters-panel" onSubmit={applyDraft}>
            <div className="filters-head">
              <h3>Filtres</h3>
              <button type="button" className="icon-btn" onClick={() => setShowFilters(false)} aria-label="Fermer les filtres">
                <IconX size={18} />
              </button>
            </div>

            <div className="field">
              <label htmlFor="f-city">Ville</label>
              <input
                id="f-city"
                className="input"
                type="text"
                value={draft.city}
                placeholder="Ex. Lyon, Paris, Bordeaux…"
                onChange={(event) => setDraft((d) => ({ ...d, city: event.target.value }))}
              />
            </div>

            <div className="field">
              <label htmlFor="f-gender">Profil recherché</label>
              <select
                id="f-gender"
                className="select"
                value={draft.gender}
                onChange={(event) => setDraft((d) => ({ ...d, gender: event.target.value }))}
              >
                {GENDER_OPTS.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div className="field">
                <label htmlFor="f-age-min">Âge minimum</label>
                <input
                  id="f-age-min"
                  className="input"
                  type="number"
                  min="18"
                  max="99"
                  inputMode="numeric"
                  value={draft.age_min}
                  onChange={(event) => setDraft((d) => ({ ...d, age_min: event.target.value }))}
                />
              </div>
              <div className="field">
                <label htmlFor="f-age-max">Âge maximum</label>
                <input
                  id="f-age-max"
                  className="input"
                  type="number"
                  min="18"
                  max="99"
                  inputMode="numeric"
                  value={draft.age_max}
                  onChange={(event) => setDraft((d) => ({ ...d, age_max: event.target.value }))}
                />
              </div>
            </div>

            {!premium ? (
              <div className="premium-lock">
                <span><IconLock size={14} /> Type de rencontre, centres d’intérêt et tri par affinité sont réservés aux membres Premium.</span>
                <Link to="/premium">Débloquer</Link>
              </div>
            ) : null}

            <div className="field" style={{ marginTop: 12 }}>
              <label htmlFor="f-relation">Type de rencontre {premium ? null : <span className="hint">(Premium)</span>}</label>
              <select
                id="f-relation"
                className="select"
                value={draft.relation}
                disabled={!premium}
                onChange={(event) => setDraft((d) => ({ ...d, relation: event.target.value }))}
              >
                {RELATION_OPTS.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </div>

            <div className="field">
              <label>Centres d’intérêt {premium ? null : <span className="hint">(Premium)</span>}</label>
              <div className="chips" role="group" aria-label="Centres d’intérêt">
                {PREFS.map((pref) => (
                  <button
                    key={pref}
                    type="button"
                    className={`chip${draft.prefs.includes(pref) ? ' active' : ''}`}
                    disabled={!premium}
                    aria-pressed={draft.prefs.includes(pref)}
                    onClick={() => toggleDraftPref(pref)}
                  >
                    {pref}
                  </button>
                ))}
              </div>
            </div>

            <div className="field">
              <label htmlFor="f-sort">Trier par {premium ? null : <span className="hint">(Premium)</span>}</label>
              <select
                id="f-sort"
                className="select"
                value={draft.sort}
                disabled={!premium}
                onChange={(event) => setDraft((d) => ({ ...d, sort: event.target.value }))}
              >
                {SORT_OPTS.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </div>

            <div className="filter-actions">
              <button type="button" className="btn ghost" onClick={resetAll}>Réinitialiser</button>
              <button type="submit" className="btn">Voir les résultats</button>
            </div>
          </form>
        ) : null}

        {notice ? (
          <Alert kind={notice.premium ? 'warn' : 'error'}>
            {notice.text}
            {notice.premium ? <> <Link to="/premium">Passer Premium</Link></> : null}
          </Alert>
        ) : null}
        {!notice && error ? <Alert kind="error">{error}</Alert> : null}

        {loading && !data ? <Spinner label="Recherche des membres…" /> : null}

        {data && data.items.length === 0 && !loading ? (
          <Empty
            icon={<IconSearch size={26} />}
            title="Aucun membre trouvé"
            text="Essayez d’élargir la tranche d’âge ou de modifier votre recherche."
          >
            <button type="button" className="btn ghost" onClick={resetAll}>Réinitialiser les filtres</button>
          </Empty>
        ) : null}

        {data && data.items.length > 0 ? (
          <>
            <p className="result-count" aria-live="polite">
              {data.total} membre{data.total > 1 ? 's' : ''} · page {data.page} sur {data.pages}
              {loading ? ' · mise à jour…' : ''}
            </p>
            <div className="member-grid">
              {data.items.map((member) => (
                <MemberCard
                  key={member.id}
                  member={member}
                  onToggleLike={toggleLike}
                  onToggleFavorite={toggleFavorite}
                  busy={busyId === member.id}
                />
              ))}
            </div>
            {data.pages > 1 ? (
              <div className="pagination">
                <button
                  type="button"
                  className="btn small ghost"
                  disabled={data.page <= 1 || loading}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  ← Précédent
                </button>
                <span>{data.page} / {data.pages}</span>
                <button
                  type="button"
                  className="btn small ghost"
                  disabled={data.page >= data.pages || loading}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Suivant →
                </button>
              </div>
            ) : null}
          </>
        ) : null}
      </div>
    </Shell>
  );
}
