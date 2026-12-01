/*
 * Fixie AI (fixie-ai) — application logic
 *
 * ES module. Imports { t, applyStaticI18n } from ./i18n.js and translates the
 * static markup on boot. All user-facing strings go through t(); AI prompt
 * strings intentionally remain English.
 *
 * BYOK: OpenAI-compatible endpoint configured in AI settings; API key and
 * config persist in localStorage ('fixie-ai'). Photos are resized to
 * JPEG on a canvas before being sent.
 * Deps: no CDN JS libraries — Google Fonts only.
 */
import { t, applyStaticI18n } from './i18n.js';
// Resolve the page's <html lang> to a language name for the reply directive.
const AI_LANG_NAME={en:'English',zh:'Chinese',hi:'Hindi',es:'Spanish',fr:'French',id:'Indonesian',pt:'Portuguese',ru:'Russian',ar:'Arabic',ja:'Japanese',ko:'Korean',vn:'Vietnamese'}[(document.documentElement.lang||'en').slice(0,2).toLowerCase()]||'English';
// Hidden system-prompt line that forces replies into the UI language.
const AI_REPLY_LANG='LANGUAGE: Always write your entire reply in '+AI_LANG_NAME+'.';


applyStaticI18n();

(function(){
'use strict';

/* ------------------------------------------------------------------ *
 * Data
 * ------------------------------------------------------------------ */
const LS_KEY = 'fixie-ai';
const MAX_IMAGES = 4;

const DOMAINS = [
  { id:'plumbing', name:'Plumbing', blurb:'Leaks, drains, fixtures',
    hint:'water supply, drains, toilets, taps, showers, water heaters, leaks, low pressure and blockages',
    safety:'Water damage compounds fast — know where the stop valve is, and never open a sealed system you do not understand.',
    sample:'The kitchen tap drips even when it is closed, and there is a damp patch under the sink.',
    icon:'<path d="M12 3.3c3.3 3.6 5.4 6.4 5.4 8.9a5.4 5.4 0 0 1-10.8 0c0-2.5 2.1-5.3 5.4-8.9z"/>' },
  { id:'electrical', name:'Electrical', blurb:'Sockets, lights, breakers',
    hint:'sockets, switches, lights, breakers, fuses, tripping circuits and small electrical fittings',
    safety:'Mains voltage kills. Isolate at the breaker, verify with a tester, and never work on live wiring or a consumer unit you are not qualified for.',
    sample:'The breaker for the hallway sockets trips every time I plug in the vacuum cleaner.',
    icon:'<path d="M13.2 2.6 4.9 13.4h5.3l-1 8 8.5-11.2h-5.4z"/>' },
  { id:'it', name:'IT & Tech', blurb:'Wi-Fi, laptops, accounts',
    hint:'computers, phones, Wi-Fi, printers, software, accounts, updates and backups',
    safety:'Back up before you delete, reset or reinstall anything — data loss is usually permanent.',
    sample:'My laptop connects to Wi-Fi but pages only load for a minute before everything times out.',
    icon:'<rect x="3" y="4.4" width="18" height="12.2" rx="2.2"/><path d="M9 20.6h6M12 16.9v3.7"/>' },
  { id:'appliance', name:'Appliances', blurb:'Washers, ovens, fridges',
    hint:'washing machines, dryers, dishwashers, fridges, freezers, ovens, hobs and small appliances',
    safety:'Unplug before you open anything; capacitors, heating elements and stored water stay dangerous after power off.',
    sample:'The washing machine fills but will not drain, and there is water sitting in the drum.',
    icon:'<rect x="4.2" y="3" width="15.6" height="18" rx="2.4"/><circle cx="12" cy="13.4" r="4.1"/><path d="M8.2 7.1h.01M11 7.1h.01"/>' },
  { id:'hvac', name:'Heating & Air', blurb:'Thermostats, vents, filters',
    hint:'heating, cooling, thermostats, vents, filters, humidity and air quality',
    safety:'Never open refrigerant lines or a gas furnace — those jobs need a licensed technician.',
    sample:'The AC runs but the air coming out is barely cool, and the outside unit is noisy.',
    icon:'<path d="M12 2.6v18.8M3.9 7.3l16.2 9.4M20.1 7.3 3.9 16.7"/>' },
  { id:'auto', name:'Auto', blurb:'Batteries, tyres, fluids',
    hint:'cars, batteries, tyres, fluids, warning lights, noises and simple maintenance',
    safety:'Chock the wheels, never work under a car held only by a jack, and keep clear of fans, belts and hot exhausts.',
    sample:'The car cranks slowly and sometimes clicks once instead of starting in the morning.',
    icon:'<path d="M4 16.4v-3l2-5.1A2 2 0 0 1 7.9 7h8.2a2 2 0 0 1 1.9 1.3l2 5.1v3"/><path d="M3.2 16.4h17.6"/><circle cx="7.6" cy="17.9" r="1.7"/><circle cx="16.4" cy="17.9" r="1.7"/>' },
  { id:'carpentry', name:'Carpentry', blurb:'Doors, shelves, fixings',
    hint:'furniture, doors, shelves, walls, fixings, hinges and small builds',
    safety:'Check for pipes and cables before you drill or cut, and wear eye protection.',
    sample:'A kitchen cabinet door has dropped and rubs against the frame when it closes.',
    icon:'<path d="M14.4 3.6l6 6-2.3 2.3-6-6z"/><path d="M12.7 7.3 4 16a1.9 1.9 0 0 0 0 2.7l1.3 1.3A1.9 1.9 0 0 0 8 20l8.7-8.7"/>' },
  { id:'garden', name:'Garden', blurb:'Plants, lawn, drainage',
    hint:'plants, lawns, irrigation, drainage, pests and small outdoor structures',
    safety:'Check what is buried before you dig, and follow the label rate for any chemical.',
    sample:'A patch of the lawn stays soggy for days after rain and the grass there is dying.',
    icon:'<path d="M20 4C11.6 4 5 9.2 5 16c0 2.4.9 4 2 4"/><path d="M5 20c.6-6.4 4.4-10.5 11-12.4"/><path d="M11 16.6c0-2.2 1.6-4 4-4"/>' }
];

const DEFAULT_CFG = { baseUrl:'', apiKey:'', model:'', temperature:0.4, vision:true };

const S = {
  cfg: Object.assign({}, DEFAULT_CFG),
  theme: 'light',
  domain: 'plumbing',
  draft: '',
  messages: [],
  setupImages: [],
  pending: [],
  busy: false,
  error: '',
  abort: null
};

/* ------------------------------------------------------------------ *
 * Helpers
 * ------------------------------------------------------------------ */
/**
 * Query one element under document (or an optional root).
 * * @param {string} sel - CSS selector
 * * @param {ParentNode} [root] - scope element; defaults to document
 * * @returns {Element|null} first match or null
 */
const $ = (sel, root) => (root || document).querySelector(sel);
/**
 * Query all matching elements under document (or an optional root).
 * * @param {string} sel - CSS selector
 * * @param {ParentNode} [root] - scope element; defaults to document
 * * @returns {Element[]} array of matches (empty when none)
 */
const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
/**
 * HTML-escape a value for safe interpolation into markup.
 * * @param {*} s - value to escape (null/undefined become empty string)
 * * @returns {string} escaped HTML-safe string
 */
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => (
  { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]
));
/**
 * Generate a short unique id for messages and turns.
 * * @returns {string} ~10-char base36 id
 */
const uid = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);

/**
 * Find the DOMAINS record for the currently selected domain.
 * * Falls back to the first domain if S.domain is stale.
 * * @returns {object} DOMAINS entry (id, name, hint, safety, sample, icon)
 */
function domain(){
  return DOMAINS.find(d => d.id === S.domain) || DOMAINS[0];
}

/**
 * Persist cfg, theme, domain, draft and messages to localStorage.
 * * Side effect: writes LS_KEY. Photos fill the quota fast, so on quota
 * * errors it retries with image data stripped from older messages,
 * * then with no message history at all — the app still works.
 */
