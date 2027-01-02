-- Schéma SQL complet, additif et idempotent pour « Entre adultes » (Supabase / PostgreSQL).
-- Ne supprime aucune table, aucune colonne ni aucune donnée existante.
-- Conçu pour fonctionner à la fois sur une base vierge et sur un projet Supabase existant.
-- À exécuter manuellement dans l'éditeur SQL de votre projet Supabase.
--
-- Remarques d'architecture :
-- 1. Toutes les tables sont créées avant les fonctions, vues, politiques RLS et Storage qui y font référence.
-- 2. Les schémas de public.subscriptions et public.stripe_webhook_events restent strictement compatibles
--    avec les Edge Functions Stripe existantes (stripe-webhook, create-checkout-session, create-portal-session).
-- 3. Les tables sensibles (subscriptions, stripe_webhook_events, moderation_queue, message_quota_log)
--    sont protégées par révocation explicite des privilèges et politiques restrictives.

-- ============================================================================
-- 1. TABLES, COLONNES ADDITIVES, CONTRAINTES ET INDEX
-- ============================================================================

-- 1.1 Profils des membres majeurs (18+)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  first_name TEXT NOT NULL CHECK (char_length(trim(first_name)) >= 2),
  birth_date DATE NOT NULL CHECK (birth_date <= (CURRENT_DATE - INTERVAL '18 years')),
  city TEXT NOT NULL DEFAULT '',
  bio TEXT NOT NULL DEFAULT '',
  encounter_types TEXT[] NOT NULL DEFAULT ARRAY['amoureux']::TEXT[],
  interests TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  photo_url TEXT,
  photos JSONB NOT NULL DEFAULT '[]'::JSONB,
  is_adult_confirmed BOOLEAN NOT NULL DEFAULT TRUE CHECK (is_adult_confirmed = TRUE),
  visibility TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'discret')),
  show_age BOOLEAN NOT NULL DEFAULT TRUE,
  show_city BOOLEAN NOT NULL DEFAULT TRUE,
  show_photos BOOLEAN NOT NULL DEFAULT TRUE,
  allow_messages BOOLEAN NOT NULL DEFAULT TRUE,
  is_suspended BOOLEAN NOT NULL DEFAULT FALSE,
  moderation_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Colonnes additives si la table public.profiles existait déjà
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS photos JSONB NOT NULL DEFAULT '[]'::JSONB;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS show_age BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS show_city BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS show_photos BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS allow_messages BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS is_suspended BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS moderation_note TEXT;

CREATE INDEX IF NOT EXISTS idx_profiles_visible_order
  ON public.profiles (visibility, is_suspended, is_adult_confirmed, updated_at DESC);

-- 1.2 Abonnements Stripe (synchronisés exclusivement côté serveur par service_role)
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

-- 1.3 Journal d'idempotence des webhooks Stripe (strictement réservé au service_role)
CREATE TABLE IF NOT EXISTS public.stripe_webhook_events (
  event_id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 1.4 Favoris privés des membres
CREATE TABLE IF NOT EXISTS public.member_favorites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  favorite_member_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, favorite_member_id)
);

CREATE INDEX IF NOT EXISTS idx_member_favorites_target
  ON public.member_favorites (favorite_member_id, created_at DESC);

-- 1.5 Membres bloqués (doit être créé avant les fonctions de projection et Storage)
CREATE TABLE IF NOT EXISTS public.member_blocks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  blocker_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  blocked_member_id TEXT NOT NULL,
  member_first_name TEXT NOT NULL DEFAULT 'Membre',
  member_city TEXT,
  member_initials TEXT NOT NULL DEFAULT 'EA',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (blocker_id, blocked_member_id)
);

CREATE INDEX IF NOT EXISTS idx_member_blocks_reverse
  ON public.member_blocks (blocked_member_id, blocker_id);

-- 1.6 Signalements de modération (confidentiels)
CREATE TABLE IF NOT EXISTS public.member_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  reported_member_id TEXT NOT NULL,
  reported_member_name TEXT,
  target_type TEXT NOT NULL DEFAULT 'profile' CHECK (target_type IN ('profile', 'message')),
  target_message_id TEXT,
  conversation_id TEXT,
  message_excerpt TEXT CHECK (message_excerpt IS NULL OR char_length(message_excerpt) <= 500),
  reason TEXT NOT NULL CHECK (reason IN (
    'profil_suspect',
    'comportement_irrespectueux',
    'contenu_inapproprie',
    'spam_sollicitation',
    'doute_majorite',
    'autre'
  )),
  details TEXT NOT NULL DEFAULT '' CHECK (char_length(details) <= 1000),
  status TEXT NOT NULL DEFAULT 'en_attente' CHECK (
    status IN ('en_attente', 'en_cours', 'traite', 'classe')
  ),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Colonnes additives si la table public.member_reports existait déjà
ALTER TABLE public.member_reports ADD COLUMN IF NOT EXISTS reported_member_name TEXT;
ALTER TABLE public.member_reports ADD COLUMN IF NOT EXISTS target_type TEXT NOT NULL DEFAULT 'profile';
ALTER TABLE public.member_reports ADD COLUMN IF NOT EXISTS target_message_id TEXT;
ALTER TABLE public.member_reports ADD COLUMN IF NOT EXISTS conversation_id TEXT;
ALTER TABLE public.member_reports ADD COLUMN IF NOT EXISTS message_excerpt TEXT;
ALTER TABLE public.member_reports ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'en_attente';

-- Contraintes additives sécurisées (NOT VALID afin de ne jamais bloquer des lignes historiques existantes)
DO $$
BEGIN
  ALTER TABLE public.member_reports
    ADD CONSTRAINT member_reports_target_type_chk
    CHECK (target_type IN ('profile', 'message')) NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE public.member_reports
    ADD CONSTRAINT member_reports_status_chk
    CHECK (status IN ('en_attente', 'en_cours', 'traite', 'classe')) NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE public.member_reports
    ADD CONSTRAINT member_reports_message_excerpt_len_chk
    CHECK (message_excerpt IS NULL OR char_length(message_excerpt) <= 500) NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE public.member_reports
    ADD CONSTRAINT member_reports_details_len_chk
    CHECK (char_length(details) <= 1000) NOT VALID;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS idx_member_reports_reporter_created
  ON public.member_reports (reporter_id, created_at DESC);

