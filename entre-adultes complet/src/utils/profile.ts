import type { MemberPreview, PrivacySettings, ProfilePhoto, UserAccount } from '../types';

export const MAX_PROFILE_PHOTOS = 6;
export const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
export const ALLOWED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
] as const;

export const SUGGESTED_INTERESTS = [
  'Cinéma',
  'Voyages',
  'Gastronomie',
  'Musique live',
  'Expositions',
  'Littérature',
  'Sport',
  'Randonnée',
  'Photographie',
  'Théâtre',
  'Œnologie',
  'Cuisine',
  'Design',
  'Architecture',
  'Jazz',
  'Jeux de société',
];

export const DEFAULT_PRIVACY_SETTINGS: PrivacySettings = {
  visibility: 'public',
  showAge: true,
  showCity: true,
  showPhotos: true,
  allowMessages: true,
};

export function normalizePrivacy(
  raw?: Partial<PrivacySettings> | null,
  fallbackVisibility: 'public' | 'discret' = 'public'
): PrivacySettings {
  return {
    visibility: raw?.visibility ?? fallbackVisibility,
    showAge: raw?.showAge ?? true,
    showCity: raw?.showCity ?? true,
    showPhotos: raw?.showPhotos ?? true,
    allowMessages: raw?.allowMessages ?? true,
  };
}

export function isSafeImageUrl(url: string | undefined): url is string {
  if (!url) return false;
  if (/^data:image\/(jpeg|jpg|png|webp|gif);base64,/i.test(url)) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function validatePhotoFile(file: File): string | null {
  if (!ALLOWED_IMAGE_MIME_TYPES.includes(file.type as (typeof ALLOWED_IMAGE_MIME_TYPES)[number])) {
    return 'Format non pris en charge. Utilisez JPG, PNG, WebP ou GIF.';
  }
  if (file.size > MAX_PHOTO_BYTES) {
    return 'Chaque photo doit faire 2 Mo maximum.';
  }
  return null;
}

export function getInitials(firstName: string): string {
  const parts = firstName
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'EA';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function getPrimaryPhoto(photos: ProfilePhoto[]): ProfilePhoto | undefined {
  return photos.find((p) => p.isPrimary) ?? photos[0];
}

export function normalizeUserAccount(account: UserAccount): UserAccount {
  const privacy = normalizePrivacy(account.privacy, account.visibility);
  let photos: ProfilePhoto[] = Array.isArray(account.photos)
    ? account.photos.filter(
        (p) => Boolean(p.storagePath && p.storagePath.trim().length > 0) || isSafeImageUrl(p.url)
      )
    : [];

  if (photos.length === 0 && account.photoDataUrl && isSafeImageUrl(account.photoDataUrl)) {
    photos = [
      {
        id: 'legacy-primary',
        url: account.photoDataUrl,
        isPrimary: true,
        uploadedAt: account.createdAt,
      },
    ];
  }

  const primary = getPrimaryPhoto(photos);
  return {
    ...account,
    visibility: privacy.visibility,
    privacy,
    photos,
    photoDataUrl: primary?.url,
    interests: Array.isArray(account.interests) ? account.interests : [],
  };
}

/**
 * Projection strictement respectueuse de la confidentialité :
 * ne transfère jamais l'adresse e-mail ni la date de naissance exacte.
 */
export function buildPublicProfilePreview(user: UserAccount): MemberPreview {
  const normalized = normalizeUserAccount(user);
  const { privacy } = normalized;
  const visiblePhotos = privacy.showPhotos ? normalized.photos : [];
  const primary = privacy.showPhotos ? getPrimaryPhoto(visiblePhotos) : undefined;

  return {
    id: normalized.id,
    firstName: normalized.firstName,
    age: privacy.showAge ? normalized.age : undefined,
    city: privacy.showCity && normalized.city.trim() ? normalized.city.trim() : undefined,
    bio: normalized.bio.trim() || 'Ce membre n’a pas encore rédigé de description.',
    encounterTypes: normalized.encounterTypes,
    interests: normalized.interests,
    initials: getInitials(normalized.firstName),
    accentTone: 'violet',
    availability: privacy.visibility === 'public' ? 'Votre profil public' : 'En mode discret',
    primaryPhotoUrl: primary?.url,
    photos: visiblePhotos,
    allowMessages: privacy.allowMessages,
    isOwnProfile: true,
  };
}

export function matchesAgeRange(
  age: number | undefined,
  preset: 'tous' | '18-25' | '26-35' | '36-45' | '46+' = 'tous'
): boolean {
  if (preset === 'tous') return true;
  if (typeof age !== 'number') return false;
  switch (preset) {
    case '18-25':
      return age >= 18 && age <= 25;
    case '26-35':
      return age >= 26 && age <= 35;
    case '36-45':
      return age >= 36 && age <= 45;
    case '46+':
      return age >= 46;
  }
}

export function matchesMemberFilters(
  member: MemberPreview,
  filters: {
    query: string;
    city?: string;
    ageRange?: 'tous' | '18-25' | '26-35' | '36-45' | '46+';
    encounterType: string;
    withPhotoOnly?: boolean;
    withBioOnly?: boolean;
    sharedInterestsOnly?: boolean;
  },
  currentUserInterests?: string[]
): boolean {
  if (filters.encounterType !== 'tous' && !member.encounterTypes.includes(filters.encounterType as 'amical' | 'amoureux' | 'autre')) {
    return false;
  }

  if (!matchesAgeRange(member.age, filters.ageRange ?? 'tous')) {
    return false;
  }

  const cityQuery = (filters.city ?? '').trim().toLowerCase();
  if (cityQuery && !(member.city ?? '').toLowerCase().includes(cityQuery)) {
    return false;
  }

  if (filters.withPhotoOnly) {
    const hasPhoto = Boolean(member.primaryPhotoUrl || (member.photos && member.photos.length > 0));
    if (!hasPhoto) return false;
  }

  if (filters.withBioOnly) {
    const trimmedBio = member.bio.trim();
    const isEmptyPlaceholder =
      trimmedBio.length < 20 ||
      trimmedBio.toLowerCase().startsWith('ce membre n’a pas encore rédigé');
    if (isEmptyPlaceholder) return false;
  }

  if (filters.sharedInterestsOnly) {
    const normalizedMine = new Set(
      (currentUserInterests ?? []).map((item) => item.trim().toLowerCase()).filter(Boolean)
    );
    if (normalizedMine.size === 0) return false;
    const hasOverlap = member.interests.some((interest) =>
      normalizedMine.has(interest.trim().toLowerCase())
    );
    if (!hasOverlap) return false;
  }

  const q = filters.query.trim().toLowerCase();
  if (q) {
    const hay = `${member.firstName} ${member.city ?? ''} ${member.bio} ${member.interests.join(' ')}`.toLowerCase();
    if (!hay.includes(q)) return false;
  }

  return true;
}
