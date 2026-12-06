import { INSTRUCTORS, TEST_CENTRES, PACKAGES, FAQ, DVSA, CONTACT, packagePrice } from './data.js';
import { initChat } from './chat.js';

/* ============ API (Node backend, with offline fallback) ============ */
const LS = 'steernest.bookings.v1';
const local = {
  all() { try { return JSON.parse(localStorage.getItem(LS)) || []; } catch { return []; } },
  save(list) { try { localStorage.setItem(LS, JSON.stringify(list)); } catch {} },
};
const MY = 'steernest.me.v1';
const me = {
  get() { try { return JSON.parse(localStorage.getItem(MY)) || {}; } catch { return {}; } },
  set(v) { try { localStorage.setItem(MY, JSON.stringify(v)); } catch {} },
};

let apiOnline = null;
async function api(path, opts = {}) {
  if (apiOnline === false) throw new Error('offline');
  try {
    const r = await fetch('/api' + path, { headers: { 'Content-Type': 'application/json' }, ...opts, body: opts.body ? JSON.stringify(opts.body) : undefined });
    const ct = r.headers.get('content-type') || '';
    if (!ct.includes('json')) { apiOnline = false; throw new Error('offline'); }
    apiOnline = true;
    const data = await r.json();
    if (!r.ok) throw Object.assign(new Error(data.error || 'Request failed'), { api: true });
    return data;
  } catch (e) {
    if (e.api) throw e;
    apiOnline = false;
    throw new Error('offline');
  }
}

async function getTaken(id) {
  try { return (await api('/instructors/' + id + '/taken')).taken; }
  catch { return local.all().filter((b) => b.instructorId === id && b.status !== 'cancelled').flatMap((b) => b.slots); }
}

async function createBooking(payload) {
  try { return (await api('/bookings', { method: 'POST', body: payload })).booking; }
  catch (e) {
    if (e.api) throw e;
    const ins = byId(payload.instructorId);
    const pkg = PACKAGES.find((p) => p.id === payload.packageId);
    const { price } = packagePrice(ins.rate, pkg);
    const b = { ...payload, id: 'SN' + Date.now().toString(36).toUpperCase(), price, hours: pkg.hours, status: 'confirmed', createdAt: new Date().toISOString() };
    local.save([...local.all(), b]);
    return b;
  }
}

async function listBookings(email) {
  try { return (await api('/bookings?email=' + encodeURIComponent(email))).bookings; }
  catch { return local.all().filter((b) => b.email.toLowerCase() === email.toLowerCase()); }
}

async function cancelBooking(id, email) {
  try { return (await api('/bookings/' + id + '/cancel', { method: 'POST', body: { email } })).booking; }
  catch (e) {
    if (e.api) throw e;
    const list = local.all();
    const b = list.find((x) => x.id === id);
    if (b) b.status = 'cancelled';
    local.save(list);
    return b;
  }
}

async function sendApplication(data) {
  try { return await api('/applications', { method: 'POST', body: data }); }
  catch (e) { if (e.api) throw e; return { ok: true, offline: true }; }
}

/* ============ Helpers ============ */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const app = $('#app');
const byId = (id) => INSTRUCTORS.find((i) => i.id === id);
const centre = (id) => TEST_CENTRES.find((c) => c.id === id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => '£' + n.toLocaleString('en-GB');
const initials = (n) => n.split(' ').map((p) => p[0]).slice(0, 2).join('');
const outward = (pc) => pc.trim().toUpperCase().replace(/\s+/g, ' ').split(' ')[0];
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = (n) => String(n).padStart(2, '0');
const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const hourLabel = (h) => `${pad(h)}:00`;
const slotDate = (s) => { const [d, h] = s.split('T'); const dt = new Date(d + 'T00:00:00'); dt.setHours(+h); return dt; };
const fmtSlot = (s) => { const d = slotDate(s); return `${DAYS[(d.getDay() + 6) % 7]} ${d.getDate()} ${MONTHS[d.getMonth()]}, ${hourLabel(d.getHours())}`; };

function avatar(ins, lg = false) {
  return `<div class="avatar${lg ? ' lg' : ''}" style="background:linear-gradient(135deg,hsl(${ins.hue} 90% 70%),hsl(${(ins.hue + 40) % 360} 85% 55%))">${initials(ins.name)}<span class="badge-v" title="Verified"><svg viewBox="0 0 24 24"><path fill="currentColor" d="m12 1 3 2.3 3.7-.2 1.2 3.5 3 2.2-1.2 3.5 1.2 3.5-3 2.2-1.2 3.5-3.7-.2L12 23l-3-2.3-3.7.2-1.2-3.5-3-2.2L2.3 12 1.1 8.5l3-2.2 1.2-3.5 3.7.2Zm-1.2 14.6 6-6-1.4-1.4-4.6 4.6-2.2-2.2-1.4 1.4Z"/></svg></span></div>`;
}

const ICON = {
  car: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M5 17h14M3 13l2-6h14l2 6v4H3v-4Z"/><circle cx="7.5" cy="17" r="1.8"/><circle cx="16.5" cy="17" r="1.8"/></svg>',
  pin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 22s7-6.5 7-12a7 7 0 1 0-14 0c0 5.5 7 12 7 12Z"/><circle cx="12" cy="10" r="2.5"/></svg>',
  cal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
  key: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M17 6l3 3"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 5 5 9-10"/></svg>',
  lock: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
};

function carArt(ins) {
  const c = `hsl(${ins.hue} 80% 62%)`;
  return `<svg class="car-art" viewBox="0 0 220 90" aria-hidden="true"><ellipse cx="110" cy="80" rx="96" ry="6" fill="rgba(0,0,0,.45)"/><path d="M14 62c0-10 6-16 16-18l30-6 26-18c6-4 12-6 20-6h34c10 0 16 3 22 10l14 16 18 4c8 2 12 8 12 16v6c0 4-3 6-6 6H20c-4 0-6-2-6-6Z" fill="#eef1f6"/><path d="M90 24c4-3 9-4 15-4h32c7 0 11 2 16 8l11 12H70Z" fill="#0c1220"/><rect x="14" y="56" width="192" height="5" fill="${c}"/><rect x="96" y="6" width="38" height="10" rx="3" fill="${c}"/><circle cx="56" cy="70" r="14" fill="#111"/><circle cx="56" cy="70" r="7" fill="#b8c0cc"/><circle cx="166" cy="70" r="14" fill="#111"/><circle cx="166" cy="70" r="7" fill="#b8c0cc"/><rect x="196" y="48" width="10" height="5" rx="2" fill="#fff6d8"/><rect x="26" y="46" width="14" height="14" fill="#fff"/><path d="M30 48h3v8h5v3h-8Z" fill="#e4002b"/></svg>`;
}

function nextSlot(ins, taken = []) {
  const now = new Date();
  for (let d = 0; d < 14; d++) {
    const day = new Date(now); day.setDate(now.getDate() + d);
    const hours = ins.schedule[(day.getDay() + 6) % 7] || [];
    for (const h of hours) {
      const s = `${dayKey(day)}T${pad(h)}`;
      if (slotDate(s) > new Date(now.getTime() + 12 * 3600e3) && !taken.includes(s)) return s;
    }
  }
  return null;
}

let toastT;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove('show'), 3200);
}

