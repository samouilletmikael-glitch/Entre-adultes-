import type {
  BillingInterval,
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

export type AuthEvent = 'SIGNED_IN' | 'SIGNED_OUT' | 'TOKEN_REFRESHED' | 'PASSWORD_RECOVERY';

/**
 * Contrats de services découplés.
 * Permettent de brancher votre projet Supabase existant dès que les variables
 * VITE_SUPABASE_URL et VITE_SUPABASE_ANON_KEY sont configurées.
 */
export interface AuthService {
  readonly mode: 'supabase' | 'local';
  getCurrentUser(): Promise<UserAccount | null>;
  register(payload: RegisterPayload): Promise<RegisterResult>;
  login(payload: LoginPayload): Promise<UserAccount>;
  logout(): Promise<void>;
  requestPasswordReset(email: string): Promise<string>;
  updatePassword(password: string, confirmPassword: string): Promise<string>;
  onAuthStateChange(
    callback: (event: AuthEvent, user: UserAccount | null) => void
  ): () => void;
  updateProfile(updates: ProfileUpdates): Promise<UserAccount>;
}

export interface ProfileService {
  uploadPhoto(user: UserAccount, file: File, maxPhotos?: number): Promise<ProfilePhoto>;
  deletePhoto(user: UserAccount, photo: ProfilePhoto): Promise<UserAccount>;
  setPrimaryPhoto(user: UserAccount, photoId: string): Promise<UserAccount>;
  clearProfileInfo(user: UserAccount): Promise<UserAccount>;
  deleteProfile(user: UserAccount): Promise<void>;
  exportPersonalData(userId: string): Promise<Record<string, unknown>>;
  listVisibleProfiles(filters: MemberFilters, currentUser?: UserAccount | null): Promise<MemberPreview[]>;
}

export interface DiscoveryService {
  listFavoriteIds(userId: string): Promise<string[]>;
  toggleFavorite(userId: string, memberId: string): Promise<string[]>;
  listBlockedMembers(userId: string): Promise<BlockedMemberRecord[]>;
  blockMember(userId: string, member: MemberPreview): Promise<BlockedMemberRecord[]>;
  unblockMember(userId: string, memberId: string): Promise<BlockedMemberRecord[]>;
  reportMember(userId: string, payload: MemberReportPayload): Promise<void>;
  listSubmittedReports(userId: string): Promise<MemberReportRecord[]>;
}

export interface MessagingRealtimeHandlers {
  onMessage: (message: PrivateMessage) => void;
  onMessageUpdated?: (message: PrivateMessage) => void;
  onConversationDeleted?: (conversationId: string) => void;
}

export interface MessagingService {
  listConversations(userId: string): Promise<ConversationThread[]>;
  getConversationMessages(userId: string, conversationId: string): Promise<PrivateMessage[]>;
  startOrGetConversation(userId: string, member: MemberPreview): Promise<ConversationThread>;
  sendMessage(userId: string, conversationId: string, content: string): Promise<PrivateMessage>;
  markConversationRead(userId: string, conversationId: string): Promise<void>;
  deleteConversation(userId: string, conversationId: string): Promise<void>;
  subscribeToUpdates(userId: string, handlers: MessagingRealtimeHandlers): () => void;
}

export interface SubscriptionService {
  getSubscription(userId: string): Promise<SubscriptionState>;
  getDailySentMessageCount(userId: string): Promise<number>;
  listAdmirers(userId: string): Promise<MemberPreview[]>;
  startCheckoutSession(interval: BillingInterval): Promise<{ url: string }>;
  startPortalSession(): Promise<{ url: string }>;
}
