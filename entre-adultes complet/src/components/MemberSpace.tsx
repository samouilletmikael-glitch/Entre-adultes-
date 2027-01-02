import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Crown,
  LogOut,
  MessageSquare,
  ShieldCheck,
  User as UserIcon,
  Users,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { ENCOUNTER_LABELS } from '../data/content';
import {
  discoveryService,
  messagingService,
  profileService,
  subscriptionService,
} from '../services';
import type {
  AgeRangePreset,
  BlockedMemberRecord,
  ConversationThread,
  EncounterType,
  LegalDocKey,
  MemberPreview,
  MemberReportRecord,
  PrivateMessage,
  ReportReason,
} from '../types';
import { isSafeImageUrl } from '../utils/profile';
import { DiscoveryView } from './DiscoveryView';
import { MessagingView } from './MessagingView';
import { ProfileDetailModal } from './ProfileDetailModal';
import { ProfileEditor } from './ProfileEditor';
import { ReportMemberModal } from './ReportMemberModal';
import { SecurityModerationView } from './SecurityModerationView';
import { SubscriptionPage } from './SubscriptionPage';

type SpaceTab = 'decouvrir' | 'messages' | 'profil' | 'abonnement' | 'securite';

interface MemberSpaceProps {
  onBackToHome: () => void;
  initialEncounterFilter?: EncounterType | 'tous';
  onOpenLegalPage?: (key: LegalDocKey) => void;
}

