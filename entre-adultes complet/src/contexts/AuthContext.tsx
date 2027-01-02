import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { authService, profileService, subscriptionService } from '../services';
import type {
  AuthFeedback,
  LoginPayload,
  PlanEntitlements,
  ProfilePhoto,
  ProfileUpdates,
  RegisterPayload,
  RegisterResult,
  SubscriptionState,
  UserAccount,
} from '../types';
import {
  getEntitlements,
  isPremiumActive,
} from '../utils/subscription';

interface AuthContextValue {
  user: UserAccount | null;
  isLoading: boolean;
  isSupabaseReady: boolean;
  isPasswordRecovery: boolean;
  feedback: AuthFeedback | null;
  subscription: SubscriptionState | null;
  subscriptionError: string | null;
  entitlements: PlanEntitlements;
  isPremium: boolean;
  dailySentMessages: number;
  refreshSubscription: () => Promise<SubscriptionState | null>;
  refreshDailyMessageCount: () => Promise<number>;
  clearFeedback: () => void;
  setFeedback: (feedback: AuthFeedback | null) => void;
  clearPasswordRecovery: () => void;
  register: (payload: RegisterPayload) => Promise<RegisterResult>;
  login: (payload: LoginPayload) => Promise<UserAccount>;
  logout: () => Promise<void>;
  requestPasswordReset: (email: string) => Promise<string>;
  updatePassword: (password: string, confirmPassword: string) => Promise<string>;
  updateProfile: (updates: ProfileUpdates) => Promise<UserAccount>;
  uploadProfilePhoto: (file: File) => Promise<ProfilePhoto>;
  deleteProfilePhoto: (photo: ProfilePhoto) => Promise<UserAccount>;
  setPrimaryProfilePhoto: (photoId: string) => Promise<UserAccount>;
  clearProfileInfo: () => Promise<UserAccount>;
  deleteProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserAccount | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(false);
  const [feedback, setFeedback] = useState<AuthFeedback | null>(null);
  const [subscription, setSubscription] = useState<SubscriptionState | null>(null);
  const [subscriptionError, setSubscriptionError] = useState<string | null>(null);
  const [dailySentMessages, setDailySentMessages] = useState(0);
  const activeUserIdRef = useRef<string | null>(null);

  const loadSubscriptionData = useCallback(async (userId: string): Promise<SubscriptionState | null> => {
    const [subResult, countResult] = await Promise.allSettled([
      subscriptionService.getSubscription(userId),
      subscriptionService.getDailySentMessageCount(userId),
    ]);

    if (activeUserIdRef.current !== userId) {
      return null;
    }

    if (countResult.status === 'fulfilled') {
      setDailySentMessages(countResult.value);
    }

    if (subResult.status === 'fulfilled') {
      setSubscription(subResult.value);
      setSubscriptionError(null);
      return subResult.value;
    }

    const message =
      subResult.reason instanceof Error
        ? subResult.reason.message
        : 'Impossible de vérifier votre abonnement pour le moment.';
    setSubscriptionError(message);
    return null;
  }, []);

