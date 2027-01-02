import { ALLOWED_IMAGE_MIME_TYPES, MAX_PHOTO_BYTES } from './profile';

export interface ContentModerationResult {
  allowed: boolean;
  flagged: boolean;
  reason?: string;
}

const PROHIBITED_PATTERNS: { pattern: RegExp; message: string }[] = [
  {
    pattern: /\b(bitcoin|crypto|investissement\s+garanti|gains?\s+rapides?|argent\s+facile|western\s+union|mandat\s+cash)\b/i,
    message:
      'Ce contenu évoque une sollicitation financière ou promotionnelle interdite sur Entre adultes.',
  },
  {
    pattern: /\b(onlyfans|mym\.fans|escort|tarif\s+horaire|prestation\s+payante)\b/i,
    message:
      'La sollicitation commerciale ou tarifée est interdite afin de préserver un espace authentique.',
  },
  {
    pattern: /(https?:\/\/|www\.)\S+/i,
    message:
      'Par mesure de sécurité contre l’hameçonnage et le spam, les liens externes ne sont pas autorisés dans les bios ou premiers échanges.',
  },
];

const CONTACT_HARVESTING_PATTERN =
  /(\+?\d[\d\s.\-]{7,}\d)|(@[a-z0-9._]{3,})|\b(whatsapp|telegram|snapchat|signal|insta(gram)?)\b/i;

const EXCESSIVE_REPETITION_PATTERN = /(.)\1{9,}/;

/**
 * Contrôle déterministe des textes (bio, prénom, message) contre le spam,
 * l'hameçonnage et les contenus non conformes à la charte 18+.
 */
export function moderateTextContent(
  text: string,
  context: 'profile' | 'message' | 'name'
): ContentModerationResult {
  const trimmed = text.trim();
  if (!trimmed) return { allowed: true, flagged: false };

  if (EXCESSIVE_REPETITION_PATTERN.test(trimmed)) {
    return {
      allowed: false,
      flagged: true,
      reason: 'Veuillez éviter les répétitions excessives de caractères.',
    };
  }

  for (const rule of PROHIBITED_PATTERNS) {
    if (rule.pattern.test(trimmed)) {
      return {
        allowed: false,
        flagged: true,
        reason: rule.message,
      };
    }
  }

  if (context === 'profile' || context === 'name') {
    if (CONTACT_HARVESTING_PATTERN.test(trimmed)) {
      return {
        allowed: false,
        flagged: true,
        reason:
          'Pour votre sécurité et votre vie privée, ne publiez pas de numéro de téléphone, d’identifiant externe ou de réseau social sur votre profil public.',
      };
    }
  }

  return { allowed: true, flagged: false };
}

/**
 * Vérifie la signature binaire réelle (magic bytes) d'un fichier image
 * afin de bloquer les fichiers renommés ou non conformes.
 */
async function hasValidImageSignature(file: File): Promise<boolean> {
  try {
    const buffer = await file.slice(0, 16).arrayBuffer();
    const bytes = new Uint8Array(buffer);
    if (bytes.length < 4) return false;

    // JPEG: FF D8 FF
    const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    // PNG: 89 50 4E 47 0D 0A 1A 0A
    const isPng =
      bytes.length >= 8 &&
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a;
    // GIF: 47 49 46 38
    const isGif =
      bytes[0] === 0x47 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x38;
    // WebP: RIFF....WEBP
    const isWebp =
      bytes.length >= 12 &&
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50;

    return isJpeg || isPng || isGif || isWebp;
  } catch {
    return false;
  }
}

function readImageDimensions(file: File): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const dims = { width: img.naturalWidth, height: img.naturalHeight };
      URL.revokeObjectURL(objectUrl);
      resolve(dims);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(null);
    };
    img.src = objectUrl;
  });
}

export async function validateAndModeratePhotoFile(file: File): Promise<string | null> {
  if (!ALLOWED_IMAGE_MIME_TYPES.includes(file.type as (typeof ALLOWED_IMAGE_MIME_TYPES)[number])) {
    return 'Format non pris en charge. Utilisez uniquement JPG, PNG, WebP ou GIF.';
  }
  if (file.size === 0 || file.size > MAX_PHOTO_BYTES) {
    return 'La photo doit faire entre 1 Ko et 2 Mo maximum.';
  }

  const validSignature = await hasValidImageSignature(file);
  if (!validSignature) {
    return 'Ce fichier ne semble pas être une image valide. Par sécurité, l’envoi a été refusé.';
  }

  const dims = await readImageDimensions(file);
  if (!dims || dims.width < 120 || dims.height < 120) {
    return 'L’image est illisible ou trop petite (minimum 120 × 120 pixels).';
  }
  if (dims.width > 6000 || dims.height > 6000) {
    return 'La résolution de l’image est excessive (maximum 6 000 × 6 000 pixels).';
  }

  return null;
}

export const REPORT_STATUS_LABELS: Record<
  'en_attente' | 'en_cours' | 'traite' | 'classe',
  string
> = {
  en_attente: 'En attente de revue',
  en_cours: 'En cours d’analyse',
  traite: 'Traité',
  classe: 'Classé sans suite',
};
