import type { User as SupabaseUser } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import type {
  BillingInterval,
  EncounterType,
  LoginPayload,
  MemberFilters,
  MemberPreview,
  MemberReportPayload,
  MemberReportRecord,
  PrivacySettings,
  ProfilePhoto,
  ProfileUpdates,
  RegisterPayload,
  RegisterResult,
  ReportStatus,
  ReportTargetType,
  SubscriptionState,
  SubscriptionStatus,
  UserAccount,
} from '../types';
import {
  DEFAULT_PRIVACY_SETTINGS,
  MAX_PROFILE_PHOTOS,
  getInitials,
  getPrimaryPhoto,
  isSafeImageUrl,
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
  translateAuthError,
  validateRegistrationInput,
} from '../utils/validation';
import { createDefaultFreeSubscription } from '../utils/subscription';
import type {
  AuthEvent,
  AuthService,
  ProfileService,
  SubscriptionService,
} from './contracts';

const PHOTO_BUCKET = 'profile-photos';
const ACCENT_TONES: MemberPreview['accentTone'][] = ['violet', 'blue', 'indigo', 'plum'];

function getExtensionFromMime(mime: string): string {
  switch (mime) {
    case 'image/png':
      return 'png';
    case 'image/webp':
      return 'webp';
    case 'image/gif':
      return 'gif';
    default:
      return 'jpg';
  }
}

function parsePhotosColumn(raw: unknown): ProfilePhoto[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => ({
      id: typeof item.id === 'string' ? item.id : `ph-${Math.random().toString(36).slice(2, 8)}`,
      url: typeof item.url === 'string' ? item.url : '',
      storagePath: typeof item.storagePath === 'string' ? item.storagePath : undefined,
      isPrimary: Boolean(item.isPrimary),
      uploadedAt:
        typeof item.uploadedAt === 'string' ? item.uploadedAt : new Date().toISOString(),
      moderationStatus:
        item.moderationStatus === 'pending' ||
        item.moderationStatus === 'flagged' ||
        item.moderationStatus === 'approved'
          ? item.moderationStatus
          : undefined,
    }));
}

async function resolvePhotoUrls(photos: ProfilePhoto[]): Promise<ProfilePhoto[]> {
  if (!supabase || photos.length === 0) return photos;

  const validPaths = Array.from(
    new Set(
      photos
        .map((photo) => photo.storagePath)
        .filter(
          (path): path is string =>
            typeof path === 'string' && path.trim() !== '' && !path.includes('..')
        )
    )
  );

  const signedUrlMap = new Map<string, string>();
  if (validPaths.length > 0) {
    const { data, error } = await supabase.storage
      .from(PHOTO_BUCKET)
      .createSignedUrls(validPaths, 60 * 60);
    if (!error && Array.isArray(data)) {
      for (const entry of data) {
        if (entry?.path && typeof entry.signedUrl === 'string' && entry.signedUrl) {
          signedUrlMap.set(entry.path, entry.signedUrl);
        }
      }
    }
  }

  const resolved: ProfilePhoto[] = [];
  for (const photo of photos) {
    if (photo.storagePath) {
      const signed = signedUrlMap.get(photo.storagePath);
      if (signed) {
        resolved.push({ ...photo, url: signed });
        continue;
      }
    }
    if (isSafeImageUrl(photo.url)) {
      resolved.push(photo);
    }
  }
  return resolved;
}

function mapSupabaseUser(
  authUser: SupabaseUser,
  profileRow?: Record<string, unknown> | null,
  resolvedPhotos?: ProfilePhoto[]
): UserAccount {
  const meta = (authUser.user_metadata ?? {}) as Record<string, unknown>;
  const birthDate =
    (typeof profileRow?.birth_date === 'string' && profileRow.birth_date) ||
    (typeof meta.birth_date === 'string' && meta.birth_date) ||
    '';
  const computedAge = calculateExactAge(birthDate);
  const firstName =
    (typeof profileRow?.first_name === 'string' && profileRow.first_name) ||
    (typeof meta.first_name === 'string' && meta.first_name) ||
    'Membre';
  const preferredEncounter = (meta.preferred_encounter as EncounterType | undefined) ?? 'amoureux';
  const profileEncounters = Array.isArray(profileRow?.encounter_types)
    ? (profileRow!.encounter_types as EncounterType[])
    : [preferredEncounter];

  const visibility = profileRow?.visibility === 'discret' ? 'discret' : 'public';
  const privacy: PrivacySettings = normalizePrivacy(
    {
      visibility,
      showAge: typeof profileRow?.show_age === 'boolean' ? profileRow.show_age : true,
      showCity: typeof profileRow?.show_city === 'boolean' ? profileRow.show_city : true,
      showPhotos: typeof profileRow?.show_photos === 'boolean' ? profileRow.show_photos : true,
      allowMessages:
        typeof profileRow?.allow_messages === 'boolean' ? profileRow.allow_messages : true,
    },
    visibility
  );

  const photos = resolvedPhotos ?? parsePhotosColumn(profileRow?.photos);
  const primary = getPrimaryPhoto(photos);
  const fallbackPhotoUrl =
    typeof profileRow?.photo_url === 'string' && isSafeImageUrl(profileRow.photo_url)
      ? profileRow.photo_url
      : undefined;

  return normalizeUserAccount({
    id: authUser.id,
    firstName,
    email: authUser.email ?? '',
    birthDate,
    age: computedAge && computedAge >= 18 ? computedAge : 18,
    city: typeof profileRow?.city === 'string' ? profileRow.city : '',
    bio: typeof profileRow?.bio === 'string' ? profileRow.bio : '',
    photoDataUrl: primary?.url ?? fallbackPhotoUrl,
    photos,
    encounterTypes: profileEncounters,
    interests: Array.isArray(profileRow?.interests) ? (profileRow!.interests as string[]) : [],
    isAdultConfirmed: Boolean(profileRow?.is_adult_confirmed ?? meta.is_adult_confirmed),
    visibility: privacy.visibility,
    privacy,
    createdAt: authUser.created_at ?? new Date().toISOString(),
  });
}

