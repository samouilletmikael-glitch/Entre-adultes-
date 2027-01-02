-- Script SQL minimal, additif et idempotent pour activer Stripe Premium
-- sur un projet Supabase existant (« Entre adultes »).
--
-- Garanties :
-- - Ne supprime aucune table, aucune colonne, aucune ligne ni aucune donnée.
-- - Ne touche pas aux autres tables (profiles, conversations, messages, favoris, etc.) ni à Storage.
-- - Compatible avec les Edge Functions existantes :
--   stripe-webhook, create-checkout-session, create-portal-session.
-- - À exécuter manuellement dans l'éditeur SQL de votre projet Supabase.

-- ============================================================================
-- 1. TABLE public.subscriptions (création ou complétion additive)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.subscriptions (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  plan TEXT NOT NULL DEFAULT 'free' CHECK (plan IN ('free', 'premium')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (
    status IN ('active', 'trialing', 'past_due', 'canceled', 'incomplete', 'unpaid')
  ),
  billing_interval TEXT CHECK (billing_interval IN ('month', 'year')),
  stripe_customer_id TEXT UNIQUE,
  stripe_subscription_id TEXT UNIQUE,
  current_period_end TIMESTAMPTZ,
  cancel_at_period_end BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Colonnes additives si public.subscriptions existait déjà avec une structure plus ancienne
ALTER TABLE public.subscriptions ADD COLUMN IF NOT EXISTS plan TEXT NOT NULL DEFAULT 'free';
ALTER TABLE public.subscriptions ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active';
ALTER TABLE public.subscriptions ADD COLUMN IF NOT EXISTS billing_interval TEXT;
ALTER TABLE public.subscriptions ADD COLUMN IF NOT EXISTS stripe_customer_id TEXT;
ALTER TABLE public.subscriptions ADD COLUMN IF NOT EXISTS stripe_subscription_id TEXT;
ALTER TABLE public.subscriptions ADD COLUMN IF NOT EXISTS current_period_end TIMESTAMPTZ;
ALTER TABLE public.subscriptions ADD COLUMN IF NOT EXISTS cancel_at_period_end BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE public.subscriptions ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- Index uniques sécurisés sur les identifiants Stripe si absents et sans doublons existants
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_indexes
    WHERE schemaname = 'public'
      AND tablename = 'subscriptions'
      AND indexdef ILIKE '%UNIQUE%'
      AND indexdef ILIKE '%(stripe_customer_id)%'
  ) THEN
    IF EXISTS (
      SELECT 1
      FROM public.subscriptions
      WHERE stripe_customer_id IS NOT NULL
      GROUP BY stripe_customer_id
      HAVING COUNT(*) > 1
    ) THEN
      RAISE NOTICE 'Doublons détectés sur public.subscriptions.stripe_customer_id : index unique non créé (à vérifier manuellement).';
    ELSE
      CREATE UNIQUE INDEX idx_subscriptions_stripe_customer_id_unique
        ON public.subscriptions (stripe_customer_id)
        WHERE stripe_customer_id IS NOT NULL;
    END IF;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_indexes
    WHERE schemaname = 'public'
      AND tablename = 'subscriptions'
      AND indexdef ILIKE '%UNIQUE%'
      AND indexdef ILIKE '%(stripe_subscription_id)%'
  ) THEN
    IF EXISTS (
      SELECT 1
      FROM public.subscriptions
      WHERE stripe_subscription_id IS NOT NULL
      GROUP BY stripe_subscription_id
      HAVING COUNT(*) > 1
    ) THEN
      RAISE NOTICE 'Doublons détectés sur public.subscriptions.stripe_subscription_id : index unique non créé (à vérifier manuellement).';
    ELSE
      CREATE UNIQUE INDEX idx_subscriptions_stripe_subscription_id_unique
        ON public.subscriptions (stripe_subscription_id)
        WHERE stripe_subscription_id IS NOT NULL;
    END IF;
  END IF;
END $$;

-- ============================================================================
-- 2. TABLE public.stripe_webhook_events (journal d'idempotence webhook)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.stripe_webhook_events (
  event_id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.stripe_webhook_events ADD COLUMN IF NOT EXISTS event_type TEXT NOT NULL DEFAULT '';
ALTER TABLE public.stripe_webhook_events ADD COLUMN IF NOT EXISTS processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- ============================================================================
-- 3. RLS ET PRIVILÈGES MINIMAUX (SÉCURITÉ STRIPE)
-- ============================================================================

ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stripe_webhook_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.subscriptions FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.stripe_webhook_events FROM PUBLIC, anon, authenticated;

-- Lecture seule de sa propre ligne côté membre authentifié ; aucune écriture client possible
GRANT SELECT ON TABLE public.subscriptions TO authenticated;

-- Accès complet réservé au serveur (Edge Functions Stripe via service_role)
GRANT ALL ON TABLE public.subscriptions TO service_role;
GRANT ALL ON TABLE public.stripe_webhook_events TO service_role;

-- Création non destructive des politiques (sans instruction DROP)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'subscriptions'
      AND policyname = 'subscriptions_restrictive_own'
  ) THEN
    CREATE POLICY "subscriptions_restrictive_own"
      ON public.subscriptions
      AS RESTRICTIVE
      FOR ALL
      TO authenticated
      USING (auth.uid() = user_id)
      WITH CHECK (FALSE);
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'subscriptions'
      AND policyname = 'subscriptions_select_own'
  ) THEN
    CREATE POLICY "subscriptions_select_own"
      ON public.subscriptions
      FOR SELECT
      TO authenticated
      USING (auth.uid() = user_id);
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'stripe_webhook_events'
      AND policyname = 'stripe_webhook_events_deny_clients'
  ) THEN
    CREATE POLICY "stripe_webhook_events_deny_clients"
      ON public.stripe_webhook_events
      AS RESTRICTIVE
      FOR ALL
      TO anon, authenticated
      USING (FALSE)
      WITH CHECK (FALSE);
  END IF;
END $$;

-- ============================================================================
-- 4. FONCTIONS SQL DE VÉRIFICATION PREMIUM
-- ============================================================================

CREATE OR REPLACE FUNCTION public.is_user_premium(uid UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.subscriptions s
    WHERE s.user_id = uid
      AND s.plan = 'premium'
      AND s.status IN ('active', 'trialing')
      AND (s.current_period_end IS NULL OR s.current_period_end > NOW())
  );
$$;

CREATE OR REPLACE FUNCTION public.is_current_user_premium()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT CASE
    WHEN auth.uid() IS NULL THEN FALSE
    ELSE public.is_user_premium(auth.uid())
  END;
$$;

REVOKE ALL ON FUNCTION public.is_user_premium(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_user_premium(UUID) TO service_role;

REVOKE ALL ON FUNCTION public.is_current_user_premium() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_current_user_premium() TO authenticated, service_role;

-- ============================================================================
-- 5. VÉRIFICATION RAPIDE (LECTURE SEULE)
-- ============================================================================
-- Exécutez séparément si besoin :
-- SELECT tablename, rowsecurity
-- FROM pg_tables
-- WHERE schemaname = 'public'
--   AND tablename IN ('subscriptions', 'stripe_webhook_events');
--
-- SELECT policyname, tablename, cmd, permissive, roles
-- FROM pg_policies
-- WHERE schemaname = 'public'
--   AND tablename IN ('subscriptions', 'stripe_webhook_events');
