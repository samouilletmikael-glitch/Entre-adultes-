export type EncounterType = 'amical' | 'amoureux' | 'autre';

export type LegalDocKey = 'mentions' | 'confidentialite' | 'cgu' | 'charte' | 'contact';

export type PhotoModerationStatus = 'approved' | 'pending' | 'flagged';

export interface ProfilePhoto {
  id: string;
  url: string;
  storagePath?: string;
  isPrimary: boolean;
  uploadedAt: string;
  moderationStatus?: PhotoModerationStatus;
}

export interface PrivacySettings {
  visibility: 'public' | 'discret';
  showAge: boolean;
  showCity: boolean;
  showPhotos: boolean;
  allowMessages: boolean;
}

export interface UserAccount {
  id: string;
  firstName: string;
  email: string;
  birthDate: string;
  age: number;
  city: string;
  bio: string;
  photoDataUrl?: string;
  photos: ProfilePhoto[];
  encounterTypes: EncounterType[];
  interests: string[];
  isAdultConfirmed: boolean;
  visibility: 'public' | 'discret';
  privacy: PrivacySettings;
  createdAt: string;
}

export interface ProfileUpdates {
  firstName?: string;
  city?: string;
  bio?: string;
  encounterTypes?: EncounterType[];
  interests?: string[];
  photoDataUrl?: string;
  photos?: ProfilePhoto[];
  visibility?: 'public' | 'discret';
  privacy?: PrivacySettings;
}

export type AuthModalMode = 'register' | 'login' | 'forgot' | 'reset';

export interface AuthFeedback {
  type: 'success' | 'info' | 'error';
  message: string;
}

export interface RegisterPayload {
  firstName: string;
  email: string;
  password: string;
  confirmPassword: string;
  birthDate: string;
  preferredEncounter: EncounterType;
  acceptedCharter: boolean;
}

export interface RegisterResult {
  user: UserAccount | null;
  requiresEmailConfirmation: boolean;
  message: string;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export type SubscriptionPlan = 'free' | 'premium';

export type BillingInterval = 'month' | 'year';

export type SubscriptionStatus =
  | 'active'
  | 'trialing'
  | 'past_due'
  | 'canceled'
  | 'incomplete'
  | 'unpaid';

export interface SubscriptionState {
  userId: string;
  plan: SubscriptionPlan;
  status: SubscriptionStatus;
  billingInterval: BillingInterval | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
}

export interface PlanEntitlements {
  maxPhotos: number;
  dailyMessagesLimit: number | null;
  advancedFilters: boolean;
  seeAdmirers: boolean;
  featuredProfile: boolean;
  premiumBadge: boolean;
}

export interface MemberPreview {
  id: string;
  firstName: string;
  age?: number;
  city?: string;
  bio: string;
  encounterTypes: EncounterType[];
  interests: string[];
  initials: string;
  accentTone: 'violet' | 'blue' | 'indigo' | 'plum';
  availability: string;
  primaryPhotoUrl?: string;
  photos?: ProfilePhoto[];
  allowMessages?: boolean;
  isOwnProfile?: boolean;
  isPremium?: boolean;
}

export type AgeRangePreset = 'tous' | '18-25' | '26-35' | '36-45' | '46+';

export type DiscoveryMode = 'tous' | 'favoris' | 'admirateurs' | 'bloques';

export type ReportReason =
  | 'profil_suspect'
  | 'comportement_irrespectueux'
  | 'contenu_inapproprie'
  | 'spam_sollicitation'
  | 'doute_majorite'
  | 'autre';

export interface BlockedMemberRecord {
  memberId: string;
  firstName: string;
  city?: string;
  initials: string;
  blockedAt: string;
}

export type ReportTargetType = 'profile' | 'message';

export type ReportStatus = 'en_attente' | 'en_cours' | 'traite' | 'classe';

export interface MemberReportPayload {
  reportedMemberId: string;
  reportedMemberName?: string;
  reason: ReportReason;
  details: string;
  targetType?: ReportTargetType;
  targetMessageId?: string;
  conversationId?: string;
  messageExcerpt?: string;
}

export interface MemberReportRecord {
  id: string;
  reportedMemberId: string;
  reportedMemberName?: string;
  targetType: ReportTargetType;
  reason: ReportReason;
  details: string;
  messageExcerpt?: string;
  status: ReportStatus;
  createdAt: string;
}

export interface PersonalDataExport {
  exportedAt: string;
  platform: 'Entre adultes';
  account: {
    id: string;
    firstName: string;
    email: string;
    birthDate: string;
    age: number;
    city: string;
    bio: string;
    encounterTypes: EncounterType[];
    interests: string[];
    privacy: PrivacySettings;
    photosCount: number;
    createdAt: string;
  };
  subscription: SubscriptionState | null;
  favoriteMemberIds: string[];
  blockedMembers: BlockedMemberRecord[];
  submittedReports: MemberReportRecord[];
  sentMessages: {
    id: string;
    conversationId: string;
    content: string;
    sentAt: string;
  }[];
}

export interface MemberFilters {
  query: string;
  city?: string;
  ageRange?: AgeRangePreset;
  encounterType: EncounterType | 'tous';
  withPhotoOnly?: boolean;
  withBioOnly?: boolean;
  sharedInterestsOnly?: boolean;
}

export interface PrivateMessage {
  id: string;
  conversationId: string;
  senderId: string;
  content: string;
  sentAt: string;
  readAt?: string | null;
}

export interface ConversationThread {
  id: string;
  memberId: string;
  memberName: string;
  memberCity: string;
  memberInitials: string;
  memberAccent: 'violet' | 'blue' | 'indigo' | 'plum';
  memberPhotoUrl?: string;
  unreadCount: number;
  updatedAt: string;
  messages: PrivateMessage[];
}

export interface EncounterCategory {
  id: EncounterType;
  index: string;
  title: string;
  kicker: string;
  description: string;
  highlights: string[];
  imageUrl: string;
  imageAlt: string;
  ctaLabel: string;
}

export interface AdvantageItem {
  index: string;
  title: string;
  description: string;
}

export interface ProcessStep {
  number: string;
  title: string;
  description: string;
}

export interface LegalDocument {
  key: LegalDocKey;
  title: string;
  updatedAt: string;
  sections: {
    heading: string;
    paragraphs: string[];
  }[];
}