async function fetchProfileRow(userId: string): Promise<Record<string, unknown> | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('profiles')
    .select(
      'first_name, birth_date, city, bio, encounter_types, interests, photo_url, photos, is_adult_confirmed, visibility, show_age, show_city, show_photos, allow_messages'
    )
    .eq('id', userId)
    .maybeSingle();

  if (error) {
    throw new Error('Impossible de charger votre profil depuis Supabase pour le moment.');
  }
  return data ? (data as Record<string, unknown>) : null;
}

async function persistProfileRow(userId: string, updates: ProfileUpdates): Promise<void> {
  if (!supabase) return;
  const payload: Record<string, unknown> = { id: userId };

  if (updates.firstName !== undefined) payload.first_name = updates.firstName;
  if (updates.city !== undefined) payload.city = updates.city;
  if (updates.bio !== undefined) payload.bio = updates.bio;
  if (updates.encounterTypes !== undefined) payload.encounter_types = updates.encounterTypes;
  if (updates.interests !== undefined) payload.interests = updates.interests;

  if (updates.photos !== undefined) {
    // Stocke le chemin Storage (pas d'URL signée expirante pour les objets privés)
    const sanitizedPhotos = updates.photos.map((photo) => ({
      id: photo.id,
      url: photo.storagePath ? '' : photo.url,
      storagePath: photo.storagePath,
      isPrimary: photo.isPrimary,
      uploadedAt: photo.uploadedAt,
      moderationStatus: photo.moderationStatus,
    }));
    payload.photos = sanitizedPhotos;
    const primary = getPrimaryPhoto(sanitizedPhotos);
    payload.photo_url = primary?.storagePath ? null : primary?.url ?? null;
  } else if (updates.photoDataUrl !== undefined) {
    payload.photo_url = updates.photoDataUrl;
  }

  if (updates.privacy !== undefined) {
    payload.visibility = updates.privacy.visibility;
    payload.show_age = updates.privacy.showAge;
    payload.show_city = updates.privacy.showCity;
    payload.show_photos = updates.privacy.showPhotos;
    payload.allow_messages = updates.privacy.allowMessages;
  } else if (updates.visibility !== undefined) {
    payload.visibility = updates.visibility;
  }

  const { id: _unusedId, ...updateFields } = payload;
  const { data: updatedRows, error: updateError } = await supabase
    .from('profiles')
    .update(updateFields)
    .eq('id', userId)
    .select('id');

  if (updateError) {
    throw new Error(
      'Impossible d’enregistrer votre profil dans Supabase. Vérifiez que le schéma est appliqué.'
    );
  }

  if (!updatedRows || updatedRows.length === 0) {
    const { data: authData } = await supabase.auth.getUser();
    const meta = (authData.user?.user_metadata ?? {}) as Record<string, unknown>;
    const birthDate = typeof meta.birth_date === 'string' ? meta.birth_date : undefined;
    if (!birthDate) {
      throw new Error(
        'Votre fiche profil est introuvable dans Supabase. Vérifiez que le script schema.sql est appliqué.'
      );
    }
    const { error: insertError } = await supabase.from('profiles').insert({
      ...payload,
      first_name:
        typeof payload.first_name === 'string'
          ? payload.first_name
          : typeof meta.first_name === 'string'
          ? meta.first_name
          : 'Membre',
      birth_date: birthDate,
      is_adult_confirmed: true,
    });
    if (insertError) {
      throw new Error(
        'Impossible d’enregistrer votre profil dans Supabase. Vérifiez que le schéma est appliqué.'
      );
    }
  }
}