-- 1.7 File de modération (strictement réservée au service_role)
CREATE TABLE IF NOT EXISTS public.moderation_queue (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  content_type TEXT NOT NULL CHECK (content_type IN ('photo', 'profile_bio', 'message')),
  reference_id TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'en_attente' CHECK (status IN ('en_attente', 'approuve', 'rejete')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewed_at TIMESTAMPTZ
);

-- 1.8 Messagerie privée
CREATE TABLE IF NOT EXISTS public.conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  participant_a UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  participant_b UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (participant_a <> participant_b),
  UNIQUE (participant_a, participant_b)
);

CREATE TABLE IF NOT EXISTS public.messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  content TEXT NOT NULL CHECK (char_length(trim(content)) BETWEEN 1 AND 2000),
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_conversations_participants
  ON public.conversations (participant_a, participant_b, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_messages_conversation_created
  ON public.messages (conversation_id, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_messages_sender_created
  ON public.messages (sender_id, created_at DESC);

-- 1.9 Journal persistant des quotas de messages (strictement réservé au serveur / triggers)
-- Empêche la réinitialisation du quota gratuit (10 messages / 24 h) ou de la limite anti-rafale
-- (10 messages / minute) par suppression de conversation ou de message.
CREATE TABLE IF NOT EXISTS public.message_quota_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  conversation_id UUID,
  message_id UUID,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_message_quota_log_user_sent
  ON public.message_quota_log (user_id, sent_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_message_quota_log_message_id
  ON public.message_quota_log (message_id)
  WHERE message_id IS NOT NULL;

-- Reprise idempotente des messages envoyés durant les dernières 24 heures
INSERT INTO public.message_quota_log (user_id, conversation_id, message_id, sent_at)
SELECT m.sender_id, m.conversation_id, m.id, m.created_at
FROM public.messages m
WHERE m.created_at >= NOW() - INTERVAL '24 hours'
ON CONFLICT (message_id) WHERE message_id IS NOT NULL DO NOTHING;

-- ============================================================================
-- 2. FONCTIONS UTILITAIRES ET DE SÉCURITÉ (TOUTES LES TABLES EXISTENT)
-- ============================================================================

-- 2.1 Détection fiable du contexte service_role ou administration directe SQL Editor
-- (jamais exposée aux rôles clients anon / authenticated)
CREATE OR REPLACE FUNCTION public.is_service_or_admin_context()
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role TEXT := NULLIF(current_setting('request.jwt.claim.role', TRUE), '');
  v_claims_text TEXT;
BEGIN
  IF v_role = 'service_role' THEN
    RETURN TRUE;
  END IF;

  IF v_role IS NULL THEN
    v_claims_text := NULLIF(current_setting('request.jwt.claims', TRUE), '');
    IF v_claims_text IS NOT NULL THEN
      BEGIN
        v_role := NULLIF((v_claims_text::JSONB) ->> 'role', '');
      EXCEPTION WHEN invalid_text_representation THEN
        v_role := NULL;
      END;
    END IF;
  END IF;

  IF v_role = 'service_role' THEN
    RETURN TRUE;
  END IF;

  -- Exécution manuelle côté éditeur SQL Supabase (aucun JWT client présent)
  IF v_role IS NULL AND auth.uid() IS NULL AND session_user IN ('postgres', 'supabase_admin') THEN
    RETURN TRUE;
  END IF;

  RETURN FALSE;
END;
$$;

-- 2.2 Vérification serveur du statut Premium (interne uniquement : non callable arbitrairement par les clients)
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

-- 2.3 Vérification sécurisée du statut Premium pour l'utilisateur courant uniquement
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

-- 2.4 Vérification d'accès aux photos Storage (contourne la RLS de profiles/member_blocks de manière contrôlée)
CREATE OR REPLACE FUNCTION public.can_view_profile_photo(object_name TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_viewer_id UUID := auth.uid();
  v_folders TEXT[];
  v_owner_text TEXT;
BEGIN
  IF v_viewer_id IS NULL OR object_name IS NULL OR char_length(trim(object_name)) = 0 THEN
    RETURN FALSE;
  END IF;

  v_folders := storage.foldername(object_name);
  IF v_folders IS NULL OR array_length(v_folders, 1) <> 1 THEN
    RETURN FALSE;
  END IF;

  v_owner_text := v_folders[1];
  IF v_owner_text IS NULL OR v_owner_text = '' THEN
    RETURN FALSE;
  END IF;

  -- Le propriétaire peut toujours consulter ses propres photos
  IF v_owner_text = v_viewer_id::TEXT THEN
    RETURN TRUE;
  END IF;

  -- Le membre qui consulte doit être majeur confirmé et non suspendu
  IF NOT EXISTS (
    SELECT 1
    FROM public.profiles self_p
    WHERE self_p.id = v_viewer_id
      AND self_p.is_adult_confirmed = TRUE
      AND self_p.is_suspended = FALSE
  ) THEN
    RETURN FALSE;
  END IF;

  -- Photo visible uniquement si profil public, photos autorisées, non suspendu et aucun blocage dans les deux sens
  RETURN EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id::TEXT = v_owner_text
      AND p.visibility = 'public'
      AND p.show_photos = TRUE
      AND p.is_adult_confirmed = TRUE
      AND p.is_suspended = FALSE
      AND NOT EXISTS (
        SELECT 1
        FROM public.member_blocks b
        WHERE (b.blocker_id = v_viewer_id AND b.blocked_member_id = p.id::TEXT)
           OR (b.blocker_id::TEXT = p.id::TEXT AND b.blocked_member_id = v_viewer_id::TEXT)
      )
  );
END;
$$;

-- 2.5 Vérification complète avant création d'une conversation privée
-- Contrôle : identité, ordre canonique, majorité, non-suspension, allow_messages du destinataire, blocages bidirectionnels.
CREATE OR REPLACE FUNCTION public.can_initiate_conversation(p_participant_a UUID, p_participant_b UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_recipient_id UUID;
BEGIN
  IF v_uid IS NULL
     OR p_participant_a IS NULL
     OR p_participant_b IS NULL
     OR p_participant_a = p_participant_b
     OR p_participant_a >= p_participant_b THEN
    RETURN FALSE;
  END IF;

  IF v_uid <> p_participant_a AND v_uid <> p_participant_b THEN
    RETURN FALSE;
  END IF;

  v_recipient_id := CASE WHEN v_uid = p_participant_a THEN p_participant_b ELSE p_participant_a END;

  -- Expéditeur actif, majeur et non suspendu
  IF NOT EXISTS (
    SELECT 1
    FROM public.profiles self_p
    WHERE self_p.id = v_uid
      AND self_p.is_adult_confirmed = TRUE
      AND self_p.is_suspended = FALSE
  ) THEN
    RETURN FALSE;
  END IF;

  -- Destinataire actif, majeur, non suspendu et acceptant les messages
  IF NOT EXISTS (
    SELECT 1
    FROM public.profiles target_p
    WHERE target_p.id = v_recipient_id
      AND target_p.is_adult_confirmed = TRUE
      AND target_p.is_suspended = FALSE
      AND target_p.allow_messages = TRUE
  ) THEN
    RETURN FALSE;
  END IF;

  -- Aucun blocage dans les deux sens
  IF EXISTS (
    SELECT 1
    FROM public.member_blocks b
    WHERE (b.blocker_id = p_participant_a AND b.blocked_member_id = p_participant_b::TEXT)
       OR (b.blocker_id = p_participant_b AND b.blocked_member_id = p_participant_a::TEXT)
  ) THEN
    RETURN FALSE;
  END IF;

  RETURN TRUE;
END;
$$;

-- 2.6 Vérification complète avant l'envoi d'un message privé dans une conversation existante
CREATE OR REPLACE FUNCTION public.can_send_to_conversation(p_conversation_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_participant_a UUID;
  v_participant_b UUID;
  v_recipient_id UUID;
BEGIN
  IF v_uid IS NULL OR p_conversation_id IS NULL THEN
    RETURN FALSE;
  END IF;

  SELECT c.participant_a, c.participant_b
  INTO v_participant_a, v_participant_b
  FROM public.conversations c
  WHERE c.id = p_conversation_id;

  IF NOT FOUND THEN
    RETURN FALSE;
  END IF;

  IF v_uid <> v_participant_a AND v_uid <> v_participant_b THEN
    RETURN FALSE;
  END IF;

  v_recipient_id := CASE WHEN v_uid = v_participant_a THEN v_participant_b ELSE v_participant_a END;

  -- Expéditeur majeur et non suspendu
  IF NOT EXISTS (
    SELECT 1
    FROM public.profiles self_p
    WHERE self_p.id = v_uid
      AND self_p.is_adult_confirmed = TRUE
      AND self_p.is_suspended = FALSE
  ) THEN
    RETURN FALSE;
  END IF;

  -- Destinataire majeur, non suspendu et acceptant toujours les messages
  IF NOT EXISTS (
    SELECT 1
    FROM public.profiles target_p
    WHERE target_p.id = v_recipient_id
      AND target_p.is_adult_confirmed = TRUE
      AND target_p.is_suspended = FALSE
      AND target_p.allow_messages = TRUE
  ) THEN
    RETURN FALSE;
  END IF;

  -- Aucun blocage dans les deux sens
  IF EXISTS (
    SELECT 1
    FROM public.member_blocks b
    WHERE (b.blocker_id = v_participant_a AND b.blocked_member_id = v_participant_b::TEXT)
       OR (b.blocker_id = v_participant_b AND b.blocked_member_id = v_participant_a::TEXT)
  ) THEN
    RETURN FALSE;
  END IF;

  RETURN TRUE;
END;
$$;

-- ============================================================================
-- 3. FONCTIONS DE TRIGGERS ET TRIGGERS
-- ============================================================================

-- 3.1 Mise à jour automatique de updated_at sur public.profiles
CREATE OR REPLACE FUNCTION public.handle_profile_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_profile_updated_at();

-- 3.2 Invariants de sécurité sur public.profiles (champs sensibles + limite photos serveur)
CREATE OR REPLACE FUNCTION public.enforce_profile_security_invariants()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_photo_count INTEGER;
  v_max_photos INTEGER;
BEGIN
  IF NOT public.is_service_or_admin_context() THEN
    IF TG_OP = 'INSERT' THEN
      NEW.is_adult_confirmed := TRUE;
      NEW.is_suspended := FALSE;
      NEW.moderation_note := NULL;
      IF NEW.birth_date > (CURRENT_DATE - INTERVAL '18 years')
         OR NEW.birth_date < (CURRENT_DATE - INTERVAL '120 years') THEN
        RAISE EXCEPTION 'Date de naissance invalide : accès réservé aux personnes majeures de 18 ans et plus.';
      END IF;
    ELSIF TG_OP = 'UPDATE' THEN
      NEW.id := OLD.id;
      NEW.birth_date := OLD.birth_date;
      NEW.is_adult_confirmed := OLD.is_adult_confirmed;
      NEW.is_suspended := OLD.is_suspended;
      NEW.moderation_note := OLD.moderation_note;
      NEW.created_at := OLD.created_at;
    END IF;

    IF jsonb_typeof(NEW.photos) <> 'array' THEN
      RAISE EXCEPTION 'Format des photos de profil invalide.';
    END IF;

    v_photo_count := jsonb_array_length(NEW.photos);
    v_max_photos := CASE WHEN public.is_user_premium(NEW.id) THEN 6 ELSE 1 END;
    IF v_photo_count > v_max_photos THEN
      RAISE EXCEPTION 'Limite de photos atteinte (% maximum pour votre offre actuelle).', v_max_photos;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_security_invariants ON public.profiles;
CREATE TRIGGER trg_profiles_security_invariants
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_profile_security_invariants();

-- 3.3 Création automatique du profil lors d'une inscription Auth (contrôle 18+ serveur)
CREATE OR REPLACE FUNCTION public.handle_new_adult_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_birth_date_text TEXT;
  v_birth_date DATE;
  v_first_name TEXT;
  v_encounter TEXT;
BEGIN
  v_birth_date_text := NULLIF(trim(NEW.raw_user_meta_data ->> 'birth_date'), '');
  IF v_birth_date_text IS NULL THEN
    RAISE EXCEPTION 'Date de naissance requise : inscription strictement réservée aux personnes majeures de 18 ans et plus.';
  END IF;

  BEGIN
    v_birth_date := v_birth_date_text::DATE;
  EXCEPTION WHEN others THEN
    RAISE EXCEPTION 'Date de naissance invalide : inscription strictement réservée aux personnes majeures de 18 ans et plus.';
  END;

  v_first_name := left(COALESCE(NULLIF(trim(NEW.raw_user_meta_data ->> 'first_name'), ''), 'Membre'), 50);
  IF char_length(v_first_name) < 2 THEN
    v_first_name := 'Membre';
  END IF;

  v_encounter := COALESCE(NULLIF(trim(NEW.raw_user_meta_data ->> 'preferred_encounter'), ''), 'amoureux');
  IF v_encounter NOT IN ('amical', 'amoureux', 'autre') THEN
    v_encounter := 'amoureux';
  END IF;

  IF v_birth_date > (CURRENT_DATE - INTERVAL '18 years')
     OR v_birth_date < (CURRENT_DATE - INTERVAL '120 years') THEN
    RAISE EXCEPTION 'Inscription strictement réservée aux personnes majeures de 18 ans et plus.';
  END IF;

  INSERT INTO public.profiles (
    id,
    first_name,
    birth_date,
    encounter_types,
    is_adult_confirmed
  )
  VALUES (
    NEW.id,
    v_first_name,
    v_birth_date,
    ARRAY[v_encounter],
    TRUE
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created_adult ON auth.users;
CREATE TRIGGER on_auth_user_created_adult
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_adult_user();

-- 3.4 Verrouillage des mises à jour client sur public.messages (seul read_at peut être renseigné une fois)
CREATE OR REPLACE FUNCTION public.restrict_message_update_to_read_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_service_or_admin_context() THEN
    IF NEW.id <> OLD.id
       OR NEW.conversation_id <> OLD.conversation_id
       OR NEW.sender_id <> OLD.sender_id
       OR NEW.content <> OLD.content
       OR NEW.created_at <> OLD.created_at THEN
      RAISE EXCEPTION 'Seul le statut de lecture peut être mis à jour sur un message privé.';
    END IF;

    IF OLD.read_at IS NOT NULL AND NEW.read_at IS DISTINCT FROM OLD.read_at THEN
      RAISE EXCEPTION 'Un message déjà marqué comme lu ne peut pas être modifié.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_restrict_message_update ON public.messages;
CREATE TRIGGER trg_restrict_message_update
  BEFORE UPDATE ON public.messages
  FOR EACH ROW
  EXECUTE FUNCTION public.restrict_message_update_to_read_at();

-- 3.5 Contrôle atomique anti-rafale (10 msg/min) et quota quotidien gratuit (10 msg/24h)
-- Utilise un verrou transactionnel par expéditeur + le journal persistant message_quota_log.
CREATE OR REPLACE FUNCTION public.enforce_message_limits_and_quota()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_recent_minute_count INTEGER;
  v_recent_day_count INTEGER;
BEGIN
  IF public.is_service_or_admin_context() THEN
    RETURN NEW;
  END IF;

  IF NEW.sender_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Action non autorisée sur ce message.';
  END IF;

  -- Sérialise les insertions concurrentes du même expéditeur jusqu'à la fin de la transaction
  PERFORM pg_advisory_xact_lock(hashtext('ea_msg_quota:' || NEW.sender_id::TEXT));

  -- Anti-rafale : 10 messages / minute maximum (tous membres)
  SELECT COUNT(*)
  INTO v_recent_minute_count
  FROM public.message_quota_log q
  WHERE q.user_id = NEW.sender_id
    AND q.sent_at >= NOW() - INTERVAL '1 minute';

  IF v_recent_minute_count >= 10 THEN
    RAISE EXCEPTION 'Envoi trop rapide : par mesure anti-spam, veuillez patienter une minute.';
  END IF;

  -- Quota gratuit : 10 messages / 24 heures glissantes (non réinitialisable par suppression de conversation)
  IF NOT public.is_user_premium(NEW.sender_id) THEN
    SELECT COUNT(*)
    INTO v_recent_day_count
    FROM public.message_quota_log q
    WHERE q.user_id = NEW.sender_id
      AND q.sent_at >= NOW() - INTERVAL '24 hours';

    IF v_recent_day_count >= 10 THEN
      RAISE EXCEPTION 'Limite quotidienne atteinte (10 messages par 24 h avec l’offre Gratuite). Passez à Premium pour échanger sans limite.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- Supprime l'ancien trigger non atomique s'il existait
DROP TRIGGER IF EXISTS trg_message_rate_limit ON public.messages;
DROP TRIGGER IF EXISTS trg_message_limits_and_quota ON public.messages;
CREATE TRIGGER trg_message_limits_and_quota
  BEFORE INSERT ON public.messages
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_message_limits_and_quota();

-- 3.6 Journalisation post-insertion du quota + actualisation de updated_at sur la conversation
CREATE OR REPLACE FUNCTION public.handle_new_private_message()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.message_quota_log (user_id, conversation_id, message_id, sent_at)
  VALUES (NEW.sender_id, NEW.conversation_id, NEW.id, NEW.created_at)
  ON CONFLICT (message_id) WHERE message_id IS NOT NULL DO NOTHING;

  -- Purge légère des entrées anciennes de plus de 7 jours pour cet utilisateur
  DELETE FROM public.message_quota_log
  WHERE user_id = NEW.sender_id
    AND sent_at < NOW() - INTERVAL '7 days';

  UPDATE public.conversations
  SET updated_at = GREATEST(updated_at, NEW.created_at)
  WHERE id = NEW.conversation_id;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_new_private_message ON public.messages;
CREATE TRIGGER trg_new_private_message
  AFTER INSERT ON public.messages
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_private_message();

-- 3.7 Anti-spam atomique et validation de cohérence sur public.member_reports
CREATE OR REPLACE FUNCTION public.enforce_report_rate_limit()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_recent_reports INTEGER;
  v_conv_id UUID;
  v_msg_id UUID;
BEGIN
  IF NOT public.is_service_or_admin_context() THEN
    -- Force toujours le statut initial côté serveur
    NEW.status := 'en_attente';
    NEW.created_at := NOW();

    IF NEW.reported_member_id IS NULL OR trim(NEW.reported_member_id) = '' THEN
      RAISE EXCEPTION 'Membre signalé invalide.';
    END IF;

    IF NEW.reported_member_id = NEW.reporter_id::TEXT THEN
      RAISE EXCEPTION 'Vous ne pouvez pas signaler votre propre profil.';
    END IF;

    -- Vérifie la légitimité de la conversation et du message ciblés
    IF NEW.target_type = 'message' THEN
      IF NEW.conversation_id IS NOT NULL AND trim(NEW.conversation_id) <> '' THEN
        BEGIN
          v_conv_id := NEW.conversation_id::UUID;
        EXCEPTION WHEN invalid_text_representation THEN
          RAISE EXCEPTION 'Identifiant de conversation invalide pour ce signalement.';
        END;

        IF NOT EXISTS (
          SELECT 1
          FROM public.conversations c
          WHERE c.id = v_conv_id
            AND (c.participant_a = NEW.reporter_id OR c.participant_b = NEW.reporter_id)
        ) THEN
          RAISE EXCEPTION 'Vous ne pouvez signaler que des messages issus de vos propres conversations.';
        END IF;

        IF NEW.target_message_id IS NOT NULL AND trim(NEW.target_message_id) <> '' THEN
          BEGIN
            v_msg_id := NEW.target_message_id::UUID;
          EXCEPTION WHEN invalid_text_representation THEN
            RAISE EXCEPTION 'Identifiant de message invalide pour ce signalement.';
          END;

          IF NOT EXISTS (
            SELECT 1
            FROM public.messages m
            WHERE m.id = v_msg_id
              AND m.conversation_id = v_conv_id
          ) THEN
            RAISE EXCEPTION 'Le message ciblé est introuvable dans cette conversation.';
          END IF;
        END IF;
      END IF;
    END IF;

    -- Verrou transactionnel anti-rafale (max 10 signalements / heure par membre)
    PERFORM pg_advisory_xact_lock(hashtext('ea_report_quota:' || NEW.reporter_id::TEXT));

    SELECT COUNT(*)
    INTO v_recent_reports
    FROM public.member_reports r
    WHERE r.reporter_id = NEW.reporter_id
      AND r.created_at >= NOW() - INTERVAL '1 hour';

    IF v_recent_reports >= 10 THEN
      RAISE EXCEPTION 'Trop de signalements envoyés récemment. Veuillez patienter avant de réessayer.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_report_rate_limit ON public.member_reports;
CREATE TRIGGER trg_report_rate_limit
  BEFORE INSERT ON public.member_reports
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_report_rate_limit();

-- ============================================================================
-- 4. PRIVILÈGES SQL (MOINDRE PRIVILÈGE) ET POLITIQUES RLS (+ RESTRICTIVE)
-- ============================================================================

-- Active RLS sur toutes les tables applicatives
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stripe_webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.member_favorites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.member_blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.member_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.moderation_queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.message_quota_log ENABLE ROW LEVEL SECURITY;

-- Révoque tous les droits implicites sur les tables pour PUBLIC et anon (et redéfinit proprement pour authenticated)
REVOKE ALL ON TABLE public.profiles FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.subscriptions FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.stripe_webhook_events FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.member_favorites FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.member_blocks FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.member_reports FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.moderation_queue FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.conversations FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.messages FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.message_quota_log FROM PUBLIC, anon, authenticated;

-- Droits minimaux pour le rôle authenticated
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.profiles TO authenticated;
GRANT SELECT ON TABLE public.subscriptions TO authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.member_favorites TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.member_blocks TO authenticated;
GRANT SELECT, INSERT ON TABLE public.member_reports TO authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.conversations TO authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.messages TO authenticated;
GRANT UPDATE (read_at) ON TABLE public.messages TO authenticated;

-- Accès complet serveur pour service_role (Edge Functions Stripe et back-office)
GRANT ALL ON TABLE public.profiles TO service_role;
GRANT ALL ON TABLE public.subscriptions TO service_role;
GRANT ALL ON TABLE public.stripe_webhook_events TO service_role;
GRANT ALL ON TABLE public.member_favorites TO service_role;
GRANT ALL ON TABLE public.member_blocks TO service_role;
GRANT ALL ON TABLE public.member_reports TO service_role;
GRANT ALL ON TABLE public.moderation_queue TO service_role;
GRANT ALL ON TABLE public.conversations TO service_role;
GRANT ALL ON TABLE public.messages TO service_role;
GRANT ALL ON TABLE public.message_quota_log TO service_role;

-- 4.1 Politiques RLS : public.profiles
DROP POLICY IF EXISTS "profiles_select_authenticated" ON public.profiles;
DROP POLICY IF EXISTS "profiles_restrictive_own" ON public.profiles;
CREATE POLICY "profiles_restrictive_own"
  ON public.profiles
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "profiles_select_own" ON public.profiles;
CREATE POLICY "profiles_select_own"
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (auth.uid() = id);

DROP POLICY IF EXISTS "profiles_insert_own" ON public.profiles;
CREATE POLICY "profiles_insert_own"
  ON public.profiles
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "profiles_update_own" ON public.profiles;
CREATE POLICY "profiles_update_own"
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = id AND is_suspended = FALSE)
  WITH CHECK (auth.uid() = id AND is_suspended = FALSE);

DROP POLICY IF EXISTS "profiles_delete_own" ON public.profiles;
CREATE POLICY "profiles_delete_own"
  ON public.profiles
  FOR DELETE
  TO authenticated
  USING (auth.uid() = id);

-- 4.2 Politiques RLS : public.subscriptions (lecture seule côté client)
DROP POLICY IF EXISTS "subscriptions_restrictive_own" ON public.subscriptions;
CREATE POLICY "subscriptions_restrictive_own"
  ON public.subscriptions
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (FALSE);

DROP POLICY IF EXISTS "subscriptions_select_own" ON public.subscriptions;
CREATE POLICY "subscriptions_select_own"
  ON public.subscriptions
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

-- 4.3 Politiques RLS : public.stripe_webhook_events (aucun accès client)
DROP POLICY IF EXISTS "stripe_webhook_events_deny_clients" ON public.stripe_webhook_events;
CREATE POLICY "stripe_webhook_events_deny_clients"
  ON public.stripe_webhook_events
  AS RESTRICTIVE
  FOR ALL
  TO anon, authenticated
  USING (FALSE)
  WITH CHECK (FALSE);

-- 4.4 Politiques RLS : public.member_favorites
DROP POLICY IF EXISTS "favorites_restrictive_own" ON public.member_favorites;
CREATE POLICY "favorites_restrictive_own"
  ON public.member_favorites
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "favorites_select_own" ON public.member_favorites;
CREATE POLICY "favorites_select_own"
  ON public.member_favorites FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "favorites_insert_own" ON public.member_favorites;
CREATE POLICY "favorites_insert_own"
  ON public.member_favorites FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id AND favorite_member_id <> auth.uid()::TEXT);

DROP POLICY IF EXISTS "favorites_delete_own" ON public.member_favorites;
CREATE POLICY "favorites_delete_own"
  ON public.member_favorites FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

-- 4.5 Politiques RLS : public.member_blocks (inclut UPDATE pour upsert côté client)
DROP POLICY IF EXISTS "blocks_restrictive_own" ON public.member_blocks;
CREATE POLICY "blocks_restrictive_own"
  ON public.member_blocks
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (auth.uid() = blocker_id)
  WITH CHECK (auth.uid() = blocker_id);

DROP POLICY IF EXISTS "blocks_select_own" ON public.member_blocks;
CREATE POLICY "blocks_select_own"
  ON public.member_blocks FOR SELECT TO authenticated
  USING (auth.uid() = blocker_id);

DROP POLICY IF EXISTS "blocks_insert_own" ON public.member_blocks;
CREATE POLICY "blocks_insert_own"
  ON public.member_blocks FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = blocker_id AND blocked_member_id <> auth.uid()::TEXT);

DROP POLICY IF EXISTS "blocks_update_own" ON public.member_blocks;
CREATE POLICY "blocks_update_own"
  ON public.member_blocks FOR UPDATE TO authenticated
  USING (auth.uid() = blocker_id)
  WITH CHECK (auth.uid() = blocker_id AND blocked_member_id <> auth.uid()::TEXT);

DROP POLICY IF EXISTS "blocks_delete_own" ON public.member_blocks;
CREATE POLICY "blocks_delete_own"
  ON public.member_blocks FOR DELETE TO authenticated
  USING (auth.uid() = blocker_id);

-- 4.6 Politiques RLS : public.member_reports (pas de modification ni suppression client)
DROP POLICY IF EXISTS "reports_restrictive_own" ON public.member_reports;
CREATE POLICY "reports_restrictive_own"
  ON public.member_reports
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (auth.uid() = reporter_id)
  WITH CHECK (auth.uid() = reporter_id AND status = 'en_attente');

DROP POLICY IF EXISTS "reports_insert_own" ON public.member_reports;
CREATE POLICY "reports_insert_own"
  ON public.member_reports FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = reporter_id
    AND status = 'en_attente'
    AND reported_member_id <> auth.uid()::TEXT
  );

DROP POLICY IF EXISTS "reports_select_own" ON public.member_reports;
CREATE POLICY "reports_select_own"
  ON public.member_reports FOR SELECT TO authenticated
  USING (auth.uid() = reporter_id);

-- 4.7 Politiques RLS : public.moderation_queue (aucun accès client)
DROP POLICY IF EXISTS "moderation_queue_deny_clients" ON public.moderation_queue;
CREATE POLICY "moderation_queue_deny_clients"
  ON public.moderation_queue
  AS RESTRICTIVE
  FOR ALL
  TO anon, authenticated
  USING (FALSE)
  WITH CHECK (FALSE);

-- 4.8 Politiques RLS : public.message_quota_log (aucun accès client)
DROP POLICY IF EXISTS "message_quota_log_deny_clients" ON public.message_quota_log;
CREATE POLICY "message_quota_log_deny_clients"
  ON public.message_quota_log
  AS RESTRICTIVE
  FOR ALL
  TO anon, authenticated
  USING (FALSE)
  WITH CHECK (FALSE);

-- 4.9 Politiques RLS : public.conversations
DROP POLICY IF EXISTS "conversations_restrictive_participants" ON public.conversations;
CREATE POLICY "conversations_restrictive_participants"
  ON public.conversations
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (auth.uid() = participant_a OR auth.uid() = participant_b)
  WITH CHECK (auth.uid() = participant_a OR auth.uid() = participant_b);

DROP POLICY IF EXISTS "conversations_select_participants" ON public.conversations;
CREATE POLICY "conversations_select_participants"
  ON public.conversations
  FOR SELECT
  TO authenticated
  USING (auth.uid() = participant_a OR auth.uid() = participant_b);

DROP POLICY IF EXISTS "conversations_insert_participants" ON public.conversations;
CREATE POLICY "conversations_insert_participants"
  ON public.conversations
  FOR INSERT
  TO authenticated
  WITH CHECK (public.can_initiate_conversation(participant_a, participant_b));

DROP POLICY IF EXISTS "conversations_delete_participants" ON public.conversations;
CREATE POLICY "conversations_delete_participants"
  ON public.conversations
  FOR DELETE
  TO authenticated
  USING (auth.uid() = participant_a OR auth.uid() = participant_b);

-- 4.10 Politiques RLS : public.messages
DROP POLICY IF EXISTS "messages_restrictive_participants" ON public.messages;
CREATE POLICY "messages_restrictive_participants"
  ON public.messages
  AS RESTRICTIVE
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.conversations c
      WHERE c.id = conversation_id
        AND (auth.uid() = c.participant_a OR auth.uid() = c.participant_b)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.conversations c
      WHERE c.id = conversation_id
        AND (auth.uid() = c.participant_a OR auth.uid() = c.participant_b)
    )
  );

