import { useMemo, useState } from 'react';
import {
  Ban,
  Crown,
  Eye,
  Flag,
  Heart,
  Lock,
  MapPin,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Undo2,
} from 'lucide-react';
import { ENCOUNTER_LABELS } from '../data/content';
import type {
  AgeRangePreset,
  BlockedMemberRecord,
  DiscoveryMode,
  EncounterType,
  MemberPreview,
} from '../types';
import { isSafeImageUrl } from '../utils/profile';

interface DiscoveryViewProps {
  members: MemberPreview[];
  admirers: MemberPreview[];
  loading: boolean;
  isSupabaseReady: boolean;
  isPremium: boolean;
  query: string;
  cityQuery: string;
  ageRange: AgeRangePreset;
  encounterFilter: EncounterType | 'tous';
  withPhotoOnly: boolean;
  withBioOnly: boolean;
  sharedInterestsOnly: boolean;
  favoriteIds: string[];
  blockedMembers: BlockedMemberRecord[];
  onQueryChange: (value: string) => void;
  onCityQueryChange: (value: string) => void;
  onAgeRangeChange: (value: AgeRangePreset) => void;
  onEncounterFilterChange: (value: EncounterType | 'tous') => void;
  onWithPhotoOnlyChange: (value: boolean) => void;
  onWithBioOnlyChange: (value: boolean) => void;
  onSharedInterestsOnlyChange: (value: boolean) => void;
  onResetFilters: () => void;
  onViewProfile: (member: MemberPreview) => void;
  onToggleFavorite: (member: MemberPreview) => void;
  onBlockMember: (member: MemberPreview) => void;
  onUnblockMember: (memberId: string) => void;
  onReportMember: (member: MemberPreview) => void;
  onOpenSubscription: () => void;
}

const ACCENT_AVATAR_STYLES: Record<MemberPreview['accentTone'], string> = {
  violet: 'from-[#8C233C] to-[#4E0F1F]',
  blue: 'from-[#C9A461] to-[#87642A]',
  indigo: 'from-[#6E2540] to-[#3B1020]',
  plum: 'from-[#9E5A4C] to-[#592623]',
};

const ENCOUNTER_FILTER_OPTIONS: { value: EncounterType | 'tous'; label: string }[] = [
  { value: 'tous', label: 'Tous' },
  { value: 'amoureux', label: 'Amoureuse' },
  { value: 'amical', label: 'Amicale' },
  { value: 'autre', label: 'Autre' },
];

const AGE_RANGE_OPTIONS: { value: AgeRangePreset; label: string }[] = [
  { value: 'tous', label: 'Tous âges' },
  { value: '18-25', label: '18–25 ans' },
  { value: '26-35', label: '26–35 ans' },
  { value: '36-45', label: '36–45 ans' },
  { value: '46+', label: '46+ ans' },
];