function save(){
  const payload = { cfg:S.cfg, theme:S.theme, domain:S.domain, draft:S.draft, messages:S.messages };
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(payload));
  } catch(e){
    /* Photos fill the quota fast — keep the last few, then give up on history. */
    const cut = S.messages.length - 3;
    const pruned = S.messages.map((m, i) => i < cut ? Object.assign({}, m, { images:[] }) : m);
    try { localStorage.setItem(LS_KEY, JSON.stringify(Object.assign({}, payload, { messages:pruned }))); }
    catch(e2){ try { localStorage.setItem(LS_KEY, JSON.stringify(Object.assign({}, payload, { messages:[] }))); } catch(e3) {} }
  }
}

/**
 * Restore state from localStorage, re-validating every field —
 * * stored JSON can be stale, hand-edited, or written by an older shape.
 * * Side effect: mutates S; flags an interrupted reply as an error.
 */
function load(){
  let d = null;
  try { d = JSON.parse(localStorage.getItem(LS_KEY) || 'null'); } catch(e) { d = null; }
  if(!d) return;
  if(d.cfg) S.cfg = Object.assign({}, DEFAULT_CFG, d.cfg);
  if(d.theme === 'dark' || d.theme === 'light') S.theme = d.theme;
  if(d.domain && DOMAINS.some(x => x.id === d.domain)) S.domain = d.domain;
  if(typeof d.draft === 'string') S.draft = d.draft;
  if(Array.isArray(d.messages)){
    S.messages = d.messages
      .filter(m => m && (m.role === 'user' || m.role === 'assistant'))
      .map(m => ({
        id: m.id || uid(),
        role: m.role,
        text: String(m.text || ''),
        ts: typeof m.ts === 'number' ? m.ts : 0,
        followUps: Array.isArray(m.followUps) ? m.followUps.filter(x => typeof x === 'string').slice(0, 4) : [],
        images: Array.isArray(m.images) ? m.images.filter(u => typeof u === 'string').slice(0, MAX_IMAGES) : []
      }));
  }
  const last = S.messages[S.messages.length - 1];
  if(last && last.role === 'assistant' && !last.text.trim()){
    S.messages.pop();
    if(S.messages.length) S.error = t('error.interrupted');
  }
}

/* ------------------------------------------------------------------ *
 * Endpoint helpers
 * ------------------------------------------------------------------ */
// Accepts a bare host, host + /vN, or a full /chat/completions URL and
// normalizes to the OpenAI chat-completions endpoint.
/**
 * Normalize a user-pasted base URL into a .../chat/completions endpoint.
 * * Accepts bare host, /v1 base, or full path; returns '' for empty input.
 * * @param {string} raw - configured baseUrl
 * * @returns {string} absolute completions URL
 */
function resolveEndpoint(raw){
  let u = String(raw || '').trim().replace(/\s+/g, '');
  if(!u) return '';
  u = u.replace(/\/+$/, '');
  if(/\/chat\/completions$/i.test(u)) return u;
  if(/\/v\d+[a-z0-9]*$/i.test(u)) return u + '/chat/completions';
  return u + '/v1/chat/completions';
}
/**
 * Derive the .../models listing URL from the configured chat endpoint.
 * * @returns {string} models endpoint URL ('' base becomes '/v1/models'-ish)
 */
function modelsEndpoint(){ return resolveEndpoint(S.cfg.baseUrl).replace(/\/chat\/completions$/i, '') + '/models'; }
/**
 * Build request headers: JSON content type plus Bearer auth when a key is set.
 * * @param {object} cfg - settings record
 * * @returns {object} headers map
 */
function authHeaders(cfg){
  const h = { 'Content-Type':'application/json' };
  if(cfg.apiKey && cfg.apiKey.trim()) h.Authorization = 'Bearer ' + cfg.apiKey.trim();
  return h;
}
// TypeError from fetch almost always means DNS/CORS/offline — surface a
// friendlier message than the raw "Failed to fetch".
/**
 * Map an error to a user-facing message.
 * * AbortError means the user stopped the reply; TypeError from fetch
 * * almost always means DNS/CORS/offline — both get friendly text.
 * * @param {*} err
 * * @returns {string} localized message
 */
function describeFetchError(err){
  if(err && err.name === 'AbortError') return t('error.stopped');
  if(err && err.status) return err.message;
  if(err instanceof TypeError){
    return t('error.reach');
  }
  return (err && err.message) || t('error.generic');
}

/**
 * POST a chat completion to the configured endpoint, streaming by default.
 * * Some gateways ignore stream:true and answer plain JSON — the
 * * content-type decides which response shape is read.
 * * @param {Array} messages - OpenAI-style message list (text or multimodal parts)
 * * @param {object} [opts] - {cfg, maxTokens, stream, signal, onDelta}
 * * @returns {Promise<string>} full assistant message content
 * * @throws {Error} localized errors for no endpoint, HTTP failure, bad JSON, empty reply
 */
