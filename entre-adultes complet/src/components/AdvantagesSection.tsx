import { ADVANTAGES, COMMITMENT_METRICS } from '../data/content';

export function AdvantagesSection() {
  return (
    <section
      id="avantages"
      className="border-y border-[#E8D5B5]/10 bg-[#0D090B] py-20 sm:py-28"
    >
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <div className="grid grid-cols-1 gap-12 lg:grid-cols-12 lg:gap-16">
          <div className="lg:col-span-5">
            <p className="text-xs font-medium uppercase tracking-[0.2em] text-[#C9A461]">
              Pourquoi choisir Entre adultes
            </p>
            <h2 className="mt-3 font-display text-[clamp(2.1rem,3.5vw,3.05rem)] font-semibold leading-[1.1] text-[#F5ECE0]">
              Une plateforme pensée pour la sérénité et l’authenticité.
            </h2>
            <p className="mt-5 text-[1rem] leading-[1.75] text-[#C9BDAF]">
              Nous avons imaginé une alternative plus calme et plus respectueuse aux applications de
              rencontre classiques. Ici, la clarté des intentions et la protection de votre intimité
              passent avant tout.
            </p>
          </div>

          <div className="lg:col-span-7 divide-y divide-[#E8D5B5]/12 border-y border-[#E8D5B5]/12">
            {ADVANTAGES.map((item) => (
              <div key={item.index} className="grid grid-cols-1 gap-3 py-7 sm:grid-cols-12 sm:gap-6">
                <div className="sm:col-span-2">
                  <span className="font-display text-2xl font-semibold tabular-nums text-[#C9A461]">
                    {item.index}
                  </span>
                </div>
                <div className="sm:col-span-10">
                  <h3 className="font-display text-2xl font-semibold text-[#F5ECE0]">
                    {item.title}
                  </h3>
                  <p className="mt-2.5 text-[0.97rem] leading-[1.72] text-[#C9BDAF]">
                    {item.description}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Repères chiffrés sobres */}
        <div className="mt-16 grid grid-cols-2 gap-8 border-t border-[#E8D5B5]/12 pt-12 lg:grid-cols-4">
          {COMMITMENT_METRICS.map((metric) => (
            <div key={metric.label}>
              <p className="font-display text-4xl sm:text-5xl font-semibold tracking-[-0.01em] tabular-nums text-[#E8D5B5]">
                {metric.value}
              </p>
              <p className="mt-2 text-sm text-[#9F9286]">{metric.label}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
