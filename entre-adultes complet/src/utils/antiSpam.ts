/**
 * Protection anti-spam et anti-abus côté interface.
 * Ces contrôles complètent les politiques RLS et déclencheurs SQL Supabase
 * sans jamais remplacer la validation côté serveur.
 */

interface RateLimitBucket {
  timestamps: number[];
}

const buckets = new Map<string, RateLimitBucket>();
const recentMessageFingerprints = new Map<string, { fingerprint: string; sentAt: number }[]>();

export interface RateLimitRule {
  maxAttempts: number;
  windowMs: number;
  cooldownLabel: string;
}

export const RATE_LIMIT_RULES: Record<
  'register' | 'login' | 'reset' | 'report' | 'message',
  RateLimitRule
> = {
  register: {
    maxAttempts: 4,
    windowMs: 10 * 60 * 1000,
    cooldownLabel: 'quelques minutes',
  },
  login: {
    maxAttempts: 6,
    windowMs: 5 * 60 * 1000,
    cooldownLabel: 'quelques minutes',
  },
  reset: {
    maxAttempts: 3,
    windowMs: 10 * 60 * 1000,
    cooldownLabel: '10 minutes',
  },
  report: {
    maxAttempts: 10,
    windowMs: 60 * 60 * 1000,
    cooldownLabel: 'quelques instants',
  },
  message: {
    maxAttempts: 10,
    windowMs: 60 * 1000,
    cooldownLabel: 'une minute',
  },
};

export function checkAndRecordRateLimit(
  action: keyof typeof RATE_LIMIT_RULES,
  scope = 'global'
): string | null {
  const rule = RATE_LIMIT_RULES[action];
  const key = `${action}:${scope}`;
  const now = Date.now();
  const bucket = buckets.get(key) ?? { timestamps: [] };
  const recent = bucket.timestamps.filter((ts) => now - ts < rule.windowMs);

  if (recent.length >= rule.maxAttempts) {
    buckets.set(key, { timestamps: recent });
    return `Trop de tentatives rapprochées. Par mesure de sécurité anti-spam, patientez ${rule.cooldownLabel} avant de réessayer.`;
  }

  recent.push(now);
  buckets.set(key, { timestamps: recent });
  return null;
}

export function isHoneypotTriggered(value: string): boolean {
  return value.trim().length > 0;
}

export function checkDuplicateMessageSpam(userId: string, content: string): string | null {
  const normalized = content
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
  if (normalized.length < 8) return null;

  const now = Date.now();
  const windowMs = 2 * 60 * 1000;
  const list = (recentMessageFingerprints.get(userId) ?? []).filter(
    (entry) => now - entry.sentAt < windowMs
  );

  const duplicateCount = list.filter((entry) => entry.fingerprint === normalized).length;
  if (duplicateCount >= 2) {
    recentMessageFingerprints.set(userId, list);
    return 'Ce message identique a déjà été envoyé plusieurs fois. Merci d’éviter les envois répétitifs.';
  }

  list.push({ fingerprint: normalized, sentAt: now });
  recentMessageFingerprints.set(userId, list);
  return null;
}