export function DiscoveryView({
  members,
  admirers,
  loading,
  isSupabaseReady,
  isPremium,
  query,
  cityQuery,
  ageRange,
  encounterFilter,
  withPhotoOnly,
  withBioOnly,
  sharedInterestsOnly,
  favoriteIds,
  blockedMembers,
  onQueryChange,
  onCityQueryChange,
  onAgeRangeChange,
  onEncounterFilterChange,
  onWithPhotoOnlyChange,
  onWithBioOnlyChange,
  onSharedInterestsOnlyChange,
  onResetFilters,
  onViewProfile,
  onToggleFavorite,
  onBlockMember,
  onUnblockMember,
  onReportMember,
  onOpenSubscription,
}: DiscoveryViewProps) {
  const [discoveryMode, setDiscoveryMode] = useState<DiscoveryMode>('tous');
  const [confirmBlockId, setConfirmBlockId] = useState<string | null>(null);

  const citySuggestions = useMemo(() => {
    const cities = new Set<string>();
    members.forEach((member) => {
      if (member.city && member.city.trim()) cities.add(member.city.trim());
    });
    return Array.from(cities).sort((a, b) => a.localeCompare(b, 'fr'));
  }, [members]);

  const favoriteSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);

  const displayedMembers = useMemo(() => {
    if (discoveryMode === 'favoris') {
      return members.filter((member) => favoriteSet.has(member.id));
    }
    if (discoveryMode === 'admirateurs') {
      return isPremium ? admirers : [];
    }
    return members;
  }, [discoveryMode, members, favoriteSet, admirers, isPremium]);

  const hasActiveFilters =
    query.trim().length > 0 ||
    cityQuery.trim().length > 0 ||
    ageRange !== 'tous' ||
    encounterFilter !== 'tous' ||
    withPhotoOnly ||
    withBioOnly ||
    sharedInterestsOnly;

  return (
    <div className="mt-8 space-y-6">
      {/* Sous-navigation : Tous / Favoris / Membres bloqués */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex max-w-full flex-nowrap items-center gap-1.5 overflow-x-auto rounded-xl border border-[#E8D5B5]/12 bg-[#120D10] p-1 sm:flex-wrap">
          {[
            { id: 'tous' as const, label: 'Tous les profils', count: members.length },
            {
              id: 'favoris' as const,
              label: 'Mes favoris',
              count: favoriteIds.filter((id) => members.some((m) => m.id === id)).length,
            },
            {
              id: 'admirateurs' as const,
              label: 'M’ont mis en favori',
              count: isPremium ? admirers.length : null,
            },
            { id: 'bloques' as const, label: 'Bloqués', count: blockedMembers.length },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setDiscoveryMode(tab.id)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap min-h-[40px] cursor-pointer ${
                discoveryMode === tab.id
                  ? 'bg-[#23141B] text-[#F5ECE0] border border-[#C9A461]/35'
                  : 'text-[#C9BDAF] hover:text-[#F5ECE0] border border-transparent'
              }`}
            >
              {tab.id === 'admirateurs' && !isPremium && (
                <Crown className="h-3.5 w-3.5 text-[#C9A461]" aria-hidden="true" />
              )}
              <span>{tab.label}</span>
              {tab.count !== null && (
                <span className="tabular-nums text-[11px] opacity-80">{tab.count}</span>
              )}
            </button>
          ))}
        </div>

        {discoveryMode !== 'bloques' && discoveryMode !== 'admirateurs' && hasActiveFilters && (
          <button
            type="button"
            onClick={onResetFilters}
            className="inline-flex min-h-[38px] items-center gap-1.5 text-xs font-medium text-[#C9BDAF] hover:text-[#F5ECE0] transition-colors cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5 text-[#C9A461]" aria-hidden="true" />
            <span>Réinitialiser les filtres</span>
          </button>
        )}
      </div>

      {/* Panneau de recherche et filtres */}
      {discoveryMode !== 'bloques' && discoveryMode !== 'admirateurs' && (
        <div className="rounded-2xl border border-[#E8D5B5]/12 bg-[#120D10] p-5 sm:p-6 space-y-5">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {/* Recherche mot-clé */}
            <div>
              <label htmlFor="discovery-query" className="block text-xs font-medium text-[#E8D5B5]">
                Rechercher un membre
              </label>
              <div className="relative mt-1.5">
                <Search
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#9F9286]"
                  aria-hidden="true"
                />
                <input
                  id="discovery-query"
                  type="search"
                  value={query}
                  onChange={(e) => onQueryChange(e.target.value)}
                  placeholder="Prénom, centre d’intérêt ou mot-clé…"
                  className="w-full rounded-xl border border-[#E8D5B5]/14 bg-[#090708] py-2.5 pl-10 pr-4 text-sm text-[#F5ECE0] placeholder:text-[#7A6F65] focus:border-[#C9A461] focus:outline-none min-h-[46px]"
                />
              </div>
            </div>

            {/* Recherche par ville */}
            <div>
              <label htmlFor="discovery-city" className="block text-xs font-medium text-[#E8D5B5]">
                Recherche par ville
              </label>
              <div className="relative mt-1.5">
                <MapPin
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#9F9286]"
                  aria-hidden="true"
                />
                <input
                  id="discovery-city"
                  type="search"
                  list="ea-city-suggestions"
                  value={cityQuery}
                  onChange={(e) => onCityQueryChange(e.target.value)}
                  placeholder="Ex. Paris, Lyon, Bordeaux…"
                  className="w-full rounded-xl border border-[#E8D5B5]/14 bg-[#090708] py-2.5 pl-10 pr-4 text-sm text-[#F5ECE0] placeholder:text-[#7A6F65] focus:border-[#C9A461] focus:outline-none min-h-[46px]"
                />
                <datalist id="ea-city-suggestions">
                  {citySuggestions.map((city) => (
                    <option key={city} value={city} />
                  ))}
                </datalist>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 border-t border-[#E8D5B5]/10 pt-5 lg:grid-cols-2">
            {/* Filtre type de rencontre */}
            <div>
              <span className="block text-xs font-medium text-[#E8D5B5]">Type de rencontre</span>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {ENCOUNTER_FILTER_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => onEncounterFilterChange(option.value)}
                    className={`rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap min-h-[40px] cursor-pointer ${
                      encounterFilter === option.value
                        ? 'border-[#C9A461]/60 bg-[#6E182D]/35 text-[#F5ECE0]'
                        : 'border-[#E8D5B5]/12 bg-[#090708] text-[#C9BDAF] hover:border-[#C9A461]/35 hover:text-[#F5ECE0]'
                    }`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Filtre tranche d'âge */}
            <div>
              <span className="block text-xs font-medium text-[#E8D5B5]">Tranche d’âge</span>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {AGE_RANGE_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => onAgeRangeChange(option.value)}
                    className={`rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap min-h-[40px] cursor-pointer ${
                      ageRange === option.value
                        ? 'border-[#C9A461]/65 bg-[#C9A461]/18 text-[#F5ECE0]'
                        : 'border-[#E8D5B5]/12 bg-[#090708] text-[#C9BDAF] hover:border-[#C9A461]/35 hover:text-[#F5ECE0]'
                    }`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Filtres de recherche avancés (Premium) */}
          <div className="border-t border-[#E8D5B5]/10 pt-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2 text-xs font-medium text-[#E8D5B5]">
                <SlidersHorizontal className="h-3.5 w-3.5 text-[#C9A461]" aria-hidden="true" />
                <span>Filtres avancés</span>
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-[0.1em] text-[#DFBC7C]">
                  <Crown className="h-3 w-3 text-[#C9A461]" aria-hidden="true" />
                  Premium
                </span>
              </div>
              {!isPremium && (
                <button
                  type="button"
                  onClick={onOpenSubscription}
                  className="text-xs font-semibold text-[#DFBC7C] hover:text-[#F5ECE0] transition-colors cursor-pointer"
                >
                  Découvrir l’offre Premium
                </button>
              )}
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              {[
                {
                  label: 'Avec photo uniquement',
                  active: withPhotoOnly,
                  toggle: () => onWithPhotoOnlyChange(!withPhotoOnly),
                },
                {
                  label: 'Avec description complète',
                  active: withBioOnly,
                  toggle: () => onWithBioOnlyChange(!withBioOnly),
                },
                {
                  label: 'Intérêts communs',
                  active: sharedInterestsOnly,
                  toggle: () => onSharedInterestsOnlyChange(!sharedInterestsOnly),
                },
              ].map((adv) => (
                <button
                  key={adv.label}
                  type="button"
                  onClick={() => {
                    if (!isPremium) {
                      onOpenSubscription();
                      return;
                    }
                    adv.toggle();
                  }}
                  aria-pressed={isPremium ? adv.active : false}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap min-h-[40px] cursor-pointer ${
                    isPremium && adv.active
                      ? 'border-[#C9A461]/65 bg-[#6E182D]/35 text-[#F5ECE0]'
                      : isPremium
                      ? 'border-[#E8D5B5]/14 bg-[#090708] text-[#C9BDAF] hover:border-[#C9A461]/40 hover:text-[#F5ECE0]'
                      : 'border-[#E8D5B5]/10 bg-[#090708]/70 text-[#9F9286] hover:border-[#C9A461]/40 hover:text-[#E8D5B5]'
                  }`}
                >
                  {!isPremium && <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />}
                  <span>{adv.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Liste des membres bloqués */}
      {discoveryMode === 'bloques' ? (
        <div className="rounded-2xl border border-[#E8D5B5]/12 bg-[#120D10] p-6">
          <h2 className="font-display text-2xl font-semibold text-[#F5ECE0]">Membres bloqués</h2>
          <p className="mt-1 text-xs text-[#9F9286]">
            Ces profils ne sont plus affichés dans votre découverte et ne peuvent plus vous écrire.
          </p>

          {blockedMembers.length === 0 ? (
            <p className="mt-6 text-sm text-[#C9BDAF]">
              Vous n’avez bloqué aucun membre pour le moment.
            </p>
          ) : (
            <div className="mt-5 divide-y divide-[#E8D5B5]/10">
              {blockedMembers.map((blocked) => (
                <div
                  key={blocked.memberId}
                  className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex items-center gap-3.5">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#E8D5B5]/14 bg-[#23141B] text-xs font-bold text-[#E8D5B5]">
                      {blocked.initials}
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-[#F5ECE0]">{blocked.firstName}</p>
                      <p className="text-xs text-[#9F9286]">
                        {blocked.city ? `${blocked.city} · ` : ''}Bloqué le{' '}
                        {new Date(blocked.blockedAt).toLocaleDateString('fr-FR')}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onUnblockMember(blocked.memberId)}
                    className="inline-flex items-center justify-center gap-1.5 self-start rounded-xl border border-[#E8D5B5]/18 bg-[#1A1216] px-4 py-2 text-xs font-semibold text-[#F5ECE0] hover:border-[#C9A461]/50 hover:bg-[#23141B] transition-colors min-h-[40px] cursor-pointer sm:self-center"
                  >
                    <Undo2 className="h-3.5 w-3.5 text-[#C9A461]" aria-hidden="true" />
                    <span>Débloquer</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : discoveryMode === 'admirateurs' && !isPremium ? (
        <div className="rounded-2xl border border-[#C9A461]/30 bg-[linear-gradient(150deg,rgba(110,24,45,0.28),rgba(18,13,16,0.98))] p-8 sm:p-10 text-center">
          <Crown className="mx-auto h-7 w-7 text-[#C9A461]" aria-hidden="true" />
          <h2 className="mt-4 font-display text-3xl font-semibold text-[#F5ECE0]">
            Découvrez qui a ajouté votre profil en favori
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-[#C9BDAF]">
            L’accès à la liste des membres qui vous ont mis en favori est réservé à l’offre
            Premium, vérifiée par Stripe et Supabase.
          </p>
          <button
            type="button"
            onClick={onOpenSubscription}
            className="mt-6 inline-flex min-h-[46px] items-center gap-2 rounded-xl gold-cta-gradient px-6 py-3 text-sm font-semibold text-[#0E090B] cursor-pointer"
          >
            <Crown className="h-4 w-4" aria-hidden="true" />
            <span>Voir l’offre Premium</span>
          </button>
        </div>
      ) : loading ? (
        <div className="py-12 text-center text-sm text-[#C9BDAF]">Chargement des profils…</div>
      ) : displayedMembers.length === 0 ? (
        <div className="rounded-2xl border border-[#E8D5B5]/12 bg-[#120D10] p-10 text-center">
          <p className="font-display text-2xl font-semibold text-[#F5ECE0]">
            {discoveryMode === 'admirateurs'
              ? 'Aucun membre ne vous a encore ajouté en favori.'
              : discoveryMode === 'favoris'
              ? 'Aucun favori ne correspond à ces critères.'
              : 'Aucun profil ne correspond à vos filtres actuels.'}
          </p>
          <p className="mt-2 text-sm text-[#9F9286]">
            {discoveryMode === 'favoris'
              ? 'Ajoutez des profils à vos favoris pour les retrouver rapidement ici.'
              : 'Essayez d’élargir la tranche d’âge, la ville ou le type de rencontre.'}
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={onResetFilters}
              className="mt-5 inline-flex items-center gap-2 rounded-xl border border-[#E8D5B5]/18 bg-[#1A1216] px-5 py-2.5 text-sm font-semibold text-[#F5ECE0] hover:border-[#C9A461]/50 hover:bg-[#23141B] transition-colors min-h-[44px] cursor-pointer"
            >
              <RotateCcw className="h-4 w-4 text-[#C9A461]" aria-hidden="true" />
              <span>Réinitialiser la recherche</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {displayedMembers.map((member) => {
            const hasPhoto = isSafeImageUrl(member.primaryPhotoUrl);
            const isFavorite = favoriteSet.has(member.id);
            const isConfirmingBlock = confirmBlockId === member.id;

            return (
              <article
                key={member.id}
                className={`group/profile flex flex-col justify-between overflow-hidden rounded-2xl border bg-[#120D10] transition-colors hover:border-[#C9A461]/35 ${
                  member.isOwnProfile ? 'border-[#C9A461]/50' : 'border-[#E8D5B5]/12'
                }`}
              >
                <div>
                  <button
                    type="button"
                    onClick={() => onViewProfile(member)}
                    className="relative block aspect-[4/3] w-full overflow-hidden bg-[#0D090B] text-left cursor-pointer"
                    aria-label={`Voir le profil de ${member.firstName}`}
                  >
                    {hasPhoto ? (
                      <img
                        src={member.primaryPhotoUrl}
                        alt={`Photo de ${member.firstName}`}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover object-top transition-transform duration-700 group-hover/profile:scale-[1.03]"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#23141B] via-[#140D11] to-[#090708]">
                        <div
                          className={`flex h-20 w-20 items-center justify-center rounded-2xl border border-[#E8D5B5]/20 bg-gradient-to-br font-display text-2xl font-semibold text-[#F5ECE0] shadow-xl ${ACCENT_AVATAR_STYLES[member.accentTone]}`}
                          aria-hidden="true"
                        >
                          {member.initials}
                        </div>
                      </div>
                    )}
                    <div
                      className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#120D10] via-[#120D10]/18 to-transparent"
                      aria-hidden="true"
                    />
                  </button>

                  <div className="p-6 pt-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="truncate font-display text-[1.65rem] leading-tight font-semibold text-[#F5ECE0]">
                            {member.firstName}
                            {typeof member.age === 'number' ? `, ${member.age}` : ''}
                          </h2>
                          {member.isPremium && (
                            <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold uppercase tracking-[0.1em] text-[#DFBC7C]">
                              <Crown className="h-3 w-3 text-[#C9A461]" aria-hidden="true" />
                              Premium
                            </span>
                          )}
                        </div>
                        <p className="mt-1 truncate text-xs text-[#9F9286]">
                          {member.city || 'Ville masquée'} · {member.availability}
                        </p>
                      </div>
                    </div>

                    <p className="mt-3.5 line-clamp-3 text-sm leading-[1.7] text-[#C9BDAF]">
                      {member.bio}
                    </p>

                    <p className="mt-4 text-xs font-medium text-[#E8D5B5]">
                      {member.encounterTypes.map((type) => ENCOUNTER_LABELS[type]).join(' · ')}
                    </p>
                    {member.interests.length > 0 && (
                      <p className="mt-1.5 text-xs text-[#9F9286] truncate">
                        {member.interests.slice(0, 4).join(' · ')}
                      </p>
                    )}
                  </div>
                </div>

                <div className="space-y-3 px-6 pb-6">
                  {/* Boutons principaux : Voir le profil + Favoris */}
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-2.5">
                    <button
                      type="button"
                      onClick={() => onViewProfile(member)}
                      className="inline-flex w-full min-w-0 items-center justify-center gap-1.5 rounded-xl border border-[#E8D5B5]/18 bg-[#1A1216] px-3 py-2.5 text-xs font-semibold text-[#F5ECE0] hover:border-[#C9A461]/50 hover:bg-[#23141B] transition-colors min-h-[44px] cursor-pointer sm:flex-1"
                    >
                      <Eye className="h-3.5 w-3.5 shrink-0 text-[#C9A461]" aria-hidden="true" />
                      <span className="truncate">Voir le profil</span>
                    </button>

                    {!member.isOwnProfile && (
                      <button
                        type="button"
                        onClick={() => onToggleFavorite(member)}
                        aria-pressed={isFavorite}
                        className={`inline-flex w-full min-w-0 items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-semibold transition-colors min-h-[44px] cursor-pointer sm:flex-1 ${
                          isFavorite
                            ? 'border-[#C9A461]/65 bg-[#6E182D]/60 text-[#F5ECE0]'
                            : 'border-[#831E37]/60 bg-[#6E182D]/20 text-[#E8D5B5] hover:bg-[#6E182D]/40'
                        }`}
                      >
                        <Heart
                          className={`h-3.5 w-3.5 shrink-0 ${
                            isFavorite ? 'fill-[#DFBC7C] text-[#DFBC7C]' : 'text-[#D995A7]'
                          }`}
                          aria-hidden="true"
                        />
                        <span className="truncate">
                          {isFavorite ? 'Dans vos favoris' : 'Ajouter aux favoris'}
                        </span>
                      </button>
                    )}
                  </div>

                  {/* Actions discrètes : Bloquer / Signaler */}
                  {!member.isOwnProfile && (
                    <div className="border-t border-[#E8D5B5]/10 pt-3">
                      {isConfirmingBlock ? (
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="text-[#E8D5B5]">Bloquer {member.firstName} ?</span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                onBlockMember(member);
                                setConfirmBlockId(null);
                              }}
                              className="rounded-lg bg-[#831E37] px-2.5 py-1.5 font-semibold text-[#F5ECE0] hover:bg-[#9B2643] cursor-pointer"
                            >
                              Confirmer
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmBlockId(null)}
                              className="rounded-lg border border-[#E8D5B5]/20 px-2.5 py-1.5 text-[#E8D5B5] hover:bg-[#1A1216] cursor-pointer"
                            >
                              Annuler
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between text-xs text-[#9F9286]">
                          <button
                            type="button"
                            onClick={() => setConfirmBlockId(member.id)}
                            className="inline-flex min-h-[32px] items-center gap-1 hover:text-[#F2B8C6] transition-colors cursor-pointer"
                          >
                            <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Bloquer</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onReportMember(member)}
                            className="inline-flex min-h-[32px] items-center gap-1 hover:text-[#DFBC7C] transition-colors cursor-pointer"
                          >
                            <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Signaler</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      <p className="text-xs text-[#9F9286]">
        {isSupabaseReady
          ? 'Vos coordonnées privées (adresse e-mail, date de naissance exacte) ne sont jamais exposées aux autres membres.'
          : 'Aperçu des profils membres. Vos coordonnées privées ne sont jamais exposées.'}
      </p>
    </div>
  );
}
