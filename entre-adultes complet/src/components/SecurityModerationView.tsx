import { useState } from 'react';
import {
  Download,
  FileText,
  Flag,
  Loader2,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Undo2,
} from 'lucide-react';
import { profileService } from '../services';
import type {
  BlockedMemberRecord,
  ConversationThread,
  LegalDocKey,
  MemberReportRecord,
  SubscriptionState,
  UserAccount,
} from '../types';
import { REPORT_STATUS_LABELS } from '../utils/moderation';

interface SecurityModerationViewProps {
  user: UserAccount;
  subscription: SubscriptionState | null;
  favoriteIds: string[];
  blockedMembers: BlockedMemberRecord[];
  reports: MemberReportRecord[];
  conversations?: ConversationThread[];
  isSupabaseReady: boolean;
  onUnblockMember: (memberId: string) => void;
  onOpenLegalPage: (key: LegalDocKey) => void;
  onOpenProfileSettings: () => void;
}

const REASON_LABELS: Record<MemberReportRecord['reason'], string> = {
  profil_suspect: 'Profil fictif ou suspect',
  comportement_irrespectueux: 'Comportement irrespectueux',
  contenu_inapproprie: 'Photo ou contenu inapproprié',
  spam_sollicitation: 'Spam ou sollicitation',
  doute_majorite: 'Doute sur la majorité (18+)',
  autre: 'Autre motif',
};

