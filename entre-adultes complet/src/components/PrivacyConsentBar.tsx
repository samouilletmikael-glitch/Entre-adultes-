import { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import type { LegalDocKey } from '../types';

const CONSENT_STORAGE_KEY = 'entre_adultes_rgpd_notice_ack_v1';

interface PrivacyConsentBarProps {
  onOpenLegal: (key: LegalDocKey) => void;
}

export function PrivacyConsentBar({ onOpenLegal }: PrivacyConsentBarProps) {
  const [dismissed, setDismissed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(CONSENT_STORAGE_KEY) === 'accepted';
    } catch {
      return false;
    }
  });

  if (dismissed) return null;

  const handleAccept = () => {
    try {
      window.localStorage.setItem(CONSENT_STORAGE_KEY, 'accepted');
    } catch {
      // Ignorer si le stockage local est restreint.
    }
    setDismissed(true);
  };

  return (
    <div
      role="region"
      aria-label="Information vie privée et cookies fonctionnels"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-[#E8D5B5]/15 bg-[#090708]/95 backdrop-blur-lg pb-[env(safe-area-inset-bottom)]"
    >
      <div className="mx-auto flex max-w-7xl flex-col gap-2.5 px-5 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-8">
        <div className="flex items-start gap-2.5 text-xs leading-relaxed text-[#C9BDAF]">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#C9A461]" aria-hidden="true" />
          <p>
            Réservé aux personnes majeures de 18 ans et plus. Nous utilisons uniquement un stockage
            technique strictement nécessaire (aucun cookie publicitaire ni revente de données).{' '}
            <button
              type="button"
              onClick={() => onOpenLegal('confidentialite')}
              className="font-semibold text-[#E8D5B5] underline underline-offset-2 decoration-[#C9A461]/60 hover:text-[#F5ECE0] cursor-pointer"
            >
              En savoir plus (RGPD)
            </button>
          </p>
        </div>

        <button
          type="button"
          onClick={handleAccept}
          className="shrink-0 self-start rounded-lg border border-[#C9A461]/35 bg-[#1A1216] px-4 py-2 text-xs font-semibold text-[#F5ECE0] hover:border-[#C9A461]/65 hover:bg-[#23141B] transition-colors min-h-[40px] cursor-pointer sm:self-center"
        >
          J’ai compris
        </button>
      </div>
    </div>
  );
}
