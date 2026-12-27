export const GENDERS = ['femme', 'homme', 'autre'];
export const LOOKING_FOR = ['femme', 'homme', 'autre', 'tous'];
export const RELATION_TYPES = ['rencontre', 'amoureuse', 'amitie', 'aventure'];
export const PREFS = [
  'Sorties',
  'Sport',
  'Voyages',
  'Culture',
  'Cuisine',
  'Nature',
  'Musique',
  'Animaux',
  'Bien-être',
  'Jeux',
];
export const REPORT_REASONS = [
  'Faux profil',
  'Harcèlement ou insultes',
  'Contenu inapproprié',
  'Spam ou publicité',
  'Personne mineure',
  'Autre',
];

export const MIN_AGE = 18;
export const MAX_AGE = 100;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;

export function cleanString(value, max = 500) {
  if (typeof value !== 'string') return '';
  return value.replace(/\u0000/g, '').trim().slice(0, max);
}

export function ageFromBirthDate(birthDatePad) {
  const date = new Date(`${birthDatePad}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return null;
  const now = new Date();
  let age = now.getUTCFullYear() - date.getUTCFullYear();
  const monthDiff = now.getUTCMonth() - date.getUTCMonth();
  if (monthDiff < 0 || (monthDiff === 0 && now.getUTCDate() < date.getUTCDate())) age -= 1;
  return age;
}

export function validateBirthDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return { ok: false, error: 'Date de naissance invalide (format attendu : AAAA-MM-JJ).' };
  }
  const age = ageFromBirthDate(value);
  if (age === null || age < 0 || age > 120) return { ok: false, error: 'Date de naissance invalide.' };
  if (age < MIN_AGE) {
    return { ok: false, error: 'Entre adultes est strictement réservé aux personnes de 18 ans et plus.' };
  }
  if (age > MAX_AGE) return { ok: false, error: 'Date de naissance invalide.' };
  return { ok: true, age };
}

export function validateRegistration(body) {
  const email = cleanString(body.email, 254).toLowerCase();
  const password = typeof body.password === 'string' ? body.password : '';
  const displayName = cleanString(body.display_name, 40);
  const city = cleanString(body.city, 60);
  const bio = cleanString(body.bio, 600);

  if (!EMAIL_RE.test(email)) return { ok: false, error: 'Adresse e-mail invalide.' };
  if (password.length < 8) return { ok: false, error: 'Le mot de passe doit contenir au moins 8 caractères.' };
  if (password.length > 128) return { ok: false, error: 'Mot de passe trop long (128 caractères maximum).' };
  if (!/[a-zA-Z]/.test(password) || !/\d/.test(password)) {
    return { ok: false, error: 'Le mot de passe doit contenir des lettres et des chiffres.' };
  }
  if (displayName.length < 2) return { ok: false, error: 'Indiquez un prénom ou un pseudo (2 caractères minimum).' };
  if (city.length < 2) return { ok: false, error: 'Indiquez votre ville.' };
  if (body.adult_confirmed !== true) {
    return { ok: false, error: 'Vous devez confirmer avoir 18 ans ou plus pour vous inscrire.' };
  }
  const birth = validateBirthDate(body.birth_date);
  if (!birth.ok) return birth;
  if (!GENDERS.includes(body.gender)) return { ok: false, error: 'Genre invalide.' };
  if (!LOOKING_FOR.includes(body.looking_for)) return { ok: false, error: 'Préférence de recherche invalide.' };
  const relation = RELATION_TYPES.includes(body.relation_type) ? body.relation_type : 'rencontre';
  const prefs = sanitizePrefs(body.prefs);

  return {
    ok: true,
    data: {
      email,
      password,
      display_name: displayName,
      birth_date: body.birth_date,
      age: birth.age,
      city,
      bio,
      gender: body.gender,
      looking_for: body.looking_for,
      relation_type: relation,
      prefs,
    },
  };
}

export function sanitizePrefs(value) {
  if (!Array.isArray(value)) return [];
  const unique = [];
  for (const item of value) {
    if (typeof item === 'string' && PREFS.includes(item) && !unique.includes(item)) unique.push(item);
  }
  return unique.slice(0, PREFS.length);
}

export function validateProfileUpdate(body) {
  const updates = {};
  if (body.display_name !== undefined) {
    const name = cleanString(body.display_name, 40);
    if (name.length < 2) return { ok: false, error: 'Indiquez un prénom ou un pseudo (2 caractères minimum).' };
    updates.display_name = name;
  }
  if (body.city !== undefined) {
    const city = cleanString(body.city, 60);
    if (city.length < 2) return { ok: false, error: 'Indiquez votre ville.' };
    updates.city = city;
  }
  if (body.bio !== undefined) updates.bio = cleanString(body.bio, 600);
  if (body.looking_for !== undefined) {
    if (!LOOKING_FOR.includes(body.looking_for)) return { ok: false, error: 'Préférence de recherche invalide.' };
    updates.looking_for = body.looking_for;
  }
  if (body.gender !== undefined) {
    if (!GENDERS.includes(body.gender)) return { ok: false, error: 'Genre invalide.' };
    updates.gender = body.gender;
  }
  if (body.relation_type !== undefined) {
    if (!RELATION_TYPES.includes(body.relation_type)) return { ok: false, error: 'Type de rencontre invalide.' };
    updates.relation_type = body.relation_type;
  }
  if (body.prefs !== undefined) updates.prefs = sanitizePrefs(body.prefs);
  if (Object.keys(updates).length === 0) return { ok: false, error: 'Aucune modification à enregistrer.' };
  return { ok: true, data: updates };
}
