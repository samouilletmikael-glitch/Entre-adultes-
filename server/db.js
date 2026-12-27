import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import initSqlJs from 'sql.js';

const require = createRequire(import.meta.url);
const SQL = await initSqlJs({
  locateFile: (file) => path.join(path.dirname(require.resolve('sql.js')), file),
});

export const DB_PATH = process.env.EA_DB_PATH || path.join(process.cwd(), 'data', 'entre-adultes.db');
export const UPLOAD_DIR = process.env.EA_UPLOAD_DIR || path.join(process.cwd(), 'data', 'uploads');
const IN_MEMORY = DB_PATH === ':memory:';

if (!IN_MEMORY) fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

export const db =
  !IN_MEMORY && fs.existsSync(DB_PATH)
    ? new SQL.Database(fs.readFileSync(DB_PATH))
    : new SQL.Database();

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  display_name TEXT NOT NULL,
  birth_date TEXT NOT NULL,
  gender TEXT NOT NULL,
  looking_for TEXT NOT NULL,
  city TEXT NOT NULL,
  bio TEXT NOT NULL DEFAULT '',
  relation_type TEXT NOT NULL DEFAULT 'rencontre',
  prefs TEXT NOT NULL DEFAULT '[]',
  premium_until TEXT,
  last_active TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS photos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  filename TEXT NOT NULL,
  mime TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS likes (
  from_id INTEGER NOT NULL,
  to_id INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(from_id, to_id)
);
CREATE TABLE IF NOT EXISTS matches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_a INTEGER NOT NULL,
  user_b INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(user_a, user_b)
);
CREATE TABLE IF NOT EXISTS conversations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_a INTEGER NOT NULL,
  user_b INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(user_a, user_b)
);
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  conversation_id INTEGER NOT NULL,
  sender_id INTEGER NOT NULL,
  body TEXT NOT NULL,
  read_at TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS favorites (
  user_id INTEGER NOT NULL,
  target_id INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(user_id, target_id)
);
CREATE TABLE IF NOT EXISTS blocks (
  blocker_id INTEGER NOT NULL,
  blocked_id INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(blocker_id, blocked_id)
);
CREATE TABLE IF NOT EXISTS reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  reporter_id INTEGER NOT NULL,
  target_id INTEGER NOT NULL,
  reason TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  type TEXT NOT NULL,
  actor_id INTEGER,
  body TEXT NOT NULL,
  link TEXT NOT NULL DEFAULT '',
  read_at TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS subscriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  plan TEXT NOT NULL,
  price_cents INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'EUR',
  status TEXT NOT NULL DEFAULT 'pending',
  payment_provider TEXT,
  provider_customer_id TEXT,
  provider_subscription_id TEXT,
  current_period_end TEXT,
  cancel_at_period_end INTEGER NOT NULL DEFAULT 0,
  started_at TEXT NOT NULL,
  ends_at TEXT NOT NULL,
  updated_at TEXT
);
CREATE TABLE IF NOT EXISTS stripe_events (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  processed_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS like_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  from_id INTEGER NOT NULL,
  to_id INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_like_log_from ON like_log(from_id, created_at);
CREATE TABLE IF NOT EXISTS boosts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  started_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_boosts_user ON boosts(user_id, expires_at);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_photos_user ON photos(user_id, position);
CREATE INDEX IF NOT EXISTS idx_messages_conv ON messages(conversation_id, id);
CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(user_id, id);
CREATE TABLE IF NOT EXISTS passes (
  from_id INTEGER NOT NULL,
  to_id INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(from_id, to_id)
);
CREATE INDEX IF NOT EXISTS idx_likes_to ON likes(to_id);
CREATE INDEX IF NOT EXISTS idx_matches_b ON matches(user_b);
CREATE INDEX IF NOT EXISTS idx_passes_from ON passes(from_id, created_at);
CREATE TABLE IF NOT EXISTS conversation_hides (
  user_id INTEGER NOT NULL,
  conversation_id INTEGER NOT NULL,
  hidden_at TEXT NOT NULL,
  PRIMARY KEY (user_id, conversation_id)
);
CREATE INDEX IF NOT EXISTS idx_hides_user ON conversation_hides(user_id);
`;

db.exec(SCHEMA);

/** Écrit la base sur disque de façon atomique (fichier temporaire + renommage). */
export function persist() {
  if (IN_MEMORY) return;
  const data = Buffer.from(db.export());
  const tmp = `${DB_PATH}.tmp`;
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, DB_PATH);
}
persist();

function normalize(params) {
  return params.map((value) => {
    if (value === undefined) return null;
    if (typeof value === 'boolean') return value ? 1 : 0;
    return value;
  });
}

export function all(sql, params = []) {
  const stmt = db.prepare(sql);
  try {
    stmt.bind(normalize(params));
    const rows = [];
    while (stmt.step()) rows.push(stmt.getAsObject());
    return rows;
  } finally {
    stmt.free();
  }
}

export function get(sql, params = []) {
  return all(sql, params)[0] ?? null;
}

export function run(sql, params = []) {
  db.run(sql, normalize(params));
  const changes = db.getRowsModified();
  const lastId = Number(get('SELECT last_insert_rowid() AS id')?.id ?? 0);
  persist();
  return { changes, id: lastId };
}

// Migrations douces : ajoute les colonnes manquantes aux bases déjà existantes.
{
  const existing = new Set(all('PRAGMA table_info(subscriptions)').map((c) => c.name));
  const additions = [
    ['provider_customer_id', 'TEXT'],
    ['provider_subscription_id', 'TEXT'],
    ['current_period_end', 'TEXT'],
    ['cancel_at_period_end', 'INTEGER NOT NULL DEFAULT 0'],
    ['updated_at', 'TEXT'],
  ];
  let changed = false;
  for (const [name, ddl] of additions) {
    if (!existing.has(name)) {
      db.run(`ALTER TABLE subscriptions ADD COLUMN ${name} ${ddl}`);
      changed = true;
    }
  }
  if (changed) persist();
}
