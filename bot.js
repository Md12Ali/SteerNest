// SteerNest assistant: answers customer questions.
// Uses Claude (Anthropic API) when ANTHROPIC_API_KEY is set; otherwise a built-in
// knowledge-base assistant that answers from the site's own data.
import { INSTRUCTORS, TEST_CENTRES, PACKAGES, DVSA, FAQ, CONTACT, packagePrice } from './js/data.js';

const money = (n) => '£' + n;
const minRate = Math.min(...INSTRUCTORS.map((i) => i.rate));
const maxRate = Math.max(...INSTRUCTORS.map((i) => i.rate));

const HUMAN_MSG = `I’ve passed this to our team — someone will reply here as soon as possible (${CONTACT.hours}). If it’s urgent, call or WhatsApp us on ${CONTACT.phone}.`;

function pcMatches(text) {
  const m = text.toUpperCase().match(/\b([A-Z]{1,2}\d{1,2}[A-Z]?)(\s*\d[A-Z]{2})?\b/g) || [];
  return m.map((x) => x.trim().split(/\s+/)[0]).filter((x) => /\d/.test(x));
}

function instructorsFor(oc) {
  return INSTRUCTORS.filter((i) => i.areas.some((a) => a === oc || (oc.startsWith(a) && !/\d/.test(oc[a.length] || '0'))));
}

const listIns = (list) => list.map((i) => `• ${i.name} — ${i.transmission}, ${money(i.rate)}/h, ★${i.rating}`).join('\n');