DROP POLICY IF EXISTS "messages_select_participants" ON public.messages;
CREATE POLICY "messages_select_participants"
  ON public.messages
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.conversations c
      WHERE c.id = conversation_id
        AND (auth.uid() = c.participant_a OR auth.uid() = c.participant_b)
    )
  );

DROP POLICY IF EXISTS "messages_insert_participants" ON public.messages;
CREATE POLICY "messages_insert_participants"
  ON public.messages
  FOR INSERT
  TO authenticated
  WITH CHECK (
    sender_id = auth.uid()
    AND public.can_send_to_conversation(conversation_id)
  );

DROP POLICY IF EXISTS "messages_update_read_recipient" ON public.messages;
CREATE POLICY "messages_update_read_recipient"
  ON public.messages
  FOR UPDATE
  TO authenticated
  USING (
    sender_id <> auth.uid()
    AND EXISTS (
      SELECT 1
      FROM public.conversations c
      WHERE c.id = conversation_id
        AND (auth.uid() = c.participant_a OR auth.uid() = c.participant_b)
    )
  )
  WITH CHECK (
    sender_id <> auth.uid()
    AND read_at IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.conversations c
      WHERE c.id = conversation_id
        AND (auth.uid() = c.participant_a OR auth.uid() = c.participant_b)
    )
  );

