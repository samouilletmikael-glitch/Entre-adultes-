import type { LegalDocKey } from '../types';
import { BrandLogo } from './BrandLogo';

interface FooterProps {
  onOpenLegal: (key: LegalDocKey) => void;
  onOpenSubscription: () => void;
  onNavigateHome: (sectionId?: string) => void;
}

export function Footer({ onOpenLegal, onOpenSubscription, onNavigateHome }: FooterProps) {
  return (
    <footer className="border-t border-[#E8D5B5]/12 bg-[#060506] py-14 pb-[calc(3.5rem+env(safe-area-inset-bottom))]">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-12">
          <div className="md:col-span-5">
            <a
              href="#accueil"
              onClick={(e) => {
                e.preventDefault();
                onNavigateHome();
              }}
              className="inline-block"
            >
              <BrandLogo />
            </a>
            <p className="mt-4 max-w-sm text-sm leading-[1.72] text-[#9F9286]">
              Plateforme de rencontres réservée aux personnes majeures de 18 ans et plus. Des liens
              amicaux, amoureux et autres, vécus dans le respect et la confidentialité.
            </p>
          </div>

          <div className="md:col-span-3">
            <h3 className="font-display text-lg font-semibold text-[#E8D5B5]">Navigation</h3>
            <ul className="mt-4 space-y-2.5 text-sm text-[#C9BDAF]">
              {[
                { id: 'rencontres', label: 'Rencontres' },
                { id: 'avantages', label: 'Avantages' },
                { id: 'etapes', label: 'Étapes' },
                { id: 'confiance', label: 'Confiance et sécurité' },
              ].map((link) => (
                <li key={link.id}>
                  <a
                    href={`#${link.id}`}
                    onClick={(e) => {
                      e.preventDefault();
                      onNavigateHome(link.id);
                    }}
                    className="hover:text-[#F5ECE0] transition-colors"
                  >
                    {link.label}
                  </a>
                </li>
              ))}
              <li>
                <button
                  type="button"
                  onClick={onOpenSubscription}
                  className="hover:text-[#F5ECE0] transition-colors cursor-pointer"
                >
                  Abonnement
                </button>
              </li>
            </ul>
          </div>

          <div className="md:col-span-4">
            <h3 className="font-display text-lg font-semibold text-[#E8D5B5]">
              Informations légales
            </h3>
            <ul className="mt-4 space-y-2.5 text-sm text-[#C9BDAF]">
              <li>
                <button
                  type="button"
                  onClick={() => onOpenLegal('mentions')}
                  className="hover:text-[#F5ECE0] transition-colors cursor-pointer"
                >
                  Mentions légales
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onOpenLegal('confidentialite')}
                  className="hover:text-[#F5ECE0] transition-colors cursor-pointer"
                >
                  Politique de confidentialité
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onOpenLegal('cgu')}
                  className="hover:text-[#F5ECE0] transition-colors cursor-pointer"
                >
                  Conditions générales d’utilisation
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onOpenLegal('charte')}
                  className="hover:text-[#F5ECE0] transition-colors cursor-pointer"
                >
                  Charte de respect (18+)
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onOpenLegal('contact')}
                  className="hover:text-[#F5ECE0] transition-colors cursor-pointer"
                >
                  Contact
                </button>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-12 flex flex-col gap-3 border-t border-[#E8D5B5]/10 pt-8 text-xs text-[#9F9286] sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} Entre adultes. Tous droits réservés.</p>
          <p>Accès strictement interdit aux mineurs de moins de 18 ans.</p>
        </div>
      </div>
    </footer>
  );
}
