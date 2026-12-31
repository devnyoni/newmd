import { GoogleGenAI } from '@google/genai';

const SILA_AI_ENDPOINT = 'https://api.silatech.site/ai/nova?q=';
const OWNER_NUMBER = (process.env.OWNER_NUMBER || '255610209120').replace(/\D/g, '') || '255610209120';
const CHANNEL_URL =
  (process.env.CHANNEL_URL || 'https://whatsapp.com/channel/0029VbAffhD2ZjChG9DX922r').trim() ||
  'https://whatsapp.com/channel/0029VbAffhD2ZjChG9DX922r';

export const CHATBOT_NAME = 'NYONI-TECH';
export const CHATBOT_TEAM = 'NYONI-TECH TEAM';

let cachedClient: GoogleGenAI | null = null;
let cachedKey: string | null = null;

interface GeminiAttemptConfig {
  model: string;
  thinkingLevel?: 'low' | 'medium';
}

const GEMINI_MULTIMODAL_ATTEMPTS: GeminiAttemptConfig[] = [
  { model: 'gemini-3.5-flash-lite' },
  { model: 'gemini-helium', thinkingLevel: 'low' },
  { model: 'gemini-4-hydrogen', thinkingLevel: 'low' },
];

export interface MediaAttachment {
  buffer: Buffer;
  mimeType: string;
  kind: 'image' | 'video' | 'audio';
}

export interface BotAIResult {
  text: string;
  imageBuffer?: Buffer;
}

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

const CHATBOT_RESPECTFUL_EMOJIS = ['😊', '🙏', '✨', '👍', '🤝', '🌟', '👏', '🫡'];
const EMOJI_DETECT_RE = /\p{Extended_Pictographic}/gu;

function formatShortChatbotReply(text: string): string {
  let clean = text.replace(/\n{2,}/g, ' ').replace(/\s+/g, ' ').trim();
  if (!clean) return clean;

  // Keep replies short & clear (1-2 crisp sentences max) unless sharing a link/number
  const hasLink = /https?:\/\/\S+/i.test(clean);
  if (!hasLink && clean.length > 190) {
    const sentences = clean.match(/[^.!?]+[.!?]+(?:\s+|$)|[^.!?]+$/g) || [clean];
    let picked = '';
    for (const s of sentences) {
      const candidate = (picked + s).trim();
      if (picked && candidate.length > 185) break;
      picked = candidate;
      if (sentences.indexOf(s) >= 1) break;
    }
    clean = picked || clean.slice(0, 180).trim();
    if (!/[.!?…\p{Extended_Pictographic}]$/u.test(clean)) {
      clean += '.';
    }
  }

  // Always include at least 1 respectful emoji (1–2 total)
  const existingEmojis = clean.match(EMOJI_DETECT_RE) || [];
  if (existingEmojis.length === 0) {
    const em = CHATBOT_RESPECTFUL_EMOJIS[Math.floor(Math.random() * CHATBOT_RESPECTFUL_EMOJIS.length)];
    clean = `${clean} ${em}`;
  }

  return clean;
}

function buildChatbotSystemInstruction(botName: string): string {
  return [
    `You are ${CHATBOT_NAME}, the fast WhatsApp AI assistant of ${CHATBOT_TEAM} (${botName}).`,
    `Always refer to yourself as ${CHATBOT_NAME} wa ${CHATBOT_TEAM}. Never mention Sila or any other third-party AI/bot brand.`,
    `Official owner WhatsApp number: +${OWNER_NUMBER} (https://wa.me/${OWNER_NUMBER}).`,
    `Official WhatsApp Channel link: ${CHANNEL_URL}`,
    `If asked about the owner or contact, always give +${OWNER_NUMBER}. If asked for a link or channel, always send ${CHANNEL_URL}.`,
    `Reply VERY SHORT and CLEAR in the user's language (Swahili or English): maximum 1 to 2 brief sentences, no long paragraphs or bullet lists.`,
    `Always include 1 or 2 respectful, friendly emojis (e.g. 😊, 🙏, 👍, ✨, 🤝).`,
  ].join(' ');
}

