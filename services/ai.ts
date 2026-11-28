/**
 * Pulse OS v7 — AI Service
 * Handles all LLM interactions: local agent, cloud Gemini, streaming.
 */

import type {
  Message,
  Attachment,
  Memory,
  KnowledgeItem,
  Reminder,
  Task,
  UserProfile,
  Settings,
  Action,
  Source,
} from '@/types';
import { useStore } from '@/store';

// ============================================================================
// LOCAL AGENT (Zero API Key)
// ============================================================================

const KNOWLEDGE_SOURCES = {
  wikipedia: 'https://en.wikipedia.org/api/rest_v1/page/summary/',
  duckduckgo: 'https://api.duckduckgo.com/?format=json&no_html=1&skip_disambig=1&q=',
  openMeteo: 'https://api.open-meteo.com/v1/forecast',
  geoCode: 'https://geocoding-api.open-meteo.com/v1/search',
  exchange: 'https://open.er-api.com/v6/latest/',
  dictionary: 'https://api.dictionaryapi.dev/api/v2/entries/en/',
} as const;

async function fetchJson(url: string, timeout = 6000): Promise<any> {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeout);
  try {
    const res = await fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(id);
  }
}

function tokenize(text: string): string[] {
  return text.toLowerCase()
    .replace(/[^a-z0-9\s]/gi, ' ')
    .split(/\s+/)
    .filter(w => w.length >= 3);
}

