import fs from 'node:fs';
import path from 'node:path';
import { all, get, run, UPLOAD_DIR } from './db.js';
import { hashPassword, nowIso } from './auth.js';

const SEED_MEMBERS = [
  {
    name: 'Camille',
    gender: 'femme',
    birth: '1992-04-18',
    city: 'Lyon',
    looking_for: 'homme',
    relation: 'amoureuse',
    prefs: ['Culture', 'Cuisine', 'Voyages'],
    bio: "Architecte d'intérieur, je collectionne les expositions et les bons restaurants. Je cherche une belle histoire, sans pression ni faux-semblants.",
    hue: 336,
    premium: 1,
  },
  {
    name: 'Julien',
    gender: 'homme',
    birth: '1989-11-02',
    city: 'Bordeaux',
    looking_for: 'femme',
    relation: 'amoureuse',
    prefs: ['Sport', 'Voyages', 'Musique'],
    bio: 'Prof de mathématiques le jour, guitariste amateur le soir. Je cours le long des quais et je sais cuisiner pour deux.',
    hue: 214,
    premium: 1,
  },
  {
    name: 'Inès',
    gender: 'femme',
    birth: '1996-07-25',
    city: 'Toulouse',
    looking_for: 'tous',
    relation: 'rencontre',
    prefs: ['Sorties', 'Musique', 'Jeux'],
    bio: "Infirmière de nuit, fan de concerts et de jeux de société. Bonne conversation requise, humour apprécié.",
    hue: 288,
    premium: 0,
  },
  {
    name: 'Thomas',
    gender: 'homme',
    birth: '1985-02-14',
    city: 'Nantes',
    looking_for: 'femme',
    relation: 'serieuse',
    prefs: ['Cuisine', 'Nature', 'Animaux'],
    bio: "Chef de projet, papa attentionné de mon temps libre. Je marche en bord de Loire et je fais le pain le dimanche.",
    hue: 152,
    premium: 0,
  },
  {
    name: 'Sofia',
    gender: 'femme',
    birth: '1990-09-30',
    city: 'Paris',
    looking_for: 'homme',
    relation: 'amoureuse',
    prefs: ['Culture', 'Voyages', 'Bien-être'],
    bio: "Journaliste culture, 1m68 d'enthousiasme. J'aime les librairies, les trains et les gens qui parlent vrai.",
    hue: 24,
    premium: 1,
  },
  {
    name: 'Nadia',
    gender: 'femme',
    birth: '1994-12-05',
    city: 'Marseille',
    looking_for: 'femme',
    relation: 'amoureuse',
    prefs: ['Sorties', 'Nature', 'Animaux'],
    bio: "Photographe, je vis entre le Vieux-Port et les calanques. Je cherche quelqu'un pour partager le lever du soleil.",
    hue: 190,
    premium: 0,
  },
  {
    name: 'Mehdi',
    gender: 'homme',
    birth: '1991-06-21',
    city: 'Lille',
    looking_for: 'femme',
    relation: 'rencontre',
    prefs: ['Sport', 'Jeux', 'Sorties'],
    bio: "Développeur, basketteur du mercredi. Je ris facilement et je déteste les conversations trop sérieuses dès le premier verre.",
    hue: 264,
    premium: 0,
  },
  {
    name: 'Élise',
    gender: 'femme',
    birth: '1987-03-09',
    city: 'Strasbourg',
    looking_for: 'homme',
    relation: 'serieuse',
    prefs: ['Cuisine', 'Culture', 'Voyages'],
    bio: "Professeure de lettres, l'amour des mots et des bonnes tables. Je cherche une relation sincère et complice.",
    hue: 320,
    premium: 0,
  },
  {
    name: 'Alex',
    gender: 'autre',
    birth: '1993-08-17',
    city: 'Rennes',
    looking_for: 'tous',
    relation: 'amitie',
    prefs: ['Musique', 'Jeux', 'Bien-être'],
    bio: "Graphiste non-binaire, amateur de synthés et de randonnées douces. Ouvert à tout type de rencontre, échange respectueux d'abord.",
    hue: 220,
    premium: 1,
  },
  {
    name: 'Marion',
    gender: 'femme',
    birth: '1998-01-27',
    city: 'Montpellier',
    looking_for: 'homme',
    relation: 'aventure',
    prefs: ['Sorties', 'Sport', 'Nature'],
    bio: "Étudiante en kinésithérapie, je grimpe dès que le soleil pointe. Franche et légère, j'aime les rencontres sans plan quinquennal.",
    hue: 44,
    premium: 0,
  },
  {
    name: 'Antoine',
    gender: 'homme',
    birth: '1983-05-11',
    city: 'Lyon',
    looking_for: 'femme',
    relation: 'serieuse',
    prefs: ['Voyages', 'Culture', 'Cuisine'],
    bio: "Médecin généraliste, passionné d'œnologie et de randonnée. Deux grands enfants, une vie rangée et l'envie de la partager.",
    hue: 12,
    premium: 0,
  },
  {
    name: 'Leïla',
    gender: 'femme',
    birth: '1995-10-08',
    city: 'Paris',
    looking_for: 'tous',
    relation: 'rencontre',
    prefs: ['Musique', 'Sorties', 'Culture'],
    bio: "Chargée de production dans le spectacle vivant. Je connais tous les petits théâtres de la capitale, à toi de me montrer les bons bars.",
    hue: 300,
    premium: 0,
  },
  {
    name: 'Yann',
    gender: 'homme',
    birth: '1990-02-28',
    city: 'Bordeaux',
    looking_for: 'femme',
    relation: 'amoureuse',
    prefs: ['Sport', 'Nature', 'Animaux'],
    bio: "Océan, chien et planche de surf. Je travaille dans l'écoconstruction et je crois aux histoires qui durent.",
    hue: 172,
    premium: 0,
  },
  {
    name: 'Clara',
    gender: 'femme',
    birth: '1989-08-06',
    city: 'Nantes',
    looking_for: 'homme',
    relation: 'amoureuse',
    prefs: ['Bien-être', 'Voyages', 'Cuisine'],
    bio: "Professeure de yoga et ancienne juriste. Calme, drôle, et très claire sur ce que je veux : de la tendresse et de la curiosité.",
    hue: 130,
    premium: 1,
  },
];