function card(ins) {
  const ns = nextSlot(ins);
  return `<article class="card reveal" data-tilt>
    ${ins.featured ? '<span class="featured-flag">Featured</span>' : ''}
    <div class="card-top">${avatar(ins)}<div><h3>${esc(ins.name)}</h3><div class="meta"><span class="stars">★ ${ins.rating.toFixed(1)}</span><span>${ins.reviews} reviews</span><span>${ins.grade}</span></div></div></div>
    <div class="card-body">
      <div class="chips"><span class="chip lime">${ins.transmission}</span><span class="chip">${ins.gender}</span>${ins.demo ? '<span class="chip demo">Demo profile</span>' : ''}${ins.passRate ? `<span class="chip amber">${ins.passRate}% pass rate</span>` : '<span class="chip amber">New on SteerNest</span>'}</div>
      <div class="card-car">${ICON.car}${ins.car.year} ${esc(ins.car.make)} ${esc(ins.car.model)} · ${ins.car.fuel}</div>
      <div class="card-car">${ICON.pin}${ins.areas.slice(0, 5).join(', ')}${ins.areas.length > 5 ? ' +' + (ins.areas.length - 5) : ''}</div>
      <div class="next">Next available: <b>${ns ? fmtSlot(ns) : 'Fully booked'}</b></div>
    </div>
    <div class="card-foot"><div class="price"><b>${money(ins.rate)}</b><span> /hour</span></div><a class="btn btn-primary btn-sm" href="#/instructor/${ins.id}">View profile</a></div>
  </article>`;
}

/* ============ Views ============ */
function viewHome() {
  const featured = INSTRUCTORS.filter((i) => i.featured).concat(INSTRUCTORS.filter((i) => !i.featured)).slice(0, 3);
  const minRate = Math.min(...INSTRUCTORS.map((i) => i.rate));
  const avg = (INSTRUCTORS.reduce((a, i) => a + i.rating, 0) / INSTRUCTORS.length).toFixed(1);
  return `
  <section class="stats"><div class="wrap stats-grid">
    <div class="stat reveal"><b>${INSTRUCTORS.length}<em>+</em></b><span>Verified instructors</span></div>
    <div class="stat reveal"><b>${TEST_CENTRES.length}</b><span>London test centres covered</span></div>
    <div class="stat reveal"><b>${avg}<em>★</em></b><span>Average learner rating</span></div>
    <div class="stat reveal"><b>${money(minRate)}</b><span>Lessons from, per hour</span></div>
  </div></section>

  <section class="section"><div class="wrap">
    <div class="sec-head"><div><p class="kicker reveal">How it works</p><h2 class="h2 reveal">From postcode to<br/>passenger seat in 3 steps.</h2></div><a class="btn btn-ghost reveal" href="#/instructors">Browse all instructors →</a></div>
    <div class="steps">
      <div class="step reveal"><div class="step-ico">${ICON.pin}</div><h3>Search your area</h3><p>Enter your postcode and choose automatic or manual. See every instructor who covers your street.</p></div>
      <div class="step reveal"><div class="step-ico">${ICON.car}</div><h3>Compare profiles</h3><p>Real reviews, pass rates, cars, languages, test centres and hourly prices, side by side.</p></div>
      <div class="step reveal"><div class="step-ico">${ICON.cal}</div><h3>Pick a time & book</h3><p>Tap open slots on their live timetable, choose a package and get instant confirmation.</p></div>
    </div>
  </div></section>

  <section class="section tight"><div class="wrap">
    <div class="sec-head"><div><p class="kicker reveal">Top rated near you</p><h2 class="h2 reveal">Meet our instructors.</h2></div></div>
    <div class="cards">${featured.map(card).join('')}</div>
  </div></section>

  <section class="section"><div class="wrap">
    <div class="sec-head"><div><p class="kicker reveal">Why SteerNest</p><h2 class="h2 reveal">Everything a learner<br/>needs. Nothing they don’t.</h2></div></div>
    <div class="bento">
      <div class="tile w4 reveal"><div class="tile-visual"><div class="mini-tt">${Array.from({ length: 20 }, (_, i) => `<i class="${[2, 6, 7, 11, 15, 18].includes(i) ? 'on' : [4, 9, 13].includes(i) ? 'bk' : ''}"></i>`).join('')}</div></div><h3>Live timetables</h3><p>See exactly when each instructor is free for the next two weeks and book the slot in one tap. No phone tag.</p></div>
      <div class="tile w2 lime reveal"><div class="big-num">10%</div><h3>Block discounts</h3><p>Save 6% on 10 hours and 10% on 20 hours, automatically.</p></div>
      <div class="tile w2 reveal"><div class="big-num" style="color:var(--amber)">24h</div><h3>Free cancellation</h3><p>Move or cancel 24+ hours ahead and your credit is returned.</p></div>
      <div class="tile w2 reveal"><div class="big-num">DBS</div><h3>Checked & verified</h3><p>DVSA grade, DBS status and dual-controlled insured cars on every profile.</p></div>
      <div class="tile w2 reveal"><div class="big-num">${TEST_CENTRES.length}</div><h3>Test centre prices</h3><p>Transparent car-hire fee for each test centre, before you book.</p></div>
    </div>
  </div></section>

  <section class="section tight"><div class="wrap">
    <div class="sec-head"><div><p class="kicker reveal">Learners love it</p><h2 class="h2 reveal">Real reviews from real passes.</h2></div></div>
    <div class="quotes">${INSTRUCTORS.slice(0, 3).map((i) => { const r = i.reviewsList[0]; return `<blockquote class="quote reveal"><span class="stars">${'★'.repeat(r.stars)}</span><p>“${esc(r.text)}”</p><footer>${avatar(i)}<span><b style="color:var(--text)">${esc(r.by)}</b><br/>with ${esc(i.name)}</span></footer></blockquote>`; }).join('')}</div>
  </div></section>

  <section class="section"><div class="wrap">
    <div class="sec-head"><div><p class="kicker reveal">FAQ</p><h2 class="h2 reveal">Questions, answered.</h2></div></div>
    ${faqHtml()}
  </div></section>

  <section class="section tight"><div class="wrap">
    <div class="cta reveal"><div><p class="kicker">Ready when you are</p><h2 style="margin-top:12px">Your first lesson is<br/>one tap away.</h2></div>
    <div class="cta-actions"><a class="btn btn-primary" href="#/instructors">Find my instructor</a><button class="btn btn-ghost" data-open-chat>Ask a question</button><a class="btn btn-ghost" href="tel:${CONTACT.phoneIntl}">Call ${CONTACT.phone}</a></div></div>
  </div></section>`;
}

