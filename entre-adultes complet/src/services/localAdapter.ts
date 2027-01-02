import { INITIAL_MEMBER_PREVIEWS } from '../data/content';
import type {
  BlockedMemberRecord,
  ConversationThread,
  LoginPayload,
  MemberFilters,
  MemberPreview,
  MemberReportPayload,
  MemberReportRecord,
  PrivateMessage,
  ProfilePhoto,
  ProfileUpdates,
  RegisterPayload,
  RegisterResult,
  SubscriptionState,
  UserAccount,
} from '../types';
import {
  DEFAULT_PRIVACY_SETTINGS,
  MAX_PROFILE_PHOTOS,
  buildPublicProfilePreview,
  getPrimaryPhoto,
  matchesMemberFilters,
  normalizePrivacy,
  normalizeUserAccount,
} from '../utils/profile';
import {
  moderateTextContent,
  validateAndModeratePhotoFile,
} from '../utils/moderation';
import { checkAndRecordRateLimit, checkDuplicateMessageSpam } from '../utils/antiSpam';
import {
  calculateExactAge,
  isPasswordStrong,
  isValidEmail,
  validateRegistrationInput,
} from '../utils/validation';
import { createDefaultFreeSubscription } from '../utils/subscription';
import type {
  AuthEvent,
  AuthService,
  DiscoveryService,
  MessagingService,
  ProfileService,
  SubscriptionService,
} from './contracts';

const STORAGE_KEYS = {
  users: 'entre_adultes_users_v1',
  conversations: 'entre_adultes_conversations_v1',
  favorites: 'entre_adultes_favorites_v1',
  blocks: 'entre_adultes_blocks_v1',
  reports: 'entre_adultes_reports_v1',
};

interface StoredUserRecord {
  account: UserAccount;
  passwordHash: string;
}

// Session active maintenue en mémoire (aucun jeton de session stocké dans localStorage)
let activeSessionUserId: string | null = null;
const authListeners = new Set<(event: AuthEvent, user: UserAccount | null) => void>();

function notifyAuthListeners(event: AuthEvent, user: UserAccount | null): void {
  authListeners.forEach((listener) => listener(event, user));
}

