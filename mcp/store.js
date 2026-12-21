// Tiny persistent store (JSON file, atomic writes). Tokens are stored only as SHA-256 hashes.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const DIR = process.env.DATA_DIR || path.resolve('data');
const FILE = path.join(DIR, 'store.json');
fs.mkdirSync(DIR, { recursive: true, mode: 0o700 });

let db = { clients: {}, codes: {}, access: {}, refresh: {} };
try { db = { ...db, ...JSON.parse(fs.readFileSync(FILE, 'utf8')) }; } catch { /* first run */ }

let timer = null;
function persist() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    const tmp = FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(db), { mode: 0o600 });
    fs.renameSync(tmp, FILE);
  }, 50);
}

export const hash = (t) => crypto.createHash('sha256').update(t).digest('hex');
export const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url');

export function sweep() {
  const now = Date.now();
  for (const k of ['codes', 'access', 'refresh']) {
    for (const [id, v] of Object.entries(db[k])) if (v.expiresAt && v.expiresAt < now) delete db[k][id];
  }
  persist();
}
setInterval(sweep, 10 * 60 * 1000).unref();

export const store = {
  getClient: (id) => db.clients[id],
  putClient: (c) => { db.clients[c.client_id] = c; persist(); return c; },
  putCode: (code, v) => { db.codes[hash(code)] = v; persist(); },
  takeCode: (code) => { const k = hash(code); const v = db.codes[k]; delete db.codes[k]; persist(); return v; },
  peekCode: (code) => db.codes[hash(code)],
  putAccess: (t, v) => { db.access[hash(t)] = v; persist(); },
  getAccess: (t) => db.access[hash(t)],
  putRefresh: (t, v) => { db.refresh[hash(t)] = v; persist(); },
  takeRefresh: (t) => { const k = hash(t); const v = db.refresh[k]; delete db.refresh[k]; persist(); return v; },
  deleteGrant: (grantId) => {
    for (const k of ['access', 'refresh']) for (const [id, v] of Object.entries(db[k])) if (v.grantId === grantId) delete db[k][id];
    persist();
  },
};