function faqHtml() {
  return `<div class="faq">${FAQ.map(([q, a]) => `<details class="reveal"><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('')}</div>`;
}

function viewFaq() {
  return `<section class="page"><div class="wrap"><p class="kicker">Help centre</p><h1 class="h2">Frequently asked questions</h1><p class="lead">Everything about booking, prices, tests and cancellations.</p><div style="margin-top:40px">${faqHtml()}</div><div style="max-width:860px;margin-top:24px">${helpPanel()}</div></div></section>`;
}

function viewInstructors(q) {
  const st = { pc: q.get('pc') || '', tx: q.get('tx') || 'Any', gender: q.get('g') || 'Any', max: +(q.get('max') || 45), sort: q.get('sort') || 'best', lang: q.get('lang') || 'Any' };
  const langs = [...new Set(INSTRUCTORS.flatMap((i) => i.languages))].sort();
  setTimeout(() => wireSearch(st), 0);
  return `<section class="page"><div class="wrap">
    <div class="crumbs"><a href="#/">Home</a> / <span>Find instructors</span></div>
    <div class="sec-head" style="margin-bottom:28px"><div><p class="kicker">Driving instructors</p><h1 class="h2">Find your instructor</h1></div>
    <button class="btn btn-ghost filter-toggle" id="ftoggle">Filters</button></div>
    <div class="search-layout">
      <form class="filters" id="filters">
        <label class="field"><span>Postcode</span><input class="input" name="pc" value="${esc(st.pc)}" placeholder="e.g. E1 6AN" style="text-transform:uppercase"/></label>
        <div class="field"><span>Transmission</span><div class="seg full">${['Any', 'Automatic', 'Manual'].map((t) => `<label><input type="radio" name="tx" value="${t}" ${st.tx === t ? 'checked' : ''}/><span>${t === 'Automatic' ? 'Auto' : t}</span></label>`).join('')}</div></div>
        <div class="field"><span>Instructor gender</span><div class="seg full">${['Any', 'Female', 'Male'].map((t) => `<label><input type="radio" name="g" value="${t}" ${st.gender === t ? 'checked' : ''}/><span>${t}</span></label>`).join('')}</div></div>
        <label class="field"><span>Max price: <b id="maxOut" style="color:var(--text)">${money(st.max)}</b>/hour</span><input type="range" name="max" min="30" max="45" value="${st.max}"/></label>
        <label class="field"><span>Language</span><select class="input" name="lang"><option>Any</option>${langs.map((l) => `<option ${st.lang === l ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <button type="button" class="btn btn-ghost btn-sm" id="reset">Reset filters</button>
      </form>
      <div>
        <div class="results-bar"><p class="muted" id="count"></p><select class="input" id="sort" aria-label="Sort by">
          ${[['best', 'Best match'], ['rating', 'Highest rated'], ['price', 'Lowest price'], ['reviews', 'Most reviews']].map(([v, l]) => `<option value="${v}" ${st.sort === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
        <div class="cards" id="results"></div>
      </div>
    </div>
  </div></section>`;
}

function wireSearch(st) {
  const form = $('#filters');
  if (!form) return;
  const run = () => {
    const fd = new FormData(form);
    st.pc = fd.get('pc') || ''; st.tx = fd.get('tx'); st.gender = fd.get('g'); st.max = +fd.get('max'); st.lang = fd.get('lang'); st.sort = $('#sort').value;
    $('#maxOut').textContent = money(st.max);
    const oc = st.pc ? outward(st.pc) : '';
    let list = INSTRUCTORS.filter((i) =>
      (!oc || i.areas.some((a) => a === oc || (oc.length > a.length && oc.startsWith(a) && /\d/.test(oc[a.length]) === false))) &&
      (st.tx === 'Any' || i.transmission === st.tx) &&
      (st.gender === 'Any' || i.gender === st.gender) &&
      i.rate <= st.max &&
      (st.lang === 'Any' || i.languages.includes(st.lang)));
    const s = { rating: (a, b) => b.rating - a.rating, price: (a, b) => a.rate - b.rate, reviews: (a, b) => b.reviews - a.reviews, best: (a, b) => (b.featured ? 1 : 0) - (a.featured ? 1 : 0) || b.rating * Math.log(b.reviews + 2) - a.rating * Math.log(a.reviews + 2) };
    list.sort(s[st.sort]);
    $('#count').innerHTML = `<b style="color:var(--text)">${list.length}</b> instructor${list.length === 1 ? '' : 's'}${oc ? ` covering <b style="color:var(--lime)">${esc(oc)}</b>` : ' across London'}`;
    $('#results').innerHTML = list.length ? list.map(card).join('') : `<div class="empty"><h3>No instructors match yet</h3><p>Try another postcode, widen the price, or switch transmission. Covered areas include ${[...new Set(INSTRUCTORS.flatMap((i) => i.areas))].slice(0, 14).join(', ')}…</p></div>`;
    const p = new URLSearchParams();
    if (st.pc) p.set('pc', st.pc.toUpperCase());
    if (st.tx !== 'Any') p.set('tx', st.tx);
    if (st.gender !== 'Any') p.set('g', st.gender);
    if (st.max !== 45) p.set('max', st.max);
    if (st.lang !== 'Any') p.set('lang', st.lang);
    if (st.sort !== 'best') p.set('sort', st.sort);
    history.replaceState(null, '', '#/instructors' + (p.toString() ? '?' + p : ''));
    enhance();
  };
  form.addEventListener('input', run);
  form.addEventListener('submit', (e) => { e.preventDefault(); run(); });
  $('#sort').addEventListener('change', run);
  $('#reset').addEventListener('click', () => { location.hash = '#/instructors'; });
  $('#ftoggle').addEventListener('click', () => form.classList.toggle('open'));
  run();
}

const booking = { slots: [], pkg: 'single', week: 0, taken: [] };

function viewProfile(id) {
  const ins = byId(id);
  if (!ins) return viewNotFound();
  booking.slots = []; booking.pkg = 'single'; booking.week = 0; booking.taken = [];
  setTimeout(() => wireProfile(ins), 0);
  return `<section class="page"><div class="wrap">
    <div class="crumbs"><a href="#/">Home</a> / <a href="#/instructors">Instructors</a> / <span>${esc(ins.name)}</span></div>
    <div class="profile-hero reveal">
      ${avatar(ins, true)}
      <div><div class="chips" style="margin-bottom:10px"><span class="chip lime">${ins.transmission}</span><span class="chip">${esc(ins.gradeLabel)}</span>${ins.demo ? '<span class="chip demo">Demo profile</span>' : ''}</div>
      <h1>${esc(ins.name)}</h1>
      <div class="meta" style="margin-top:8px;font-size:15px"><span class="stars">★ ${ins.rating.toFixed(1)}</span><span>${ins.reviews} reviews</span><span>${ins.years} yr${ins.years > 1 ? 's' : ''} teaching</span><span>${ins.languages.join(' · ')}</span></div></div>
      <div class="profile-price" style="text-align:right"><div class="price"><b style="font-size:40px">${money(ins.rate)}</b><span> /hour</span></div><button class="btn btn-primary" id="jumpBook" style="margin-top:10px">Book a lesson</button></div>
    </div>
    <div class="profile-grid">
      <div>
        <div class="panel reveal"><h2>About ${esc(ins.name.split(' ')[0])}</h2><p style="color:#c2cad7">${esc(ins.bio)}</p>
          <div class="facts"><div class="fact"><b>${ins.passRate ? ins.passRate + '%' : 'New'}</b><span>Pass rate</span></div><div class="fact"><b>${ins.reviews}</b><span>Reviews</span></div><div class="fact"><b>${ins.years}</b><span>Years teaching</span></div><div class="fact"><b>${ins.grade}</b><span>DVSA grade</span></div></div>
          <div class="chips" style="margin-top:18px">${ins.badges.map((b) => `<span class="chip">✓ ${esc(b)}</span>`).join('')}</div>
        </div>
        <div class="panel reveal" id="book"><h2>Timetable — pick your lesson time</h2>
          <div class="tt-nav"><button id="prevW" aria-label="Previous week">‹</button><b id="wkLabel"></b><button id="nextW" aria-label="Next week">›</button></div>
          <div class="tt" id="tt"><p class="muted">Loading availability…</p></div>
          <div class="legend"><span><i></i>Available</span><span><i class="sel"></i>Selected</span><span><i class="taken"></i>Booked</span><span>Times shown are lesson start times (UK).</span></div>
        </div>
        <div class="panel reveal"><h2>Car</h2><div class="car-card">${carArt(ins)}<div><b style="font-size:18px">${ins.car.year} ${esc(ins.car.make)} ${esc(ins.car.model)}</b><p class="muted">${ins.car.colour} · ${ins.car.fuel} · ${ins.transmission} · Dual controls · Fully insured</p></div></div></div>
        <div class="panel reveal"><h2>Areas covered</h2><div class="areas">${ins.areas.map((a) => `<span class="chip lime">${a}</span>`).join('')}</div>
          <h2 style="margin-top:24px">Teaches</h2><div class="chips">${ins.teaches.map((t) => `<span class="chip">${esc(t)}</span>`).join('')}</div></div>
        <div class="panel reveal"><h2>Test centres & test package fees</h2>
          <p class="muted" style="margin-bottom:14px">Test package = use of ${esc(ins.name.split(' ')[0])}’s car for the test + a 1-hour warm-up lesson. DVSA test fee (${money(DVSA.testWeekday)} weekday / ${money(DVSA.testEveningWeekend)} evenings & weekends) is paid to DVSA separately.</p>
          <div class="table-wrap"><table><thead><tr><th>Test centre</th><th>Area</th><th>Test package</th></tr></thead><tbody>${ins.centres.map((cid, i) => { const c = centre(cid); return `<tr><td><b>${esc(c.name)}</b></td><td class="muted">${esc(c.area)} · ${c.postcode}</td><td class="from">${money(ins.testHire + i * 10)}</td></tr>`; }).join('')}</tbody></table></div>
        </div>
        <div class="panel reveal"><h2>Reviews <span class="stars" style="font-size:16px">★ ${ins.rating.toFixed(1)}</span></h2>${ins.reviewsList.map((r) => `<div class="review"><div class="review-head"><b>${esc(r.by)}</b><span class="stars">${'★'.repeat(r.stars)}<span class="muted" style="font-weight:500"> · ${new Date(r.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</span></span></div><p class="muted">${esc(r.text)}</p></div>`).join('')}</div>
      </div>
      <aside class="sticky"><div class="panel">
        <h2>Choose a package</h2>
        <div class="pkgs" id="pkgs">${PACKAGES.map((p) => { const pr = packagePrice(ins.rate, p); return `<label class="pkg ${p.id === 'single' ? 'on' : ''}"><input type="radio" name="pkg" value="${p.id}" ${p.id === 'single' ? 'checked' : ''}/><div class="pkg-main"><b>${p.label}${p.tag ? `<span class="tag">${p.tag}</span>` : ''}</b><span>${p.note}</span></div><div class="pkg-price"><b>${money(pr.price)}</b>${pr.saving ? `<s>${money(pr.full)}</s>` : ''}</div></label>`; }).join('')}</div>
        <div class="summary" id="sum"></div>
        <button class="btn btn-primary btn-block" id="toCheckout" disabled>Select a time slot</button>
        <p class="secure">${ICON.lock} Free cancellation up to 24h before</p>
      </div>${helpPanel()}</aside>
    </div>
  </div></section>`;
}

async function wireProfile(ins) {
  const ttEl = $('#tt');
  if (!ttEl) return;
  booking.taken = await getTaken(ins.id);

  const renderTT = () => {
    const start = new Date(); start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() + booking.week * 7);
    const end = new Date(start); end.setDate(start.getDate() + 6);
    $('#wkLabel').textContent = `${start.getDate()} ${MONTHS[start.getMonth()]} – ${end.getDate()} ${MONTHS[end.getMonth()]}`;
    $('#prevW').disabled = booking.week === 0;
    $('#nextW').disabled = booking.week >= 3;
    const minTime = Date.now() + 12 * 3600e3;
    ttEl.innerHTML = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(start); d.setDate(start.getDate() + i);
      const wd = (d.getDay() + 6) % 7;
      const hours = ins.schedule[wd] || [];
      const slots = hours.map((h) => {
        const s = `${dayKey(d)}T${pad(h)}`;
        const past = slotDate(s).getTime() < minTime;
        const taken = booking.taken.includes(s);
        if (past) return '';
        return `<button class="slot ${taken ? 'taken' : ''} ${booking.slots.includes(s) ? 'sel' : ''}" data-s="${s}" ${taken ? 'disabled aria-disabled="true"' : ''}>${hourLabel(h)}</button>`;
      }).join('');
      return `<div class="tt-day"><h4>${i === 0 && booking.week === 0 ? 'Today' : DAYS[wd]}<b>${d.getDate()}</b></h4>${slots || '<div class="tt-none">—</div>'}</div>`;
    }).join('');
  };

  const renderSum = () => {
    const p = PACKAGES.find((x) => x.id === booking.pkg);
    const pr = packagePrice(ins.rate, p);
    const btn = $('#toCheckout');
    $('#sum').innerHTML = `
      <div><span class="muted">Instructor</span><span>${esc(ins.name)}</span></div>
      <div><span class="muted">Package</span><span>${p.label}</span></div>
      <div><span class="muted">First lesson</span><span>${booking.slots[0] ? fmtSlot(booking.slots[0]) : '—'}</span></div>
      ${pr.saving ? `<div><span class="muted">You save</span><span style="color:var(--lime)">−${money(pr.saving)}</span></div>` : ''}
      <div class="total"><span>Total</span><span>${money(pr.price)}</span></div>`;
    btn.disabled = !booking.slots.length;
    btn.textContent = booking.slots.length ? `Continue — ${money(pr.price)}` : 'Select a time slot';
  };

  ttEl.addEventListener('click', (e) => {
    const b = e.target.closest('.slot');
    if (!b || b.disabled) return;
    const s = b.dataset.s;
    booking.slots = booking.slots[0] === s ? [] : [s];
    renderTT(); renderSum();
  });
  $('#prevW').onclick = () => { booking.week = Math.max(0, booking.week - 1); renderTT(); };
  $('#nextW').onclick = () => { booking.week = Math.min(3, booking.week + 1); renderTT(); };
  $('#pkgs').addEventListener('change', (e) => {
    booking.pkg = e.target.value;
    $$('.pkg').forEach((l) => l.classList.toggle('on', l.querySelector('input').checked));
    renderSum();
  });
  $('#toCheckout').onclick = () => { location.hash = `#/book/${ins.id}`; };
  $('#jumpBook').onclick = () => $('#book').scrollIntoView({ behavior: 'smooth', block: 'start' });
  renderTT(); renderSum();
}

function viewCheckout(id) {
  const ins = byId(id);
  if (!ins) return viewNotFound();
  if (!booking.slots.length) { setTimeout(() => { location.hash = '#/instructor/' + id; }, 0); return ''; }
  const p = PACKAGES.find((x) => x.id === booking.pkg);
  const pr = packagePrice(ins.rate, p);
  const m = me.get();
  setTimeout(() => wireCheckout(ins, p), 0);
  return `<section class="page"><div class="wrap" style="max-width:980px">
    <div class="crumbs"><a href="#/">Home</a> / <a href="#/instructor/${ins.id}">${esc(ins.name)}</a> / <span>Checkout</span></div>
    <h1 class="h2">Confirm your booking</h1>
    <div class="profile-grid" style="grid-template-columns:1fr 340px">
      <form class="panel" id="checkout" novalidate>
        <h2>Your details</h2>
        <div class="form-grid">
          <label class="field"><span>Full name</span><input class="input" name="name" required autocomplete="name" value="${esc(m.name || '')}"/></label>
          <label class="field"><span>Mobile</span><input class="input" name="phone" required autocomplete="tel" inputmode="tel" value="${esc(m.phone || '')}" placeholder="07…"/></label>
          <label class="field full"><span>Email</span><input class="input" name="email" type="email" required autocomplete="email" value="${esc(m.email || '')}"/></label>
          <label class="field full"><span>Pick-up address</span><input class="input" name="pickup" required autocomplete="street-address" placeholder="House number, street, postcode"/></label>
          <label class="field"><span>Provisional licence number (optional)</span><input class="input" name="licence" autocomplete="off" placeholder="Can be added later"/></label>
          <label class="field"><span>Experience</span><select class="input" name="level"><option>Complete beginner</option><option>Had a few lessons</option><option>Test ready</option><option>Refresher / full licence</option></select></label>
          <label class="field full"><span>Notes for your instructor</span><textarea class="input" name="notes" placeholder="Anything they should know?"></textarea></label>
          <label class="check full"><input type="checkbox" name="terms" required/> I agree to the 24-hour cancellation policy.</label>
        </div>
        <p id="err" style="color:var(--red);margin-top:14px;font-weight:700" role="alert"></p>
        <button class="btn btn-primary btn-block" style="margin-top:16px" type="submit">Pay ${money(pr.price)} & confirm</button>
        <p class="secure">${ICON.lock} Demo checkout — no card is charged. Connect Stripe to take real payments.</p>
      </form>
      <aside><div class="panel">
        <div style="display:flex;gap:12px;align-items:center">${avatar(ins)}<div><b>${esc(ins.name)}</b><p class="muted" style="font-size:13.5px">${ins.transmission} · ${ins.car.make} ${ins.car.model}</p></div></div>
        <div class="summary">
          <div><span class="muted">Package</span><span>${p.label}</span></div>
          <div><span class="muted">First lesson</span><span>${fmtSlot(booking.slots[0])}</span></div>
          <div><span class="muted">Hours</span><span>${p.hours}</span></div>
          ${pr.saving ? `<div><span class="muted">Discount</span><span style="color:var(--lime)">−${money(pr.saving)}</span></div>` : ''}
          <div class="total"><span>Total</span><span>${money(pr.price)}</span></div>
        </div>
        <p class="muted" style="font-size:13px">Remaining hours from a block stay in your account to book with ${esc(ins.name.split(' ')[0])} at any time.</p>
      </div></aside>
    </div>
  </div></section>`;
}

function wireCheckout(ins, p) {
  const f = $('#checkout');
  if (!f) return;
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = Object.fromEntries(new FormData(f));
    const err = $('#err');
    if (!fd.name.trim() || !fd.phone.trim() || !fd.pickup.trim()) return (err.textContent = 'Please fill in your name, mobile and pick-up address.');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(fd.email)) return (err.textContent = 'Please enter a valid email address.');
    if (!fd.terms) return (err.textContent = 'Please accept the cancellation policy.');
    err.textContent = '';
    const btn = f.querySelector('button[type=submit]');
    btn.disabled = true; btn.textContent = 'Confirming…';
    try {
      const b = await createBooking({ instructorId: ins.id, packageId: p.id, slots: booking.slots, name: fd.name.trim(), email: fd.email.trim(), phone: fd.phone.trim(), pickup: fd.pickup.trim(), level: fd.level, notes: fd.notes || '' });
      me.set({ name: fd.name.trim(), email: fd.email.trim(), phone: fd.phone.trim() });
      booking.slots = [];
      sessionStorage.setItem('steernest.last', JSON.stringify(b));
      location.hash = '#/confirmed/' + b.id;
    } catch (ex) {
      err.textContent = ex.message || 'Something went wrong. Please try again.';
      btn.disabled = false; btn.textContent = 'Try again';
    }
  });
}