async function hashSecret(value: string, salt: string): Promise<string> {
  const raw = `${salt}:${value}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoded = new TextEncoder().encode(raw);
    const buffer = await crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(buffer))
      .map((byte) => byte.toString(16).padStart(2, '0'))
      .join('');
  }
  let fallback = 0;
  for (let i = 0; i < raw.length; i += 1) {
    fallback = (fallback << 5) - fallback + raw.charCodeAt(i);
    fallback |= 0;
  }
  return `fb-${Math.abs(fallback).toString(16)}`;
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const item = window.localStorage.getItem(key);
    return item ? (JSON.parse(item) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Stockage plein ou restreint : ignorer silencieusement.
  }
}

function generateId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && reader.result.startsWith('data:image/')) {
        resolve(reader.result);
      } else {
        reject(new Error('Impossible de lire ce fichier image.'));
      }
    };
    reader.onerror = () => reject(new Error('Impossible de lire ce fichier image.'));
    reader.readAsDataURL(file);
  });
}

export const localAuthService: AuthService = {
  mode: 'local',

  async getCurrentUser(): Promise<UserAccount | null> {
    if (!activeSessionUserId) return null;
    const records = readJson<StoredUserRecord[]>(STORAGE_KEYS.users, []);
    const found = records.find((r) => r.account.id === activeSessionUserId);
    return found ? normalizeUserAccount(found.account) : null;
  },

  async register(payload: RegisterPayload): Promise<RegisterResult> {
    const validationError = validateRegistrationInput(payload);
    if (validationError) {
      throw new Error(validationError);
    }

    const nameCheck = moderateTextContent(payload.firstName, 'name');
    if (!nameCheck.allowed) {
      throw new Error(nameCheck.reason ?? 'Ce prénom ne respecte pas notre charte.');
    }

    const normalizedEmail = payload.email.trim().toLowerCase();
    const age = calculateExactAge(payload.birthDate) ?? 18;

    const records = readJson<StoredUserRecord[]>(STORAGE_KEYS.users, []);
    if (records.some((r) => r.account.email === normalizedEmail)) {
      throw new Error('Un compte existe déjà avec cette adresse e-mail. Essayez de vous connecter.');
    }

    const userId = generateId('usr');
    const passwordHash = await hashSecret(payload.password, normalizedEmail);

    const account: UserAccount = {
      id: userId,
      firstName: payload.firstName.trim(),
      email: normalizedEmail,
      birthDate: payload.birthDate,
      age,
      city: '',
      bio: '',
      photos: [],
      encounterTypes: [payload.preferredEncounter],
      interests: [],
      isAdultConfirmed: true,
      visibility: 'public',
      privacy: { ...DEFAULT_PRIVACY_SETTINGS },
      createdAt: new Date().toISOString(),
    };

    writeJson(STORAGE_KEYS.users, [...records, { account, passwordHash }]);
    activeSessionUserId = userId;
    notifyAuthListeners('SIGNED_IN', account);

    return {
      user: account,
      requiresEmailConfirmation: false,
      message: `Bienvenue ${account.firstName} ! Votre inscription est confirmée.`,
    };
  },

  async login(payload: LoginPayload): Promise<UserAccount> {
    const normalizedEmail = payload.email.trim().toLowerCase();
    if (!isValidEmail(normalizedEmail)) {
      throw new Error('Veuillez saisir une adresse e-mail valide.');
    }
    if (!payload.password) {
      throw new Error('Veuillez saisir votre mot de passe.');
    }

    const records = readJson<StoredUserRecord[]>(STORAGE_KEYS.users, []);
    const found = records.find((r) => r.account.email === normalizedEmail);
    if (!found) {
      throw new Error('Adresse e-mail ou mot de passe incorrect.');
    }

    const expectedHash = await hashSecret(payload.password, normalizedEmail);
    if (found.passwordHash !== expectedHash) {
      throw new Error('Adresse e-mail ou mot de passe incorrect.');
    }

    const normalized = normalizeUserAccount(found.account);
    activeSessionUserId = normalized.id;
    notifyAuthListeners('SIGNED_IN', normalized);
    return normalized;
  },

  async logout(): Promise<void> {
    activeSessionUserId = null;
    notifyAuthListeners('SIGNED_OUT', null);
  },

  async requestPasswordReset(email: string): Promise<string> {
    if (!isValidEmail(email)) {
      throw new Error('Veuillez saisir une adresse e-mail valide.');
    }
    return 'Si un compte correspond à cette adresse e-mail, vous recevrez un lien de réinitialisation dès la connexion à votre projet Supabase.';
  },

  async updatePassword(password: string, confirmPassword: string): Promise<string> {
    if (!activeSessionUserId) {
      throw new Error('Aucune session active. Veuillez vous connecter d’abord.');
    }
    if (!isPasswordStrong(password)) {
      throw new Error(
        'Le nouveau mot de passe doit contenir au moins 8 caractères, une majuscule, une minuscule et un chiffre.'
      );
    }
    if (password !== confirmPassword) {
      throw new Error('La confirmation ne correspond pas au nouveau mot de passe.');
    }

    const records = readJson<StoredUserRecord[]>(STORAGE_KEYS.users, []);
    const idx = records.findIndex((r) => r.account.id === activeSessionUserId);
    if (idx === -1) {
      throw new Error('Compte introuvable.');
    }

    const newHash = await hashSecret(password, records[idx].account.email);
    const nextRecords = [...records];
    nextRecords[idx] = { ...records[idx], passwordHash: newHash };
    writeJson(STORAGE_KEYS.users, nextRecords);
    return 'Votre mot de passe a été mis à jour avec succès.';
  },

  onAuthStateChange(
    callback: (event: AuthEvent, user: UserAccount | null) => void
  ): () => void {
    authListeners.add(callback);
    return () => {
      authListeners.delete(callback);
    };
  },

  async updateProfile(updates: ProfileUpdates): Promise<UserAccount> {
    if (!activeSessionUserId) {
      throw new Error('Votre session a expiré. Veuillez vous reconnecter.');
    }

    const records = readJson<StoredUserRecord[]>(STORAGE_KEYS.users, []);
    const idx = records.findIndex((r) => r.account.id === activeSessionUserId);
    if (idx === -1) {
      throw new Error('Compte introuvable.');
    }

    if (updates.firstName !== undefined) {
      const nameCheck = moderateTextContent(updates.firstName, 'name');
      if (!nameCheck.allowed) {
        throw new Error(nameCheck.reason ?? 'Ce prénom ne respecte pas notre charte.');
      }
    }
    if (updates.bio !== undefined) {
      const bioCheck = moderateTextContent(updates.bio, 'profile');
      if (!bioCheck.allowed) {
        throw new Error(bioCheck.reason ?? 'Votre description ne respecte pas notre charte.');
      }
    }

    const current = normalizeUserAccount(records[idx].account);
    const nextPrivacy = updates.privacy
      ? normalizePrivacy(updates.privacy)
      : updates.visibility
      ? { ...current.privacy, visibility: updates.visibility }
      : current.privacy;

    const nextPhotos = updates.photos ?? current.photos;
    const primary = getPrimaryPhoto(nextPhotos);

    const updatedAccount: UserAccount = normalizeUserAccount({
      ...current,
      ...updates,
      photos: nextPhotos,
      photoDataUrl: primary?.url,
      privacy: nextPrivacy,
      visibility: nextPrivacy.visibility,
    });

    const nextRecords = [...records];
    nextRecords[idx] = { ...records[idx], account: updatedAccount };
    writeJson(STORAGE_KEYS.users, nextRecords);
    return updatedAccount;
  },
};

export const localProfileService: ProfileService = {
  async uploadPhoto(user: UserAccount, file: File, maxPhotos = MAX_PROFILE_PHOTOS): Promise<ProfilePhoto> {
    const effectiveLimit = Math.max(1, Math.min(maxPhotos, MAX_PROFILE_PHOTOS));
    if (user.photos.length >= effectiveLimit) {
      throw new Error(
        effectiveLimit === 1
          ? 'L’offre Gratuite inclut 1 photo de profil. Passez à l’offre Premium pour ajouter jusqu’à 6 photos.'
          : `Vous pouvez ajouter jusqu’à ${effectiveLimit} photos maximum.`
      );
    }
    const validationErr = await validateAndModeratePhotoFile(file);
    if (validationErr) {
      throw new Error(validationErr);
    }

    const dataUrl = await readFileAsDataUrl(file);
    const newPhoto: ProfilePhoto = {
      id: generateId('ph'),
      url: dataUrl,
      isPrimary: user.photos.length === 0,
      uploadedAt: new Date().toISOString(),
      moderationStatus: 'pending',
    };

    const nextPhotos = [...user.photos, newPhoto];
    await localAuthService.updateProfile({ photos: nextPhotos });
    return newPhoto;
  },

  async deletePhoto(user: UserAccount, photo: ProfilePhoto): Promise<UserAccount> {
    const remaining = user.photos.filter((p) => p.id !== photo.id);
    if (remaining.length > 0 && !remaining.some((p) => p.isPrimary)) {
      remaining[0] = { ...remaining[0], isPrimary: true };
    }
    return localAuthService.updateProfile({ photos: remaining });
  },

  async setPrimaryPhoto(user: UserAccount, photoId: string): Promise<UserAccount> {
    const nextPhotos = user.photos.map((photo) => ({
      ...photo,
      isPrimary: photo.id === photoId,
    }));
    return localAuthService.updateProfile({ photos: nextPhotos });
  },

  async clearProfileInfo(user: UserAccount): Promise<UserAccount> {
    return localAuthService.updateProfile({
      city: '',
      bio: '',
      interests: [],
      privacy: user.privacy ?? DEFAULT_PRIVACY_SETTINGS,
    });
  },

  async deleteProfile(user: UserAccount): Promise<void> {
    const records = readJson<StoredUserRecord[]>(STORAGE_KEYS.users, []);
    const remaining = records.filter((r) => r.account.id !== user.id);
    writeJson(STORAGE_KEYS.users, remaining);

    const convMap = readJson<Record<string, ConversationThread[]>>(STORAGE_KEYS.conversations, {});
    delete convMap[user.id];
    Object.keys(convMap).forEach((ownerId) => {
      convMap[ownerId] = (convMap[ownerId] ?? []).filter((c) => c.memberId !== user.id);
    });
    writeJson(STORAGE_KEYS.conversations, convMap);

    const favMap = readJson<Record<string, string[]>>(STORAGE_KEYS.favorites, {});
    delete favMap[user.id];
    Object.keys(favMap).forEach((ownerId) => {
      favMap[ownerId] = (favMap[ownerId] ?? []).filter((id) => id !== user.id);
    });
    writeJson(STORAGE_KEYS.favorites, favMap);

    const blockMap = readJson<Record<string, BlockedMemberRecord[]>>(STORAGE_KEYS.blocks, {});
    delete blockMap[user.id];
    Object.keys(blockMap).forEach((ownerId) => {
      blockMap[ownerId] = (blockMap[ownerId] ?? []).filter((b) => b.memberId !== user.id);
    });
    writeJson(STORAGE_KEYS.blocks, blockMap);

    const reportMap = readJson<Record<string, MemberReportRecord[]>>(STORAGE_KEYS.reports, {});
    delete reportMap[user.id];
    writeJson(STORAGE_KEYS.reports, reportMap);

    activeSessionUserId = null;
    notifyAuthListeners('SIGNED_OUT', null);
  },

  async exportPersonalData(userId: string): Promise<Record<string, unknown>> {
    const records = readJson<StoredUserRecord[]>(STORAGE_KEYS.users, []);
    const found = records.find((r) => r.account.id === userId);
    if (!found) {
      throw new Error('Compte introuvable dans le stockage local.');
    }
    const account = normalizeUserAccount(found.account);
    const convMap = readJson<Record<string, ConversationThread[]>>(STORAGE_KEYS.conversations, {});
    const favMap = readJson<Record<string, string[]>>(STORAGE_KEYS.favorites, {});
    const blockMap = readJson<Record<string, BlockedMemberRecord[]>>(STORAGE_KEYS.blocks, {});
    const reportMap = readJson<Record<string, MemberReportRecord[]>>(STORAGE_KEYS.reports, {});

    return {
      source: 'local',
      exportedAt: new Date().toISOString(),
      profile: {
        id: account.id,
        firstName: account.firstName,
        email: account.email,
        age: account.age,
        city: account.city,
        bio: account.bio,
        encounterTypes: account.encounterTypes,
        interests: account.interests,
        privacy: account.privacy,
        photosCount: account.photos.length,
        createdAt: account.createdAt,
      },
      favorites: favMap[userId] ?? [],
      blockedMembers: blockMap[userId] ?? [],
      submittedReports: reportMap[userId] ?? [],
      conversations: (convMap[userId] ?? []).map((conv) => ({
        id: conv.id,
        memberId: conv.memberId,
        memberName: conv.memberName,
        updatedAt: conv.updatedAt,
        messages: conv.messages,
      })),
    };
  },

  async listVisibleProfiles(
    filters: MemberFilters,
    currentUser?: UserAccount | null
  ): Promise<MemberPreview[]> {
    const records = readJson<StoredUserRecord[]>(STORAGE_KEYS.users, []);
    const blockedIds = currentUser
      ? new Set(
          (readJson<Record<string, BlockedMemberRecord[]>>(STORAGE_KEYS.blocks, {})[
            currentUser.id
          ] ?? []).map((b) => b.memberId)
        )
      : new Set<string>();

    // Inclut les profils locaux publics (en excluant l'e-mail, la date de naissance exacte et les profils bloqués)
    const localPublicProfiles: MemberPreview[] = records
      .map((r) => normalizeUserAccount(r.account))
      .filter(
        (acc) =>
          (acc.privacy.visibility === 'public' || acc.id === currentUser?.id) &&
          !blockedIds.has(acc.id)
      )
      .map((acc) => {
        const preview = buildPublicProfilePreview(acc);
        return {
          ...preview,
          isOwnProfile: acc.id === currentUser?.id,
          availability:
            acc.id === currentUser?.id
              ? acc.privacy.visibility === 'public'
                ? 'Votre profil (public)'
                : 'Votre profil (discret)'
              : 'Membre local 18+',
        };
      });

    const combined: MemberPreview[] = [
      ...localPublicProfiles,
      ...INITIAL_MEMBER_PREVIEWS.filter((m) => !blockedIds.has(m.id)).map((m) => ({
        ...m,
        allowMessages: true,
      })),
    ];

    return combined.filter((member) =>
      matchesMemberFilters(member, filters, currentUser?.interests)
    );
  },
};

export const localDiscoveryService: DiscoveryService = {
  async listFavoriteIds(userId: string): Promise<string[]> {
    const map = readJson<Record<string, string[]>>(STORAGE_KEYS.favorites, {});
    return map[userId] ?? [];
  },

  async toggleFavorite(userId: string, memberId: string): Promise<string[]> {
    const map = readJson<Record<string, string[]>>(STORAGE_KEYS.favorites, {});
    const current = map[userId] ?? [];
    const next = current.includes(memberId)
      ? current.filter((id) => id !== memberId)
      : [...current, memberId];
    map[userId] = next;
    writeJson(STORAGE_KEYS.favorites, map);
    return next;
  },

  async listBlockedMembers(userId: string): Promise<BlockedMemberRecord[]> {
    const map = readJson<Record<string, BlockedMemberRecord[]>>(STORAGE_KEYS.blocks, {});
    return map[userId] ?? [];
  },

  async blockMember(userId: string, member: MemberPreview): Promise<BlockedMemberRecord[]> {
    const blocksMap = readJson<Record<string, BlockedMemberRecord[]>>(STORAGE_KEYS.blocks, {});
    const current = blocksMap[userId] ?? [];
    if (!current.some((b) => b.memberId === member.id)) {
      blocksMap[userId] = [
        {
          memberId: member.id,
          firstName: member.firstName,
          city: member.city,
          initials: member.initials,
          blockedAt: new Date().toISOString(),
        },
        ...current,
      ];
      writeJson(STORAGE_KEYS.blocks, blocksMap);
    }

    // Retire automatiquement des favoris si présent
    const favMap = readJson<Record<string, string[]>>(STORAGE_KEYS.favorites, {});
    if (favMap[userId]) {
      favMap[userId] = favMap[userId].filter((id) => id !== member.id);
      writeJson(STORAGE_KEYS.favorites, favMap);
    }

    return blocksMap[userId] ?? [];
  },

  async unblockMember(userId: string, memberId: string): Promise<BlockedMemberRecord[]> {
    const blocksMap = readJson<Record<string, BlockedMemberRecord[]>>(STORAGE_KEYS.blocks, {});
    blocksMap[userId] = (blocksMap[userId] ?? []).filter((b) => b.memberId !== memberId);
    writeJson(STORAGE_KEYS.blocks, blocksMap);
    return blocksMap[userId];
  },

  async reportMember(userId: string, payload: MemberReportPayload): Promise<void> {
    const rateErr = checkAndRecordRateLimit('report', userId);
    if (rateErr) {
      throw new Error(rateErr);
    }

    const map = readJson<Record<string, MemberReportRecord[]>>(STORAGE_KEYS.reports, {});
    const current = map[userId] ?? [];
    map[userId] = [
      {
        id: generateId('rpt'),
        reportedMemberId: payload.reportedMemberId,
        reportedMemberName: payload.reportedMemberName?.trim().slice(0, 80),
        targetType: payload.targetType ?? 'profile',
        reason: payload.reason,
        details: payload.details.trim().slice(0, 1000),
        messageExcerpt: payload.messageExcerpt?.trim().slice(0, 500),
        status: 'en_attente',
        createdAt: new Date().toISOString(),
      },
      ...current,
    ];
    writeJson(STORAGE_KEYS.reports, map);
  },

  async listSubmittedReports(userId: string): Promise<MemberReportRecord[]> {
    const map = readJson<Record<string, MemberReportRecord[]>>(STORAGE_KEYS.reports, {});
    return map[userId] ?? [];
  },
};

function readUserConversations(userId: string): ConversationThread[] {
  const map = readJson<Record<string, ConversationThread[]>>(STORAGE_KEYS.conversations, {});
  return (map[userId] ?? []).map((thread) => {
    const messages = (thread.messages ?? [])
      .slice()
      .sort((a, b) => new Date(a.sentAt).getTime() - new Date(b.sentAt).getTime());
    const unreadCount =
      typeof thread.unreadCount === 'number'
        ? thread.unreadCount
        : messages.filter((m) => m.senderId !== userId && !m.readAt).length;
    return { ...thread, messages, unreadCount };
  });
}

function writeUserConversations(userId: string, threads: ConversationThread[]): void {
  const map = readJson<Record<string, ConversationThread[]>>(STORAGE_KEYS.conversations, {});
  map[userId] = threads;
  writeJson(STORAGE_KEYS.conversations, map);
}

export const localMessagingService: MessagingService = {
  async listConversations(userId: string): Promise<ConversationThread[]> {
    return readUserConversations(userId).sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
  },

  async getConversationMessages(userId: string, conversationId: string): Promise<PrivateMessage[]> {
    const thread = readUserConversations(userId).find((t) => t.id === conversationId);
    return thread ? thread.messages : [];
  },

  async startOrGetConversation(userId: string, member: MemberPreview): Promise<ConversationThread> {
    const threads = readUserConversations(userId);
    const existing = threads.find((t) => t.memberId === member.id);
    if (existing) return existing;

    const newThread: ConversationThread = {
      id: generateId('conv'),
      memberId: member.id,
      memberName: member.firstName,
      memberCity: member.city ?? 'Ville masquée',
      memberInitials: member.initials,
      memberAccent: member.accentTone,
      memberPhotoUrl: member.primaryPhotoUrl,
      unreadCount: 0,
      updatedAt: new Date().toISOString(),
      messages: [],
    };
    writeUserConversations(userId, [newThread, ...threads]);
    return newThread;
  },

  async sendMessage(userId: string, conversationId: string, content: string): Promise<PrivateMessage> {
    const trimmed = content.trim();
    if (!trimmed) {
      throw new Error('Le message ne peut pas être vide.');
    }
    if (trimmed.length > 2000) {
      throw new Error('Le message ne peut pas dépasser 2 000 caractères.');
    }

    const moderationCheck = moderateTextContent(trimmed, 'message');
    if (!moderationCheck.allowed) {
      throw new Error(moderationCheck.reason ?? 'Ce message ne respecte pas notre charte.');
    }

    const duplicateErr = checkDuplicateMessageSpam(userId, trimmed);
    if (duplicateErr) {
      throw new Error(duplicateErr);
    }

    const rateErr = checkAndRecordRateLimit('message', userId);
    if (rateErr) {
      throw new Error(rateErr);
    }

    const threads = readUserConversations(userId);
    const idx = threads.findIndex((t) => t.id === conversationId);
    if (idx === -1) {
      throw new Error('Conversation introuvable.');
    }

    const message: PrivateMessage = {
      id: generateId('msg'),
      conversationId,
      senderId: userId,
      content: trimmed,
      sentAt: new Date().toISOString(),
      readAt: null,
    };

    const nextThread: ConversationThread = {
      ...threads[idx],
      updatedAt: message.sentAt,
      messages: [...threads[idx].messages, message],
    };

    const nextThreads = [...threads];
    nextThreads[idx] = nextThread;
    writeUserConversations(userId, nextThreads);
    return message;
  },

  async markConversationRead(userId: string, conversationId: string): Promise<void> {
    const threads = readUserConversations(userId);
    const idx = threads.findIndex((t) => t.id === conversationId);
    if (idx === -1) return;

    const now = new Date().toISOString();
    const nextThreads = [...threads];
    nextThreads[idx] = {
      ...threads[idx],
      unreadCount: 0,
      messages: threads[idx].messages.map((m) =>
        m.senderId !== userId && !m.readAt ? { ...m, readAt: now } : m
      ),
    };
    writeUserConversations(userId, nextThreads);
  },

  async deleteConversation(userId: string, conversationId: string): Promise<void> {
    const threads = readUserConversations(userId);
    writeUserConversations(
      userId,
      threads.filter((t) => t.id !== conversationId)
    );
  },

  subscribeToUpdates(): () => void {
    // En mode local sans serveur, aucune simulation artificielle de messages distants.
    return () => {};
  },
};

export const localSubscriptionService: SubscriptionService = {
  async getSubscription(userId: string): Promise<SubscriptionState> {
    // Aucune activation Premium factice côté client : sans confirmation Stripe vérifiée, le compte reste Gratuit.
    return createDefaultFreeSubscription(userId);
  },

  async getDailySentMessageCount(userId: string): Promise<number> {
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    const threads = readUserConversations(userId);
    let count = 0;
    for (const thread of threads) {
      for (const message of thread.messages) {
        if (message.senderId !== userId) continue;
        const ts = new Date(message.sentAt).getTime();
        if (!Number.isNaN(ts) && ts >= cutoff) {
          count += 1;
        }
      }
    }
    return count;
  },

  async listAdmirers(): Promise<MemberPreview[]> {
    // Nécessite un abonnement Premium actif vérifié par Supabase et Stripe.
    return [];
  },

  async startCheckoutSession(): Promise<{ url: string }> {
    throw new Error(
      'Le paiement Stripe n’est pas encore connecté en mode aperçu local. Aucun paiement n’a été simulé et l’offre Premium n’a pas été activée.'
    );
  },

  async startPortalSession(): Promise<{ url: string }> {
    throw new Error(
      'Le portail de gestion et d’annulation Stripe n’est pas encore connecté en mode aperçu local.'
    );
  },
};
