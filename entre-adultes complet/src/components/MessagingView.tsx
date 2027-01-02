import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import {
  ArrowLeft,
  Ban,
  Crown,
  Flag,
  MessageSquare,
  Search,
  Send,
  Trash2,
} from 'lucide-react';
import type { ConversationThread, MemberPreview, PrivateMessage } from '../types';
import { isSafeImageUrl } from '../utils/profile';

interface MessagingViewProps {
  currentUserId: string;
  isSupabaseReady: boolean;
  isPremium: boolean;
  dailySentMessages: number;
  dailyMessagesLimit: number | null;
  conversations: ConversationThread[];
  activeConversationId: string | null;
  onSelectConversation: (conversationId: string) => void;
  onSendMessage: (conversationId: string, content: string) => Promise<void>;
  onDeleteConversation: (conversationId: string) => Promise<void>;
  onBlockFromConversation: (conversation: ConversationThread) => Promise<void>;
  onOpenDiscovery: () => void;
  onOpenSubscription: () => void;
  onReportMessage?: (conversation: ConversationThread, message: PrivateMessage) => void;
  onViewMemberProfile?: (memberId: string) => void;
  memberLookup?: Map<string, MemberPreview>;
}

const ACCENT_AVATAR_STYLES: Record<ConversationThread['memberAccent'], string> = {
  violet: 'from-[#8C233C] to-[#4E0F1F]',
  blue: 'from-[#C9A461] to-[#87642A]',
  indigo: 'from-[#6E2540] to-[#3B1020]',
  plum: 'from-[#9E5A4C] to-[#592623]',
};

function formatShortTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const isSameDay =
    date.getDate() === now.getDate() &&
    date.getMonth() === now.getMonth() &&
    date.getFullYear() === now.getFullYear();

  if (isSameDay) {
    return date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  }
  return date.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' });
}

function getDateGroupLabel(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);

  if (
    date.getDate() === today.getDate() &&
    date.getMonth() === today.getMonth() &&
    date.getFullYear() === today.getFullYear()
  ) {
    return 'Aujourd’hui';
  }
  if (
    date.getDate() === yesterday.getDate() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getFullYear() === yesterday.getFullYear()
  ) {
    return 'Hier';
  }
  return date.toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'long',
    year: date.getFullYear() !== today.getFullYear() ? 'numeric' : undefined,
  });
}