-- Un membre ne peut supprimer que ses propres messages envoyés (et jamais ceux de son correspondant)
DROP POLICY IF EXISTS "messages_delete_participants" ON public.messages;
DROP POLICY IF EXISTS "messages_delete_own" ON public.messages;
CREATE POLICY "messages_delete_own"
  ON public.messages
  FOR DELETE
  TO authenticated
  USING (
    sender_id = auth.uid()
    AND EXISTS (
      SELECT 1
      FROM public.conversations c
      WHERE c.id = conversation_id
        AND (auth.uid() = c.participant_a OR auth.uid() = c.participant_b)
    )
  );

-- ============================================================================
-- 5. SUPABASE STORAGE : BUCKET PRIVÉ ET POLITIQUES SÉCURISÉES
-- ============================================================================
-- Remarque : aucune politique AS RESTRICTIVE globale sur storage.objects afin de
-- ne pas perturber d'autres buckets existants sur le même projet Supabase.

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'profile-photos',
  'profile-photos',
  FALSE,
  2097152,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
ON CONFLICT (id) DO UPDATE
SET public = FALSE,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "profile_photos_select_auth" ON storage.objects;
CREATE POLICY "profile_photos_select_auth"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'profile-photos'
    AND public.can_view_profile_photo(name)
  );