function viewConfirmed(id) {
  let b; try { b = JSON.parse(sessionStorage.getItem('steernest.last')); } catch {}
  if (!b || b.id !== id) return `<section class="page"><div class="wrap"><div class="panel success"><h1 class="h2">Booking ${esc(id)}</h1><p class="lead" style="margin-inline:auto">See all your lessons on the My lessons page.</p><a class="btn btn-primary" style="margin-top:20px" href="#/bookings">My lessons</a></div></div></section>`;
  const ins = byId(b.instructorId);
  updateCount();
  return `<section class="page"><div class="wrap" style="max-width:720px"><div class="panel success">
    <div class="success-ico">${ICON.check}</div>
    <p class="kicker">Booking confirmed · ${esc(b.id)}</p>
    <h1 class="h2" style="font-size:clamp(28px,4vw,44px)">You’re booked in with ${esc(ins.name.split(' ')[0])}!</h1>
    <p class="lead" style="margin-inline:auto">First lesson: <b style="color:var(--text)">${fmtSlot(b.slots[0])}</b>. ${esc(ins.name.split(' ')[0])} will pick you up from ${esc(b.pickup)}. A confirmation has been saved to your account (${esc(b.email)}).</p>
    <div style="display:flex;gap:10px;justify-content:center;margin-top:26px;flex-wrap:wrap"><a class="btn btn-primary" href="#/bookings">View my lessons</a><a class="btn btn-ghost" href="${icsLink(b, ins)}" download="steernest-lesson.ics">Add to calendar</a></div>
  </div></div></section>`;
}

