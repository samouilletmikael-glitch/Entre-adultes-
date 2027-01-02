import { PROCESS_STEPS } from '../data/content';

export function HowItWorksSection() {
  return (
    <section id="etapes" className="py-20 sm:py-28">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <div className="max-w-2xl">
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-[#C9A461]">
            Comment ça marche
          </p>
          <h2 className="mt-3 font-display text-[clamp(2.1rem,3.5vw,3.05rem)] font-semibold leading-[1.1] text-[#F5ECE0]">
            Trois étapes simples pour commencer à échanger.
          </h2>
        </div>

        <div className="mt-14 grid grid-cols-1 gap-10 border-t border-[#E8D5B5]/12 pt-12 md:grid-cols-3 md:gap-12">
          {PROCESS_STEPS.map((step) => (
            <div key={step.number} className="flex flex-col">
              <span className="font-display text-5xl font-medium tabular-nums text-[#C9A461]">
                0{step.number}
              </span>
              <div className="mt-4 h-px w-10 bg-[#C9A461]/45" aria-hidden="true" />
              <h3 className="mt-5 font-display text-2xl font-semibold text-[#F5ECE0]">
                {step.title}
              </h3>
              <p className="mt-3 text-[0.97rem] leading-[1.72] text-[#C9BDAF]">
                {step.description}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
