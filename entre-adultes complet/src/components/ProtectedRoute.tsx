import type { ReactNode } from 'react';
import { ArrowLeft, Lock } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

interface ProtectedRouteProps {
  children: ReactNode;
  onOpenAuth: (mode: 'register' | 'login') => void;
  onBackToHome: () => void;
}

/**
 * Protège les pages réservées aux membres authentifiés et majeurs (18+).
 * Bloque l'affichage du contenu protégé tant que la session n'est pas validée.
 */
export function ProtectedRoute({
  children,
  onOpenAuth,
  onBackToHome,
}: ProtectedRouteProps) {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center px-5 py-20">
        <div className="text-center">
          <div
            className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-[#E8D5B5]/18 border-t-[#C9A461]"
            aria-hidden="true"
          />
          <p className="mt-4 text-sm text-[#C9BDAF]">Vérification de votre session…</p>
        </div>
      </div>
    );
  }

  if (!user || !user.isAdultConfirmed) {
    return (
      <section
        className="mx-auto flex min-h-[65vh] max-w-xl flex-col items-center justify-center px-5 py-20 text-center"
        aria-labelledby="protected-route-title"
      >
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[#C9A461]/40 bg-[#23141B] text-[#DFBC7C]">
          <Lock className="h-6 w-6" aria-hidden="true" />
        </div>

        <h1
          id="protected-route-title"
          className="mt-6 font-display text-3xl sm:text-4xl font-semibold text-[#F5ECE0]"
        >
          Espace réservé aux membres (18+)
        </h1>

        <p className="mt-3 text-[0.98rem] leading-[1.72] text-[#C9BDAF]">
          Pour accéder à la découverte de membres, à votre profil et à la messagerie privée,
          veuillez vous connecter ou créer votre compte gratuit en confirmant votre majorité.
        </p>

        <div className="mt-8 flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
          <button
            type="button"
            onClick={() => onOpenAuth('login')}
            className="accent-cta-gradient inline-flex items-center justify-center rounded-xl border border-[#E8D5B5]/22 px-6 py-3 text-sm font-semibold text-[#F5ECE0] min-h-[48px] cursor-pointer"
          >
            Se connecter
          </button>
          <button
            type="button"
            onClick={() => onOpenAuth('register')}
            className="inline-flex items-center justify-center rounded-xl border border-[#E8D5B5]/22 bg-[#120D10] px-6 py-3 text-sm font-semibold text-[#F5ECE0] hover:border-[#C9A461]/55 hover:bg-[#1A1216] transition-colors min-h-[48px] cursor-pointer"
          >
            S'inscrire gratuitement
          </button>
        </div>

        <button
          type="button"
          onClick={onBackToHome}
          className="mt-7 inline-flex min-h-[40px] items-center gap-1.5 text-sm text-[#C9BDAF] hover:text-[#F5ECE0] transition-colors cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4 text-[#C9A461]" aria-hidden="true" />
          <span>Retour à la page d’accueil</span>
        </button>
      </section>
    );
  }

  return <>{children}</>;
}
