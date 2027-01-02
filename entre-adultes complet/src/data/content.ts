import type {
  AdvantageItem,
  EncounterCategory,
  EncounterType,
  LegalDocKey,
  LegalDocument,
  MemberPreview,
  ProcessStep,
} from '../types';
import heroEveningsImage from '../assets/images/hero_evenings_connection_1798453837300.jpg';
import rencontreAmoureuseImage from '../assets/images/rencontre_amoureuse_1798453836790.jpg';
import rencontreAmicaleImage from '../assets/images/rencontre_amicale_1798453836108.jpg';
import rencontreAutresImage from '../assets/images/rencontre_autres_1798453836669.jpg';

export const HERO_MEDIA = {
  imageUrl: heroEveningsImage,
  imageAlt:
    'Deux adultes souriant chaleureusement autour d’un verre sur une terrasse parisienne au crépuscule',
};

export const ENCOUNTER_LABELS: Record<EncounterType, string> = {
  amical: 'Amicale',
  amoureux: 'Amoureuse',
  autre: 'Autre',
};

export const ENCOUNTER_CATEGORIES: EncounterCategory[] = [
  {
    id: 'amoureux',
    index: '01',
    title: 'Rencontres amoureuses',
    kicker: 'Des liens sincères',
    description:
      'Pour celles et ceux qui souhaitent prendre le temps de découvrir quelqu’un, partager des valeurs communes et construire une relation authentique, loin de la précipitation.',
    highlights: ['Échanges approfondis', 'Intentions annoncées clairement', 'Respect de votre rythme'],
    imageUrl: rencontreAmoureuseImage,
    imageAlt: 'Un couple souriant et complice attablé dans un bistro éclairé à la bougie en soirée',
    ctaLabel: 'Explorer les rencontres amoureuses',
  },
  {
    id: 'amical',
    index: '02',
    title: 'Rencontres amicales',
    kicker: 'Élargir son cercle',
    description:
      'Nouveau dans une ville ou simplement envie de partager une exposition, un concert ou un verre après le travail ? Retrouvez des adultes curieux qui partagent vos centres d’intérêt.',
    highlights: ['Sorties et loisirs', 'Affinités culturelles', 'Ambiance détendue'],
    imageUrl: rencontreAmicaleImage,
    imageAlt: 'Quatre amis riant ensemble autour d’une table en bois dans un bar à vin chaleureux',
    ctaLabel: 'Explorer les rencontres amicales',
  },
  {
    id: 'autre',
    index: '03',
    title: 'Autres rencontres',
    kicker: 'En toute liberté',
    description:
      'Parce que chaque étape de vie a ses propres envies : complicité légère, discussions nocturnes, rencontres ouvertes ou expériences consenties dans un cadre discret et bienveillant.',
    highlights: ['Discrétion garantie', 'Dialogue clair et consenti', 'Aucune étiquette imposée'],
    imageUrl: rencontreAutresImage,
    imageAlt: 'Adultes échangeant avec élégance lors d’une soirée culturelle dans une galerie lumineuse',
    ctaLabel: 'Explorer les autres rencontres',
  },
];

export const ADVANTAGES: AdvantageItem[] = [
  {
    index: '01.',
    title: 'Un espace strictement réservé aux majeurs',
    description:
      'Chaque membre confirme sa majorité dès l’inscription. L’application est pensée exclusivement pour des adultes responsables, dans une ambiance sereine et respectueuse.',
  },
  {
    index: '02.',
    title: 'Votre vie privée reste sous votre contrôle',
    description:
      'Choisissez ce que vous partagez et avec qui. Vos coordonnées restent invisibles, vos échanges sont privés et vous pouvez ajuster la visibilité de votre profil à tout moment.',
  },
  {
    index: '03.',
    title: 'Toutes les envies accueillies sans jugement',
    description:
      'Rencontre amicale, histoire amoureuse ou complicité différente : annoncez simplement vos intentions pour croiser des personnes qui recherchent la même dynamique.',
  },
  {
    index: '04.',
    title: 'Une expérience fluide, conçue pour l’essentiel',
    description:
      'Pas de mécaniques fatigantes ni d’interfaces surchargées. Naviguez aisément sur téléphone comme sur ordinateur pour initier des conversations de qualité.',
  },
];

export const COMMITMENT_METRICS = [
  { value: '18+', label: 'Âge minimum requis' },
  { value: '0 €', label: 'Inscription et création de profil' },
  { value: '3', label: 'Types de rencontres clarifiés' },
  { value: '100 %', label: 'Contrôle sur votre confidentialité' },
];