export function MemberSpace({
  onBackToHome,
  initialEncounterFilter = 'tous',
  onOpenLegalPage,
}: MemberSpaceProps) {
  const {
    user,
    logout,
    isSupabaseReady,
    subscription,
    isPremium,
    entitlements,
    dailySentMessages,
    refreshDailyMessageCount,
    setFeedback,
  } = useAuth();
  const [activeTab, setActiveTab] = useState<SpaceTab>('decouvrir');

  // Recherche et découverte
  const [query, setQuery] = useState('');
  const [cityQuery, setCityQuery] = useState('');
  const [ageRange, setAgeRange] = useState<AgeRangePreset>('tous');
  const [encounterFilter, setEncounterFilter] = useState<EncounterType | 'tous'>(
    initialEncounterFilter
  );
  const [withPhotoOnly, setWithPhotoOnly] = useState(false);
  const [withBioOnly, setWithBioOnly] = useState(false);
  const [sharedInterestsOnly, setSharedInterestsOnly] = useState(false);
  const [members, setMembers] = useState<MemberPreview[]>([]);
  const [admirers, setAdmirers] = useState<MemberPreview[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(false);

  // Favoris, blocages et signalements
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [blockedMembers, setBlockedMembers] = useState<BlockedMemberRecord[]>([]);
  const [submittedReports, setSubmittedReports] = useState<MemberReportRecord[]>([]);
  const [selectedProfile, setSelectedProfile] = useState<MemberPreview | null>(null);
  const [reportingMember, setReportingMember] = useState<MemberPreview | null>(null);
  const [reportingMessage, setReportingMessage] = useState<PrivateMessage | null>(null);

  // Messagerie privée & Realtime
  const [conversations, setConversations] = useState<ConversationThread[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const activeTabRef = useRef<SpaceTab>(activeTab);
  const activeConvIdRef = useRef<string | null>(activeConvId);
  const conversationsRef = useRef<ConversationThread[]>(conversations);

  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);

  useEffect(() => {
    activeConvIdRef.current = activeConvId;
  }, [activeConvId]);

  useEffect(() => {
    conversationsRef.current = conversations;
  }, [conversations]);

  // Charger favoris, blocages et signalements soumis
  useEffect(() => {
    if (!user) return;
    let active = true;
    Promise.allSettled([
      discoveryService.listFavoriteIds(user.id),
      discoveryService.listBlockedMembers(user.id),
      discoveryService.listSubmittedReports(user.id),
    ]).then(([favResult, blockResult, reportResult]) => {
      if (!active) return;
      if (favResult.status === 'fulfilled') setFavoriteIds(favResult.value);
      if (blockResult.status === 'fulfilled') setBlockedMembers(blockResult.value);
      if (reportResult.status === 'fulfilled') setSubmittedReports(reportResult.value);

      if (
        favResult.status === 'rejected' ||
        blockResult.status === 'rejected' ||
        reportResult.status === 'rejected'
      ) {
        setFeedback({
          type: 'error',
          message: 'Certaines données de votre espace membre n’ont pas pu être chargées.',
        });
      }
    });
    return () => {
      active = false;
    };
  }, [user, setFeedback]);

  // Charger profils visibles
  useEffect(() => {
    let active = true;
    setLoadingMembers(true);
    profileService
      .listVisibleProfiles(
        {
          query,
          city: cityQuery,
          ageRange,
          encounterType: encounterFilter,
          withPhotoOnly: entitlements.advancedFilters ? withPhotoOnly : false,
          withBioOnly: entitlements.advancedFilters ? withBioOnly : false,
          sharedInterestsOnly: entitlements.advancedFilters ? sharedInterestsOnly : false,
        },
        user
      )
      .then((list) => {
        if (active) setMembers(list);
      })
      .catch((err) => {
        if (!active) return;
        setFeedback({
          type: 'error',
          message:
            err instanceof Error
              ? err.message
              : 'Impossible de charger la liste des membres pour le moment.',
        });
      })
      .finally(() => {
        if (active) setLoadingMembers(false);
      });
    return () => {
      active = false;
    };
  }, [
    query,
    cityQuery,
    ageRange,
    encounterFilter,
    withPhotoOnly,
    withBioOnly,
    sharedInterestsOnly,
    entitlements.advancedFilters,
    user,
    blockedMembers.length,
    setFeedback,
  ]);

  // Charger les membres ayant mis le profil en favori (uniquement si Premium actif vérifié)
  useEffect(() => {
    if (!user || !entitlements.seeAdmirers) {
      setAdmirers([]);
      return;
    }
    let active = true;
    subscriptionService
      .listAdmirers(user.id)
      .then((list) => {
        if (active) setAdmirers(list);
      })
      .catch(() => {
        if (active) setAdmirers([]);
      });
    return () => {
      active = false;
    };
  }, [user, entitlements.seeAdmirers, blockedMembers.length]);

  // Charger les conversations
  const reloadConversations = useCallback(async () => {
    if (!user) return;
    try {
      const list = await messagingService.listConversations(user.id);
      setConversations(list);
    } catch (err) {
      setFeedback({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Impossible de charger vos conversations pour le moment.',
      });
    }
  }, [user, setFeedback]);

  useEffect(() => {
    if (!user) return;
    void reloadConversations();
  }, [user, reloadConversations]);

  // Abonnement temps réel Supabase Realtime (idempotent : évite tout doublon)
  useEffect(() => {
    if (!user) return;

    const unsubscribe = messagingService.subscribeToUpdates(user.id, {
      onMessage: (incoming: PrivateMessage) => {
        const existingThread = conversationsRef.current.find(
          (c) => c.id === incoming.conversationId
        );
        const isIncoming = incoming.senderId !== user.id;
        const isViewingThread =
          activeTabRef.current === 'messages' &&
          activeConvIdRef.current === incoming.conversationId;

        if (!existingThread) {
          void reloadConversations();
          if (isIncoming) {
            setFeedback({
              type: 'info',
              message: 'Vous avez reçu un nouveau message privé.',
            });
          }
          return;
        }

        setConversations((prev) => {
          const idx = prev.findIndex((c) => c.id === incoming.conversationId);
          if (idx === -1) return prev;
          const target = prev[idx];
          if (target.messages.some((m) => m.id === incoming.id)) {
            return prev;
          }

          const updatedThread: ConversationThread = {
            ...target,
            updatedAt: incoming.sentAt,
            unreadCount:
              isIncoming && !isViewingThread
                ? target.unreadCount + 1
                : target.unreadCount,
            messages: [...target.messages, incoming].sort(
              (a, b) => new Date(a.sentAt).getTime() - new Date(b.sentAt).getTime()
            ),
          };

          const rest = prev.filter((c) => c.id !== incoming.conversationId);
          return [updatedThread, ...rest];
        });

        if (isIncoming) {
          if (isViewingThread) {
            void messagingService
              .markConversationRead(user.id, incoming.conversationId)
              .catch(() => undefined);
          } else if (!existingThread.messages.some((m) => m.id === incoming.id)) {
            setFeedback({
              type: 'info',
              message: `Nouveau message privé de ${existingThread.memberName}.`,
            });
          }
        }
      },
      onMessageUpdated: (updatedMsg: PrivateMessage) => {
        setConversations((prev) =>
          prev.map((conv) =>
            conv.id !== updatedMsg.conversationId
              ? conv
              : {
                  ...conv,
                  messages: conv.messages.map((m) =>
                    m.id === updatedMsg.id ? { ...m, readAt: updatedMsg.readAt } : m
                  ),
                }
          )
        );
      },
      onConversationDeleted: (deletedId: string) => {
        setConversations((prev) => prev.filter((c) => c.id !== deletedId));
        setActiveConvId((prev) => (prev === deletedId ? null : prev));
      },
    });

    return unsubscribe;
  }, [user, reloadConversations, setFeedback]);

  const blockedIds = useMemo(
    () => new Set(blockedMembers.map((b) => b.memberId)),
    [blockedMembers]
  );

  const visibleConversations = useMemo(
    () => conversations.filter((c) => !blockedIds.has(c.memberId)),
    [conversations, blockedIds]
  );

  const totalUnreadCount = useMemo(
    () => visibleConversations.reduce((sum, conv) => sum + conv.unreadCount, 0),
    [visibleConversations]
  );

  const memberMap = useMemo(() => {
    const map = new Map<string, MemberPreview>();
    members.forEach((m) => map.set(m.id, m));
    return map;
  }, [members]);

  if (!user) return null;

  const handleResetFilters = () => {
    setQuery('');
    setCityQuery('');
    setAgeRange('tous');
    setEncounterFilter('tous');
    setWithPhotoOnly(false);
    setWithBioOnly(false);
    setSharedInterestsOnly(false);
  };

  const handleToggleFavorite = async (member: MemberPreview) => {
    try {
      const wasFav = favoriteIds.includes(member.id);
      const next = await discoveryService.toggleFavorite(user.id, member.id);
      setFavoriteIds(next);
      setFeedback({
        type: wasFav ? 'info' : 'success',
        message: wasFav
          ? `${member.firstName} a été retiré de vos favoris.`
          : `${member.firstName} a été ajouté à vos favoris.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Impossible de mettre à jour vos favoris.',
      });
    }
  };

  const handleBlockMember = async (member: MemberPreview) => {
    try {
      const nextBlocked = await discoveryService.blockMember(user.id, member);
      setBlockedMembers(nextBlocked);
      setFavoriteIds((prev) => prev.filter((id) => id !== member.id));
      if (visibleConversations.some((c) => c.memberId === member.id && c.id === activeConvId)) {
        setActiveConvId(null);
      }
      setFeedback({
        type: 'info',
        message: `${member.firstName} a été bloqué et ne s’affichera plus dans votre espace.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Impossible de bloquer ce membre.',
      });
    }
  };

  const handleBlockFromConversation = async (conversation: ConversationThread) => {
    const existingMember = memberMap.get(conversation.memberId);
    const targetMember: MemberPreview = existingMember ?? {
      id: conversation.memberId,
      firstName: conversation.memberName,
      city: conversation.memberCity,
      bio: '',
      encounterTypes: ['amoureux'],
      interests: [],
      initials: conversation.memberInitials,
      accentTone: conversation.memberAccent,
      availability: '',
    };
    await handleBlockMember(targetMember);
    setActiveConvId(null);
  };

  const handleUnblockMember = async (memberId: string) => {
    try {
      const nextBlocked = await discoveryService.unblockMember(user.id, memberId);
      setBlockedMembers(nextBlocked);
      setFeedback({
        type: 'success',
        message: 'Ce membre a été débloqué.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Impossible de débloquer ce membre.',
      });
    }
  };

  const handleSubmitReport = async (
    member: MemberPreview,
    reason: ReportReason,
    details: string,
    alsoBlock: boolean,
    targetMessage?: PrivateMessage | null
  ) => {
    await discoveryService.reportMember(user.id, {
      reportedMemberId: member.id,
      reportedMemberName: member.firstName,
      targetType: targetMessage ? 'message' : 'profile',
      targetMessageId: targetMessage?.id,
      conversationId: targetMessage?.conversationId,
      messageExcerpt: targetMessage?.content.slice(0, 500),
      reason,
      details,
    });
    const refreshedReports = await discoveryService.listSubmittedReports(user.id);
    setSubmittedReports(refreshedReports);
    if (alsoBlock) {
      const nextBlocked = await discoveryService.blockMember(user.id, member);
      setBlockedMembers(nextBlocked);
      setFavoriteIds((prev) => prev.filter((id) => id !== member.id));
      if (visibleConversations.some((c) => c.memberId === member.id && c.id === activeConvId)) {
        setActiveConvId(null);
      }
    }
  };

  const handleReportMessageFromConversation = (
    conversation: ConversationThread,
    message: PrivateMessage
  ) => {
    const existingMember = memberMap.get(conversation.memberId);
    const targetMember: MemberPreview = existingMember ?? {
      id: conversation.memberId,
      firstName: conversation.memberName,
      city: conversation.memberCity,
      bio: '',
      encounterTypes: ['amoureux'],
      interests: [],
      initials: conversation.memberInitials,
      accentTone: conversation.memberAccent,
      availability: '',
    };
    setReportingMessage(message);
    setReportingMember(targetMember);
  };

  const handleSelectConversation = async (conversationId: string) => {
    setActiveConvId(conversationId);
    const target = conversations.find((c) => c.id === conversationId);
    if (target && target.unreadCount > 0) {
      try {
        await messagingService.markConversationRead(user.id, conversationId);
        setConversations((prev) =>
          prev.map((c) =>
            c.id === conversationId
              ? {
                  ...c,
                  unreadCount: 0,
                  messages: c.messages.map((m) =>
                    m.senderId !== user.id && !m.readAt
                      ? { ...m, readAt: new Date().toISOString() }
                      : m
                  ),
                }
              : c
          )
        );
      } catch (err) {
        setFeedback({
          type: 'error',
          message:
            err instanceof Error
              ? err.message
              : 'Impossible de marquer cette conversation comme lue.',
        });
      }
    }
  };

  const handleStartConversation = async (member: MemberPreview) => {
    if (member.isOwnProfile || member.allowMessages === false || blockedIds.has(member.id)) return;
    try {
      const thread = await messagingService.startOrGetConversation(user.id, member);
      await reloadConversations();
      setActiveConvId(thread.id);
      setActiveTab('messages');
      if (thread.unreadCount > 0) {
        await messagingService.markConversationRead(user.id, thread.id);
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        message:
          err instanceof Error ? err.message : 'Impossible d’ouvrir cette conversation.',
      });
    }
  };

  const handleSendMessage = async (conversationId: string, content: string) => {
    if (
      entitlements.dailyMessagesLimit !== null &&
      dailySentMessages >= entitlements.dailyMessagesLimit
    ) {
      const limitErr = new Error(
        `Limite quotidienne atteinte (${entitlements.dailyMessagesLimit} messages / 24 h sur l’offre Gratuite). Passez à Premium pour envoyer des messages illimités.`
      );
      setFeedback({ type: 'info', message: limitErr.message });
      throw limitErr;
    }

    try {
      const sent = await messagingService.sendMessage(user.id, conversationId, content);
      setConversations((prev) => {
        const idx = prev.findIndex((c) => c.id === conversationId);
        if (idx === -1) return prev;
        const target = prev[idx];
        if (target.messages.some((m) => m.id === sent.id)) return prev;
        const updatedThread: ConversationThread = {
          ...target,
          updatedAt: sent.sentAt,
          messages: [...target.messages, sent],
        };
        const rest = prev.filter((c) => c.id !== conversationId);
        return [updatedThread, ...rest];
      });
      void refreshDailyMessageCount();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Impossible d’envoyer le message.',
      });
      throw err;
    }
  };

  const handleDeleteConversation = async (conversationId: string) => {
    try {
      await messagingService.deleteConversation(user.id, conversationId);
      setConversations((prev) => prev.filter((c) => c.id !== conversationId));
      setActiveConvId((prev) => (prev === conversationId ? null : prev));
      setFeedback({
        type: 'info',
        message: 'La conversation a été supprimée.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message:
          err instanceof Error ? err.message : 'Impossible de supprimer cette conversation.',
      });
    }
  };

  const handleViewMemberById = (memberId: string) => {
    const found = memberMap.get(memberId);
    if (found) setSelectedProfile(found);
  };

  const handleLogout = async () => {
    await logout();
    onBackToHome();
  };

  return (
    <div className="min-h-screen bg-[#090708] pb-20 pt-8">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        {/* Barre supérieure de l'espace membre */}
        <div className="flex flex-col gap-5 border-b border-[#E8D5B5]/12 pb-7 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="hidden h-16 w-16 shrink-0 overflow-hidden rounded-2xl border border-[#C9A461]/30 bg-[#1A1216] sm:flex items-center justify-center">
              {isSafeImageUrl(user.photoDataUrl) ? (
                <img
                  src={user.photoDataUrl}
                  alt={`Photo de ${user.firstName}`}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover object-top"
                />
              ) : (
                <span className="font-display text-xl font-semibold text-[#E8D5B5]">
                  {user.firstName.slice(0, 2).toUpperCase()}
                </span>
              )}
            </div>
            <div>
              <button
                type="button"
                onClick={onBackToHome}
                className="inline-flex min-h-[32px] items-center gap-1.5 text-xs font-medium text-[#C9BDAF] hover:text-[#F5ECE0] transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5 text-[#C9A461]" aria-hidden="true" />
                <span>Retour à l’accueil</span>
              </button>
              <div className="mt-1 flex flex-wrap items-center gap-3">
                <h1 className="font-display text-3xl sm:text-4xl font-semibold leading-tight text-[#F5ECE0]">
                  Bonjour, {user.firstName}
                </h1>
                {isPremium && (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold uppercase tracking-[0.12em] text-[#DFBC7C]">
                    <Crown className="h-3.5 w-3.5 text-[#C9A461]" aria-hidden="true" />
                    Premium
                  </span>
                )}
              </div>
              <p className="mt-1 text-sm text-[#C9BDAF]">
                {user.age} ans · {user.city || 'Ville à préciser'} ·{' '}
                {user.encounterTypes.map((t) => ENCOUNTER_LABELS[t]).join(', ')}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 self-start sm:self-center">
            {!isPremium && (
              <button
                type="button"
                onClick={() => setActiveTab('abonnement')}
                className="gold-cta-gradient inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-[#0E090B] transition hover:brightness-105 min-h-[44px] whitespace-nowrap cursor-pointer"
              >
                <Crown className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Passer à Premium</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#E8D5B5]/18 bg-[#120D10] px-4 py-2.5 text-sm font-medium text-[#E8D5B5] hover:border-[#C9A461]/45 hover:bg-[#1A1216] transition-colors min-h-[44px] cursor-pointer"
            >
              <LogOut className="w-4 h-4 text-[#C9A461]" aria-hidden="true" />
              <span>Se déconnecter</span>
            </button>
          </div>
        </div>

        {/* Navigation interne par onglets */}
        <div className="mt-6 -mx-5 flex flex-nowrap items-center gap-2 overflow-x-auto border-b border-[#E8D5B5]/12 px-5 pb-4 sm:mx-0 sm:flex-wrap sm:px-0">
          {[
            { id: 'decouvrir' as const, label: 'Découvrir des membres', icon: Users, count: 0 },
            { id: 'profil' as const, label: 'Mon profil', icon: UserIcon, count: 0 },
            {
              id: 'messages' as const,
              label: 'Messagerie privée',
              icon: MessageSquare,
              count: totalUnreadCount,
            },
            { id: 'abonnement' as const, label: 'Abonnement', icon: Crown, count: 0 },
            { id: 'securite' as const, label: 'Sécurité', icon: ShieldCheck, count: 0 },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  if (tab.id === 'messages' && activeConvId) {
                    void handleSelectConversation(activeConvId);
                  }
                }}
                className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors whitespace-nowrap min-h-[44px] cursor-pointer ${
                  isActive
                    ? 'bg-[#23141B] text-[#F5ECE0] border border-[#C9A461]/45'
                    : 'text-[#C9BDAF] hover:bg-[#120D10] hover:text-[#F5ECE0] border border-transparent'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#DFBC7C]' : 'text-[#9F9286]'}`}
                  aria-hidden="true"
                />
                <span>{tab.label}</span>
                {tab.count > 0 && (
                  <span
                    className="ml-0.5 rounded-md bg-[#831E37] border border-[#E8D5B5]/25 px-1.5 py-0.5 text-[11px] font-bold text-[#F5ECE0] tabular-nums"
                    aria-label={`${tab.count} message(s) non lu(s)`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Contenu : Découvrir */}
        {activeTab === 'decouvrir' && (
          <DiscoveryView
            members={members}
            admirers={admirers}
            loading={loadingMembers}
            isSupabaseReady={isSupabaseReady}
            isPremium={isPremium}
            query={query}
            cityQuery={cityQuery}
            ageRange={ageRange}
            encounterFilter={encounterFilter}
            withPhotoOnly={withPhotoOnly}
            withBioOnly={withBioOnly}
            sharedInterestsOnly={sharedInterestsOnly}
            favoriteIds={favoriteIds}
            blockedMembers={blockedMembers}
            onQueryChange={setQuery}
            onCityQueryChange={setCityQuery}
            onAgeRangeChange={setAgeRange}
            onEncounterFilterChange={setEncounterFilter}
            onWithPhotoOnlyChange={setWithPhotoOnly}
            onWithBioOnlyChange={setWithBioOnly}
            onSharedInterestsOnlyChange={setSharedInterestsOnly}
            onResetFilters={handleResetFilters}
            onViewProfile={setSelectedProfile}
            onToggleFavorite={handleToggleFavorite}
            onBlockMember={handleBlockMember}
            onUnblockMember={handleUnblockMember}
            onReportMember={setReportingMember}
            onOpenSubscription={() => setActiveTab('abonnement')}
          />
        )}

        {/* Contenu : Mon profil */}
        {activeTab === 'profil' && (
          <ProfileEditor
            onPreviewPublic={(preview) =>
              setSelectedProfile({ ...preview, isPremium })
            }
            onProfileDeleted={onBackToHome}
            onOpenSubscription={() => setActiveTab('abonnement')}
          />
        )}

        {/* Contenu : Messagerie privée */}
        {activeTab === 'messages' && (
          <MessagingView
            currentUserId={user.id}
            isSupabaseReady={isSupabaseReady}
            isPremium={isPremium}
            dailySentMessages={dailySentMessages}
            dailyMessagesLimit={entitlements.dailyMessagesLimit}
            conversations={visibleConversations}
            activeConversationId={activeConvId}
            onSelectConversation={handleSelectConversation}
            onSendMessage={handleSendMessage}
            onDeleteConversation={handleDeleteConversation}
            onBlockFromConversation={handleBlockFromConversation}
            onOpenDiscovery={() => setActiveTab('decouvrir')}
            onOpenSubscription={() => setActiveTab('abonnement')}
            onViewMemberProfile={handleViewMemberById}
            onReportMessage={handleReportMessageFromConversation}
          />
        )}

        {/* Contenu : Abonnement */}
        {activeTab === 'abonnement' && (
          <div className="mt-8">
            <SubscriptionPage embedded />
          </div>
        )}

        {/* Contenu : Sécurité, modération et RGPD */}
        {activeTab === 'securite' && (
          <SecurityModerationView
            user={user}
            subscription={subscription}
            favoriteIds={favoriteIds}
            blockedMembers={blockedMembers}
            reports={submittedReports}
            conversations={visibleConversations}
            isSupabaseReady={isSupabaseReady}
            onUnblockMember={handleUnblockMember}
            onOpenLegalPage={(key) => onOpenLegalPage?.(key)}
            onOpenProfileSettings={() => setActiveTab('profil')}
          />
        )}
      </div>

      <ProfileDetailModal
        member={selectedProfile}
        isFavorite={selectedProfile ? favoriteIds.includes(selectedProfile.id) : false}
        onClose={() => setSelectedProfile(null)}
        onStartMessage={handleStartConversation}
        onToggleFavorite={handleToggleFavorite}
        onBlockMember={handleBlockMember}
        onReportMember={(member) => {
          setReportingMessage(null);
          setReportingMember(member);
        }}
      />

      <ReportMemberModal
        member={reportingMember}
        targetMessage={reportingMessage}
        onClose={() => {
          setReportingMember(null);
          setReportingMessage(null);
        }}
        onSubmit={handleSubmitReport}
      />
    </div>
  );
}
