import { ArrowUpRight } from 'lucide-react';
import { ENCOUNTER_CATEGORIES } from '../data/content';
import type { EncounterType } from '../types';
import { SafeImage } from './SafeImage';

interface EncountersSectionProps {
  onSelectEncounter: (type: EncounterType) => void;
}

export function EncountersSection({ onSelectEncounter }: EncountersSectionProps) {
  const [featured, friendly, other] = ENCOUNTER_CATEGORIES;

  return (
    <section id="rencontres" className="relative py-20 sm:py-28">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <div className="max-w-2xl">
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-[#C9A461]">
            Trois façons de se découvrir
          </p>
          <h2 className="mt-3 font-display text-[clamp(2.1rem,3.6vw,3.15rem)] font-semibold leading-[1.1] text-[#F5ECE0]">
            Amicales, amoureuses ou autres :{' '}
            <span className="italic font-medium text-[#E8D5B5]">vous choisissez l’intention.</span>
          </h2>
          <p className="mt-4 text-[1rem] leading-[1.72] text-[#C9BDAF]">
            Chaque membre est libre d’exprimer ce qu’il recherche clairement, afin de favoriser des
            échanges sincères entre personnes qui partagent les mêmes attentes.
          </p>
        </div>

        {/* Mise en page asymétrique : 1 carte éditoriale large + 2 cartes complémentaires */}
        <div className="mt-14 space-y-8">
          {/* Mise en avant principale : Rencontres amoureuses */}
          <article className="group/card grid grid-cols-1 items-stretch overflow-hidden rounded-2xl border border-[#E8D5B5]/14 bg-[#120D10] lg:grid-cols-12">
            <div className="relative min-h-[270px] sm:min-h-[350px] overflow-hidden lg:col-span-7">
              <SafeImage
                src={featured.imageUrl}
                alt={featured.imageAlt}
                fallbackLabel={featured.title}
                className="h-full w-full object-cover object-center transition-transform duration-700 group-hover/card:scale-[1.025]"
              />
              <div
                className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#120D10]/78 via-transparent to-transparent lg:bg-gradient-to-r lg:from-transparent lg:to-[#120D10]/45"
                aria-hidden="true"
              />
            </div>

            <div className="flex flex-col justify-between p-7 sm:p-10 lg:col-span-5">
              <div>
                <p className="text-xs font-medium uppercase tracking-[0.18em] text-[#C9A461]">
                  {featured.index}. {featured.kicker}
                </p>
                <h3 className="mt-3 font-display text-3xl sm:text-[2.25rem] font-semibold leading-[1.1] text-[#F5ECE0]">
                  {featured.title}
                </h3>
                <p className="mt-4 text-[0.98rem] leading-[1.75] text-[#C9BDAF]">
                  {featured.description}
                </p>
                <p className="mt-6 text-xs text-[#9F9286]">
                  {featured.highlights.join(' · ')}
                </p>
              </div>

              <div className="mt-8 pt-6 border-t border-[#E8D5B5]/12">
                <button
                  type="button"
                  onClick={() => onSelectEncounter(featured.id)}
                  className="group inline-flex min-h-[44px] items-center gap-2 text-sm font-semibold text-[#E8D5B5] transition-colors hover:text-[#DFBC7C] cursor-pointer"
                >
                  <span>{featured.ctaLabel}</span>
                  <ArrowUpRight
                    className="w-4 h-4 text-[#C9A461] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                    aria-hidden="true"
                  />
                </button>
              </div>
            </div>
          </article>

          {/* Deuxième rangée : Amicales et Autres */}
          <div className="grid grid-cols-1 gap-8 md:grid-cols-2">
            {[friendly, other].map((category) => (
              <article
                key={category.id}
                className="group/card flex flex-col overflow-hidden rounded-2xl border border-[#E8D5B5]/14 bg-[#120D10]"
              >
                <div className="relative aspect-[4/3] w-full overflow-hidden">
                  <SafeImage
                    src={category.imageUrl}
                    alt={category.imageAlt}
                    fallbackLabel={category.title}
                    className="h-full w-full object-cover object-center transition-transform duration-700 group-hover/card:scale-[1.03]"
                  />
                  <div
                    className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#120D10]/78 via-transparent to-transparent"
                    aria-hidden="true"
                  />
                </div>

                <div className="flex flex-1 flex-col justify-between p-7 sm:p-8">
                  <div>
                    <p className="text-xs font-medium uppercase tracking-[0.18em] text-[#C9A461]">
                      {category.index}. {category.kicker}
                    </p>
                    <h3 className="mt-2.5 font-display text-3xl font-semibold leading-[1.12] text-[#F5ECE0]">
                      {category.title}
                    </h3>
                    <p className="mt-3.5 text-[0.97rem] leading-[1.72] text-[#C9BDAF]">
                      {category.description}
                    </p>
                    <p className="mt-5 text-xs text-[#9F9286]">
                      {category.highlights.join(' · ')}
                    </p>
                  </div>

                  <div className="mt-7 pt-5 border-t border-[#E8D5B5]/12">
                    <button
                      type="button"
                      onClick={() => onSelectEncounter(category.id)}
                      className="group inline-flex min-h-[44px] items-center gap-2 text-sm font-semibold text-[#E8D5B5] transition-colors hover:text-[#DFBC7C] cursor-pointer"
                    >
                      <span>{category.ctaLabel}</span>
                      <ArrowUpRight
                        className="w-4 h-4 text-[#C9A461] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                        aria-hidden="true"
                      />
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
