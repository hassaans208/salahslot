// Persistent store on SQLite (built into Node 22). Tokens are stored only as SHA-256 hashes.
// On first run, an old store.json (previous versions) is imported automatically, so nobody has to reconnect.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

const DIR = process.env.DATA_DIR || path.resolve('data');
fs.mkdirSync(DIR, { recursive: true, mode: 0o700 });
const db = new DatabaseSync(path.join(DIR, 'connector.db'));
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA busy_timeout = 3000;
  CREATE TABLE IF NOT EXISTS clients (id TEXT PRIMARY KEY, data TEXT NOT NULL, created_at INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS tokens  (hash TEXT PRIMARY KEY, kind TEXT NOT NULL, grant_id TEXT, data TEXT NOT NULL, expires_at INTEGER NOT NULL);
  CREATE INDEX IF NOT EXISTS tokens_grant ON tokens(grant_id);
  CREATE INDEX IF NOT EXISTS tokens_exp ON tokens(expires_at);
`);

export const hash = (t) => crypto.createHash('sha256').update(t).digest('hex');
export const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url');

const q = {
  getClient: db.prepare('SELECT data FROM clients WHERE id = ?'),
  putClient: db.prepare('INSERT OR REPLACE INTO clients (id, data, created_at) VALUES (?, ?, ?)'),
  put: db.prepare('INSERT OR REPLACE INTO tokens (hash, kind, grant_id, data, expires_at) VALUES (?, ?, ?, ?, ?)'),
  get: db.prepare('SELECT data FROM tokens WHERE hash = ? AND kind = ?'),
  del: db.prepare('DELETE FROM tokens WHERE hash = ? AND kind = ?'),
  delGrant: db.prepare("DELETE FROM tokens WHERE grant_id = ? AND kind IN ('access','refresh')"),
  sweep: db.prepare('DELETE FROM tokens WHERE expires_at < ?'),
};
const parse = (row) => (row ? JSON.parse(row.data) : undefined);
const put = (kind, token, v) => q.put.run(hash(token), kind, v.grantId ?? null, JSON.stringify(v), v.expiresAt ?? 0);
function take(kind, token) {
  const h = hash(token);
  db.exec('BEGIN IMMEDIATE');
  try {
    const v = parse(q.get.get(h, kind));
    q.del.run(h, kind);
    db.exec('COMMIT');
    return v;
  } catch (e) { db.exec('ROLLBACK'); throw e; }
}

// One-time import of the old JSON store (values there are already keyed by hash)
const legacy = path.join(DIR, 'store.json');
if (fs.existsSync(legacy)) {
  try {
    const old = JSON.parse(fs.readFileSync(legacy, 'utf8'));
    db.exec('BEGIN');
    for (const c of Object.values(old.clients || {})) q.putClient.run(c.client_id, JSON.stringify(c), Date.now());
    for (const [kind, key] of [['code', 'codes'], ['access', 'access'], ['refresh', 'refresh']]) {
      for (const [h, v] of Object.entries(old[key] || {})) q.put.run(h, kind, v.grantId ?? null, JSON.stringify(v), v.expiresAt ?? 0);
    }
    db.exec('COMMIT');
    fs.renameSync(legacy, legacy + '.imported');
    console.log('Imported legacy store.json into SQLite');
  } catch (e) { console.error('Legacy store import failed', e); }
}

export function sweep() { q.sweep.run(Date.now()); }
setInterval(sweep, 10 * 60 * 1000).unref();

export const store = {
  getClient: (id) => parse(q.getClient.get(id)),
  putClient: (c) => { q.putClient.run(c.client_id, JSON.stringify(c), Date.now()); return c; },
  putCode: (code, v) => put('code', code, v),
  takeCode: (code) => take('code', code),
  peekCode: (code) => parse(q.get.get(hash(code), 'code')),
  putAccess: (t, v) => put('access', t, v),
  getAccess: (t) => parse(q.get.get(hash(t), 'access')),
  putRefresh: (t, v) => put('refresh', t, v),
  takeRefresh: (t) => take('refresh', t),
  deleteGrant: (grantId) => { q.delGrant.run(grantId); },
};