export function MessagingView({
  currentUserId,
  isSupabaseReady,
  isPremium,
  dailySentMessages,
  dailyMessagesLimit,
  conversations,
  activeConversationId,
  onSelectConversation,
  onSendMessage,
  onDeleteConversation,
  onBlockFromConversation,
  onOpenDiscovery,
  onOpenSubscription,
  onReportMessage,
  onViewMemberProfile,
}: MessagingViewProps) {
  const [searchConv, setSearchConv] = useState('');
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmBlock, setConfirmBlock] = useState(false);
  const [mobileShowThread, setMobileShowThread] = useState(Boolean(activeConversationId));
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const isDailyLimitReached =
    dailyMessagesLimit !== null && dailySentMessages >= dailyMessagesLimit;

  const activeConversation =
    conversations.find((c) => c.id === activeConversationId) ?? null;

  useEffect(() => {
    setConfirmDelete(false);
    setConfirmBlock(false);
    if (activeConversationId) {
      setMobileShowThread(true);
    }
  }, [activeConversationId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeConversation?.id, activeConversation?.messages.length]);

  const filteredConversations = useMemo(() => {
    const q = searchConv.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter(
      (conv) =>
        conv.memberName.toLowerCase().includes(q) ||
        conv.memberCity.toLowerCase().includes(q)
    );
  }, [conversations, searchConv]);

  const chronologicalGroups = useMemo(() => {
    if (!activeConversation) return [];
    const sorted = activeConversation.messages
      .slice()
      .sort((a, b) => new Date(a.sentAt).getTime() - new Date(b.sentAt).getTime());

    const groups: { label: string; messages: PrivateMessage[] }[] = [];
    for (const msg of sorted) {
      const label = getDateGroupLabel(msg.sentAt);
      const lastGroup = groups[groups.length - 1];
      if (!lastGroup || lastGroup.label !== label) {
        groups.push({ label, messages: [msg] });
      } else {
        lastGroup.messages.push(msg);
      }
    }
    return groups;
  }, [activeConversation]);

  const handleSubmit = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    if (!activeConversation || !draft.trim() || sending || isDailyLimitReached) return;
    setSending(true);
    const content = draft;
    try {
      setDraft('');
      await onSendMessage(activeConversation.id, content);
    } catch {
      setDraft((prev) => prev || content);
    } finally {
      setSending(false);
    }
  };

  const handleComposerKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSubmit();
    }
  };

  return (
    <div className="mt-8 space-y-4">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Liste des conversations */}
        <aside
          className={`rounded-2xl border border-[#E8D5B5]/12 bg-[#120D10] p-4 lg:col-span-4 ${
            mobileShowThread && activeConversation ? 'hidden lg:block' : 'block'
          }`}
          aria-label="Liste des conversations privées"
        >
          <div className="flex items-center justify-between border-b border-[#E8D5B5]/10 px-1 pb-3">
            <h2 className="font-display text-xl font-semibold text-[#F5ECE0]">Conversations</h2>
            <span className="text-xs text-[#9F9286] tabular-nums">
              {conversations.length}
            </span>
          </div>

          {conversations.length > 0 && (
            <div className="relative mt-3">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#9F9286]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchConv}
                onChange={(e) => setSearchConv(e.target.value)}
                placeholder="Filtrer une discussion…"
                aria-label="Filtrer les conversations"
                className="w-full rounded-xl border border-[#E8D5B5]/12 bg-[#090708] py-2 pl-9 pr-3 text-xs text-[#F5ECE0] placeholder:text-[#7A6F65] focus:border-[#C9A461] focus:outline-none min-h-[40px]"
              />
            </div>
          )}

          {conversations.length === 0 ? (
            <div className="px-4 py-10 text-center">
              <MessageSquare className="mx-auto h-6 w-6 text-[#C9A461]/80" aria-hidden="true" />
              <p className="mt-3 font-display text-xl font-semibold text-[#F5ECE0]">
                Aucune conversation
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-[#9F9286]">
                Parcourez les membres pour démarrer un échange privé et respectueux.
              </p>
              <button
                type="button"
                onClick={onOpenDiscovery}
                className="mt-5 min-h-[40px] rounded-xl border border-[#C9A461]/45 bg-[#23141B] px-4 py-2 text-xs font-semibold text-[#F5ECE0] hover:border-[#C9A461]/75 hover:bg-[#6E182D]/35 transition-colors cursor-pointer"
              >
                Découvrir des membres
              </button>
            </div>
          ) : filteredConversations.length === 0 ? (
            <p className="px-3 py-8 text-center text-xs text-[#9F9286]">
              Aucune conversation ne correspond à votre recherche.
            </p>
          ) : (
            <div className="mt-3 space-y-1.5">
              {filteredConversations.map((conv) => {
                const isActive = activeConversationId === conv.id;
                const lastMessage =
                  conv.messages.length > 0
                    ? conv.messages[conv.messages.length - 1]
                    : null;
                const hasUnread = conv.unreadCount > 0;

                return (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => {
                      onSelectConversation(conv.id);
                      setMobileShowThread(true);
                    }}
                    className={`flex min-h-[64px] w-full items-center gap-3 rounded-xl px-3 py-3 text-left transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-[#23141B] text-[#F5ECE0] border border-[#C9A461]/35'
                        : 'text-[#C9BDAF] hover:bg-[#1A1216] border border-transparent'
                    }`}
                  >
                    <div className="h-11 w-11 shrink-0 overflow-hidden rounded-xl border border-[#E8D5B5]/14 bg-[#1A1216] flex items-center justify-center">
                      {isSafeImageUrl(conv.memberPhotoUrl) ? (
                        <img
                          src={conv.memberPhotoUrl}
                          alt={`Photo de ${conv.memberName}`}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover object-top"
                        />
                      ) : (
                        <span
                          className={`flex h-full w-full items-center justify-center bg-gradient-to-br font-display text-sm font-semibold text-[#F5ECE0] ${ACCENT_AVATAR_STYLES[conv.memberAccent]}`}
                        >
                          {conv.memberInitials}
                        </span>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p
                          className={`truncate text-sm ${
                            hasUnread ? 'font-bold text-[#F5ECE0]' : 'font-semibold text-[#E8D5B5]'
                          }`}
                        >
                          {conv.memberName}
                        </p>
                        <span className="shrink-0 text-[11px] text-[#9F9286] tabular-nums">
                          {formatShortTime(lastMessage?.sentAt ?? conv.updatedAt)}
                        </span>
                      </div>

                      <div className="mt-0.5 flex items-center justify-between gap-2">
                        <p
                          className={`truncate text-xs ${
                            hasUnread ? 'font-medium text-[#F5ECE0]' : 'text-[#9F9286]'
                          }`}
                        >
                          {lastMessage
                            ? lastMessage.senderId === currentUserId
                              ? `Vous : ${lastMessage.content}`
                              : lastMessage.content
                            : `Nouvelle discussion · ${conv.memberCity}`}
                        </p>
                        {hasUnread && (
                          <span
                            className="shrink-0 rounded-md bg-[#831E37] border border-[#E8D5B5]/25 px-1.5 py-0.5 text-[11px] font-bold text-[#F5ECE0] tabular-nums"
                            aria-label={`${conv.unreadCount} nouveau(x) message(s)`}
                          >
                            {conv.unreadCount}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </aside>

        {/* Fenêtre de conversation active */}
        <section
          className={`flex h-[calc(100dvh-13rem)] min-h-[380px] max-h-[76dvh] flex-col overflow-hidden rounded-2xl border border-[#E8D5B5]/12 bg-[#120D10] lg:col-span-8 lg:h-auto lg:min-h-[540px] lg:max-h-[72vh] ${
            !mobileShowThread && activeConversation ? 'hidden lg:flex' : 'flex'
          }`}
          aria-label="Conversation privée"
        >
          {activeConversation ? (
            <>
              {/* En-tête de la conversation */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#E8D5B5]/10 bg-[#0D090B]/60 px-3.5 py-3 sm:px-5 sm:py-4">
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setMobileShowThread(false)}
                    className="inline-flex lg:hidden h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#E8D5B5]/18 text-[#F5ECE0] hover:bg-[#1A1216] cursor-pointer"
                    aria-label="Retour aux conversations"
                  >
                    <ArrowLeft className="h-4 w-4 text-[#C9A461]" />
                  </button>

                  <div className="h-11 w-11 shrink-0 overflow-hidden rounded-xl border border-[#C9A461]/28 bg-[#1A1216] flex items-center justify-center">
                    {isSafeImageUrl(activeConversation.memberPhotoUrl) ? (
                      <img
                        src={activeConversation.memberPhotoUrl}
                        alt={`Photo de ${activeConversation.memberName}`}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover object-top"
                      />
                    ) : (
                      <span
                        className={`flex h-full w-full items-center justify-center bg-gradient-to-br font-display text-sm font-semibold text-[#F5ECE0] ${ACCENT_AVATAR_STYLES[activeConversation.memberAccent]}`}
                      >
                        {activeConversation.memberInitials}
                      </span>
                    )}
                  </div>

                  <div className="min-w-0">
                    {onViewMemberProfile ? (
                      <button
                        type="button"
                        onClick={() => onViewMemberProfile(activeConversation.memberId)}
                        className="truncate font-display text-2xl leading-none font-semibold text-[#F5ECE0] hover:text-[#DFBC7C] transition-colors cursor-pointer text-left"
                      >
                        {activeConversation.memberName}
                      </button>
                    ) : (
                      <h3 className="truncate font-display text-2xl leading-none font-semibold text-[#F5ECE0]">
                        {activeConversation.memberName}
                      </h3>
                    )}
                    <p className="mt-1 truncate text-xs text-[#9F9286]">
                      {activeConversation.memberCity} · Échange privé entre deux participants
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmDelete(false);
                      setConfirmBlock((prev) => !prev);
                    }}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#E8D5B5]/14 px-3 py-2 text-xs font-medium text-[#C9BDAF] hover:border-[#D995A7]/50 hover:text-[#FCE8ED] transition-colors cursor-pointer"
                    aria-label={`Bloquer ${activeConversation.memberName}`}
                  >
                    <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">Bloquer</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmBlock(false);
                      setConfirmDelete((prev) => !prev);
                    }}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#E8D5B5]/14 px-3 py-2 text-xs font-medium text-[#C9BDAF] hover:border-[#D995A7]/50 hover:text-[#FCE8ED] transition-colors cursor-pointer"
                    aria-label="Supprimer cette conversation"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">Supprimer</span>
                  </button>
                </div>
              </div>

              {/* Bandeau de confirmation suppression */}
              {confirmDelete && (
                <div className="flex flex-col gap-3 border-b border-[#D995A7]/35 bg-[#6E182D]/28 px-5 py-3 text-xs text-[#FCE8ED] sm:flex-row sm:items-center sm:justify-between">
                  <span>Supprimer définitivement cette conversation et ses messages ?</span>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmDelete(false);
                        void onDeleteConversation(activeConversation.id);
                      }}
                      className="rounded-lg bg-[#831E37] px-3 py-1.5 font-semibold text-[#F5ECE0] hover:bg-[#9B2643] cursor-pointer"
                    >
                      Supprimer
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="rounded-lg border border-[#E8D5B5]/22 px-3 py-1.5 text-[#F5ECE0] hover:bg-[#1A1216] cursor-pointer"
                    >
                      Annuler
                    </button>
                  </div>
                </div>
              )}

              {/* Bandeau de confirmation blocage */}
              {confirmBlock && (
                <div className="flex flex-col gap-3 border-b border-[#C9A461]/35 bg-[#C9A461]/12 px-5 py-3 text-xs text-[#F5ECE0] sm:flex-row sm:items-center sm:justify-between">
                  <span>
                    Bloquer {activeConversation.memberName} ? Vous ne pourrez plus échanger ni voir
                    son profil.
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmBlock(false);
                        void onBlockFromConversation(activeConversation);
                      }}
                      className="rounded-lg bg-[#831E37] px-3 py-1.5 font-semibold text-[#F5ECE0] hover:bg-[#9B2643] cursor-pointer"
                    >
                      Bloquer
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmBlock(false)}
                      className="rounded-lg border border-[#E8D5B5]/22 px-3 py-1.5 text-[#F5ECE0] hover:bg-[#1A1216] cursor-pointer"
                    >
                      Annuler
                    </button>
                  </div>
                </div>
              )}

              {/* Fil chronologique des messages */}
              <div className="flex-1 space-y-5 overflow-y-auto bg-[#0A0709]/40 px-4 py-6 sm:px-6">
                {chronologicalGroups.length === 0 ? (
                  <div className="flex h-full flex-col items-center justify-center text-center py-10">
                    <p className="font-display text-2xl font-semibold text-[#F5ECE0]">
                      Démarrez la conversation avec {activeConversation.memberName}
                    </p>
                    <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-[#9F9286]">
                      Seuls vous et {activeConversation.memberName} pouvez lire ces échanges.
                    </p>
                  </div>
                ) : (
                  chronologicalGroups.map((group) => (
                    <div key={group.label} className="space-y-3">
                      <div className="flex items-center justify-center gap-3">
                        <span className="h-px w-10 bg-[#E8D5B5]/10" aria-hidden="true" />
                        <span className="text-[11px] font-medium uppercase tracking-[0.14em] text-[#9F9286]">
                          {group.label}
                        </span>
                        <span className="h-px w-10 bg-[#E8D5B5]/10" aria-hidden="true" />
                      </div>

                      {group.messages.map((msg) => {
                        const isMine = msg.senderId === currentUserId;
                        return (
                          <div
                            key={msg.id}
                            className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}
                          >
                            <div
                              className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap break-words ${
                                isMine
                                  ? 'rounded-tr-sm border border-[#C9A461]/30 bg-[#6E182D]/48 text-[#F5ECE0]'
                                  : 'rounded-tl-sm border border-[#E8D5B5]/12 bg-[#1A1216] text-[#F5ECE0]/95'
                              }`}
                            >
                              <p>{msg.content}</p>
                              <p
                                className={`mt-1.5 text-[11px] tabular-nums ${
                                  isMine ? 'text-right text-[#E8D5B5]/75' : 'text-left text-[#9F9286]'
                                }`}
                              >
                                {new Date(msg.sentAt).toLocaleTimeString('fr-FR', {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                                {isMine && (
                                  <span className="ml-1.5">
                                    · {msg.readAt ? 'Lu' : 'Envoyé'}
                                  </span>
                                )}
                                {!isMine && onReportMessage && (
                                  <button
                                    type="button"
                                    onClick={() => onReportMessage(activeConversation, msg)}
                                    className="ml-2 inline-flex items-center gap-1 text-[11px] text-[#9F9286] hover:text-[#F2B8C6] transition-colors cursor-pointer"
                                    aria-label="Signaler ce message"
                                  >
                                    <Flag className="h-3 w-3" aria-hidden="true" />
                                    <span>Signaler</span>
                                  </button>
                                )}
                              </p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ))
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Zone de saisie + indicateur de quota */}
              <div className="border-t border-[#E8D5B5]/10 bg-[#0D090B]/70 p-3.5 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#9F9286]">
                  {isPremium || dailyMessagesLimit === null ? (
                    <span className="inline-flex items-center gap-1.5 text-[#DFBC7C]">
                      <Crown className="h-3.5 w-3.5 text-[#C9A461]" aria-hidden="true" />
                      Messages illimités (Premium)
                    </span>
                  ) : (
                    <>
                      <span className="tabular-nums">
                        {Math.min(dailySentMessages, dailyMessagesLimit)} / {dailyMessagesLimit}{' '}
                        messages envoyés sur les dernières 24 h
                      </span>
                      <button
                        type="button"
                        onClick={onOpenSubscription}
                        className="font-semibold text-[#DFBC7C] hover:text-[#F5ECE0] transition-colors cursor-pointer"
                      >
                        Passer en illimité
                      </button>
                    </>
                  )}
                </div>

                {isDailyLimitReached ? (
                  <div className="flex flex-col gap-3 rounded-xl border border-[#C9A461]/35 bg-[#23141B] px-4 py-3 text-xs text-[#F5ECE0] sm:flex-row sm:items-center sm:justify-between">
                    <span>
                      Vous avez atteint la limite de {dailyMessagesLimit} messages par jour de
                      l’offre Gratuite.
                    </span>
                    <button
                      type="button"
                      onClick={onOpenSubscription}
                      className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg gold-cta-gradient px-3.5 py-2 text-xs font-semibold text-[#0E090B] cursor-pointer"
                    >
                      <Crown className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Voir l’offre Premium</span>
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleSubmit} className="flex items-end gap-3">
                    <div className="flex-1">
                      <textarea
                        rows={1}
                        maxLength={2000}
                        value={draft}
                        onChange={(e) => setDraft(e.target.value)}
                        onKeyDown={handleComposerKeyDown}
                        placeholder="Rédigez un message privé… (Entrée pour envoyer)"
                        aria-label="Votre message privé"
                        className="w-full resize-none rounded-xl border border-[#E8D5B5]/14 bg-[#090708] px-4 py-3 text-sm text-[#F5ECE0] placeholder:text-[#7A6F65] focus:border-[#C9A461] focus:outline-none min-h-[48px] max-h-32"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={!draft.trim() || sending}
                      className="accent-cta-gradient inline-flex h-[48px] w-[54px] shrink-0 items-center justify-center rounded-xl border border-[#E8D5B5]/22 text-[#F5ECE0] transition-transform duration-150 hover:-translate-y-0.5 disabled:opacity-50 cursor-pointer"
                      aria-label="Envoyer le message"
                    >
                      <Send className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </form>
                )}
              </div>
            </>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
              <MessageSquare className="h-8 w-8 text-[#C9A461]/70" aria-hidden="true" />
              <p className="mt-4 font-display text-2xl font-semibold text-[#F5ECE0]">
                Vos échanges privés
              </p>
              <p className="mt-2 max-w-sm text-sm leading-relaxed text-[#9F9286]">
                Sélectionnez une conversation dans la liste ou choisissez un profil dans
                l’onglet Découvrir pour écrire un premier message.
              </p>
            </div>
          )}
        </section>
      </div>

      <p className="text-xs text-[#9F9286]">
        {isSupabaseReady
          ? 'Messagerie privée instantanée : l’accès à chaque conversation est strictement réservé aux deux participants.'
          : 'Messagerie privée en mode aperçu.'}
      </p>
    </div>
  );
}