export const supabaseAuthService: AuthService = {
  mode: 'supabase',

  async getCurrentUser(): Promise<UserAccount | null> {
    if (!supabase) return null;
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) return null;
    const profileRow = await fetchProfileRow(data.user.id);
    const resolvedPhotos = await resolvePhotoUrls(parsePhotosColumn(profileRow?.photos));
    return mapSupabaseUser(data.user, profileRow, resolvedPhotos);
  },

  async register(payload: RegisterPayload): Promise<RegisterResult> {
    if (!supabase) {
      throw new Error('La connexion à Supabase n’est pas encore configurée.');
    }

    const validationError = validateRegistrationInput(payload);
    if (validationError) {
      throw new Error(validationError);
    }

    const nameCheck = moderateTextContent(payload.firstName, 'name');
    if (!nameCheck.allowed) {
      throw new Error(nameCheck.reason ?? 'Ce prénom ne respecte pas notre charte.');
    }

    const normalizedEmail = payload.email.trim().toLowerCase();
    const redirectTo = `${window.location.origin}/`;

    const { data, error } = await supabase.auth.signUp({
      email: normalizedEmail,
      password: payload.password,
      options: {
        emailRedirectTo: redirectTo,
        data: {
          first_name: payload.firstName.trim(),
          birth_date: payload.birthDate,
          preferred_encounter: payload.preferredEncounter,
          is_adult_confirmed: true,
        },
      },
    });

    if (error) {
      throw new Error(translateAuthError(error.message));
    }

    if (!data.user) {
      throw new Error('Impossible de finaliser la création du compte. Veuillez réessayer.');
    }

    if (!data.session) {
      return {
        user: null,
        requiresEmailConfirmation: true,
        message:
          'Votre compte a bien été créé. Consultez votre boîte e-mail pour confirmer votre adresse avant de vous connecter.',
      };
    }

    const profileRow = await fetchProfileRow(data.user.id);
    const resolvedPhotos = await resolvePhotoUrls(parsePhotosColumn(profileRow?.photos));
    return {
      user: mapSupabaseUser(data.user, profileRow, resolvedPhotos),
      requiresEmailConfirmation: false,
      message: `Bienvenue ${payload.firstName.trim()} ! Votre compte Entre adultes est actif.`,
    };
  },

  async login(payload: LoginPayload): Promise<UserAccount> {
    if (!supabase) {
      throw new Error('La connexion à Supabase n’est pas encore configurée.');
    }
    if (!isValidEmail(payload.email)) {
      throw new Error('Veuillez saisir une adresse e-mail valide.');
    }
    if (!payload.password) {
      throw new Error('Veuillez saisir votre mot de passe.');
    }

    const { data, error } = await supabase.auth.signInWithPassword({
      email: payload.email.trim().toLowerCase(),
      password: payload.password,
    });

    if (error || !data.user) {
      throw new Error(translateAuthError(error?.message ?? 'Identifiants invalides.'));
    }

    const profileRow = await fetchProfileRow(data.user.id);
    const resolvedPhotos = await resolvePhotoUrls(parsePhotosColumn(profileRow?.photos));
    return mapSupabaseUser(data.user, profileRow, resolvedPhotos);
  },

  async logout(): Promise<void> {
    if (!supabase) return;
    await supabase.auth.signOut();
  },

  async requestPasswordReset(email: string): Promise<string> {
    if (!supabase) {
      throw new Error('La connexion à Supabase n’est pas encore configurée.');
    }
    if (!isValidEmail(email)) {
      throw new Error('Veuillez saisir une adresse e-mail valide.');
    }

    const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
      redirectTo: `${window.location.origin}/#reset-password`,
    });

    if (error) {
      throw new Error(translateAuthError(error.message));
    }

    return 'Si un compte correspond à cette adresse e-mail, vous recevrez un lien de réinitialisation dans quelques instants.';
  },

  async updatePassword(password: string, confirmPassword: string): Promise<string> {
    if (!supabase) {
      throw new Error('La connexion à Supabase n’est pas encore configurée.');
    }
    if (!isPasswordStrong(password)) {
      throw new Error(
        'Le nouveau mot de passe doit contenir au moins 8 caractères, une majuscule, une minuscule et un chiffre.'
      );
    }
    if (password !== confirmPassword) {
      throw new Error('La confirmation ne correspond pas au nouveau mot de passe.');
    }

    const { error } = await supabase.auth.updateUser({ password });
    if (error) {
      throw new Error(translateAuthError(error.message));
    }
    return 'Votre mot de passe a été mis à jour avec succès.';
  },

  onAuthStateChange(
    callback: (event: AuthEvent, user: UserAccount | null) => void
  ): () => void {
    if (!supabase) return () => {};

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (
        event !== 'SIGNED_IN' &&
        event !== 'SIGNED_OUT' &&
        event !== 'TOKEN_REFRESHED' &&
        event !== 'PASSWORD_RECOVERY'
      ) {
        return;
      }

      if (!session?.user) {
        callback(event, null);
        return;
      }

      try {
        const profileRow = await fetchProfileRow(session.user.id);
        const resolvedPhotos = await resolvePhotoUrls(parsePhotosColumn(profileRow?.photos));
        callback(event, mapSupabaseUser(session.user, profileRow, resolvedPhotos));
      } catch {
        // Évite un rejet de promesse non géré lors d'une panne réseau transitoire
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  },

  async updateProfile(updates: ProfileUpdates): Promise<UserAccount> {
    if (!supabase) {
      throw new Error('La connexion à Supabase n’est pas encore configurée.');
    }

    const { data: userData, error: userError } = await supabase.auth.getUser();
    if (userError || !userData.user) {
      throw new Error('Votre session a expiré. Veuillez vous reconnecter.');
    }

    if (updates.firstName !== undefined) {
      const nameCheck = moderateTextContent(updates.firstName, 'name');
      if (!nameCheck.allowed) {
        throw new Error(nameCheck.reason ?? 'Ce prénom ne respecte pas notre charte.');
      }
      const { error: metaError } = await supabase.auth.updateUser({
        data: { first_name: updates.firstName },
      });
      if (metaError) {
        throw new Error(
          'Impossible de mettre à jour votre prénom sur votre compte. Veuillez réessayer.'
        );
      }
    }

    if (updates.bio !== undefined) {
      const bioCheck = moderateTextContent(updates.bio, 'profile');
      if (!bioCheck.allowed) {
        throw new Error(bioCheck.reason ?? 'Votre description ne respecte pas notre charte.');
      }
    }

    await persistProfileRow(userData.user.id, updates);
    const profileRow = await fetchProfileRow(userData.user.id);
    const resolvedPhotos = await resolvePhotoUrls(parsePhotosColumn(profileRow?.photos));
    return mapSupabaseUser(userData.user, profileRow, resolvedPhotos);
  },
};