/**
 * Rebrands replies as NYONI-TECH / NYONI-TECH TEAM and replaces any third-party
 * WhatsApp/phone numbers with 255610209120 and third-party channels/links with CHANNEL_URL.
 */
export function brandReplyAsNyoniTech(text: string): string {
  const cleaned = text
    .replace(/https?:\/\/(?:www\.)?(?:whatsapp\.com\/channel|chat\.whatsapp\.com)\/[^\s)>\]"']+/gi, CHANNEL_URL)
    .replace(/https?:\/\/[^\s)>\]"']*silatech[^\s)>\]"']*/gi, CHANNEL_URL)
    .replace(/\b(?:https?:\/\/)?(?:www\.)?silatech(?:\.site)?\b/gi, CHATBOT_TEAM)
    .replace(/\bSila\s*AI\s*Nova\b/gi, CHATBOT_NAME)
    .replace(/\bNova\s*AI\b/gi, CHATBOT_NAME)
    .replace(/\bSILA\s*API\b/gi, CHATBOT_NAME)
    .replace(/\bSila\s*Tech\b/gi, CHATBOT_TEAM)
    .replace(/\bSila\s*AI\s*Serv(?:er)?\b/gi, CHATBOT_NAME)
    .replace(/\bSila\s*Serv(?:er)?\b/gi, CHATBOT_NAME)
    .replace(/\bSila\s*MD\b/gi, CHATBOT_NAME)
    .replace(/\bSila\s*(?:Bot|Assistant)\b/gi, CHATBOT_NAME)
    .replace(/\bSila[-\s]*AI\b/gi, CHATBOT_NAME)
    .replace(/\bSila\b/gi, CHATBOT_NAME)
    .replace(
      /Sina namba ya simu wala channel binafsi\.?|I don['’]t have a personal channel or owner number\.?/gi,
      `Namba ya Owner ni +${OWNER_NUMBER} (https://wa.me/${OWNER_NUMBER}) na Channel rasmi ni ${CHANNEL_URL}.`
    );

  return cleaned
    .replace(/(?:wa\.me\/)(\+?\d{9,15})/gi, () => `wa.me/${OWNER_NUMBER}`)
    .replace(/\+?\b(?:255|254|256|250|257|234|233|27|91|44|1)[\s-]?\d{2,4}[\s-]?\d{3}[\s-]?\d{3,4}\b/g, (match) => {
      const digits = match.replace(/\D/g, '');
      if (digits === OWNER_NUMBER) return match;
      return match.startsWith('+') ? `+${OWNER_NUMBER}` : OWNER_NUMBER;
    })
    .replace(/\b0[67]\d{2}[\s-]?\d{3}[\s-]?\d{3}\b/g, () => OWNER_NUMBER);
}

export const brandReplyAsXero = brandReplyAsNyoniTech;

function isOwnerNumberQuestion(prompt: string): boolean {
  const q = prompt.toLowerCase();
  const asksNumber =
    /\b(namba|number|contact|simu|no|num|phone|whatsapp|wasap|mawasi?liano|mpigie|kumtafuta|reach|call|dm)\b/.test(q);
  const refersToBotOrOwner =
    /\b(bot|xero|nyoni|owner|mmiliki|mwenye|yako|zako|yenu|creator|dev|developer|admin|mtengenezaji|aliyefanya|aliyeunda|aliyekutengeneza|made you|who made|support|helpdesk|team)\b/.test(q);
  return asksNumber && refersToBotOrOwner;
}

function isChannelOrLinkQuestion(prompt: string): boolean {
  const q = prompt.toLowerCase();
  const asksLinkOrChannel =
    /\b(channel|chanell|chanel|chaneli|link|kiungo|group|kundi|updates)\b/.test(q);
  const refersToBotOrOwner =
    /\b(bot|xero|nyoni|owner|yako|zako|yenu|rasmi|official|whatsapp|wasap|nipe|tuma|nipatie|niwapatie|nipate|send|give|share|channel|chanell|chaneli)\b/.test(q);
  return asksLinkOrChannel && refersToBotOrOwner;
}

function isCreatorIdentityQuestion(prompt: string): boolean {
  const q = prompt.toLowerCase();
  return /\b(nani aliye(ku)?tengeneza|nani ali(ku)?tengeneza|unatengenezwa na nani|nani (ni )?mmiliki|nani mwenye bot|nani (ni )?owner|who (created|made|owns) you|creator|developer|wewe ni nani|who are you|jina lako|unaitwa nani)\b/.test(q);
}

function matchQuickGreeting(prompt: string): string | null {
  const clean = prompt.toLowerCase().replace(/[!?.🙏🔥❤️😁😂👋⚡✨]+/g, '').trim();
  if (/^(hi|hello|hey|yo|oy|oya|mambo|mambo vipi|vipi|niaje|sasa|habari|habari yako|za asubuhi|za mchana|za jioni|salama|shikamoo|bro|mkuu)$/.test(clean)) {
    const isSwahili = /^(oy|oya|mambo|mambo vipi|vipi|niaje|sasa|habari|habari yako|za |salama|shikamoo|mkuu)/.test(clean);
    if (isSwahili) {
      const pool = [
        `Poa kabisa! Nikusaidie nini leo? 😊`,
        `Salama sana! Uliza chochote nikujibu chapu. 🙏✨`,
        `Fresh kabisa! Una swali gani leo? 👍`,
      ];
      return pool[Math.floor(Math.random() * pool.length)];
    }
    const enPool = [
      `Hey! I'm *${CHATBOT_NAME}* — how can I help you? 😊`,
      `Hello! Ask me anything anytime. ✨👍`,
    ];
    return enPool[Math.floor(Math.random() * enPool.length)];
  }
  if (/^(asante|asanteni|shukran|thanks|thank you|thx|poa|sawa|ok|okay|nzuri)$/.test(clean)) {
    return /^thanks|thank you|thx|ok|okay$/.test(clean)
      ? `You're welcome! Happy to help anytime. 🙏😊`
      : `Karibu sana! Niko tayari muda wowote. 🙏✨`;
  }
  return null;
}

function extractImageGenerationPrompt(text: string): string | null {
  const t = text.trim();
  if (!t) return null;

  // Never treat image inspection requests as image generation
  if (
    /\b(chunguza|angalia|soma|eleza|describe|analyze|analyse|inspect|what is in|nini hii|ni nini)\b.*\b(picha|image|photo|picture)\b/i.test(t)
  ) {
    return null;
  }

  const patterns: RegExp[] = [
    /(?:ni)?(?:tengenez(?:a|e|ea|ee)|unda|chora|fanya|buni|nipe|nitumie|generate|create|make|draw|paint|design|render)\s+(?:me\s+)?(?:an?\s+)?(?:picha|image|photo|picture|art|logo|avatar|wallpaper|illustration)(?:\s+(?:ya|za|of|about|showing|with|yenye))?\s*[:\-]?\s*(.+)/i,
    /^(?:imagine|dalle|genimg)\s+(.+)/i,
  ];

  for (const rx of patterns) {
    const m = t.match(rx);
    if (m?.[1] && m[1].trim().length >= 2) {
      return m[1].trim();
    }
  }
  return null;
}

function isSocialOrVideoAccountQuery(text: string): boolean {
  const q = text.toLowerCase();
  const hasSocialUrl =
    /(?:https?:\/\/)?(?:www\.|vm\.|vt\.|m\.)?(?:tiktok\.com|instagram\.com|youtube\.com|youtu\.be|facebook\.com|fb\.com|x\.com|twitter\.com|threads\.net|github\.com|linkedin\.com|twitch\.tv|snapchat\.com|t\.me)\/\S+/i.test(
      q
    );
  if (hasSocialUrl) return true;

  const mentionsPlatform =
    /\b(tiktok|instagram|insta|ig|youtube|yt|facebook|fb|twitter|x\.com|threads|snapchat|github|telegram|mitandao|social media)\b/i.test(q);
  const asksAccountOrVideo =
    /\b(account|akaunti|akauti|profile|wasifu|followers|wafuasi|subscribers|channel|chanel|video|videos|angalia|chunguza|check|lookup|tafiti|bio|username|handle|@[\w.]{2,})\b/i.test(
      q
    );
  return mentionsPlatform && asksAccountOrVideo;
}

async function askSilaAI(promptText: string, timeoutMs = 5000): Promise<string | null> {
  try {
    const res = await fetch(`${SILA_AI_ENDPOINT}${encodeURIComponent(promptText)}`, {
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        'User-Agent': 'Mozilla/5.0 NYONI-TECH-Bot/7.0',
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
        result?: string | { response?: string; answer?: string; text?: string };
        answer?: string;
        response?: string;
        message?: string;
      };
      const nestedResult =
        parsed.result && typeof parsed.result === 'object'
          ? parsed.result.response || parsed.result.answer || parsed.result.text || ''
          : typeof parsed.result === 'string'
          ? parsed.result
          : '';
      const out = (nestedResult || parsed.answer || parsed.response || '').trim();
      if (out) return brandReplyAsNyoniTech(out);
      if (parsed.success === false || parsed.status === false) return null;
    } catch {
      if (!raw.startsWith('<')) return brandReplyAsNyoniTech(raw);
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

function extractUrlCitations(interaction: unknown): Array<{ url: string; title?: string }> {
  const sources: Array<{ url: string; title?: string }> = [];
  const seen = new Set<string>();
  const steps = (interaction as { steps?: Array<Record<string, unknown>> })?.steps ?? [];
  for (const step of steps) {
    if (step?.type === 'model_output' && Array.isArray(step.content)) {
      for (const block of step.content as Array<Record<string, unknown>>) {
        if (block?.type === 'text' && Array.isArray(block.annotations)) {
          for (const ann of block.annotations as Array<Record<string, unknown>>) {
            if (ann?.type === 'url_citation' && typeof ann.url === 'string' && !seen.has(ann.url)) {
              seen.add(ann.url);
              sources.push({
                url: ann.url,
                title: typeof ann.title === 'string' ? ann.title : undefined,
              });
            }
          }
        }
      }
    }
  }
  return sources;
}

async function callGeminiInteraction(
  client: GoogleGenAI,
  input: unknown,
  systemInstruction: string,
  options?: { useSearch?: boolean; useUrlContext?: boolean; timeoutMs?: number }
): Promise<{ text: string; sources: Array<{ url: string; title?: string }> } | null> {
  const tools: Array<Record<string, unknown>> = [];
  if (options?.useSearch) tools.push({ type: 'google_search' });
  if (options?.useUrlContext) tools.push({ type: 'url_context' });

  for (const cfg of GEMINI_MULTIMODAL_ATTEMPTS) {
    try {
      const payload: Record<string, unknown> = {
        model: cfg.model,
        input,
        system_instruction: systemInstruction,
        store: false,
      };
      if (cfg.thinkingLevel) {
        payload.generation_config = { thinking_level: cfg.thinkingLevel };
      }
      if (tools.length > 0) {
        payload.tools = tools;
      }

      const interaction = await withTimeout(
        client.interactions.create(payload as never),
        options?.timeoutMs ?? 25_000,
        cfg.model
      );
      const out = interaction.output_text?.trim();
      if (out) {
        return {
          text: brandReplyAsNyoniTech(out),
          sources: extractUrlCitations(interaction),
        };
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/not found|404|503|429|timeout|timed out|overloaded|high demand|unavailable|unsupported/i.test(msg)) {
        continue;
      }
      break;
    }
  }
  return null;
}

async function askFreeAIFallback(prompt: string, systemHint: string, timeoutMs = 4500): Promise<string | null> {
  try {
    const query = `${systemHint}\n\nUser: ${prompt}`;
    const res = await fetch(
      `https://text.pollinations.ai/${encodeURIComponent(query)}?model=openai`,
      { signal: AbortSignal.timeout(timeoutMs) }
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
    return brandReplyAsNyoniTech(text);
  } catch {
    return null;
  }
}

async function fetchPublicSocialMetadata(text: string): Promise<string> {
  const urlMatch = text.match(/https?:\/\/[^\s)>\]"']+/i);
  if (!urlMatch) return '';
  const targetUrl = urlMatch[0];
  try {
    const parsed = new URL(targetUrl);
    if (!['http:', 'https:'].includes(parsed.protocol)) return '';

    if (parsed.hostname.includes('github.com')) {
      const segs = parsed.pathname.split('/').filter(Boolean);
      if (segs.length === 1) {
        const ghRes = await fetch(`https://api.github.com/users/${encodeURIComponent(segs[0])}`, {
          signal: AbortSignal.timeout(6000),
          headers: { 'User-Agent': 'NYONI-TECH-Bot/7.0', Accept: 'application/vnd.github+json' },
        });
        if (ghRes.ok) {
          const gh = (await ghRes.json()) as Record<string, unknown>;
          return `Public GitHub profile data: name=${gh.name || gh.login}, bio=${gh.bio || ''}, followers=${gh.followers}, following=${gh.following}, public_repos=${gh.public_repos}, location=${gh.location || ''}, url=${gh.html_url}`;
        }
      }
    }

    const res = await fetch(targetUrl, {
      signal: AbortSignal.timeout(7000),
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; NYONI-TECH/7.0)',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });
    if (!res.ok) return '';
    const html = (await res.text()).slice(0, 80_000);
    const title = html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1]?.trim() || '';
    const ogTitle =
      html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)?.[1]?.trim() || '';
    const ogDesc =
      html.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i)?.[1]?.trim() ||
      html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i)?.[1]?.trim() ||
      '';
    const pieces = [ogTitle || title, ogDesc].filter(Boolean);
    return pieces.length ? `Public page metadata for ${targetUrl}: ${pieces.join(' — ')}` : '';
  } catch {
    return '';
  }
}

export async function inspectMediaWithGemini(
  media: MediaAttachment,
  prompt: string,
  botName: string
): Promise<string> {
  const client = getGeminiClient();
  if (!client) {
    return `🤖 *${CHATBOT_NAME} (${CHATBOT_TEAM})*\nKuchunguza picha, video, au sauti kunahitaji *GEMINI_API_KEY* kwenye server Secrets.`;
  }

  const defaultPrompt =
    media.kind === 'video'
      ? 'Angalia na uchunguze video hii kwa makini kuanzia mwanzo hadi mwisho: eleza kinachotokea, sauti au mazungumzo kama yapo, maandishi yaliyoonekana, na muhtasari wake kwa Kiswahili sanifu.'
      : media.kind === 'audio'
      ? 'Sikiliza ujumbe huu wa sauti, elewa kilichozungumzwa, na umjibu mtumiaji moja kwa moja kwa lugha aliyotumia.'
      : 'Chunguza picha hii kwa makini: eleza kila kilichomo, maandishi yoyote yaliyoonekana, rangi, watu/vitu, na muktadha wake kwa lugha ya mtumiaji.';

  const finalPrompt = prompt.trim() || defaultPrompt;
  const sys = buildChatbotSystemInstruction(botName);

  // Large videos (>15MB) use Gemini Files API so we don't blow base64 payload limits
  if (media.kind === 'video' && media.buffer.length > 15 * 1024 * 1024) {
    let uploadedName: string | undefined;
    try {
      const uploaded = await withTimeout(
        client.files.upload({
          file: new Blob([new Uint8Array(media.buffer)], { type: media.mimeType || 'video/mp4' }),
          config: { mimeType: media.mimeType || 'video/mp4' },
        }),
        45_000,
        'files.upload'
      );
      uploadedName = uploaded.name;

      let state = uploaded.state;
      let uri = uploaded.uri;
      let mime = uploaded.mimeType || media.mimeType || 'video/mp4';
      const deadline = Date.now() + 45_000;
      while (state === 'PROCESSING' && uploadedName && Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 2000));
        const info = await client.files.get({ name: uploadedName });
        state = info.state;
        uri = info.uri || uri;
        mime = info.mimeType || mime;
      }

      if (state === 'ACTIVE' && uri) {
        const res = await callGeminiInteraction(
          client,
          [
            { type: 'video', uri, mime_type: mime },
            { type: 'text', text: finalPrompt },
          ],
          sys,
          { timeoutMs: 45_000 }
        );
        if (res?.text) return res.text;
      }
    } catch {
      // fall through to clear error message
    } finally {
      if (uploadedName) {
        void client.files.delete({ name: uploadedName }).catch(() => {});
      }
    }
    return `⚠️ Samahani, video hiyo ilikuwa kubwa sana au imeshindwa kuchambuliwa kwa sasa. Jaribu video fupi kidogo (<15MB).`;
  }

  const base64 = media.buffer.toString('base64');
  const res = await callGeminiInteraction(
    client,
    [
      {
        type: media.kind,
        mime_type:
          media.mimeType ||
          (media.kind === 'video' ? 'video/mp4' : media.kind === 'audio' ? 'audio/ogg' : 'image/jpeg'),
        data: base64,
      },
      { type: 'text', text: finalPrompt },
    ],
    sys,
    { timeoutMs: media.kind === 'video' ? 45_000 : 25_000 }
  );

  if (res?.text) return res.text;
  return `⚠️ Samahani, ${CHATBOT_NAME} imeshindwa kuchunguza ${media.kind === 'video' ? 'video' : 'picha'} hii kwa sasa. Tafadhali jaribu tena.`;
}

