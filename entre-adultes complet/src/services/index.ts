import { isSupabaseConfigured } from '../lib/supabase';
import type {
  AuthService,
  DiscoveryService,
  MessagingService,
  ProfileService,
  SubscriptionService,
} from './contracts';
import {
  localAuthService,
  localDiscoveryService,
  localMessagingService,
  localProfileService,
  localSubscriptionService,
} from './localAdapter';
import {
  supabaseAuthService,
  supabaseDiscoveryService,
  supabaseMessagingService,
  supabaseProfileService,
  supabaseSubscriptionService,
} from './supabaseAdapter';

/**
 * Sélectionne automatiquement Supabase dès que les variables d'environnement
 * de votre projet existant sont définies, sinon bascule sur l'adaptateur local
 * afin que l'application reste testable immédiatement.
 */
export const authService: AuthService = isSupabaseConfigured
  ? supabaseAuthService
  : localAuthService;

export const profileService: ProfileService = isSupabaseConfigured
  ? supabaseProfileService
  : localProfileService;

export const discoveryService: DiscoveryService = isSupabaseConfigured
  ? (supabaseDiscoveryService as DiscoveryService)
  : localDiscoveryService;

export const messagingService: MessagingService = isSupabaseConfigured
  ? (supabaseMessagingService as MessagingService)
  : localMessagingService;

export const subscriptionService: SubscriptionService = isSupabaseConfigured
  ? supabaseSubscriptionService
  : localSubscriptionService;