  useEffect(() => {
    let active = true;

    authService
      .getCurrentUser()
      .then((current) => {
        if (!active) return;
        activeUserIdRef.current = current?.id ?? null;
        setUser(current);
        setIsLoading(false);
        if (current) {
          void loadSubscriptionData(current.id);
        } else {
          setSubscription(null);
          setSubscriptionError(null);
          setDailySentMessages(0);
        }
      })
      .catch(() => {
        if (active) setIsLoading(false);
      });

    const unsubscribe = authService.onAuthStateChange((event, nextUser) => {
      if (!active) return;
      if (event === 'PASSWORD_RECOVERY') {
        setIsPasswordRecovery(true);
      }
      activeUserIdRef.current = nextUser?.id ?? null;
      setUser(nextUser);
      setIsLoading(false);
      if (nextUser) {
        void loadSubscriptionData(nextUser.id);
      } else {
        setSubscription(null);
        setSubscriptionError(null);
        setDailySentMessages(0);
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [loadSubscriptionData]);

  const entitlements = useMemo(() => getEntitlements(subscription), [subscription]);
  const isPremium = useMemo(() => isPremiumActive(subscription), [subscription]);

  const refreshSubscription = useCallback(async (): Promise<SubscriptionState | null> => {
    if (!user) return null;
    return loadSubscriptionData(user.id);
  }, [user, loadSubscriptionData]);

  const refreshDailyMessageCount = useCallback(async () => {
    if (!user) return 0;
    const count = await subscriptionService.getDailySentMessageCount(user.id);
    setDailySentMessages(count);
    return count;
  }, [user]);

  const clearFeedback = useCallback(() => setFeedback(null), []);
  const clearPasswordRecovery = useCallback(() => setIsPasswordRecovery(false), []);

  const register = useCallback(
    async (payload: RegisterPayload) => {
      const result = await authService.register(payload);
      if (result.user) {
        activeUserIdRef.current = result.user.id;
        setUser(result.user);
        setSubscriptionError(null);
        void loadSubscriptionData(result.user.id);
      }
      setFeedback({
        type: result.requiresEmailConfirmation ? 'info' : 'success',
        message: result.message,
      });
      return result;
    },
    [loadSubscriptionData]
  );

  const login = useCallback(
    async (payload: LoginPayload) => {
      const authenticated = await authService.login(payload);
      activeUserIdRef.current = authenticated.id;
      setUser(authenticated);
      setSubscriptionError(null);
      void loadSubscriptionData(authenticated.id);
      setFeedback({
        type: 'success',
        message: `Ravi de vous revoir, ${authenticated.firstName}.`,
      });
      return authenticated;
    },
    [loadSubscriptionData]
  );

  const logout = useCallback(async () => {
    await authService.logout();
    activeUserIdRef.current = null;
    setUser(null);
    setSubscription(null);
    setSubscriptionError(null);
    setDailySentMessages(0);
    setIsPasswordRecovery(false);
    setFeedback({
      type: 'info',
      message: 'Vous avez été déconnecté en toute sécurité.',
    });
  }, []);

  const requestPasswordReset = useCallback(async (email: string) => {
    return authService.requestPasswordReset(email);
  }, []);

  const updatePassword = useCallback(async (password: string, confirmPassword: string) => {
    const message = await authService.updatePassword(password, confirmPassword);
    setIsPasswordRecovery(false);
    setFeedback({ type: 'success', message });
    return message;
  }, []);

  const updateProfile = useCallback(async (updates: ProfileUpdates) => {
    const updated = await authService.updateProfile(updates);
    setUser(updated);
    return updated;
  }, []);

  const uploadProfilePhoto = useCallback(
    async (file: File) => {
      const latestUser = (await authService.getCurrentUser()) ?? user;
      if (!latestUser) throw new Error('Veuillez vous connecter pour ajouter une photo.');
      const targetUserId = latestUser.id;
      const photo = await profileService.uploadPhoto(latestUser, file, entitlements.maxPhotos);
      const refreshed = await authService.getCurrentUser();
      if (refreshed && refreshed.id === targetUserId && activeUserIdRef.current === targetUserId) {
        setUser(refreshed);
      }
      return photo;
    },
    [user, entitlements.maxPhotos]
  );

  const deleteProfilePhoto = useCallback(
    async (photo: ProfilePhoto) => {
      if (!user) throw new Error('Veuillez vous connecter pour supprimer une photo.');
      const updated = await profileService.deletePhoto(user, photo);
      setUser(updated);
      return updated;
    },
    [user]
  );

  const setPrimaryProfilePhoto = useCallback(
    async (photoId: string) => {
      if (!user) throw new Error('Veuillez vous connecter pour modifier votre photo.');
      const updated = await profileService.setPrimaryPhoto(user, photoId);
      setUser(updated);
      return updated;
    },
    [user]
  );

  const clearProfileInfo = useCallback(async () => {
    if (!user) throw new Error('Veuillez vous connecter pour modifier votre profil.');
    const updated = await profileService.clearProfileInfo(user);
    setUser(updated);
    setFeedback({
      type: 'info',
      message: 'Vos informations facultatives ont été effacées.',
    });
    return updated;
  }, [user]);

  const deleteProfile = useCallback(async () => {
    if (!user) return;
    await profileService.deleteProfile(user);
    activeUserIdRef.current = null;
    setUser(null);
    setSubscription(null);
    setSubscriptionError(null);
    setDailySentMessages(0);
    setFeedback({
      type: 'info',
      message: 'Votre profil et vos photos ont été supprimés.',
    });
  }, [user]);

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        isSupabaseReady: authService.mode === 'supabase',
        isPasswordRecovery,
        feedback,
        subscription,
        subscriptionError,
        entitlements,
        isPremium,
        dailySentMessages,
        refreshSubscription,
        refreshDailyMessageCount,
        clearFeedback,
        setFeedback,
        clearPasswordRecovery,
        register,
        login,
        logout,
        requestPasswordReset,
        updatePassword,
        updateProfile,
        uploadProfilePhoto,
        deleteProfilePhoto,
        setPrimaryProfilePhoto,
        clearProfileInfo,
        deleteProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth doit être utilisé à l’intérieur d’un AuthProvider.');
  }
  return ctx;
}