DROP POLICY IF EXISTS "profile_photos_insert_own" ON storage.objects;
CREATE POLICY "profile_photos_insert_own"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'profile-photos'
    AND array_length(storage.foldername(name), 1) = 1
    AND (storage.foldername(name))[1] = auth.uid()::TEXT
  );

DROP POLICY IF EXISTS "profile_photos_update_own" ON storage.objects;
CREATE POLICY "profile_photos_update_own"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'profile-photos'
    AND array_length(storage.foldername(name), 1) = 1
    AND (storage.foldername(name))[1] = auth.uid()::TEXT
  )
  WITH CHECK (
    bucket_id = 'profile-photos'
    AND array_length(storage.foldername(name), 1) = 1
    AND (storage.foldername(name))[1] = auth.uid()::TEXT
  );

DROP POLICY IF EXISTS "profile_photos_delete_own" ON storage.objects;
CREATE POLICY "profile_photos_delete_own"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'profile-photos'
    AND array_length(storage.foldername(name), 1) = 1
    AND (storage.foldername(name))[1] = auth.uid()::TEXT
  );

-- ============================================================================
-- 6. SUPABASE REALTIME (IDEMPOTENT)
-- ============================================================================

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.messages;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.conversations;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ============================================================================
-- 7. FONCTIONS RPC APPLICATIVES (DÉCOUVERTE, QUOTA, ADMIRATEURS, RGPD)
-- ============================================================================