const RULES = [
  { k: /\b(bengali|bangla|bangali|sylheti|hindi|urdu|gujarati|spanish|portuguese|french|twi|language)\b/i, a: (t) => { const lang = /bangla|bangali/i.test(t) ? 'Bengali' : ['Bengali', 'Sylheti', 'Hindi', 'Urdu', 'Gujarati', 'Spanish', 'Portuguese', 'French', 'Twi'].find((l) => t.toLowerCase().includes(l.toLowerCase().slice(0, 5))) || 'Bengali'; const l = INSTRUCTORS.filter((i) => i.languages.includes(lang)); return l.length ? `Instructors who speak ${lang}:\n${listIns(l)}` : `No instructors list ${lang} yet. You can filter by language on “Find instructors”.`; } },
  { k: /\b(human|real person|a person|agent|staff|someone|call me back|speak to|talk to)\b/i, human: true, a: () => HUMAN_MSG },
  { k: /\b(phone|number|contact|whatsapp|call|email)\b/i, a: () => `You can call or WhatsApp us on ${CONTACT.phone} (${CONTACT.hours}), or email ${CONTACT.email}. You can also keep chatting here and our team will reply.` },
  { k: /\b(cancel|reschedul|refund|move my lesson|change my lesson)\b/i, a: () => 'You can cancel any lesson 24 hours or more before it starts and the credit goes back to your account. Go to “My lessons”, enter your booking email and press Cancel. Inside 24 hours, please call us and we’ll do our best to help.' },
  { k: /\b(test (centre|center)|test fee|dvsa|practical test|test package|exam)\b/i, a: () => `DVSA charges ${money(DVSA.testWeekday)} for a weekday car test and ${money(DVSA.testEveningWeekend)} for evenings, weekends and bank holidays (theory test ${money(DVSA.theory)}). You book that on GOV.UK. The instructor’s test package (their car for the test + a 1-hour warm-up) starts from ${money(Math.min(...INSTRUCTORS.map((i) => i.testHire)))} — see the Test centres page for each centre’s price. Centres we cover: ${TEST_CENTRES.slice(0, 8).map((c) => c.name.split(' (')[0]).join(', ')} and more.` },
  { k: /\b(price|cost|how much|fee|cheap|rate|discount|package|offer|deal|block)\b/i, a: () => { const p10 = packagePrice(35, PACKAGES[2]), p20 = packagePrice(35, PACKAGES[3]); return `Lessons are ${money(minRate)}–${money(maxRate)} per hour depending on the instructor (most are £35). Block discounts apply automatically: 10 hours saves 6% (e.g. ${money(p10.price)} instead of ${money(p10.full)}), 20 hours saves 10% (${money(p20.price)} instead of ${money(p20.full)}).`; } },
  { k: /\b(book|booking|reserve|slot|available|availability|timetable|schedule)\b/i, a: () => 'To book: open “Find instructors”, enter your postcode, open an instructor’s profile, tap a free time on their timetable, choose a package and confirm. You’ll get a booking reference straight away.' },
  { k: /\b(automatic|auto|manual|gear)\b/i, a: () => { const a = INSTRUCTORS.filter((i) => i.transmission === 'Automatic'), m = INSTRUCTORS.filter((i) => i.transmission === 'Manual'); return `We have ${a.length} automatic and ${m.length} manual instructors. Use the transmission filter on “Find instructors”.\n\nAutomatic:\n${listIns(a.slice(0, 4))}`; } },
  { k: /\b(female|woman|lady|women)\b/i, a: () => `Female instructors on SteerNest:\n${listIns(INSTRUCTORS.filter((i) => i.gender === 'Female'))}` },
  { k: /\b(join|become an instructor|i am an instructor|i'm an instructor|adi|pdi|work with you|register as)\b/i, a: () => 'Instructors can apply on the “For instructors” page. You set your own hourly rate, areas and hours, and learners book you online. We check your ADI/PDI badge and DBS before your profile goes live.' },
  { k: /\b(nervous|anxious|scared|confidence|beginner|first lesson|never driven)\b/i, a: () => 'Totally normal! Many of our instructors specialise in nervous beginners. Look for “Nervous drivers” on their profile — a 2-hour first lesson is a great start because there’s time to settle in.' },
  { k: /\b(licence|license|provisional|international|foreign)\b/i, a: () => 'You need a valid UK provisional licence to start lessons (you can add the number at checkout or later). If you hold a foreign licence, refresher lessons help you get used to UK roads before the test.' },
  { k: /\b(pay|payment|card|cash|bank transfer)\b/i, a: () => 'Payment is taken securely online when you book. Block hours stay in your account and you can use them with any SteerNest instructor.' },
  { k: /\b(hours|how many lessons|how long)\b/i, a: () => 'DVSA says learners need around 45 hours of lessons on average plus practice — everyone is different. Your instructor will give you an honest estimate after your first lesson. Try the cost calculator on the Prices page.' },
  { k: /^(hi|hello|hey|salam|assalam|good (morning|afternoon|evening))/i, a: () => 'Hi! 👋 I’m the SteerNest assistant. Ask me about prices, instructors in your area (send your postcode), test centres, or how booking works.' },
  { k: /\b(thank|thanks|cheers|great|ok|okay)\b/i, a: () => 'You’re welcome! Anything else I can help with?' },
];

export function ruleReply(text) {
  const pcs = pcMatches(text);
  if (pcs.length) {
    const oc = pcs[0];
    const list = instructorsFor(oc);
    return {
      text: list.length
        ? `Good news — ${list.length} instructor${list.length > 1 ? 's' : ''} cover ${oc}:\n${listIns(list)}\n\nOpen “Find instructors” and search ${oc} to see their timetables.`
        : `We don’t have an instructor covering ${oc} yet. Areas we cover include ${[...new Set(INSTRUCTORS.flatMap((i) => i.areas))].slice(0, 16).join(', ')}. Leave your number with ${CONTACT.phone} and we’ll let you know when someone joins.`,
      human: false,
    };
  }
  for (const r of RULES) if (r.k.test(text)) return { text: r.a(text), human: !!r.human };
  const faq = FAQ.find(([q]) => q.toLowerCase().split(/\W+/).filter((w) => w.length > 4).some((w) => text.toLowerCase().includes(w)));
  if (faq) return { text: faq[1], human: false };
  return { text: `I’m not sure about that one, so I’ve asked our team to reply here. You can also call or WhatsApp ${CONTACT.phone}.`, human: true };
}

const SYSTEM = `You are the friendly customer support assistant for SteerNest, a UK website where learner drivers find, compare and book independent driving instructors in London.
Answer briefly (2-5 short sentences, plain text, no markdown headings). Be warm and practical. British English.
Only use the facts below. If you don't know, or the user wants a person, a refund decision, a complaint handled, or account changes, say the team will reply in this chat and give the phone number. Never invent prices, instructors, availability or policies.
If you hand over to a human, end your reply with the exact token [HUMAN].

CONTACT: phone/WhatsApp ${CONTACT.phone}, email ${CONTACT.email}, hours ${CONTACT.hours}.
POLICIES: cancel or move a lesson free 24h+ before start (credit returned); block hours stay in account and can be used with any instructor; payment online at booking.
PACKAGES: ${PACKAGES.map((p) => `${p.label} (${p.off ? p.off + '% off' : 'no discount'})`).join('; ')}.
DVSA FEES: car test £${DVSA.testWeekday} weekday, £${DVSA.testEveningWeekend} evenings/weekends/bank holidays, theory £${DVSA.theory}; learners book these on GOV.UK.
TEST PACKAGE: instructor's car for the test + 1h warm-up, price per instructor and centre (from £${Math.min(...INSTRUCTORS.map((i) => i.testHire))}).
INSTRUCTORS:
${INSTRUCTORS.map((i) => `- ${i.name}: ${i.transmission}, ${i.gender}, £${i.rate}/h, ${i.grade}, rating ${i.rating}, areas ${i.areas.join(' ')}, languages ${i.languages.join('/')}, test centres ${i.centres.map((c) => TEST_CENTRES.find((t) => t.id === c).name).join(', ')}, test package from £${i.testHire}`).join('\n')}
HOW TO BOOK: Find instructors -> enter postcode -> open profile -> tap a free slot on the timetable -> choose package -> confirm.`;

export async function reply(history) {
  const last = history[history.length - 1]?.text || '';
  const key = process.env.ANTHROPIC_API_KEY;
  if (key) {
    try {
      const msgs = [];
      for (const m of history.slice(-12)) {
        const role = m.role === 'user' ? 'user' : 'assistant';
        if (msgs.length && msgs.at(-1).role === role) msgs.at(-1).content += '\n' + m.text;
        else msgs.push({ role, content: m.text });
      }
      while (msgs.length && msgs[0].role !== 'user') msgs.shift();
      const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 15000);
      const r = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST', signal: ctrl.signal,
        headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({ model: process.env.AI_MODEL || 'claude-haiku-5-5', max_tokens: 400, system: SYSTEM, messages: msgs }),
      });
      clearTimeout(t);
      const j = await r.json();
      if (!r.ok) throw new Error(j.error?.message || r.status);
      let text = (j.content || []).map((c) => c.text || '').join('').trim();
      const human = text.includes('[HUMAN]');
      text = text.replace('[HUMAN]', '').trim();
      if (text) return { text, human, ai: true };
    } catch (e) { console.error('AI reply failed, using built-in assistant:', e.message); }
  }
  return { ...ruleReply(last), ai: false };
}
