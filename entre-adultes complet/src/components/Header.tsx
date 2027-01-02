import { useState } from 'react';
import { Menu, X } from 'lucide-react';
import { BrandLogo } from './BrandLogo';

interface HeaderProps {
  isAuthenticated: boolean;
  onOpenAuth: (mode: 'register' | 'login') => void;
  onOpenMemberSpace: () => void;
  onOpenSubscription: () => void;
  onNavigateHome: (sectionId?: string) => void;
}

const NAV_LINKS = [
  { href: '#rencontres', label: 'Rencontres' },
  { href: '#avantages', label: 'Avantages' },
  { href: '#etapes', label: 'Étapes' },
  { href: '#confiance', label: 'Confiance' },
];

export function Header({
  isAuthenticated,
  onOpenAuth,
  onOpenMemberSpace,
  onOpenSubscription,
  onNavigateHome,
}: HeaderProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-[#E8D5B5]/12 bg-[#090708]/88 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-8 px-5 sm:px-8">
        {/* Zone 1 : Marque seule */}
        <a
          href="#accueil"
          onClick={(e) => {
            e.preventDefault();
            setMobileMenuOpen(false);
            onNavigateHome();
          }}
          className="whitespace-nowrap shrink-0 rounded-md py-1 focus-visible:outline-[#C9A461]"
          aria-label="Entre adultes — Retour en haut"
        >
          <BrandLogo />
        </a>

        {/* Zone 2 : Navigation sobre */}
        <nav
          className="hidden md:flex items-center gap-7 text-sm font-medium text-[#C9BDAF]"
          aria-label="Navigation principale"
        >
          {NAV_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              onClick={(e) => {
                e.preventDefault();
                onNavigateHome(link.href.slice(1));
              }}
              className="whitespace-nowrap shrink-0 py-1 transition-colors duration-150 hover:text-[#F5ECE0] relative after:absolute after:bottom-0 after:left-0 after:h-px after:w-0 after:bg-[#C9A461] after:transition-all after:duration-200 hover:after:w-full"
            >
              {link.label}
            </a>
          ))}
          <button
            type="button"
            onClick={onOpenSubscription}
            className="whitespace-nowrap shrink-0 py-1 transition-colors duration-150 hover:text-[#F5ECE0] relative after:absolute after:bottom-0 after:left-0 after:h-px after:w-0 after:bg-[#C9A461] after:transition-all after:duration-200 hover:after:w-full cursor-pointer"
          >
            Abonnement
          </button>
        </nav>

        {/* Zone 3 : Une action principale */}
        <div className="flex items-center gap-3 shrink-0">
          {isAuthenticated ? (
            <button
              type="button"
              onClick={onOpenMemberSpace}
              className="accent-cta-gradient hidden sm:inline-flex items-center justify-center rounded-lg border border-[#E8D5B5]/20 px-4 py-2 text-sm font-semibold text-[#F5ECE0] transition-transform duration-150 hover:-translate-y-0.5 whitespace-nowrap shrink-0 min-h-[40px] cursor-pointer"
            >
              Mon espace
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onOpenAuth('register')}
              className="accent-cta-gradient hidden sm:inline-flex items-center justify-center rounded-lg border border-[#E8D5B5]/20 px-4 py-2 text-sm font-semibold text-[#F5ECE0] transition-transform duration-150 hover:-translate-y-0.5 whitespace-nowrap shrink-0 min-h-[40px] cursor-pointer"
            >
              S'inscrire gratuitement
            </button>
          )}

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="inline-flex md:hidden items-center justify-center rounded-lg border border-[#E8D5B5]/18 bg-[#120D10]/70 p-2 text-[#F5ECE0] hover:border-[#C9A461]/45 hover:bg-[#1A1216] transition-colors min-h-[44px] min-w-[44px] cursor-pointer"
            aria-label={mobileMenuOpen ? 'Fermer le menu' : 'Ouvrir le menu'}
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Menu mobile */}
      {mobileMenuOpen && (
        <div className="md:hidden border-t border-[#E8D5B5]/12 bg-[#0D090B]/98 backdrop-blur-xl px-5 py-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
          <nav className="flex flex-col gap-1" aria-label="Navigation mobile">
            {NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={(e) => {
                  e.preventDefault();
                  setMobileMenuOpen(false);
                  onNavigateHome(link.href.slice(1));
                }}
                className="flex min-h-[44px] items-center rounded-lg px-3 py-2.5 text-[15px] font-medium text-[#E8D5B5] hover:bg-[#1A1216] hover:text-[#F5ECE0] transition-colors"
              >
                {link.label}
              </a>
            ))}
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onOpenSubscription();
              }}
              className="flex min-h-[44px] items-center rounded-lg px-3 py-2.5 text-left text-[15px] font-medium text-[#E8D5B5] hover:bg-[#1A1216] hover:text-[#F5ECE0] transition-colors cursor-pointer"
            >
              Abonnement
            </button>
          </nav>

          <div className="mt-5 flex flex-col gap-3 border-t border-[#E8D5B5]/12 pt-5">
            {isAuthenticated ? (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenMemberSpace();
                }}
                className="accent-cta-gradient w-full rounded-lg border border-[#E8D5B5]/20 px-5 py-3 text-sm font-semibold text-[#F5ECE0] min-h-[46px] cursor-pointer"
              >
                Ouvrir mon espace
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onOpenAuth('register');
                  }}
                  className="accent-cta-gradient w-full rounded-lg border border-[#E8D5B5]/20 px-5 py-3 text-sm font-semibold text-[#F5ECE0] min-h-[46px] cursor-pointer"
                >
                  S'inscrire gratuitement
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onOpenAuth('login');
                  }}
                  className="w-full rounded-lg border border-[#E8D5B5]/22 bg-[#120D10] px-5 py-3 text-sm font-semibold text-[#F5ECE0] hover:border-[#C9A461]/50 hover:bg-[#1A1216] transition-colors min-h-[46px] cursor-pointer"
                >
                  Se connecter
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
