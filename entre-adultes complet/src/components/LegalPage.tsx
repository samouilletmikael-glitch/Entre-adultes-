import { ArrowLeft, FileText, Shield } from 'lucide-react';
import { LEGAL_DOCUMENTS } from '../data/content';
import type { LegalDocKey } from '../types';

interface LegalPageProps {
  docKey: LegalDocKey;
  onSelectDoc: (key: LegalDocKey) => void;
  onBack: () => void;
}

const LEGAL_TABS: { key: LegalDocKey; label: string }[] = [
  { key: 'cgu', label: 'CGU' },
  { key: 'confidentialite', label: 'Confidentialité (RGPD)' },
  { key: 'mentions', label: 'Mentions légales' },
  { key: 'charte', label: 'Charte 18+' },
  { key: 'contact', label: 'Contact' },
];

export function LegalPage({ docKey, onSelectDoc, onBack }: LegalPageProps) {
  const doc = LEGAL_DOCUMENTS[docKey];

  return (
    <div className="mx-auto w-full max-w-4xl px-5 pb-20 pt-24 sm:px-8 sm:pt-28">
      <button
        type="button"
        onClick={onBack}
        className="mb-8 inline-flex min-h-[40px] items-center gap-2 text-sm font-medium text-[#C9BDAF] transition hover:text-[#F5ECE0] cursor-pointer"
      >
        <ArrowLeft className="h-4 w-4 text-[#C9A461]" aria-hidden="true" />
        <span>Retour à l’accueil</span>
      </button>

      {/* Navigation entre les documents légaux */}
      <nav
        aria-label="Documents légaux"
        className="mb-8 flex flex-wrap gap-2 border-b border-[#E8D5B5]/12 pb-5"
      >
        {LEGAL_TABS.map((tab) => {
          const isActive = tab.key === docKey;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => onSelectDoc(tab.key)}
              aria-current={isActive ? 'page' : undefined}
              className={`rounded-xl px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap min-h-[40px] cursor-pointer ${
                isActive
                  ? 'border border-[#C9A461]/55 bg-[#23141B] text-[#F5ECE0]'
                  : 'border border-[#E8D5B5]/12 bg-[#120D10] text-[#C9BDAF] hover:border-[#C9A461]/35 hover:text-[#F5ECE0]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </nav>

      <article className="rounded-3xl border border-[#E8D5B5]/14 bg-[#120D10] p-7 sm:p-10">
        <header className="border-b border-[#E8D5B5]/12 pb-6">
          <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-[#C9A461]">
            {docKey === 'confidentialite' || docKey === 'charte' ? (
              <Shield className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>Informations réglementaires · France</span>
          </div>
          <h1 className="mt-3 font-display text-3xl font-semibold text-[#F5ECE0] sm:text-4xl">
            {doc.title}
          </h1>
          <p className="mt-2 text-xs text-[#9F9286]">{doc.updatedAt}</p>
        </header>

        <div className="mt-8 space-y-8">
          {doc.sections.map((section) => (
            <section key={section.heading}>
              <h2 className="font-display text-2xl font-semibold text-[#E8D5B5]">
                {section.heading}
              </h2>
              <div className="mt-3 space-y-3 text-sm leading-[1.82] text-[#C9BDAF] sm:text-[0.95rem]">
                {section.paragraphs.map((paragraph) => (
                  <p key={paragraph}>{paragraph}</p>
                ))}
              </div>
            </section>
          ))}
        </div>
      </article>
    </div>
  );
}
