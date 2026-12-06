// SteerNest backend — zero-dependency Node.js server
// Website + JSON API: bookings, instructor applications, live chat with AI auto-reply, admin.
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { INSTRUCTORS, TEST_CENTRES, PACKAGES, CONTACT, packagePrice } from './js/data.js';
import { createStore } from './store.js';
import { reply as botReply } from './bot.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 3000;
const ADMIN_KEY = process.env.ADMIN_KEY || '';
const store = await createStore({ databaseUrl: process.env.DATABASE_URL, dataDir: process.env.DATA_DIR || path.join(ROOT, 'data') });

/* ---------- helpers ---------- */
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.json': 'application/json', '.txt': 'text/plain', '.xml': 'application/xml' };
const send = (res, code, body) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(body)); };
const clean = (v, max = 300) => String(v ?? '').replace(/[\u0000-\u0008\u000b-\u001f]/g, ' ').trim().slice(0, max);
const isEmail = (e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e);
const SLOT_RE = /^\d{4}-\d{2}-\d{2}T\d{2}$/;
const ID_RE = /^[A-Za-z0-9_-]{8,64}$/;

function slotValid(ins, s) {
  if (!SLOT_RE.test(s)) return false;
  const [d, h] = s.split('T');
  const date = new Date(d + 'T00:00:00');
  if (isNaN(date)) return false;
  if (!(ins.schedule[(date.getDay() + 6) % 7] || []).includes(+h)) return false;
  date.setHours(+h);
  const ahead = date.getTime() - Date.now();
  return ahead > 2 * 3600e3 && ahead < 40 * 86400e3;
}

async function body(req) {
  let size = 0; const chunks = [];
  for await (const c of req) { size += c.length; if (size > 50_000) throw new Error('Body too large'); chunks.push(c); }
  try { return JSON.parse(Buffer.concat(chunks).toString() || '{}'); } catch { throw new Error('Invalid JSON'); }
}

const hits = new Map();
function limited(req, max = 20) {
  const ip = req.headers['x-forwarded-for']?.split(',')[0] || req.socket.remoteAddress;
  const now = Date.now();
  const arr = (hits.get(ip) || []).filter((t) => now - t < 60_000);
  arr.push(now); hits.set(ip, arr);
  if (hits.size > 5000) hits.clear();
  return arr.length > max;
}

function isAdmin(req, url) {
  const k = req.headers['x-admin-key'] || url.searchParams.get('key') || '';
  if (!ADMIN_KEY || k.length !== ADMIN_KEY.length) return false;
  return timingSafeEqual(Buffer.from(k), Buffer.from(ADMIN_KEY));
}