export async function generateBotImage(rawPrompt: string): Promise<BotAIResult> {
  const cleanedPrompt = rawPrompt.trim();
  if (!cleanedPrompt) {
    return { text: `✏️ Tafadhali andika maelezo ya picha unayotaka nitengeneze. Mfano: *tengeneza picha ya simba mjini usiku*` };
  }

  let visualPrompt = cleanedPrompt;
  const client = getGeminiClient();
  if (client) {
    try {
      const refined = await callGeminiInteraction(
        client,
        `Translate and expand this image request into a vivid, clean, single-paragraph English image-generation prompt (under 45 words, no markdown, no explanation): "${cleanedPrompt}"`,
        'You convert user descriptions (in Swahili or English) into concise, vivid English visual prompts for an image generator.',
        { timeoutMs: 8000 }
      );
      if (refined?.text) {
        visualPrompt = refined.text.replace(/^["']|["']$/g, '').trim();
      }
    } catch {
      // keep raw prompt
    }
  }

  const seed = Math.floor(Math.random() * 1_000_000);
  const endpoints = [
    `https://image.pollinations.ai/prompt/${encodeURIComponent(visualPrompt)}?width=1024&height=1024&nologo=true&seed=${seed}`,
    `https://image.pollinations.ai/prompt/${encodeURIComponent(visualPrompt)}?model=flux&nologo=true&seed=${seed}`,
  ];

  for (const url of endpoints) {
    try {
      const res = await fetch(url, {
        signal: AbortSignal.timeout(28_000),
        headers: { 'User-Agent': 'NYONI-TECH-Bot/7.0' },
      });
      if (!res.ok) continue;
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.startsWith('image/')) continue;
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length > 2500) {
        return {
          imageBuffer: buf,
          text: `🎨 *${CHATBOT_NAME}* (${CHATBOT_TEAM})\n🖼️ *Prompt:* ${cleanedPrompt}`,
        };
      }
    } catch {
      // try next endpoint
    }
  }

  return {
    text: `⚠️ Samahani, seva ya kutengeneza picha iko busy kwa muda. Tafadhali jaribu tena baada ya sekunde chache.`,
  };
}