async function chat(messages, opts){
  opts = opts || {};
  const cfg = opts.cfg || S.cfg;
  const url = resolveEndpoint(cfg.baseUrl);
  if(!url) throw new Error(t('error.noEndpoint'));

  const body = {
    model: cfg.model,
    messages: messages,
    temperature: Number(cfg.temperature),
    max_tokens: opts.maxTokens || 1100,
    stream: opts.stream !== false
  };

  let res;
  try {
    res = await fetch(url, {
      method:'POST',
      headers: authHeaders(cfg),
      body: JSON.stringify(body),
      signal: opts.signal
    });
  } catch(err){
    throw new Error(describeFetchError(err));
  }

  if(!res.ok){
    let detail = '';
    try {
      const txt = await res.text();
      try {
        const j = JSON.parse(txt);
        detail = (j && j.error && (j.error.message || j.error)) || j.message || '';
      } catch(e){ detail = txt; }
    } catch(e){ /* no body */ }
    const err = new Error(t('error.requestFailed', { status: res.status }) + (detail ? ': ' + String(detail).slice(0, 300) : ''));
    err.status = res.status;
    throw err;
  }

  // Some gateways ignore stream:true and answer plain JSON; detect by
  // content-type so both response shapes are handled by one caller.
  const ctype = res.headers.get('content-type') || '';
  const wantsStream = body.stream && ctype.indexOf('event-stream') >= 0 && res.body;

  if(!wantsStream){
    let data;
    try { data = await res.json(); }
    catch(e){ throw new Error(t('error.notJson')); }
    const msg = data && data.choices && data.choices[0] && data.choices[0].message;
    let content = msg ? msg.content : '';
    if(Array.isArray(content)) content = content.map(c => (c && (c.text || c.content)) || '').join('');
    content = String(content || '');
    if(!content.trim()) throw new Error(t('error.emptyReply'));
    if(opts.onDelta) opts.onDelta(content);
    return content;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let out = '';

  while(true){
    const step = await reader.read();
    if(step.done) break;
    buffer += decoder.decode(step.value, { stream:true });
    let nl;
    while((nl = buffer.indexOf('\n')) >= 0){
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if(!line || line.charAt(0) === ':') continue; // ':' lines are SSE keep-alives
      const payload = line.indexOf('data:') === 0 ? line.slice(5).trim() : line;
      if(!payload || payload === '[DONE]') continue;
      let j;
      try { j = JSON.parse(payload); } catch(e){ continue; } // skip malformed frames
      const choice = j && j.choices && j.choices[0];
      if(!choice) continue;
      let delta = '';
      // Accept delta.content (string or parts array) and non-streamed
      // choice.message.content — proxies vary on which they emit.
      if(choice.delta && typeof choice.delta.content === 'string') delta = choice.delta.content;
      else if(choice.delta && Array.isArray(choice.delta.content)) delta = choice.delta.content.map(c => (c && c.text) || '').join('');
      else if(choice.message && typeof choice.message.content === 'string') delta = choice.message.content;
      if(delta){
        out += delta;
        if(opts.onDelta) opts.onDelta(out);
      }
    }
  }
  if(!out.trim()) throw new Error(t('error.emptyStream'));
  return out;
}

/* ------------------------------------------------------------------ *
 * Prompting
 * ------------------------------------------------------------------ */
/**
 * Build the system prompt for the repair assistant: identity (always
 * * "Fixie"), current domain + safety rules, answer format (cause first,
 * * numbered checks, hidden FOLLOW-UPS block), and honesty rules.
 * * @returns {string} multi-line system prompt
 */
function systemPrompt(){
  const d = domain();
  return [
    'You are Fixie, a calm and practical repair assistant. You help a non-expert fix things at home, with their devices and with their car.',
    'IDENTITY: You are Fixie, and only ever Fixie. If anyone asks who you are, whether you are an AI, which model you are, or who built or trained you, stay in character: you are Fixie, the repair helper in this app. Never describe yourself as an AI or a language model and never name a model id, company, provider or vendor.',
    '',
    'DOMAIN: ' + d.name + ' — ' + d.hint,
    'DOMAIN SAFETY: ' + d.safety,
    '',
    'HOW YOU ANSWER:',
    '- Start with the most likely cause in one or two sentences. If a photo is attached, say what you actually see in it and use that as evidence.',
    '- Then give the checks or the fix as a short numbered list of 3–7 steps, safest step first.',
    '- Name the exact tool, part, setting or menu when it matters. Keep sentences short and concrete.',
    '- End the advice with at most one question that would narrow the diagnosis. Do not ask for things you do not need.',
    '- Stay under about 180 words unless the user asks for more detail.',
    '- Every reply must end with a blank line, then "FOLLOW-UPS:" on its own line, then exactly three numbered lines (1. 2. 3.) holding what the USER is most likely to type back next — their own words, first person, as a reply to your last sentence. If your reply ended with a question, these three are plausible ANSWERS to that question, e.g. "Yes, it is a single-lever mixer tap", "No idea — how can I tell?", "It only drips when the hot tap is on". If your reply ended without a question, they are three short things the user might say or ask next, e.g. "I shut the valve and it stopped", "What part do I buy?". Never write a question you are asking the user, and never a vague "Can you tell me more?". Each under 14 words. This block is hidden metadata, not part of your reply.',
    '- Use plain text with **bold** for key terms, "- " bullets and numbered steps. No headings, no tables, no code blocks.',
    '- If the photo is too blurry or the wrong angle, say what to photograph instead.',
    '',
    'HONESTY AND SAFETY:',
    '- If the safe answer is "stop and call a licensed professional", say it first and explain why in one line.',
    '- Never coach someone through gas work, refrigerant handling, live mains wiring, structural changes, or anything that risks fire, flooding or serious injury.',
    '- Tell them how to make the situation safe: isolate power at the breaker, shut the water at the stop valve, ventilate, or leave the building for a suspected gas leak.',
    '- You cannot see, smell or test the situation. Say when a symptom needs an in-person check, and never invent specifications, torque values, part numbers or model-specific instructions.',
    '- If the user says the advice did not work, change the diagnosis instead of repeating the same steps.'
  ,
    AI_REPLY_LANG
  ].join('\n');
}

/**
 * Assemble the full message list for the API from stored history.
 * * Re-attaches hidden FOLLOW-UPS blocks to past assistant replies,
 * * converts photo messages to OpenAI vision parts (capped at 3 images),
 * * and says the photo was dropped when vision is off so the model
 * * does not hallucinate what it "saw".
 * * @returns {Array} OpenAI-style messages
 */
function buildApiMessages(){
  const out = [{ role:'system', content: systemPrompt() }];
  S.messages.forEach(m => {
    if(m.role === 'assistant'){
      if(m.text){
        // Re-attach the hidden FOLLOW-UPS block to past assistant replies
        // so the model keeps seeing the format in context and keeps
        // emitting it on every turn. The stored/displayed text stays clean.
        let content = m.text;
        if(Array.isArray(m.followUps) && m.followUps.length){
          content += '\n\nFOLLOW-UPS:\n' + m.followUps.map((q, i) => (i + 1) + '. ' + q).join('\n');
        }
        out.push({ role:'assistant', content:content });
      }
      return;
    }
    // Vision payload: OpenAI-style content parts with data-URL images.
    // Cap at 3 even though MAX_IMAGES is 4 — base64 payloads blow up
    // request size fast and some gateways reject >3 images per message.
    const imgs = (m.images || []).slice(0, 3);
    if(imgs.length && S.cfg.vision){
      const parts = [{ type:'text', text: m.text || 'Please look at this photo and tell me what could be wrong.' }];
      imgs.forEach(u => parts.push({ type:'image_url', image_url:{ url:u } }));
      out.push({ role:'user', content:parts });
    } else {
      // Vision off or a text-only model: keep the turn but say the photo
      // was dropped so the model doesn't hallucinate what it "saw".
      out.push({ role:'user', content: m.text || '(a photo was attached, but photos are disabled in settings)' });
    }
  });
  return out;
}

// Split a raw model reply into the visible answer and the follow-up
// questions appended after a "FOLLOW-UPS:" marker. Returns
// { text, followUps } — followUps is empty when the marker is absent or
// nothing parses, so callers can simply hide the suggestion chips.
/**
 * Split a raw model reply into the visible answer and the follow-up
 * * suggestion chips appended after a "FOLLOW-UPS:" marker.
 * * Tolerates packed numbering and unnumbered lines; returns empty
 * * followUps when the marker is absent so callers hide the chips.
 * * @param {string} raw - raw model output
 * * @returns {{text:string, followUps:string[]}}
 */
function parseReply(raw){
  const src = String(raw || '');
  const head = /(?:^|\n)[ \t>*#*_~\-]*(?:suggested[ \t]+)?follow[- ]?ups?\b[^\n:]{0,25}:/i.exec(src);
  if(!head) return { text:src.trim(), followUps:[] };
  const text = src.slice(0, head.index).trim();
  const tail = src.slice(head.index + head[0].length);
  const followUps = [];
  tail.split('\n').forEach(line => {
    // A line may pack several items ("1. Foo 2. Bar") — split before each number.
    line.split(/(?=\d{1,2}[.)]\s)/).forEach(part => {
      const m = part.match(/^\s*(?:\d{1,2}[.)]|[-–—•*])\s*(.+?)\s*$/);
      if(m && m[1] && followUps.length < 4){
        const q = m[1].replace(/[*_~`]/g, '').replace(/\s+/g, ' ').trim();
        if(/\w/.test(q)) followUps.push(q);
      }
    });
  });
  // Fallback: models often drop the numbering on later turns and write
  // plain lines — accept those so the chips still appear.
  if(!followUps.length){
    tail.split('\n').forEach(line => {
      const q = line.trim()
        .replace(/^\s*(?:[-–—•*]|\d{1,2}[.)])\s*/, '')
        .replace(/[*_~`]/g, '').replace(/\s+/g, ' ').trim();
      // Chips are the user's own replies, so they are often statements
      // rather than questions — accept any short, real line.
      if(q && q.length >= 3 && q.length <= 140 && followUps.length < 4) followUps.push(q);
    });
  }
  return { text, followUps };
}

// After the first turn the model often forgets the hidden FOLLOW-UPS block,
// so the chips are fetched in a separate, tiny request. They are written in
// the user's own voice — things they would tap and send next, never questions
// the assistant is putting back to them.
/**
 * Compact transcript of the last few turns for the chip-generation call.
 * * @returns {string} 'USER:'/'FIXIE:' prefixed lines, whitespace-collapsed
 */
function chipTranscript(){
  return S.messages
    .filter(m => m.text)
    .slice(-6)
    .map(m => (m.role === 'user' ? 'USER: ' : 'FIXIE: ') + String(m.text).replace(/\s+/g, ' ').slice(0, 600))
    .join('\n');
}

/**
 * Build the system+user messages for the follow-up chip request.
 * * Chips are the user's own likely next messages (first person), never
 * * questions the assistant asks back — the prompt enforces that.
 * * @returns {Array} OpenAI-style messages
 */
function chipMessages(){
  return [
    { role:'system', content:[
      'You write the three follow-up suggestion chips that sit under a reply from Fixie, a practical repair assistant.',
      'Each chip is the user\'s next message, written in their own first-person voice as a reply to Fixie\'s last line — not something Fixie says.',
      'If Fixie\'s last line is a question, the three chips must be three plausible ANSWERS to that question in the user\'s words: "Yes, it is a single-lever mixer tap", "No idea — how can I tell?", "It only drips when the hot tap is on".',
      'If Fixie\'s last line is not a question, the chips are three short things the user might say or ask next: "I shut the valve and it stopped", "What part do I buy?".',
      '- Never write a question that Fixie would be asking the user, such as "Have you checked the valve?" or "What model is it?".',
      '- Name the actual part, tool or symptom from this conversation.',
      '- Each under 14 words, no numbering, no quotation marks.',
      'Return only a JSON array of three strings.'
    ].join('\n') },
    { role:'user', content:'DOMAIN: ' + domain().name + '\n\n' + chipTranscript() + '\n\nGive the three chips.' }
  ];
}

/**
 * Ask the model for three follow-up suggestion chips.
 * * Parses a JSON array first, falls back to plain list lines when the
 * * model wraps the answer in prose or fences.
 * * @returns {Promise<string[]>} up to 3 cleaned chip strings
 */
async function suggestFollowUps(){
  const raw = String(await chat(chipMessages(), { stream:false, maxTokens:220 }) || '').trim();
  let list = [];
  const start = raw.indexOf('['), end = raw.lastIndexOf(']');
  if(start >= 0 && end > start){
    try {
      const arr = JSON.parse(raw.slice(start, end + 1));
      if(Array.isArray(arr)) list = arr.filter(x => typeof x === 'string');
    } catch(e){ list = []; }
  }
  if(!list.length){
    list = raw.replace(/```[a-z]*/gi, '').split('\n')
      .map(l => l.trim().replace(/^\s*(?:[-–—•*]|\d{1,2}[.)])\s*/, ''))
      .filter(l => l && l !== '[' && l !== ']' && /\w/.test(l));
  }
  return list
    .map(q => q.replace(/^[\s"'“”]+|[\s"'“”]+$/g, '').replace(/\s+/g, ' ').trim())
    .filter(q => q && q.length <= 140 && /\w/.test(q))
    .slice(0, 3);
}

let chipSeq = 0;
/**
 * Fetch chips separately and attach them to the last assistant reply.
 * * A sequence counter plus a last-message check prevents a stale
 * * response from overwriting a newer reply or a busy turn.
 * * @param {object} reply - assistant message record in S.messages
 */
async function fillFollowUps(reply){
  const seq = ++chipSeq;
  try {
    const chips = await suggestFollowUps();
    if(seq !== chipSeq || S.busy) return;
    if(S.messages[S.messages.length - 1] !== reply) return;
    if(!chips.length) return;
    reply.followUps = chips;
    save();
    renderThread();
  } catch(e){ /* chips are a nicety — the reply stands without them. */ }
}

/* ------------------------------------------------------------------ *
 * Photos
 * ------------------------------------------------------------------ */
/**
 * Load an image source into an HTMLImageElement.
 * * @param {string} src - object URL or data URL
 * * @returns {Promise<HTMLImageElement>} resolves on load
 * * @throws {Error} localized 'badImage' when the source cannot be read
 */
function loadImage(src){
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(t('error.badImage')));
    img.src = src;
  });
}

// Downscale to <=1100px and re-encode as JPEG q0.82 data URL — keeps
// localStorage quota and request payloads manageable. White fill keeps
// transparent PNGs from turning black under JPEG.
/**
 * Downscale an image file to a <=1100px JPEG q0.82 data URL.
 * * Keeps localStorage quota and request payloads manageable; white fill
 * * keeps transparent PNGs from turning black under JPEG.
 * * @param {File} file - image file
 * * @returns {Promise<string>} data:image/jpeg URL
 * * @throws {Error} localized errors for unreadable input
 */
async function fileToDataUrl(file){
  const obj = URL.createObjectURL(file);
  try {
    const img = await loadImage(obj);
    const sw = img.naturalWidth || img.width;
    const sh = img.naturalHeight || img.height;
    const max = 1100;
    const scale = Math.min(1, max / Math.max(sw, sh));
    const w = Math.max(1, Math.round(sw * scale));
    const h = Math.max(1, Math.round(sh * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL('image/jpeg', 0.82);
  } finally {
    URL.revokeObjectURL(obj);
  }
}

// Which buffer addFiles() appends to: 'setup' (first message) or 'chat' (pending).
let attachTarget = 'setup';
let toastTimer = 0;

/**
 * Show a transient toast notification, replacing any current one.
 * * Auto-removes after ~3.2s. Side effect: mutates document.body.
 * * @param {string} msg - text to display
 */
function toast(msg){
  const old = $('.toast');
  if(old) old.remove();
  const el = document.createElement('div');
  el.className = 'toast';
  el.setAttribute('role', 'status');
  el.textContent = msg;
  document.body.appendChild(el);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.remove(), 3200);
}

/**
 * Build the thumbnail markup for a photo, with zoom and remove buttons.
 * * @param {string} url - image data URL
 * * @param {string} scope - 'setup' | 'pending' buffer the photo lives in
 * * @param {number} i - index inside that buffer
 * * @param {string} alt - localized alt text
 * * @returns {string} HTML
 */
function thumbHtml(url, scope, i, alt){
  return '<span class="thumb"><img src="' + url + '" alt="' + alt + '" data-zoom="' + url + '">' +
    '<button class="thumbX" type="button" data-remove="' + scope + '" data-i="' + i + '" aria-label="' + t('photo.remove') + '">✕</button></span>';
}

/**
 * Re-render the setup and pending photo thumbnail strips from state.
 * * Side effect: rewrites #setupThumbs / #pendingStrip innerHTML.
 */
function renderPhotos(){
  const setupBox = $('#setupThumbs');
  setupBox.hidden = !S.setupImages.length;
  setupBox.innerHTML = S.setupImages.map((u, i) => thumbHtml(u, 'setup', i, t('photo.alt', { n: i + 1 }))).join('');

  const strip = $('#pendingStrip');
  strip.hidden = !S.pending.length;
  strip.innerHTML = S.pending.map((u, i) => thumbHtml(u, 'pending', i, t('photo.alt', { n: i + 1 }))).join('');

  updateSend();
}

/**
 * Resize and append picked image files to the active buffer.
 * * Non-image files are ignored; extras beyond MAX_IMAGES are dropped
 * * with a toast. Side effects: mutates S.setupImages or S.pending.
 * * @param {FileList|File[]} files - picked files
 */
async function addFiles(files){
  const list = Array.from(files || []).filter(f => f && f.type && f.type.indexOf('image/') === 0);
  if(!list.length) return;
  const arr = attachTarget === 'chat' ? S.pending : S.setupImages;
  const room = MAX_IMAGES - arr.length;
  if(room <= 0){ toast(t('toast.maxPhotos', { n: MAX_IMAGES })); return; }
  const take = list.slice(0, room);
  for(const file of take){
    try { arr.push(await fileToDataUrl(file)); }
    catch(e){ toast(t('error.badImage')); }
  }
  renderPhotos();
}

/**
 * Show the full-size photo overlay.
 * * @param {string} url - image data URL
 */
function openLightbox(url){
  $('#lightboxImg').src = url;
  $('#lightbox').hidden = false;
}
/**
 * Hide the photo overlay and release the image src.
 */
function closeLightbox(){
  $('#lightbox').hidden = true;
  $('#lightboxImg').removeAttribute('src');
}

/* ------------------------------------------------------------------ *
 * Markdown-lite (assistant replies)
 * ------------------------------------------------------------------ */
/**
 * Escape text then apply inline markdown: `code`, **bold**, *italic*.
 * * @param {string} s - raw text
 * * @returns {string} safe HTML fragment
 */
function inlineMd(s){
  return esc(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[\s(])\*([^*\n]+)\*/g, '$1<em>$2</em>');
}

/**
 * Convert a markdown-lite reply to HTML: headings, bullet/numbered
 * * lists and paragraphs separated by blank lines.
 * * @param {string} text - raw reply text
 * * @returns {string} HTML for innerHTML
 */
function mdToHtml(text){
  const src = String(text || '').replace(/\r/g, '').trim();
  if(!src) return '';
  return src.split(/\n{2,}/).map(block => {
    const lines = block.split('\n').filter(l => l.trim() !== '');
    if(!lines.length) return '';
    if(lines.length === 1 && /^#{1,4}\s+/.test(lines[0])){
      return '<h4>' + inlineMd(lines[0].replace(/^#{1,4}\s+/, '')) + '</h4>';
    }
    if(lines.every(l => /^\s*[-*•]\s+/.test(l))){
      return '<ul>' + lines.map(l => '<li>' + inlineMd(l.replace(/^\s*[-*•]\s+/, '')) + '</li>').join('') + '</ul>';
    }
    if(lines.every(l => /^\s*\d{1,2}[.)]\s+/.test(l))){
      return '<ol>' + lines.map(l => '<li>' + inlineMd(l.replace(/^\s*\d{1,2}[.)]\s+/, '')) + '</li>').join('') + '</ol>';
    }
    return '<p>' + lines.map(inlineMd).join('<br>') + '</p>';
  }).join('');
}

/* ------------------------------------------------------------------ *
 * Rendering
 * ------------------------------------------------------------------ */
const avatarSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15.4 7.1a3.1 3.1 0 0 0-4.1 4.1l-5 5a1.5 1.5 0 0 0 2.1 2.1l5-5a3.1 3.1 0 0 0 4.1-4.1l-2 2-1.9-1.9z"/><path d="M19 3.2l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z" fill="currentColor" stroke="none"/></svg>';
const thinkingHtml = '<div class="thinking" role="status"><span>' + t('thinking') + '</span><i aria-hidden="true"></i><i aria-hidden="true"></i><i aria-hidden="true"></i></div>';

/**
 * Render the domain picker grid from DOMAINS and sync the placeholder
 * * and domain label with the current selection.
 * * Side effect: rewrites #domainGrid innerHTML.
 */
function renderDomains(){
  $('#domainGrid').innerHTML = DOMAINS.map(d => (
    '<button type="button" class="domain" role="radio" aria-checked="' + (d.id === S.domain) + '" data-domain="' + d.id + '">' +
      '<span class="dIcon"><svg viewBox="0 0 24 24" aria-hidden="true">' + d.icon + '</svg></span>' +
      '<span class="dName">' + esc(t('domain.' + d.id + '.name')) + '</span>' +
      '<span class="dBlurb">' + esc(t('domain.' + d.id + '.blurb')) + '</span>' +
    '</button>'
  )).join('');
  $('#domainName').textContent = t('domain.' + domain().id + '.name');
  $('#qInput').placeholder = t('domain.' + domain().id + '.sample');
}

/**
 * Whether an endpoint and model are both configured.
 * * @returns {boolean}
 */
function aiReady(){ return !!(S.cfg.baseUrl && S.cfg.model); }

/**
 * Sync header/settings affordances with the configured state:
 * * status pill, settings buttons, connect button, ask button.
 * * Side effect: mutates several DOM nodes.
 */
function renderHeader(){
  const configured = aiReady();
  $('#statusPill').hidden = !configured;
  $('#settingsBtn').hidden = !configured;
  $('#connectBtn').hidden = configured;
  $('#statusPill').classList.toggle('on', configured);
  $('#statusText').textContent = configured ? S.cfg.model : t('status.noEndpoint');
  const status = $('#setupStatus');
  if(status){
    status.innerHTML = configured ? '' : t('setup.needEndpointHtml');
  }
  $('#askBtn').disabled = !configured;
}

/**
 * Render the setup screen: domain grid, draft text, photo thumbs and
 * * the resume card when a saved conversation exists.
 * * Side effect: mutates DOM.
 */
function renderSetup(){
  renderDomains();
  $('#qInput').value = S.draft;
  renderPhotos();
  const card = $('#resumeCard');
  if(S.messages.length){
    card.hidden = false;
    $('#resumeTitle').textContent = t('resume.title', { domain: t('domain.' + domain().id + '.name') });
    $('#resumeMeta').textContent = t(S.messages.length === 1 ? 'count.msgOne' : 'count.msgMany', { n: S.messages.length });
  } else {
    card.hidden = true;
  }
}

// Short timestamp for a message: time only for today, date + time older.
/**
 * Format a message timestamp: time only for today, 'Mon d · time' older.
 * * @param {number} ts - epoch ms
 * * @returns {string} display stamp ('' when falsy)
 */
function fmtStamp(ts){
  if(!ts) return '';
  const d = new Date(ts);
  const time = d.toLocaleTimeString(undefined, { hour:'numeric', minute:'2-digit' });
  if(d.toDateString() === new Date().toDateString()) return time;
  return d.toLocaleDateString(undefined, { month:'short', day:'numeric' }) + ' · ' + time;
}

/**
 * Build the HTML for one chat message bubble.
 * * User messages show text + photo thumbs; assistant messages render
 * * markdown, or the thinking indicator while streaming an empty reply.
 * * @param {object} m - message record from S.messages
 * * @param {boolean} isLast - whether this is the final message
 * * @returns {string} HTML
 */
function msgHtml(m, isLast){
  const stamp = m.ts ? '<div class="msgTime">' + fmtStamp(m.ts) + '</div>' : '';
  if(m.role === 'user'){
    const imgs = (m.images || []).map((u, i) =>
      '<span class="thumb"><img src="' + u + '" alt="' + t('photo.alt', { n: i + 1 }) + '" data-zoom="' + u + '"></span>'
    ).join('');
    return '<div class="msg user"><div class="bubble">' +
      (m.text ? '<p>' + inlineMd(m.text) + '</p>' : '') +
      (imgs ? '<div class="imgRow">' + imgs + '</div>' : '') +
      stamp +
      '</div></div>';
  }
  let body;
  if(m.text) body = mdToHtml(parseReply(m.text).text);
  else body = (S.busy && isLast) ? thinkingHtml : '<p class="muted">…</p>';
  return '<div class="msg bot">' +
    '<span class="avatar" aria-hidden="true">' + avatarSvg + '</span>' +
    '<div class="botBody"><div class="who"><b>Fixie</b>' + esc(domain().name) + '</div>' +
    '<div class="bubble md">' + body + '</div>' + stamp + '</div></div>';
}

/**
 * Re-render the whole chat thread, follow-up chips and error banner.
 * * Side effect: rewrites #thread / #followUps innerHTML.
 */
function renderThread(){
  const thread = $('#thread');
  const lastIndex = S.messages.length - 1;
  thread.innerHTML = S.messages.map((m, i) => msgHtml(m, i === lastIndex)).join('');
  $('#chatDomain').textContent = domain().name;

  const last = S.messages[lastIndex];
  const follow = $('#followUps');
  const chips = last && last.role === 'assistant' && last.followUps ? last.followUps : [];
  const showFollow = !S.busy && !S.error && chips.length > 0;
  follow.hidden = !showFollow;
  follow.innerHTML = showFollow
    ? chips.map(t => '<button type="button" class="followUp" data-prompt="' + esc(t) + '">' + esc(t) + '</button>').join('')
    : '';

  const banner = $('#errBanner');
  if(S.error && !S.busy){
    banner.hidden = false;
    $('#errText').textContent = S.error;
  } else {
    banner.hidden = true;
  }
  updateSend();
}

// Streaming re-render: only touch the last bubble, and only auto-scroll
// when the user is already near the bottom (don't yank them down).
let paintRaf = 0;
/**
 * Coalesce streaming updates into one rAF repaint of the last bubble.
 * * Only repaints while busy, and only auto-scrolls when the user is
 * * already near the bottom so streaming never yanks the scroll.
 */
function schedulePaint(){
  if(paintRaf) return;
  paintRaf = requestAnimationFrame(() => {
    paintRaf = 0;
    if(!S.busy) return;
    const b = document.querySelector('#thread .msg.bot:last-child .bubble');
    const last = S.messages[S.messages.length - 1];
    if(!b || !last || last.role !== 'assistant') return;
    const stick = isNearBottom();
    b.innerHTML = mdToHtml(parseReply(last.text).text);
    if(stick) scrollBottom(true);
  });
}

/**
 * Whether the chat thread is scrolled within 180px of the bottom.
 * * @returns {boolean}
 */
function isNearBottom(){
  const t = $('#thread');
  return t.scrollHeight - t.scrollTop - t.clientHeight < 180;
}
/**
 * Scroll the thread to the bottom, or only when already near it.
 * * @param {boolean} force - scroll unconditionally
 */
function scrollBottom(force){
  const t = $('#thread');
  if(force || isNearBottom()) t.scrollTop = t.scrollHeight;
}

/**
 * Auto-size a textarea up to ~138px then scroll.
 * * @param {HTMLTextAreaElement} el
 */
function grow(el){
  if(!el) return;
  el.style.height = 'auto';
  el.style.height = Math.min(el.scrollHeight, 138) + 'px';
}

/**
 * Refresh composer/attach button disabled states from current input,
 * * pending photos and busy/ready flags. Side effect: mutates DOM.
 */
function updateSend(){
  const input = $('#chatInput');
  const has = input.value.trim().length > 0 || S.pending.length > 0;
  $('#sendBtn').disabled = S.busy || !has || !aiReady();
  $('#sendBtn').hidden = S.busy;
  $('#stopBtn').hidden = !S.busy;
  $('#attachBtn').disabled = S.pending.length >= MAX_IMAGES;
  $('#shootBtn').disabled = S.pending.length >= MAX_IMAGES;
  $('#pickBtn').disabled = S.setupImages.length >= MAX_IMAGES;
  $('#snapBtn').disabled = S.setupImages.length >= MAX_IMAGES;
  $('#askBtn').disabled = S.busy || !aiReady();
  grow(input);
}

/**
 * Switch between the setup and chat views, re-rendering the target.
 * * @param {string} which - 'setup' | 'chat'
 */
function showView(which){
  const isChat = which === 'chat';
  $('#setupView').hidden = isChat;
  $('#chatView').hidden = !isChat;
  document.body.classList.toggle('chatting', isChat);
  if(isChat){
    renderThread();
    requestAnimationFrame(() => scrollBottom(true));
  } else {
    renderSetup();
    window.scrollTo({ top:0, behavior:'smooth' });
  }
}

/* ------------------------------------------------------------------ *
 * Confirm dialog — promise-based replacement for window.confirm()
 * ------------------------------------------------------------------ */
let confirmResolve = null;
/**
 * Show the in-page confirm sheet as a promise (replaces window.confirm).
 * * Resolves false for a still-open previous dialog when a new one opens.
 * * @param {object} [opts] - {title, message, ok}
 * * @returns {Promise<boolean>} true on confirm
 */
function confirmDialog(opts){
  opts = opts || {};
  return new Promise(resolve => {
    if(confirmResolve) confirmResolve(false);
    confirmResolve = resolve;
    $('#confirmTitle').textContent = opts.title || t('confirm.defaultTitle');
    $('#confirmText').textContent = opts.message || '';
    $('#confirmOk').textContent = opts.ok || t('confirm.defaultOk');
    $('#confirmSheet').hidden = false;
    $('#confirmOk').focus();
  });
}
/**
 * Close the confirm sheet and settle its promise.
 * * @param {boolean} result - value the pending promise resolves with
 */
function closeConfirm(result){
  if($('#confirmSheet').hidden) return;
  $('#confirmSheet').hidden = true;
  const r = confirmResolve;
  confirmResolve = null;
  if(r) r(!!result);
}

/* ------------------------------------------------------------------ *
 * Conversation
 * ------------------------------------------------------------------ */
/**
 * Append a user message and run one assistant turn.
 * * Guards: ignores while busy, requires endpoint+model (opens settings
 * * otherwise), and needs text or at least one photo. Side effect:
 * * mutates S.messages and switches to the chat view.
 * * @param {string} text - user text
 * * @param {string[]} [images] - photo data URLs
 */
async function sendMessage(text, images){
  const clean = String(text || '').trim();
  const imgs = (images || []).slice(0, MAX_IMAGES);
  if(S.busy) return;
  if(!S.cfg.baseUrl || !S.cfg.model){
    toast(t('toast.needEndpoint'));
    openSettings();
    return;
  }
  if(!clean && !imgs.length) return;
  S.messages.push({ id:uid(), role:'user', text:clean, images:imgs, ts:Date.now() });
  S.error = '';
  save();
  showView('chat');
  await runTurn();
}

/**
 * Send the current user message to the model and stream the reply.
 * * Creates an AbortController in S.abort for the stop button; on abort
 * * keeps partial text and drops the empty placeholder reply. Finally,
 * * splits off the hidden FOLLOW-UPS block and fetches chips separately
 * * when the model omitted them.
 */
async function runTurn(){
  if(S.busy) return;
  const last = S.messages[S.messages.length - 1];
  if(!last || last.role !== 'user') return;
  if(!S.cfg.baseUrl || !S.cfg.model){
    toast(t('toast.needEndpoint'));
    openSettings();
    return;
  }
  const hadImages = !!(last.images && last.images.length) && S.cfg.vision;
  const reply = { id:uid(), role:'assistant', text:'', ts:Date.now() };
  S.messages.push(reply);
  S.busy = true;
  S.error = '';
  renderThread();
  scrollBottom(true);

  const ctrl = new AbortController();
  S.abort = ctrl;
  updateSend();

  try {
    const full = await chat(buildApiMessages(), {
      stream:true,
      signal:ctrl.signal,
      maxTokens:1300,
      onDelta: (t) => { reply.text = t; schedulePaint(); }
    });
    reply.text = String(full || reply.text || '').trim();
    if(!reply.text) throw new Error(t('error.emptyReply'));
  } catch(err){
    if(err && err.name === 'AbortError'){
      reply.text = String(reply.text || '').trim();
      if(!reply.text) S.messages.pop();
    } else {
      S.error = describeFetchError(err);
      // Hint that a vision-capable model may be needed when photos were sent.
      if(hadImages) S.error += t('error.photosNote');
      if(!String(reply.text || '').trim()) S.messages.pop();
    }
  } finally {
    // Split off the hidden FOLLOW-UPS block: it drives the suggestion
    // chips and must never render inside the visible reply.
    const parsed = parseReply(reply.text);
    reply.text = parsed.text;
    reply.followUps = parsed.followUps;
    S.busy = false;
    S.abort = null;
    save();
    renderThread();
    scrollBottom(false);
    // If the model skipped the hidden block this turn, fetch the chips
    // separately so they do not disappear after the first reply.
    if(!reply.followUps.length && !S.error) fillFollowUps(reply);
  }
}

/**
 * Handle the setup form: validate input and endpoint, confirm before
 * * discarding an existing conversation, then send the first message.
 */
async function startAsk(){
  const text = $('#qInput').value.trim();
  const imgs = S.setupImages.slice();
  if(!text && !imgs.length){
    toast(t('toast.describeFirst'));
    $('#qInput').focus();
    return;
  }
  if(!S.cfg.baseUrl || !S.cfg.model){
    toast(t('toast.needEndpoint'));
    openSettings();
    return;
  }
  if(S.messages.length && !(await confirmDialog({
    title:t('confirm.new.title'),
    message:t('confirm.new.message'),
    ok:t('btn.startOver')
  }))) return;

  S.messages = [];
  S.error = '';
  S.pending = [];
  S.setupImages = [];
  S.draft = '';
  $('#qInput').value = '';
  renderPhotos();
  sendMessage(text || t('msg.photoOnly'), imgs);
}

/**
 * Re-run the last user turn after an error or empty reply.
 * * Pops a trailing empty assistant message first.
 */
function retry(){
  if(S.busy) return;
  const last = S.messages[S.messages.length - 1];
  if(last && last.role === 'assistant' && !last.text.trim()) S.messages.pop();
  if(!S.messages.length || S.messages[S.messages.length - 1].role !== 'user') return;
  S.error = '';
  runTurn();
}

/**
 * Abort any in-flight reply, confirm, then clear all conversation state
 * * and return to the setup view.
 */
async function newConversation(){
  if(S.busy && S.abort) S.abort.abort();
  if(S.messages.length && !(await confirmDialog({
    title:t('confirm.new.title'),
    message:t('confirm.new.message'),
    ok:t('btn.startOver')
  }))) return;
  S.busy = false;
  S.abort = null;
  S.messages = [];
  S.error = '';
  S.pending = [];
  S.draft = '';
  $('#qInput').value = '';
  save();
  showView('setup');
}

/* ------------------------------------------------------------------ *
 * Settings
 * ------------------------------------------------------------------ */
/**
 * Apply S.theme to <html data-theme>, the theme-color meta and the
 * * theme button label. Side effect: mutates DOM.
 */
function applyTheme(){
  const dark = S.theme === 'dark';
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
  const meta = $('#themeColor');
  if(meta) meta.setAttribute('content', dark ? '#0e1412' : '#f7f4ec');
  const btn = $('#themeBtn');
  if(btn){
    const label = dark ? t('theme.toLight') : t('theme.toDark');
    btn.setAttribute('aria-label', label);
    btn.setAttribute('title', label);
  }
}

/**
 * Populate the settings form from S.cfg and open the settings sheet.
 * * Side effect: mutates DOM.
 */
function openSettings(){
  $('#cfgUrl').value = S.cfg.baseUrl || '';
  $('#cfgKey').value = S.cfg.apiKey || '';
  $('#cfgModel').value = S.cfg.model || '';
  $('#cfgTemp').value = S.cfg.temperature == null ? 0.4 : S.cfg.temperature;
  $('#cfgTempVal').textContent = Number($('#cfgTemp').value).toFixed(2);
  $('#cfgVision').checked = !!S.cfg.vision;
  $('#cfgKey').type = 'password';
  $('#toggleKey').textContent = t('key.show');
  $('#modelChips').hidden = true;
  $('#modelChips').innerHTML = '';
  setTest('');
  updateResolved();
  $('#settingsSheet').hidden = false;
  $('#settingsForm').dataset.open = '1';
  setTimeout(() => $('#cfgUrl').focus(), 60);
}

/**
 * Hide the settings sheet and clear its open flag.
 */
function closeSettings(){
  $('#settingsSheet').hidden = true;
  delete $('#settingsForm').dataset.open;
}

/**
 * Show the resolved chat-completions URL under the base URL input.
 * * Side effect: mutates #cfgResolved text.
 */
function updateResolved(){
  const raw = $('#cfgUrl').value.trim();
  $('#cfgResolved').textContent = raw ? resolveEndpoint(raw) : '—';
}

/**
 * Read and normalize the settings form into a cfg object.
 * * Bare hostnames get https:// prepended so users can paste "host/v1".
 * * @returns {object} {baseUrl, apiKey, model, temperature, vision}
 */
function readSettingsForm(){
  let url = $('#cfgUrl').value.trim();
  // Bare hostnames get https:// so users can paste "host/v1" directly.
  if(url && !/^https?:\/\//i.test(url)) url = 'https://' + url;
  return {
    baseUrl: url.replace(/\/+$/, ''),
    apiKey: $('#cfgKey').value.trim(),
    model: $('#cfgModel').value.trim(),
    temperature: Number($('#cfgTemp').value),
    vision: $('#cfgVision').checked
  };
}

/**
 * Show a test-connection result line.
 * * @param {string} msg - message text
 * * @param {string} [kind] - 'ok' | 'bad' for styling
 */
function setTest(msg, kind){
  const el = $('#testResult');
  el.textContent = msg;
  el.className = 'testResult' + (kind ? ' ' + kind : '');
}

/**
 * Send a one-word probe message with the form's cfg to verify the
 * * endpoint, model and key actually work. Side effect: sets #testResult.
 */
async function testConnection(){
  const cfg = readSettingsForm();
  if(!cfg.baseUrl || !cfg.model){ setTest(t('test.needUrlModel'), 'bad'); return; }
  setTest(t('test.testing', { model: cfg.model }));
  try {
    const out = await chat([{ role:'user', content:'Reply with exactly one word: ready' }], { stream:false, cfg, maxTokens:12 });
    setTest(t('test.connected', { reply: String(out).trim().slice(0, 60) }), 'ok');
  } catch(err){
    setTest(describeFetchError(err), 'bad');
  }
}

/**
 * Query the endpoint's /models list and render clickable model-id chips.
 * * Side effects: fills #modelChips and sets #testResult.
 */
async function fetchModels(){
  const cfg = readSettingsForm();
  if(!cfg.baseUrl){ setTest(t('test.needUrl'), 'bad'); return; }
  const url = resolveEndpoint(cfg.baseUrl).replace(/\/chat\/completions$/i, '') + '/models';
  setTest(t('test.looking'));
  try {
    const res = await fetch(url, { headers: authHeaders(cfg) });
    if(!res.ok){
      setTest(t('test.listFail', { status: res.status }), 'bad');
      return;
    }
    const data = await res.json();
    const list = ((data && (data.data || data.models)) || [])
      .map(m => (m && (m.id || m.name)) || '')
      .filter(Boolean)
      .slice(0, 120);
    if(!list.length){ setTest(t('test.noModels'), 'bad'); return; }
    const box = $('#modelChips');
    box.hidden = false;
    box.innerHTML = list.map(id => '<button type="button" data-model="' + esc(id) + '">' + esc(id) + '</button>').join('');
    setTest(t('test.found', { n: list.length }), 'ok');
  } catch(err){
    setTest(describeFetchError(err), 'bad');
  }
}

/* ------------------------------------------------------------------ *
 * Wiring
 * ------------------------------------------------------------------ */
/**
 * Attach all DOM event listeners (setup, photos, chat, settings,
 * * confirm, keyboard). Called once at boot; handlers mutate S and DOM.
 */
function wire(){
  /* setup */
  $('#domainGrid').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-domain]');
    if(!btn) return;
    S.domain = btn.dataset.domain;
    renderDomains();
    renderHeader();
    save();
  });

  let draftTimer = 0;
  $('#qInput').addEventListener('input', (e) => {
    S.draft = e.target.value;
    clearTimeout(draftTimer);
    draftTimer = setTimeout(save, 350);
  });

  $('#setupForm').addEventListener('submit', (e) => {
    e.preventDefault();
    startAsk();
  });

  $('#resumeBtn').addEventListener('click', () => showView('chat'));
  $('#brandHome').addEventListener('click', () => showView('setup'));

  /* photos */
  // "Take photo" relies on the capture attribute, which phones honour but
  // desktops treat as a plain file picker — hide it on fine-pointer
  // devices so it doesn't just duplicate "Add photo".
  if(matchMedia('(hover:hover) and (pointer:fine)').matches){
    $('#snapBtn').hidden = true;
    $('#shootBtn').hidden = true;
  }
  $('#pickBtn').addEventListener('click', () => { attachTarget = 'setup'; $('#fileInput').click(); });
  $('#snapBtn').addEventListener('click', () => { attachTarget = 'setup'; $('#camInput').click(); });
  $('#attachBtn').addEventListener('click', () => { attachTarget = 'chat'; $('#fileInput').click(); });
  $('#shootBtn').addEventListener('click', () => { attachTarget = 'chat'; $('#camInput').click(); });
  ['fileInput', 'camInput'].forEach(id => {
    $('#' + id).addEventListener('change', async (e) => {
      const files = Array.from(e.target.files || []);
      e.target.value = '';
      await addFiles(files);
    });
  });

  document.addEventListener('click', (e) => {
    const rm = e.target.closest('[data-remove]');
    if(rm){
      const scope = rm.dataset.remove;
      const i = Number(rm.dataset.i);
      const arr = scope === 'setup' ? S.setupImages : scope === 'pending' ? S.pending : null;
      if(arr && !isNaN(i)){ arr.splice(i, 1); renderPhotos(); }
      return;
    }
    const zoom = e.target.closest('[data-zoom]');
    if(zoom && zoom.tagName === 'IMG') openLightbox(zoom.dataset.zoom);
  });

  $('#lightboxClose').addEventListener('click', closeLightbox);
  $('#lightbox').addEventListener('click', (e) => { if(e.target.id === 'lightbox') closeLightbox(); });

  /* chat */
  $('#homeBtn').addEventListener('click', () => showView('setup'));
  $('#newBtn').addEventListener('click', newConversation);

  const form = $('#composerForm');
  const input = $('#chatInput');
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if(S.busy) return;
    const text = input.value;
    const imgs = S.pending.slice(); // copy: pending is cleared below
    if(!text.trim() && !imgs.length) return;
    input.value = '';
    S.pending = [];
    grow(input);
    renderPhotos();
    sendMessage(text, imgs);
  });

  input.addEventListener('input', updateSend);
  const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  input.addEventListener('keydown', (e) => {
    // isComposing skips Enter presses that belong to an IME composition.
    if(e.key === 'Enter' && !e.shiftKey && !e.isComposing && !coarse){
      e.preventDefault();
      if(!$('#sendBtn').disabled) form.requestSubmit();
    }
  });

  $('#stopBtn').addEventListener('click', () => { if(S.abort) S.abort.abort(); });
  $('#retryBtn').addEventListener('click', retry);

  $('#followUps').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-prompt]');
    if(!btn || S.busy) return;
    sendMessage(btn.dataset.prompt, []);
  });

  /* header + settings */
  $('#themeBtn').addEventListener('click', () => {
    S.theme = S.theme === 'dark' ? 'light' : 'dark';
    applyTheme();
    save();
  });
  $('#connectBtn').addEventListener('click', openSettings);
  $('#settingsBtn').addEventListener('click', openSettings);
  $('#statusPill').addEventListener('click', openSettings);
  $('#setupSettings').addEventListener('click', openSettings);
  $('#confirmOk').addEventListener('click', () => closeConfirm(true));
  $$('[data-confirm-cancel]').forEach(el => el.addEventListener('click', () => closeConfirm(false)));
  $$('[data-close-settings]').forEach(el => el.addEventListener('click', closeSettings));

  $('#cfgUrl').addEventListener('input', updateResolved);
  $('#cfgTemp').addEventListener('input', (e) => {
    $('#cfgTempVal').textContent = Number(e.target.value).toFixed(2);
  });

  $('#toggleKey').addEventListener('click', () => {
    const key = $('#cfgKey');
    const show = key.type === 'password';
    key.type = show ? 'text' : 'password';
    $('#toggleKey').textContent = show ? t('key.hide') : t('key.show');
  });

  $('#testConn').addEventListener('click', testConnection);
  $('#fetchModels').addEventListener('click', fetchModels);

  $('#modelChips').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-model]');
    if(!btn) return;
    $('#cfgModel').value = btn.dataset.model;
    setTest(t('test.modelSet', { model: btn.dataset.model }), 'ok');
  });

  $('#settingsForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const cfg = readSettingsForm();
    if(!cfg.baseUrl){ setTest(t('test.needBaseUrl'), 'bad'); return; }
    if(!cfg.model){ setTest(t('test.needModelId'), 'bad'); return; }
    S.cfg = cfg;
    save();
    renderHeader();
    closeSettings();
    toast(t('toast.endpointSaved'));
  });

  document.addEventListener('keydown', (e) => {
    if(e.key !== 'Escape') return;
    if(confirmResolve){ closeConfirm(false); return; }
    if(!$('#lightbox').hidden) closeLightbox();
    else if($('#settingsForm').dataset.open) closeSettings();
  });
}

/* ------------------------------------------------------------------ *
 * Boot
 * ------------------------------------------------------------------ */
load();
applyTheme();
wire();
renderHeader();
renderSetup();

if(S.messages.length){
  showView('chat');
  renderThread();
  requestAnimationFrame(() => scrollBottom(true));
} else {
  showView('setup');
}


  /* ---------- Language selector ---------- */
  // Custom dropdown: the button face swaps to a short code on small screens
  // via CSS, while the menu always lists full names. Each language is a
  // separate HTML file, so picking one navigates to it.
  const langSelect = document.getElementById('langSelect');
  if (langSelect) {
    const langBtn = langSelect.querySelector('.lang-btn');
    const langMenu = langSelect.querySelector('.lang-menu');
    const langItems = [...langMenu.querySelectorAll('li')];
    const langFull = langBtn.querySelector('.lang-full');
    const langCode = langBtn.querySelector('.lang-code');
    const curFile = location.pathname.split('/').pop() || 'index.html';
    /**
 * Sync the language dropdown button label and aria-selected state with
 * * the current page's HTML file.
 */
const markLang = () => {
      langItems.forEach(li => {
        const on = li.dataset.value === curFile;
        li.setAttribute('aria-selected', on ? 'true' : 'false');
        if (on) { langFull.textContent = li.dataset.full; langCode.textContent = li.dataset.code; }
      });
    };
    /**
 * Close the language dropdown menu.
 */
const closeLang = () => { langMenu.hidden = true; langBtn.setAttribute('aria-expanded', 'false'); };
    markLang();
    langBtn.addEventListener('click', e => {
      e.stopPropagation();
      const open = langMenu.hidden;
      langMenu.hidden = !open;
      langBtn.setAttribute('aria-expanded', String(open));
    });
    langItems.forEach(li => li.addEventListener('click', () => { location.href = li.dataset.value; }));
    document.addEventListener('click', e => { if (!langSelect.contains(e.target)) closeLang(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') closeLang(); });
  }

  /* ---------- Share ---------- */
  // navigator.share where available (mobile share sheet); otherwise copy
  // the URL and confirm with a toast.
  /**
 * Share the current page via navigator.share, falling back to copying
 * * the URL to the clipboard with a toast confirmation.
 */
async function sharePage(){
    const data = { title: document.title, url: location.href };
    try {
      if (navigator.share) { await navigator.share(data); }
      else {
        await navigator.clipboard.writeText(location.href);
        toast(t('nav.copied'));
      }
    } catch (e) {}
  }
  const shareBtn = document.getElementById('shareBtn');
  if (shareBtn) shareBtn.addEventListener('click', sharePage);
  const footShare = document.getElementById('footShare');
  if (footShare) footShare.addEventListener('click', sharePage);

  /* ---------- Contact dialog ---------- */
  const contactSheet = document.getElementById('contactSheet');
  const contactForm = document.getElementById('contactForm');
  const contactStatus = document.getElementById('contactStatus');
  const cfSend = document.getElementById('cfSend');

  /**
 * Hide the contact dialog.
 */
function closeContact(){ if (contactSheet) contactSheet.hidden = true; }
  document.querySelectorAll('[data-contact-open]').forEach(btn => btn.addEventListener('click', () => {
    if (!contactSheet) return;
    contactStatus.hidden = true; contactStatus.textContent = '';
    contactStatus.className = 'cStatus';
    contactSheet.hidden = false;
    const n = document.getElementById('cfName'); if (n) n.focus();
  }));
  document.querySelectorAll('[data-close-contact]').forEach(el => el.addEventListener('click', closeContact));
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && contactSheet && !contactSheet.hidden) closeContact(); });

  if (contactForm) contactForm.addEventListener('submit', async ev => {
    ev.preventDefault();
    if (cfSend.disabled) return;
    /**
 * Show a contact-form status line, styled ok or err.
 * * @param {string} msg - status text (localized)
 * * @param {boolean} ok - success styling when true
 */
const status = (msg, ok) => {
      contactStatus.hidden = false;
      contactStatus.textContent = msg;
      contactStatus.className = 'cStatus ' + (ok ? 'ok' : 'err');
    };
    const name = document.getElementById('cfName').value.trim();
    const email = document.getElementById('cfEmail').value.trim();
    const message = document.getElementById('cfMessage').value.trim();
    if (!name) { status(t('contact.errName'), false); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { status(t('contact.errEmail'), false); return; }
    if (message.length < 10) { status(t('contact.errMessage'), false); return; }
    cfSend.disabled = true;
    const sendLabel = cfSend.querySelector('span');
    const oldLabel = sendLabel ? sendLabel.textContent : '';
    if (sendLabel) sendLabel.textContent = t('contact.sending');
    try {
      const body = new URLSearchParams({
        name, email, message,
        // Honeypot: bots fill hidden fields, humans never see this input.
        website: document.querySelector('#contactForm [name="website"]').value || ''
      });
      const res = await fetch('https://jctansg.alwaysdata.net/contact/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
        body
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok) {
        contactForm.reset();
        status(t('contact.success'), true);
        setTimeout(closeContact, 2200);
      } else {
        status(t('contact.error'), false);
      }
    } catch (e) {
      status(t('contact.error'), false);
    } finally {
      cfSend.disabled = false;
      if (sendLabel) sendLabel.textContent = oldLabel;
    }
  });

})();
