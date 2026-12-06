// Floating chat widget: AI auto-reply + hand-over to a real person + call/WhatsApp.
import { CONTACT } from './data.js';

const KEY = 'steernest.chat.v1';
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const linkify = (s) => esc(s).replace(/\n/g, '<br>').replace(/(07\d{3} ?\d{6})/g, `<a href="tel:${CONTACT.phoneIntl}">$1</a>`);

function state() {
  let s; try { s = JSON.parse(localStorage.getItem(KEY)); } catch {}
  if (!s || !s.id) s = { id: 'c' + crypto.getRandomValues(new Uint32Array(3)).join('').slice(0, 20), msgs: [], last: 0 };
  return s;
}
const save = (s) => { try { localStorage.setItem(KEY, JSON.stringify({ ...s, msgs: s.msgs.slice(-60) })); } catch {} };

export function initChat() {
  const s = state();
  const root = document.createElement('div');
  root.className = 'chat';
  root.innerHTML = `
    <button class="chat-fab" aria-label="Open chat" aria-expanded="false">
      <svg class="i-open" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z"/><path d="M8.5 11h.01M12 11h.01M15.5 11h.01" stroke-width="3"/></svg>
      <svg class="i-close" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>
      <span class="chat-badge" hidden>1</span>
    </button>
    <section class="chat-panel" role="dialog" aria-label="SteerNest chat" hidden>
      <header class="chat-head">
        <div class="chat-ava"><svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="15" fill="none" stroke="currentColor" stroke-width="3.5"/><circle cx="20" cy="20" r="4" fill="currentColor"/><path d="M6 18h10M24 18h10M20 24v10" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/></svg></div>
        <div><b>SteerNest Support</b><span><i class="online"></i>AI assistant · team replies ${CONTACT.hours}</span></div>
      </header>
      <div class="chat-contact">
        <a href="tel:${CONTACT.phoneIntl}" class="cc"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/></svg>Call ${CONTACT.phone}</a>
        <a href="https://wa.me/${CONTACT.whatsapp}?text=${encodeURIComponent('Hi SteerNest, I have a question about driving lessons')}" target="_blank" rel="noopener" class="cc wa"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm5.3 14.1c-.2.6-1.3 1.2-1.8 1.3-.5 0-1 .2-3.3-.7-2.8-1.1-4.6-4-4.7-4.2-.1-.2-1.1-1.5-1.1-2.9s.7-2 1-2.3c.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.8 2c.1.2.1.4 0 .5l-.4.6-.4.4c-.1.2-.3.3-.1.6.2.3.8 1.3 1.7 2.1 1.2 1 2.1 1.3 2.4 1.5.3.1.5.1.6-.1l.9-1.1c.2-.3.4-.2.6-.1l1.9.9c.3.1.5.2.5.3.1.2.1.7-.1 1.3Z"/></svg>WhatsApp</a>
      </div>
      <div class="chat-log" aria-live="polite"></div>
      <div class="chat-chips"></div>
      <form class="chat-form">
        <label class="sr" for="chatIn">Message</label>
        <input id="chatIn" autocomplete="off" maxlength="1000" placeholder="Ask anything… e.g. instructors in E14?" />
        <button aria-label="Send"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button>
      </form>
      <p class="chat-foot">Replies are from our AI assistant until a team member joins. <button class="link human-btn">Talk to a person</button></p>
    </section>`;
  document.body.appendChild(root);

  const fab = root.querySelector('.chat-fab');
  const panel = root.querySelector('.chat-panel');
  const log = root.querySelector('.chat-log');
  const chips = root.querySelector('.chat-chips');
  const form = root.querySelector('.chat-form');
  const input = root.querySelector('input');
  const badge = root.querySelector('.chat-badge');
  let open = false, poll = null, busy = false;

  const CHIPS = ['Prices & discounts', 'Test centre fees', 'Instructors near E1', 'How do I book?', 'Cancel a lesson', 'Female instructor'];

  function render() {
    const welcome = { role: 'bot', text: 'Hi 👋 I’m the SteerNest assistant. Ask me about prices, instructors in your area, test centres or bookings — or tap a question below.' };
    const all = [welcome, ...s.msgs];
    log.innerHTML = all.map((m) => `<div class="msg ${m.role}">${m.role === 'agent' ? '<small>SteerNest team</small>' : ''}<p>${linkify(m.text)}</p></div>`).join('') + (busy ? '<div class="msg bot typing"><p><i></i><i></i><i></i></p></div>' : '');
    log.scrollTop = log.scrollHeight;
    chips.innerHTML = s.msgs.length < 2 ? CHIPS.map((c) => `<button type="button">${c}</button>`).join('') : '';
  }

  function add(list) {
    for (const m of list) {
      if (m.id && s.msgs.some((x) => x.id === m.id)) continue;
      s.msgs.push({ id: m.id, role: m.role, text: m.text });
      if (m.id) s.last = Math.max(s.last, m.id);
      if (!open && m.role !== 'user') { badge.hidden = false; badge.textContent = '1'; }
    }
    save(s); render();
  }

  async function sendMsg(text) {
    if (!text.trim() || busy) return;
    const temp = { role: 'user', text };
    s.msgs.push(temp); busy = true; render();
    try {
      const r = await fetch('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ conversationId: s.id, message: text }) });
      const j = await r.json();
      s.msgs.splice(s.msgs.indexOf(temp), 1);
      busy = false;
      if (!r.ok) { add([temp, { role: 'bot', text: j.error || `Sorry, something went wrong. Call us on ${CONTACT.phone}.` }]); return; }
      add(j.messages);
    } catch {
      busy = false;
      s.msgs.splice(s.msgs.indexOf(temp), 1);
      add([temp, { role: 'bot', text: `I can’t connect right now. Please call or WhatsApp ${CONTACT.phone}.` }]);
    }
  }

  async function check() {
    try {
      const r = await fetch(`/api/chat/${s.id}?after=${s.last}`);
      if (r.ok) { const j = await r.json(); if (j.messages?.length) add(j.messages); }
    } catch {}
  }

  function toggle(v = !open) {
    open = v;
    panel.hidden = !open;
    root.classList.toggle('open', open);
    fab.setAttribute('aria-expanded', open);
    fab.setAttribute('aria-label', open ? 'Close chat' : 'Open chat');
    if (open) { badge.hidden = true; render(); setTimeout(() => input.focus(), 50); check(); poll = setInterval(check, 6000); }
    else clearInterval(poll);
  }

  fab.addEventListener('click', () => toggle());
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && open) toggle(false); });
  form.addEventListener('submit', (e) => { e.preventDefault(); const t = input.value; input.value = ''; sendMsg(t); });
  chips.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) sendMsg(b.textContent); });
  root.querySelector('.human-btn').addEventListener('click', async () => {
    try {
      const r = await fetch('/api/chat/human', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ conversationId: s.id }) });
      if (r.ok) add((await r.json()).messages);
    } catch { add([{ role: 'bot', text: `Please call or WhatsApp ${CONTACT.phone}.` }]); }
  });
  document.addEventListener('click', (e) => { const t = e.target.closest('[data-open-chat]'); if (t) { e.preventDefault(); toggle(true); } });

  // pick up any team replies that arrived while away
  if (s.msgs.length) check();
  render();
}