function icsLink(b, ins) {
  const d = slotDate(b.slots[0]);
  const f = (x) => `${x.getFullYear()}${pad(x.getMonth() + 1)}${pad(x.getDate())}T${pad(x.getHours())}0000`;
  const e = new Date(d.getTime() + Math.min(2, b.hours || 1) * 3600e3);
  const ics = `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//SteerNest//EN\r\nBEGIN:VEVENT\r\nUID:${b.id}@steernest\r\nDTSTART;TZID=Europe/London:${f(d)}\r\nDTEND;TZID=Europe/London:${f(e)}\r\nSUMMARY:Driving lesson with ${ins.name}\r\nLOCATION:${b.pickup}\r\nEND:VEVENT\r\nEND:VCALENDAR`;
  return 'data:text/calendar;charset=utf-8,' + encodeURIComponent(ics);
}

function viewBookings() {
  const m = me.get();
  setTimeout(() => wireBookings(m.email), 0);
  return `<section class="page"><div class="wrap" style="max-width:900px">
    <div class="crumbs"><a href="#/">Home</a> / <span>My lessons</span></div>
    <h1 class="h2">My lessons</h1>
    <form class="search" id="lookup" style="margin:26px 0 30px;max-width:none"><label class="search-field"><span class="sr">Email</span><input name="email" type="email" required placeholder="Email used to book" value="${esc(m.email || '')}" style="text-transform:none"/></label><button class="btn btn-primary">Find my bookings</button></form>
    <div id="blist"></div>
  </div></section>`;
}

