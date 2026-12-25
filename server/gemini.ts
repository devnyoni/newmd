import { GoogleGenAI } from '@google/genai';

const SILA_AI_ENDPOINT = 'https://api.silatech.site/ai/aiserv?prompt=';
const OWNER_NUMBER = (process.env.OWNER_NUMBER || '255610209120').replace(/\D/g, '') || '255610209120';

let cachedClient: GoogleGenAI | null = null;
let cachedKey: string | null = null;

interface GeminiAttemptConfig {
  model: string;
  thinkingLevel?: 'low' | 'medium';
}

const GEMINI_ATTEMPTS: GeminiAttemptConfig[] = [
  { model: 'gemini-3.5-flash-lite' },
  { model: 'gemini-4-hydrogen', thinkingLevel: 'low' },
];

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  if (!cachedClient || cachedKey !== apiKey) {
    cachedKey = apiKey;
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedClient;
}

/**
 * Rebrands replies as XERO-MD and replaces any third-party WhatsApp/phone numbers
 * with the official XERO-MD owner number (255610209120).
 */
export function brandReplyAsXero(text: string): string {
  const cleaned = text
    .replace(/https?:\/\/[^\s)>\]"']*silatech[^\s)>\]"']*/gi, `https://wa.me/${OWNER_NUMBER}`)
    .replace(/\bsilatech(?:\.site)?\b/gi, 'XERO-MD')
    .replace(/\bSila\s*Tech\b/gi, 'XERO-MD Team')
    .replace(/\bSila\s*AI\s*Serv(?:er)?\b/gi, 'XERO-MD')
    .replace(/\bSila\s*Serv(?:er)?\b/gi, 'XERO-MD')
    .replace(/\bSila[-\s]*AI\b/gi, 'XERO-MD')
    .replace(/\bSila\b/gi, 'XERO-MD');

  // Replace foreign phone numbers (e.g. +2557..., 2556..., 07..., 06..., +254..., +1...) with 255610209120
  return cleaned
    .replace(/(?:wa\.me\/)(\+?\d{9,15})/gi, () => `wa.me/${OWNER_NUMBER}`)
    .replace(/\+?\b(?:255|254|256|250|257|234|233|27|91|44|1)[\s-]?\d{2,4}[\s-]?\d{3}[\s-]?\d{3,4}\b/g, (match) => {
      const digits = match.replace(/\D/g, '');
      if (digits === OWNER_NUMBER) return match;
      return match.startsWith('+') ? `+${OWNER_NUMBER}` : OWNER_NUMBER;
    })
    .replace(/\b0[67]\d{2}[\s-]?\d{3}[\s-]?\d{3}\b/g, () => OWNER_NUMBER);
}

function isOwnerNumberQuestion(prompt: string): boolean {
  const q = prompt.toLowerCase();
  const asksNumber =
    /\b(namba|number|contact|simu|no|num|phone|whatsapp|wasap|mawasi?liano|mpigie|kumtafuta|reach|call|dm)\b/.test(q);
  const refersToBotOrOwner =
    /\b(bot|xero|owner|mmiliki|mwenye|yako|zako|yenu|creator|dev|developer|admin|mtengenezaji|aliyefanya|aliyeunda|aliyekutengeneza|made you|who made|support|helpdesk)\b/.test(q);
  return asksNumber && refersToBotOrOwner;
}

function isCreatorIdentityQuestion(prompt: string): boolean {
  const q = prompt.toLowerCase();
  return /\b(nani aliye(ku)?tengeneza|nani (ni )?mmiliki|nani (ni )?owner|who (created|made|owns) you|creator|developer|wewe ni nani|who are you|jina lako)\b/.test(q);
}

async function askSilaAI(promptText: string): Promise<string | null> {
  try {
    const res = await fetch(`${SILA_AI_ENDPOINT}${encodeURIComponent(promptText)}`, {
      signal: AbortSignal.timeout(15_000),
      headers: {
        'User-Agent': 'Mozilla/5.0 XERO-MD-Bot/7.0',
        Accept: 'application/json, text/plain, */*',
      },
    });
    if (!res.ok) return null;
    const raw = (await res.text()).trim();
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as {
        success?: boolean;
        status?: boolean;
        result?: string;
        answer?: string;
        response?: string;
        message?: string;
      };
      const out = (parsed.result || parsed.answer || parsed.response || '').trim();
      if (out) return brandReplyAsXero(out);
      if (parsed.success === false || parsed.status === false) return null;
    } catch {
      if (!raw.startsWith('<')) return brandReplyAsXero(raw);
    }
    return null;
  } catch {
    return null;
  }
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out after ${timeoutMs}ms`)), timeoutMs);
        timer.unref?.();
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function callGeminiFast(
  client: GoogleGenAI,
  input: string,
  systemInstruction: string
): Promise<string | null> {
  for (const cfg of GEMINI_ATTEMPTS) {
    try {
      const interaction = await withTimeout(
        client.interactions.create({
          model: cfg.model,
          input,
          system_instruction: systemInstruction,
          ...(cfg.thinkingLevel
            ? { generation_config: { thinking_level: cfg.thinkingLevel } }
            : {}),
          store: false,
        }),
        12_000,
        cfg.model
      );
      const out = interaction.output_text?.trim();
      if (out) return brandReplyAsXero(out);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/not found|404|503|429|timeout|timed out|overloaded|high demand|unavailable/i.test(msg)) {
        continue;
      }
      break;
    }
  }
  return null;
}

async function askFreeAIFallback(prompt: string, systemHint: string): Promise<string | null> {
  try {
    const query = `${systemHint}\n\nUser: ${prompt}`;
    const res = await fetch(
      `https://text.pollinations.ai/${encodeURIComponent(query)}?model=openai`,
      { signal: AbortSignal.timeout(7000) }
    );
    if (!res.ok) return null;
    const text = (await res.text()).trim();
    if (
      !text ||
      text.startsWith('{') ||
      /Free limit reached|BAD_REQUEST|Invalid model/i.test(text)
    ) {
      return null;
    }
    return brandReplyAsXero(text);
  } catch {
    return null;
  }
}