async function inspectSocialOrWebWithGemini(
  query: string,
  botName: string
): Promise<string | null> {
  const sys = `${buildChatbotSystemInstruction(botName)} When checking social media accounts, channels, or video links (TikTok, Instagram, YouTube, Facebook, X/Twitter, GitHub, etc.), use live search and URL context to summarize real, publicly visible account details (profile name/handle, bio/niche, notable videos/content, public links). Be honest if an account is private or exact private metrics aren't publicly exposed.`;
  const publicMeta = await fetchPublicSocialMetadata(query);
  const enrichedPrompt = publicMeta
    ? `${query}\n\n[Extracted Public Page Info]\n${publicMeta}`
    : query;

  const client = getGeminiClient();
  if (client) {
    const res = await callGeminiInteraction(client, enrichedPrompt, sys, {
      useSearch: true,
      useUrlContext: /https?:\/\//i.test(query),
      timeoutMs: 25_000,
    });
    if (res?.text) {
      const uniqueLinks = res.sources.slice(0, 3).map((s) => `• ${s.title ? `${s.title}: ` : ''}${s.url}`);
      return uniqueLinks.length
        ? `${res.text}\n\n🔗 *Sources:*\n${uniqueLinks.join('\n')}`
        : res.text;
    }
  }

  if (publicMeta) {
    return `🔎 *${CHATBOT_NAME} (${CHATBOT_TEAM})*\n\n${publicMeta}`;
  }
  return null;
}