async function wireBookings(email) {
  const f = $('#lookup');
  if (!f) return;
  const show = async (em) => {
    const el = $('#blist');
    if (!em) { el.innerHTML = `<div class="empty"><h3>No bookings yet</h3><p>Enter the email you booked with, or <a href="#/instructors" style="color:var(--lime)">find an instructor</a>.</p></div>`; return; }
    el.innerHTML = '<p class="muted">Loading…</p>';
    const list = (await listBookings(em)).sort((a, b) => a.slots[0].localeCompare(b.slots[0]));
    if (!list.length) { el.innerHTML = `<div class="empty"><h3>No bookings for ${esc(em)}</h3><p><a href="#/instructors" style="color:var(--lime)">Find an instructor</a> to book your first lesson.</p></div>`; return; }
    el.innerHTML = list.map((b) => {
      const ins = byId(b.instructorId); const d = slotDate(b.slots[0]);
      const canCancel = b.status !== 'cancelled' && d.getTime() - Date.now() > 24 * 3600e3;
      return `<div class="booking"><div class="when"><span>${MONTHS[d.getMonth()]}</span><b>${d.getDate()}</b><span>${hourLabel(d.getHours())}</span></div>
        <div><b>${esc(ins ? ins.name : b.instructorId)}</b> <span class="status ${b.status === 'cancelled' ? 'cancel' : ''}">${b.status}</span><p class="muted" style="font-size:14px">${b.hours}h package · ${money(b.price)} · Pick-up: ${esc(b.pickup)} · Ref ${esc(b.id)}</p></div>
        <div>${canCancel ? `<button class="btn btn-ghost btn-sm" data-cancel="${b.id}">Cancel</button>` : ins ? `<a class="btn btn-ghost btn-sm" href="#/instructor/${ins.id}">Book again</a>` : ''}</div></div>`;
    }).join('');
    $$('[data-cancel]', el).forEach((btn) => btn.onclick = async () => {
      btn.disabled = true;
      try { await cancelBooking(btn.dataset.cancel, em); toast('Lesson cancelled — credit returned to your account'); show(em); updateCount(); }
      catch (e) { toast(e.message); btn.disabled = false; }
    });
  };
  f.addEventListener('submit', (e) => { e.preventDefault(); const em = new FormData(f).get('email'); me.set({ ...me.get(), email: em }); show(em); });
  show(email);
}

function viewCentres() {
  return `<section class="page"><div class="wrap">
    <div class="crumbs"><a href="#/">Home</a> / <span>Test centres</span></div>
    <p class="kicker">Practical test</p><h1 class="h2">Test centres & fees</h1>
    <p class="lead">The test package is your instructor’s car for the test plus a warm-up lesson. You book and pay the DVSA test fee yourself on GOV.UK.</p>
    <div class="price-grid" style="margin:34px 0">
      <div class="price-card"><span class="muted">DVSA car test · weekday</span><div class="amount">${money(DVSA.testWeekday)}</div><p class="muted">Paid to DVSA</p></div>
      <div class="price-card"><span class="muted">Evenings, weekends, bank hols</span><div class="amount">${money(DVSA.testEveningWeekend)}</div><p class="muted">Paid to DVSA</p></div>
      <div class="price-card"><span class="muted">Theory test</span><div class="amount">${money(DVSA.theory)}</div><p class="muted">Paid to DVSA</p></div>
      <div class="price-card hot"><span class="muted">Test package with instructor</span><div class="amount">from ${money(Math.min(...INSTRUCTORS.map((i) => i.testHire)))}</div><a class="btn btn-primary btn-sm" href="https://www.gov.uk/book-driving-test" target="_blank" rel="noopener">Book DVSA test ↗</a></div>
    </div>
    <div class="table-wrap"><table><thead><tr><th>Test centre</th><th>Area</th><th>Instructors</th><th>Test package from</th><th></th></tr></thead><tbody>
    ${TEST_CENTRES.map((c) => { const list = INSTRUCTORS.filter((i) => i.centres.includes(c.id)); const from = list.length ? Math.min(...list.map((i) => i.testHire + i.centres.indexOf(c.id) * 10)) : null;
      return `<tr><td><b>${esc(c.name)}</b></td><td class="muted">${esc(c.area)} · ${c.postcode}</td><td>${list.length ? list.map((i) => `<a href="#/instructor/${i.id}" class="chip" style="display:inline-block;margin:2px">${esc(i.name.split(' ')[0])}</a>`).join('') : '<span class="muted">Coming soon</span>'}</td><td class="from">${from ? money(from) : '—'}</td><td>${list.length ? `<a class="btn btn-ghost btn-sm" href="#/instructors?pc=${c.postcode}">Find</a>` : ''}</td></tr>`; }).join('')}
    </tbody></table></div>
    <p class="muted" style="margin-top:14px;font-size:13px">DVSA fees from <a href="${DVSA.source}" target="_blank" rel="noopener" style="color:var(--lime)">GOV.UK</a>. Instructor test package prices are set by each instructor.</p>
  </div></section>`;
}

function viewPricing() {
  const rate = 35;
  setTimeout(() => {
    const r = $('#calcRate'), h = $('#calcHours');
    if (!r) return;
    const upd = () => {
      const hours = +h.value, rt = +r.value;
      const off = hours >= 20 ? 10 : hours >= 10 ? 6 : 0;
      const total = Math.round(rt * hours * (1 - off / 100));
      $('#calcOut').textContent = money(total);
      $('#calcInfo').textContent = `${hours} hours at ${money(rt)}/h${off ? ` with ${off}% block discount (save ${money(rt * hours - total)})` : ''}`;
      $('#hOut').textContent = hours; $('#rOut').textContent = money(rt);
    };
    r.oninput = h.oninput = upd; upd();
  }, 0);
  return `<section class="page"><div class="wrap">
    <div class="crumbs"><a href="#/">Home</a> / <span>Prices & packages</span></div>
    <p class="kicker">Transparent pricing</p><h1 class="h2">Prices & packages</h1>
    <p class="lead">Every instructor sets their own hourly rate. Example prices below at ${money(rate)}/hour — block discounts apply automatically at checkout.</p>
    <div class="price-grid" style="margin-top:40px">
      ${PACKAGES.map((p) => { const pr = packagePrice(rate, p); return `<div class="price-card ${p.id === 'ten' ? 'hot' : ''} reveal">${p.tag ? `<span class="tag" style="position:absolute;top:18px;right:18px">${p.tag}</span>` : ''}<span class="muted">${p.label}</span><div class="amount">${money(pr.price)}</div>${pr.saving ? `<p class="muted"><s>${money(pr.full)}</s> · save ${money(pr.saving)}</p>` : `<p class="muted">${money(rate)} per hour</p>`}<ul><li>${p.hours} hour${p.hours > 1 ? 's' : ''} of tuition</li><li>Pick-up & drop-off</li><li>Dual-controlled car</li><li>Online progress tracking</li>${p.hours >= 10 ? '<li>Use hours with any instructor</li>' : ''}</ul><a class="btn ${p.id === 'ten' ? 'btn-primary' : 'btn-ghost'} btn-block" href="#/instructors">Choose instructor</a></div>`; }).join('')}
    </div>
    <div class="panel calc reveal"><div><h2>Lesson cost calculator</h2>
      <label class="field" style="margin-top:14px"><span>Hourly rate: <b id="rOut" style="color:var(--text)"></b></span><input type="range" id="calcRate" min="30" max="45" value="${rate}"/></label>
      <label class="field" style="margin-top:18px"><span>Hours: <b id="hOut" style="color:var(--text)"></b> <span class="muted">(DVSA says learners need around 45 hours on average)</span></span><input type="range" id="calcHours" min="1" max="50" value="20"/></label></div>
      <div style="align-self:center"><p class="muted">Estimated total</p><div class="calc-out" id="calcOut"></div><p class="muted" id="calcInfo"></p></div></div>
  </div></section>`;
}

