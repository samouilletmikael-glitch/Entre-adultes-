export interface PasswordChecks {
  minLength: boolean;
  hasUppercase: boolean;
  hasLowercase: boolean;
  hasNumber: boolean;
}

export function evaluatePasswordStrength(password: string): PasswordChecks {
  return {
    minLength: password.length >= 8,
    hasUppercase: /[A-ZÀ-Ÿ]/.test(password),
    hasLowercase: /[a-zà-ÿ]/.test(password),
    hasNumber: /\d/.test(password),
  };
}

export function isPasswordStrong(password: string): boolean {
  const checks = evaluatePasswordStrength(password);
  return checks.minLength && checks.hasUppercase && checks.hasLowercase && checks.hasNumber;
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
}

export function calculateExactAge(birthDate: string): number | null {
  if (!birthDate || !/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) return null;
  const [year, month, day] = birthDate.split('-').map(Number);
  const dob = new Date(year, month - 1, day);
  if (
    Number.isNaN(dob.getTime()) ||
    dob.getFullYear() !== year ||
    dob.getMonth() !== month - 1 ||
    dob.getDate() !== day
  ) {
    return null;
  }

  const today = new Date();
  if (dob > today) return -1;

  let age = today.getFullYear() - year;
  const monthDiff = today.getMonth() - (month - 1);
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < day)) {
    age -= 1;
  }
  return age;
}

export function getMaxAdultBirthDate(): string {
  const today = new Date();
  const year = today.getFullYear() - 18;
  const month = String(today.getMonth() + 1).padStart(2, '0');
  const day = String(today.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function validateBirthDate18Plus(birthDate: string): string | null {
  const age = calculateExactAge(birthDate);
  if (age === null) {
    return 'Veuillez renseigner une date de naissance valide.';
  }
  if (age < 0) {
    return 'La date de naissance ne peut pas être dans le futur.';
  }
  if (age < 18) {
    return 'Accès refusé : Entre adultes est strictement réservé aux personnes âgées de 18 ans et plus.';
  }
  if (age > 120) {
    return 'Veuillez vérifier votre année de naissance.';
  }
  return null;
}

export function validateFirstName(firstName: string): string | null {
  const cleaned = firstName.trim();
  if (cleaned.length < 2) {
    return 'Le prénom doit contenir au moins 2 caractères.';
  }
  if (cleaned.length > 50) {
    return 'Le prénom ne peut pas dépasser 50 caractères.';
  }
  return null;
}

export function validateRegistrationInput(input: {
  firstName: string;
  email: string;
  password: string;
  confirmPassword: string;
  birthDate: string;
  acceptedCharter: boolean;
}): string | null {
  const nameErr = validateFirstName(input.firstName);
  if (nameErr) return nameErr;

  if (!isValidEmail(input.email)) {
    return 'Veuillez saisir une adresse e-mail valide.';
  }

  if (!isPasswordStrong(input.password)) {
    return 'Le mot de passe doit contenir au moins 8 caractères, une majuscule, une minuscule et un chiffre.';
  }

  if (input.password !== input.confirmPassword) {
    return 'La confirmation ne correspond pas au mot de passe saisi.';
  }

  const ageErr = validateBirthDate18Plus(input.birthDate);
  if (ageErr) return ageErr;

  if (!input.acceptedCharter) {
    return 'Veuillez confirmer que vous avez 18 ans ou plus et accepter la charte de respect.';
  }

  return null;
}

export function translateAuthError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes('invalid login credentials')) {
    return 'Adresse e-mail ou mot de passe incorrect.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Votre adresse e-mail n’est pas encore confirmée. Vérifiez votre boîte de réception.';
  }
  if (lower.includes('already registered') || lower.includes('user already exists')) {
    return 'Un compte existe déjà avec cette adresse e-mail. Essayez de vous connecter.';
  }
  if (lower.includes('password should be at least')) {
    return 'Le mot de passe ne respecte pas les critères de sécurité requis (8 caractères minimum).';
  }
  if (lower.includes('rate limit') || lower.includes('too many requests')) {
    return 'Trop de tentatives en peu de temps. Patientez quelques instants avant de réessayer.';
  }
  if (lower.includes('same password')) {
    return 'Le nouveau mot de passe doit être différent de l’ancien.';
  }
  return message;
}
