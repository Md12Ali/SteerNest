// Storage layer: Postgres (Neon, over HTTPS — no npm packages needed) with a JSON-file fallback.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';

/* ---------------- Neon HTTP SQL client ---------------- */
function neonClient(connStr) {
  const u = new URL(connStr);
  const host = u.hostname;
  const endpoints = [
    'https://' + host.replace(/^[^.]+\./, 'api.') + '/sql',
    'https://' + host + '/sql',
  ];
  let chosen = null;
  async function call(url, query, params) {
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Neon-Connection-String': connStr },
      body: JSON.stringify({ query, params: params.map((p) => (p === null || p === undefined ? null : typeof p === 'object' ? JSON.stringify(p) : String(p))) }),
    });
    const text = await r.text();
    let j; try { j = JSON.parse(text); } catch { throw new Error(`DB HTTP ${r.status}: ${text.slice(0, 200)}`); }
    if (!r.ok) throw new Error(j.message || `DB HTTP ${r.status}`);
    return j.rows || [];
  }
  return async function sql(query, params = []) {
    if (chosen) return call(chosen, query, params);
    let last;
    for (const url of endpoints) {
      try { const rows = await call(url, query, params); chosen = url; return rows; } catch (e) { last = e; }
    }
    throw last;
  };
}

const parseJson = (v) => (typeof v === 'string' ? JSON.parse(v) : v);
const bool = (v) => v === true || v === 't' || v === 'true';

function pgStore(sql) {
  const rowToBooking = (r) => ({ ...parseJson(r.data), id: r.id, status: r.status });
  return {
    kind: 'postgres',
    async selfTest() {
      await sql('SELECT 1 AS ok');
      const id = 'selftest-' + Date.now();
      await sql('INSERT INTO conversations (id, name) VALUES ($1, $2)', [id, 'self test']);
      await sql('DELETE FROM conversations WHERE id = $1', [id]);
      return true;
    },
    async takenSlots(instructorId) {
      return (await sql("SELECT slot FROM bookings WHERE instructor_id = $1 AND status <> 'cancelled'", [instructorId])).map((r) => r.slot);
    },
    async addBooking(b) {
      await sql('INSERT INTO bookings (id, instructor_id, email, status, slot, data) VALUES ($1,$2,$3,$4,$5,$6::jsonb)', [b.id, b.instructorId, b.email, b.status, b.slots[0], b]);
      return b;
    },
    async bookingsByEmail(email) {
      return (await sql('SELECT * FROM bookings WHERE lower(email) = lower($1) ORDER BY slot', [email])).map(rowToBooking);
    },
    async getBooking(id) {
      const r = (await sql('SELECT * FROM bookings WHERE id = $1', [id]))[0];
      return r ? rowToBooking(r) : null;
    },
    async cancelBooking(id) {
      const at = new Date().toISOString();
      await sql(`UPDATE bookings SET status = 'cancelled', data = data || jsonb_build_object('status','cancelled','cancelledAt',$2::text) WHERE id = $1`, [id, at]);
      return this.getBooking(id);
    },
    async allBookings() { return (await sql('SELECT * FROM bookings ORDER BY created_at DESC LIMIT 500')).map(rowToBooking); },
    async addApplication(a) { await sql('INSERT INTO applications (id, data) VALUES ($1, $2::jsonb)', [a.id, a]); return a; },
    async allApplications() { return (await sql('SELECT data FROM applications ORDER BY created_at DESC LIMIT 500')).map((r) => parseJson(r.data)); },
    async ensureConversation(id, name, email) {
      await sql(`INSERT INTO conversations (id, name, email) VALUES ($1,$2,$3)
        ON CONFLICT (id) DO UPDATE SET name = COALESCE(NULLIF($2,''), conversations.name), email = COALESCE(NULLIF($3,''), conversations.email), updated_at = now()`, [id, name || '', email || '']);
    },
    async addMessage(cid, role, text) {
      const r = await sql('INSERT INTO messages (conversation_id, role, text) VALUES ($1,$2,$3) RETURNING id, role, text, created_at', [cid, role, text]);
      await sql('UPDATE conversations SET updated_at = now() WHERE id = $1', [cid]);
      return { id: Number(r[0].id), role: r[0].role, text: r[0].text, at: r[0].created_at };
    },
    async messages(cid, after = 0) {
      return (await sql('SELECT id, role, text, created_at FROM messages WHERE conversation_id = $1 AND id > $2 ORDER BY id LIMIT 200', [cid, after]))
        .map((r) => ({ id: Number(r.id), role: r.role, text: r.text, at: r.created_at }));
    },
    async setNeedsHuman(cid, v) { await sql('UPDATE conversations SET needs_human = $2 WHERE id = $1', [cid, v ? 'true' : 'false']); },
    async conversations() {
      const rows = await sql(`SELECT c.*, (SELECT text FROM messages m WHERE m.conversation_id = c.id ORDER BY id DESC LIMIT 1) AS last,
        (SELECT count(*) FROM messages m WHERE m.conversation_id = c.id) AS n FROM conversations c ORDER BY updated_at DESC LIMIT 200`);
      return rows.map((r) => ({ id: r.id, name: r.name, email: r.email, needsHuman: bool(r.needs_human), updatedAt: r.updated_at, last: r.last, count: Number(r.n) }));
    },
  };
}