export const PROCESS_STEPS: ProcessStep[] = [
  {
    number: '1',
    title: 'Créez votre compte gratuitement',
    description:
      'Quelques informations essentielles suffisent pour rejoindre la communauté et confirmer votre majorité en moins d’une minute.',
  },
  {
    number: '2',
    title: 'Façonnez un profil à votre image',
    description:
      'Ajoutez vos photos, votre ville, une courte présentation et indiquez si vous êtes ici pour de l’amitié, de l’amour ou autre.',
  },
  {
    number: '3',
    title: 'Découvrez et échangez en privé',
    description:
      'Filtrez les membres selon vos affinités et démarrez une conversation privée dans un cadre apaisé et respectueux.',
  },
];

export const TRUST_PILLARS = [
  {
    title: 'Consentement et courtoisie',
    description:
      'Le respect mutuel guide chaque échange. Tout comportement déplacé ou non consenti peut être signalé immédiatement.',
  },
  {
    title: 'Modération attentive',
    description:
      'Les profils suspects, faux comptes et contenus contraires à notre charte sont traités rapidement pour préserver la confiance.',
  },
  {
    title: 'Conformité européenne',
    description:
      'Vos données personnelles sont traitées dans le respect du RGPD, sans revente à des tiers ni exposition publicitaire intrusive.',
  },
];

export const INITIAL_MEMBER_PREVIEWS: MemberPreview[] = [
  {
    id: 'mem-camille',
    firstName: 'Camille',
    age: 32,
    city: 'Lyon',
    bio: 'Architecte d’intérieur, passionnée de cinéma d’auteur, de dîners improvisés et de balades nocturnes le long des quais.',
    encounterTypes: ['amoureux', 'amical'],
    interests: ['Cinéma', 'Architecture', 'Gastronomie'],
    initials: 'CL',
    accentTone: 'violet',
    availability: 'Active cette semaine',
  },
  {
    id: 'mem-thomas',
    firstName: 'Thomas',
    age: 36,
    city: 'Paris',
    bio: 'Récemment installé dans le quartier du Canal. Curieux de découvrir des adresses confidentielles, concerts acoustiques et nouvelles complicités.',
    encounterTypes: ['amical', 'autre'],
    interests: ['Musique live', 'Expositions', 'Voyages'],
    initials: 'TP',
    accentTone: 'blue',
    availability: 'Actif aujourd’hui',
  },
  {
    id: 'mem-sarah',
    firstName: 'Sarah',
    age: 29,
    city: 'Bordeaux',
    bio: 'J’aime les discussions sincères qui durent jusqu’à minuit, le vin nature et les rencontres guidées par le naturel.',
    encounterTypes: ['amoureux'],
    interests: ['Littérature', 'Œnologie', 'Randonnée'],
    initials: 'SB',
    accentTone: 'plum',
    availability: 'Active récemment',
  },
  {
    id: 'mem-julien',
    firstName: 'Julien',
    age: 41,
    city: 'Toulouse',
    bio: 'Photographe indépendant à la recherche de rencontres détendues, ouvertes et respectueuses, sans prise de tête.',
    encounterTypes: ['autre', 'amical'],
    interests: ['Photographie', 'Café', 'Design'],
    initials: 'JT',
    accentTone: 'indigo',
    availability: 'Actif cette semaine',
  },
  {
    id: 'mem-claire',
    firstName: 'Claire',
    age: 34,
    city: 'Nantes',
    bio: 'Entre cours de voile et soirées jeux de société, j’apprécie les personnes attentives, drôles et transparentes sur leurs envies.',
    encounterTypes: ['amical', 'amoureux'],
    interests: ['Voile', 'Cuisine', 'Théâtre'],
    initials: 'CN',
    accentTone: 'blue',
    availability: 'Active aujourd’hui',
  },
  {
    id: 'mem-antoine',
    firstName: 'Antoine',
    age: 38,
    city: 'Lille',
    bio: 'Amateur d’art contemporain et de belles conversations. Ouvert à la surprise, que ce soit pour une belle amitié ou davantage.',
    encounterTypes: ['autre', 'amoureux'],
    interests: ['Art', 'Cyclisme', 'Jazz'],
    initials: 'AL',
    accentTone: 'violet',
    availability: 'Actif cette semaine',
  },
];