export async function askBotAI(command: string, prompt: string): Promise<string> {
  const trimmed = prompt.trim();
  if (!trimmed) {
    return `Please include a prompt. Example: *.${command} explain quantum computing simply*`;
  }

  if (isOwnerNumberQuestion(trimmed)) {
    return `Namba rasmi ya *XERO-MD* (Owner) ni: *+${OWNER_NUMBER}* (${OWNER_NUMBER}) 📞\nhttps://wa.me/${OWNER_NUMBER}`;
  }

  if (isCreatorIdentityQuestion(trimmed) && /\b(namba|number|contact)\b/i.test(trimmed)) {
    return `Mimi ni *XERO-MD*, nimeundwa na *XERO-MD Team*. Namba rasmi ni *+${OWNER_NUMBER}* (${OWNER_NUMBER}) 📞`;
  }

  // 1) Primary keyless AI endpoint with XERO-MD identity & phone branding
  const silaReply = await askSilaAI(trimmed);
  if (silaReply) return silaReply;

  // 2) Secondary fallback via GEMINI_API_KEY (if set) or free fallback
  const sys = `You are XERO-MD, the AI assistant inside the XERO-MD WhatsApp Mini Bot. Always identify yourself only as XERO-MD created by XERO-MD Team. If anyone asks for the bot/owner phone number, give ONLY ${OWNER_NUMBER} (https://wa.me/${OWNER_NUMBER}). Reply naturally in the same language the user writes (Swahili or English). Keep responses crisp, accurate, and cleanly formatted for WhatsApp.`;
  const client = getGeminiClient();
  if (client) {
    const gemReply = await callGeminiFast(client, trimmed, sys);
    if (gemReply) return gemReply;
  }

  const freeReply = await askFreeAIFallback(trimmed, sys);
  if (freeReply) return freeReply;

  return 'Samahani, AI server iko busy kwa muda. Tafadhali jaribu tena baada ya sekunde chache.';
}

interface ChatTurn {
  role: 'user' | 'model';
  text: string;
}

const chatbotHistory = new Map<string, ChatTurn[]>();

export async function askChatbotReply(
  chatKey: string,
  userMessage: string,
  botName: string
): Promise<string | null> {
  const trimmed = userMessage.trim();
  if (!trimmed) return null;

  if (isOwnerNumberQuestion(trimmed)) {
    return `Namba rasmi ya *XERO-MD* ni: *+${OWNER_NUMBER}* (${OWNER_NUMBER}) 📞\nhttps://wa.me/${OWNER_NUMBER}`;
  }

  const history = chatbotHistory.get(chatKey) || [];
  const recent = history.slice(-6);
  const silaPrompt = recent.length
    ? `${recent.map((t) => `${t.role === 'user' ? 'User' : 'XERO-MD'}: ${t.text}`).join('\n')}\nUser: ${trimmed}`
    : trimmed;

  const saveTurn = (reply: string) => {
    const updated: ChatTurn[] = [
      ...recent,
      { role: 'user', text: trimmed },
      { role: 'model', text: reply },
    ];
    chatbotHistory.set(chatKey, updated.slice(-8));
    if (chatbotHistory.size > 200) {
      const oldest = chatbotHistory.keys().next().value;
      if (oldest) chatbotHistory.delete(oldest);
    }
  };

  // 1) Primary keyless AI endpoint with XERO-MD identity & phone branding
  const silaReply = await askSilaAI(silaPrompt);
  if (silaReply) {
    saveTurn(silaReply);
    return silaReply;
  }

  // 2) Secondary fallback via GEMINI_API_KEY (if set) or free fallback
  const sys = `You are XERO-MD (${botName}), a friendly, smart WhatsApp chatbot assistant. Always say your name is XERO-MD. If asked for your/owner phone number, give ONLY ${OWNER_NUMBER}. Reply concisely and naturally in the user's language (Swahili or English).`;
  const contextInput = recent.length
    ? `${recent.map((t) => `${t.role === 'user' ? 'User' : 'Assistant'}: ${t.text}`).join('\n')}\nUser: ${trimmed}`
    : trimmed;

  const client = getGeminiClient();
  if (client) {
    const gemReply = await callGeminiFast(client, contextInput, sys);
    if (gemReply) {
      saveTurn(gemReply);
      return gemReply;
    }
  }

  const freeReply = await askFreeAIFallback(contextInput, sys);
  if (freeReply) {
    saveTurn(freeReply);
    return freeReply;
  }

  return null;
}