export function SecurityModerationView({
  user,
  blockedMembers,
  reports,
  isSupabaseReady,
  onUnblockMember,
  onOpenLegalPage,
  onOpenProfileSettings,
}: SecurityModerationViewProps) {
  const [exporting, setExporting] = useState(false);
  const [exportSuccess, setExportSuccess] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const handleExportPersonalData = async () => {
    setExporting(true);
    setExportSuccess(false);
    setExportError(null);
    try {
      const payload = await profileService.exportPersonalData(user.id);
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: 'application/json;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `entre-adultes-mes-donnees-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);

      setExportSuccess(true);
      setTimeout(() => setExportSuccess(false), 4000);
    } catch (err) {
      setExportError(
        err instanceof Error
          ? err.message
          : 'Impossible d’exporter vos données personnelles pour le moment.'
      );
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="mt-8 space-y-6">
      {/* Synthèse des protections actives */}
      <section className="rounded-2xl border border-[#E8D5B5]/12 bg-[#120D10] p-6 sm:p-7">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-[#C9A461]">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              <span>Sécurité, modération et RGPD</span>
            </div>
            <h2 className="mt-2 font-display text-3xl font-semibold text-[#F5ECE0]">
              Votre protection sur Entre adultes
            </h2>
            <p className="mt-1.5 max-w-2xl text-sm text-[#C9BDAF]">
              {isSupabaseReady
                ? 'Vos échanges, signalements et paramètres de confidentialité sont protégés et réservés à votre compte.'
                : 'Les contrôles de majorité, d’anti-spam et de modération sont actifs sur cet espace.'}
            </p>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              title: 'Majorité vérifiée',
              value: `${user.age} ans (18+)`,
              detail: 'Accès interdit aux mineurs',
            },
            {
              title: 'Visibilité du profil',
              value: user.privacy.visibility === 'public' ? 'Public' : 'Mode discret',
              detail: user.privacy.allowMessages ? 'Messages autorisés' : 'Messages désactivés',
            },
            {
              title: 'Anti-spam & faux comptes',
              value: 'Actif',
              detail: 'Limitation des rafales et filtres',
            },
            {
              title: 'Photos modérées',
              value: `${user.photos.length} photo(s)`,
              detail: 'Signature binaire & revue',
            },
          ].map((stat) => (
            <div
              key={stat.title}
              className="rounded-xl border border-[#E8D5B5]/10 bg-[#090708]/80 p-4"
            >
              <p className="text-xs text-[#9F9286]">{stat.title}</p>
              <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-[#E8D5B5]">
                {stat.value}
              </p>
              <p className="mt-0.5 text-xs text-[#9F9286]">{stat.detail}</p>
            </div>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Mes signalements */}
        <section className="rounded-2xl border border-[#E8D5B5]/12 bg-[#120D10] p-6 lg:col-span-7">
          <div className="flex items-center gap-2.5">
            <Flag className="h-4 w-4 text-[#D995A7]" aria-hidden="true" />
            <h3 className="font-display text-2xl font-semibold text-[#F5ECE0]">
              Mes signalements confidentiels
            </h3>
          </div>
          <p className="mt-1.5 text-xs text-[#9F9286]">
            Seul vous pouvez consulter l’historique de vos signalements. Les personnes concernées ne
            sont jamais informées de votre identité.
          </p>

          {reports.length === 0 ? (
            <p className="mt-6 rounded-xl border border-dashed border-[#E8D5B5]/16 bg-[#090708]/65 p-6 text-center text-sm text-[#9F9286]">
              Vous n’avez soumis aucun signalement pour le moment.
            </p>
          ) : (
            <div className="mt-5 divide-y divide-[#E8D5B5]/10">
              {reports.map((report) => (
                <div key={report.id} className="py-4 first:pt-0 last:pb-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-[#F5ECE0]">
                      {report.targetType === 'message' ? 'Message signalé' : 'Profil signalé'}
                      {report.reportedMemberName ? ` · ${report.reportedMemberName}` : ''}
                    </p>
                    <span className="text-xs font-medium text-[#DFBC7C]">
                      {REPORT_STATUS_LABELS[report.status]}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[#C9BDAF]">
                    Motif : {REASON_LABELS[report.reason]} ·{' '}
                    {new Date(report.createdAt).toLocaleDateString('fr-FR')}
                  </p>
                  {report.messageExcerpt && (
                    <p className="mt-2 rounded-lg border border-[#E8D5B5]/10 bg-[#090708] px-3 py-2 text-xs italic text-[#E8D5B5]/90">
                      « {report.messageExcerpt} »
                    </p>
                  )}
                  {report.details && (
                    <p className="mt-1.5 text-xs text-[#9F9286]">{report.details}</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Membres bloqués + données personnelles RGPD */}
        <div className="space-y-6 lg:col-span-5">
          {/* Export et confidentialité */}
          <section className="rounded-2xl border border-[#E8D5B5]/12 bg-[#120D10] p-6">
            <div className="flex items-center gap-2.5">
              <Lock className="h-4 w-4 text-[#C9A461]" aria-hidden="true" />
              <h3 className="font-display text-2xl font-semibold text-[#F5ECE0]">
                Vos données personnelles (RGPD)
              </h3>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-[#9F9286]">
              Exercez votre droit à la portabilité (article 20 du RGPD) ou ajustez vos réglages de
              confidentialité et de suppression définitive depuis votre profil.
            </p>

            <div className="mt-4 space-y-2.5">
              <button
                type="button"
                onClick={handleExportPersonalData}
                disabled={exporting}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[#C9A461]/45 bg-[#23141B] px-4 py-2.5 text-sm font-semibold text-[#F5ECE0] hover:border-[#C9A461]/75 hover:bg-[#6E182D]/35 transition-colors disabled:opacity-60 min-h-[44px] cursor-pointer"
              >
                {exporting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Préparation de l’export…</span>
                  </>
                ) : (
                  <>
                    <Download className="h-4 w-4 text-[#DFBC7C]" aria-hidden="true" />
                    <span>Télécharger mes données (JSON)</span>
                  </>
                )}
              </button>
              {exportError && (
                <p
                  role="alert"
                  className="rounded-xl border border-[#D995A7]/40 bg-[#6E182D]/25 px-3 py-2 text-xs text-[#FCE8ED]"
                >
                  {exportError}
                </p>
              )}
              {exportSuccess && (
                <p role="status" className="text-xs text-emerald-300">
                  Export téléchargé avec succès sur votre appareil.
                </p>
              )}

              <button
                type="button"
                onClick={onOpenProfileSettings}
                className="w-full rounded-xl border border-[#E8D5B5]/16 bg-[#1A1216] px-4 py-2.5 text-xs font-semibold text-[#E8D5B5] hover:border-[#C9A461]/45 hover:bg-[#23141B] transition-colors min-h-[42px] cursor-pointer"
              >
                Gérer ma confidentialité ou supprimer mon compte
              </button>
            </div>
          </section>

          {/* Membres bloqués */}
          <section className="rounded-2xl border border-[#E8D5B5]/12 bg-[#120D10] p-6">
            <div className="flex items-center gap-2.5">
              <ShieldAlert className="h-4 w-4 text-[#C9A461]" aria-hidden="true" />
              <h3 className="font-display text-2xl font-semibold text-[#F5ECE0]">
                Membres bloqués ({blockedMembers.length})
              </h3>
            </div>
            {blockedMembers.length === 0 ? (
              <p className="mt-3 text-xs text-[#9F9286]">
                Aucun membre bloqué pour le moment.
              </p>
            ) : (
              <div className="mt-4 space-y-2.5">
                {blockedMembers.map((blocked) => (
                  <div
                    key={blocked.memberId}
                    className="flex items-center justify-between gap-3 rounded-xl border border-[#E8D5B5]/10 bg-[#090708] px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-[#F5ECE0]">
                        {blocked.firstName}
                      </p>
                      <p className="text-[11px] text-[#9F9286]">
                        {new Date(blocked.blockedAt).toLocaleDateString('fr-FR')}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onUnblockMember(blocked.memberId)}
                      className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-lg border border-[#E8D5B5]/18 px-2.5 py-1.5 text-xs font-medium text-[#E8D5B5] hover:border-[#C9A461]/50 hover:bg-[#1A1216] cursor-pointer"
                    >
                      <Undo2 className="h-3 w-3 text-[#C9A461]" aria-hidden="true" />
                      Débloquer
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Documents légaux */}
          <section className="rounded-2xl border border-[#E8D5B5]/12 bg-[#120D10] p-6">
            <div className="flex items-center gap-2.5">
              <FileText className="h-4 w-4 text-[#C9A461]" aria-hidden="true" />
              <h3 className="font-display text-2xl font-semibold text-[#F5ECE0]">
                Cadre légal (France)
              </h3>
            </div>
            <div className="mt-4 flex flex-col items-start gap-2.5 text-xs">
              {(
                [
                  { key: 'cgu', label: 'Conditions générales d’utilisation (CGU)' },
                  { key: 'confidentialite', label: 'Politique de confidentialité (RGPD)' },
                  { key: 'mentions', label: 'Mentions légales (LCEN)' },
                  { key: 'charte', label: 'Charte de respect et de consentement (18+)' },
                ] as { key: LegalDocKey; label: string }[]
              ).map((doc) => (
                <button
                  key={doc.key}
                  type="button"
                  onClick={() => onOpenLegalPage(doc.key)}
                  className="text-[#C9BDAF] underline decoration-[#E8D5B5]/25 underline-offset-4 hover:text-[#F5ECE0] hover:decoration-[#C9A461] transition-colors cursor-pointer"
                >
                  {doc.label}
                </button>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
