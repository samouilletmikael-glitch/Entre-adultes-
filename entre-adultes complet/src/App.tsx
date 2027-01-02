import { useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { Header } from './components/Header';
import { HeroSection } from './components/HeroSection';
import { EncountersSection } from './components/EncountersSection';
import { AdvantagesSection } from './components/AdvantagesSection';
import { HowItWorksSection } from './components/HowItWorksSection';
import { TrustAndCtaSection } from './components/TrustAndCtaSection';
import { Footer } from './components/Footer';
import { AuthModal } from './components/AuthModal';
import { AuthToast } from './components/AuthToast';
import { LegalModal } from './components/LegalModal';
import { LegalPage } from './components/LegalPage';
import { MemberSpace } from './components/MemberSpace';
import { PrivacyConsentBar } from './components/PrivacyConsentBar';
import { ProtectedRoute } from './components/ProtectedRoute';
import { SubscriptionPage } from './components/SubscriptionPage';
import type { AuthModalMode, EncounterType, LegalDocKey } from './types';

const LEGAL_HASH_TO_KEY: Record<string, LegalDocKey> = {
  '#mentions-legales': 'mentions',
  '#confidentialite': 'confidentialite',
  '#cgu': 'cgu',
  '#charte': 'charte',
  '#contact': 'contact',
};

const LEGAL_KEY_TO_HASH: Record<LegalDocKey, string> = {
  mentions: '#mentions-legales',
  confidentialite: '#confidentialite',
  cgu: '#cgu',
  charte: '#charte',
  contact: '#contact',
};

function AppShell() {
  const {
    user,
    isPasswordRecovery,
    clearPasswordRecovery,
    feedback,
    clearFeedback,
    setFeedback,
    refreshSubscription,
  } = useAuth();
  const [view, setView] = useState<'landing' | 'member' | 'subscription' | 'legal'>(() => {
    if (typeof window !== 'undefined') {
      const hash = window.location.hash;
      if (hash === '#espace-membre') return 'member';
      if (
        hash === '#abonnement' ||
        hash === '#abonnement-confirme' ||
        hash === '#abonnement-annule'
      ) {
        return 'subscription';
      }
      if (hash in LEGAL_HASH_TO_KEY) return 'legal';
    }
    return 'landing';
  });
  const [activeLegalPage, setActiveLegalPage] = useState<LegalDocKey>(() => {
    if (typeof window !== 'undefined') {
      return LEGAL_HASH_TO_KEY[window.location.hash] ?? 'cgu';
    }
    return 'cgu';
  });
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<AuthModalMode>('register');
  const [preferredEncounter, setPreferredEncounter] = useState<EncounterType>('amoureux');
  const [memberEncounterFilter, setMemberEncounterFilter] = useState<EncounterType | 'tous'>('tous');
  const [legalDoc, setLegalDoc] = useState<LegalDocKey | null>(null);

  // Ouvrir automatiquement l'écran de nouveau mot de passe après un lien Supabase PASSWORD_RECOVERY
  useEffect(() => {
    if (isPasswordRecovery) {
      setAuthMode('reset');
      setAuthModalOpen(true);
    }
  }, [isPasswordRecovery]);

  // Afficher un message transparent au retour de Stripe sans jamais simuler d'activation Premium
  useEffect(() => {
    const hash = window.location.hash;
    if (hash === '#abonnement-confirme') {
      void refreshSubscription();
      setFeedback({
        type: 'info',
        message:
          'Retour de Stripe enregistré. L’offre Premium s’active uniquement après confirmation vérifiée du paiement par webhook Supabase.',
      });
    } else if (hash === '#abonnement-annule') {
      setFeedback({
        type: 'info',
        message: 'Souscription annulée. Aucun montant n’a été débité.',
      });
    }
  }, [refreshSubscription, setFeedback]);

  // Synchroniser l'accès direct à #espace-membre, #abonnement ou #reset-password
  useEffect(() => {
    const syncHash = () => {
      const hash = window.location.hash;
      if (hash === '#espace-membre') {
        setView('member');
      } else if (
        hash === '#abonnement' ||
        hash === '#abonnement-confirme' ||
        hash === '#abonnement-annule'
      ) {
        setView('subscription');
      } else if (hash in LEGAL_HASH_TO_KEY) {
        setActiveLegalPage(LEGAL_HASH_TO_KEY[hash]);
        setView('legal');
      } else if (hash === '#reset-password' && user) {
        setAuthMode('reset');
        setAuthModalOpen(true);
      } else if (
        !hash ||
        hash === '#accueil' ||
        hash === '#rencontres' ||
        hash === '#avantages' ||
        hash === '#etapes' ||
        hash === '#confiance'
      ) {
        setView('landing');
      }
    };
    window.addEventListener('hashchange', syncHash);
    return () => window.removeEventListener('hashchange', syncHash);
  }, [user]);

  const openAuth = (mode: AuthModalMode, encounter: EncounterType = 'amoureux') => {
    setAuthMode(mode);
    setPreferredEncounter(encounter);
    setAuthModalOpen(true);
  };

  const handleSelectEncounter = (type: EncounterType) => {
    if (user) {
      setMemberEncounterFilter(type);
      setView('member');
      window.history.replaceState(null, '', '#espace-membre');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    openAuth('register', type);
  };

  const handleNavigateHome = (sectionId?: string) => {
    setView('landing');
    if (sectionId) {
      window.history.replaceState(null, '', `#${sectionId}`);
      requestAnimationFrame(() => {
        setTimeout(() => {
          document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth' });
        }, 40);
      });
    } else {
      window.history.replaceState(null, '', '#accueil');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleOpenMemberSpace = () => {
    setMemberEncounterFilter('tous');
    setView('member');
    window.history.replaceState(null, '', '#espace-membre');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenSubscription = () => {
    setView('subscription');
    window.history.replaceState(null, '', '#abonnement');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenLegalPage = (key: LegalDocKey) => {
    setActiveLegalPage(key);
    setView('legal');
    window.history.replaceState(null, '', LEGAL_KEY_TO_HASH[key]);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen bg-[#090708] text-[#F5ECE0] flex flex-col">
      <Header
        isAuthenticated={Boolean(user)}
        onOpenAuth={(mode) => openAuth(mode)}
        onOpenMemberSpace={handleOpenMemberSpace}
        onOpenSubscription={handleOpenSubscription}
        onNavigateHome={handleNavigateHome}
      />

      <main className="flex-1">
        {view === 'member' ? (
          <ProtectedRoute
            onOpenAuth={(mode) => openAuth(mode)}
            onBackToHome={() => handleNavigateHome()}
          >
            <MemberSpace
              key={memberEncounterFilter}
              initialEncounterFilter={memberEncounterFilter}
              onBackToHome={() => handleNavigateHome()}
              onOpenLegalPage={handleOpenLegalPage}
            />
          </ProtectedRoute>
        ) : view === 'subscription' ? (
          <SubscriptionPage
            onBack={() => handleNavigateHome()}
            onOpenAuth={(mode) => openAuth(mode)}
          />
        ) : view === 'legal' ? (
          <LegalPage
            docKey={activeLegalPage}
            onSelectDoc={handleOpenLegalPage}
            onBack={() => handleNavigateHome()}
          />
        ) : (
          <>
            <HeroSection
              isAuthenticated={Boolean(user)}
              onOpenAuth={(mode) => openAuth(mode)}
              onOpenMemberSpace={handleOpenMemberSpace}
            />
            <EncountersSection onSelectEncounter={handleSelectEncounter} />
            <AdvantagesSection />
            <HowItWorksSection />
            <TrustAndCtaSection
              isAuthenticated={Boolean(user)}
              onOpenAuth={(mode) => openAuth(mode)}
              onOpenMemberSpace={handleOpenMemberSpace}
              onOpenLegal={handleOpenLegalPage}
            />
          </>
        )}
      </main>

      <Footer
        onOpenLegal={handleOpenLegalPage}
        onOpenSubscription={handleOpenSubscription}
        onNavigateHome={handleNavigateHome}
      />

      <AuthModal
        isOpen={authModalOpen}
        initialMode={authMode}
        initialEncounter={preferredEncounter}
        onClose={() => {
          setAuthModalOpen(false);
          if (isPasswordRecovery) clearPasswordRecovery();
        }}
        onAuthenticated={() => {
          setAuthModalOpen(false);
          setView('member');
          window.history.replaceState(null, '', '#espace-membre');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onOpenLegal={(key) => setLegalDoc(key)}
      />

      <LegalModal docKey={legalDoc} onClose={() => setLegalDoc(null)} />

      <PrivacyConsentBar onOpenLegal={handleOpenLegalPage} />

      <AuthToast feedback={feedback} onDismiss={clearFeedback} />
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppShell />
    </AuthProvider>
  );
}
