import { ArrowRight } from 'lucide-react';
import { HERO_MEDIA } from '../data/content';
import { SafeImage } from './SafeImage';

interface HeroSectionProps {
  isAuthenticated: boolean;
  onOpenAuth: (mode: 'register' | 'login') => void;
  onOpenMemberSpace: () => void;
}

export function HeroSection({
  isAuthenticated,
  onOpenAuth,
  onOpenMemberSpace,
}: HeroSectionProps) {
  return (
    <section
      id="accueil"
      className="relative overflow-hidden border-b border-[#E8D5B5]/10 pt-10 pb-16 sm:pt-14 sm:pb-24 lg:pt-20 lg:pb-28"
    >
      <div className="ambient-halo pointer-events-none absolute inset-0" aria-hidden="true" />

      <div className="relative mx-auto max-w-7xl px-5 sm:px-8">
        <div className="grid grid-cols-1 items-stretch gap-10 lg:grid-cols-12 lg:gap-14">
          {/* Colonne texte principale */}
          <div className="flex flex-col justify-center lg:col-span-6 lg:pr-4">
            <p className="inline-flex items-center gap-3 text-xs font-medium uppercase tracking-[0.2em] text-[#C9A461]">
              <span className="h-px w-7 bg-[#C9A461]/70" aria-hidden="true" />
              <span>Réservé aux majeurs · 18 ans et plus</span>
            </p>

            <h1 className="mt-6 max-w-xl font-display text-[clamp(2.75rem,5.4vw,4.65rem)] font-semibold leading-[1.03] tracking-[-0.015em] text-[#F5ECE0]">
              Faites de belles rencontres,{' '}
              <span className="italic font-medium text-[#E8D5B5]">à votre façon.</span>
            </h1>

            <p className="mt-6 max-w-lg text-[1.04rem] leading-[1.75] text-[#C9BDAF]">
              Un espace moderne, chaleureux et confidentiel pour dialoguer entre adultes. Que vous
              souhaitiez nouer une belle amitié, vivre une histoire amoureuse ou explorer d’autres
              complicités, avancez librement et à votre rythme.
            </p>

            <div className="mt-9 flex flex-col gap-3.5 sm:flex-row sm:items-center">
              {isAuthenticated ? (
                <button
                  type="button"
                  onClick={onOpenMemberSpace}
                  className="accent-cta-gradient inline-flex items-center justify-center gap-2.5 rounded-xl border border-[#E8D5B5]/22 px-7 py-3.5 text-[15px] font-semibold text-[#F5ECE0] transition-transform duration-150 hover:-translate-y-0.5 whitespace-nowrap min-h-[52px] cursor-pointer"
                >
                  <span>Accéder à mon espace</span>
                  <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => onOpenAuth('register')}
                    className="accent-cta-gradient inline-flex items-center justify-center gap-2.5 rounded-xl border border-[#E8D5B5]/22 px-7 py-3.5 text-[15px] font-semibold text-[#F5ECE0] transition-transform duration-150 hover:-translate-y-0.5 whitespace-nowrap min-h-[52px] cursor-pointer"
                  >
                    <span>S'inscrire gratuitement</span>
                    <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    onClick={() => onOpenAuth('login')}
                    className="inline-flex items-center justify-center rounded-xl border border-[#E8D5B5]/24 bg-[#120D10]/80 px-7 py-3.5 text-[15px] font-semibold text-[#F5ECE0] transition-colors duration-150 hover:border-[#C9A461]/60 hover:bg-[#1A1216] whitespace-nowrap min-h-[52px] cursor-pointer"
                  >
                    Se connecter
                  </button>
                </>
              )}
            </div>

            <div className="mt-10 flex flex-wrap items-center gap-x-3 gap-y-2 text-[13px] text-[#9F9286]">
              <span>Inscription gratuite</span>
              <span className="text-[#C9A461]/70" aria-hidden="true">·</span>
              <span>Échanges confidentiels</span>
              <span className="text-[#C9A461]/70" aria-hidden="true">·</span>
              <span>Communauté respectueuse</span>
            </div>
          </div>

          {/* Colonne visuelle éditoriale */}
          <div className="lg:col-span-6">
            <div className="relative h-full min-h-[320px] sm:min-h-[400px] lg:min-h-[500px] overflow-hidden rounded-2xl border border-[#E8D5B5]/16 bg-[#120D10] shadow-[0_32px_70px_-32px_rgba(0,0,0,0.85)]">
              <SafeImage
                src={HERO_MEDIA.imageUrl}
                alt={HERO_MEDIA.imageAlt}
                fallbackLabel="Des moments authentiques entre adultes"
                className="h-full w-full object-cover object-center transition-transform duration-700 hover:scale-[1.02]"
              />
              <div
                className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#090708]/88 via-[#1B090F]/22 to-transparent"
                aria-hidden="true"
              />
              <div className="pointer-events-none absolute inset-3 rounded-xl border border-[#E8D5B5]/12" aria-hidden="true" />
              <div className="absolute inset-x-0 bottom-0 p-6 sm:p-9">
                <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-[#DFBC7C]">
                  Paris · Lyon · Bordeaux · Lille et partout ailleurs
                </p>
                <p className="mt-2 max-w-md font-display text-2xl sm:text-[1.75rem] font-medium leading-tight text-[#F5ECE0]">
                  Des affinités choisies, sans bruit ni pression.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