export const LEGAL_DOCUMENTS: Record<LegalDocKey, LegalDocument> = {
  mentions: {
    key: 'mentions',
    title: 'Mentions légales',
    updatedAt: 'Dernière mise à jour : décembre 2026 · Droit français (LCEN)',
    sections: [
      {
        heading: '1. Éditeur du service',
        paragraphs: [
          'Le site et l’application web « Entre adultes » constituent une plateforme de mise en relation réservée exclusivement aux personnes majeures âgées de 18 ans et plus.',
          'Éditeur : Entre adultes (à compléter avant mise en ligne publique : raison sociale ou nom et prénom, forme juridique, adresse postale en France, numéro SIRET / RCS le cas échéant, directeur de la publication).',
          'Contact administratif : contact@entreadultes.fr · Point de contact modération et sécurité : moderation@entreadultes.fr.',
        ],
      },
      {
        heading: '2. Hébergement et prestataires techniques',
        paragraphs: [
          'L’application est hébergée sur une infrastructure cloud sécurisée répondant aux standards européens de disponibilité, de cloisonnement et de chiffrement TLS. Les coordonnées exactes de l’hébergeur (dénomination sociale, adresse et téléphone) doivent être renseignées lors du déploiement définitif en production.',
          'La gestion des comptes, profils, fichiers et messageries repose sur Supabase. Les paiements d’abonnements récurrents sont opérés par Stripe, sans stockage de coordonnées bancaires sur nos serveurs.',
        ],
      },
      {
        heading: '3. Accès strictement réservé aux majeurs (18+)',
        paragraphs: [
          'L’inscription et l’accès aux fonctionnalités communautaires sont strictement interdits aux mineurs de moins de 18 ans. Tout compte dont la minorité est suspectée ou signalée est suspendu par mesure de précaution.',
        ],
      },
      {
        heading: '4. Propriété intellectuelle',
        paragraphs: [
          'L’ensemble des éléments graphiques, logotypes, textes, codes sources et interfaces composant « Entre adultes » est protégé par le Code de la propriété intellectuelle. Toute reproduction ou extraction non autorisée est interdite.',
        ],
      },
      {
        heading: '5. Signalement de contenu illicite',
        paragraphs: [
          'Conformément à la loi pour la confiance dans l’économie numérique (LCEN) et au règlement européen sur les services numériques (DSA), tout utilisateur peut signaler immédiatement un profil, une photo ou un message inapproprié depuis l’application ou par e-mail à moderation@entreadultes.fr.',
        ],
      },
    ],
  },
  confidentialite: {
    key: 'confidentialite',
    title: 'Politique de confidentialité',
    updatedAt: 'Dernière mise à jour : décembre 2026 · Conforme au RGPD (UE 2016/679)',
    sections: [
      {
        heading: '1. Responsable de traitement et données collectées',
        paragraphs: [
          'Le responsable du traitement est l’éditeur d’Entre adultes (délégué / contact confidentialité : privacy@entreadultes.fr).',
          'Nous appliquons le principe de minimisation : prénom ou pseudonyme, adresse e-mail, date de naissance (strictement utilisée pour vérifier la majorité 18+ et calculer l’âge affiché), ville optionnelle, présentation, centres d’intérêt, photos volontairement ajoutées et préférences de confidentialité.',
          'Votre adresse e-mail et votre date de naissance exacte ne sont jamais affichées aux autres membres.',
        ],
      },
      {
        heading: '2. Bases légales et finalités',
        paragraphs: [
          'Exécution du contrat (art. 6.1.b RGPD) : création du compte, mise en relation, messagerie privée et gestion de l’abonnement.',
          'Obligation légale et intérêt légitime (art. 6.1.c et f RGPD) : vérification de la majorité 18+, prévention de la fraude et du spam, modération des contenus et traitement des signalements.',
        ],
      },
      {
        heading: '3. Sécurité et cloisonnement des échanges',
        paragraphs: [
          'Les conversations privées sont protégées par des règles d’accès au niveau des lignes (Supabase RLS) : seuls les deux participants peuvent consulter leurs messages. Les photos de profil sont hébergées dans un espace privé accessible par liens signés temporaires.',
          'Les mots de passe sont chiffrés et ne sont jamais lisibles en clair.',
        ],
      },
      {
        heading: '4. Durées de conservation',
        paragraphs: [
          'Données de profil et messages : conservés tant que le compte est actif, puis effacés définitivement dès la suppression du compte par le membre.',
          'Signalements de modération : conservés le temps strictement nécessaire à l’instruction et au respect des obligations légales applicables en France.',
        ],
      },
      {
        heading: '5. Vos droits RGPD et réclamation CNIL',
        paragraphs: [
          'Vous disposez d’un droit d’accès, de rectification, de portabilité (export JSON disponible depuis votre onglet Sécurité), de limitation, d’opposition et d’effacement définitif de votre compte.',
          'Pour exercer vos droits : privacy@entreadultes.fr (réponse sous 30 jours maximum). Si vous estimez après nous avoir contactés que vos droits ne sont pas respectés, vous pouvez adresser une réclamation à la CNIL (www.cnil.fr).',
        ],
      },
      {
        heading: '6. Cookies et stockage local',
        paragraphs: [
          'Entre adultes n’utilise aucun cookie publicitaire ni traceur tiers de profilage. Seuls les éléments strictement nécessaires au maintien de votre session, de vos réglages de confidentialité et de la sécurité anti-spam sont enregistrés.',
        ],
      },
    ],
  },
  cgu: {
    key: 'cgu',
    title: 'Conditions générales d’utilisation',
    updatedAt: 'Dernière mise à jour : décembre 2026 · Droit français',
    sections: [
      {
        heading: '1. Objet et acceptation',
        paragraphs: [
          'Les présentes Conditions générales d’utilisation (CGU) encadrent l’accès et l’utilisation de la plateforme « Entre adultes », dédiée aux rencontres amicales, amoureuses ou autres entre personnes majeures consentantes.',
        ],
      },
      {
        heading: '2. Inscription et vérification d’âge (18+)',
        paragraphs: [
          'L’inscription est réservée aux personnes physiques âgées d’au moins 18 ans révolus. La date de naissance saisie fait l’objet d’une vérification automatique côté navigateur et côté base de données.',
          'Fournir une fausse date de naissance ou créer plusieurs comptes frauduleux entraîne la suspension immédiate du compte.',
        ],
      },
      {
        heading: '3. Règles de conduite, photos et lutte contre le spam',
        paragraphs: [
          'Sont strictement interdits : les contenus illicites, haineux, violents ou impliquant des mineurs ; l’usurpation d’identité ; la sollicitation commerciale, financière ou tarifée ; l’envoi de liens d’hameçonnage et le harcèlement.',
          'Les photos publiées doivent respecter la loi française et le droit à l’image. Les fichiers ajoutés font l’objet d’un contrôle technique automatique et peuvent être soumis à une revue de modération.',
        ],
      },
      {
        heading: '4. Signalement, blocage et mesures de modération',
        paragraphs: [
          'Chaque membre peut bloquer un utilisateur indésirable et signaler de façon confidentielle un profil ou un message privé.',
          'En cas de violation des présentes CGU, l’équipe de modération peut retirer le contenu concerné, restreindre la messagerie ou suspendre définitivement le compte, avec possibilité de contestation via moderation@entreadultes.fr.',
        ],
      },
      {
        heading: '5. Offre Gratuite et abonnement Premium',
        paragraphs: [
          'L’accès de base est gratuit (profil, 1 photo, découverte, 10 messages / 24 h). L’offre Premium est proposée en abonnement mensuel ou annuel via Stripe et n’est activée qu’après confirmation vérifiée du paiement.',
          'La résiliation prend effet à l’échéance de la période en cours. Les droits de consommation applicables en France (y compris les règles relatives au droit de rétractation des contenus numériques) sont respectés.',
        ],
      },
      {
        heading: '6. Suppression du compte et droit applicable',
        paragraphs: [
          'Vous pouvez supprimer définitivement votre compte à tout moment depuis l’onglet Mon profil. Les présentes CGU sont soumises au droit français ; tout litige relève des juridictions françaises compétentes.',
        ],
      },
    ],
  },
  charte: {
    key: 'charte',
    title: 'Charte de respect et de consentement (18+)',
    updatedAt: 'Dernière mise à jour : décembre 2026',
    sections: [
      {
        heading: '1. Bienveillance et respect du consentement',
        paragraphs: [
          'Chaque adulte mérite d’être accueilli avec courtoisie, quelle que soit la rencontre recherchée. Un refus, une hésitation ou un silence doit toujours être respecté sans insistance.',
        ],
      },
      {
        heading: '2. Tolérance zéro envers les mineurs et les faux comptes',
        paragraphs: [
          'Tout doute sérieux concernant l’âge d’un membre doit être immédiatement signalé via le motif « Doute sur la majorité ». Les profils usurpés, bots et arnaques sentimentales sont bannis.',
        ],
      },
      {
        heading: '3. Discrétion et protection de la vie privée d’autrui',
        paragraphs: [
          'Il est strictement interdit de diffuser les photos, messages privés ou coordonnées personnelles d’un autre membre hors de la plateforme sans son accord explicite.',
        ],
      },
    ],
  },
  contact: {
    key: 'contact',
    title: 'Nous contacter',
    updatedAt: 'Réponse habituelle sous 48 heures ouvrées',
    sections: [
      {
        heading: 'Assistance et questions générales',
        paragraphs: [
          'Pour toute question relative à votre compte ou au fonctionnement de la plateforme : contact@entreadultes.fr.',
        ],
      },
      {
        heading: 'Modération, sécurité et signalements (DSA / LCEN)',
        paragraphs: [
          'Pour signaler un comportement déplacé, un faux compte ou un contenu illicite : moderation@entreadultes.fr.',
        ],
      },
      {
        heading: 'Protection des données personnelles (RGPD)',
        paragraphs: [
          'Pour exercer vos droits d’accès, de rectification, de portabilité ou d’effacement : privacy@entreadultes.fr.',
        ],
      },
    ],
  },
};
