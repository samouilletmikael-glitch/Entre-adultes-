import { ArrowRight } from 'lucide-react';
import { TRUST_PILLARS } from '../data/content';
import type { LegalDocKey } from '../types';

interface TrustAndCtaSectionProps {
  isAuthenticated: boolean;
  onOpenAuth: (mode: 'register' | 'login') => void;
  onOpenMemberSpace: () => void;
  onOpenLegal: (key: LegalDocKey) => void;
}

export function TrustAndCtaSection({
  isAuthenticated,
  onOpenAuth,
  onOpenMemberSpace,
  onOpenLegal,
}: TrustAndCtaSectionProps) {
  return (
    <section
      id="confiance"
      className="border-t border-[#E8D5B5]/10 bg-gradient-to-b from-[#0D090B] to-[#090708] py-20 sm:py-28"
    >
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-start">
          <div className="lg:col-span-5">
            <p className="text-xs font-medium uppercase tracking-[0.2em] text-[#C9A461]">
              Confiance et respect
            </p>
            <h2 className="mt-3 font-display text-[clamp(2.1rem,3.4vw,2.95rem)] font-semibold leading-[1.1] text-[#F5ECE0]">
              Un cadre clair pour des rencontres en toute tranquillité.
            </h2>
            <p className="mt-4 text-[0.98rem] leading-[1.72] text-[#C9BDAF]">
              Votre sécurité émotionnelle et la discrétion de vos échanges guident chaque choix de
              conception d’Entre adultes.
            </p>
            <button
              type="button"
              onClick={() => onOpenLegal('charte')}
              className="mt-6 text-sm font-semibold text-[#E8D5B5] underline underline-offset-4 decoration-[#C9A461]/60 transition-colors hover:text-[#DFBC7C] cursor-pointer"
            >
              Lire la charte de respect et de consentement
            </button>
          </div>

          <div className="lg:col-span-7 grid grid-cols-1 gap-6 sm:grid-cols-3">
            {TRUST_PILLARS.map((pillar) => (
              <div
                key={pillar.title}
                className="rounded-xl border border-[#E8D5B5]/12 bg-[#120D10] p-6"
              >
                <h3 className="font-display text-xl font-semibold text-[#F5ECE0]">
                  {pillar.title}
                </h3>
                <p className="mt-3 text-sm leading-[1.7] text-[#C9BDAF]">{pillar.description}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Bandeau final d'invitation */}
        <div className="relative mt-20 overflow-hidden rounded-3xl border border-[#C9A461]/26 bg-[#140C10] px-7 py-14 text-center sm:px-12 sm:py-16">
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'radial-gradient(40rem 24rem at 18% 0%, rgba(131,30,55,0.38), transparent 65%), radial-gradient(36rem 22rem at 85% 100%, rgba(201,164,97,0.16), transparent 65%)',
            }}
            aria-hidden="true"
          />
          <div className="relative mx-auto max-w-2xl">
            <h2 className="font-display text-[clamp(2.1rem,3.6vw,3.15rem)] font-semibold leading-[1.1] text-[#F5ECE0]">
              Prêt à faire votre prochaine{' '}
              <span className="italic font-medium text-[#E8D5B5]">belle rencontre ?</span>
            </h2>
            <p className="mx-auto mt-4 max-w-lg text-[1rem] leading-[1.72] text-[#C9BDAF]">
              Rejoignez Entre adultes dès aujourd’hui, créez votre profil gratuitement et avancez au
              rythme qui vous correspond.
            </p>
            <div className="mt-9 flex flex-col items-center justify-center gap-3.5 sm:flex-row">
              {isAuthenticated ? (
                <button
                  type="button"
                  onClick={onOpenMemberSpace}
                  className="accent-cta-gradient inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-xl border border-[#E8D5B5]/22 px-7 py-3.5 text-[15px] font-semibold text-[#F5ECE0] transition-transform duration-150 hover:-translate-y-0.5 min-h-[52px] cursor-pointer"
                >
                  <span>Ouvrir mon espace membre</span>
                  <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => onOpenAuth('register')}
                    className="accent-cta-gradient inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-xl border border-[#E8D5B5]/22 px-7 py-3.5 text-[15px] font-semibold text-[#F5ECE0] transition-transform duration-150 hover:-translate-y-0.5 min-h-[52px] cursor-pointer"
                  >
                    <span>S'inscrire gratuitement</span>
                    <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenAuth('login')}
                    className="inline-flex w-full sm:w-auto items-center justify-center rounded-xl border border-[#E8D5B5]/26 bg-[#120D10]/70 px-7 py-3.5 text-[15px] font-semibold text-[#F5ECE0] transition-colors hover:border-[#C9A461]/60 hover:bg-[#1A1216] min-h-[52px] cursor-pointer"
                  >
                    Se connecter
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