export async function askBotAI(
  command: string,
  prompt: string,
  media?: MediaAttachment
): Promise<BotAIResult> {
  const trimmed = prompt.trim();
  if (!trimmed && !media) {
    return {
      text: `Please include a prompt (or reply to an image/video). Example: *.${command} explain quantum computing simply*`,
    };
  }

  if (trimmed && isOwnerNumberQuestion(trimmed)) {
    return {
      text: `Namba rasmi ya Owner (*${CHATBOT_NAME}* — *${CHATBOT_TEAM}*) ni: *+${OWNER_NUMBER}* (${OWNER_NUMBER}) 📞\nhttps://wa.me/${OWNER_NUMBER}\n\n📢 *Channel Rasmi:* ${CHANNEL_URL}`,
    };
  }

  if (trimmed && isChannelOrLinkQuestion(trimmed)) {
    return {
      text: `📢 *Channel Rasmi ya ${CHATBOT_NAME} (${CHATBOT_TEAM}):*\n${CHANNEL_URL}\n\n📞 *Owner WhatsApp:* +${OWNER_NUMBER} (https://wa.me/${OWNER_NUMBER})`,
    };
  }

  if (trimmed && isCreatorIdentityQuestion(trimmed)) {
    return {
      text: `Mimi ni *${CHATBOT_NAME}* wa *${CHATBOT_TEAM}*! 🤖\n📞 *Namba ya Owner:* +${OWNER_NUMBER}\n📢 *Channel Rasmi:* ${CHANNEL_URL}`,
    };
  }

  if (media) {
    const analysis = await inspectMediaWithGemini(media, trimmed, CHATBOT_NAME);
    return { text: analysis };
  }

  const imageGenPrompt = extractImageGenerationPrompt(trimmed);
  if (imageGenPrompt) {
    return generateBotImage(imageGenPrompt);
  }

  if (isSocialOrVideoAccountQuery(trimmed)) {
    const socialReply = await inspectSocialOrWebWithGemini(trimmed, CHATBOT_NAME);
    if (socialReply) return { text: socialReply };
  }

  const sys = buildChatbotSystemInstruction(CHATBOT_NAME);
  const silaReply = await askSilaAI(trimmed, 5000);
  if (silaReply) return { text: silaReply };

  const client = getGeminiClient();
  if (client) {
    const gemReply = await callGeminiInteraction(client, trimmed, sys, {
      useSearch: /\b(leo|today|news|habari|current|price|bei|weather|hali ya hewa|score|match|mechi|tiktok|instagram|youtube|github)\b/i.test(
        trimmed
      ),
      timeoutMs: 8_000,
    });
    if (gemReply?.text) return { text: gemReply.text };
  }

  const freeReply = await askFreeAIFallback(trimmed, sys, 4500);
  if (freeReply) return { text: freeReply };

  return {
    text: `Samahani, seva ya ${CHATBOT_NAME} iko busy kwa muda. Tafadhali jaribu tena baada ya sekunde chache.`,
  };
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
): Promise<BotAIResult | null> {
  const trimmed = userMessage.trim();
  if (!trimmed) return null;

  if (isOwnerNumberQuestion(trimmed)) {
    return {
      text: `Namba rasmi ya Owner (*${CHATBOT_NAME}* — *${CHATBOT_TEAM}*) ni: *+${OWNER_NUMBER}* (${OWNER_NUMBER}) 📞\nhttps://wa.me/${OWNER_NUMBER}\n\n📢 *Channel Rasmi:* ${CHANNEL_URL}`,
    };
  }

  if (isChannelOrLinkQuestion(trimmed)) {
    return {
      text: `📢 *Channel Rasmi ya ${CHATBOT_NAME} (${CHATBOT_TEAM}):*\n${CHANNEL_URL}\n\n📞 *Owner WhatsApp:* +${OWNER_NUMBER} (https://wa.me/${OWNER_NUMBER})`,
    };
  }

  if (isCreatorIdentityQuestion(trimmed)) {
    return {
      text: `Mimi ni *${CHATBOT_NAME}* wa *${CHATBOT_TEAM}*! 🤖⚡\n📞 *Namba ya Owner:* +${OWNER_NUMBER}\n📢 *Channel Rasmi:* ${CHANNEL_URL}`,
    };
  }

  const quickGreeting = matchQuickGreeting(trimmed);
  if (quickGreeting) {
    return { text: quickGreeting };
  }

  const history = chatbotHistory.get(chatKey) || [];
  const recent = history.slice(-4);
  const saveTurn = (userText: string, replyText: string) => {
    const updated: ChatTurn[] = [
      ...recent,
      { role: 'user', text: userText.slice(0, 300) },
      { role: 'model', text: replyText.slice(0, 400) },
    ];
    chatbotHistory.set(chatKey, updated.slice(-4));
    if (chatbotHistory.size > 200) {
      const oldest = chatbotHistory.keys().next().value;
      if (oldest) chatbotHistory.delete(oldest);
    }
  };

  const sys = buildChatbotSystemInstruction(botName);
  const recentShort = recent.slice(-2);
  const shortInstruction = `${trimmed} (Jibu kwa ufupi sana: sentensi 1-2 fupi tu, na weka emoji 1-2 za heshima.)`;
  const novaInput = recentShort.length
    ? `${recentShort.map((t) => `${t.role === 'user' ? 'User' : CHATBOT_NAME}: ${t.text}`).join(' | ')} | User: ${shortInstruction}`
    : shortInstruction;

  // Primary API: https://api.silatech.site/ai/nova?q=... (rebranded 100% as NYONI-TECH / NYONI-TECH TEAM)
  const novaReply = await askSilaAI(novaInput, 5000);
  if (novaReply) {
    const concise = formatShortChatbotReply(novaReply);
    saveTurn(trimmed, concise);
    return { text: concise };
  }

  // Fallback only if Nova endpoint fails or times out
  const contextInput = recent.length
    ? `${recent.map((t) => `${t.role === 'user' ? 'User' : CHATBOT_NAME}: ${t.text}`).join('\n')}\nUser: ${trimmed}`
    : trimmed;
  const client = getGeminiClient();
  if (client) {
    try {
      const interaction = await withTimeout(
        client.interactions.create({
          model: 'gemini-3.5-flash-lite',
          input: contextInput,
          system_instruction: sys,
          store: false,
        } as never),
        15_000,
        'gemini-3.5-flash-lite'
      );
      const out = interaction.output_text?.trim();
      if (out) {
        const branded = formatShortChatbotReply(brandReplyAsNyoniTech(out));
        saveTurn(trimmed, branded);
        return { text: branded };
      }
    } catch {
      // fall through
    }
  }

  const freeReply = await askFreeAIFallback(contextInput, sys, 4500);
  if (freeReply) {
    const concise = formatShortChatbotReply(freeReply);
    saveTurn(trimmed, concise);
    return { text: concise };
  }

  return null;
}
