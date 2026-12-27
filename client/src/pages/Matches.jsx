import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../App.jsx';
import { BellButton, Shell, PageHead } from '../Shell.jsx';
import { Alert, Avatar, Empty, Modal, Spinner, timeAgo } from '../ui.jsx';
import { IconBlock, IconChat, IconFlag, IconMatch, IconUnlink } from '../icons.jsx';

const REPORT_REASONS = [
  'Faux profil',
  'Harcèlement ou insultes',
  'Contenu inapproprié',
  'Spam ou publicité',
  'Personne mineure',
  'Autre',
];

export default function Matches() {
  const { me, refresh } = useAuth();
  const [items, setItems] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState('');
  const [toRemove, setToRemove] = useState(null);
  const [toBlock, setToBlock] = useState(null);
  const [toReport, setToReport] = useState(null);
  const [reason, setReason] = useState(REPORT_REASONS[0]);
  const [details, setDetails] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api('/api/matches');
      setItems(res.items || []);
    } catch (err) {
      setError(err.message || 'Chargement de vos matchs impossible pour le moment.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function confirmRemove() {
    const member = toRemove;
    if (!member) return;
    setBusy('unmatch');
    setError('');
    setNotice('');
    try {
      await api(`/api/matches/${member.id}`, { method: 'DELETE' });
      setToRemove(null);
      setItems((prev) => (prev || []).filter((m) => m.id !== member.id));
      setNotice(`Le match avec ${member.display_name} a été retiré.`);
      refresh();
    } catch (err) {
      setError(err.message || 'Retrait du match impossible pour le moment.');
    } finally {
      setBusy('');
    }
  }

  async function confirmBlock() {
    const member = toBlock;
    if (!member) return;
    setBusy('block');
    setError('');
    setNotice('');
    try {
      await api(`/api/blocks/${member.id}`, { method: 'POST', body: {} });
      setToBlock(null);
      setItems((prev) => (prev || []).filter((m) => m.id !== member.id));
      setNotice(`${member.display_name} est bloqué. Son profil, son match et la messagerie sont masqués.`);
      refresh();
    } catch (err) {
      setError(err.message || 'Blocage impossible pour le moment.');
    } finally {
      setBusy('');
    }
  }

  async function confirmReport() {
    const member = toReport;
    if (!member) return;
    if (!REPORT_REASONS.includes(reason)) {
      setError('Merci de choisir un motif de signalement.');
      return;
    }
    setBusy('report');
    setError('');
    setNotice('');
    try {
      await api('/api/reports', {
        method: 'POST',
        body: { target_id: member.id, reason, details: details.slice(0, 800) },
      });
      setToReport(null);
      setDetails('');
      setReason(REPORT_REASONS[0]);
      setNotice(`Signalement de ${member.display_name} envoyé. Notre équipe va l’examiner.`);
    } catch (err) {
      setError(err.message || 'Signalement impossible pour le moment.');
    } finally {
      setBusy('');
    }
  }

  const stats = me?.stats || {};
  const count = items?.length ?? 0;

  return (
    <Shell stats={stats} user={me?.user}>
      <div className="page">
        <PageHead
          title="Mes Matchs"
          subtitle={count ? `${count} rencontre${count > 1 ? 's' : ''} réciproque${count > 1 ? 's' : ''}` : 'Vos rencontres réciproques'}
          right={<BellButton unread={stats.unread_notifications || 0} />}
        />

        {error ? <Alert kind="error">{error}</Alert> : null}
        {notice ? <Alert kind="success">{notice}</Alert> : null}

        {loading && items === null ? <Spinner label="Chargement de vos matchs…" /> : null}

        {items !== null && items.length === 0 && !loading ? (
          <Empty
            icon={<IconMatch size={28} />}
            title="Aucun match pour le moment"
            text="Un match naît lorsque deux membres se likent mutuellement. Continuez à découvrir des profils : la conversation s’ouvrira automatiquement dès qu’un like sera réciproque."
          >
            <Link className="btn" to="/decouvrir">
              Découvrir des profils
            </Link>
            <Link className="btn ghost" to="/recherche">
              Rechercher un membre
            </Link>
          </Empty>
        ) : null}

        {items && items.length > 0 ? (
          <ul className="match-list">
            {items.map((m) => (
              <li key={m.id} className="match-card">
                <Link to={`/membres/${m.id}`} className="match-avatar" aria-label={`Voir le profil de ${m.display_name}`}>
                  <Avatar src={m.avatar} name={m.display_name} size={60} ring />
                </Link>
                <div className="match-info">
                  <div className="match-name">
                    <strong>{m.display_name}</strong>
                    <span>{m.age} ans</span>
                    {m.is_premium ? <span className="badge badge-gold">Premium</span> : null}
                  </div>
                  <p className="match-sub">
                    {m.city ? `${m.city} · ` : ''}Match {m.matched_at ? timeAgo(m.matched_at) : 'récent'}
                  </p>
                  <div className="match-links">
                    <Link
                      className="btn small"
                      to={m.conversation_id ? `/messages/${m.conversation_id}` : '/messages'}
                    >
                      <IconChat size={15} />
                      {m.unread ? `${m.unread} message${m.unread > 1 ? 's' : ''} non lu${m.unread > 1 ? 's' : ''}` : 'Envoyer un message'}
                    </Link>
                    <Link className="btn ghost small" to={`/membres/${m.id}`}>
                      Voir le profil
                    </Link>
                  </div>
                </div>
                <div className="match-tools">
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => setToRemove(m)}
                    aria-label={`Retirer le match avec ${m.display_name}`}
                    title="Retirer le match"
                  >
                    <IconUnlink size={19} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => setToBlock(m)}
                    aria-label={`Bloquer ${m.display_name}`}
                    title="Bloquer"
                  >
                    <IconBlock size={19} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => {
                      setReason(REPORT_REASONS[0]);
                      setDetails('');
                      setToReport(m);
                    }}
                    aria-label={`Signaler ${m.display_name}`}
                    title="Signaler"
                  >
                    <IconFlag size={19} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      {toRemove ? (
        <Modal title={`Retirer le match avec ${toRemove.display_name}`} onClose={() => setToRemove(null)}>
          <p className="modal-text">
            Le match et la conversation seront retirés de vos matchs. Votre like envoyé est annulé : vous pourrez à
            nouveau liker ce profil plus tard.
          </p>
          <button type="button" className="btn danger block" onClick={confirmRemove} disabled={busy !== ''}>
            {busy === 'unmatch' ? 'Retrait…' : 'Retirer ce match'}
          </button>
          <button type="button" className="btn ghost block" style={{ marginTop: 8 }} onClick={() => setToRemove(null)}>
            Annuler
          </button>
        </Modal>
      ) : null}

      {toBlock ? (
        <Modal title={`Bloquer ${toBlock.display_name}`} onClose={() => setToBlock(null)}>
          <p className="modal-text">
            {toBlock.display_name} ne pourra plus voir votre profil, vous liker ni vous écrire. Le match, les likes et
            la conversation seront masqués. Vous pourrez débloquer ce membre plus tard depuis votre compte.
          </p>
          <button type="button" className="btn danger block" onClick={confirmBlock} disabled={busy !== ''}>
            {busy === 'block' ? 'Blocage…' : 'Bloquer ce membre'}
          </button>
          <button type="button" className="btn ghost block" style={{ marginTop: 8 }} onClick={() => setToBlock(null)}>
            Annuler
          </button>
        </Modal>
      ) : null}

      {toReport ? (
        <Modal title={`Signaler ${toReport.display_name}`} onClose={() => setToReport(null)}>
          <p className="modal-text">
            Décrivez le problème : notre équipe examine chaque signalement de façon confidentielle.
          </p>
          <label className="field">
            <span>Motif</span>
            <select value={reason} onChange={(e) => setReason(e.target.value)}>
              {REPORT_REASONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Détails (facultatif)</span>
            <textarea
              rows={3}
              maxLength={800}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Précisez ce qui s’est passé…"
            />
          </label>
          <button type="button" className="btn danger block" onClick={confirmReport} disabled={busy !== ''}>
            {busy === 'report' ? 'Envoi…' : 'Envoyer le signalement'}
          </button>
          <button type="button" className="btn ghost block" style={{ marginTop: 8 }} onClick={() => setToReport(null)}>
            Annuler
          </button>
        </Modal>
      ) : null}
    </Shell>
  );
}