function avatarSvg(initials, hue) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 750" role="img" aria-label="Portrait illustré">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="hsl(${hue}, 42%, 34%)"/>
      <stop offset="100%" stop-color="hsl(${(hue + 38) % 360}, 55%, 15%)"/>
    </linearGradient>
    <radialGradient id="halo" cx="50%" cy="30%" r="70%">
      <stop offset="0%" stop-color="rgba(255,214,170,0.30)"/>
      <stop offset="100%" stop-color="rgba(255,214,170,0)"/>
    </radialGradient>
  </defs>
  <rect width="600" height="750" fill="url(#g)"/>
  <rect width="600" height="750" fill="url(#halo)"/>
  <circle cx="300" cy="320" r="150" fill="rgba(255,255,255,0.07)"/>
  <text x="300" y="372" font-family="Georgia, 'Times New Roman', serif" font-size="136" fill="rgba(255,255,255,0.88)" text-anchor="middle">${initials}</text>
  <rect x="0" y="690" width="600" height="60" fill="rgba(0,0,0,0.18)"/>
</svg>`;
}

function initialsOf(name) {
  return name
    .split(/\s+/)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

/** Crée des profils de démonstration la première fois (mots de passe inconnus → non connectables). */
export function seedIfEmpty() {
  const row = get('SELECT COUNT(*) AS n FROM users');
  if (row && Number(row.n) > 0) return { seeded: 0 };
  let created = 0;
  SEED_MEMBERS.forEach((member, index) => {
    const email = `membre${index + 1}@demo.entre-adultes.local`;
    const secret = `${hashPassword(`demo-${Math.random().toString(36).slice(2)}-${Date.now()}`)}`;
    const createdAt = new Date(Date.now() - (index + 2) * 36e5 * 7).toISOString();
    const lastActive = new Date(Date.now() - (index + 1) * 36e5 * 2.3).toISOString();
    const res = run(
      `INSERT INTO users (email, password_hash, display_name, birth_date, gender, looking_for, city, bio, relation_type, prefs, premium_until, last_active, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        email,
        secret,
        member.name,
        member.birth,
        member.gender,
        member.looking_for,
        member.city,
        member.bio,
        member.relation,
        JSON.stringify(member.prefs),
        member.premium ? new Date(Date.now() + 20 * 86400_000).toISOString() : null,
        lastActive,
        createdAt,
      ],
    );
    const filename = `seed-${index + 1}.svg`;
    fs.writeFileSync(path.join(UPLOAD_DIR, filename), avatarSvg(initialsOf(member.name), member.hue), 'utf8');
    run('INSERT INTO photos (user_id, filename, mime, position, created_at) VALUES (?, ?, ?, ?, ?)', [
      res.id,
      filename,
      'image/svg+xml',
      0,
      createdAt,
    ]);
    created += 1;
  });
  return { seeded: created };
}

export function uploaderCount() {
  return all('SELECT id FROM users LIMIT 1').length;
}