-- 7.1 Projection sécurisée des profils visibles (RGPD : jamais d'e-mail ni de date de naissance exacte)
CREATE OR REPLACE FUNCTION public.get_visible_member_profiles()
RETURNS TABLE (
  id UUID,
  first_name TEXT,
  age INTEGER,
  city TEXT,
  bio TEXT,
  encounter_types TEXT[],
  interests TEXT[],
  primary_photo_url TEXT,
  photos JSONB,
  allow_messages BOOLEAN,
  is_premium BOOLEAN,
  updated_at TIMESTAMPTZ
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    p.id,
    p.first_name,
    CASE WHEN p.show_age THEN EXTRACT(YEAR FROM AGE(CURRENT_DATE, p.birth_date))::INTEGER ELSE NULL END AS age,
    CASE WHEN p.show_city THEN NULLIF(trim(p.city), '') ELSE NULL END AS city,
    p.bio,
    p.encounter_types,
    p.interests,
    CASE WHEN p.show_photos THEN p.photo_url ELSE NULL END AS primary_photo_url,
    CASE WHEN p.show_photos THEN p.photos ELSE '[]'::JSONB END AS photos,
    p.allow_messages,
    public.is_user_premium(p.id) AS is_premium,
    p.updated_at
  FROM public.profiles p
  WHERE auth.uid() IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.profiles self_p
      WHERE self_p.id = auth.uid()
        AND self_p.is_adult_confirmed = TRUE
        AND self_p.is_suspended = FALSE
    )
    AND p.is_adult_confirmed = TRUE
    AND p.is_suspended = FALSE
    AND (p.visibility = 'public' OR p.id = auth.uid())
    AND NOT EXISTS (
      SELECT 1
      FROM public.member_blocks b
      WHERE (b.blocker_id = auth.uid() AND b.blocked_member_id = p.id::TEXT)
         OR (b.blocker_id::TEXT = p.id::TEXT AND b.blocked_member_id = auth.uid()::TEXT)
    )
  ORDER BY public.is_user_premium(p.id) DESC, p.updated_at DESC;
$$;

-- 7.2 Compteur fidèle des messages envoyés sur les dernières 24 heures (source : journal persistant)
CREATE OR REPLACE FUNCTION public.get_daily_sent_message_count()
RETURNS INTEGER
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COUNT(*)::INTEGER
  FROM public.message_quota_log q
  WHERE auth.uid() IS NOT NULL
    AND q.user_id = auth.uid()
    AND q.sent_at >= NOW() - INTERVAL '24 hours';
$$;

-- 7.3 Liste des membres ayant ajouté l'utilisateur courant en favori (réservé Premium actif, hors suspendus)
CREATE OR REPLACE FUNCTION public.get_members_who_favorited_me()
RETURNS TABLE (
  id UUID,
  first_name TEXT,
  age INTEGER,
  city TEXT,
  bio TEXT,
  encounter_types TEXT[],
  interests TEXT[],
  primary_photo_url TEXT,
  photos JSONB,
  allow_messages BOOLEAN,
  is_premium BOOLEAN,
  updated_at TIMESTAMPTZ
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    p.id,
    p.first_name,
    CASE WHEN p.show_age THEN EXTRACT(YEAR FROM AGE(CURRENT_DATE, p.birth_date))::INTEGER ELSE NULL END AS age,
    CASE WHEN p.show_city THEN NULLIF(trim(p.city), '') ELSE NULL END AS city,
    p.bio,
    p.encounter_types,
    p.interests,
    CASE WHEN p.show_photos THEN p.photo_url ELSE NULL END AS primary_photo_url,
    CASE WHEN p.show_photos THEN p.photos ELSE '[]'::JSONB END AS photos,
    p.allow_messages,
    public.is_user_premium(p.id) AS is_premium,
    f.created_at AS updated_at
  FROM public.member_favorites f
  JOIN public.profiles p ON p.id = f.user_id
  WHERE auth.uid() IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.profiles self_p
      WHERE self_p.id = auth.uid()
        AND self_p.is_adult_confirmed = TRUE
        AND self_p.is_suspended = FALSE
    )
    AND public.is_user_premium(auth.uid())
    AND f.favorite_member_id = auth.uid()::TEXT
    AND p.is_adult_confirmed = TRUE
    AND p.is_suspended = FALSE
    AND p.visibility = 'public'
    AND NOT EXISTS (
      SELECT 1
      FROM public.member_blocks b
      WHERE (b.blocker_id = auth.uid() AND b.blocked_member_id = p.id::TEXT)
         OR (b.blocker_id::TEXT = p.id::TEXT AND b.blocked_member_id = auth.uid()::TEXT)
    )
  ORDER BY f.created_at DESC;
$$;

-- 7.4 RGPD art. 20 : export explicite des données personnelles (sans notes internes ni identifiants techniques Stripe)
CREATE OR REPLACE FUNCTION public.export_my_personal_data()
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT jsonb_build_object(
    'exported_at', NOW(),
    'profile', (
      SELECT jsonb_build_object(
        'id', p.id,
        'first_name', p.first_name,
        'birth_date', p.birth_date,
        'city', p.city,
        'bio', p.bio,
        'encounter_types', p.encounter_types,
        'interests', p.interests,
        'photo_url', p.photo_url,
        'photos', p.photos,
        'is_adult_confirmed', p.is_adult_confirmed,
        'visibility', p.visibility,
        'show_age', p.show_age,
        'show_city', p.show_city,
        'show_photos', p.show_photos,
        'allow_messages', p.allow_messages,
        'created_at', p.created_at,
        'updated_at', p.updated_at
      )
      FROM public.profiles p
      WHERE p.id = auth.uid()
    ),
    'subscription', (
      SELECT jsonb_build_object(
        'user_id', s.user_id,
        'plan', s.plan,
        'status', s.status,
        'billing_interval', s.billing_interval,
        'current_period_end', s.current_period_end,
        'cancel_at_period_end', s.cancel_at_period_end,
        'updated_at', s.updated_at
      )
      FROM public.subscriptions s
      WHERE s.user_id = auth.uid()
    ),
    'favorites', COALESCE((
      SELECT jsonb_agg(f.favorite_member_id)
      FROM public.member_favorites f
      WHERE f.user_id = auth.uid()
    ), '[]'::JSONB),
    'blocked_members', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'member_id', b.blocked_member_id,
        'first_name', b.member_first_name,
        'city', b.member_city,
        'blocked_at', b.created_at
      ))
      FROM public.member_blocks b
      WHERE b.blocker_id = auth.uid()
    ), '[]'::JSONB),
    'submitted_reports', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', r.id,
        'reported_member_id', r.reported_member_id,
        'reported_member_name', r.reported_member_name,
        'target_type', r.target_type,
        'reason', r.reason,
        'details', r.details,
        'message_excerpt', r.message_excerpt,
        'status', r.status,
        'created_at', r.created_at
      ))
      FROM public.member_reports r
      WHERE r.reporter_id = auth.uid()
    ), '[]'::JSONB),
    'sent_messages', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', m.id,
        'conversation_id', m.conversation_id,
        'content', m.content,
        'created_at', m.created_at
      ) ORDER BY m.created_at ASC)
      FROM public.messages m
      WHERE m.sender_id = auth.uid()
    ), '[]'::JSONB)
  )
  WHERE auth.uid() IS NOT NULL;
