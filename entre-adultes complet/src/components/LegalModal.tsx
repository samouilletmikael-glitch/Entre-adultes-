import { useEffect } from 'react';
import { X } from 'lucide-react';
import { LEGAL_DOCUMENTS } from '../data/content';
import type { LegalDocKey } from '../types';

interface LegalModalProps {
  docKey: LegalDocKey | null;
  onClose: () => void;
}

export function LegalModal({ docKey, onClose }: LegalModalProps) {
  useEffect(() => {
    if (!docKey) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [docKey, onClose]);

  if (!docKey) return null;

  const doc = LEGAL_DOCUMENTS[docKey];

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/82 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="legal-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#E8D5B5]/18 bg-[#120D10] p-6 sm:p-8 shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-[#E8D5B5]/12 pb-5">
          <div>
            <h2
              id="legal-modal-title"
              className="font-display text-3xl font-semibold text-[#F5ECE0]"
            >
              {doc.title}
            </h2>
            <p className="mt-1.5 text-xs text-[#9F9286]">{doc.updatedAt}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-[#9F9286] hover:bg-[#1A1216] hover:text-[#F5ECE0] transition-colors min-h-[42px] min-w-[42px] flex items-center justify-center cursor-pointer shrink-0"
            aria-label="Fermer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mt-6 space-y-6">
          {doc.sections.map((section) => (
            <div key={section.heading}>
              <h3 className="font-display text-xl font-semibold text-[#E8D5B5]">
                {section.heading}
              </h3>
              <div className="mt-2 space-y-2.5 text-sm leading-[1.78] text-[#C9BDAF]">
                {section.paragraphs.map((paragraph) => (
                  <p key={paragraph}>{paragraph}</p>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="mt-8 flex justify-end border-t border-[#E8D5B5]/12 pt-5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[#E8D5B5]/22 bg-[#1A1216] px-5 py-2.5 text-sm font-semibold text-[#F5ECE0] hover:border-[#C9A461]/55 hover:bg-[#23141B] transition-colors min-h-[44px] cursor-pointer"
          >
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
}