export const supabaseProfileService: ProfileService = {
  async uploadPhoto(user: UserAccount, file: File, maxPhotos = MAX_PROFILE_PHOTOS): Promise<ProfilePhoto> {
    if (!supabase) {
      throw new Error('La connexion à Supabase n’est pas encore configurée.');
    }
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError || !authData.user || authData.user.id !== user.id) {
      throw new Error('Votre session a changé ou expiré. Veuillez réessayer.');
    }
    const activeUserId = authData.user.id;
    const effectiveLimit = Math.max(1, Math.min(maxPhotos, MAX_PROFILE_PHOTOS));

    const initialRow = await fetchProfileRow(activeUserId);
    const initialPhotos = parsePhotosColumn(initialRow?.photos);
    if (initialPhotos.length >= effectiveLimit) {
      throw new Error(
        effectiveLimit === 1
          ? 'L’offre Gratuite inclut 1 photo de profil. Passez à l’offre Premium pour ajouter jusqu’à 6 photos.'
          : `Vous pouvez ajouter jusqu’à ${effectiveLimit} photos maximum.`
      );
    }

    const fileError = await validateAndModeratePhotoFile(file);
    if (fileError) {
      throw new Error(fileError);
    }

    const photoId = `ph-${crypto.randomUUID()}`;
    const ext = getExtensionFromMime(file.type);
    const storagePath = `${activeUserId}/${photoId}.${ext}`;

    const { error: uploadError } = await supabase.storage
      .from(PHOTO_BUCKET)
      .upload(storagePath, file, {
        contentType: file.type,
        upsert: false,
      });

    if (uploadError) {
      throw new Error(
        'Impossible d’envoyer la photo vers Supabase Storage. Vérifiez que le bucket profile-photos existe.'
      );
    }

    const { data: signedData } = await supabase.storage
      .from(PHOTO_BUCKET)
      .createSignedUrl(storagePath, 60 * 60);

    try {
      // Relit les photos les plus récentes en base pour éviter d'écraser un envoi concurrent
      const freshRow = await fetchProfileRow(activeUserId);
      const freshPhotos = parsePhotosColumn(freshRow?.photos);
      if (freshPhotos.length >= effectiveLimit) {
        await supabase.storage.from(PHOTO_BUCKET).remove([storagePath]);
        throw new Error(
          effectiveLimit === 1
            ? 'L’offre Gratuite inclut 1 photo de profil. Passez à l’offre Premium pour ajouter jusqu’à 6 photos.'
            : `Vous pouvez ajouter jusqu’à ${effectiveLimit} photos maximum.`
        );
      }

      const newPhoto: ProfilePhoto = {
        id: photoId,
        url: signedData?.signedUrl ?? '',
        storagePath,
        isPrimary: freshPhotos.length === 0,
        uploadedAt: new Date().toISOString(),
        moderationStatus: 'pending',
      };

      const nextPhotos = [...freshPhotos, newPhoto];
      await persistProfileRow(activeUserId, { photos: nextPhotos });
      return newPhoto;
    } catch (err) {
      // Nettoie le fichier déjà téléversé afin de ne laisser aucun fichier orphelin dans Storage
      await supabase.storage.from(PHOTO_BUCKET).remove([storagePath]).catch(() => undefined);
      throw err;
    }
  },

  async deletePhoto(user: UserAccount, photo: ProfilePhoto): Promise<UserAccount> {
    if (!supabase) {
      throw new Error('La connexion à Supabase n’est pas encore configurée.');
    }
    if (
      photo.storagePath &&
      (!photo.storagePath.startsWith(`${user.id}/`) || photo.storagePath.includes('..'))
    ) {
      throw new Error('Chemin de fichier photo invalide.');
    }

    const freshRow = await fetchProfileRow(user.id);
    const freshPhotos = parsePhotosColumn(freshRow?.photos);
    const remaining = freshPhotos.filter((p) => p.id !== photo.id);
    if (remaining.length > 0 && !remaining.some((p) => p.isPrimary)) {
      remaining[0] = { ...remaining[0], isPrimary: true };
    }

    // Met à jour la base en premier afin de ne jamais laisser une référence morte si la BDD échoue
    const updatedAccount = await supabaseAuthService.updateProfile({ photos: remaining });

    if (photo.storagePath && photo.storagePath.startsWith(`${user.id}/`)) {
      await supabase.storage.from(PHOTO_BUCKET).remove([photo.storagePath]).catch(() => undefined);
    }

    return updatedAccount;
  },

  async setPrimaryPhoto(user: UserAccount, photoId: string): Promise<UserAccount> {
    if (!supabase) {
      throw new Error('La connexion à Supabase n’est pas encore configurée.');
    }
    const freshRow = await fetchProfileRow(user.id);
    const freshPhotos = parsePhotosColumn(freshRow?.photos);
    const nextPhotos = freshPhotos.map((photo) => ({
      ...photo,
      isPrimary: photo.id === photoId,
    }));
    return supabaseAuthService.updateProfile({ photos: nextPhotos });
  },

  async clearProfileInfo(user: UserAccount): Promise<UserAccount> {
    return supabaseAuthService.updateProfile({
      city: '',
      bio: '',
      interests: [],
      privacy: user.privacy ?? DEFAULT_PRIVACY_SETTINGS,
    });
  },

  async deleteProfile(user: UserAccount): Promise<void> {
    if (!supabase) {
      throw new Error('La connexion à Supabase n’est pas encore configurée.');
    }

    const ownedPaths = new Set(
      user.photos
        .map((p) => p.storagePath)
        .filter(
          (path): path is string =>
            Boolean(path && path.startsWith(`${user.id}/`) && !path.includes('..'))
        )
    );

    const PAGE_SIZE = 100;
    let offset = 0;
    while (true) {
      const { data: listedFiles, error: listError } = await supabase.storage
        .from(PHOTO_BUCKET)
        .list(user.id, { limit: PAGE_SIZE, offset });
      if (listError) {
        throw new Error('Impossible de lister vos photos avant la suppression du compte.');
      }
      if (!Array.isArray(listedFiles) || listedFiles.length === 0) break;
      for (const item of listedFiles) {
        if (item.name && !item.name.includes('..')) {
          ownedPaths.add(`${user.id}/${item.name}`);
        }
      }
      if (listedFiles.length < PAGE_SIZE) break;
      offset += PAGE_SIZE;
    }

    const pathsToDelete = Array.from(ownedPaths);
    for (let i = 0; i < pathsToDelete.length; i += 100) {
      const batch = pathsToDelete.slice(i, i + 100);
      const { error: removeError } = await supabase.storage.from(PHOTO_BUCKET).remove(batch);
      if (removeError) {
        throw new Error('Impossible de supprimer toutes vos photos avant la suppression du compte.');
      }
    }

    // Suppression atomique complète (RGPD art. 17) sans repli silencieux vers un delete partiel
    const { error: rpcError } = await supabase.rpc('delete_my_account_permanently');
    if (rpcError) {
      throw new Error(
        'Impossible de supprimer définitivement votre compte pour le moment. Aucune suppression partielle n’a été appliquée.'
      );
    }

    await supabase.auth.signOut();
  },

  async exportPersonalData(): Promise<Record<string, unknown>> {
    if (!supabase) {
      throw new Error('La connexion à Supabase n’est pas encore configurée.');
    }
    const { data, error } = await supabase.rpc('export_my_personal_data');
    if (error || !data || typeof data !== 'object' || Array.isArray(data)) {
      throw new Error(
        'Impossible d’exporter vos données personnelles depuis Supabase pour le moment.'
      );
    }
    return data as Record<string, unknown>;
  },

  async listVisibleProfiles(
    filters: MemberFilters,
    currentUser?: UserAccount | null
  ): Promise<MemberPreview[]> {
    if (!supabase) return [];

    // Projection RGPD via RPC sécurisée (n'expose ni e-mail ni date de naissance exacte)
    const { data, error } = await supabase.rpc('get_visible_member_profiles');
    if (error || !Array.isArray(data)) {
      throw new Error('Impossible de charger la liste des membres pour le moment.');
    }

    const mapped = await Promise.all(
      data.map(async (rawRow, idx): Promise<MemberPreview | null> => {
        const row = rawRow as Record<string, unknown>;
        const id = typeof row.id === 'string' ? row.id : `m-${idx}`;
        const firstName = typeof row.first_name === 'string' ? row.first_name : 'Membre';
        const encounterTypes: EncounterType[] = Array.isArray(row.encounter_types)
          ? (row.encounter_types as EncounterType[])
          : ['amoureux'];
        const interests = Array.isArray(row.interests) ? (row.interests as string[]) : [];
        const city = typeof row.city === 'string' ? row.city : undefined;
        const bio = typeof row.bio === 'string' ? row.bio : '';
        const rawPhotos = parsePhotosColumn(row.photos);
        const resolvedPhotos = await resolvePhotoUrls(rawPhotos);
        const primary = getPrimaryPhoto(resolvedPhotos);
        const fallbackUrl =
          typeof row.primary_photo_url === 'string' && isSafeImageUrl(row.primary_photo_url)
            ? row.primary_photo_url
            : undefined;

        const tempPreview: MemberPreview = {
          id,
          firstName,
          age: typeof row.age === 'number' ? row.age : undefined,
          city,
          bio: bio.trim() || 'Ce membre n’a pas encore rédigé de description.',
          encounterTypes,
          interests,
          initials: getInitials(firstName),
          accentTone: ACCENT_TONES[idx % ACCENT_TONES.length],
          availability: id === currentUser?.id ? 'Votre profil' : 'Membre vérifié 18+',
          primaryPhotoUrl: primary?.url ?? fallbackUrl,
          photos: resolvedPhotos,
          allowMessages: typeof row.allow_messages === 'boolean' ? row.allow_messages : true,
          isOwnProfile: id === currentUser?.id,
          isPremium: Boolean(row.is_premium),
        };

        return matchesMemberFilters(tempPreview, filters, currentUser?.interests)
          ? tempPreview
          : null;
      })
    );

    return mapped.filter((item): item is MemberPreview => item !== null);
  },
};