function viewJoin() {
  setTimeout(() => {
    const f = $('#joinForm');
    if (!f) return;
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const d = Object.fromEntries(new FormData(f));
      if (!d.name || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d.email || '') || !d.phone || !d.areas) { $('#jerr').textContent = 'Please complete name, email, phone and areas.'; return; }
      const btn = f.querySelector('button'); btn.disabled = true; btn.textContent = 'Sending…';
      try { await sendApplication(d); f.outerHTML = `<div class="panel success"><div class="success-ico">${ICON.check}</div><h2 class="h2" style="font-size:32px">Application received</h2><p class="lead" style="margin-inline:auto">Thanks ${esc(d.name.split(' ')[0])}! We’ll check your ADI/PDI badge and DBS, then help you build your profile.</p></div>`; }
      catch (ex) { $('#jerr').textContent = ex.message; btn.disabled = false; btn.textContent = 'Apply to join'; }
    });
  }, 0);
  return `<section class="page"><div class="wrap">
    <div class="crumbs"><a href="#/">Home</a> / <span>For instructors</span></div>
    <div class="cta" style="margin-bottom:30px"><div><p class="kicker">For driving instructors</p><h2 style="margin-top:12px">Fill your diary.<br/>Keep your freedom.</h2><p class="lead">Set your own prices, areas and hours. Learners find you, book and pay online — you just teach.</p></div>
    <div class="steps" style="grid-template-columns:1fr;gap:10px">${[['Set your own rate', 'Charge what you like per hour and per test centre.'], ['Live timetable', 'Open slots, learners book them instantly.'], ['Weekly payouts', 'Paid straight to your bank every week.']].map(([h, p]) => `<div class="step" style="padding:18px"><h3 style="font-size:17px;margin:0">${h}</h3><p>${p}</p></div>`).join('')}</div></div>
    <form class="panel" id="joinForm" style="max-width:900px">
      <h2>Apply to join SteerNest</h2>
      <div class="form-grid">
        <label class="field"><span>Full name</span><input class="input" name="name" required/></label>
        <label class="field"><span>Email</span><input class="input" name="email" type="email" required/></label>
        <label class="field"><span>Mobile</span><input class="input" name="phone" required inputmode="tel"/></label>
        <label class="field"><span>Grade</span><select class="input" name="grade"><option>ADI (fully qualified)</option><option>PDI (trainee licence)</option></select></label>
        <label class="field"><span>Transmission</span><select class="input" name="transmission"><option>Automatic</option><option>Manual</option><option>Both</option></select></label>
        <label class="field"><span>Hourly rate (£)</span><input class="input" name="rate" type="number" min="20" max="80" value="35"/></label>
        <label class="field full"><span>Postcode areas you cover</span><input class="input" name="areas" required placeholder="e.g. E1, E2, E3, IG1"/></label>
        <label class="field full"><span>Car (make, model, year)</span><input class="input" name="car" placeholder="e.g. Toyota Corolla Hybrid 2022"/></label>
        <label class="field full"><span>About you</span><textarea class="input" name="bio" placeholder="Your teaching style, languages, specialities…"></textarea></label>
      </div>
      <p id="jerr" style="color:var(--red);margin-top:12px;font-weight:700" role="alert"></p>
      <button class="btn btn-primary" style="margin-top:12px">Apply to join</button>
    </form>
  </div></section>`;
}

function helpPanel() {
  return `<div class="panel" style="margin-top:18px"><h2>Need help?</h2><p class="muted" style="font-size:14.5px">Our assistant answers instantly, and our team replies ${CONTACT.hours}.</p>
    <div class="contact-strip"><button class="btn btn-primary btn-sm" data-open-chat>Chat now</button><a class="btn btn-ghost btn-sm" href="tel:${CONTACT.phoneIntl}">Call ${CONTACT.phone}</a><a class="btn btn-ghost btn-sm" href="https://wa.me/${CONTACT.whatsapp}" target="_blank" rel="noopener">WhatsApp</a></div></div>`;
}

/* ============ Admin (bookings, applications, live chat) ============ */
const AK = 'steernest.admin';
function viewAdmin() {
  setTimeout(wireAdmin, 0);
  return `<section class="page"><div class="wrap">
    <p class="kicker">Admin</p><h1 class="h2">SteerNest dashboard</h1>
    <form class="search" id="akForm" style="max-width:560px;margin-top:24px"><label class="search-field"><span class="sr">Admin key</span><input type="password" name="k" placeholder="Admin key" style="text-transform:none" autocomplete="current-password"/></label><button class="btn btn-primary">Open</button></form>
    <div id="adminBody"></div></div></section>`;
}