$$;

-- 7.5 RGPD art. 17 : suppression définitive du compte côté base de données
-- Remarque : l'annulation d'un éventuel abonnement Stripe actif et la purge des fichiers binaires
-- dans Supabase Storage doivent également être orchestrées côté serveur (Edge Function dédiée).
CREATE OR REPLACE FUNCTION public.delete_my_account_permanently()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentification requise.';
  END IF;

  DELETE FROM public.message_quota_log WHERE user_id = v_uid;
  DELETE FROM public.member_favorites WHERE user_id = v_uid OR favorite_member_id = v_uid::TEXT;
  DELETE FROM public.member_blocks WHERE blocker_id = v_uid OR blocked_member_id = v_uid::TEXT;
  DELETE FROM public.member_reports WHERE reporter_id = v_uid;
  DELETE FROM public.moderation_queue WHERE user_id = v_uid;
  DELETE FROM public.messages WHERE sender_id = v_uid;
  DELETE FROM public.conversations WHERE participant_a = v_uid OR participant_b = v_uid;
  DELETE FROM public.subscriptions WHERE user_id = v_uid;
  DELETE FROM public.profiles WHERE id = v_uid;
  DELETE FROM auth.users WHERE id = v_uid;
END;
$$;

-- ============================================================================
-- 8. PERMISSIONS D'EXÉCUTION DES FONCTIONS (MOINDRE PRIVILÈGE)
-- ============================================================================