export const supabaseDiscoveryService = {
  async listFavoriteIds(userId: string): Promise<string[]> {
    if (!supabase) return [];
    const { data, error } = await supabase
      .from('member_favorites')
      .select('favorite_member_id')
      .eq('user_id', userId);
    if (error || !Array.isArray(data)) {
      throw new Error('Impossible de charger vos favoris pour le moment.');
    }
    return data
      .map((row) => (typeof row.favorite_member_id === 'string' ? row.favorite_member_id : ''))
      .filter(Boolean);
  },

  async toggleFavorite(userId: string, memberId: string): Promise<string[]> {
    if (!supabase) {
      throw new Error('La connexion à Supabase n’est pas encore configurée.');
    }
    if (memberId === userId) {
      throw new Error('Vous ne pouvez pas ajouter votre propre profil aux favoris.');
    }
    const existing = await this.listFavoriteIds(userId);
    if (existing.includes(memberId)) {
      const { error } = await supabase
        .from('member_favorites')
        .delete()
        .eq('user_id', userId)
        .eq('favorite_member_id', memberId);
      if (error) {
        throw new Error('Impossible de retirer ce membre des favoris.');
      }
      return existing.filter((id) => id !== memberId);
    }

    const { error } = await supabase.from('member_favorites').insert({
      user_id: userId,
      favorite_member_id: memberId,
    });
    if (error) {
      if (error.code === '23505') {
        return existing.includes(memberId) ? existing : [...existing, memberId];
      }
      throw new Error('Impossible d’ajouter ce membre aux favoris.');
    }
    return [...existing, memberId];
  },

  async listBlockedMembers(userId: string) {
    if (!supabase) return [];
    const { data, error } = await supabase
      .from('member_blocks')
      .select('blocked_member_id, member_first_name, member_city, member_initials, created_at')
      .eq('blocker_id', userId)
      .order('created_at', { ascending: false });
    if (error || !Array.isArray(data)) {
      throw new Error('Impossible de charger la liste des membres bloqués.');
    }
    return data.map((row) => ({
      memberId: String(row.blocked_member_id),
      firstName: typeof row.member_first_name === 'string' ? row.member_first_name : 'Membre',
      city: typeof row.member_city === 'string' ? row.member_city : undefined,
      initials: typeof row.member_initials === 'string' ? row.member_initials : 'EA',
      blockedAt:
        typeof row.created_at === 'string' ? row.created_at : new Date().toISOString(),
    }));
  },

  async blockMember(userId: string, member: MemberPreview) {
    if (!supabase) {
      throw new Error('La connexion à Supabase n’est pas encore configurée.');
    }
    const { error } = await supabase.from('member_blocks').upsert(
      {
        blocker_id: userId,
        blocked_member_id: member.id,
        member_first_name: member.firstName,
        member_city: member.city ?? null,
        member_initials: member.initials,
      },
      { onConflict: 'blocker_id,blocked_member_id' }
    );
    if (error) {
      throw new Error('Impossible de bloquer ce membre pour le moment.');
    }
    // Retire automatiquement des favoris si présent
    await supabase
      .from('member_favorites')
      .delete()
      .eq('user_id', userId)
      .eq('favorite_member_id', member.id);

    return this.listBlockedMembers(userId);
  },

  async unblockMember(userId: string, memberId: string) {
    if (!supabase) {
      throw new Error('La connexion à Supabase n’est pas encore configurée.');
    }
    const { error } = await supabase
      .from('member_blocks')
      .delete()
      .eq('blocker_id', userId)
      .eq('blocked_member_id', memberId);
    if (error) {
      throw new Error('Impossible de débloquer ce membre pour le moment.');
    }
    return this.listBlockedMembers(userId);
  },

  async reportMember(userId: string, payload: MemberReportPayload): Promise<void> {
    if (!supabase) {
      throw new Error('La connexion à Supabase n’est pas encore configurée.');
    }
    const rateErr = checkAndRecordRateLimit('report', userId);
    if (rateErr) {
      throw new Error(rateErr);
    }

    const targetType: ReportTargetType = payload.targetType ?? 'profile';
    const { error } = await supabase.from('member_reports').insert({
      reporter_id: userId,
      reported_member_id: payload.reportedMemberId,
      reported_member_name: payload.reportedMemberName?.trim().slice(0, 80) ?? null,
      target_type: targetType,
      target_message_id: payload.targetMessageId ?? null,
      conversation_id: payload.conversationId ?? null,
      message_excerpt: payload.messageExcerpt?.trim().slice(0, 500) ?? null,
      reason: payload.reason,
      details: payload.details.trim().slice(0, 1000),
      status: 'en_attente',
    });
    if (error) {
      throw new Error('Impossible d’enregistrer le signalement. Veuillez réessayer.');
    }
  },

  async listSubmittedReports(userId: string): Promise<MemberReportRecord[]> {
    if (!supabase) return [];
    const { data, error } = await supabase
      .from('member_reports')
      .select(
        'id, reported_member_id, reported_member_name, target_type, reason, details, message_excerpt, status, created_at'
      )
      .eq('reporter_id', userId)
      .order('created_at', { ascending: false });
    if (error || !Array.isArray(data)) {
      throw new Error('Impossible de charger vos signalements pour le moment.');
    }

    return data.map((row) => ({
      id: String(row.id),
      reportedMemberId: String(row.reported_member_id),
      reportedMemberName:
        typeof row.reported_member_name === 'string' ? row.reported_member_name : undefined,
      targetType: row.target_type === 'message' ? 'message' : 'profile',
      reason: row.reason as MemberReportRecord['reason'],
      details: typeof row.details === 'string' ? row.details : '',
      messageExcerpt:
        typeof row.message_excerpt === 'string' ? row.message_excerpt : undefined,
      status: (
        ['en_attente', 'en_cours', 'traite', 'classe'].includes(String(row.status))
          ? String(row.status)
          : 'en_attente'
      ) as ReportStatus,
      createdAt:
        typeof row.created_at === 'string' ? row.created_at : new Date().toISOString(),
    }));
  },
};