function searchKnowledge(query: string, items: KnowledgeItem[]): KnowledgeItem[] {
  const terms = tokenize(query);
  return items
    .map(item => {
      const hay = `${item.title} ${item.content} ${item.tags.join(' ')}`.toLowerCase();
      const score = terms.filter(t => hay.includes(t)).length;
      return { item, score };
    })
    .filter(x => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map(x => x.item);
}

function searchMemory(query: string, memories: Memory[]): Memory[] {
  const terms = tokenize(query);
  return memories
    .map(m => ({ mem: m, score: terms.filter(t => m.text.toLowerCase().includes(t)).length }))
    .filter(x => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .map(x => x.mem);
}

export async function runLocalAgent(input: string, ctx: {
  profile: UserProfile;
  memories: Memory[];
  knowledge: KnowledgeItem[];
  reminders: Reminder[];
  tasks: Task[];
  history: Message[];
  attachment?: Attachment;
  webEnabled: boolean;
}): Promise<{ text: string; actions?: Action[]; sources?: Source[]; card?: any }> {
  const q = input.trim();
  const lower = q.toLowerCase();
  const now = Date.now();
  const firstName = ctx.profile.name?.split(' ')[0] || '';

  // Attachment analysis
  if (ctx.attachment) {
    return analyzeAttachment(ctx.attachment, q);
  }

  // Greetings
  if (/^(hi|hello|hey|namaste|yo|good\s+(morning|afternoon|evening))\b/i.test(lower)) {
    const hour = new Date().getHours();
    const tod = hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening';
    return { text: `Hey${firstName ? ` ${firstName}` : ''}! Good ${tod}. What can we tackle?` };
  }

  // Thanks
  if (/^(thanks|thank you|thx|ty|awesome|nice|cool)\b/i.test(lower)) {
    return { text: `Anytime${firstName ? `, ${firstName}` : ''}! What's next?` };
  }

  // Identity
  if (/\b(who am i|my profile|my details|my name)\b/i.test(lower)) {
    const p = ctx.profile;
    const parts = [p.name && `Name: ${p.name}`, p.address && `Location: ${p.address}`, p.email && `Email: ${p.email}`, p.phone && `Phone: ${p.phone}`].filter(Boolean);
    return { text: parts.length ? `Your profile: ${parts.join(', ')}` : 'Profile is empty. Add details in Settings.' };
  }

  // Time
  if (/\b(what time|current time|time now|today'?s date|what day)\b/i.test(lower)) {
    const fmt = new Date().toLocaleString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true });
    return { text: `It's **${fmt} IST**.` };
  }

  // Memory commands
  const rememberMatch = q.match(/(?:remember|note that|save)\s+(?:that\s+)?(.+)/i);
  if (rememberMatch) {
    const text = rememberMatch[1].trim();
    return { text: `Remembered: "${text}"`, card: { type: 'confirm', data: { action: 'remember', text } } };
  }

  if (/\b(forget|remove memory)\b/i.test(lower)) {
    const mem = searchMemory(q, ctx.memories)[0];
    if (mem) {
      return { text: `Forget "${mem.text}"?`, card: { type: 'confirm', data: { action: 'forget', id: mem.id } } };
    }
    return { text: 'No matching memory found.' };
  }

  // List memories
  if (/\b(list|show|what).*(memory|memories)\b/i.test(lower)) {
    if (!ctx.memories.length) return { text: 'No memories saved yet.' };
    const lines = ctx.memories.slice(0, 10).map((m, i) => `${i + 1}. ${m.text}`);
    return { text: `**Your memories (${ctx.memories.length}):**\n${lines.join('\n')}` };
  }

  // Reminders
  const remindMatch = q.match(/remind me (?:at|in|on)\s+(.+?)(?:\s+to\s+|\s+that\s+)?(.+)/i);
  if (remindMatch || /\bremind me\b/i.test(lower)) {
    const timeStr = remindMatch?.[1] || '';
    const title = remindMatch?.[2] || q.replace(/remind me (?:at|in|on)\s+.+?(?:\s+to\s+|\s+that\s+)?/i, '').trim() || 'Reminder';
    const when = parseTime(timeStr) || now + 60 * 60 * 1000;
    return { text: `Set reminder: "${title}" for ${new Date(when).toLocaleString('en-IN')}`, card: { type: 'reminder', data: { title, when, repeat: 'none' } } };
  }

  if (/\b(list|show|check).*(reminder|reminders)\b/i.test(lower)) {
    const active = ctx.reminders.filter(r => !r.done && r.when > now);
    if (!active.length) return { text: 'No upcoming reminders.' };
    const lines = active.slice(0, 10).map(r => `- **${r.title}** — ${new Date(r.when).toLocaleString('en-IN')}`);
    return { text: `**Upcoming reminders:**\n${lines.join('\n')}` };
  }

  // Tasks/Workflows
  if (/\b(list|show|what).*(task|workflow|routine|automation)\b/i.test(lower)) {
    if (!ctx.tasks.length) return { text: 'No workflows saved. Create one in Settings.' };
    const lines = ctx.tasks.map(t => `- **${t.title}** (say "${t.trigger}") — ${t.steps.length} steps, used ${t.runs}×`);
    return { text: `**Your workflows:**\n${lines.join('\n')}` };
  }

  // Math
  const math = tryMath(q);
  if (math) return { text: math };

  // Weather
  if (ctx.webEnabled && /\b(weather|temperature|forecast)\b/i.test(lower)) {
    const city = q.match(/(?:in|at|for)\s+([a-z\s]{2,30})/i)?.[1]?.trim() || ctx.profile.address?.split(',')[0] || 'Hyderabad';
    const weather = await fetchWeather(city);
    if (weather) return weather;
  }

  // Currency
  if (ctx.webEnabled) {
    const curMatch = q.match(/(\d+(?:\.\d+)?)\s*(usd|inr|eur|gbp|aud|cad|jpy|aed)\s+(?:to|in)\s+(usd|inr|eur|gbp|aud|cad|jpy|aed)/i);
    if (curMatch) {
      const rate = await fetchExchange(curMatch[2].toUpperCase(), curMatch[3].toUpperCase());
      if (rate) {
        const converted = (parseFloat(curMatch[1]) * rate).toFixed(2);
        return { text: `${curMatch[1]} ${curMatch[2].toUpperCase()} = **${converted} ${curMatch[3].toUpperCase()}** (1 ${curMatch[2].toUpperCase()} = ${rate.toFixed(4)} ${curMatch[3].toUpperCase()})`, sources: [{ title: 'ExchangeRate-API', url: 'https://www.exchangerate-api.com/' }] };
      }
    }
  }

  // Definition
  if (ctx.webEnabled) {
    const defMatch = q.match(/^(?:define|meaning of|what does)\s+([a-z-]+)/i);
    if (defMatch) {
      const def = await fetchDefinition(defMatch[1]);
      if (def) return { text: def, sources: [{ title: 'Dictionary API', url: `https://en.wiktionary.org/wiki/${defMatch[1]}` }] };
    }
  }

  // Knowledge search (local)
  const knowledgeHits = searchKnowledge(q, ctx.knowledge);
  const memoryHits = searchMemory(q, ctx.memories);

  if (knowledgeHits.length || memoryHits.length) {
    const sections: string[] = [];
    if (knowledgeHits.length) {
      sections.push(knowledgeHits.map(k => `**${k.title}**\n${k.content}`).join('\n\n'));
    }
    if (memoryHits.length) {
      sections.push(`From memory:\n${memoryHits.map(m => `- ${m.text}`).join('\n')}`);
    }
    return { text: sections.join('\n\n') };
  }

  // Web knowledge (Wikipedia, DuckDuckGo)
  if (ctx.webEnabled) {
    const wiki = await fetchWikipedia(q);
    if (wiki) return wiki;

    const ddg = await fetchDuckDuckGo(q);
    if (ddg) return ddg;
  }

  // Maps
  const mapMatch = q.match(/(?:directions? to|navigate to|maps? for|places? near)\s+(.+)/i);
  if (mapMatch) {
    const place = mapMatch[1].trim();
    return { text: `Opening **${place}** in Maps.`, actions: [{ type: 'maps', label: `Maps: ${place}`, payload: { query: place } }] };
  }

  // Open app
  const openMatch = q.match(/^(?:open|launch|start)\s+(.+)/i);
  if (openMatch) {
    const target = openMatch[1].trim();
    return { text: `Opening **${target}**...`, actions: [{ type: 'open', label: `Open ${target}`, payload: { target } }] };
  }

  // Call
  const callMatch = q.match(/^(?:call|dial|phone)\s+(.+)/i);
  if (callMatch) {
    return { text: `Calling **${callMatch[1].trim()}**...`, actions: [{ type: 'call', label: `Call ${callMatch[1].trim()}`, payload: { phone: callMatch[1].trim() } }] };
  }

  // Fallback with web search action
  const searchUrl = `https://www.google.com/search?q=${encodeURIComponent(q)}`;
  return {
    text: `I don't have a direct answer for "${q}". Try asking about weather, facts, reminders, or tell me what app to open.`,
    actions: [{ type: 'web', label: 'Search Google', payload: { url: searchUrl } }]
  };
}

// ============================================================================
// HELPERS
// ============================================================================

function analyzeAttachment(att: Attachment, question: string): any {
  if (att.data && att.type === 'file') {
    const text = att.data;
    const lines = text.split('\n').filter(l => l.trim());
    const words = text.split(/\s+/).filter(Boolean);
    const qTerms = tokenize(question);

    if (qTerms.length && !/summarize|overview|what is in/i.test(question)) {
      const hits = lines.filter(l => qTerms.some(t => l.toLowerCase().includes(t))).slice(0, 5);
      if (hits.length) return { text: `From **${att.name}**:\n${hits.map(h => `- ${h.slice(0, 200)}`).join('\n')}` };
    }

    return { text: `**${att.name}** (${words.length} words, ${lines.length} lines)\n\n${lines.slice(0, 5).map(l => l.slice(0, 200)).join('\n')}` };
  }

  if (att.type === 'image') {
    return { text: `Received image **${att.name}**. On-device mode can't analyze images. Save a note or set a reminder about it.` };
  }

  return { text: `Received **${att.name}**. Attach text files (.txt, .md, .json) for instant Q&A.` };
}

function tryMath(q: string): string | null {
  const cleaned = q.toLowerCase()
    .replace(/^(what is|calculate|calc|solve|evaluate)\s+/i, '')
    .replace(/\bpercent\s+of\b/gi, '% of ')
    .replace(/[?=]/g, '')
    .trim();

  const pct = cleaned.match(/^(-?\d+(?:\.\d+)?)\s*%\s*of\s*(-?\d+(?:\.\d+)?)$/);
  if (pct) return `${pct[1]}% of ${pct[2]} is **${((parseFloat(pct[1]) / 100) * parseFloat(pct[2])).toFixed(4)}**`;

  if (!/^[\d\s+\-*/().]+$/.test(cleaned) || !/[+\-*/]/.test(cleaned)) return null;

  try {
    const tokens = cleaned.match(/\d+(?:\.\d+)?|[+\-*/()]/g);
    if (!tokens || tokens.length > 40) return null;
    let pos = 0;
    const peek = () => tokens[pos];
    const consume = () => tokens[pos++];
    const parseExpr = (): number => {
      let left = parseTerm();
      while (peek() === '+' || peek() === '-') left = consume() === '+' ? left + parseTerm() : left - parseTerm();
      return left;
    };
    const parseTerm = (): number => {
      let left = parseFactor();
      while (peek() === '*' || peek() === '/') {
        const op = consume();
        const right = parseFactor();
        if (op === '/' && right === 0) throw new Error('Div by zero');
        left = op === '*' ? left * right : left / right;
      }
      return left;
    };
    const parseFactor = (): number => {
      if (peek() === '+') { consume(); return parseFactor(); }
      if (peek() === '-') { consume(); return -parseFactor(); }
      if (peek() === '(') { consume(); const v = parseExpr(); consume(); return v; }
      return Number(consume());
    };
    const result = parseExpr();
    if (pos !== tokens.length || !Number.isFinite(result)) return null;
    return `${cleaned} = **${Number.isInteger(result) ? result : result.toFixed(6)}**`;
  } catch {
    return null;
  }
}

async function fetchWeather(city: string): Promise<any> {
  const geo = await fetchJson(`${KNOWLEDGE_SOURCES.geoCode}?name=${encodeURIComponent(city)}&count=1&language=en&format=json`);
  const place = geo?.results?.[0];
  if (!place) return null;

  const wx = await fetchJson(`${KNOWLEDGE_SOURCES.openMeteo}?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,relative_humidity_2m,apparent_temperature,wind_speed_10m,weather_code&daily=temperature_2m_max,temperature_2m_min&timezone=auto`);
  const cur = wx?.current;
  if (!cur) return null;

  const codes: Record<number, string> = { 0: 'clear', 1: 'partly cloudy', 2: 'partly cloudy', 3: 'cloudy', 45: 'foggy', 48: 'foggy', 51: 'drizzle', 53: 'drizzle', 55: 'drizzle', 61: 'rain', 63: 'rain', 65: 'rain', 71: 'snow', 73: 'snow', 75: 'snow', 80: 'showers', 81: 'showers', 82: 'showers', 95: 'thunderstorm' };
  const desc = codes[cur.weather_code] || 'unknown';
  const max = wx?.daily?.temperature_2m_max?.[0];
  const min = wx?.daily?.temperature_2m_min?.[0];
  const range = max !== undefined && min !== undefined ? ` High ${Math.round(max)}°C / Low ${Math.round(min)}°C.` : '';

  return {
    text: `**${place.name}${place.admin1 ? `, ${place.admin1}` : ''}**: ${Math.round(cur.temperature_2m)}°C (feels ${Math.round(cur.apparent_temperature)}°C), ${desc}, ${cur.relative_humidity_2m}% humidity, ${Math.round(cur.wind_speed_10m)} km/h wind.${range}`,
    sources: [{ title: 'Open-Meteo', url: 'https://open-meteo.com/' }]
  };
}

async function fetchExchange(from: string, to: string): Promise<number | null> {
  const data = await fetchJson(`${KNOWLEDGE_SOURCES.exchange}${encodeURIComponent(from)}`);
  return data?.rates?.[to] || null;
}

async function fetchDefinition(word: string): Promise<string | null> {
  const data = await fetchJson(`${KNOWLEDGE_SOURCES.dictionary}${encodeURIComponent(word)}`);
  const entry = Array.isArray(data) ? data[0] : null;
  const def = entry?.meanings?.[0]?.definitions?.[0]?.definition;
  const ex = entry?.meanings?.[0]?.definitions?.[0]?.example;
  if (!def) return null;
  return `**${entry.word}** (${entry.meanings[0].partOfSpeech}): ${def}${ex ? `\nExample: "${ex}"` : ''}`;
}

async function fetchWikipedia(query: string): Promise<any> {
  const topic = query.replace(/^(who is|what is|tell me about|explain|where is|when was)\s+/i, '').replace(/[?!.]+$/g, '').trim();
  if (topic.length < 2) return null;

  const search = await fetchJson(`https://en.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(topic)}&limit=1&namespace=0&format=json`);
  const title = search?.[1]?.[0];
  if (!title) return null;

  const sum = await fetchJson(`${KNOWLEDGE_SOURCES.wikipedia}${encodeURIComponent(title)}`);
  if (sum?.extract && !/may refer to:/i.test(sum.extract)) {
    const sentences = sum.extract.match(/[^.!?]+[.!?]+/g) || [sum.extract];
    return {
      text: sentences.slice(0, 3).join(' ').trim(),
      sources: [{ title: `Wikipedia: ${title}`, url: sum.content_urls?.mobile?.page || `https://en.wikipedia.org/wiki/${encodeURIComponent(title)}` }]
    };
  }
  return null;
}

async function fetchDuckDuckGo(query: string): Promise<any> {
  const data = await fetchJson(`${KNOWLEDGE_SOURCES.duckduckgo}${encodeURIComponent(query)}`);
  if (data?.AbstractText) {
    return {
      text: data.AbstractText,
      sources: data.AbstractURL ? [{ title: data.AbstractSource || 'DuckDuckGo', url: data.AbstractURL }] : undefined
    };
  }
  return null;
}

function parseTime(str: string): number | null {
  const now = new Date();
  const s = str.toLowerCase().trim();

  // "in X minutes/hours"
  const inMatch = s.match(/in\s+(\d+)\s*(min|minute|hr|hour|h)/);
  if (inMatch) {
    const val = parseInt(inMatch[1]);
    const unit = inMatch[2].startsWith('h') ? 60 * 60 * 1000 : 60 * 1000;
    return Date.now() + val * unit;
  }

  // "at HH:MM" or "at H AM/PM"
  const atMatch = s.match(/at\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/);
  if (atMatch) {
    let h = parseInt(atMatch[1]);
    const m = parseInt(atMatch[2] || '0');
    const ap = atMatch[3];
    if (ap === 'pm' && h < 12) h += 12;
    if (ap === 'am' && h === 12) h = 0;
    const target = new Date();
    target.setHours(h, m, 0, 0);
    if (target <= now) target.setDate(target.getDate() + 1);
    return target.getTime();
  }

  return null;
}

// ============================================================================
// CLOUD GEMINI (Streaming)
// ============================================================================

const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta/models/';
const FORBIDDEN = /gemini-(1|2)\.|(-|^)pro($|-)/i;
const FALLBACKS = ['gemini-1.5-flash-latest', 'gemini-1.5-flash-8b-latest', 'gemini-flash-lite-latest'];

export async function streamGemini(
  apiKey: string,
  model: string,
  system: string,
  contents: any[],
  onChunk: (text: string) => void,
  search = false
): Promise<{ text: string; sources?: Source[] }> {
  const candidates = [model, ...FALLBACKS.filter(m => m !== model)].filter(m => !FORBIDDEN.test(m));
  let lastError: any;

  for (const m of candidates) {
    try {
      const body = JSON.stringify({
        systemInstruction: system ? { parts: [{ text: system }] } : undefined,
        contents,
        generationConfig: {
          temperature: 0.4,
          maxOutputTokens: 2048,
          thinkingConfig: /lite/i.test(m) ? { thinkingLevel: 'minimal' } : { thinkingLevel: 'low' },
        },
        ...(search ? { tools: [{ googleSearch: {} }] } : {}),
      });

      const res = await fetch(`${GEMINI_BASE}${encodeURIComponent(m)}:streamGenerateContent?alt=sse&key=${apiKey}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
      });

      if (!res.ok || !res.body) {
        lastError = new Error(`HTTP ${res.status}`);
        continue;
      }

      let fullText = '';
      const reader = res.body.getReader();
      const decoder = new TextDecoder();

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value, { stream: true });
        for (const line of chunk.split('\n')) {
          if (!line.startsWith('data: ')) continue;
          try {
            const data = JSON.parse(line.slice(6));
            const text = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
            if (text) {
              fullText += text;
              onChunk(fullText);
            }
          } catch {}
        }
      }

      // Extract sources from grounding metadata if search was used
      let sources: Source[] = [];
      if (search) {
        // Note: streaming doesn't easily return grounding metadata
        // Would need non-streaming call for sources
      }

      return { text: fullText, sources };
    } catch (e) {
      lastError = e;
    }
  }

  throw lastError || new Error('All models failed');
}

export async function completeGemini(
  apiKey: string,
  model: string,
  system: string,
  contents: any[],
  search = false
): Promise<{ text: string; sources?: Source[] }> {
  const candidates = [model, ...FALLBACKS.filter(m => m !== model)].filter(m => !FORBIDDEN.test(m));

  for (const m of candidates) {
    try {
      const res = await fetch(`${GEMINI_BASE}${encodeURIComponent(m)}:generateContent?key=${apiKey}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: system ? { parts: [{ text: system }] } : undefined,
          contents,
          generationConfig: {
            temperature: 0.4,
            maxOutputTokens: 2048,
            thinkingConfig: /lite/i.test(m) ? { thinkingLevel: 'minimal' } : { thinkingLevel: 'low' },
          },
          ...(search ? { tools: [{ googleSearch: {} }] } : {}),
        }),
      });

      if (!res.ok) continue;

      const data = await res.json();
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
      if (!text) continue;

      let sources: Source[] = [];
      if (search && data.candidates?.[0]?.groundingMetadata?.groundingChunks) {
        sources = data.candidates[0].groundingMetadata.groundingChunks
          .map((c: any) => ({ title: c.web?.title || 'Source', url: c.web?.uri || '' }))
          .filter((s: Source) => s.url)
          .slice(0, 6);
      }

      return { text, sources };
    } catch {}
  }

  throw new Error('All models failed');
}