/* ---------- API ---------- */
async function apiRoute(req, res, url) {
  const p = url.pathname.replace(/\/+$/, '');
  const m = req.method;
  let mm;

  if (m === 'GET' && p === '/api/health') return send(res, 200, { ok: true, storage: store.kind, ai: !!process.env.ANTHROPIC_API_KEY });
  if (m === 'GET' && p === '/api/instructors') return send(res, 200, { instructors: INSTRUCTORS });
  if (m === 'GET' && p === '/api/test-centres') return send(res, 200, { centres: TEST_CENTRES });
  if (m === 'GET' && p === '/api/packages') return send(res, 200, { packages: PACKAGES });
  if (m === 'GET' && p === '/api/contact') return send(res, 200, CONTACT);

  if (m === 'GET' && (mm = p.match(/^\/api\/instructors\/([\w-]+)\/taken$/))) return send(res, 200, { taken: await store.takenSlots(mm[1]) });
  if (m === 'GET' && (mm = p.match(/^\/api\/instructors\/([\w-]+)$/))) {
    const ins = INSTRUCTORS.find((i) => i.id === mm[1]);
    return ins ? send(res, 200, { instructor: ins, taken: await store.takenSlots(ins.id) }) : send(res, 404, { error: 'Instructor not found' });
  }

  /* bookings */
  if (m === 'GET' && p === '/api/bookings') {
    const email = clean(url.searchParams.get('email'), 120);
    if (!isEmail(email)) return send(res, 400, { error: 'Valid email required' });
    return send(res, 200, { bookings: await store.bookingsByEmail(email) });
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
    const taken = await store.takenSlots(ins.id);
    if (slots.some((s) => taken.includes(s))) return send(res, 409, { error: 'Sorry, someone just booked that slot. Please choose another time.' });
    const { price } = packagePrice(ins.rate, pkg);
    const booking = { id: 'SN' + randomBytes(4).toString('hex').toUpperCase(), instructorId: ins.id, packageId: pkg.id, hours: pkg.hours, price, slots, ...b, status: 'confirmed', createdAt: new Date().toISOString() };
    try { await store.addBooking(booking); }
    catch (e) { if (/duplicate|unique/i.test(e.message)) return send(res, 409, { error: 'Please try again.' }); throw e; }
    console.log(`Booking ${booking.id}: ${ins.name} ${slots[0]} £${price}`);
    return send(res, 201, { booking });
  }
  if (m === 'POST' && (mm = p.match(/^\/api\/bookings\/(\w+)\/cancel$/))) {
    const d = await body(req);
    const b = await store.getBooking(mm[1]);
    if (!b || b.email.toLowerCase() !== clean(d.email, 120).toLowerCase()) return send(res, 404, { error: 'Booking not found' });
    const [day, h] = b.slots[0].split('T'); const when = new Date(day + 'T00:00:00'); when.setHours(+h);
    if (when.getTime() - Date.now() < 24 * 3600e3) return send(res, 400, { error: `Lessons can only be cancelled online 24+ hours ahead. Please call ${CONTACT.phone}.` });
    return send(res, 200, { booking: await store.cancelBooking(b.id) });
  }

  /* instructor applications */
  if (m === 'POST' && p === '/api/applications') {
    if (limited(req)) return send(res, 429, { error: 'Too many requests, please wait a minute.' });
    const d = await body(req);
    const a = { id: 'AP' + randomBytes(3).toString('hex').toUpperCase(), name: clean(d.name, 80), email: clean(d.email, 120), phone: clean(d.phone, 30), grade: clean(d.grade, 40), transmission: clean(d.transmission, 20), rate: Number(d.rate) || null, areas: clean(d.areas, 200), car: clean(d.car, 120), bio: clean(d.bio, 1500), createdAt: new Date().toISOString() };
    if (!a.name || !a.phone || !a.areas || !isEmail(a.email)) return send(res, 400, { error: 'Please complete name, email, phone and areas.' });
    await store.addApplication(a);
    return send(res, 201, { ok: true, id: a.id });
  }

  /* live chat */
  if (m === 'POST' && p === '/api/chat') {
    if (limited(req, 30)) return send(res, 429, { error: 'You’re sending messages too quickly — please wait a moment.' });
    const d = await body(req);
    const cid = clean(d.conversationId, 64);
    const text = clean(d.message, 1000);
    if (!ID_RE.test(cid) || !text) return send(res, 400, { error: 'Message required' });
    await store.ensureConversation(cid, clean(d.name, 80), clean(d.email, 120));
    const userMsg = await store.addMessage(cid, 'user', text);
    const history = (await store.messages(cid)).slice(-14);
    const r = await botReply(history);
    const botMsg = await store.addMessage(cid, 'bot', r.text);
    if (r.human) await store.setNeedsHuman(cid, true);
    return send(res, 200, { messages: [userMsg, botMsg], handedOver: !!r.human });
  }
  if (m === 'POST' && p === '/api/chat/human') {
    const d = await body(req);
    const cid = clean(d.conversationId, 64);
    if (!ID_RE.test(cid)) return send(res, 400, { error: 'Bad conversation' });
    await store.ensureConversation(cid, clean(d.name, 80), clean(d.email, 120));
    await store.setNeedsHuman(cid, true);
    const msg = await store.addMessage(cid, 'bot', `Thanks${d.name ? ' ' + clean(d.name, 40).split(' ')[0] : ''}! A member of our team will reply here as soon as possible (${CONTACT.hours}). For anything urgent call or WhatsApp ${CONTACT.phone}.`);
    return send(res, 200, { messages: [msg] });
  }
  if (m === 'GET' && (mm = p.match(/^\/api\/chat\/([\w-]+)$/))) {
    if (!ID_RE.test(mm[1])) return send(res, 400, { error: 'Bad conversation' });
    return send(res, 200, { messages: await store.messages(mm[1], Number(url.searchParams.get('after')) || 0) });
  }

  /* admin */
  if (p.startsWith('/api/admin')) {
    if (!isAdmin(req, url)) return send(res, 401, { error: 'Wrong admin key' });
    if (m === 'GET' && p === '/api/admin') {
      const [bookings, applications, conversations] = await Promise.all([store.allBookings(), store.allApplications(), store.conversations()]);
      return send(res, 200, { storage: store.kind, bookings, applications, conversations });
    }
    if (m === 'GET' && (mm = p.match(/^\/api\/admin\/chats\/([\w-]+)$/))) return send(res, 200, { messages: await store.messages(mm[1]) });
    if (m === 'POST' && (mm = p.match(/^\/api\/admin\/chats\/([\w-]+)\/reply$/))) {
      const d = await body(req); const text = clean(d.message, 2000);
      if (!text) return send(res, 400, { error: 'Message required' });
      const msg = await store.addMessage(mm[1], 'agent', text);
      await store.setNeedsHuman(mm[1], false);
      return send(res, 200, { message: msg });
    }
  }

  return send(res, 404, { error: 'Not found' });
}

/* ---------- static files ---------- */
async function staticRoute(req, res, url) {
  let rel = decodeURIComponent(url.pathname);
  if (rel === '/') rel = '/index.html';
  const file = path.normalize(path.join(ROOT, rel));
  const allowed = /^\/(index\.html|favicon\.svg|robots\.txt|css\/|js\/|img\/)/.test(rel);
  if (!file.startsWith(ROOT + path.sep) || !allowed) {
    res.writeHead(200, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-cache' });
    return res.end(await readFile(path.join(ROOT, 'index.html')));
  }
  try {
    const s = await stat(file);
    if (!s.isFile()) throw 0;
    const ext = path.extname(file);
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=600', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin' });
    res.end(await readFile(file));
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('Not found');
  }
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  try {
    if (url.pathname.startsWith('/api')) return await apiRoute(req, res, url);
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
    return await staticRoute(req, res, url);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) send(res, 500, { error: 'Something went wrong. Please try again.' });
  }
}).listen(PORT, () => console.log(`SteerNest running on http://localhost:${PORT}`));
