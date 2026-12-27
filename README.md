# Entre adultes

Application web de rencontres réservée aux personnes de 18 ans et plus : profils avec photos, recherche et filtres, likes, matchs réciproques, messagerie privée, favoris, notifications, blocage/signalement, offre gratuite et offre Premium à 9,99 € TTC / mois.

## Lancer localement

```bash
npm install
npm run build   # construit le client dans dist/
npm start       # serveur Express : API + client, port process.env.PORT (3000 par défaut), écoute sur 0.0.0.0
npm test        # tests API (node --test, base SQLite temporaire)
```

## Activer les paiements Stripe (Premium à 9,99 € / mois)

L'intégration Stripe (Stripe Checkout hébergé, portail de facturation, webhooks signés) est déjà codée. Sans clés, l'application fonctionne normalement : le bouton « Souscrire » répond `503 PAYMENTS_NOT_CONFIGURED` et aucun paiement n'est déclenché, aucune activation n'est simulée.

### 1. Variables à définir (Settings → Environment variables)

| Variable | Rôle | Exemple |
| --- | --- | --- |
| `STRIPE_SECRET_KEY` | Clé secrète pour créer les sessions Checkout / Portail et vérifier les abonnements | `sk_test_…` ou `sk_live_…` |
| `STRIPE_PUBLISHABLE_KEY` | Clé publique affichée dans la réponse `GET /api/premium` | `pk_test_…` ou `pk_live_…` |
| `STRIPE_WEBHOOK_SECRET` | Secret de signature du webhook (vérification HMAC v1 côté serveur) | `whsec_…` |
| `STRIPE_PRICE_ID` (optionnel) | Identifiant d'un prix Stripe existant ; sinon un prix mensuel de 9,99 € est créé à la volée (`price_data`) | `price_…` |

Commencez par les clés de **mode test** (`sk_test_` / `pk_test_`) : carte de test `4242 4242 4242 4242`, date future, CVC/HMAC au choix.

### 2. Webhook Stripe

Dans le tableau de bord Stripe → Développeurs → Webhooks, ajoutez un endpoint :

- URL : `https://<votre-domaine>/api/stripe/webhook`
- Événements à écouter : `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.payment_failed`.
- Copiez le **signing secret** (`whsec_…`) dans `STRIPE_WEBHOOK_SECRET`.

Le webhook est la seule source d'activation ou de retrait des avantages payants : tout événement non signé ou forgé est rejeté (`400 INVALID_SIGNATURE`), les événements sont idempotents (`table stripe_events`), et l'activation n'a lieu que si le statut de l'abonnement Stripe est `active` ou `trialing`.

### 3. Portail de facturation Stripe

La résiliation et la mise à jour du moyen de paiement passent par le portail Stripe (bouton « Gérer mon abonnement »). Activez-le une fois dans Stripe → Paramètres → Portail de facturation (le retour se fait vers `/premium`).

### 4. Vérifier

1. Redéployez après avoir ajouté les variables : `GET /api/premium` renvoie alors `payment_configured: true`.
2. Connecté avec un compte gratuit, cliquez « Souscrire Premium » : Stripe Checkout s'ouvre, un paiement test déclenche les webhooks, puis le compte passe Premium (`premium.active: true`).
3. Le bouton « Gérer mon abonnement » ouvre le portail Stripe et la résiliation prend effet à la fin de la période payée.

## Sécurité

- Mots de passe hachés (scrypt salé), sessions par cookie `HttpOnly` + `SameSite=Lax`, vérifiées côté serveur sur toutes les routes privées.
- Fonctionnalités Premium (likes illimités, liste des likes, filtres avancés, boosts, absence de publicité) toujours vérifiées côté serveur.
- Aucune donnée bancaire n'est stockée par l'application.
