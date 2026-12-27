import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from './api.js';
import { Alert, Modal } from './ui.jsx';
import { IconBlock, IconFlag, IconTrash, IconUser } from './icons.jsx';

export const REPORT_REASONS = [
  'Faux profil',
  'Harcèlement ou insultes',
  'Contenu inapproprié',
  'Spam ou publicité',
  'Personne mineure',
  'Autre',
];

/**
 * Menu d'actions lié à une conversation : supprimer de sa propre liste, bloquer
 * ou signaler le membre. Utilisé dans la liste des conversations et dans la
 * conversation ouverte.
 */
export function ThreadMenuModal({ member, conversationId, onClose, onDeleted, onBlocked, onReported }) {
  const [mode, setMode] = useState('menu');
  const [reason, setReason] = useState(REPORT_REASONS[0]);
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const name = member?.display_name || 'ce membre';

  if (!member) return null;

  const titles = {
    menu: `Conversation avec ${name}`,
    delete: 'Supprimer la conversation',
    block: `Bloquer ${name}`,
    report: `Signaler ${name}`,
  };

  async function handleDelete() {
    if (busy) return;
    setBusy('delete');
    setError('');
    try {
      await api(`/api/conversations/${conversationId}`, { method: 'DELETE' });
      onDeleted?.();
      onClose?.();
    } catch (err) {
      setError(err.message || 'Suppression impossible pour le moment.');
    } finally {
      setBusy('');
    }
  }

  async function handleBlock() {
    if (busy) return;
    setBusy('block');
    setError('');
    try {
      await api(`/api/blocks/${member.id}`, { method: 'POST', body: {} });
      onBlocked?.();
      onClose?.();
    } catch (err) {
      setError(err.message || 'Blocage impossible pour le moment.');
    } finally {
      setBusy('');
    }
  }

  async function handleReport() {
    if (busy) return;
    setBusy('report');
    setError('');
    try {
      await api('/api/reports', { method: 'POST', body: { target_id: member.id, reason, details } });
      onReported?.();
      onClose?.();
    } catch (err) {
      setError(err.message || 'Signalement impossible pour le moment.');
    } finally {
      setBusy('');
    }
  }

  return (
    <Modal title={titles[mode]} onClose={onClose}>
      {error ? <Alert kind="error">{error}</Alert> : null}

      {mode === 'menu' ? (
        <div className="action-list">
          <Link className="action-item" to={`/membres/${member.id}`} onClick={onClose}>
            <IconUser size={19} />
            Voir le profil de {name}
          </Link>
          {conversationId ? (
            <button type="button" className="action-item" onClick={() => { setError(''); setMode('delete'); }}>
              <IconTrash size={19} />
              Supprimer de ma liste
            </button>
          ) : null}
          <button
            type="button"
            className="action-item danger"
            onClick={() => { setError(''); setMode('block'); }}
          >
            <IconBlock size={19} />
            Bloquer ce membre
          </button>
          <button type="button" className="action-item danger" onClick={() => { setError(''); setMode('report'); }}>
            <IconFlag size={19} />
            Signaler ce membre
          </button>
          <button type="button" className="btn ghost block" style={{ marginTop: 4 }} onClick={onClose}>
            Fermer
          </button>
        </div>
      ) : null}

      {mode === 'delete' ? (
        <>
          <p className="modal-text">
            Cette conversation disparaîtra de votre liste. {name} la conserve de son côté, et elle réapparaîtra chez
            vous avec un nouveau message non lu si {name} vous écrit à nouveau.
          </p>
          <button type="button" className="btn danger block" onClick={handleDelete} disabled={busy !== ''}>
            {busy === 'delete' ? 'Suppression…' : 'Supprimer de ma liste'}
          </button>
          <button type="button" className="btn ghost block" style={{ marginTop: 8 }} onClick={() => setMode('menu')}>
            Annuler
          </button>
        </>
      ) : null}

      {mode === 'block' ? (
        <>
          <p className="modal-text">
            {name} ne pourra plus voir votre profil, vous liker ni vous écrire. Le match, les likes et la conversation
            seront retirés des deux côtés. Vous pourrez débloquer ce membre plus tard depuis votre compte.
          </p>
          <button type="button" className="btn danger block" onClick={handleBlock} disabled={busy !== ''}>
            {busy === 'block' ? 'Blocage…' : `Bloquer ${name}`}
          </button>
          <button type="button" className="btn ghost block" style={{ marginTop: 8 }} onClick={() => setMode('menu')}>
            Annuler
          </button>
        </>
      ) : null}

      {mode === 'report' ? (
        <>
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
          <button type="button" className="btn danger block" onClick={handleReport} disabled={busy !== ''}>
            {busy === 'report' ? 'Envoi…' : 'Envoyer le signalement'}
          </button>
          <button type="button" className="btn ghost block" style={{ marginTop: 8 }} onClick={() => setMode('menu')}>
            Annuler
          </button>
        </>
      ) : null}
    </Modal>
  );
}