function mapMessageRow(row: Record<string, unknown>): {
  id: string;
  conversationId: string;
  senderId: string;
  content: string;
  sentAt: string;
  readAt: string | null;
} {
  return {
    id: String(row.id),
    conversationId: String(row.conversation_id),
    senderId: String(row.sender_id),
    content: typeof row.content === 'string' ? row.content : '',
    sentAt: typeof row.created_at === 'string' ? row.created_at : new Date().toISOString(),
    readAt: typeof row.read_at === 'string' ? row.read_at : null,
  };
}

export const supabaseMessagingService = {
  async listConversations(userId: string) {
    if (!supabase) return [];

    // Les politiques RLS garantissent que seuls les deux participants reçoivent leurs conversations
    const { data: convRows, error } = await supabase
      .from('conversations')
      .select('id, participant_a, participant_b, updated_at')
      .order('updated_at', { ascending: false });

    if (error) {
      throw new Error('Impossible de charger vos conversations pour le moment.');
    }
    if (!Array.isArray(convRows) || convRows.length === 0) return [];

    const partnerIds = new Set(
      convRows.map((row) =>
        String(row.participant_a) === userId
          ? String(row.participant_b)
          : String(row.participant_a)
      )
    );

    const { data: profileRows, error: profileError } = await supabase.rpc(
      'get_visible_member_profiles'
    );
    if (profileError) {
      throw new Error('Impossible de charger les profils de vos correspondants.');
    }

    const relevantRows = Array.isArray(profileRows)
      ? (profileRows as Record<string, unknown>[]).filter(
          (row) => typeof row.id === 'string' && partnerIds.has(row.id)
        )
      : [];

    const partnerProfiles = await Promise.all(
      relevantRows.map(async (row, idx) => {
        const id = String(row.id);
        const firstName = typeof row.first_name === 'string' ? row.first_name : 'Membre';
        const city = typeof row.city === 'string' ? row.city : undefined;
        const resolvedPhotos = await resolvePhotoUrls(parsePhotosColumn(row.photos));
        const primary = getPrimaryPhoto(resolvedPhotos);
        const fallbackUrl =
          typeof row.primary_photo_url === 'string' && isSafeImageUrl(row.primary_photo_url)
            ? row.primary_photo_url
            : undefined;
        return {
          id,
          firstName,
          city,
          initials: getInitials(firstName),
          accentTone: ACCENT_TONES[idx % ACCENT_TONES.length],
          primaryPhotoUrl: primary?.url ?? fallbackUrl,
        };
      })
    );
    const profileMap = new Map(partnerProfiles.map((p) => [p.id, p]));

    const convIds = convRows.map((c) => String(c.id));
    const { data: messageRows, error: messagesError } = await supabase
      .from('messages')
      .select('id, conversation_id, sender_id, content, read_at, created_at')
      .in('conversation_id', convIds)
      .order('created_at', { ascending: false })
      .limit(1000);

    if (messagesError) {
      throw new Error('Impossible de charger vos messages pour le moment.');
    }

    const messagesByConv = new Map<string, ReturnType<typeof mapMessageRow>[]>();
    (messageRows ?? [])
      .slice()
      .reverse()
      .forEach((row) => {
        const mapped = mapMessageRow(row as Record<string, unknown>);
        const list = messagesByConv.get(mapped.conversationId) ?? [];
        list.push(mapped);
        messagesByConv.set(mapped.conversationId, list);
      });

    return convRows.map((row, idx) => {
      const id = String(row.id);
      const otherId =
        String(row.participant_a) === userId
          ? String(row.participant_b)
          : String(row.participant_a);
      const profile = profileMap.get(otherId);
      const messages = messagesByConv.get(id) ?? [];
      const unreadCount = messages.filter(
        (m) => m.senderId !== userId && !m.readAt
      ).length;

      return {
        id,
        memberId: otherId,
        memberName: profile?.firstName ?? 'Membre',
        memberCity: profile?.city ?? 'Ville masquée',
        memberInitials: profile?.initials ?? 'EA',
        memberAccent: profile?.accentTone ?? ACCENT_TONES[idx % ACCENT_TONES.length],
        memberPhotoUrl: profile?.primaryPhotoUrl,
        unreadCount,
        updatedAt:
          typeof row.updated_at === 'string'
            ? row.updated_at
            : messages[messages.length - 1]?.sentAt ?? new Date().toISOString(),
        messages,
      };
    });
  },

  async getConversationMessages(_userId: string, conversationId: string) {
    if (!supabase) return [];
    const { data, error } = await supabase
      .from('messages')
      .select('id, conversation_id, sender_id, content, read_at, created_at')
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: false })
      .limit(500);

    if (error || !Array.isArray(data)) {
      throw new Error('Impossible de charger les messages de cette conversation.');
    }
    return data
      .slice()
      .reverse()
      .map((row) => mapMessageRow(row as Record<string, unknown>));
  },

  async startOrGetConversation(userId: string, member: MemberPreview) {
    if (!supabase) {
      throw new Error('La connexion à Supabase n’est pas encore configurée.');
    }

    // Tri ASCII strict aligné sur l'opérateur UUID < UUID de PostgreSQL
    const normA = userId.toLowerCase();
    const normB = member.id.toLowerCase();
    const [participantA, participantB] = normA < normB ? [normA, normB] : [normB, normA];

    const { data: existing, error: existingError } = await supabase
      .from('conversations')
      .select('id, updated_at')
      .eq('participant_a', participantA)
      .eq('participant_b', participantB)
      .maybeSingle();

    if (existingError) {
      throw new Error('Impossible de vérifier cette conversation pour le moment.');
    }

    if (existing) {
      const messages = await this.getConversationMessages(userId, String(existing.id));
      const unreadCount = messages.filter((m) => m.senderId !== userId && !m.readAt).length;
      return {
        id: String(existing.id),
        memberId: member.id,
        memberName: member.firstName,
        memberCity: member.city ?? 'Ville masquée',
        memberInitials: member.initials,
        memberAccent: member.accentTone,
        memberPhotoUrl: member.primaryPhotoUrl,
        unreadCount,
        updatedAt:
          typeof existing.updated_at === 'string'
            ? existing.updated_at
            : new Date().toISOString(),
        messages,
      };
    }

    const { data: created, error } = await supabase
      .from('conversations')
      .insert({
        participant_a: participantA,
        participant_b: participantB,
      })
      .select('id, updated_at')
      .single();

    if (error || !created) {
      throw new Error(
        'Impossible d’ouvrir cette conversation. Vérifiez que ce membre accepte les messages et n’est pas bloqué.'
      );
    }

    return {
      id: String(created.id),
      memberId: member.id,
      memberName: member.firstName,
      memberCity: member.city ?? 'Ville masquée',
      memberInitials: member.initials,
      memberAccent: member.accentTone,
      memberPhotoUrl: member.primaryPhotoUrl,
      unreadCount: 0,
      updatedAt:
        typeof created.updated_at === 'string'
          ? created.updated_at
          : new Date().toISOString(),
      messages: [],
    };
  },

  async sendMessage(userId: string, conversationId: string, content: string) {
    if (!supabase) {
      throw new Error('La connexion à Supabase n’est pas encore configurée.');
    }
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

    const { data, error } = await supabase
      .from('messages')
      .insert({
        conversation_id: conversationId,
        sender_id: userId,
        content: trimmed,
      })
      .select('id, conversation_id, sender_id, content, read_at, created_at')
      .single();

    if (error || !data) {
      throw new Error(
        'Impossible d’envoyer ce message. Vérifiez que la conversation est toujours active.'
      );
    }

    return mapMessageRow(data as Record<string, unknown>);
  },

  async markConversationRead(userId: string, conversationId: string): Promise<void> {
    if (!supabase) return;
    const { error } = await supabase
      .from('messages')
      .update({ read_at: new Date().toISOString() })
      .eq('conversation_id', conversationId)
      .neq('sender_id', userId)
      .is('read_at', null);
    if (error) {
      throw new Error('Impossible de marquer les messages comme lus pour le moment.');
    }
  },

  async deleteConversation(_userId: string, conversationId: string): Promise<void> {
    if (!supabase) {
      throw new Error('La connexion à Supabase n’est pas encore configurée.');
    }
    const { error } = await supabase
      .from('conversations')
      .delete()
      .eq('id', conversationId);
    if (error) {
      throw new Error('Impossible de supprimer cette conversation.');
    }
  },

  subscribeToUpdates(
    userId: string,
    handlers: {
      onMessage: (message: ReturnType<typeof mapMessageRow>) => void;
      onMessageUpdated?: (message: ReturnType<typeof mapMessageRow>) => void;
      onConversationDeleted?: (conversationId: string) => void;
    }
  ): () => void {
    if (!supabase) return () => {};
    const client = supabase;

    const channel = client
      .channel(`private-messaging-${userId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages' },
        (payload) => {
          if (payload.new && typeof payload.new === 'object') {
            handlers.onMessage(mapMessageRow(payload.new as Record<string, unknown>));
          }
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'messages' },
        (payload) => {
          if (handlers.onMessageUpdated && payload.new && typeof payload.new === 'object') {
            handlers.onMessageUpdated(mapMessageRow(payload.new as Record<string, unknown>));
          }
        }
      )
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'conversations' },
        (payload) => {
          const deletedId =
            payload.old && typeof payload.old === 'object'
              ? (payload.old as Record<string, unknown>).id
              : undefined;
          if (handlers.onConversationDeleted && typeof deletedId === 'string') {
            handlers.onConversationDeleted(deletedId);
          }
        }
      )
      .subscribe();

    return () => {
      void client.removeChannel(channel);
    };
  },
};

const VALID_SUBSCRIPTION_STATUSES: SubscriptionStatus[] = [
  'active',
  'trialing',
  'past_due',
  'canceled',
  'incomplete',
  'unpaid',
];

function isSafeHttpsUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || (parsed.protocol === 'http:' && parsed.hostname === 'localhost');
  } catch {
    return false;
  }
}

export const supabaseSubscriptionService: SubscriptionService = {
  async getSubscription(userId: string): Promise<SubscriptionState> {
    if (!supabase) {
      return createDefaultFreeSubscription(userId);
    }
    const { data, error } = await supabase
      .from('subscriptions')
      .select('user_id, plan, status, billing_interval, current_period_end, cancel_at_period_end')
      .eq('user_id', userId)
      .maybeSingle();

    if (error) {
      throw new Error('Impossible de vérifier votre abonnement auprès de Supabase pour le moment.');
    }
    if (!data) {
      return createDefaultFreeSubscription(userId);
    }

    const plan = data.plan === 'premium' ? 'premium' : 'free';
    const status = VALID_SUBSCRIPTION_STATUSES.includes(data.status as SubscriptionStatus)
      ? (data.status as SubscriptionStatus)
      : 'active';
    const billingInterval: BillingInterval | null =
      data.billing_interval === 'month' || data.billing_interval === 'year'
        ? data.billing_interval
        : null;

    return {
      userId: String(data.user_id),
      plan,
      status,
      billingInterval,
      currentPeriodEnd:
        typeof data.current_period_end === 'string' ? data.current_period_end : null,
      cancelAtPeriodEnd: Boolean(data.cancel_at_period_end),
    };
  },

  async getDailySentMessageCount(): Promise<number> {
    if (!supabase) return 0;
    const { data, error } = await supabase.rpc('get_daily_sent_message_count');
    if (error || typeof data !== 'number') {
      throw new Error('Impossible de récupérer votre quota de messages quotidien.');
    }
    return Math.max(0, data);
  },

  async listAdmirers(): Promise<MemberPreview[]> {
    if (!supabase) return [];
    const { data, error } = await supabase.rpc('get_members_who_favorited_me');
    if (error || !Array.isArray(data)) {
      throw new Error('Impossible de charger la liste des membres qui vous ont ajouté en favori.');
    }

    return Promise.all(
      data.map(async (rawRow, idx): Promise<MemberPreview> => {
        const row = rawRow as Record<string, unknown>;
        const id = typeof row.id === 'string' ? row.id : `adm-${idx}`;
        const firstName = typeof row.first_name === 'string' ? row.first_name : 'Membre';
        const encounterTypes: EncounterType[] = Array.isArray(row.encounter_types)
          ? (row.encounter_types as EncounterType[])
          : ['amoureux'];
        const interests = Array.isArray(row.interests) ? (row.interests as string[]) : [];
        const city = typeof row.city === 'string' ? row.city : undefined;
        const bio = typeof row.bio === 'string' ? row.bio : '';
        const rawPhotos = parsePhotosColumn(row.photos);
        const resolvedPhotos = await resolvePhotoUrls(rawPhotos);
        const primary = getPrimaryPhoto(resolvedPhotos);
        const fallbackUrl =
          typeof row.primary_photo_url === 'string' && isSafeImageUrl(row.primary_photo_url)
            ? row.primary_photo_url
            : undefined;

        return {
          id,
          firstName,
          age: typeof row.age === 'number' ? row.age : undefined,
          city,
          bio: bio.trim() || 'Ce membre n’a pas encore rédigé de description.',
          encounterTypes,
          interests,
          initials: getInitials(firstName),
          accentTone: ACCENT_TONES[idx % ACCENT_TONES.length],
          availability: 'Vous a ajouté en favori',
          primaryPhotoUrl: primary?.url ?? fallbackUrl,
          photos: resolvedPhotos,
          allowMessages: typeof row.allow_messages === 'boolean' ? row.allow_messages : true,
          isOwnProfile: false,
          isPremium: Boolean(row.is_premium),
        };
      })
    );
  },

  async startCheckoutSession(interval: BillingInterval): Promise<{ url: string }> {
    const checkoutEndpoint = (import.meta.env.VITE_STRIPE_CHECKOUT_URL as string | undefined)?.trim();
    if (!checkoutEndpoint || !isSafeHttpsUrl(checkoutEndpoint)) {
      throw new Error(
        'Le paiement Stripe n’est pas encore configuré sur ce projet. Aucun débit n’a été effectué et l’offre Premium n’a pas été activée.'
      );
    }

    if (!supabase) {
      throw new Error(
        'La connexion Supabase est requise pour ouvrir une session Stripe sécurisée. Aucun paiement n’a été effectué.'
      );
    }

    const { data: sessionData } = await supabase.auth.getSession();
    const accessToken = sessionData.session?.access_token;
    if (!accessToken) {
      throw new Error('Votre session a expiré. Veuillez vous reconnecter avant de souscrire.');
    }

    const response = await fetch(checkoutEndpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ interval }),
    });

    if (!response.ok) {
      let detail = '';
      try {
        const body = (await response.json()) as { error?: string };
        detail = typeof body.error === 'string' ? body.error : '';
      } catch {
        detail = '';
      }
      throw new Error(
        detail ||
          'Le service de paiement Stripe est temporairement indisponible. Aucun débit n’a été effectué.'
      );
    }

    const payload = (await response.json()) as { url?: string };
    if (!payload.url || !isSafeHttpsUrl(payload.url)) {
      throw new Error(
        'La session Stripe renvoyée est invalide. Aucun paiement n’a été effectué.'
      );
    }

    return { url: payload.url };
  },

  async startPortalSession(): Promise<{ url: string }> {
    const portalEndpoint = (import.meta.env.VITE_STRIPE_PORTAL_URL as string | undefined)?.trim();
    if (!portalEndpoint || !isSafeHttpsUrl(portalEndpoint)) {
      throw new Error(
        'Le portail de gestion et d’annulation Stripe n’est pas encore configuré sur ce projet.'
      );
    }

    if (!supabase) {
      throw new Error(
        'La connexion Supabase est requise pour ouvrir le portail client Stripe.'
      );
    }

    const { data: sessionData } = await supabase.auth.getSession();
    const accessToken = sessionData.session?.access_token;
    if (!accessToken) {
      throw new Error('Votre session a expiré. Veuillez vous reconnecter.');
    }

    const response = await fetch(portalEndpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
    });

    if (!response.ok) {
      let detail = '';
      try {
        const body = (await response.json()) as { error?: string };
        detail = typeof body.error === 'string' ? body.error : '';
      } catch {
        detail = '';
      }
      throw new Error(
        detail || 'Le portail de gestion Stripe est temporairement indisponible.'
      );
    }

    const payload = (await response.json()) as { url?: string };
    if (!payload.url || !isSafeHttpsUrl(payload.url)) {
      throw new Error('Le lien de portail Stripe renvoyé est invalide.');
    }

    return { url: payload.url };
  },
};
