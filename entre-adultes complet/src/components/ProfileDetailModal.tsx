import { useEffect, useState } from 'react';
import {
  Ban,
  ChevronLeft,
  ChevronRight,
  Crown,
  Flag,
  Heart,
  MapPin,
  MessageSquare,
  X,
} from 'lucide-react';
import { ENCOUNTER_LABELS } from '../data/content';
import type { MemberPreview } from '../types';
import { isSafeImageUrl } from '../utils/profile';

interface ProfileDetailModalProps {
  member: MemberPreview | null;
  isFavorite?: boolean;
  onClose: () => void;
  onStartMessage?: (member: MemberPreview) => void;
  onToggleFavorite?: (member: MemberPreview) => void;
  onBlockMember?: (member: MemberPreview) => void;
  onReportMember?: (member: MemberPreview) => void;
}

const ACCENT_AVATAR_STYLES: Record<MemberPreview['accentTone'], string> = {
  violet: 'from-[#8C233C] to-[#4E0F1F]',
  blue: 'from-[#C9A461] to-[#87642A]',
  indigo: 'from-[#6E2540] to-[#3B1020]',
  plum: 'from-[#9E5A4C] to-[#592623]',
};

export function ProfileDetailModal({
  member,
  isFavorite = false,
  onClose,
  onStartMessage,
  onToggleFavorite,
  onBlockMember,
  onReportMember,
}: ProfileDetailModalProps) {
  const [activePhotoIndex, setActivePhotoIndex] = useState(0);
  const [confirmBlock, setConfirmBlock] = useState(false);

  useEffect(() => {
    setActivePhotoIndex(0);
    setConfirmBlock(false);
  }, [member]);

  useEffect(() => {
    if (!member) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [member, onClose]);

  if (!member) return null;

  const gallery = (member.photos ?? []).filter((p) => isSafeImageUrl(p.url));
  const fallbackPrimary = isSafeImageUrl(member.primaryPhotoUrl)
    ? [
        {
          id: 'primary',
          url: member.primaryPhotoUrl,
          isPrimary: true,
          uploadedAt: '',
        },
      ]
    : [];
  const photosToDisplay = gallery.length > 0 ? gallery : fallbackPrimary;
  const activePhoto = photosToDisplay[activePhotoIndex] ?? photosToDisplay[0];

  const handlePrevPhoto = () => {
    setActivePhotoIndex((prev) => (prev === 0 ? photosToDisplay.length - 1 : prev - 1));
  };

  const handleNextPhoto = () => {
    setActivePhotoIndex((prev) => (prev === photosToDisplay.length - 1 ? 0 : prev + 1));
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/84 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="member-detail-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#E8D5B5]/18 bg-[#120D10] shadow-[0_32px_80px_-24px_rgba(0,0,0,0.92)]">
        <button
          type="button"
          onClick={onClose}
          className="absolute right-4 top-4 z-20 flex h-11 w-11 items-center justify-center rounded-xl bg-[#090708]/80 text-[#F5ECE0] backdrop-blur-md border border-[#E8D5B5]/20 hover:border-[#C9A461]/60 transition-colors cursor-pointer"
          aria-label="Fermer le profil"
        >
          <X className="h-5 w-5" />
        </button>

        {/* Galerie photo ou monogramme */}
        <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#0D090B]">
          {activePhoto ? (
            <>
              <img
                src={activePhoto.url}
                alt={`Photo de ${member.firstName}`}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover object-top"
              />
              <div
                className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#120D10] via-transparent to-black/30"
                aria-hidden="true"
              />
              {photosToDisplay.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={handlePrevPhoto}
                    className="absolute left-3 top-1/2 -translate-y-1/2 flex h-11 w-11 items-center justify-center rounded-full bg-[#090708]/75 text-[#F5ECE0] border border-[#C9A461]/35 hover:bg-[#090708]/95 transition-colors cursor-pointer"
                    aria-label="Photo précédente"
                  >
                    <ChevronLeft className="h-5 w-5" />
                  </button>
                  <button
                    type="button"
                    onClick={handleNextPhoto}
                    className="absolute right-3 top-1/2 -translate-y-1/2 flex h-11 w-11 items-center justify-center rounded-full bg-[#090708]/75 text-[#F5ECE0] border border-[#C9A461]/35 hover:bg-[#090708]/95 transition-colors cursor-pointer"
                    aria-label="Photo suivante"
                  >
                    <ChevronRight className="h-5 w-5" />
                  </button>
                </>
              )}
            </>
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-[#23141B] via-[#140D11] to-[#090708]">
              <div
                className={`flex h-24 w-24 items-center justify-center rounded-2xl border border-[#E8D5B5]/20 bg-gradient-to-br font-display text-4xl font-semibold text-[#F5ECE0] shadow-xl ${ACCENT_AVATAR_STYLES[member.accentTone]}`}
                aria-hidden="true"
              >
                {member.initials}
              </div>
              <p className="mt-4 text-xs text-[#9F9286]">
                {member.isOwnProfile
                  ? 'Aucune photo visible publiquement'
                  : 'Photo de profil non partagée'}
              </p>
            </div>
          )}
        </div>

        {/* Miniatures */}
        {photosToDisplay.length > 1 && (
          <div className="flex items-center gap-2 overflow-x-auto px-6 pt-4 sm:px-8">
            {photosToDisplay.map((photo, index) => (
              <button
                key={photo.id}
                type="button"
                onClick={() => setActivePhotoIndex(index)}
                className={`h-14 w-14 shrink-0 overflow-hidden rounded-lg border transition-opacity cursor-pointer ${
                  index === activePhotoIndex
                    ? 'border-[#C9A461] opacity-100'
                    : 'border-[#E8D5B5]/14 opacity-55 hover:opacity-100'
                }`}
                aria-label={`Voir la photo ${index + 1}`}
              >
                <img
                  src={photo.url}
                  alt={`Miniature ${index + 1} de ${member.firstName}`}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover object-top"
                />
              </button>
            ))}
          </div>
        )}

        {/* Contenu du profil */}
        <div className="p-6 sm:p-8">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              {member.isOwnProfile && (
                <p className="mb-1 text-xs font-medium uppercase tracking-[0.14em] text-[#C9A461]">
                  Aperçu tel que visible par les autres membres
                </p>
              )}
              <div className="flex flex-wrap items-center gap-2.5">
                <h2
                  id="member-detail-title"
                  className="font-display text-3xl sm:text-4xl font-semibold text-[#F5ECE0]"
                >
                  {member.firstName}
                  {typeof member.age === 'number' ? `, ${member.age}` : ''}
                </h2>
                {member.isPremium && (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold uppercase tracking-[0.12em] text-[#DFBC7C]">
                    <Crown className="h-3.5 w-3.5 text-[#C9A461]" aria-hidden="true" />
                    Premium
                  </span>
                )}
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-[#C9BDAF]">
                {member.city ? (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5 text-[#C9A461]" aria-hidden="true" />
                    {member.city}
                  </span>
                ) : (
                  <span>Localisation masquée</span>
                )}
                <span aria-hidden="true">·</span>
                <span>{member.availability}</span>
              </div>
            </div>

            {!member.isOwnProfile && onToggleFavorite && (
              <button
                type="button"
                onClick={() => onToggleFavorite(member)}
                aria-pressed={isFavorite}
                className={`inline-flex items-center justify-center gap-2 self-start rounded-xl border px-4 py-2.5 text-sm font-semibold transition-colors min-h-[44px] cursor-pointer sm:self-end ${
                  isFavorite
                    ? 'border-[#C9A461]/65 bg-[#6E182D]/60 text-[#F5ECE0]'
                    : 'border-[#E8D5B5]/20 bg-[#1A1216] text-[#F5ECE0] hover:border-[#C9A461]/55 hover:bg-[#23141B]'
                }`}
              >
                <Heart
                  className={`h-4 w-4 ${
                    isFavorite ? 'fill-[#DFBC7C] text-[#DFBC7C]' : 'text-[#D995A7]'
                  }`}
                  aria-hidden="true"
                />
                <span>{isFavorite ? 'Retirer des favoris' : 'Ajouter aux favoris'}</span>
              </button>
            )}
          </div>

          <div className="mt-6 border-t border-[#E8D5B5]/12 pt-5">
            <h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-[#C9A461]">
              À propos
            </h3>
            <p className="mt-2.5 text-[0.97rem] leading-[1.75] text-[#E8D5B5]/90 whitespace-pre-line">
              {member.bio}
            </p>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-5 border-t border-[#E8D5B5]/12 pt-5 sm:grid-cols-2">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-[#C9A461]">
                Rencontres recherchées
              </h3>
              <p className="mt-1.5 text-sm text-[#F5ECE0]">
                {member.encounterTypes.map((type) => ENCOUNTER_LABELS[type]).join(' · ')}
              </p>
            </div>
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-[#C9A461]">
                Centres d’intérêt
              </h3>
              <p className="mt-1.5 text-sm text-[#C9BDAF]">
                {member.interests.length > 0
                  ? member.interests.join(' · ')
                  : 'Non renseignés pour le moment'}
              </p>
            </div>
          </div>

          {/* Actions */}
          <div className="mt-8 border-t border-[#E8D5B5]/12 pt-6">
            {member.isOwnProfile ? (
              <p className="text-xs text-[#9F9286]">
                Votre adresse e-mail et votre date de naissance exacte ne sont jamais affichées aux
                autres membres.
              </p>
            ) : (
              <div className="flex flex-col gap-4">
                {member.allowMessages === false ? (
                  <p className="text-sm text-[#C9BDAF]">
                    Ce membre a choisi de désactiver les messages privés pour le moment.
                  </p>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      if (onStartMessage) {
                        onStartMessage(member);
                        onClose();
                      }
                    }}
                    className="accent-cta-gradient inline-flex w-full sm:w-auto sm:self-start items-center justify-center gap-2 rounded-xl border border-[#E8D5B5]/22 px-6 py-3 text-sm font-semibold text-[#F5ECE0] min-h-[48px] cursor-pointer"
                  >
                    <MessageSquare className="h-4 w-4" aria-hidden="true" />
                    <span>Écrire un message à {member.firstName}</span>
                  </button>
                )}

                {confirmBlock ? (
                  <div className="flex flex-col gap-3 rounded-xl border border-[#D995A7]/40 bg-[#6E182D]/25 p-4 text-sm text-[#FCE8ED] sm:flex-row sm:items-center sm:justify-between">
                    <span>
                      Bloquer {member.firstName} ? Son profil ne s’affichera plus dans votre espace.
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          if (onBlockMember) {
                            onBlockMember(member);
                            onClose();
                          }
                        }}
                        className="rounded-lg bg-[#831E37] px-3.5 py-2 text-xs font-semibold text-[#F5ECE0] hover:bg-[#9B2643] cursor-pointer"
                      >
                        Confirmer
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmBlock(false)}
                        className="rounded-lg border border-[#E8D5B5]/22 px-3.5 py-2 text-xs font-semibold text-[#F5ECE0] hover:bg-[#1A1216] cursor-pointer"
                      >
                        Annuler
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-4 text-xs text-[#9F9286]">
                    {onBlockMember && (
                      <button
                        type="button"
                        onClick={() => setConfirmBlock(true)}
                        className="inline-flex min-h-[36px] items-center gap-1.5 hover:text-[#F2B8C6] transition-colors cursor-pointer"
                      >
                        <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Bloquer ce membre</span>
                      </button>
                    )}
                    {onReportMember && (
                      <button
                        type="button"
                        onClick={() => {
                          onReportMember(member);
                          onClose();
                        }}
                        className="inline-flex min-h-[36px] items-center gap-1.5 hover:text-[#DFBC7C] transition-colors cursor-pointer"
                      >
                        <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Signaler ce profil</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