async function wireAdmin() {
  const f = $('#akForm'); if (!f) return;
  let key = sessionStorage.getItem(AK) || '';
  let tab = 'chats', data = null, conv = null, poll;
  const call = async (path, opts = {}) => {
    const r = await fetch('/api/admin' + path, { ...opts, headers: { 'Content-Type': 'application/json', 'x-admin-key': key } });
    const j = await r.json(); if (!r.ok) throw new Error(j.error || 'Failed'); return j;
  };
  const fmt = (d) => d ? new Date(d).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
  async function load() {
    try { data = await call(''); f.hidden = true; sessionStorage.setItem(AK, key); render(); }
    catch (e) { $('#adminBody').innerHTML = `<p style="color:var(--red);margin-top:16px;font-weight:700">${esc(e.message)}</p>`; f.hidden = false; }
  }
  function render() {
    const waiting = data.conversations.filter((c) => c.needsHuman).length;
    const body = $('#adminBody');
    body.innerHTML = `<div class="admin-tabs">${[['chats', `Live chat${waiting ? ` (${waiting} waiting)` : ''}`], ['bookings', `Bookings (${data.bookings.length})`], ['apps', `Instructor applications (${data.applications.length})`]].map(([t, l]) => `<button data-t="${t}" class="${tab === t ? 'on' : ''}">${l}</button>`).join('')}<button id="refresh">↻ Refresh</button><span class="muted" style="align-self:center;font-size:13px">Storage: ${esc(data.storage)}</span></div><div id="tabBody"></div>`;
    $$('[data-t]', body).forEach((b) => b.onclick = () => { tab = b.dataset.t; render(); });
    $('#refresh').onclick = load;
    const tb = $('#tabBody');
    if (tab === 'bookings') {
      tb.innerHTML = data.bookings.length ? `<div class="table-wrap"><table><thead><tr><th>Ref</th><th>Lesson</th><th>Instructor</th><th>Learner</th><th>Package</th><th>Status</th></tr></thead><tbody>${data.bookings.map((b) => `<tr><td>${esc(b.id)}</td><td>${fmtSlot(b.slots[0])}</td><td>${esc(byId(b.instructorId)?.name || b.instructorId)}</td><td><b>${esc(b.name)}</b><br/><span class="muted">${esc(b.email)} · ${esc(b.phone)}<br/>${esc(b.pickup)}</span></td><td>${b.hours}h · ${money(b.price)}</td><td><span class="status ${b.status === 'cancelled' ? 'cancel' : ''}">${b.status}</span></td></tr>`).join('')}</tbody></table></div>` : '<div class="empty"><h3>No bookings yet</h3></div>';
    } else if (tab === 'apps') {
      tb.innerHTML = data.applications.length ? `<div class="table-wrap"><table><thead><tr><th>Name</th><th>Contact</th><th>Grade</th><th>Areas</th><th>Rate</th><th>Car</th><th>Sent</th></tr></thead><tbody>${data.applications.map((a) => `<tr><td><b>${esc(a.name)}</b></td><td class="muted">${esc(a.email)}<br/>${esc(a.phone)}</td><td>${esc(a.grade)} · ${esc(a.transmission)}</td><td>${esc(a.areas)}</td><td>${a.rate ? money(a.rate) : ''}</td><td>${esc(a.car)}</td><td class="muted">${fmt(a.createdAt)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty"><h3>No applications yet</h3></div>';
    } else {
      tb.innerHTML = `<div class="admin-chat"><div class="conv-list">${data.conversations.length ? data.conversations.map((c) => `<button class="conv ${conv === c.id ? 'on' : ''}" data-c="${esc(c.id)}"><b><span>${esc(c.name || 'Visitor ' + c.id.slice(-4))}</span>${c.needsHuman ? '<span class="flag">Needs reply</span>' : ''}</b><span>${esc(c.last || '')}</span><span>${fmt(c.updatedAt)} · ${c.count} msgs</span></button>`).join('') : '<div class="empty">No chats yet</div>'}</div>
        <div class="admin-thread"><div class="chat-log" id="aLog"><p class="muted">Select a conversation</p></div>
        <form class="chat-form" id="aForm"><input placeholder="Reply as SteerNest team…" ${conv ? '' : 'disabled'}/><button aria-label="Send">→</button></form></div></div>`;
      $$('[data-c]', tb).forEach((b) => b.onclick = () => { conv = b.dataset.c; render(); });
      if (conv) openConv();
    }
  }
  async function openConv() {
    clearInterval(poll);
    const draw = async () => {
      const el = $('#aLog'); if (!el) return clearInterval(poll);
      const { messages } = await call('/chats/' + conv);
      el.innerHTML = messages.map((m) => `<div class="msg ${m.role === 'user' ? 'bot' : m.role === 'agent' ? 'user' : 'agent'}"><small>${m.role === 'user' ? 'Customer' : m.role === 'agent' ? 'You' : 'AI assistant'} · ${fmt(m.at)}</small><p>${esc(m.text).replace(/\n/g, '<br>')}</p></div>`).join('');
      el.scrollTop = el.scrollHeight;
    };
    await draw(); poll = setInterval(draw, 6000);
    $('#aForm').onsubmit = async (e) => {
      e.preventDefault(); const i = e.target.querySelector('input'); const t = i.value.trim(); if (!t) return;
      i.value = ''; await call(`/chats/${conv}/reply`, { method: 'POST', body: JSON.stringify({ message: t }) }); await draw();
      const c = data.conversations.find((x) => x.id === conv); if (c) c.needsHuman = false;
    };
  }
  f.onsubmit = (e) => { e.preventDefault(); key = new FormData(f).get('k'); load(); };
  if (key) load();
  addEventListener('hashchange', () => clearInterval(poll), { once: true });
}

function viewNotFound() {
  return `<section class="page"><div class="wrap"><div class="empty" style="margin-top:40px"><h3>Page not found</h3><p>That road doesn’t exist. <a href="#/" style="color:var(--lime)">Back home</a></p></div></div></section>`;
}

/* ============ Router ============ */
let scene = null;
const hero = $('#hero');

function route() {
  const [path, qs] = (location.hash.slice(1) || '/').split('?');
  const q = new URLSearchParams(qs || '');
  const parts = path.split('/').filter(Boolean);
  const isHome = parts.length === 0;
  hero.hidden = !isHome;
  if (scene) isHome ? scene.resume() : scene.pause();

  let html;
  switch (parts[0]) {
    case undefined: html = viewHome(); break;
    case 'instructors': html = viewInstructors(q); break;
    case 'instructor': html = viewProfile(parts[1]); break;
    case 'book': html = viewCheckout(parts[1]); break;
    case 'confirmed': html = viewConfirmed(parts[1]); break;
    case 'bookings': html = viewBookings(); break;
    case 'test-centres': html = viewCentres(); break;
    case 'pricing': html = viewPricing(); break;
    case 'join': html = viewJoin(); break;
    case 'faq': html = viewFaq(); break;
    case 'admin': html = viewAdmin(); break;
    default: html = viewNotFound();
  }
  app.innerHTML = html;
  $$('[data-nav]').forEach((a) => a.classList.toggle('active', a.dataset.nav === parts[0] || (a.dataset.nav === 'instructors' && parts[0] === 'instructor')));
  $('#navLinks').classList.remove('open');
  $('#burger').setAttribute('aria-expanded', 'false');
  const titles = { instructors: 'Find driving instructors', instructor: byId(parts[1])?.name, 'test-centres': 'Test centres & fees', pricing: 'Prices & packages', join: 'For instructors', bookings: 'My lessons', faq: 'FAQ', book: 'Checkout' };
  document.title = (titles[parts[0]] ? titles[parts[0]] + ' — ' : '') + 'SteerNest — Find, compare & book driving instructors';
  scrollTo({ top: 0, behavior: 'instant' });
  enhance();
}

let io;
function enhance() {
  io ||= new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px' });
  $$('.reveal:not(.in)').forEach((el) => io.observe(el));
  if (matchMedia('(hover: hover) and (prefers-reduced-motion: no-preference)').matches) {
    $$('[data-tilt]:not([data-tilted])').forEach((el) => {
      el.dataset.tilted = 1;
      el.addEventListener('pointermove', (e) => {
        const r = el.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
        el.style.transform = `perspective(900px) rotateY(${x * 7}deg) rotateX(${-y * 7}deg) translateY(-4px)`;
      });
      el.addEventListener('pointerleave', () => { el.style.transform = ''; });
    });
  }
}

async function updateCount() {
  const em = me.get().email;
  const el = $('#bookCount');
  if (!em) return;
  try {
    const n = (await listBookings(em)).filter((b) => b.status !== 'cancelled' && slotDate(b.slots[0]) > new Date()).length;
    el.textContent = n; el.hidden = !n;
  } catch {}
}

/* ============ Boot ============ */
$('#year').textContent = new Date().getFullYear();
$('#heroSearch').addEventListener('submit', (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  const p = new URLSearchParams();
  if (fd.get('pc')) p.set('pc', fd.get('pc').toUpperCase());
  p.set('tx', fd.get('tx'));
  location.hash = '#/instructors?' + p;
});
$('#burger').addEventListener('click', (e) => {
  const open = $('#navLinks').classList.toggle('open');
  e.currentTarget.setAttribute('aria-expanded', open);
});
addEventListener('scroll', () => $('#nav').classList.toggle('scrolled', scrollY > 20), { passive: true });
addEventListener('hashchange', route);
route();
updateCount();
initChat();

// Load the 3D scene without blocking the rest of the site
import('./scene.js')
  .then((m) => { scene = m.initScene($('#scene')); if (!hero.hidden) scene.resume(); else scene.pause(); })
  .catch((e) => console.warn('3D scene unavailable:', e.message));
