import { useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, CheckCircle2, Flag, X } from 'lucide-react';
import type { MemberPreview, PrivateMessage, ReportReason } from '../types';
import { isHoneypotTriggered } from '../utils/antiSpam';

interface ReportMemberModalProps {
  member: MemberPreview | null;
  targetMessage?: PrivateMessage | null;
  onClose: () => void;
  onSubmit: (
    member: MemberPreview,
    reason: ReportReason,
    details: string,
    alsoBlock: boolean,
    targetMessage?: PrivateMessage | null
  ) => Promise<void>;
}

const REPORT_REASONS: { value: ReportReason; label: string }[] = [
  { value: 'profil_suspect', label: 'Profil fictif ou suspect' },
  { value: 'comportement_irrespectueux', label: 'Comportement irrespectueux ou insistant' },
  { value: 'contenu_inapproprie', label: 'Photo, contenu ou message inapproprié' },
  { value: 'spam_sollicitation', label: 'Sollicitation commerciale, arnaque ou spam' },
  { value: 'doute_majorite', label: 'Doute sur la majorité (moins de 18 ans)' },
  { value: 'autre', label: 'Autre motif' },
];

export function ReportMemberModal({
  member,
  targetMessage = null,
  onClose,
  onSubmit,
}: ReportMemberModalProps) {
  const [reason, setReason] = useState<ReportReason>(
    targetMessage ? 'contenu_inapproprie' : 'comportement_irrespectueux'
  );
  const [details, setDetails] = useState('');
  const [alsoBlock, setAlsoBlock] = useState(true);
  const [websiteTrap, setWebsiteTrap] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    setReason(targetMessage ? 'contenu_inapproprie' : 'comportement_irrespectueux');
    setDetails('');
    setAlsoBlock(true);
    setWebsiteTrap('');
    setError(null);
    setSubmitted(false);
  }, [member, targetMessage]);

  useEffect(() => {
    if (!member) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [member, onClose]);

  if (!member) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isHoneypotTriggered(websiteTrap)) {
      setError('Requête refusée par la protection anti-spam.');
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      await onSubmit(member, reason, details, alsoBlock, targetMessage);
      setSubmitted(true);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Impossible d’envoyer le signalement pour le moment.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/82 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-[#E8D5B5]/18 bg-[#120D10] p-6 sm:p-7 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Flag className="h-5 w-5 text-[#D995A7]" aria-hidden="true" />
            <h2
              id="report-modal-title"
              className="font-display text-2xl font-semibold text-[#F5ECE0]"
            >
              {targetMessage
                ? `Signaler un message de ${member.firstName}`
                : `Signaler ${member.firstName}`}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-[#9F9286] hover:bg-[#1A1216] hover:text-[#F5ECE0] transition-colors cursor-pointer"
            aria-label="Fermer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {submitted ? (
          <div className="mt-6">
            <div className="flex items-start gap-2.5 rounded-xl border border-emerald-400/35 bg-emerald-500/10 p-4 text-sm text-emerald-100">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" aria-hidden="true" />
              <p>
                Votre signalement confidentiel a bien été transmis à la modération
                {alsoBlock ? ` et ${member.firstName} a été bloqué.` : '.'} Vous pouvez suivre son
                statut dans l’onglet Sécurité.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="mt-5 w-full rounded-xl border border-[#E8D5B5]/20 bg-[#1A1216] py-2.5 text-sm font-semibold text-[#F5ECE0] hover:border-[#C9A461]/55 hover:bg-[#23141B] transition-colors min-h-[46px] cursor-pointer"
            >
              Fermer
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <p className="text-sm text-[#C9BDAF]">
              Votre démarche est strictement confidentielle : le membre signalé n’en est pas
              informé.
            </p>

            {/* Champ piège anti-bot invisible aux utilisateurs */}
            <div className="hidden" aria-hidden="true">
              <label htmlFor="report-website-trap">Ne pas remplir</label>
              <input
                id="report-website-trap"
                type="text"
                tabIndex={-1}
                autoComplete="off"
                value={websiteTrap}
                onChange={(e) => setWebsiteTrap(e.target.value)}
              />
            </div>

            {targetMessage && (
              <div className="rounded-xl border border-[#E8D5B5]/12 bg-[#090708] p-3 text-xs text-[#E8D5B5]">
                <p className="font-semibold text-[#C9A461]">Message concerné</p>
                <p className="mt-1 italic break-words line-clamp-4">
                  « {targetMessage.content} »
                </p>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-[#D995A7]/40 bg-[#6E182D]/25 p-3 text-xs text-[#FCE8ED]"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            <div>
              <label htmlFor="report-reason" className="block text-sm font-medium text-[#E8D5B5]">
                Motif du signalement
              </label>
              <select
                id="report-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value as ReportReason)}
                className="mt-1.5 w-full rounded-xl border border-[#E8D5B5]/16 bg-[#090708] px-4 py-3 text-sm text-[#F5ECE0] focus:border-[#C9A461] focus:outline-none min-h-[48px]"
              >
                {REPORT_REASONS.map((item) => (
                  <option key={item.value} value={item.value} className="bg-[#120D10]">
                    {item.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="report-details" className="block text-sm font-medium text-[#E8D5B5]">
                Précisions (optionnel)
              </label>
              <textarea
                id="report-details"
                rows={3}
                maxLength={1000}
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                placeholder="Décrivez brièvement la situation si nécessaire…"
                className="mt-1.5 w-full rounded-xl border border-[#E8D5B5]/16 bg-[#090708] px-4 py-3 text-sm text-[#F5ECE0] placeholder:text-[#7A6F65] focus:border-[#C9A461] focus:outline-none"
              />
            </div>

            <label className="flex items-start gap-3 text-xs leading-relaxed text-[#C9BDAF] cursor-pointer">
              <input
                type="checkbox"
                checked={alsoBlock}
                onChange={(e) => setAlsoBlock(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 rounded accent-[#831E37]"
              />
              <span>
                Bloquer également {member.firstName} afin de ne plus voir son profil ni recevoir de
                messages.
              </span>
            </label>

            <div className="flex gap-2.5 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 rounded-xl border border-[#E8D5B5]/18 bg-[#1A1216] px-4 py-3 text-sm font-semibold text-[#E8D5B5] hover:border-[#C9A461]/50 hover:bg-[#23141B] transition-colors min-h-[46px] cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="flex-1 rounded-xl bg-[#831E37] px-4 py-3 text-sm font-semibold text-[#F5ECE0] hover:bg-[#9B2643] transition-colors disabled:opacity-60 min-h-[46px] cursor-pointer"
              >
                {submitting ? 'Envoi…' : 'Envoyer'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