-- Fonctions internes et triggers : jamais exécutables directement par PUBLIC, anon ou authenticated
REVOKE ALL ON FUNCTION public.is_service_or_admin_context() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.is_user_premium(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.handle_profile_updated_at() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.enforce_profile_security_invariants() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.handle_new_adult_user() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.restrict_message_update_to_read_at() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.enforce_message_limits_and_quota() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.handle_new_private_message() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.enforce_report_rate_limit() FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.is_user_premium(UUID) TO service_role;

-- Helpers RLS et RPC applicatives : strictement réservés aux membres authentifiés
REVOKE ALL ON FUNCTION public.is_current_user_premium() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_current_user_premium() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.can_view_profile_photo(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_view_profile_photo(TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.can_initiate_conversation(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_initiate_conversation(UUID, UUID) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.can_send_to_conversation(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_send_to_conversation(UUID) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_visible_member_profiles() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_visible_member_profiles() TO authenticated;

REVOKE ALL ON FUNCTION public.get_daily_sent_message_count() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_daily_sent_message_count() TO authenticated;

REVOKE ALL ON FUNCTION public.get_members_who_favorited_me() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_members_who_favorited_me() TO authenticated;

REVOKE ALL ON FUNCTION public.export_my_personal_data() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.export_my_personal_data() TO authenticated;

REVOKE ALL ON FUNCTION public.delete_my_account_permanently() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_my_account_permanently() TO authenticated;
