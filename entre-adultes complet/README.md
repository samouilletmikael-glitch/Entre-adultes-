# Entre adultes

Application web française de rencontres réservée aux personnes majeures de **18 ans et plus** (rencontres amicales, amoureuses et autres), conçue avec React, TypeScript, Vite, Tailwind CSS et prête à être connectée à **Supabase** et **Stripe**.

## Fonctionnalités incluses

- **Page d’accueil et navigation** : présentation responsive (fond sombre, accents violet et bleu électrique), types de rencontres, avantages, étapes et sections de confiance.
- **Authentification 18+** (`src/components/AuthModal.tsx`, `src/contexts/AuthContext.tsx`) : inscription, connexion, déconnexion, mot de passe oublié, réinitialisation, protection des routes privées (`ProtectedRoute.tsx`) et vérification stricte de la majorité (côté interface et côté base de données).
- **Profils membres et photos** (`src/components/ProfileEditor.tsx`, `src/components/ProfileDetailModal.tsx`) : prénom, âge vérifié en lecture seule, ville, description, centres d’intérêt, types de rencontre, gestion multi-photos (contrôle de signature binaire, format et dimensions), paramètres granulaires de confidentialité et aperçu public sans exposition de l’e-mail ni de la date de naissance.
- **Recherche, découverte, favoris et blocage** (`src/components/DiscoveryView.tsx`) : filtres par mot-clé, ville, tranche d’âge et type de rencontre, filtres avancés Premium, ajout aux favoris, liste des membres qui vous ont mis en favori (Premium), blocage/déblocage instantané et signalement confidentiel.
- **Messagerie privée en temps réel** (`src/components/MessagingView.tsx`) : liste des conversations, fil chronologique, compteur de messages non lus, accusés de lecture, suppression de conversation, blocage, signalement d’un message précis et synchronisation via **Supabase Realtime**.
- **Abonnements Gratuit & Premium (Stripe)** (`src/components/SubscriptionPage.tsx`) :
  - **Offre Gratuite** : profil complet, 1 photo, découverte, 10 messages / 24 h.
  - **Offre Premium** : profil mis en avant, jusqu’à 6 photos, messages illimités, filtres avancés, accès aux membres qui vous ont ajouté en favori et badge Premium.
  - Aucun paiement n’est simulé : l’activation Premium dépend exclusivement d’une confirmation webhook Stripe vérifiée côté serveur.
- **Sécurité, modération et RGPD (France)** (`src/components/SecurityModerationView.tsx`, `src/components/LegalPage.tsx`, `src/components/PrivacyConsentBar.tsx`) : anti-spam/anti-bot, modération de texte et de photos, suivi privé des signalements, export JSON des données personnelles (art. 20 RGPD), suppression définitive du compte avec confirmation écrite (`SUPPRIMER`, art. 17 RGPD) et pages dédiées CGU, Politique de confidentialité, Mentions légales (LCEN), Charte 18+ et Contact.

## Architecture du projet

- `src/components/` : interface complète (accueil, authentification, espace membre, profil, découverte, messagerie, abonnement, sécurité et pages légales).
- `src/contexts/AuthContext.tsx` : gestion de session, abonnement et actions de profil.
- `src/lib/supabase.ts` : initialisation sécurisée du client Supabase (PKCE).
- `src/services/` : contrats découplés (`contracts.ts`), adaptateur Supabase (`supabaseAdapter.ts`) et adaptateur local de test (`localAdapter.ts`).
- `src/utils/` : validation 18+, modération, anti-spam, filtres et gestion des offres.
- `supabase/schema.sql` : script SQL additif (tables, RLS strictes, bucket privé `profile-photos`, déclencheurs de sécurité et Realtime).
- `supabase/functions/create-checkout-session/` : Edge Function Stripe Checkout (authentifiée, CORS strict, anti-double abonnement).
- `supabase/functions/create-portal-session/` : Edge Function Stripe Customer Portal (gestion de carte, factures, changement de formule et annulation).
- `supabase/functions/stripe-webhook/` : Edge Function webhook Stripe (vérification de signature, idempotence, renouvellements, paiements refusés et mise à jour serveur de `public.subscriptions`).

## Variables d’environnement

Copiez `.env.example` vers `.env` (ne jamais commiter `.env`) :

```env
VITE_SUPABASE_URL=
VITE_SUPABASE_ANON_KEY=
VITE_STRIPE_CHECKOUT_URL=
VITE_STRIPE_PORTAL_URL=
```

> **Sécurité** : ne placez **jamais** `SUPABASE_SERVICE_ROLE_KEY`, `STRIPE_SECRET_KEY` ou `STRIPE_WEBHOOK_SECRET` dans une variable préfixée par `VITE_`. Ces secrets doivent être configurés uniquement dans les secrets serveur de vos Supabase Edge Functions.

## Installation et build

```bash
npm install
npm run dev      # Développement local (port 3000)
npm run lint     # Vérification TypeScript
npm run build    # Build de production dans dist/
```

## Mise en place sur votre projet Supabase existant

1. Exécutez `supabase/schema.sql` dans l’éditeur SQL de votre projet Supabase existant (script additif qui n’écrase aucune table existante).
2. Configurez `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY` (clé publique `anon` / `publishable`).
3. Dans **Authentication → URL Configuration**, renseignez votre `Site URL` et les redirections autorisées (`/#reset-password`, `/#abonnement-confirme`, `/#abonnement-annule`).
4. Pour activer les paiements réels Stripe, déployez les trois Edge Functions dans `supabase/functions/` (`create-checkout-session`, `create-portal-session`, `stripe-webhook`), renseignez les secrets serveur (`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_MONTHLY_ID`, `STRIPE_PRICE_ANNUAL_ID`, `APP_URL`, `SUPABASE_SERVICE_ROLE_KEY`), activez le Customer Portal dans Stripe et déclarez `VITE_STRIPE_CHECKOUT_URL` ainsi que `VITE_STRIPE_PORTAL_URL`.
5. Avant l’ouverture publique en France, complétez vos coordonnées réelles d’éditeur et d’hébergeur dans `src/data/content.ts` (section Mentions légales).

## Sauvegarde sur votre dépôt GitHub existant (sans écraser l’historique)

Depuis la racine du projet synchronisé :

```bash
# 1. Vérifier la branche et l'état avant tout envoi
git status

# 2. Récupérer l'historique existant du dépôt distant
git fetch origin
git pull --rebase origin main   # ou votre branche principale existante

# 3. Enregistrer et envoyer les modifications sans force-push
git add .
git commit -m "feat: sauvegarde complète Entre adultes (auth 18+, profils, messagerie, abonnements, sécurité RGPD)"
git push origin main
```

Ne jamais utiliser `git push --force` afin de préserver intégralement l’historique de votre dépôt.
