import { useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, ArrowLeft, Check, CheckCircle2, Eye, EyeOff, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import type { AuthModalMode, EncounterType, LegalDocKey } from '../types';
import {
  calculateExactAge,
  evaluatePasswordStrength,
  getMaxAdultBirthDate,
  validateBirthDate18Plus,
} from '../utils/validation';
import { checkAndRecordRateLimit, isHoneypotTriggered } from '../utils/antiSpam';
import { BrandLogo } from './BrandLogo';

interface AuthModalProps {
  isOpen: boolean;
  initialMode: AuthModalMode;
  initialEncounter?: EncounterType;
  onClose: () => void;
  onAuthenticated: () => void;
  onOpenLegal: (key: LegalDocKey) => void;
}

const ENCOUNTER_OPTIONS: { value: EncounterType; label: string }[] = [
  { value: 'amoureux', label: 'Amoureuse' },
  { value: 'amical', label: 'Amicale' },
  { value: 'autre', label: 'Autre' },
];

export function AuthModal({
  isOpen,
  initialMode,
  initialEncounter = 'amoureux',
  onClose,
  onAuthenticated,
  onOpenLegal,
}: AuthModalProps) {
  const { register, login, requestPasswordReset, updatePassword } = useAuth();

  const [mode, setMode] = useState<AuthModalMode>(initialMode);
  const [firstName, setFirstName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [preferredEncounter, setPreferredEncounter] = useState<EncounterType>(initialEncounter);
  const [acceptedCharter, setAcceptedCharter] = useState(false);
  const [companyTrap, setCompanyTrap] = useState('');

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmationMessage, setConfirmationMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setMode(initialMode);
    setPreferredEncounter(initialEncounter);
    setError(null);
    setConfirmationMessage(null);
  }, [initialMode, initialEncounter, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const passwordChecks = evaluatePasswordStrength(password);
  const birthDateError = birthDate ? validateBirthDate18Plus(birthDate) : null;
  const computedAge = birthDate ? calculateExactAge(birthDate) : null;
  const maxAdultBirthDate = getMaxAdultBirthDate();

  const switchMode = (nextMode: AuthModalMode) => {
    setMode(nextMode);
    setError(null);
    setConfirmationMessage(null);
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setShowConfirmPassword(false);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setConfirmationMessage(null);

    if (isHoneypotTriggered(companyTrap)) {
      setError('Requête bloquée par la protection anti-bot.');
      return;
    }

    if (mode === 'register' || mode === 'login' || mode === 'forgot') {
      const rateKey = mode === 'forgot' ? 'reset' : mode;
      const rateErr = checkAndRecordRateLimit(rateKey, email.trim().toLowerCase() || 'global');
      if (rateErr) {
        setError(rateErr);
        return;
      }
    }

    setSubmitting(true);

    try {
      if (mode === 'register') {
        const result = await register({
          firstName,
          email,
          password,
          confirmPassword,
          birthDate,
          preferredEncounter,
          acceptedCharter,
        });

        setPassword('');
        setConfirmPassword('');

        if (result.requiresEmailConfirmation) {
          setConfirmationMessage(result.message);
        } else {
          onAuthenticated();
        }
      } else if (mode === 'login') {
        await login({ email, password });
        setPassword('');
        onAuthenticated();
      } else if (mode === 'forgot') {
        const message = await requestPasswordReset(email);
        setConfirmationMessage(message);
      } else if (mode === 'reset') {
        const message = await updatePassword(password, confirmPassword);
        setPassword('');
        setConfirmPassword('');
        setConfirmationMessage(message);
        setTimeout(() => {
          onAuthenticated();
        }, 900);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Une erreur est survenue. Veuillez réessayer.');
    } finally {
      setSubmitting(false);
    }
  };

  const modalTitle =
    mode === 'register'
      ? 'Créer votre compte gratuit'
      : mode === 'login'
      ? 'Content de vous revoir'
      : mode === 'forgot'
      ? 'Mot de passe oublié'
      : 'Définir un nouveau mot de passe';

  const modalSubtitle =
    mode === 'register'
      ? 'Inscription strictement réservée aux adultes de 18 ans et plus.'
      : mode === 'login'
      ? 'Connectez-vous pour accéder à votre espace membre sécurisé.'
      : mode === 'forgot'
      ? 'Indiquez votre adresse e-mail pour recevoir un lien de réinitialisation sécurisé.'
      : 'Choisissez un nouveau mot de passe robuste pour sécuriser votre compte.';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative max-h-[92vh] w-full max-w-md overflow-y-auto rounded-2xl border border-[#E8D5B5]/18 bg-[#120D10] p-6 sm:p-8 shadow-[0_32px_80px_-24px_rgba(0,0,0,0.9)]">
        <div className="flex items-center justify-between gap-4">
          <BrandLogo />
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-[#9F9286] hover:bg-[#1A1216] hover:text-[#F5ECE0] transition-colors min-h-[42px] min-w-[42px] flex items-center justify-center cursor-pointer"
            aria-label="Fermer la fenêtre"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Sélecteur d'onglets (uniquement pour Inscription / Connexion) */}
        {(mode === 'register' || mode === 'login') && (
          <div className="mt-6 grid grid-cols-2 gap-1 rounded-xl bg-[#090708] p-1 border border-[#E8D5B5]/10">
            <button
              type="button"
              onClick={() => switchMode('register')}
              className={`rounded-lg py-2.5 text-sm font-semibold transition-colors min-h-[42px] cursor-pointer ${
                mode === 'register'
                  ? 'bg-[#23141B] text-[#F5ECE0] border border-[#C9A461]/30'
                  : 'text-[#9F9286] hover:text-[#F5ECE0] border border-transparent'
              }`}
            >
              Inscription
            </button>
            <button
              type="button"
              onClick={() => switchMode('login')}
              className={`rounded-lg py-2.5 text-sm font-semibold transition-colors min-h-[42px] cursor-pointer ${
                mode === 'login'
                  ? 'bg-[#23141B] text-[#F5ECE0] border border-[#C9A461]/30'
                  : 'text-[#9F9286] hover:text-[#F5ECE0] border border-transparent'
              }`}
            >
              Connexion
            </button>
          </div>
        )}

        {(mode === 'forgot' || mode === 'reset') && (
          <button
            type="button"
            onClick={() => switchMode('login')}
            className="mt-6 inline-flex min-h-[36px] items-center gap-1.5 text-xs font-medium text-[#C9BDAF] hover:text-[#F5ECE0] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5 text-[#C9A461]" aria-hidden="true" />
            <span>Retour à la connexion</span>
          </button>
        )}

        <h2
          id="auth-modal-title"
          className="mt-5 font-display text-3xl font-semibold leading-tight text-[#F5ECE0]"
        >
          {modalTitle}
        </h2>
        <p className="mt-1.5 text-sm text-[#C9BDAF]">{modalSubtitle}</p>

        {error && (
          <div
            role="alert"
            className="mt-5 flex items-start gap-2.5 rounded-xl border border-[#D995A7]/40 bg-[#6E182D]/22 p-3.5 text-sm text-[#FCE8ED]"
          >
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-[#D995A7]" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {confirmationMessage && (
          <div
            role="status"
            className="mt-5 flex items-start gap-2.5 rounded-xl border border-emerald-400/35 bg-emerald-500/10 p-3.5 text-sm text-emerald-100"
          >
            <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-emerald-300" aria-hidden="true" />
            <span>{confirmationMessage}</span>
          </div>
        )}

        {!(confirmationMessage && (mode === 'forgot' || mode === 'register' || mode === 'reset')) && (
          <form onSubmit={handleSubmit} className="mt-5 space-y-4" noValidate>
            {/* Champ piège anti-bot invisible */}
            <div className="hidden" aria-hidden="true">
              <label htmlFor="auth-company-trap">Ne pas remplir</label>
              <input
                id="auth-company-trap"
                type="text"
                tabIndex={-1}
                autoComplete="off"
                value={companyTrap}
                onChange={(e) => setCompanyTrap(e.target.value)}
              />
            </div>

            {mode === 'register' && (
              <div>
                <label htmlFor="auth-firstname" className="block text-sm font-medium text-[#E8D5B5]">
                  Prénom
                </label>
                <input
                  id="auth-firstname"
                  type="text"
                  required
                  autoComplete="given-name"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  placeholder="Ex. Camille"
                  className="mt-1.5 w-full rounded-xl border border-[#E8D5B5]/16 bg-[#090708] px-4 py-3 text-sm text-[#F5ECE0] placeholder:text-[#7A6F65] focus:border-[#C9A461] focus:outline-none min-h-[48px]"
                />
              </div>
            )}

            {mode !== 'reset' && (
              <div>
                <label htmlFor="auth-email" className="block text-sm font-medium text-[#E8D5B5]">
                  Adresse e-mail
                </label>
                <input
                  id="auth-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="vous@exemple.fr"
                  className="mt-1.5 w-full rounded-xl border border-[#E8D5B5]/16 bg-[#090708] px-4 py-3 text-sm text-[#F5ECE0] placeholder:text-[#7A6F65] focus:border-[#C9A461] focus:outline-none min-h-[48px]"
                />
              </div>
            )}

            {mode !== 'forgot' && (
              <div>
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="auth-password" className="block text-sm font-medium text-[#E8D5B5]">
                    {mode === 'reset' ? 'Nouveau mot de passe' : 'Mot de passe'}
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => switchMode('forgot')}
                      className="text-xs font-medium text-[#DFBC7C] hover:text-[#F5ECE0] transition-colors cursor-pointer"
                    >
                      Mot de passe oublié ?
                    </button>
                  )}
                </div>
                <div className="relative mt-1.5">
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete={
                      mode === 'login' ? 'current-password' : 'new-password'
                    }
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={
                      mode === 'login' ? 'Votre mot de passe' : '8 caractères minimum'
                    }
                    className="w-full rounded-xl border border-[#E8D5B5]/16 bg-[#090708] px-4 py-3 pr-12 text-sm text-[#F5ECE0] placeholder:text-[#7A6F65] focus:border-[#C9A461] focus:outline-none min-h-[48px]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((s) => !s)}
                    className="absolute inset-y-0 right-1 flex items-center justify-center px-3 text-[#9F9286] hover:text-[#F5ECE0] cursor-pointer"
                    aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>

                {/* Critères de sécurité du mot de passe */}
                {(mode === 'register' || mode === 'reset') && password.length > 0 && (
                  <div className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                    {[
                      { ok: passwordChecks.minLength, label: '8 caractères min.' },
                      { ok: passwordChecks.hasUppercase, label: '1 majuscule' },
                      { ok: passwordChecks.hasLowercase, label: '1 minuscule' },
                      { ok: passwordChecks.hasNumber, label: '1 chiffre' },
                    ].map((rule) => (
                      <span
                        key={rule.label}
                        className={`inline-flex items-center gap-1.5 ${
                          rule.ok ? 'text-emerald-300' : 'text-[#9F9286]'
                        }`}
                      >
                        <Check
                          className={`w-3.5 h-3.5 shrink-0 ${rule.ok ? 'opacity-100' : 'opacity-30'}`}
                          aria-hidden="true"
                        />
                        <span>{rule.label}</span>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            {(mode === 'register' || mode === 'reset') && (
              <div>
                <label
                  htmlFor="auth-confirm-password"
                  className="block text-sm font-medium text-[#E8D5B5]"
                >
                  Confirmer le mot de passe
                </label>
                <div className="relative mt-1.5">
                  <input
                    id="auth-confirm-password"
                    type={showConfirmPassword ? 'text' : 'password'}
                    required
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Ressaisissez votre mot de passe"
                    className={`w-full rounded-xl border bg-[#090708] px-4 py-3 pr-12 text-sm text-[#F5ECE0] placeholder:text-[#7A6F65] focus:outline-none min-h-[48px] ${
                      confirmPassword.length > 0 && confirmPassword !== password
                        ? 'border-[#D995A7]/70 focus:border-[#D995A7]'
                        : 'border-[#E8D5B5]/16 focus:border-[#C9A461]'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword((s) => !s)}
                    className="absolute inset-y-0 right-1 flex items-center justify-center px-3 text-[#9F9286] hover:text-[#F5ECE0] cursor-pointer"
                    aria-label={
                      showConfirmPassword
                        ? 'Masquer la confirmation du mot de passe'
                        : 'Afficher la confirmation du mot de passe'
                    }
                  >
                    {showConfirmPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
                {confirmPassword.length > 0 && confirmPassword !== password && (
                  <p className="mt-1.5 text-xs text-[#F2B8C6]">
                    Les deux mots de passe ne correspondent pas.
                  </p>
                )}
              </div>
            )}

            {mode === 'register' && (
              <>
                <div>
                  <label htmlFor="auth-birthdate" className="block text-sm font-medium text-[#E8D5B5]">
                    Date de naissance (18 ans minimum)
                  </label>
                  <input
                    id="auth-birthdate"
                    type="date"
                    required
                    max={maxAdultBirthDate}
                    value={birthDate}
                    onChange={(e) => setBirthDate(e.target.value)}
                    className={`mt-1.5 w-full rounded-xl border bg-[#090708] px-4 py-3 text-sm text-[#F5ECE0] [color-scheme:dark] focus:outline-none min-h-[48px] ${
                      birthDateError
                        ? 'border-[#D995A7]/70 focus:border-[#D995A7]'
                        : 'border-[#E8D5B5]/16 focus:border-[#C9A461]'
                    }`}
                  />
                  {birthDate && birthDateError && (
                    <p className="mt-1.5 text-xs text-[#F2B8C6]">{birthDateError}</p>
                  )}
                  {birthDate && !birthDateError && computedAge !== null && computedAge >= 18 && (
                    <p className="mt-1.5 text-xs text-emerald-300">
                      Âge vérifié : {computedAge} ans (majorité confirmée).
                    </p>
                  )}
                </div>

                <div>
                  <span className="block text-sm font-medium text-[#E8D5B5]">
                    Ce que vous recherchez en priorité
                  </span>
                  <div className="mt-2 grid grid-cols-3 gap-2">
                    {ENCOUNTER_OPTIONS.map((option) => (
                      <button
                        key={option.value}
                        type="button"
                        onClick={() => setPreferredEncounter(option.value)}
                        className={`rounded-xl border px-3 py-2.5 text-xs font-semibold transition-colors min-h-[42px] cursor-pointer ${
                          preferredEncounter === option.value
                            ? 'border-[#C9A461]/65 bg-[#6E182D]/35 text-[#F5ECE0]'
                            : 'border-[#E8D5B5]/14 bg-[#090708] text-[#C9BDAF] hover:border-[#C9A461]/40 hover:text-[#F5ECE0]'
                        }`}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="flex items-start gap-3 pt-1 text-xs leading-relaxed text-[#C9BDAF] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={acceptedCharter}
                    onChange={(e) => setAcceptedCharter(e.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded border-[#E8D5B5]/30 bg-[#090708] accent-[#831E37]"
                  />
                  <span>
                    Je confirme avoir 18 ans ou plus et j’accepte les{' '}
                    <button
                      type="button"
                      onClick={() => onOpenLegal('cgu')}
                      className="text-[#E8D5B5] underline decoration-[#C9A461]/60 underline-offset-2 hover:text-[#DFBC7C] cursor-pointer"
                    >
                      CGU
                    </button>
                    , la{' '}
                    <button
                      type="button"
                      onClick={() => onOpenLegal('charte')}
                      className="text-[#E8D5B5] underline decoration-[#C9A461]/60 underline-offset-2 hover:text-[#DFBC7C] cursor-pointer"
                    >
                      charte 18+
                    </button>{' '}
                    et la{' '}
                    <button
                      type="button"
                      onClick={() => onOpenLegal('confidentialite')}
                      className="text-[#E8D5B5] underline decoration-[#C9A461]/60 underline-offset-2 hover:text-[#DFBC7C] cursor-pointer"
                    >
                      politique de confidentialité
                    </button>
                    .
                  </span>
                </label>
              </>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="accent-cta-gradient mt-2 w-full rounded-xl border border-[#E8D5B5]/22 px-5 py-3.5 text-sm font-semibold text-[#F5ECE0] transition-transform duration-150 hover:-translate-y-0.5 disabled:opacity-60 min-h-[50px] cursor-pointer"
            >
              {submitting
                ? 'Vérification en cours…'
                : mode === 'register'
                ? "S'inscrire gratuitement"
                : mode === 'login'
                ? 'Se connecter'
                : mode === 'forgot'
                ? 'Envoyer le lien de réinitialisation'
                : 'Enregistrer le nouveau mot de passe'}
            </button>
          </form>
        )}

        {confirmationMessage && mode === 'forgot' && (
          <button
            type="button"
            onClick={() => switchMode('login')}
            className="mt-5 w-full rounded-xl border border-[#E8D5B5]/20 bg-[#1A1216] px-5 py-3 text-sm font-semibold text-[#F5ECE0] hover:border-[#C9A461]/55 hover:bg-[#23141B] transition-colors min-h-[48px] cursor-pointer"
          >
            Revenir à la connexion
          </button>
        )}

        {confirmationMessage && mode === 'register' && (
          <button
            type="button"
            onClick={() => switchMode('login')}
            className="mt-5 w-full rounded-xl border border-[#E8D5B5]/20 bg-[#1A1216] px-5 py-3 text-sm font-semibold text-[#F5ECE0] hover:border-[#C9A461]/55 hover:bg-[#23141B] transition-colors min-h-[48px] cursor-pointer"
          >
            Aller à la connexion
          </button>
        )}

        {(mode === 'register' || mode === 'login') && (
          <p className="mt-5 text-center text-xs text-[#9F9286]">
            {mode === 'register' ? (
              <>
                Déjà inscrit ?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="font-semibold text-[#DFBC7C] hover:text-[#F5ECE0] cursor-pointer"
                >
                  Se connecter
                </button>
              </>
            ) : (
              <>
                Nouveau ici ?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('register')}
                  className="font-semibold text-[#DFBC7C] hover:text-[#F5ECE0] cursor-pointer"
                >
                  S'inscrire gratuitement
                </button>
              </>
            )}
          </p>
        )}
      </div>
    </div>
  );
}
