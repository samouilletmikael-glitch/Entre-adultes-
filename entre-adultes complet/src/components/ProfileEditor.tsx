import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Camera,
  Check,
  Crown,
  Eye,
  Plus,
  Shield,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { ENCOUNTER_LABELS } from '../data/content';
import type { EncounterType, MemberPreview, PrivacySettings, ProfilePhoto } from '../types';
import {
  SUGGESTED_INTERESTS,
  buildPublicProfilePreview,
  getPrimaryPhoto,
} from '../utils/profile';
import { PREMIUM_MAX_PHOTOS } from '../utils/subscription';

interface ProfileEditorProps {
  onPreviewPublic: (preview: MemberPreview) => void;
  onProfileDeleted: () => void;
  onOpenSubscription?: () => void;
}

export function ProfileEditor({
  onPreviewPublic,
  onProfileDeleted,
  onOpenSubscription,
}: ProfileEditorProps) {
  const {
    user,
    isPremium,
    entitlements,
    updateProfile,
    uploadProfilePhoto,
    deleteProfilePhoto,
    setPrimaryProfilePhoto,
    clearProfileInfo,
    deleteProfile,
    updatePassword,
    setFeedback,
  } = useAuth();

  const [editFirstName, setEditFirstName] = useState(user?.firstName ?? '');
  const [editCity, setEditCity] = useState(user?.city ?? '');
  const [editBio, setEditBio] = useState(user?.bio ?? '');
  const [editEncounters, setEditEncounters] = useState<EncounterType[]>(
    user?.encounterTypes ?? ['amoureux']
  );
  const [editInterests, setEditInterests] = useState<string[]>(user?.interests ?? []);
  const [interestInput, setInterestInput] = useState('');
  const [editPrivacy, setEditPrivacy] = useState<PrivacySettings>(
    user?.privacy ?? {
      visibility: user?.visibility ?? 'public',
      showAge: true,
      showCity: true,
      showPhotos: true,
      allowMessages: true,
    }
  );

  const [saving, setSaving] = useState(false);
  const [savingPrivacy, setSavingPrivacy] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [profileSaved, setProfileSaved] = useState(false);
  const [privacySaved, setPrivacySaved] = useState(false);

  // Confirmations en ligne (sans window.confirm)
  const [confirmDeletePhotoId, setConfirmDeletePhotoId] = useState<string | null>(null);
  const [confirmClearInfo, setConfirmClearInfo] = useState(false);
  const [confirmDeleteProfile, setConfirmDeleteProfile] = useState(false);
  const [confirmDeleteText, setConfirmDeleteText] = useState('');

  // Sécurité : mot de passe
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordUpdating, setPasswordUpdating] = useState(false);

  useEffect(() => {
    if (!user) return;
    setEditFirstName(user.firstName);
    setEditCity(user.city);
    setEditBio(user.bio);
    setEditEncounters(user.encounterTypes);
    setEditInterests(user.interests);
    setEditPrivacy(user.privacy);
  }, [user]);

  if (!user) return null;

  const primaryPhoto = getPrimaryPhoto(user.photos);
  const maxAllowedPhotos = entitlements.maxPhotos;
  const remainingSlots = Math.max(0, maxAllowedPhotos - user.photos.length);

  const handleToggleEncounter = (type: EncounterType) => {
    setEditEncounters((prev) => {
      if (prev.includes(type)) {
        return prev.length === 1 ? prev : prev.filter((item) => item !== type);
      }
      return [...prev, type];
    });
  };

  const addInterest = (raw: string) => {
    const cleaned = raw.trim();
    if (!cleaned || cleaned.length < 2) return;
    if (editInterests.length >= 12) {
      setFeedback({
        type: 'info',
        message: 'Vous pouvez sélectionner jusqu’à 12 centres d’intérêt.',
      });
      return;
    }
    const exists = editInterests.some((item) => item.toLowerCase() === cleaned.toLowerCase());
    if (exists) return;
    setEditInterests((prev) => [...prev, cleaned.slice(0, 32)]);
    setInterestInput('');
  };

  const removeInterest = (label: string) => {
    setEditInterests((prev) => prev.filter((item) => item !== label));
  };

  const handlePhotosUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;

    const files = Array.from(fileList).slice(0, remainingSlots || 1);
    setUploadingPhoto(true);
    let uploadedCount = 0;

    try {
      for (const file of files) {
        await uploadProfilePhoto(file);
        uploadedCount += 1;
      }
      if (uploadedCount > 0) {
        setFeedback({
          type: 'success',
          message:
            uploadedCount === 1
              ? 'Votre photo a été ajoutée à votre profil.'
              : `${uploadedCount} photos ont été ajoutées à votre profil.`,
        });
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Erreur lors de l’ajout de la photo.',
      });
    } finally {
      setUploadingPhoto(false);
      e.target.value = '';
    }
  };

  const handleDeletePhoto = async (photo: ProfilePhoto) => {
    try {
      await deleteProfilePhoto(photo);
      setConfirmDeletePhotoId(null);
      setFeedback({
        type: 'info',
        message: 'La photo a été supprimée de votre profil.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Impossible de supprimer cette photo.',
      });
    }
  };

  const handleMakePrimary = async (photoId: string) => {
    try {
      await setPrimaryProfilePhoto(photoId);
      setFeedback({
        type: 'success',
        message: 'Votre photo de profil principale a été mise à jour.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Impossible de modifier la photo principale.',
      });
    }
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (editFirstName.trim().length < 2) {
      setFeedback({
        type: 'error',
        message: 'Le prénom doit contenir au moins 2 caractères.',
      });
      return;
    }

    setSaving(true);
    try {
      await updateProfile({
        firstName: editFirstName.trim(),
        city: editCity.trim(),
        bio: editBio.trim(),
        encounterTypes: editEncounters,
        interests: editInterests,
        privacy: editPrivacy,
        visibility: editPrivacy.visibility,
      });
      setProfileSaved(true);
      setFeedback({
        type: 'success',
        message: 'Votre profil a été enregistré avec succès.',
      });
      setTimeout(() => setProfileSaved(false), 3000);
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Impossible d’enregistrer votre profil.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSavePrivacy = async () => {
    setSavingPrivacy(true);
    try {
      await updateProfile({
        privacy: editPrivacy,
        visibility: editPrivacy.visibility,
      });
      setPrivacySaved(true);
      setFeedback({
        type: 'success',
        message: 'Vos paramètres de confidentialité ont été mis à jour.',
      });
      setTimeout(() => setPrivacySaved(false), 3000);
    } catch (err) {
      setFeedback({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Impossible de mettre à jour vos paramètres de confidentialité.',
      });
    } finally {
      setSavingPrivacy(false);
    }
  };

  const handleOpenPreview = () => {
    const draftPreview = buildPublicProfilePreview({
      ...user,
      firstName: editFirstName.trim() || user.firstName,
      city: editCity.trim(),
      bio: editBio.trim(),
      encounterTypes: editEncounters,
      interests: editInterests,
      privacy: editPrivacy,
      visibility: editPrivacy.visibility,
    });
    onPreviewPublic(draftPreview);
  };

  const handleClearInfo = async () => {
    try {
      await clearProfileInfo();
      setConfirmClearInfo(false);
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Impossible d’effacer vos informations.',
      });
    }
  };

  const handleDeleteProfile = async () => {
    try {
      await deleteProfile();
      onProfileDeleted();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Impossible de supprimer votre profil.',
      });
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    setPasswordUpdating(true);
    try {
      await updatePassword(newPassword, confirmNewPassword);
      setNewPassword('');
      setConfirmNewPassword('');
    } catch (err) {
      setPasswordError(
        err instanceof Error ? err.message : 'Impossible de mettre à jour le mot de passe.'
      );
    } finally {
      setPasswordUpdating(false);
    }
  };

  return (
    <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
      {/* Colonne principale : photos + informations */}
      <div className="space-y-8 lg:col-span-8">
        {/* En-tête du profil */}
        <div className="flex flex-col gap-4 rounded-2xl border border-[#E8D5B5]/12 bg-[#120D10] p-6 sm:flex-row sm:items-center sm:justify-between sm:p-7">
          <div className="flex items-center gap-4">
            <div className="h-16 w-16 shrink-0 overflow-hidden rounded-2xl border border-[#C9A461]/30 bg-[#1A1216] flex items-center justify-center">
              {primaryPhoto ? (
                <img
                  src={primaryPhoto.url}
                  alt={`Photo principale de ${user.firstName}`}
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
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="font-display text-3xl font-semibold text-[#F5ECE0]">
                  {user.firstName}, {user.age} ans
                </h2>
                {isPremium && (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold uppercase tracking-[0.1em] text-[#DFBC7C]">
                    <Crown className="h-3.5 w-3.5 text-[#C9A461]" aria-hidden="true" />
                    Premium
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-sm text-[#9F9286]">
                {editCity || 'Ville non précisée'} ·{' '}
                {editPrivacy.visibility === 'public' ? 'Profil public' : 'Mode discret'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleOpenPreview}
            className="inline-flex items-center justify-center gap-2 self-start rounded-xl border border-[#E8D5B5]/20 bg-[#1A1216] px-4 py-2.5 text-sm font-semibold text-[#F5ECE0] hover:border-[#C9A461]/55 hover:bg-[#23141B] transition-colors min-h-[44px] whitespace-nowrap cursor-pointer sm:self-center"
          >
            <Eye className="h-4 w-4 text-[#C9A461]" aria-hidden="true" />
            <span>Voir mon profil public</span>
          </button>
        </div>

        {/* Galerie photos */}
        <section className="rounded-2xl border border-[#E8D5B5]/12 bg-[#120D10] p-6 sm:p-8">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="font-display text-2xl font-semibold text-[#F5ECE0]">Mes photos</h3>
              <p className="mt-1 text-sm text-[#9F9286]">
                {user.photos.length} / {maxAllowedPhotos}{' '}
                {maxAllowedPhotos === 1 ? 'photo incluse (offre Gratuite)' : 'photos maximum'} ·
                JPG, PNG, WebP ou GIF, 2 Mo max.
                {!isPremium && ' Passez à Premium pour ajouter jusqu’à 6 photos.'}
              </p>
            </div>

            {remainingSlots > 0 ? (
              <label className="inline-flex cursor-pointer items-center justify-center gap-2 self-start rounded-xl accent-cta-gradient border border-[#E8D5B5]/20 px-4 py-2.5 text-sm font-semibold text-[#F5ECE0] min-h-[44px] whitespace-nowrap shrink-0 sm:self-center">
                <Camera className="h-4 w-4" aria-hidden="true" />
                <span>
                  {uploadingPhoto
                    ? 'Ajout en cours…'
                    : maxAllowedPhotos === 1
                    ? 'Ajouter une photo'
                    : 'Ajouter des photos'}
                </span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  multiple={maxAllowedPhotos > 1}
                  disabled={uploadingPhoto}
                  onChange={handlePhotosUpload}
                  className="sr-only"
                />
              </label>
            ) : !isPremium && onOpenSubscription ? (
              <button
                type="button"
                onClick={onOpenSubscription}
                className="inline-flex items-center justify-center gap-1.5 self-start rounded-xl border border-[#C9A461]/45 bg-[#23141B] px-4 py-2.5 text-xs font-semibold text-[#E8D5B5] hover:border-[#C9A461]/75 hover:bg-[#6E182D]/35 transition-colors min-h-[44px] whitespace-nowrap shrink-0 cursor-pointer sm:self-center"
              >
                <Crown className="h-3.5 w-3.5 text-[#C9A461]" aria-hidden="true" />
                <span>Débloquer jusqu’à {PREMIUM_MAX_PHOTOS} photos</span>
              </button>
            ) : null}
          </div>

          {user.photos.length === 0 ? (
            <div className="mt-6 rounded-xl border border-dashed border-[#C9A461]/30 bg-[#090708]/75 p-8 text-center">
              <Camera className="mx-auto h-6 w-6 text-[#C9A461]" aria-hidden="true" />
              <p className="mt-3 text-sm font-medium text-[#F5ECE0]">
                Aucune photo ajoutée pour le moment
              </p>
              <p className="mt-1 text-xs text-[#9F9286]">
                Un profil illustré inspire davantage confiance aux autres membres majeurs.
              </p>
            </div>
          ) : (
            <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3">
              {user.photos.map((photo) => (
                <div
                  key={photo.id}
                  className={`group relative aspect-[4/5] overflow-hidden rounded-xl border bg-[#090708] ${
                    photo.isPrimary ? 'border-[#C9A461]/70' : 'border-[#E8D5B5]/12'
                  }`}
                >
                  <img
                    src={photo.url}
                    alt={photo.isPrimary ? 'Photo de profil principale' : 'Photo de galerie'}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover object-top"
                  />
                  <div
                    className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/82 via-transparent to-black/30"
                    aria-hidden="true"
                  />

                  {photo.moderationStatus === 'pending' && (
                    <span className="absolute left-2.5 top-2.5 rounded-md bg-[#090708]/88 border border-[#C9A461]/30 px-2 py-0.5 text-[11px] font-medium text-[#E8D5B5]">
                      Contrôle modération
                    </span>
                  )}
                  {photo.moderationStatus === 'flagged' && (
                    <span className="absolute left-2.5 top-2.5 rounded-md bg-[#831E37] px-2 py-0.5 text-[11px] font-medium text-[#F5ECE0]">
                      Signalée
                    </span>
                  )}

                  {confirmDeletePhotoId === photo.id ? (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 bg-[#090708]/92 p-3 text-center">
                      <p className="text-xs font-medium text-[#F5ECE0]">Supprimer cette photo ?</p>
                      <div className="flex w-full gap-2">
                        <button
                          type="button"
                          onClick={() => handleDeletePhoto(photo)}
                          className="flex-1 rounded-lg bg-[#831E37] px-2 py-2 text-xs font-semibold text-[#F5ECE0] hover:bg-[#9B2643] transition-colors cursor-pointer"
                        >
                          Supprimer
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeletePhotoId(null)}
                          className="flex-1 rounded-lg border border-[#E8D5B5]/22 px-2 py-2 text-xs font-medium text-[#F5ECE0] hover:bg-[#1A1216] transition-colors cursor-pointer"
                        >
                          Annuler
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 p-2.5">
                      {photo.isPrimary ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#DFBC7C]">
                          <Star
                            className="h-3.5 w-3.5 fill-[#C9A461] text-[#C9A461]"
                            aria-hidden="true"
                          />
                          Principale
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleMakePrimary(photo.id)}
                          className="rounded-lg bg-[#090708]/85 border border-[#E8D5B5]/18 px-2.5 py-1.5 text-xs font-medium text-[#F5ECE0] hover:border-[#C9A461]/60 hover:bg-[#23141B] transition-colors cursor-pointer"
                        >
                          Définir principale
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setConfirmDeletePhotoId(photo.id)}
                        className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#090708]/85 text-[#F2B8C6] hover:bg-[#831E37] hover:text-[#F5ECE0] transition-colors cursor-pointer"
                        aria-label="Supprimer cette photo"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Formulaire informations personnelles */}
        <form
          onSubmit={handleSaveProfile}
          className="rounded-2xl border border-[#E8D5B5]/12 bg-[#120D10] p-6 sm:p-8 space-y-6"
        >
          <div>
            <h3 className="font-display text-2xl font-semibold text-[#F5ECE0]">
              Informations personnelles
            </h3>
            <p className="mt-1 text-sm text-[#9F9286]">
              Votre adresse e-mail et votre date de naissance exacte restent strictement privées.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
            <div className="sm:col-span-1">
              <label htmlFor="profile-name" className="block text-sm font-medium text-[#E8D5B5]">
                Prénom
              </label>
              <input
                id="profile-name"
                type="text"
                required
                value={editFirstName}
                onChange={(e) => setEditFirstName(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[#E8D5B5]/14 bg-[#090708] px-4 py-3 text-sm text-[#F5ECE0] focus:border-[#C9A461] focus:outline-none min-h-[48px]"
              />
            </div>

            <div className="sm:col-span-1">
              <label htmlFor="profile-age" className="block text-sm font-medium text-[#E8D5B5]">
                Âge vérifié (18+)
              </label>
              <input
                id="profile-age"
                type="text"
                readOnly
                value={`${user.age} ans`}
                className="mt-1.5 w-full rounded-xl border border-[#E8D5B5]/10 bg-[#0D090B] px-4 py-3 text-sm text-[#C9BDAF] min-h-[48px] cursor-default"
              />
            </div>

            <div className="sm:col-span-1">
              <label htmlFor="profile-city" className="block text-sm font-medium text-[#E8D5B5]">
                Ville
              </label>
              <input
                id="profile-city"
                type="text"
                value={editCity}
                onChange={(e) => setEditCity(e.target.value)}
                placeholder="Ex. Lyon"
                className="mt-1.5 w-full rounded-xl border border-[#E8D5B5]/14 bg-[#090708] px-4 py-3 text-sm text-[#F5ECE0] placeholder:text-[#7A6F65] focus:border-[#C9A461] focus:outline-none min-h-[48px]"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="profile-bio" className="block text-sm font-medium text-[#E8D5B5]">
                Description personnelle
              </label>
              <span className="text-xs text-[#9F9286] tabular-nums">
                {editBio.length} / 600
              </span>
            </div>
            <textarea
              id="profile-bio"
              rows={4}
              maxLength={600}
              value={editBio}
              onChange={(e) => setEditBio(e.target.value)}
              placeholder="Parlez brièvement de votre personnalité, de vos passions et de ce que vous aimez partager…"
              className="mt-1.5 w-full rounded-xl border border-[#E8D5B5]/14 bg-[#090708] px-4 py-3 text-sm text-[#F5ECE0] placeholder:text-[#7A6F65] focus:border-[#C9A461] focus:outline-none"
            />
          </div>

          {/* Type de rencontre recherché */}
          <div>
            <span className="block text-sm font-medium text-[#E8D5B5]">
              Type de rencontre recherché
            </span>
            <div className="mt-2.5 flex flex-wrap gap-2.5">
              {(['amoureux', 'amical', 'autre'] as EncounterType[]).map((type) => {
                const selected = editEncounters.includes(type);
                return (
                  <button
                    key={type}
                    type="button"
                    onClick={() => handleToggleEncounter(type)}
                    className={`rounded-xl border px-4 py-2.5 text-sm font-medium transition-colors min-h-[44px] cursor-pointer ${
                      selected
                        ? 'border-[#C9A461]/60 bg-[#6E182D]/35 text-[#F5ECE0]'
                        : 'border-[#E8D5B5]/14 bg-[#090708] text-[#C9BDAF] hover:border-[#C9A461]/35 hover:text-[#F5ECE0]'
                    }`}
                  >
                    {ENCOUNTER_LABELS[type]}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Centres d'intérêt */}
          <div>
            <label
              htmlFor="profile-interest-input"
              className="block text-sm font-medium text-[#E8D5B5]"
            >
              Centres d’intérêt ({editInterests.length} / 12)
            </label>
            <div className="mt-2 flex gap-2">
              <input
                id="profile-interest-input"
                type="text"
                value={interestInput}
                onChange={(e) => setInterestInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addInterest(interestInput);
                  }
                }}
                placeholder="Ajouter un centre d’intérêt (ex. Escalade)"
                className="flex-1 rounded-xl border border-[#E8D5B5]/14 bg-[#090708] px-4 py-2.5 text-sm text-[#F5ECE0] placeholder:text-[#7A6F65] focus:border-[#C9A461] focus:outline-none min-h-[46px]"
              />
              <button
                type="button"
                onClick={() => addInterest(interestInput)}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#E8D5B5]/18 bg-[#1A1216] px-4 py-2.5 text-sm font-semibold text-[#F5ECE0] hover:border-[#C9A461]/50 hover:bg-[#23141B] transition-colors min-h-[46px] cursor-pointer"
              >
                <Plus className="h-4 w-4 text-[#C9A461]" aria-hidden="true" />
                <span className="hidden sm:inline">Ajouter</span>
              </button>
            </div>

            {editInterests.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-2">
                {editInterests.map((interest) => (
                  <button
                    key={interest}
                    type="button"
                    onClick={() => removeInterest(interest)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#C9A461]/40 bg-[#23141B] px-3 py-1.5 text-xs font-medium text-[#E8D5B5] hover:bg-[#6E182D]/40 hover:border-[#D995A7]/50 transition-colors cursor-pointer"
                    aria-label={`Retirer ${interest}`}
                  >
                    <span>{interest}</span>
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                ))}
              </div>
            )}

            <div className="mt-4">
              <p className="text-xs text-[#9F9286]">Suggestions rapides :</p>
              <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1.5 text-xs">
                {SUGGESTED_INTERESTS.filter((s) => !editInterests.includes(s))
                  .slice(0, 10)
                  .map((suggestion) => (
                    <button
                      key={suggestion}
                      type="button"
                      onClick={() => addInterest(suggestion)}
                      className="text-[#C9BDAF] underline decoration-[#E8D5B5]/25 underline-offset-4 hover:text-[#F5ECE0] hover:decoration-[#C9A461] transition-colors cursor-pointer"
                    >
                      + {suggestion}
                    </button>
                  ))}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 border-t border-[#E8D5B5]/10 pt-6">
            <button
              type="submit"
              disabled={saving}
              className="accent-cta-gradient rounded-xl border border-[#E8D5B5]/22 px-6 py-3 text-sm font-semibold text-[#F5ECE0] disabled:opacity-60 min-h-[48px] cursor-pointer"
            >
              {saving ? 'Enregistrement…' : 'Enregistrer mes modifications'}
            </button>
            {profileSaved && (
              <span className="inline-flex items-center gap-1.5 text-sm text-emerald-300">
                <Check className="h-4 w-4" aria-hidden="true" />
                Profil enregistré
              </span>
            )}
          </div>
        </form>
      </div>

      {/* Colonne latérale : confidentialité, sécurité, suppression */}
      <div className="space-y-6 lg:col-span-4">
        {/* Paramètres de confidentialité */}
        <section className="rounded-2xl border border-[#E8D5B5]/12 bg-[#120D10] p-6">
          <div className="flex items-center gap-2.5">
            <Shield className="h-4 w-4 text-[#C9A461]" aria-hidden="true" />
            <h3 className="font-display text-2xl font-semibold text-[#F5ECE0]">Confidentialité</h3>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-[#9F9286]">
            Contrôlez précisément ce que les autres membres peuvent voir sur votre profil.
          </p>

          <div className="mt-5 space-y-4">
            <div className="grid grid-cols-2 gap-1 rounded-xl border border-[#E8D5B5]/10 bg-[#090708] p-1">
              {[
                { value: 'public' as const, label: 'Visible' },
                { value: 'discret' as const, label: 'Discret' },
              ].map((item) => (
                <button
                  key={item.value}
                  type="button"
                  onClick={() =>
                    setEditPrivacy((prev) => ({ ...prev, visibility: item.value }))
                  }
                  className={`rounded-lg py-2 text-xs font-semibold transition-colors min-h-[40px] cursor-pointer ${
                    editPrivacy.visibility === item.value
                      ? 'bg-[#23141B] text-[#F5ECE0] border border-[#C9A461]/35'
                      : 'text-[#9F9286] hover:text-[#F5ECE0] border border-transparent'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {[
              {
                key: 'showAge' as const,
                label: 'Afficher mon âge',
                desc: 'Seul votre âge s’affiche, jamais la date exacte.',
              },
              {
                key: 'showCity' as const,
                label: 'Afficher ma ville',
                desc: 'Permet de faciliter les rencontres proches.',
              },
              {
                key: 'showPhotos' as const,
                label: 'Afficher mes photos',
                desc: 'Si désactivé, seules vos initiales apparaissent.',
              },
              {
                key: 'allowMessages' as const,
                label: 'Autoriser les messages',
                desc: 'Permet aux membres 18+ de vous écrire.',
              },
            ].map((toggle) => (
              <label
                key={toggle.key}
                className="flex items-start justify-between gap-3 border-t border-[#E8D5B5]/10 pt-3.5 cursor-pointer"
              >
                <div>
                  <span className="block text-sm font-medium text-[#F5ECE0]">{toggle.label}</span>
                  <span className="block text-xs text-[#9F9286] mt-0.5">{toggle.desc}</span>
                </div>
                <input
                  type="checkbox"
                  checked={editPrivacy[toggle.key]}
                  onChange={(e) =>
                    setEditPrivacy((prev) => ({
                      ...prev,
                      [toggle.key]: e.target.checked,
                    }))
                  }
                  className="mt-1 h-4 w-4 shrink-0 rounded accent-[#831E37]"
                />
              </label>
            ))}

            <button
              type="button"
              onClick={handleSavePrivacy}
              disabled={savingPrivacy}
              className="mt-2 w-full rounded-xl border border-[#C9A461]/45 bg-[#23141B] px-4 py-2.5 text-sm font-semibold text-[#F5ECE0] hover:border-[#C9A461]/75 hover:bg-[#6E182D]/35 transition-colors disabled:opacity-60 min-h-[44px] cursor-pointer"
            >
              {savingPrivacy ? 'Application…' : 'Appliquer la confidentialité'}
            </button>
            {privacySaved && (
              <p className="flex items-center justify-center gap-1.5 text-xs text-emerald-300">
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                Confidentialité enregistrée
              </p>
            )}
          </div>
        </section>

        {/* Sécurité : changement de mot de passe */}
        <section className="rounded-2xl border border-[#E8D5B5]/12 bg-[#120D10] p-6">
          <h3 className="font-display text-2xl font-semibold text-[#F5ECE0]">
            Sécurité du compte
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-[#9F9286]">
            Changez votre mot de passe (8 caractères min., majuscule, minuscule et chiffre).
          </p>

          {passwordError && (
            <p
              role="alert"
              className="mt-3 rounded-xl border border-[#D995A7]/40 bg-[#6E182D]/25 px-3.5 py-2.5 text-xs text-[#FCE8ED]"
            >
              {passwordError}
            </p>
          )}

          <form onSubmit={handleChangePassword} className="mt-4 space-y-3">
            <input
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Nouveau mot de passe"
              aria-label="Nouveau mot de passe"
              className="w-full rounded-xl border border-[#E8D5B5]/14 bg-[#090708] px-3.5 py-2.5 text-sm text-[#F5ECE0] placeholder:text-[#7A6F65] focus:border-[#C9A461] focus:outline-none min-h-[44px]"
            />
            <input
              type="password"
              autoComplete="new-password"
              value={confirmNewPassword}
              onChange={(e) => setConfirmNewPassword(e.target.value)}
              placeholder="Confirmer le mot de passe"
              aria-label="Confirmer le mot de passe"
              className="w-full rounded-xl border border-[#E8D5B5]/14 bg-[#090708] px-3.5 py-2.5 text-sm text-[#F5ECE0] placeholder:text-[#7A6F65] focus:border-[#C9A461] focus:outline-none min-h-[44px]"
            />
            <button
              type="submit"
              disabled={passwordUpdating}
              className="w-full rounded-xl border border-[#E8D5B5]/18 bg-[#1A1216] px-4 py-2.5 text-sm font-semibold text-[#F5ECE0] hover:border-[#C9A461]/50 hover:bg-[#23141B] transition-colors disabled:opacity-60 min-h-[44px] cursor-pointer"
            >
              {passwordUpdating ? 'Mise à jour…' : 'Changer le mot de passe'}
            </button>
          </form>
        </section>

        {/* Gestion des données personnelles */}
        <section className="rounded-2xl border border-[#E8D5B5]/12 bg-[#120D10] p-6">
          <h3 className="font-display text-2xl font-semibold text-[#F5ECE0]">
            Mes données personnelles
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-[#9F9286]">
            Vous pouvez effacer vos informations facultatives ou supprimer définitivement votre
            profil à tout moment.
          </p>

          <div className="mt-4 space-y-3">
            {!confirmClearInfo ? (
              <button
                type="button"
                onClick={() => setConfirmClearInfo(true)}
                className="w-full rounded-xl border border-[#E8D5B5]/16 bg-[#1A1216] px-4 py-2.5 text-xs font-semibold text-[#E8D5B5] hover:border-[#C9A461]/45 hover:bg-[#23141B] transition-colors min-h-[42px] cursor-pointer"
              >
                Effacer ville, description et intérêts
              </button>
            ) : (
              <div className="rounded-xl border border-[#C9A461]/40 bg-[#C9A461]/10 p-3.5 text-xs text-[#F5ECE0]">
                <p>Confirmer l’effacement de votre ville, description et centres d’intérêt ?</p>
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    onClick={handleClearInfo}
                    className="flex-1 rounded-lg bg-[#C9A461] py-2 font-semibold text-[#0E090B] hover:bg-[#DFBC7C] cursor-pointer"
                  >
                    Confirmer
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClearInfo(false)}
                    className="flex-1 rounded-lg border border-[#E8D5B5]/22 py-2 text-[#F5ECE0] hover:bg-[#1A1216] cursor-pointer"
                  >
                    Annuler
                  </button>
                </div>
              </div>
            )}

            {!confirmDeleteProfile ? (
              <button
                type="button"
                onClick={() => {
                  setConfirmDeleteText('');
                  setConfirmDeleteProfile(true);
                }}
                className="w-full rounded-xl border border-[#D995A7]/35 bg-[#6E182D]/20 px-4 py-2.5 text-xs font-semibold text-[#F2B8C6] hover:bg-[#6E182D]/35 transition-colors min-h-[42px] cursor-pointer"
              >
                Supprimer définitivement mon compte
              </button>
            ) : (
              <div className="rounded-xl border border-[#D995A7]/45 bg-[#6E182D]/28 p-3.5 text-xs text-[#FCE8ED] space-y-2.5">
                <p>
                  Action irréversible (RGPD art. 17) : vos profil, photos, favoris, messages et
                  abonnement seront effacés. Saisissez <strong>SUPPRIMER</strong> pour confirmer.
                </p>
                <input
                  type="text"
                  value={confirmDeleteText}
                  onChange={(e) => setConfirmDeleteText(e.target.value)}
                  placeholder="SUPPRIMER"
                  aria-label="Saisir SUPPRIMER pour confirmer"
                  className="w-full rounded-lg border border-[#D995A7]/45 bg-[#090708] px-3 py-2 text-xs text-[#F5ECE0] placeholder:text-[#D995A7]/50 focus:border-[#D995A7] focus:outline-none"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={confirmDeleteText.trim().toUpperCase() !== 'SUPPRIMER'}
                    onClick={handleDeleteProfile}
                    className="flex-1 rounded-lg bg-[#831E37] py-2 font-semibold text-[#F5ECE0] hover:bg-[#9B2643] disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
                  >
                    Confirmer
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmDeleteProfile(false);
                      setConfirmDeleteText('');
                    }}
                    className="flex-1 rounded-lg border border-[#E8D5B5]/22 py-2 text-[#F5ECE0] hover:bg-[#1A1216] cursor-pointer"
                  >
                    Annuler
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