/* ---------------- JSON file fallback ---------------- */
function fileStore(dir) {
  const file = path.join(dir, 'db.json');
  let db = { bookings: [], applications: [], conversations: {}, messages: [], seq: 0 };
  let loaded = false, writing = Promise.resolve();
  const load = async () => { if (loaded) return; loaded = true; try { db = { ...db, ...JSON.parse(await readFile(file, 'utf8')) }; } catch {} };
  const save = () => (writing = writing.then(async () => { if (!existsSync(dir)) await mkdir(dir, { recursive: true }); await writeFile(file, JSON.stringify(db)); }).catch((e) => console.error('save failed', e)));
  const wrap = (fn) => async (...a) => { await load(); return fn(...a); };
  return {
    kind: 'file',
    selfTest: wrap(async () => true),
    takenSlots: wrap(async (id) => db.bookings.filter((b) => b.instructorId === id && b.status !== 'cancelled').flatMap((b) => b.slots)),
    addBooking: wrap(async (b) => { db.bookings.push(b); await save(); return b; }),
    bookingsByEmail: wrap(async (e) => db.bookings.filter((b) => b.email.toLowerCase() === e.toLowerCase())),
    getBooking: wrap(async (id) => db.bookings.find((b) => b.id === id) || null),
    cancelBooking: wrap(async (id) => { const b = db.bookings.find((x) => x.id === id); if (b) { b.status = 'cancelled'; b.cancelledAt = new Date().toISOString(); await save(); } return b; }),
    allBookings: wrap(async () => [...db.bookings].reverse()),
    addApplication: wrap(async (a) => { db.applications.push(a); await save(); return a; }),
    allApplications: wrap(async () => [...db.applications].reverse()),
    ensureConversation: wrap(async (id, name, email) => {
      const c = db.conversations[id] || (db.conversations[id] = { id, name: '', email: '', needsHuman: false, createdAt: new Date().toISOString() });
      if (name) c.name = name; if (email) c.email = email; c.updatedAt = new Date().toISOString(); await save();
    }),
    addMessage: wrap(async (cid, role, text) => {
      const m = { id: ++db.seq, cid, role, text, at: new Date().toISOString() };
      db.messages.push(m); if (db.conversations[cid]) db.conversations[cid].updatedAt = m.at; await save();
      return { id: m.id, role, text, at: m.at };
    }),
    messages: wrap(async (cid, after = 0) => db.messages.filter((m) => m.cid === cid && m.id > after).map(({ cid: _c, ...m }) => m)),
    setNeedsHuman: wrap(async (cid, v) => { if (db.conversations[cid]) { db.conversations[cid].needsHuman = !!v; await save(); } }),
    conversations: wrap(async () => Object.values(db.conversations).sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || '')).map((c) => {
      const ms = db.messages.filter((m) => m.cid === c.id);
      return { ...c, last: ms.at(-1)?.text || '', count: ms.length };
    })),
  };
}

export async function createStore({ databaseUrl, dataDir }) {
  if (databaseUrl) {
    const s = pgStore(neonClient(databaseUrl));
    try { await s.selfTest(); console.log('Storage: Postgres (Neon) — self-test passed'); return s; }
    catch (e) { console.error('Postgres unavailable, falling back to file storage:', e.message); }
  }
  console.log('Storage: JSON file in', dataDir);
  return fileStore(dataDir);
}
