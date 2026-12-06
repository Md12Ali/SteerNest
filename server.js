// SteerNest backend — zero-dependency Node.js server
// Serves the website and a JSON API for bookings and instructor applications.
import http from 'node:http';
import { readFile, writeFile, mkdir, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { INSTRUCTORS, TEST_CENTRES, PACKAGES, packagePrice } from './js/data.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 3000;
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const ADMIN_KEY = process.env.ADMIN_KEY || '';

/* ---------- tiny JSON file store ---------- */
let db = { bookings: [], applications: [] };
let writing = Promise.resolve();
async function load() {
  try { db = { ...db, ...JSON.parse(await readFile(DB_FILE, 'utf8')) }; } catch { /* first run */ }
}
function persist() {
  writing = writing.then(async () => {
    if (!existsSync(DATA_DIR)) await mkdir(DATA_DIR, { recursive: true });
    await writeFile(DB_FILE, JSON.stringify(db, null, 2));
  }).catch((e) => console.error('Save failed', e));
  return writing;
}

/* ---------- helpers ---------- */
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.json': 'application/json', '.txt': 'text/plain', '.xml': 'application/xml', '.webmanifest': 'application/manifest+json' };
const send = (res, code, body, headers = {}) => {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(JSON.stringify(body));
};
const clean = (v, max = 300) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
const isEmail = (e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e);
const SLOT_RE = /^\d{4}-\d{2}-\d{2}T\d{2}$/;

function slotValid(ins, s) {
  if (!SLOT_RE.test(s)) return false;
  const [d, h] = s.split('T');
  const date = new Date(d + 'T00:00:00');
  if (isNaN(date)) return false;
  const dow = (date.getDay() + 6) % 7;
  if (!(ins.schedule[dow] || []).includes(+h)) return false;
  date.setHours(+h);
  const ahead = date.getTime() - Date.now();
  return ahead > 2 * 3600e3 && ahead < 40 * 86400e3; // tolerate server/client timezone drift
}

const taken = (id) => db.bookings.filter((b) => b.instructorId === id && b.status !== 'cancelled').flatMap((b) => b.slots);

async function body(req) {
  let size = 0; const chunks = [];
  for await (const c of req) { size += c.length; if (size > 50_000) throw new Error('Body too large'); chunks.push(c); }
  try { return JSON.parse(Buffer.concat(chunks).toString() || '{}'); } catch { throw new Error('Invalid JSON'); }
}

// simple per-IP rate limit for writes
const hits = new Map();
function limited(req) {
  const ip = req.headers['x-forwarded-for']?.split(',')[0] || req.socket.remoteAddress;
  const now = Date.now();
  const arr = (hits.get(ip) || []).filter((t) => now - t < 60_000);
  arr.push(now); hits.set(ip, arr);
  return arr.length > 20;
}

/* ---------- API ---------- */
async function apiRoute(req, res, url) {
  const p = url.pathname.replace(/\/+$/, '');
  const m = req.method;

  if (m === 'GET' && p === '/api/health') return send(res, 200, { ok: true, bookings: db.bookings.length });
  if (m === 'GET' && p === '/api/instructors') return send(res, 200, { instructors: INSTRUCTORS });
  if (m === 'GET' && p === '/api/test-centres') return send(res, 200, { centres: TEST_CENTRES });
  if (m === 'GET' && p === '/api/packages') return send(res, 200, { packages: PACKAGES });

  let mm;
  if (m === 'GET' && (mm = p.match(/^\/api\/instructors\/([\w-]+)$/))) {
    const ins = INSTRUCTORS.find((i) => i.id === mm[1]);
    return ins ? send(res, 200, { instructor: ins, taken: taken(ins.id) }) : send(res, 404, { error: 'Instructor not found' });
  }
  if (m === 'GET' && (mm = p.match(/^\/api\/instructors\/([\w-]+)\/taken$/))) {
    return send(res, 200, { taken: taken(mm[1]) });
  }

  if (m === 'GET' && p === '/api/bookings') {
    const email = clean(url.searchParams.get('email'), 120).toLowerCase();
    if (!isEmail(email)) return send(res, 400, { error: 'Valid email required' });
    return send(res, 200, { bookings: db.bookings.filter((b) => b.email.toLowerCase() === email).map(({ ip, ...b }) => b) });
  }

  if (m === 'POST' && p === '/api/bookings') {
    if (limited(req)) return send(res, 429, { error: 'Too many requests, please wait a minute.' });
    const d = await body(req);
    const ins = INSTRUCTORS.find((i) => i.id === d.instructorId);
    const pkg = PACKAGES.find((x) => x.id === d.packageId);
    const slots = Array.isArray(d.slots) ? d.slots.slice(0, 1).map(String) : [];
    const b = { name: clean(d.name, 80), email: clean(d.email, 120), phone: clean(d.phone, 30), pickup: clean(d.pickup, 160), level: clean(d.level, 40), notes: clean(d.notes, 600) };
    if (!ins || !pkg) return send(res, 400, { error: 'Unknown instructor or package' });
    if (!slots.length || !slots.every((s) => slotValid(ins, s))) return send(res, 400, { error: 'That time slot is not available. Please pick another.' });
    if (!b.name || !b.phone || !b.pickup || !isEmail(b.email)) return send(res, 400, { error: 'Please complete your name, email, mobile and pick-up address.' });
    const t = taken(ins.id);
    if (slots.some((s) => t.includes(s))) return send(res, 409, { error: 'Sorry, someone just booked that slot. Please choose another time.' });
    const { price } = packagePrice(ins.rate, pkg); // price always calculated on the server
    const booking = { id: 'SN' + randomBytes(4).toString('hex').toUpperCase(), instructorId: ins.id, packageId: pkg.id, hours: pkg.hours, price, slots, ...b, status: 'confirmed', createdAt: new Date().toISOString() };
    db.bookings.push(booking);
    await persist();
    console.log(`Booking ${booking.id}: ${ins.name} ${slots[0]} £${price}`);
    return send(res, 201, { booking });
  }

  if (m === 'POST' && (mm = p.match(/^\/api\/bookings\/(\w+)\/cancel$/))) {
    const d = await body(req);
    const b = db.bookings.find((x) => x.id === mm[1]);
    if (!b || b.email.toLowerCase() !== clean(d.email, 120).toLowerCase()) return send(res, 404, { error: 'Booking not found' });
    const [day, h] = b.slots[0].split('T'); const when = new Date(day + 'T00:00:00'); when.setHours(+h);
    if (when.getTime() - Date.now() < 24 * 3600e3) return send(res, 400, { error: 'Lessons can only be cancelled 24 hours or more in advance.' });
    b.status = 'cancelled'; b.cancelledAt = new Date().toISOString();
    await persist();
    return send(res, 200, { booking: b });
  }

  if (m === 'POST' && p === '/api/applications') {
    if (limited(req)) return send(res, 429, { error: 'Too many requests, please wait a minute.' });
    const d = await body(req);
    const a = { id: 'AP' + randomBytes(3).toString('hex').toUpperCase(), name: clean(d.name, 80), email: clean(d.email, 120), phone: clean(d.phone, 30), grade: clean(d.grade, 40), transmission: clean(d.transmission, 20), rate: Number(d.rate) || null, areas: clean(d.areas, 200), car: clean(d.car, 120), bio: clean(d.bio, 1500), createdAt: new Date().toISOString() };
    if (!a.name || !a.phone || !a.areas || !isEmail(a.email)) return send(res, 400, { error: 'Please complete name, email, phone and areas.' });
    db.applications.push(a);
    await persist();
    return send(res, 201, { ok: true, id: a.id });
  }

  // Admin: view everything (set ADMIN_KEY env var on Render)
  if (m === 'GET' && p === '/api/admin') {
    if (!ADMIN_KEY || url.searchParams.get('key') !== ADMIN_KEY) return send(res, 401, { error: 'Unauthorised' });
    return send(res, 200, db);
  }

  return send(res, 404, { error: 'Not found' });
}

/* ---------- static files ---------- */
async function staticRoute(req, res, url) {
  let rel = decodeURIComponent(url.pathname);
  if (rel === '/') rel = '/index.html';
  const file = path.normalize(path.join(ROOT, rel));
  const blocked = ['/data', '/server.js', '/package.json', '/render.yaml', '/.git'];
  if (!file.startsWith(ROOT) || blocked.some((b) => rel.startsWith(b))) { res.writeHead(404); return res.end('Not found'); }
  try {
    const s = await stat(file);
    if (!s.isFile()) throw 0;
    const ext = path.extname(file);
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
    });
    res.end(await readFile(file));
  } catch {
    // SPA fallback
    res.writeHead(200, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-cache' });
    res.end(await readFile(path.join(ROOT, 'index.html')));
  }
}

await load();
http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  try {
    if (url.pathname.startsWith('/api')) return await apiRoute(req, res, url);
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
    return await staticRoute(req, res, url);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) send(res, 400, { error: e.message || 'Bad request' });
  }
}).listen(PORT, () => console.log(`SteerNest running on http://localhost:${PORT}`));
