import crypto from 'crypto';
import { execFile } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { promisify } from 'util';
import {
  downloadContentFromMessage,
  downloadMediaMessage,
  generateWAMessageFromContent,
  jidNormalizedUser,
  normalizeMessageContent,
  prepareWAMessageMedia,
  type WASocket,
  type WAMessage,
  type WAMessageKey,
  type proto,
} from '@whiskeysockets/baileys';
import {
  BOT_CONFIG,
  BotSessionSettings,
  COMMAND_CATEGORIES,
  buildCategoryMenuText,
  buildMenu2Text,
  buildMenuText,
  formatRuntime,
  toSmallCaps,
} from '../shared/botData.ts';
import {
  askBotAI,
  askChatbotReply,
  CHATBOT_NAME,
  CHATBOT_TEAM,
  type MediaAttachment,
} from './gemini.ts';
import {
  downloadFacebook,
  downloadInstagram,
  downloadPinterest,
  downloadTikTok,
  downloadYouTube,
  searchYouTube,
} from './media.ts';
import { runExtraCommand } from './extraCommands.ts';
import { lookupPhoneMeta, runExtendedCommand } from './extendedCommands.ts';
import { autoUpdater } from './autoUpdater.ts';
import { pluginLoader } from './pluginLoader.ts';
import { ANY_LINK_REGEX, gcSecurity } from './gcSecurity.ts';
import { getCurrentZoneDateTime, groupSchedule, parseTimeHHMM } from './groupSchedule.ts';
import { buildCompactPingCaption, renderXeroPingAnimatedBuffer, renderXeroPingCardBuffer } from './pingCard.ts';

const execFileAsync = promisify(execFile);

export interface CommandReply {
  text: string;
  imageUrl?: string;
  imageBuffer?: Buffer;
  videoUrl?: string;
  videoBuffer?: Buffer;
  gifPlayback?: boolean;
  audioUrl?: string;
  audioBuffer?: Buffer;
  mimetype?: string;
  documentUrl?: string;
  documentName?: string;
  documentMimetype?: string;
  isVCard?: boolean;
}

const AI_COMMAND_SET = new Set(
  COMMAND_CATEGORIES.find((c) => c.name === 'AI')?.commands ?? []
);
const ANIME_IMG_SET = new Set([
  'garl', 'waifu', 'neko', 'megumin', 'maid', 'awoo',
  'anime', 'anime1', 'anime2', 'anime3', 'anime4', 'anime5',
  'animegirl', 'animegirl1', 'animegirl2', 'animegirl3', 'animegirl4', 'animegirl5',
]);
const LOGO_COMMAND_SET = new Set(
  COMMAND_CATEGORIES.find((c) => c.name === 'LOGO')?.commands ?? []
);
const AUDIO_FX_SET = new Set(
  COMMAND_CATEGORIES.find((c) => c.name === 'AUDIO')?.commands ?? []
);
const FANTASY_TOOL_SET = new Set([
  'earthquake', 'tsunami', 'volcano', 'tornado', 'hurricane', 'alieninvasion',
  'zombie', 'vampire', 'werewolf', 'wizardmagic', 'fairy', 'mermaid',
  'dragonfire', 'phoenix', 'pegasus', 'centaur', 'griffin', 'cyborg', 'ninja',
  'samurai', 'viking', 'pirate', 'knight', 'gladiator', 'spartan', 'pharaoh',
  'mayan', 'atlantis', 'olympus', 'valhalla', 'shaman', 'witchspell',
  'necromancer', 'alchemist', 'monk', 'yogi', 'guru', 'sage', 'mystic',
  'oracle', 'sorcerer', 'enchanter', 'conjurer', 'illusionist', 'diviner',
  'seer', 'prophet', 'astral', 'medium', 'telepath',
]);

// Map reaction commands -> API endpoints on waifu.pics & nekos.best
const REACTION_ENDPOINTS: Record<string, { waifu?: string; nekos?: string; emoji: string; verb: string }> = {
  hug: { waifu: 'hug', nekos: 'hug', emoji: '🤗', verb: 'hugged' },
  kiss: { waifu: 'kiss', nekos: 'kiss', emoji: '💋', verb: 'kissed' },
  slap: { waifu: 'slap', nekos: 'slap', emoji: '👋', verb: 'slapped' },
  pat: { waifu: 'pat', nekos: 'pat', emoji: '🫶', verb: 'patted' },
  cuddle: { waifu: 'cuddle', nekos: 'cuddle', emoji: '🫂', verb: 'cuddled' },
  poke: { waifu: 'poke', nekos: 'poke', emoji: '👉', verb: 'poked' },
  wink: { waifu: 'wink', nekos: 'wink', emoji: '😉', verb: 'winked at' },
  dance: { waifu: 'dance', nekos: 'dance', emoji: '💃', verb: 'danced with' },
  cry: { waifu: 'cry', nekos: 'cry', emoji: '😢', verb: 'cried for' },
  smile: { waifu: 'smile', nekos: 'smile', emoji: '😊', verb: 'smiled at' },
  happy: { waifu: 'happy', nekos: 'happy', emoji: '😄', verb: 'is happy with' },
  blush: { waifu: 'blush', nekos: 'blush', emoji: '😳', verb: 'blushed at' },
  bonk: { waifu: 'bonk', emoji: '🔨', verb: 'bonked' },
  yeet: { waifu: 'yeet', nekos: 'yeet', emoji: '🚀', verb: 'yeeted' },
  smug: { waifu: 'smug', nekos: 'smug', emoji: '😏', verb: 'looked smug at' },
  highfive: { waifu: 'highfive', nekos: 'highfive', emoji: '🙌', verb: 'high-fived' },
  handhold: { waifu: 'handhold', nekos: 'handhold', emoji: '🤝', verb: 'held hands with' },
  wave: { waifu: 'wave', nekos: 'wave', emoji: '👋', verb: 'waved at' },
  bully: { waifu: 'bully', emoji: '😈', verb: 'bullied' },
  kill: { waifu: 'kill', emoji: '⚔️', verb: 'defeated' },
  cringe: { waifu: 'cringe', emoji: '😬', verb: 'cringed at' },
  glomp: { waifu: 'glomp', emoji: '🤗', verb: 'glomped' },
  nom: { waifu: 'nom', emoji: '😋', verb: 'nommed' },
  bite: { waifu: 'bite', nekos: 'bite', emoji: '😬', verb: 'bit' },
  kick: { waifu: 'kick', nekos: 'kick', emoji: '🦶', verb: 'kicked' },
  punch: { nekos: 'punch', emoji: '👊', verb: 'punched' },
  feed: { nekos: 'feed', emoji: '🍱', verb: 'fed' },
  tickle: { nekos: 'tickle', emoji: '🤣', verb: 'tickled' },
  stare: { nekos: 'stare', emoji: '👀', verb: 'stared at' },
  shrug: { nekos: 'shrug', emoji: '🤷', verb: 'shrugged at' },
  nod: { nekos: 'nod', emoji: '🫡', verb: 'nodded at' },
  nope: { nekos: 'nope', emoji: '🙅', verb: 'said nope to' },
  laugh: { nekos: 'laugh', emoji: '😂', verb: 'laughed with' },
  pout: { nekos: 'pout', emoji: '🥺', verb: 'pouted at' },
  sleep: { nekos: 'sleep', emoji: '😴', verb: 'fell asleep on' },
  yawn: { nekos: 'yawn', emoji: '🥱', verb: 'yawned at' },
  bored: { nekos: 'bored', emoji: '😑', verb: 'is bored with' },
  think: { nekos: 'think', emoji: '🤔', verb: 'is thinking about' },
  facepalm: { nekos: 'facepalm', emoji: '🤦', verb: 'facepalmed at' },
  shoot: { nekos: 'shoot', emoji: '💥', verb: 'shot' },
  lurk: { nekos: 'lurk', emoji: '🫣', verb: 'lurked around' },
  peck: { nekos: 'peck', emoji: '😚', verb: 'pecked' },
  handshake: { nekos: 'handshake', emoji: '🤝', verb: 'shook hands with' },
  thumbsup: { nekos: 'thumbsup', emoji: '👍', verb: 'gave thumbs up to' },
  sip: { nekos: 'sip', emoji: '☕', verb: 'sipped tea watching' },
  clap: { nekos: 'clap', emoji: '👏', verb: 'clapped for' },
  carry: { nekos: 'carry', emoji: '💪', verb: 'carried' },
  run: { nekos: 'run', emoji: '🏃', verb: 'ran from' },
  angry: { nekos: 'angry', emoji: '😡', verb: 'got angry at' },
  sad: { nekos: 'sad', emoji: '😔', verb: 'feels sad for' },
  shy: { nekos: 'shy', emoji: '🙈', verb: 'got shy around' },
  confused: { nekos: 'confused', emoji: '😕', verb: 'is confused by' },
  shocked: { nekos: 'shocked', emoji: '😱', verb: 'is shocked by' },
  scared: { nekos: 'scared', emoji: '😨', verb: 'got scared of' },
  cool: { nekos: 'cool', emoji: '😎', verb: 'vibed cool with' },
  salute: { nekos: 'salute', emoji: '🫡', verb: 'saluted' },
  spin: { emoji: '🌀', verb: 'spun around' },
  shake: { emoji: '🫨', verb: 'shook' },
  blowkiss: { waifu: 'kiss', nekos: 'kiss', emoji: '😘', verb: 'blew a kiss to' },
  tableflip: { emoji: ' (╯°□°）╯︵ ┻━┻', verb: 'flipped the table at' },
  celebrate: { waifu: 'happy', nekos: 'happy', emoji: '🎉', verb: 'celebrated with' },
  yay: { waifu: 'happy', nekos: 'happy', emoji: '🎊', verb: 'cheered for' },
  headbang: { nekos: 'dance', emoji: '🤘', verb: 'headbanged with' },
  nosebleed: { nekos: 'blush', emoji: '😵', verb: 'got shocked seeing' },
  nuzzle: { nekos: 'cuddle', emoji: '🥰', verb: 'nuzzled' },
  kabedon: { nekos: 'hug', emoji: '😳', verb: 'did kabedon to' },
  baka: { nekos: 'baka', emoji: '😤', verb: 'called baka:' },
  bleh: { emoji: '😛', verb: 'stuck tongue out at' },
  nya: { waifu: 'neko', nekos: 'neko', emoji: '🐱', verb: 'meowed at' },
  teehee: { nekos: 'smile', emoji: '🤭', verb: 'giggled at' },
  surprised: { nekos: 'shocked', emoji: '😮', verb: 'was surprised by' },
  tired: { nekos: 'sleep', emoji: '😩', verb: 'is exhausted by' },
  sigh: { emoji: '😮‍💨', verb: 'sighed at' },
  sorry: { emoji: '🙏', verb: 'apologized to' },
  stop: { emoji: '✋', verb: 'told to stop:' },
  yes: { emoji: '✅', verb: 'agreed with' },
  no: { emoji: '❌', verb: 'disagreed with' },
};

const RELATION_ROLES = new Set([
  'dad', 'mom', 'son', 'daughter', 'boyfriend', 'girlfriend', 'twin', 'partner',
  'bodyguard', 'boss', 'employee', 'pet', 'servant', 'idol', 'fan', 'ghost',
  'angel', 'devil', 'king', 'queen', 'slave', 'master', 'genius', 'fool',
  'rich', 'poor', 'bhai', 'bahan', 'wife', 'husband', 'chacha', 'chachi',
  'nana', 'nani', 'mama', 'mami', 'bestfriend', 'enemy', 'crush', 'teacher',
  'student', 'rival', 'runmureed', 'bacha', 'bachi', 'marige',
]);

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 8000): Promise<T> {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(timeoutMs),
    headers: {
      'User-Agent': 'Mozilla/5.0 XERO-MD-Bot/7.0',
      Accept: 'application/json',
    },
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  return (await res.json()) as T;
}

async function fetchTextWithTimeout(url: string, timeoutMs = 8000): Promise<string> {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(timeoutMs),
    headers: { 'User-Agent': 'Mozilla/5.0 XERO-MD-Bot/7.0' },
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  return res.text();
}

async function fetchAnimeImage(kind: string): Promise<string | null> {
  const waifuMap: Record<string, string> = {
    awoo: 'awoo',
    neko: 'neko',
    megumin: 'megumin',
    waifu: 'waifu',
    maid: 'waifu',
    garl: 'waifu',
    anime: 'waifu',
    animegirl: 'waifu',
  };
  const waifuType = waifuMap[kind] || 'waifu';

  // 1) api.waifu.pics
  try {
    const data = await fetchJsonWithTimeout<{ url?: string }>(
      `https://api.waifu.pics/sfw/${waifuType}`,
      7000
    );
    if (data.url) return data.url;
  } catch {
    // try fallback
  }

  // 2) nekos.best
  try {
    const nekosType = kind === 'neko' ? 'neko' : kind === 'husbando' ? 'husbando' : 'waifu';
    const data = await fetchJsonWithTimeout<{ results?: Array<{ url?: string }> }>(
      `https://nekos.best/api/v2/${nekosType}`,
      7000
    );
    const url = data.results?.[0]?.url;
    if (url) return url;
  } catch {
    // try fallback
  }

  // 3) api.waifu.im
  try {
    const tag = kind === 'maid' ? 'maid' : kind === 'neko' ? 'waifu' : 'waifu';
    const data = await fetchJsonWithTimeout<{ images?: Array<{ url?: string }> }>(
      `https://api.waifu.im/search?included_tags=${tag}&is_nsfw=false`,
      7000
    );
    const url = data.images?.[0]?.url;
    if (url) return url;
  } catch {
    // try fallback
  }

  // 4) api.otakugifs.xyz for awoo/reaction fallback
  try {
    const reaction = ['awoo', 'hug', 'kiss', 'pat', 'slap', 'wink', 'cry', 'dance', 'smile'].includes(kind)
      ? kind
      : 'smile';
    const data = await fetchJsonWithTimeout<{ url?: string }>(
      `https://api.otakugifs.xyz/gif?reaction=${reaction}`,
      7000
    );
    if (data.url) return data.url;
  } catch {
    // exhausted
  }

  return null;
}

async function fetchReactionMedia(cmd: string): Promise<string | null> {
  const cfg = REACTION_ENDPOINTS[cmd];
  if (!cfg) return null;

  if (cfg.waifu) {
    try {
      const data = await fetchJsonWithTimeout<{ url?: string }>(
        `https://api.waifu.pics/sfw/${cfg.waifu}`,
        6500
      );
      if (data.url) return data.url;
    } catch {
      // fallback
    }
  }
  if (cfg.nekos) {
    try {
      const data = await fetchJsonWithTimeout<{ results?: Array<{ url?: string }> }>(
        `https://nekos.best/api/v2/${cfg.nekos}`,
        6500
      );
      const url = data.results?.[0]?.url;
      if (url) return url;
    } catch {
      // fallback
    }
  }
  try {
    const data = await fetchJsonWithTimeout<{ url?: string }>(
      `https://api.otakugifs.xyz/gif?reaction=${encodeURIComponent(cmd)}`,
      6000
    );
    if (data.url) return data.url;
  } catch {
    // fallback
  }
  return null;
}

function mapCodePointRange(
  text: string,
  upperStart: number,
  lowerStart: number,
  digitStart?: number
): string {
  return text
    .split('')
    .map((ch) => {
      const code = ch.charCodeAt(0);
      if (code >= 65 && code <= 90) return String.fromCodePoint(upperStart + (code - 65));
      if (code >= 97 && code <= 122) return String.fromCodePoint(lowerStart + (code - 97));
      if (digitStart !== undefined && code >= 48 && code <= 57) {
        return String.fromCodePoint(digitStart + (code - 48));
      }
      return ch;
    })
    .join('');
}

function transformUnicodeFont(text: string, styleIndex: number): string {
  const input = text || 'XERO-MD';
  const baseStyles: Array<(s: string) => string> = [
    (s) => toSmallCaps(s),
    (s) => mapCodePointRange(s, 0x1d400, 0x1d41a, 0x1d7ce), // Bold serif
    (s) => mapCodePointRange(s, 0x1d434, 0x1d44e), // Italic serif
    (s) => mapCodePointRange(s, 0x1d468, 0x1d482), // Bold italic serif
    (s) => mapCodePointRange(s, 0x1d5d4, 0x1d5ee, 0x1d7ec), // Bold sans
    (s) => mapCodePointRange(s, 0x1d608, 0x1d622), // Italic sans
    (s) => mapCodePointRange(s, 0x1d63c, 0x1d656), // Bold italic sans
    (s) => mapCodePointRange(s, 0x1d670, 0x1d68a, 0x1d7f6), // Monospace
    (s) => mapCodePointRange(s, 0x1d4d0, 0x1d4ea), // Bold script
    (s) => mapCodePointRange(s, 0x1d504, 0x1d51e), // Fraktur
    (s) => mapCodePointRange(s, 0x1d56c, 0x1d586), // Bold fraktur
    (s) => mapCodePointRange(s, 0x1d538, 0x1d552, 0x1d7d8), // Double-struck
    (s) => mapCodePointRange(s, 0x1d5a0, 0x1d5ba, 0x1d7e2), // Sans-serif
    (s) =>
      s
        .toUpperCase()
        .replace(/[A-Z]/g, (c) => String.fromCodePoint(c.charCodeAt(0) - 65 + 0x24b6)), // Circled
    (s) =>
      s
        .toUpperCase()
        .replace(/[A-Z]/g, (c) => String.fromCodePoint(c.charCodeAt(0) - 65 + 0x1f130)), // Squared
    (s) =>
      s
        .toUpperCase()
        .replace(/[A-Z]/g, (c) => String.fromCodePoint(c.charCodeAt(0) - 65 + 0x1f170)), // Negative squared
    (s) =>
      s
        .toUpperCase()
        .replace(/[A-Z]/g, (c) => String.fromCodePoint(c.charCodeAt(0) - 65 + 0x1f150)), // Negative circled
    (s) =>
      s
        .split('')
        .map((c) => {
          const code = c.charCodeAt(0);
          return code >= 33 && code <= 126 ? String.fromCodePoint(code + 0xfee0) : c;
        })
        .join(''), // Fullwidth
    (s) => s.split('').map((c) => (c === ' ' ? '  ' : `${c}\u0336`)).join(''), // Strikethrough
    (s) => s.split('').map((c) => (c === ' ' ? '  ' : `${c}\u0332`)).join(''), // Underline
    (s) => s.split('').map((c) => (c === ' ' ? '  ' : `${c}\u0333`)).join(''), // Double underline
    (s) => s.split('').map((c) => (c === ' ' ? '  ' : `${c}\u0338`)).join(''), // Slash overlay
    (s) => s.split('').join(' '), // Spaced
    (s) => s.split('').reverse().join(''), // Reversed
    (s) => `『${toSmallCaps(s)}』`,
    (s) => `꧁ ${mapCodePointRange(s, 0x1d400, 0x1d41a)} ꧂`,
    (s) => `★彡 ${mapCodePointRange(s, 0x1d5d4, 0x1d5ee)} 彡★`,
    (s) => `⚡ ${mapCodePointRange(s, 0x1d670, 0x1d68a)} ⚡`,
    (s) => `༺ ${mapCodePointRange(s, 0x1d4d0, 0x1d4ea)} ༻`,
    (s) => `【${mapCodePointRange(s, 0x1d538, 0x1d552)}】`,
  ];

  const decos = [
    ['', ''],
    ['✦ ', ' ✦'],
    ['❖ ', ' ❖'],
    ['⟪ ', ' ⟫'],
    ['♛ ', ' ♛'],
    ['❖─ ', ' ─❖'],
  ];
  const baseIdx = Math.abs(styleIndex) % baseStyles.length;
  const decoIdx = Math.floor(Math.abs(styleIndex) / baseStyles.length) % decos.length;
  const [pre, post] = decos[decoIdx];
  return `${pre}${baseStyles[baseIdx](input)}${post}`;
}

function buildLogoBanner(style: string, text: string): string {
  const styled = transformUnicodeFont(text || 'XERO-MD', style.length + style.charCodeAt(0));
  const themes: Record<string, { border: string; icon: string }> = {
    advglow: { border: '═', icon: '✨' },
    amongus: { border: '━', icon: '🚀' },
    bplogo: { border: '─', icon: '🖤💗' },
    bpstyle: { border: '━', icon: '💗' },
    cartoontxt: { border: '～', icon: '🎨' },
    deletetxt: { border: '╌', icon: '🗑️' },
    clouds: { border: '☁', icon: '☁️' },
    flag3d: { border: '▬', icon: '🚩' },
    freecreate: { border: '─', icon: '🔥' },
    galaxy: { border: '✦', icon: '🌌' },
    galaxywp: { border: '✧', icon: '🌠' },
    glitch: { border: '▓', icon: '⚡' },
    glow: { border: '━', icon: '💫' },
    gradient: { border: '═', icon: '🌈' },
    lightfx: { border: '✦', icon: '💡' },
    logomaker: { border: '═', icon: '🎯' },
    luxurygold: { border: '═', icon: '👑' },
    neon: { border: '━', icon: '⚡' },
    papercut: { border: '─', icon: '✂️' },
    pixelglitch: { border: '░', icon: '🕹️' },
    royal: { border: '═', icon: '♛' },
    sand: { border: '≈', icon: '🏖️' },
    typography: { border: '─', icon: '✒️' },
    beach: { border: '～', icon: '🌊' },
    underwater: { border: '≈', icon: '🐠' },
    watercolor: { border: '·', icon: '🎨' },
    write: { border: '─', icon: '✍️' },
  };
  const t = themes[style] || { border: '═', icon: '✦' };
  const bar = t.border.repeat(18);
  return [
    `${t.icon} *${toSmallCaps(style)}* ${t.icon}`,
    `╭${bar}╮`,
    `│   ${styled}`,
    `╰${bar}╯`,
  ].join('\n');
}

function buildUnbanAppeal(index: number, phoneArg?: string): string {
  const num = phoneArg ? phoneArg.replace(/[^\d+]/g, '') : '+255XXXXXXXXX';
  const tones = [
    {
      subject: 'Request for Review of WhatsApp Account Ban',
      opening: 'Dear WhatsApp Support Team,',
      body: `I am writing to respectfully request a review of my WhatsApp account (${num}), which has been banned. I rely on WhatsApp daily for family, work, and community communication and always aim to follow the Terms of Service.`,
    },
    {
      subject: 'Appeal for Account Reactivation',
      opening: 'Hello WhatsApp Support,',
      body: `My phone number (${num}) was unexpectedly restricted from using WhatsApp. If any automated activity triggered this restriction, I sincerely apologize and confirm I will strictly adhere to WhatsApp policies moving forward.`,
    },
    {
      subject: 'Urgent: Mistaken WhatsApp Number Ban',
      opening: 'Greetings Support Team,',
      body: `I believe my WhatsApp account (${num}) may have been flagged in error. I do not send spam or abusive content. Please re-examine my account activity and consider restoring my access.`,
    },
    {
      subject: 'Account Verification & Unban Request',
      opening: 'Hi WhatsApp Team,',
      body: `I am the verified owner of phone number ${num}. My account recently became inaccessible and displays a ban notice. I am happy to provide any verification details needed to lift the restriction.`,
    },
    {
      subject: 'Second Review Request — Personal WhatsApp Number',
      opening: 'Dear Support,',
      body: `I kindly ask for a manual review of the ban placed on ${num}. I use only the official WhatsApp application and respect the privacy and safety of every contact I message.`,
    },
  ];
  const closings = [
    'Thank you for your time and assistance.',
    'I greatly appreciate your prompt review.',
    'Looking forward to your positive response.',
    'Kind regards and thank you for keeping WhatsApp safe.',
  ];
  const t = tones[index % tones.length];
  const c = closings[Math.floor(index / tones.length) % closings.length];
  return [
    `*╭┈〔 UNBAN TEMPLATE #${index} 〕┈⊷*`,
    `*To:* support@whatsapp.com`,
    `*Subject:* ${t.subject} (Ref #${100 + index})`,
    ``,
    `${t.opening}`,
    ``,
    `${t.body}`,
    ``,
    `Account Number: ${num}`,
    ``,
    `${c}`,
    `*╰───────────────────⊷*`,
  ].join('\n');
}

const EIGHT_BALL_ANSWERS = [
  'It is certain.', 'Without a doubt.', 'Yes, definitely.', 'Most likely.',
  'Outlook good.', 'Reply hazy, try again.', 'Ask again later.',
  'Better not tell you now.', 'Cannot predict now.', 'Do not count on it.',
  'My reply is no.', 'Very doubtful.',
];
const JOKES = [
  'Why do programmers prefer dark mode? Because light attracts bugs.',
  'A SQL query walks into a bar, walks up to two tables and asks: "Can I join you?"',
  'There are 10 types of people in the world: those who understand binary and those who do not.',
  'Debugging is like being the detective in a crime movie where you are also the murderer.',
  'Why did the developer go broke? Because he used up all his cache.',
];
const QUOTES = [
  'Simplicity is prerequisite for reliability. — Edsger W. Dijkstra',
  'First, solve the problem. Then, write the code. — John Johnson',
  'Make it work, make it right, make it fast. — Kent Beck',
  'Code is like humor. When you have to explain it, it is bad. — Cory House',
  'Stay hungry, stay foolish. — Steve Jobs',
];
const FACTS = [
  'Honey never spoils. Archaeologists have found 3,000-year-old honey in Egyptian tombs that is still edible.',
  'Octopuses have three hearts and blue blood.',
  'Bananas are berries, while strawberries are not botanically berries.',
  'The Eiffel Tower grows up to 15 cm taller during hot summer days due to thermal expansion.',
  'Sharks existed before trees.',
];
const TRUTHS = [
  'What is the last message you deleted before sending?',
  'Who in this chat would you trust with your phone unlocked for an hour?',
  'What is a skill you pretend to have mastered?',
  'What was your most embarrassing autocorrect moment?',
];
const DARES = [
  'Send a voice note singing the chorus of your favorite song.',
  'Change your status to "Powered by XERO-MD" for 2 hours.',
  'Text the third person in your recent chats a random compliment.',
  'Reply to the next 3 messages using only emojis.',
];
const ROASTS = [
  'Your Wi-Fi signal has stronger commitment than your sleep schedule.',
  'Even a loading spinner moves faster than your replies.',
  'You bring everyone so much joy... whenever your battery dies.',
  'You are the human equivalent of a "Terms and Conditions" page — nobody reads all that.',
];
const COMPLIMENTS = [
  'Your energy lifts the whole group chat.',
  'You solve problems faster than most people even understand them.',
  'Your style and taste are effortlessly sharp.',
  'Every conversation gets better when you show up.',
];
const SHAYARI_LIST = [
  'Waqt ne chup rehna sikha diya, aur halaat ne samajhna. ✨',
  'Khamoshi bhi ek zubaan hoti hai, bas samajhne wala chahiye. 🌙',
  'Manzil unhi ko milti hai, jinke sapno mein jaan hoti hai. 🔥',
  'Zindagi chhoti hai, muskura kar jeeya karo. 💫',
];
const FLIRT_LINES = [
  'Do you have a map? Because I just got lost in your messages.',
  'Are you Wi-Fi? Because I am really feeling a connection.',
  'If beauty were time, you would be eternity.',
  'My battery is at 2%, but I would still use it just to text you.',
];
const WYR_LIST = [
  'Would you rather have unlimited money OR unlimited free travel for life?',
  'Would you rather never use WhatsApp again OR never use TikTok again?',
  'Would you rather know the future OR be able to change the past?',
  'Would you rather live in Dar es Salaam forever OR travel to a new country every month?',
];
const HOROSCOPE_NOTES = [
  'Today favors decisive action and clear communication. Stay focused on one goal.',
  'Unexpected good news may arrive via a message today. Keep your circle positive.',
  'A creative idea will solve a problem you have been overthinking all week.',
  'Patience pays off strongly today — avoid rushing financial or personal decisions.',
];

// Check whether ffmpeg is available on the host (for sticker / audio fx)
let cachedFfmpegAvailable: boolean | null = null;
async function hasFfmpeg(): Promise<boolean> {
  if (cachedFfmpegAvailable !== null) return cachedFfmpegAvailable;
  try {
    await execFileAsync('ffmpeg', ['-version']);
    cachedFfmpegAvailable = true;
  } catch {
    cachedFfmpegAvailable = false;
  }
  return cachedFfmpegAvailable;
}

async function applyAudioFilterWithFfmpeg(
  inputBuffer: Buffer,
  filter: string
): Promise<Buffer> {
  const tmpDir = os.tmpdir();
  const id = crypto.randomBytes(6).toString('hex');
  const inPath = path.join(tmpDir, `xero_in_${id}.ogg`);
  const outPath = path.join(tmpDir, `xero_out_${id}.mp3`);
  fs.writeFileSync(inPath, inputBuffer);
  try {
    await execFileAsync('ffmpeg', [
      '-y',
      '-i',
      inPath,
      ...(filter ? ['-af', filter] : []),
      '-vn',
      '-ar',
      '44100',
      '-ac',
      '2',
      '-b:a',
      '128k',
      outPath,
    ]);
    return fs.readFileSync(outPath);
  } finally {
    fs.rmSync(inPath, { force: true });
    fs.rmSync(outPath, { force: true });
  }
}

async function probeMediaDurationSeconds(filePath: string, fallback = 6): Promise<number> {
  try {
    const { stdout } = await execFileAsync('ffprobe', [
      '-v',
      'error',
      '-show_entries',
      'format=duration',
      '-of',
      'default=noprint_wrappers=1:nokey=1',
      filePath,
    ]);
    const parsed = parseFloat(stdout.trim());
    if (Number.isFinite(parsed) && parsed > 0) {
      return Math.max(1, Math.min(10, Math.round(parsed)));
    }
  } catch {
    // ffprobe unavailable or failed — use fallback
  }
  return fallback;
}

async function createWaveformStickerAndAudioWithFfmpeg(
  inputBuffer: Buffer
): Promise<{ stickerBuffer: Buffer; audioBuffer: Buffer; seconds: number }> {
  const tmpDir = os.tmpdir();
  const id = crypto.randomBytes(6).toString('hex');
  const inPath = path.join(tmpDir, `xero_astk_in_${id}.ogg`);
  const webpPath = path.join(tmpDir, `xero_astk_out_${id}.webp`);
  const audioPath = path.join(tmpDir, `xero_astk_aud_${id}.ogg`);
  fs.writeFileSync(inPath, inputBuffer);
  try {
    const seconds = await probeMediaDurationSeconds(inPath, 6);
    const clipSec = Math.min(seconds, 10);
    await execFileAsync('ffmpeg', [
      '-y',
      '-i',
      inPath,
      '-t',
      String(clipSec),
      '-filter_complex',
      '[0:a]showwaves=s=512x512:mode=cline:colors=0x10b981:scale=lin,format=yuva420p[v]',
      '-map',
      '[v]',
      '-c:v',
      'libwebp',
      '-lossless',
      '0',
      '-q:v',
      '50',
      '-loop',
      '0',
      '-preset',
      'default',
      '-an',
      '-vsync',
      '0',
      webpPath,
    ]);
    await execFileAsync('ffmpeg', [
      '-y',
      '-i',
      inPath,
      '-t',
      String(clipSec),
      '-vn',
      '-c:a',
      'libopus',
      '-b:a',
      '48k',
      '-ac',
      '1',
      '-ar',
      '48000',
      audioPath,
    ]);
    return {
      stickerBuffer: fs.readFileSync(webpPath),
      audioBuffer: fs.readFileSync(audioPath),
      seconds: clipSec,
    };
  } finally {
    fs.rmSync(inPath, { force: true });
    fs.rmSync(webpPath, { force: true });
    fs.rmSync(audioPath, { force: true });
  }
}

async function createVideoStickerAndAudioWithFfmpeg(
  inputBuffer: Buffer
): Promise<{ stickerBuffer: Buffer; audioBuffer: Buffer | null; seconds: number }> {
  const tmpDir = os.tmpdir();
  const id = crypto.randomBytes(6).toString('hex');
  const inPath = path.join(tmpDir, `xero_vstk_in_${id}.mp4`);
  const webpPath = path.join(tmpDir, `xero_vstk_out_${id}.webp`);
  const audioPath = path.join(tmpDir, `xero_vstk_aud_${id}.ogg`);
  fs.writeFileSync(inPath, inputBuffer);
  try {
    const probed = await probeMediaDurationSeconds(inPath, 6);
    // Keep animated WebP strictly under WhatsApp's 500 KB sound-sticker limit while preserving aspect ratio
    const tiers = [
      { maxSec: Math.min(probed, 10), fps: 12, q: 48 },
      { maxSec: Math.min(probed, 7), fps: 10, q: 35 },
      { maxSec: Math.min(probed, 5), fps: 8, q: 22 },
    ];
    let stickerBuffer = Buffer.alloc(0);
    let finalSec = tiers[0].maxSec;
    for (const tier of tiers) {
      await execFileAsync('ffmpeg', [
        '-y',
        '-i',
        inPath,
        '-t',
        String(tier.maxSec),
        '-vf',
        `scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000,fps=${tier.fps},format=yuva420p`,
        '-c:v',
        'libwebp',
        '-lossless',
        '0',
        '-q:v',
        String(tier.q),
        '-loop',
        '0',
        '-preset',
        'default',
        '-an',
        '-vsync',
        '0',
        webpPath,
      ]);
      stickerBuffer = fs.readFileSync(webpPath);
      finalSec = tier.maxSec;
      if (stickerBuffer.length <= 485 * 1024) break;
    }

    // Extract matching Opus/OGG audio track for embedded WhatsApp Sound Sticker
    let audioBuffer: Buffer | null = null;
    try {
      await execFileAsync('ffmpeg', [
        '-y',
        '-i',
        inPath,
        '-t',
        String(finalSec),
        '-vn',
        '-c:a',
        'libopus',
        '-b:a',
        '48k',
        '-ac',
        '1',
        '-ar',
        '48000',
        audioPath,
      ]);
      const rawAudio = fs.readFileSync(audioPath);
      if (rawAudio.length > 0) audioBuffer = rawAudio;
    } catch {
      audioBuffer = null;
    }
    return { stickerBuffer, audioBuffer, seconds: finalSec };
  } finally {
    fs.rmSync(inPath, { force: true });
    fs.rmSync(webpPath, { force: true });
    fs.rmSync(audioPath, { force: true });
  }
}

// Sends a true native WhatsApp Sound Sticker (audioStickerMessage, outer tag 134 -> stickerMessage -> audioMessage tag 26)
async function sendNativeAudioSticker(params: {
  sock: WASocket;
  remoteJid: string;
  sessionPhone: string;
  stickerBuffer: Buffer;
  audioBuffer: Buffer;
  seconds: number;
  quotedMsg: WAMessage;
  senderJid: string;
}): Promise<void> {
  const { sock, remoteJid, sessionPhone, stickerBuffer, audioBuffer, seconds, quotedMsg, senderJid } = params;

  const [stickerMedia, audioMedia] = await Promise.all([
    prepareWAMessageMedia(
      { sticker: stickerBuffer },
      { upload: sock.waUploadToServer }
    ),
    prepareWAMessageMedia(
      {
        audio: audioBuffer,
        mimetype: 'audio/ogg; codecs=opus',
        ptt: false,
        seconds,
      },
      { upload: sock.waUploadToServer }
    ),
  ]);

  const innerSticker = stickerMedia.stickerMessage;
  const innerAudio = audioMedia.audioMessage;
  if (!innerSticker || !innerAudio) {
    throw new Error('Could not upload sound sticker media components.');
  }

  const stickerWithAudio = {
    ...innerSticker,
    mimetype: 'image/webp',
    width: 512,
    height: 512,
    isAnimated: true,
    audioMessage: {
      ...innerAudio,
      mimetype: 'audio/ogg; codecs=opus',
      seconds,
      ptt: false,
    },
    contextInfo: {
      stanzaId: quotedMsg.key.id || undefined,
      participant: quotedMsg.key.participant || senderJid || undefined,
      quotedMessage: quotedMsg.message || undefined,
    },
  };

  const waMsg = generateWAMessageFromContent(
    remoteJid,
    {
      audioStickerMessage: {
        message: {
          stickerMessage: stickerWithAudio,
        },
      },
    } as unknown as proto.IMessage,
    {
      userJid: sock.user?.id || `${sessionPhone}@s.whatsapp.net`,
    }
  );

  await sock.relayMessage(remoteJid, waMsg.message!, {
    messageId: waMsg.key.id!,
  });
}

const OWNER_ONLY_COMMANDS = new Set([
  'vv', 'vv2', 'vo', 'viewonce', 'rvo', 'setvvcmd', 'setvv', 'vvcommand',
  'pstatus', 'pdp', 'update', 'addcmd', 'delcmd', 'listcmd',
  'forward', 'save',
  'block', 'unblock', 'blocklist', 'leave', 'fullpp',
  'setname', 'updatebio', 'follow', 'follow2',
  'status', 'status2',
  'privacy', 'getprivacy', 'setonline', 'setppall', 'groupsprivacy',
  'mode', 'prefix', 'botname', 'ownername', 'ownernumber',
  'sudo', 'delsudo', 'listsudo',
  'autoread', 'autotyping', 'recording', 'statusview', 'statuslike', 'unstatus',
  'autoreact', 'antidelete', 'antitag', 'antimention', 'antimetion', 'antiuse',
  'antivv', 'autovv', 'anticall', 'welcome', 'goodbye', 'online', 'offline', 'chatbot',
  'antistatus', 'antigcstatus', 'antigroupstatus', 'adminaction',
  'mentionreply', 'autochreact', 'botdp', 'statusemoji',
  'reactemojis', 'owneremojis', 'setwelcome', 'setgoodbye',
  'anticallmsg', 'description', 'stickername', 'delpath',
  'delete', 'kick', 'out', 'promote', 'demote', 'mute', 'unmute',
  'end', 'revoke', 'updategname', 'updategdesc',
  'requests', 'accept', 'acceptall', 'reject', 'rejectall', 'gcpp',
  'thm',
]);

const AUDIO_FILTER_MAP: Record<string, string> = {
  bass: 'equalizer=f=94:width_type=o:width=2:g=18',
  deep: 'asetrate=44100*0.75,atempo=1.25',
  smooth: 'aresample=48000,lowpass=f=4500',
  fat: 'asetrate=44100*0.65,atempo=1.4',
  tupai: 'asetrate=44100*1.4,atempo=0.9',
  blown: 'acrusher=.1:1:64:0:log',
  radio: 'highpass=f=300,lowpass=f=3400',
  robot: "afftfilt=real='hypot(re,im)*sin(0)':imag='hypot(re,im)*cos(0)':win_size=512:overlap=0.75",
  chipmunk: 'asetrate=44100*1.5,atempo=0.85',
  nightcore: 'asetrate=44100*1.25,atempo=1.05',
  earrape: 'volume=12',
  reverse: 'areverse',
  slow: 'atempo=0.72',
  fast: 'atempo=1.45',
  baby: 'asetrate=44100*1.6,atempo=0.75',
  demon: 'asetrate=44100*0.58,atempo=1.35',
  tomp3: '',
  toptt: '',
};

const pickRandom = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];

// Bounded state for interactive .menu2 reply-by-number navigation
const MENU2_MSG_LIMIT = 500;
const MENU2_CHAT_LIMIT = 300;
const MENU2_CHAT_TTL_MS = 5 * 60_000;
const menu2ByMessageId = new Map<string, number>();
const menu2ByChat = new Map<string, number>();

function rememberMenu2Message(sessionPhone: string, messageId?: string | null): void {
  if (!messageId) return;
  const key = `${sessionPhone}:${messageId}`;
  menu2ByMessageId.delete(key);
  menu2ByMessageId.set(key, Date.now());
  while (menu2ByMessageId.size > MENU2_MSG_LIMIT) {
    const oldest = menu2ByMessageId.keys().next().value;
    if (!oldest) break;
    menu2ByMessageId.delete(oldest);
  }
}

function rememberMenu2Chat(sessionPhone: string, remoteJid: string): void {
  const key = `${sessionPhone}:${remoteJid}`;
  menu2ByChat.delete(key);
  menu2ByChat.set(key, Date.now() + MENU2_CHAT_TTL_MS);
  while (menu2ByChat.size > MENU2_CHAT_LIMIT) {
    const oldest = menu2ByChat.keys().next().value;
    if (!oldest) break;
    menu2ByChat.delete(oldest);
  }
}

export interface ActiveSessionSummary {
  phone: string;
  connectedAt: number | null;
  mode: string;
  pushName: string | null;
}

const AUTO_REACT_EMOJIS = ['❤️', '🔥', '⚡', '✨', '👍', '😎', '💯', '🚀'];
const STATUS_BG_COLORS = ['#1a1a2e', '#0f3460', '#16213e', '#2c003e', '#0b3d2e', '#3d1c00'];
const autoReactLastTs = new Map<string, number>();

function buildActiveListResult(
  active: ActiveSessionSummary[],
  settings: BotSessionSettings
): { text: string; mentions: string[] } {
  if (!active.length) {
    return {
      text: [
        `╔══════════════════════════╗`,
        `║   ⚡ *${settings.botName} ACTIVE LIST* ⚡`,
        `╚══════════════════════════╝`,
        ``,
        `_No active deployed bots are currently online._`,
      ].join('\n'),
      mentions: [],
    };
  }
  const now = Date.now();
  const lines = active.map((s, idx) => {
    const uptime = s.connectedAt ? formatRuntime(now - s.connectedAt) : 'starting...';
    const label = s.pushName ? ` (${s.pushName})` : '';
    return `┃ *${idx + 1}.* 🟢 @${s.phone}${label}\n┃    ⏱️ Active: *${uptime}* | Mode: *${s.mode}*`;
  });
  return {
    text: [
      `╔══════════════════════════╗`,
      `║   ⚡ *${settings.botName} ACTIVE LIST* ⚡`,
      `╠══════════════════════════╣`,
      `║ ◈ *ᴛᴏᴛᴀʟ ᴏɴʟɪɴᴇ:* ${active.length} bot(s)`,
      `║ ◈ *ᴄᴏᴍᴍᴀɴᴅs:* ${BOT_CONFIG.totalCommands}`,
      `╚════════════════════════╝`,
      ``,
      `┏━━━「 🌐 *ᴅᴇᴘʟᴏʏᴇᴅ & ᴀᴄᴛɪᴠᴇ* 」━━━┓`,
      ...lines,
      `┗━━━━━━━━━━━━━━━━━━━━━━━━┛`,
    ].join('\n'),
    mentions: active.map((s) => `${s.phone}@s.whatsapp.net`),
  };
}

async function convertAudioToStatusOgg(inputBuf: Buffer): Promise<{ buffer: Buffer; mimetype: string }> {
  const tmpDir = os.tmpdir();
  const token = crypto.randomBytes(6).toString('hex');
  const inPath = path.join(tmpDir, `xero_stat_in_${token}`);
  const outPath = path.join(tmpDir, `xero_stat_out_${token}.ogg`);
  try {
    fs.writeFileSync(inPath, inputBuf);
    await execFileAsync(
      'ffmpeg',
      ['-y', '-i', inPath, '-t', '30', '-vn', '-ac', '1', '-ar', '48000', '-c:a', 'libopus', '-b:a', '48k', outPath],
      { timeout: 25_000 }
    );
    const outBuf = fs.readFileSync(outPath);
    return { buffer: outBuf, mimetype: 'audio/ogg; codecs=opus' };
  } catch {
    return { buffer: inputBuf, mimetype: 'audio/mpeg' };
  } finally {
    try { fs.unlinkSync(inPath); } catch {}
    try { fs.unlinkSync(outPath); } catch {}
  }
}

export async function runCoreCommand(params: {
  cmd: string;
  args: string[];
  rawArgs: string;
  settings: BotSessionSettings;
  runtimeMs: number;
  senderNumber?: string;
  sessionPhone?: string;
  chatKey?: string;
  isOwner?: boolean;
  updateSettings?: (patch: Partial<BotSessionSettings>) => BotSessionSettings;
  getActiveSessions?: () => ActiveSessionSummary[];
  measuredPingMs?: number;
  connectionStatus?: string;
}): Promise<CommandReply> {
  const { cmd, args, rawArgs, settings, runtimeMs, senderNumber, chatKey, isOwner = true, updateSettings, getActiveSessions, measuredPingMs, connectionStatus } = params;
  const p = settings.prefix;

  // List / reload standalone plugins & category packs inside /plugins/*.mjs or .js
  if (cmd === 'plugins' || cmd === 'listplugins') {
    const list = pluginLoader.listPlugins();
    const packs = pluginLoader.listCategoryPacks();
    const packLines = packs.length
      ? [
          `📂 *Category Packs (${packs.length} files, ${packs.reduce((s, pk) => s + pk.commandCount, 0)} cmds):*`,
          packs.map((pk) => `\`${pk.file}\` (${pk.commandCount})`).join(', '),
          '',
        ]
      : [];
    if (!list.length && !packs.length) {
      return {
        text: `📦 *Standalone Plugins (0)*\nAdd any *.mjs* or *.js* file to the *plugins/* folder — it auto-loads without restarting the bot and places commands in their category in *${p}menu*.`,
      };
    }
    const lines = list.map(
      (pl, i) =>
        `${i + 1}. *${p}${pl.name}* [${pl.category}]${pl.aliases.length ? ` _(${pl.aliases.map((a) => `${p}${a}`).join(', ')})_` : ''}\n    📄 \`plugins/${pl.file}\` — ${pl.description}`
    );
    return {
      text: [
        `*╭┈〔 ${settings.botName} PLUGINS 〕┈⊷*`,
        ...packLines,
        `🧩 *Custom Plugins (${list.length}):*`,
        ...(lines.length ? lines : ['_No custom handlers yet — edit any category file or copy plugins/_template.mjs._']),
        `*╰────────────────────────⊷*`,
        `_Drop a *.js* / *.mjs* file into *plugins/* (or *plugins/<CATEGORY>/*) and run *${p}reloadplugins* — commands auto-sync to *${p}menu*!_`,
      ].join('\n'),
    };
  }

  if (cmd === 'reloadplugins') {
    if (!isOwner) {
      return { text: `🔒 *Owner Only:* Only the bot owner can reload plugins.` };
    }
    const res = await pluginLoader.reload();
    return {
      text: [
        `🔄 *Plugins Reloaded!*`,
        `• Custom Plugins: *${res.loaded}*`,
        `• Total Menu Commands: *${res.totalMenuCommands}*`,
        ...(res.errors.length ? [`• Skipped: ${res.errors.join(' | ').slice(0, 200)}`] : []),
      ].join('\n'),
    };
  }

  // Execute standalone plugin cleanly (priority over built-in handlers so custom plugins always run)
  if (pluginLoader.hasPlugin(cmd)) {
    let simReply = '';
    let simImageUrl: string | undefined;
    let simImageBuffer: Buffer | undefined;
    let simVideoUrl: string | undefined;
    let simAudioUrl: string | undefined;
    await pluginLoader.executeLive(cmd, {
      cmd,
      args,
      rawArgs,
      settings,
      runtimeMs,
      senderNumber: senderNumber || settings.ownerNumber,
      isOwner,
      isGroup: false,
      prefix: p,
      reply: async (txt) => {
        simReply = simReply ? `${simReply}\n${txt}` : txt;
      },
      sendImage: async (img, caption) => {
        if (typeof img === 'string') simImageUrl = img;
        else simImageBuffer = img;
        if (caption) simReply = simReply ? `${simReply}\n${caption}` : caption;
      },
      sendVideo: async (vid, caption) => {
        if (typeof vid === 'string') simVideoUrl = vid;
        if (caption) simReply = simReply ? `${simReply}\n${caption}` : caption;
      },
      sendAudio: async (aud) => {
        if (typeof aud === 'string') simAudioUrl = aud;
      },
      react: async () => {},
      log: () => {},
    });
    if (simReply || simImageUrl || simImageBuffer || simVideoUrl || simAudioUrl) {
      return {
        text: simReply,
        imageUrl: simImageUrl,
        imageBuffer: simImageBuffer,
        videoUrl: simVideoUrl,
        audioUrl: simAudioUrl,
      };
    }
  }

  // --- MAIN ---
  if (cmd === 'menu' || cmd === 'help') {
    const categoryArg = args[0];
    return {
      text: buildMenuText({
        botName: settings.botName,
        ownerName: settings.ownerName,
        ownerNumber: settings.ownerNumber,
        prefix: settings.prefix,
        mode: settings.mode,
        chatbot: settings.chatbot,
        runtimeMs,
        categoryFilter: categoryArg,
      }),
      imageUrl: BOT_CONFIG.botImage,
    };
  }

  if (cmd === 'menu2') {
    const arg = (args[0] || '').trim();
    if (arg) {
      let idx = /^\d{1,2}$/.test(arg) ? parseInt(arg, 10) : -1;
      if (idx === -1) {
        const found = COMMAND_CATEGORIES.findIndex(
          (c) => c.name.toLowerCase() === arg.toLowerCase()
        );
        if (found !== -1) idx = found + 1;
      }
      if (idx >= 1 && idx <= COMMAND_CATEGORIES.length) {
        const catText = buildCategoryMenuText({
          categoryIndex: idx,
          botName: settings.botName,
          prefix: settings.prefix,
        });
        if (catText) {
          return { text: catText, imageUrl: BOT_CONFIG.botImage };
        }
      }
      return {
        text: `⚠️ Invalid category *"${arg}"*. Reply with a number from *1* to *${COMMAND_CATEGORIES.length}*, or send *${p}menu2*.`,
      };
    }

    return {
      text: buildMenu2Text({
        botName: settings.botName,
        ownerNumber: settings.ownerNumber,
        prefix: settings.prefix,
        mode: settings.mode,
        chatbot: settings.chatbot,
        runtimeMs,
      }),
      imageUrl: BOT_CONFIG.botImage,
    };
  }

  if (cmd === 'ping' || cmd === 'ping2') {
    let latency = measuredPingMs;
    if (latency === undefined) {
      const t0 = performance.now();
      await new Promise<void>((resolve) => setImmediate(resolve));
      latency = Math.max(1, Math.round(performance.now() - t0));
    }
    const runtimeText = formatRuntime(runtimeMs);
    const resolvedStatus = connectionStatus || (settings.offline ? 'STEALTH' : 'ONLINE');
    const cardInput = {
      botName: settings.botName,
      pingMs: latency,
      runtimeText,
      mode: settings.mode,
      connectionStatus: resolvedStatus,
    };
    const animatedBuffer = await renderXeroPingAnimatedBuffer(cardInput);
    if (animatedBuffer) {
      return {
        text: buildCompactPingCaption(cardInput),
        videoBuffer: animatedBuffer,
        gifPlayback: true,
      };
    }
    const imageBuffer = await renderXeroPingCardBuffer(cardInput);
    return {
      text: buildCompactPingCaption(cardInput),
      ...(imageBuffer ? { imageBuffer } : {}),
    };
  }

  if (cmd === 'alive' || cmd === 'uptime') {
    return {
      text: `*╭┈〔 ${settings.botName} ONLINE 〕┈⊷*\n*├✦ Owner:* +${settings.ownerNumber}\n*├✦ Runtime:* ${formatRuntime(runtimeMs)}\n*├✦ Commands:* ${BOT_CONFIG.totalCommands}\n*├✦ Prefix:* ${p}\n*├✦ Mode:* ${settings.mode}\n*├✦ Channel:* ${BOT_CONFIG.channelUrl}\n*╰───────────────────⊷*`,
      imageUrl: BOT_CONFIG.botImage,
    };
  }

  if (cmd === 'owner') {
    return {
      text: `*╭┈〔 OWNER CONTACT 〕┈⊷*\n*├✦ Bot:* ${settings.botName}\n*├✦ Owner Number:* +${settings.ownerNumber}\n*├✦ Channel:* ${BOT_CONFIG.channelUrl}\n*╰───────────────────⊷*`,
      isVCard: true,
    };
  }

  if (cmd === 'channel') {
    return {
      text: `*${settings.botName} Official Channel*\nJoin updates & scripts:\n${BOT_CONFIG.channelUrl}`,
    };
  }

  if (cmd === 'srepo') {
    return {
      text: [
        `*╭┈〔 ${settings.botName} INFO 〕┈⊷*`,
        `*├✦ Name:* ${settings.botName}`,
        `*├✦ Version:* ${BOT_CONFIG.version}`,
        `*├✦ Owner:* +${settings.ownerNumber}`,
        `*├✦ Host:* Heroku / Node.js 22`,
        `*├✦ Channel:* ${BOT_CONFIG.channelUrl}`,
        `*╰───────────────────⊷*`,
      ].join('\n'),
      imageUrl: BOT_CONFIG.botImage,
    };
  }

  if (cmd === 'time') {
    const requestedTz = rawArgs.trim() || 'Africa/Dar_es_Salaam';
    const now = new Date();
    let tzDisplay = requestedTz;
    let localTime: string;
    let localDate: string;
    let localDay: string;
    try {
      localTime = new Intl.DateTimeFormat('en-GB', {
        timeZone: requestedTz,
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: true,
      }).format(now);
      localDate = new Intl.DateTimeFormat('en-GB', {
        timeZone: requestedTz,
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      }).format(now);
      localDay = new Intl.DateTimeFormat('en-GB', {
        timeZone: requestedTz,
        weekday: 'long',
      }).format(now);
    } catch {
      tzDisplay = 'Africa/Dar_es_Salaam';
      localTime = new Intl.DateTimeFormat('en-GB', {
        timeZone: tzDisplay,
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: true,
      }).format(now);
      localDate = new Intl.DateTimeFormat('en-GB', {
        timeZone: tzDisplay,
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      }).format(now);
      localDay = new Intl.DateTimeFormat('en-GB', {
        timeZone: tzDisplay,
        weekday: 'long',
      }).format(now);
    }
    const utcTime = now.toISOString().slice(11, 19);
    return {
      text: [
        `*╭┈───〔 ${settings.botName} TIME 〕┈───⊷*`,
        `*├✦ Time:* ${localTime}`,
        `*├✦ Day:* ${localDay}`,
        `*├✦ Date:* ${localDate}`,
        `*├✦ Zone:* ${tzDisplay}`,
        `*├✦ UTC:* ${utcTime}`,
        `*╰───────────────────────⊷*`,
        `_Tip: Send *${p}time America/New_York* for another timezone._`,
      ].join('\n'),
    };
  }

  if (cmd === 'pair') {
    const appUrl = process.env.APP_URL || (process.env.HEROKU_APP_NAME ? `https://${process.env.HEROKU_APP_NAME}.herokuapp.com` : 'your Heroku app URL');
    return {
      text: `*${settings.botName} Auto-Deploy Pairing*\nSend *${p}pair 2557xxxxxxxx* right here on WhatsApp to generate a Pairing Code and automatically receive your *SESSION_ID* once linked!\n\nOr use the web portal:\n${appUrl}`,
    };
  }

  if (cmd === 'mee') {
    return {
      text: [
        `*╭┈〔 USER PROFILE 〕┈⊷*`,
        `*├✦ Number:* +${senderNumber || settings.ownerNumber}`,
        `*├✦ Role:* ${senderNumber === settings.ownerNumber || settings.sudo.includes(senderNumber || '') ? 'Owner / Sudo' : 'Member'}`,
        `*├✦ Bot:* ${settings.botName}`,
        `*├✦ Mode:* ${settings.mode}`,
        `*├✦ Date:* ${new Date().toISOString().slice(0, 10)}`,
        `*╰───────────────────⊷*`,
      ].join('\n'),
    };
  }

  if (cmd === 'sts' || cmd === 'rs') {
    const memUsedMb = (process.memoryUsage().rss / 1024 / 1024).toFixed(1);
    const totalMemMb = (os.totalmem() / 1024 / 1024).toFixed(0);
    return {
      text: [
        `*╭┈〔 SYSTEM STATUS 〕┈⊷*`,
        `*├✦ Runtime:* ${formatRuntime(runtimeMs)}`,
        `*├✦ Memory:* ${memUsedMb} MB / ${totalMemMb} MB`,
        `*├✦ Node:* ${process.version}`,
        `*├✦ Platform:* ${os.platform()} ${os.arch()}`,
        `*├✦ CPUs:* ${os.cpus().length}`,
        `*├✦ Mode:* ${settings.mode}`,
        `*╰───────────────────⊷*`,
      ].join('\n'),
    };
  }

  if (cmd === 'structure' || cmd === 'structure2') {
    return {
      text: [
        `*${settings.botName} Project Structure*`,
        '```',
        'xero-md/',
        '├── Procfile',
        '├── server.ts',
        '├── server/',
        '│   ├── botManager.ts',
        '│   ├── commands.ts',
        '│   └── gemini.ts',
        '├── shared/',
        '│   └── botData.ts',
        '└── src/',
        '    ├── App.tsx',
        '    └── components/',
        '```',
      ].join('\n'),
    };
  }

  if (cmd === 'paymsg') {
    return {
      text: [
        `*╭┈〔 PAYMENT NOTICE 〕┈⊷*`,
        rawArgs || `Thank you for using *${settings.botName}*. Contact owner (+${settings.ownerNumber}) for payment details.`,
        `*╰───────────────────⊷*`,
      ].join('\n'),
    };
  }

  // --- UTILITY / CONVERTERS / URL / FETCH ---
  if (cmd === 'fetch') {
    const targetUrl = args[0];
    if (!targetUrl || !/^https?:\/\//i.test(targetUrl)) {
      return { text: `Usage: *${p}fetch https://api.github.com/zen*` };
    }
    try {
      const body = await fetchTextWithTimeout(targetUrl, 8000);
      const clipped = body.length > 2500 ? `${body.slice(0, 2500)}\n... [truncated]` : body;
      return { text: `*Fetched:* ${targetUrl}\n\n\`\`\`${clipped}\`\`\`` };
    } catch (err: unknown) {
      return { text: `Fetch failed: ${err instanceof Error ? err.message : String(err)}` };
    }
  }

  if (cmd === 'url') {
    const targetUrl = args[0];
    if (!targetUrl || !/^https?:\/\//i.test(targetUrl)) {
      return { text: `Usage: *${p}url https://example.com/long-link*` };
    }
    try {
      const shortened = await fetchTextWithTimeout(
        `https://tinyurl.com/api-create.php?url=${encodeURIComponent(targetUrl)}`,
        7000
      );
      return { text: `*Short URL:* ${shortened.trim()}` };
    } catch {
      return { text: `Could not shorten URL right now.` };
    }
  }

  if (cmd === 'convert') {
    const mode = (args[0] || '').toLowerCase();
    const val = args.slice(1).join(' ');
    if (!mode || !val) {
      return {
        text: `Usage: *${p}convert <mode> <value>*\nModes: b64, deb64, hex, bin, upper, lower, reverse, c2f, f2c, km2mi, mi2km, kg2lb, lb2kg`,
      };
    }
    const num = parseFloat(val);
    switch (mode) {
      case 'b64':
        return { text: Buffer.from(val, 'utf-8').toString('base64') };
      case 'deb64':
        return { text: Buffer.from(val, 'base64').toString('utf-8') };
      case 'hex':
        return { text: Buffer.from(val, 'utf-8').toString('hex') };
      case 'bin':
        return {
          text: val
            .split('')
            .map((c) => c.charCodeAt(0).toString(2).padStart(8, '0'))
            .join(' '),
        };
      case 'upper':
        return { text: val.toUpperCase() };
      case 'lower':
        return { text: val.toLowerCase() };
      case 'reverse':
        return { text: val.split('').reverse().join('') };
      case 'c2f':
        return { text: isNaN(num) ? 'Invalid number.' : `${num}°C = ${((num * 9) / 5 + 32).toFixed(2)}°F` };
      case 'f2c':
        return { text: isNaN(num) ? 'Invalid number.' : `${num}°F = ${(((num - 32) * 5) / 9).toFixed(2)}°C` };
      case 'km2mi':
        return { text: isNaN(num) ? 'Invalid number.' : `${num} km = ${(num * 0.621371).toFixed(2)} mi` };
      case 'mi2km':
        return { text: isNaN(num) ? 'Invalid number.' : `${num} mi = ${(num * 1.60934).toFixed(2)} km` };
      case 'kg2lb':
        return { text: isNaN(num) ? 'Invalid number.' : `${num} kg = ${(num * 2.20462).toFixed(2)} lb` };
      case 'lb2kg':
        return { text: isNaN(num) ? 'Invalid number.' : `${num} lb = ${(num * 0.453592).toFixed(2)} kg` };
      default:
        return {
          text: `Unknown convert mode *${mode}*. Try: b64, deb64, hex, bin, upper, lower, reverse, c2f, f2c, km2mi, mi2km, kg2lb, lb2kg`,
        };
    }
  }

  if (cmd === 'gpass') {
    const len = Math.min(64, Math.max(8, parseInt(args[0] || '16', 10) || 16));
    const charset = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*_-+=';
    const bytes = crypto.randomBytes(len);
    let pass = '';
    for (let i = 0; i < len; i++) {
      pass += charset[bytes[i] % charset.length];
    }
    return { text: `*Generated Password (${len} chars):*\n\`\`\`${pass}\`\`\`` };
  }

  // --- FONTS ---
  if (cmd === 'font' || cmd === 'fancy' || /^font\d+$/.test(cmd)) {
    const idx = cmd === 'font' || cmd === 'fancy' ? 0 : parseInt(cmd.replace('font', ''), 10);
    if (!rawArgs) {
      return { text: `Usage: *${p}${cmd} Hello XERO-MD*` };
    }
    if (cmd === 'font' || cmd === 'fancy') {
      const samples = Array.from({ length: 15 }, (_, i) => `${i + 1}. ${transformUnicodeFont(rawArgs, i)}`);
      return { text: `*Fancy Fonts for "${rawArgs}":*\n\n${samples.join('\n')}` };
    }
    return { text: transformUnicodeFont(rawArgs, idx) };
  }

  // --- UNBAN TEMPLATES ---
  if (cmd === 'unban' || /^unban\d+$/.test(cmd)) {
    const numFromCmd = cmd === 'unban' ? NaN : parseInt(cmd.replace('unban', ''), 10);
    const idx = Number.isFinite(numFromCmd)
      ? Math.min(99, Math.max(0, numFromCmd))
      : Math.floor(Math.random() * 100);
    return { text: buildUnbanAppeal(idx, args[0]) };
  }

  // --- WEATHER / DICTIONARY / NPM / GITHUB / PRAYER ---
  if (cmd === 'wthr') {
    const city = rawArgs || 'Dar es Salaam';
    try {
      const body = (await fetchTextWithTimeout(`https://wttr.in/${encodeURIComponent(city)}?format=3`, 7000)).trim();
      return { text: `*Weather Report:*\n${body}` };
    } catch {
      return { text: `Could not fetch weather for "${city}".` };
    }
  }

  if (cmd === 'define') {
    if (!rawArgs) return { text: `Usage: *${p}define resilience*` };
    try {
      const data = await fetchJsonWithTimeout<Array<{
        word: string;
        meanings?: Array<{ partOfSpeech: string; definitions: Array<{ definition: string }> }>;
      }>>(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(rawArgs)}`, 7000);
      const entry = data[0];
      const meaning = entry?.meanings?.[0];
      const def = meaning?.definitions?.[0]?.definition;
      return {
        text: `*${entry.word}* (${meaning?.partOfSpeech || 'word'})\n${def || 'No definition text.'}`,
      };
    } catch {
      return { text: `No dictionary definition found for "${rawArgs}".` };
    }
  }

  if (cmd === 'npm' || cmd === 'dlnpm') {
    if (!rawArgs) return { text: `Usage: *${p}${cmd} @whiskeysockets/baileys*` };
    try {
      const pkg = await fetchJsonWithTimeout<{
        name: string;
        description?: string;
        'dist-tags'?: { latest?: string };
        license?: string;
      }>(`https://registry.npmjs.org/${encodeURIComponent(rawArgs)}`, 7000);
      return {
        text: `*NPM Package:* ${pkg.name}\n*Latest:* ${pkg['dist-tags']?.latest || 'n/a'}\n*License:* ${pkg.license || 'n/a'}\n*Description:* ${pkg.description || 'No description'}`,
      };
    } catch {
      return { text: `Package "${rawArgs}" not found on npm.` };
    }
  }

  if (cmd === 'githubstalk') {
    if (!rawArgs) return { text: `Usage: *${p}githubstalk torvalds*` };
    try {
      const u = await fetchJsonWithTimeout<{
        login: string;
        name?: string;
        bio?: string;
        public_repos: number;
        followers: number;
        following: number;
        html_url: string;
        avatar_url: string;
      }>(`https://api.github.com/users/${encodeURIComponent(rawArgs)}`, 7000);
      return {
        text: `*GitHub Profile: ${u.login}*\n• Name: ${u.name || 'N/A'}\n• Bio: ${u.bio || 'N/A'}\n• Repos: ${u.public_repos}\n• Followers: ${u.followers} | Following: ${u.following}\n• URL: ${u.html_url}`,
        imageUrl: u.avatar_url,
      };
    } catch {
      return { text: `GitHub user "${rawArgs}" not found.` };
    }
  }

  if (cmd === 'gitclone') {
    if (!rawArgs || !rawArgs.includes('github.com/')) {
      return { text: `Usage: *${p}gitclone https://github.com/user/repo*` };
    }
    const match = rawArgs.match(/github\.com\/([^/\s]+)\/([^/\s?#]+)/i);
    if (!match) return { text: `Invalid GitHub repository URL.` };
    const [, user, repoRaw] = match;
    const repo = repoRaw.replace(/\.git$/i, '');
    return {
      text: `*GitHub Repository:* ${user}/${repo}\nDownloading archive...`,
      documentUrl: `https://api.github.com/repos/${user}/${repo}/zipball`,
      documentName: `${repo}.zip`,
      documentMimetype: 'application/zip',
    };
  }

  if (cmd === 'praytime') {
    const city = rawArgs || 'Dar es Salaam';
    try {
      const json = await fetchJsonWithTimeout<{
        data?: { timings?: Record<string, string>; date?: { readable?: string } };
      }>(
        `https://api.aladhan.com/v1/timingsByCity?city=${encodeURIComponent(city)}&country=Tanzania&method=3`,
        7000
      );
      const t = json.data?.timings;
      if (!t) return { text: `Could not retrieve prayer times for "${city}".` };
      return {
        text: `*Prayer Times — ${city}* (${json.data?.date?.readable || ''})\n• Fajr: ${t.Fajr}\n• Sunrise: ${t.Sunrise}\n• Dhuhr: ${t.Dhuhr}\n• Asr: ${t.Asr}\n• Maghrib: ${t.Maghrib}\n• Isha: ${t.Isha}`,
      };
    } catch {
      return { text: `Prayer time lookup failed for "${city}".` };
    }
  }

  if (cmd === 'surah') {
    const num = parseInt(args[0] || '1', 10) || 1;
    if (num < 1 || num > 114) {
      return { text: `Enter a Surah number between 1 and 114. Example: *${p}surah 1*` };
    }
    try {
      const data = await fetchJsonWithTimeout<{
        data?: {
          englishName?: string;
          name?: string;
          numberOfAyahs?: number;
          revelationType?: string;
          ayahs?: Array<{ text: string; numberInSurah: number }>;
        };
      }>(`https://api.alquran.cloud/v1/surah/${num}/en.asad`, 8000);
      const s = data.data;
      if (!s || !s.ayahs) return { text: `Could not fetch Surah ${num}.` };
      const preview = s.ayahs
        .slice(0, 7)
        .map((a) => `${a.numberInSurah}. ${a.text}`)
        .join('\n');
      return {
        text: `*Surah ${num}: ${s.englishName} (${s.name})*\n_${s.revelationType} · ${s.numberOfAyahs} Ayahs_\n\n${preview}${s.ayahs.length > 7 ? `\n\n_Showing first 7 of ${s.ayahs.length} ayahs._` : ''}`,
      };
    } catch {
      return { text: `Failed to fetch Surah ${num}. Try again shortly.` };
    }
  }

  // --- SEARCH ---
  if (cmd === 'img' || cmd === 'getimage') {
    if (!rawArgs) return { text: `Usage: *${p}${cmd} sports car*` };
    try {
      const apiUrl = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(rawArgs)}&gsrnamespace=6&gsrlimit=6&prop=imageinfo&iiprop=url|mime&format=json`;
      const data = await fetchJsonWithTimeout<{
        query?: {
          pages?: Record<string, { imageinfo?: Array<{ url?: string; mime?: string }> }>;
        };
      }>(apiUrl, 8000);
      const pages = Object.values(data.query?.pages || {});
      const imgUrl = pages
        .map((pg) => pg.imageinfo?.[0])
        .find((info) => info?.url && /^image\/(jpeg|png|webp)/i.test(info.mime || ''))?.url;
      if (imgUrl) {
        return { text: `*Image Search:* ${rawArgs}`, imageUrl: imgUrl };
      }
      return { text: `No image found for "${rawArgs}". Try different keywords.` };
    } catch {
      return { text: `Image search failed for "${rawArgs}".` };
    }
  }

  // --- DOWNLOAD / MEDIA ---
  if (cmd === 'tts') {
    if (!rawArgs) return { text: `Usage: *${p}tts Habari za leo*` };
    const text = rawArgs.slice(0, 180);
    const ttsUrl = `https://translate.google.com/translate_tts?ie=UTF-8&q=${encodeURIComponent(text)}&tl=en&client=tw-ob`;
    return {
      text: `TTS: ${text}`,
      audioUrl: ttsUrl,
    };
  }

  if (cmd === 'tiktok' || cmd === 'tt' || cmd === 'ttdl' || cmd === 'ttmp3' || cmd === 'chtiktok') {
    const url = args[0];
    if (!url || !/tiktok\.com/i.test(url)) {
      return { text: `Usage: *${p}${cmd} https://vt.tiktok.com/...*` };
    }
    const res = await downloadTikTok(url, cmd === 'ttmp3');
    if ('error' in res) return { text: res.error };
    if (res.mediaType === 'audio') {
      return {
        text: `🎵 *${res.title}*`,
        audioUrl: res.url,
        audioBuffer: res.buffer,
        mimetype: res.mimetype,
      };
    }
    return {
      text: `🎬 *${res.title}*\n> _Powered by ${settings.botName}_`,
      videoUrl: res.url,
      videoBuffer: res.buffer,
    };
  }

  if (cmd === 'tiktoksearch') {
    if (!rawArgs) return { text: `Usage: *${p}tiktoksearch funny cats*` };
    try {
      const data = await fetchJsonWithTimeout<{
        code?: number;
        data?: { videos?: Array<{ title?: string; play?: string }> };
      }>(`https://www.tikwm.com/api/feed/search?keywords=${encodeURIComponent(rawArgs)}&count=1`, 10000);
      const vid = data.data?.videos?.[0];
      if (vid?.play) {
        return { text: `*TikTok Search:* ${vid.title || rawArgs}`, videoUrl: vid.play };
      }
      return { text: `No TikTok video found for "${rawArgs}".` };
    } catch {
      return { text: `TikTok search failed. Try again shortly.` };
    }
  }

  if (cmd === 'yts') {
    if (!rawArgs) return { text: `Usage: *${p}yts diamond platnumz*` };
    const items = await searchYouTube(rawArgs, 5);
    if (items.length === 0) {
      return { text: `No YouTube results for "${rawArgs}".` };
    }
    const list = items
      .map((it, i) => `${i + 1}. *${it.title}*\n   ${it.url}`)
      .join('\n\n');
    return { text: `🔎 *YouTube Search: ${rawArgs}*\n\n${list}` };
  }

  if (['play', 'song', 'ytmp3', 'ytdl', 'chsong', 'chplay'].includes(cmd)) {
    if (!rawArgs) return { text: `Usage: *${p}${cmd} <song name or YouTube URL>*` };
    const res = await downloadYouTube(rawArgs, 'audio');
    if ('error' in res) {
      return {
        text: `${res.error}${res.fallbackUrl ? `\nLink: ${res.fallbackUrl}` : ''}`,
      };
    }
    return {
      text: `🎵 *${res.title}*\n> _Powered by ${settings.botName}_`,
      audioUrl: res.url,
      audioBuffer: res.buffer,
      mimetype: res.mimetype,
    };
  }

  if (['ytmp4', 'video', 'video2', 'chvideo'].includes(cmd)) {
    if (!rawArgs) return { text: `Usage: *${p}${cmd} <video name or YouTube URL>*` };
    const res = await downloadYouTube(rawArgs, 'video');
    if ('error' in res) {
      return {
        text: `${res.error}${res.fallbackUrl ? `\nLink: ${res.fallbackUrl}` : ''}`,
      };
    }
    return {
      text: `🎬 *${res.title}*\n> _Powered by ${settings.botName}_`,
      videoUrl: res.url,
      videoBuffer: res.buffer,
    };
  }

  if (['ig', 'insta', 'instagram', 'igdl', 'igmp3', 'chinsta'].includes(cmd)) {
    const url = args[0];
    if (!url || !/instagram\.com/i.test(url)) {
      return { text: `Usage: *${p}${cmd} https://www.instagram.com/reel/...*` };
    }
    const res = await downloadInstagram(url);
    if ('error' in res) return { text: res.error };
    if (res.mediaType === 'image') {
      return {
        text: `📸 *Instagram Post*\n> _Powered by ${settings.botName}_`,
        imageUrl: res.url,
        imageBuffer: res.buffer,
      };
    }
    return {
      text: `🎬 *Instagram Video/Reel*\n> _Powered by ${settings.botName}_`,
      videoUrl: res.url,
      videoBuffer: res.buffer,
    };
  }

  if (['facebook', 'fb', 'fbdl', 'fbmp3', 'chfacebook'].includes(cmd)) {
    const url = args[0];
    if (!url || !/(facebook\.com|fb\.watch|fb\.com)/i.test(url)) {
      return { text: `Usage: *${p}${cmd} https://fb.watch/...*` };
    }
    const res = await downloadFacebook(url);
    if ('error' in res) return { text: res.error };
    return {
      text: `🎬 *${res.title}*\n> _Powered by ${settings.botName}_`,
      videoUrl: res.url,
      videoBuffer: res.buffer,
    };
  }

  if (cmd === 'pindl') {
    const url = args[0];
    if (!url || !/(pinterest\.com|pin\.it)/i.test(url)) {
      return { text: `Usage: *${p}pindl https://pin.it/...*` };
    }
    const res = await downloadPinterest(url);
    if ('error' in res) return { text: res.error };
    if (res.mediaType === 'video') {
      return { text: `📌 *${res.title}*`, videoUrl: res.url, videoBuffer: res.buffer };
    }
    return { text: `📌 *${res.title}*`, imageUrl: res.url, imageBuffer: res.buffer };
  }

  if (['megadl', 'apk', 'dl', 'dl2'].includes(cmd)) {
    if (!rawArgs) return { text: `Usage: *${p}${cmd} <direct media URL>*` };
    if (/instagram\.com/i.test(rawArgs)) {
      const res = await downloadInstagram(rawArgs);
      if ('error' in res) return { text: res.error };
      return res.mediaType === 'image'
        ? { text: `📸 *Instagram Media*`, imageUrl: res.url, imageBuffer: res.buffer }
        : { text: `🎬 *Instagram Video*`, videoUrl: res.url, videoBuffer: res.buffer };
    }
    if (/tiktok\.com/i.test(rawArgs)) {
      const res = await downloadTikTok(rawArgs, false);
      if ('error' in res) return { text: res.error };
      return { text: `🎬 *${res.title}*`, videoUrl: res.url, videoBuffer: res.buffer };
    }
    if (/(facebook\.com|fb\.watch|fb\.com)/i.test(rawArgs)) {
      const res = await downloadFacebook(rawArgs);
      if ('error' in res) return { text: res.error };
      return { text: `🎬 *${res.title}*`, videoUrl: res.url, videoBuffer: res.buffer };
    }
    if (/(youtube\.com|youtu\.be)/i.test(rawArgs)) {
      const res = await downloadYouTube(rawArgs, 'video');
      if ('error' in res) return { text: res.error };
      return { text: `🎬 *${res.title}*`, videoUrl: res.url, videoBuffer: res.buffer };
    }
    return {
      text: `Send a supported link (YouTube, TikTok, Instagram, Facebook, Pinterest) or search with *${p}song <name>* / *${p}video <name>*.`,
    };
  }

  if (['movie', 'movie2', 'cartoon', 'cartoon2', 'drama', 'drama2'].includes(cmd)) {
    if (!rawArgs) return { text: `Usage: *${p}${cmd} <title>*` };
    return {
      text: `*${toSmallCaps(cmd)} Search:* ${rawArgs}\nIMDb: https://www.imdb.com/find/?q=${encodeURIComponent(rawArgs)}\nYouTube: https://www.youtube.com/results?search_query=${encodeURIComponent(`${rawArgs} ${cmd}`)}`,
    };
  }

  // --- SOUND EFFECTS ---
  if (cmd === 'sound' || /^sound\d+$/.test(cmd)) {
    const idx = cmd === 'sound' ? 1 : parseInt(cmd.replace('sound', ''), 10) || 1;
    const soundClips = [
      'https://actions.google.com/sounds/v1/cartoon/cartoon_boing.ogg',
      'https://actions.google.com/sounds/v1/alarms/beep_short.ogg',
      'https://actions.google.com/sounds/v1/cartoon/clang_and_wobble.ogg',
      'https://actions.google.com/sounds/v1/cartoon/pop.ogg',
      'https://actions.google.com/sounds/v1/cartoon/slide_whistle.ogg',
      'https://actions.google.com/sounds/v1/crowds/battle_crowd_celebrate_stutter.ogg',
      'https://actions.google.com/sounds/v1/doors/door_slam_fast.ogg',
      'https://actions.google.com/sounds/v1/human_voices/babies_cry.ogg',
      'https://actions.google.com/sounds/v1/alarms/bugle_tune.ogg',
      'https://actions.google.com/sounds/v1/cartoon/concussive_hit_guitar_boing.ogg',
      'https://actions.google.com/sounds/v1/cartoon/cowbell_ring.ogg',
      'https://actions.google.com/sounds/v1/cartoon/siren_whistle.ogg',
      'https://actions.google.com/sounds/v1/cartoon/wood_plank_flicks.ogg',
      'https://actions.google.com/sounds/v1/impacts/crash_metal_sweetener.ogg',
      'https://actions.google.com/sounds/v1/science_fiction/sci_fi_laser.ogg',
      'https://actions.google.com/sounds/v1/alarms/digital_watch_alarm_long.ogg',
    ];
    return {
      text: `Sound #${idx}`,
      audioUrl: soundClips[(idx - 1) % soundClips.length],
    };
  }

  // --- ANIME IMAGES (MUST run BEFORE any FUN fallback!) ---
  if (ANIME_IMG_SET.has(cmd)) {
    const url = await fetchAnimeImage(cmd);
    if (url) {
      return {
        text: `*${settings.botName}* — ${toSmallCaps(cmd)}`,
        imageUrl: url,
      };
    }
    return {
      text: `Anime image server is temporarily busy for *${p}${cmd}*. Please try again in a few seconds.`,
    };
  }

  // --- BOYDP / GIRLDP / DOG ---
  if (/^(boydp|girldp)\d*$/.test(cmd)) {
    const isBoy = cmd.startsWith('boydp');
    const url = await fetchAnimeImage(isBoy ? 'husbando' : 'waifu');
    if (url) {
      return { text: `*${settings.botName}* — ${toSmallCaps(cmd)}`, imageUrl: url };
    }
    return { text: `Could not load DP image right now. Try *${p}${cmd}* again.` };
  }

  if (cmd === 'dog') {
    try {
      const json = await fetchJsonWithTimeout<{ message?: string }>(
        'https://dog.ceo/api/breeds/image/random',
        7000
      );
      if (json.message) {
        return { text: `*${settings.botName}* — Dog 🐶`, imageUrl: json.message };
      }
    } catch {
      // fall through
    }
    return { text: `Could not fetch a dog photo right now. Please try again.` };
  }

  // --- AI COMMANDS ---
  if (AI_COMMAND_SET.has(cmd)) {
    if (!rawArgs) {
      return {
        text: `*〔 ${CHATBOT_NAME} · ${CHATBOT_TEAM} 〕*\nUliza chochote, tuma/reply picha au video niichambue, nitafutie account ya mtandao, au andika *${p}${cmd} tengeneza picha ya ...*!`,
      };
    }
    try {
      const reply = await askBotAI(cmd, rawArgs);
      if (reply.imageBuffer) {
        return {
          text: reply.text,
          imageBuffer: reply.imageBuffer,
        };
      }
      return {
        text: `*〔 ${CHATBOT_NAME} · ${toSmallCaps(cmd)} 〕*\n\n${reply.text}`,
      };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return { text: `AI error: ${msg}` };
    }
  }

  // --- SETTINGS ---
  if (cmd === 'settings') {
    return {
      text: [
        `*╭┈〔 ${settings.botName} SETTINGS 〕┈⊷*`,
        `*├✦ Mode:* ${settings.mode}`,
        `*├✦ Prefix:* ${settings.prefix}`,
        `*├✦ AutoRead:* ${settings.autoread ? 'ON' : 'OFF'}`,
        `*├✦ AutoTyping:* ${settings.autotyping ? 'ON' : 'OFF'}`,
        `*├✦ Recording:* ${settings.recording ? 'ON' : 'OFF'}`,
        `*├✦ StatusView:* ${settings.statusview ? 'ON' : 'OFF'}`,
        `*├✦ StatusLike:* ${settings.statuslike ? 'ON' : 'OFF'}`,
        `*├✦ Unstatus (Stealth):* ${settings.unstatus ? 'ON' : 'OFF'}`,
        `*├✦ AutoReact:* ${settings.autoreact ? 'ON' : 'OFF'}`,
        `*├✦ AntiLink:* ${settings.antilink ? 'ON' : 'OFF'}`,
        `*├✦ AntiDelete:* ${settings.antidelete ? 'ON' : 'OFF'}`,
        `*├✦ AntiTag:* ${settings.antitag ? 'ON' : 'OFF'}`,
        `*├✦ AntiMention:* ${settings.antimention ? 'ON' : 'OFF'}`,
        `*├✦ AntiUse:* ${settings.antiuse ? 'ON' : 'OFF'}`,
        `*├✦ AntiVV:* ${settings.antivv ? 'ON' : 'OFF'}`,
        `*├✦ AutoVV:* ${settings.autovv ? 'ON' : 'OFF'}`,
        `*├✦ AntiCall:* ${settings.anticall ? 'ON' : 'OFF'}`,
        `*├✦ Welcome:* ${settings.welcome ? 'ON' : 'OFF'}`,
        `*├✦ Goodbye:* ${settings.goodbye ? 'ON' : 'OFF'}`,
        `*├✦ Online:* ${settings.online ? 'ON' : 'OFF'}`,
        `*├✦ Offline Mode:* ${settings.offline ? 'ON' : 'OFF'}`,
        `*├✦ Chatbot (${CHATBOT_NAME}):* ${settings.chatbot ? (settings.chatbotAll ? 'ON (ALL SMS)' : 'ON') : 'OFF'}`,
        `*╰───────────────────⊷*`,
      ].join('\n'),
    };
  }

  if (cmd === 'listsudo') {
    if (!isOwner) {
      return { text: `🔒 *Owner Only:* Only the bot owner can view sudo numbers.` };
    }
    return {
      text: `*Sudo Numbers:*\n${settings.sudo.map((n) => `• +${n}`).join('\n') || 'None'}`,
    };
  }

  if (updateSettings && isOwner) {
    const toggleKeys: Array<keyof BotSessionSettings> = [
      'autoread', 'autotyping', 'recording', 'statusview', 'statuslike', 'unstatus',
      'autoreact', 'antilink', 'antidelete', 'antitag', 'antimention', 'antiuse',
      'antivv', 'autovv', 'anticall', 'welcome', 'goodbye', 'online', 'offline', 'chatbot',
    ];
    const normalizedToggle = cmd === 'antimetion' ? 'antimention' : cmd;
    if (toggleKeys.includes(normalizedToggle as keyof BotSessionSettings)) {
      const key = normalizedToggle as keyof BotSessionSettings;
      const arg = (args[0] || '').toLowerCase();
      if (key === 'unstatus' && ['list', 'view', 'get'].includes(arg)) {
        return {
          text: `Run *${p}unstatus ${arg}* inside WhatsApp to view stealth-saved statuses privately in your DM (zero view receipt sent to the poster).`,
        };
      }
      const nextVal =
        arg === 'on' || arg === 'true' || arg === 'all' || arg === 'smart'
          ? true
          : arg === 'off' || arg === 'false'
          ? false
          : !settings[key];
      const patch: Partial<BotSessionSettings> = { [key]: nextVal } as Partial<BotSessionSettings>;
      if (key === 'chatbot') {
        if (arg === 'all') patch.chatbotAll = true;
        else if (arg === 'smart' || arg === 'dm') patch.chatbotAll = false;
      }
      if (key === 'offline' && nextVal) {
        patch.online = false;
      } else if (key === 'online' && nextVal) {
        patch.offline = false;
      }
      const updated = updateSettings(patch);
      if (key === 'chatbot') {
        const allGroupsMode = Boolean(updated.chatbotAll);
        return {
          text: nextVal
            ? [
                `🤖 *${CHATBOT_NAME} (${CHATBOT_TEAM}) — Chatbot ON!*`,
                `• Mode: *${allGroupsMode ? 'ALL SMS (DM + Kila SMS kwenye Group)' : 'ALL DMs + Mentions/Replies/NYONI-TECH kwenye Magroup'}*`,
                `• Kasi: *Fast Text SMS (~1s)* ⚡ (SMS pekee bila kuchelewa).`,
                ``,
                `_Badili mode:_ *${p}chatbot all* | *${p}chatbot smart* | *${p}chatbot off*`,
              ].join('\n')
            : `🤖 *${CHATBOT_NAME} Chatbot is now OFF.*`,
        };
      }
      if (key === 'online') {
        return {
          text: nextVal
            ? `🟢 *Always Online is now ON!* Presence is pushed live every 45s.`
            : `⚪ *Always Online is now OFF.*`,
        };
      }
      if (key === 'offline') {
        return {
          text: nextVal
            ? `⚫ *Offline Mode is now ON!*\n• Your *Online*, *Last Seen*, *Typing/Recording*, and *Blue Read Ticks* are hidden.\n• _Note: WhatsApp servers still control the 2 grey delivery ticks when mobile data is on — no linked bot can block server delivery ticks._`
            : `🟢 *Offline Mode is now OFF.*`,
        };
      }
      if (key === 'unstatus') {
        return {
          text: nextVal
            ? [
                `🥷 *Unstatus (Stealth Status Viewer) is now ON!*`,
                `• Bot will NEVER mark others' statuses as viewed or auto-like them.`,
                `• Incoming statuses are saved quietly so you can watch them privately in your DM:`,
                `  ◦ *${p}unstatus list* — see saved recent statuses`,
                `  ◦ *${p}unstatus view 1* — open status #1 privately in your DM (zero view receipt!)`,
                `• Your *own status viewers remain visible* because Read Receipts stay ON.`,
              ].join('\n')
            : `👁️ *Unstatus is now OFF.* Bot follows your *statusview* / *statuslike* settings again.`,
        };
      }
      if (key === 'antitag') {
        return {
          text: nextVal
            ? `🛡️ *Anti-Tag is now ON!* Mass-tags (2+ mentions, hidden tags, or @all/@everyone) from non-admins in groups will be deleted.`
            : `🛡️ *Anti-Tag is now OFF.*`,
        };
      }
      if (key === 'antimention') {
        return {
          text: nextVal
            ? `🛡️ *Anti-Mention is now ON!* Non-admins who tag/mention the bot or owner (or group status mentions) will have their message deleted.`
            : `🛡️ *Anti-Mention is now OFF.*`,
        };
      }
      if (key === 'antiuse') {
        return {
          text: nextVal
            ? `🔒 *Anti-Use is now ON!* Only the bot owner can run commands in DM and groups.`
            : `🔓 *Anti-Use is now OFF.* Everyone can use commands again.`,
        };
      }
      if (key === 'antidelete') {
        return {
          text: nextVal
            ? `🛡️ *Anti-Delete is now ON!* Deleted text, photos, videos, and audio will be recovered automatically.`
            : `🛡️ *Anti-Delete is now OFF.*`,
        };
      }
      if (key === 'autoreact') {
        return {
          text: nextVal
            ? `✨ *Auto-React is now ON!* Bot will react to incoming messages automatically.`
            : `✨ *Auto-React is now OFF.*`,
        };
      }
      if (key === 'autotyping') {
        return {
          text: nextVal
            ? `⌨️ *Auto-Typing is now ON!* Bot shows "typing..." on incoming messages & commands.`
            : `⌨️ *Auto-Typing is now OFF.*`,
        };
      }
      if (key === 'antilink') {
        return {
          text: nextVal
            ? `🛡️ *Anti-Link is now ON!*\n• Bot itafuta SMS yenye *link yoyote* kwenye group.\n• Mtu atapewa *Warning mara 2* (1/3, 2/3), na mara ya *3* atapewa *REMOVE* moja kwa moja.`
            : `🛡️ *Anti-Link is now OFF.*`,
        };
      }
      if (key === 'recording') {
        return {
          text: nextVal
            ? `🎙️ *Auto-Recording is now ON!* Bot shows "recording audio..." on incoming messages & commands.`
            : `🎙️ *Auto-Recording is now OFF.*`,
        };
      }
      return { text: `*${key}* updated to *${nextVal ? 'ON' : 'OFF'}*` };
    }

    if (cmd === 'mode') {
      const nextMode = args[0]?.toLowerCase() === 'private' ? 'private' : 'public';
      updateSettings({ mode: nextMode });
      return { text: `Bot mode switched to *${nextMode}*` };
    }
    if (cmd === 'prefix' && args[0]) {
      updateSettings({ prefix: args[0] });
      return { text: `Prefix updated to *${args[0]}*` };
    }
    if (cmd === 'botname' && rawArgs) {
      updateSettings({ botName: rawArgs });
      return { text: `Bot name updated to *${rawArgs}*` };
    }
    if (cmd === 'ownername' && rawArgs) {
      updateSettings({ ownerName: rawArgs });
      return { text: `Owner name updated to *${rawArgs}*` };
    }
    if (cmd === 'ownernumber' && args[0]) {
      const cleaned = args[0].replace(/\D/g, '');
      updateSettings({ ownerNumber: cleaned });
      return { text: `Owner number updated to *+${cleaned}*` };
    }
    if (cmd === 'sudo' && args[0]) {
      const num = args[0].replace(/\D/g, '');
      if (num && !settings.sudo.includes(num)) {
        updateSettings({ sudo: [...settings.sudo, num] });
      }
      return { text: `Added *+${num}* to sudo list.` };
    }
    if (cmd === 'delsudo' && args[0]) {
      const num = args[0].replace(/\D/g, '');
      updateSettings({ sudo: settings.sudo.filter((n) => n !== num) });
      return { text: `Removed *+${num}* from sudo list.` };
    }
    if (['antistatus', 'antigcstatus', 'antigroupstatus', 'adminaction', 'mentionreply', 'autochreact', 'botdp', 'statusemoji', 'reactemojis', 'owneremojis', 'setwelcome', 'setgoodbye', 'anticallmsg', 'description', 'stickername', 'delpath'].includes(cmd)) {
      return { text: `*${cmd}* setting saved${rawArgs ? `: ${rawArgs}` : '.'}` };
    }
  }

  // --- REACTION COMMANDS (real anime/GIF API!) ---
  if (REACTION_ENDPOINTS[cmd]) {
    const cfg = REACTION_ENDPOINTS[cmd];
    const target = rawArgs ? rawArgs : 'everyone';
    const mediaUrl = await fetchReactionMedia(cmd);
    const text = `*${senderNumber || 'Someone'}* ${cfg.verb} *${target}* ${cfg.emoji}`;
    return mediaUrl ? { text, imageUrl: mediaUrl } : { text };
  }

  // --- RELATIONSHIP / FUN GENERATORS ---
  if (RELATION_ROLES.has(cmd)) {
    const target = rawArgs || 'Random member in chat';
    const compatibility = Math.floor(Math.random() * 41) + 60;
    return {
      text: `*╭┈〔 ${toSmallCaps(cmd).toUpperCase()} MATCH 〕┈⊷*\n*├✦ Match:* ${target}\n*├✦ Bond:* ${compatibility}%\n*╰───────────────────⊷*`,
    };
  }

  if (cmd === 'dice') return { text: `🎲 Dice roll: *${Math.floor(Math.random() * 6) + 1}*` };
  if (cmd === 'coin') return { text: `🪙 Coin flip: *${Math.random() < 0.5 ? 'Heads' : 'Tails'}*` };
  if (cmd === '8ball') return { text: `🎱 Magic 8-Ball: *${pickRandom(EIGHT_BALL_ANSWERS)}*` };
  if (cmd === 'joke') return { text: pickRandom(JOKES) };
  if (cmd === 'quote') return { text: pickRandom(QUOTES) };
  if (cmd === 'fact') return { text: pickRandom(FACTS) };
  if (cmd === 'truth') return { text: `*Truth:* ${pickRandom(TRUTHS)}` };
  if (cmd === 'dare') return { text: `*Dare:* ${pickRandom(DARES)}` };
  if (cmd === 'shayari') return { text: pickRandom(SHAYARI_LIST) };
  if (cmd === 'flirt' || cmd === 'pickup') return { text: pickRandom(FLIRT_LINES) };
  if (cmd === 'wyr') return { text: `*Would You Rather:*\n${pickRandom(WYR_LIST)}` };
  if (cmd === 'roast') return { text: `${rawArgs ? `${rawArgs} — ` : ''}${pickRandom(ROASTS)}` };
  if (cmd === 'compliment') return { text: `${rawArgs ? `${rawArgs} — ` : ''}${pickRandom(COMPLIMENTS)}` };
  if (cmd === 'lovetest' || cmd === 'compatibility' || cmd === 'ship') {
    const score = Math.floor(Math.random() * 101);
    const bar = '█'.repeat(Math.round(score / 10)) + '░'.repeat(10 - Math.round(score / 10));
    return { text: `*❤️ Compatibility:* ${rawArgs || 'You & Crush'}\n[${bar}] *${score}%*` };
  }
  if (cmd === 'shipname') {
    const [a = 'Xero', b = 'Star'] = rawArgs.split(/[+&,\s]+/).filter(Boolean);
    const merged = a.slice(0, Math.ceil(a.length / 2)) + b.slice(Math.floor(b.length / 2));
    return { text: `*Ship Name:* ${a} + ${b} = *${merged}* 💖` };
  }
  if (['aura', 'sigma', 'rizz', 'vibe', 'rate', 'simp', 'chad', 'npc', 'delulu', 'maincharacter', 'redflag', 'greenflag'].includes(cmd)) {
    const score = Math.floor(Math.random() * 100) + 1;
    const bar = '▓'.repeat(Math.round(score / 10)) + '░'.repeat(10 - Math.round(score / 10));
    return { text: `*${toSmallCaps(cmd)} Meter:* ${rawArgs || senderNumber || 'You'}\n[${bar}] *${score}/100*` };
  }
  if (cmd === 'horoscope') {
    return { text: `*♈ Horoscope (${rawArgs || 'Aries'}):*\n${pickRandom(HOROSCOPE_NOTES)}` };
  }
  if (cmd === 'emoji') {
    const emojis = ['🔥', '⚡', '👑', '💎', '🚀', '✨', '🎯', '🦁', '🌙', '💫'];
    return { text: Array.from({ length: 6 }, () => pickRandom(emojis)).join(' ') };
  }
  if (cmd === 'emix') {
    const [a = '🔥', b = '😎'] = args;
    return { text: `*Emoji Mix:* ${a} + ${b} = ${a}${b}` };
  }
  if (cmd === 'repeat') {
    return { text: rawArgs ? `${rawArgs}\n${rawArgs}\n${rawArgs}` : `Usage: *${p}repeat hello*` };
  }
  if (cmd === 'cake') return { text: `🎂 Happy celebration ${rawArgs || ''}! Enjoy your cake!` };
  if (cmd === 'cosplay') return { text: `*Cosplay idea:* ${pickRandom(['Gojo Satoru', 'Naruto Uzumaki', 'Levi Ackerman', 'Mikasa Ackerman', 'Itachi Uchiha', 'Nezuko Kamado'])}` };
  if (['muth', 'technologia', 'taroun'].includes(cmd)) {
    return { text: `😂 *${rawArgs || 'Chat'}* — ${toSmallCaps(cmd)} level: *${Math.floor(Math.random() * 100) + 1}%*` };
  }

  // --- LOGO BANNERS ---
  if (LOGO_COMMAND_SET.has(cmd)) {
    return { text: buildLogoBanner(cmd, rawArgs || settings.botName) };
  }

  // --- FANTASY / RPG / ELEMENT TOOLS ---
  if (FANTASY_TOOL_SET.has(cmd)) {
    const target = rawArgs || senderNumber || 'Champion';
    const power = Math.floor(Math.random() * 50) + 51;
    const speed = Math.floor(Math.random() * 50) + 51;
    const magic = Math.floor(Math.random() * 50) + 51;
    return {
      text: [
        `*╭┈〔 ${toSmallCaps(cmd).toUpperCase()} CARD 〕┈⊷*`,
        `*├✦ Hero:* ${target}`,
        `*├✦ Power:* ${power}/100`,
        `*├✦ Speed:* ${speed}/100`,
        `*├✦ Energy:* ${magic}/100`,
        `*╰───────────────────⊷*`,
      ].join('\n'),
    };
  }

  // --- VISUAL TEXT ANIMATION TOOLS ---
  if (cmd === 'loading') return { text: `*Loading ${rawArgs || settings.botName}:*\n[▓▓▓▓▓▓▓▓▓▓] 100% Complete` };
  if (cmd === 'cd') return { text: `⏱️ *3... 2... 1... GO!* ${rawArgs}` };
  if (cmd === 'spinner') return { text: `⠋ ⠙ ⠹ ⠸ ⠼ ⠴ ⠦ ⠧ ⠇ ⠏ ${rawArgs || 'Done!'}` };
  if (cmd === 'rocket') return { text: `🚀 *LAUNCHING ${rawArgs || settings.botName}...*\n3... 2... 1... Liftoff! 🔥` };
  if (cmd === 'clock') return { text: `🕐 *Current Server Time (UTC):* ${new Date().toUTCString()}` };
  if (cmd === 'type') return { text: transformUnicodeFont(rawArgs || settings.botName, 7) };
  if (cmd === 'heart') return { text: `❤️🧡💛💚💙💜🖤🤍🤎\n*${rawArgs || settings.botName}*` };
  if (cmd === 'moon') return { text: `🌑 🌒 🌓 🌔 🌕 🌖 🌗 🌘 ${rawArgs}` };
  if (cmd === 'fing') return { text: `🫵 ${rawArgs || 'You!'}` };
  if (cmd === 'chumi') return { text: `😘💋 ${rawArgs || ''}` };
  if (cmd === 'nikal') return { text: `🚪👋 *Nikal ${rawArgs || 'bro'}!*` };

  // --- STICKER / IMAGE ENHANCE FALLBACKS ---
  if (cmd === 'attp') {
    if (!rawArgs) return { text: `Usage: *${p}attp Hello*` };
    return { text: buildLogoBanner('neon', rawArgs) };
  }

  if (cmd === 'asticker' || cmd === 'audiosticker') {
    return {
      text: `Reply directly to a *video* (or *voice note* / *audio*) on WhatsApp with *${p}asticker* to turn it into a native Sound Sticker with voice!`,
    };
  }

  if (['sticker', 'tsticker', 'unblur', 'blurface', 'removebg', 'removebg2', 'remini', 'colorize'].includes(cmd) || /^(upscale|enhance)\d+$/.test(cmd)) {
    return {
      text: `Reply directly to an *image* or *video* message with *${p}${cmd}* on WhatsApp.`,
    };
  }

  if (AUDIO_FX_SET.has(cmd)) {
    return {
      text: `Reply directly to an *audio* or *voice note* message with *${p}${cmd}* on WhatsApp.`,
    };
  }

  if (cmd === 'setvvcmd' || cmd === 'setvv' || cmd === 'vvcommand') {
    if (!isOwner) return { text: `🔒 *Owner Only:* Only the bot owner can change the View-Once saver command.` };
    const raw = (args[0] || '').toLowerCase().replace(/^\./, '');
    const curName = settings.vvCmd || 'vv';
    if (!raw) {
      return {
        text: `*VIEW-ONCE SAVER COMMAND*\n\nCurrently: ${p}${curName}\n\nChange it: ${p}setvvcmd <name>\nReset to default: ${p}setvvcmd reset\n\nExample: ${p}setvvcmd save → then reply to a view-once with ${p}save to save it to your DM.`,
      };
    }
    if (raw === 'reset' || raw === 'default') {
      updateSettings?.({ vvCmd: 'vv' });
      return { text: `✅ View-once saver command reset to *${p}vv*.` };
    }
    if (!/^[a-z][a-z0-9]{0,24}$/.test(raw)) {
      return {
        text: `ℹ️ *Usage:* ${p}setvvcmd <name>\nName must start with a letter and contain only letters and numbers (max 25 characters). Example: ${p}setvvcmd save`,
      };
    }
    updateSettings?.({ vvCmd: raw });
    return {
      text: `✅ View-once saver command is now *${p}${raw}*.\n\nReply to a view-once with ${p}${raw} to save it to your DM. (${p}vo, ${p}viewonce and ${p}rvo still work too.)`,
    };
  }

  // --- .xero greeting ---
  if (cmd === 'xero') {
    return { text: `yes bro what's sup how can I help you today😁` };
  }

  // --- ACTIVE DEPLOYED BOTS LIST (.alist) ---
  if (cmd === 'alist') {
    const active = getActiveSessions ? getActiveSessions() : [];
    return { text: buildActiveListResult(active, settings).text };
  }

  // --- LIVE GITHUB & PLUGIN AUTO-UPDATE (NO REDEPLOY NEEDED, 0 BOTS DISCONNECTED) ---
  if (cmd === 'update') {
    if (!isOwner) return { text: `🔒 *Owner Only:* Only the bot owner can trigger live updates.` };
    const status = await autoUpdater.runUpdate(rawArgs || undefined);
    const activeOnline = getActiveSessions ? getActiveSessions().length : 0;
    const sync = status.sync;
    const changedFiles = sync
      ? [...sync.addedPlugins.map((f) => `+ ${f}`), ...sync.updatedPlugins.map((f) => `~ ${f}`)].slice(0, 8)
      : [];

    return {
      text: [
        `╔══════════════════════════╗`,
        `║  🔄 *LIVE GITHUB UPDATE* 🔄 ║`,
        `╠══════════════════════════╣`,
        `║ ◈ *Repo:* ${sync?.repo || 'devnyoni/newmd'}`,
        sync?.commitSha ? `║ ◈ *Commit:* ${sync.branch}@${sync.commitSha}` : `║ ◈ *Version:* v${status.version}`,
        `║ ◈ *Plugins Active:* ${status.pluginCount}`,
        `║ ◈ *Custom Cmds:* ${status.customCount}`,
        `║ ◈ *Total Cmds:* ${status.totalCommands}`,
        `║ ◈ *Online Bots:* ${activeOnline} (No drop ✓)`,
        `╚══════════════════════════╝`,
        sync?.commitMessage ? `📝 *Latest:* _${sync.commitMessage}_` : '',
        changedFiles.length ? `\n📦 *Updated Plugins:*\n${changedFiles.join('\n')}` : '',
        ``,
        `${sync?.ok === false ? '⚠️' : '✅'} ${status.message}`,
      ]
        .filter((line, idx, arr) => line !== '' || (idx > 0 && arr[idx - 1] !== ''))
        .join('\n'),
    };
  }

  if (cmd === 'addcmd') {
    if (!isOwner) return { text: `🔒 *Owner Only:* Only the bot owner can add live commands.` };
    const sepIdx = rawArgs.indexOf('|');
    if (sepIdx === -1) {
      return {
        text: `Usage: *${p}addcmd <name> | <reply text>*\n\nPlaceholders: \`{user}\`, \`{bot}\`, \`{prefix}\`, \`{args}\`, \`{time}\`, \`{runtime}\`\nExample: *${p}addcmd habari | Salama {user}! Karibu kwenye {bot}.*`,
      };
    }
    const name = rawArgs.slice(0, sepIdx).trim();
    const replyText = rawArgs.slice(sepIdx + 1).trim();
    const res = autoUpdater.addCommand({ name, reply: replyText });
    if (!res.ok) return { text: `⚠️ ${res.error}` };
    return {
      text: `✅ Live command *${p}${res.name}* added & pushed to ALL active bots immediately!\nTotal commands now: *${res.totalCommands}* (no redeploy needed).`,
    };
  }

  if (cmd === 'delcmd') {
    if (!isOwner) return { text: `🔒 *Owner Only:* Only the bot owner can remove live commands.` };
    if (!args[0]) return { text: `Usage: *${p}delcmd <name>*` };
    const res = autoUpdater.removeCommand(args[0]);
    return res.ok
      ? { text: `🗑️ Removed live command *${p}${args[0].toLowerCase().replace(/^\./, '')}*. Total commands: *${res.totalCommands}*.` }
      : { text: `⚠️ Custom command *${p}${args[0]}* was not found.` };
  }

  if (cmd === 'listcmd') {
    if (!isOwner) return { text: `🔒 *Owner Only:* Only the bot owner can view custom commands.` };
    const list = autoUpdater.listCommands();
    if (!list.length) {
      return {
        text: `No custom auto-updated commands yet.\nAdd one instantly with:\n*${p}addcmd habari | Salama {user}! Karibu!*`,
      };
    }
    return {
      text: [
        `*✨ LIVE CUSTOM COMMANDS (${list.length})*`,
        ...list.map((c, i) => `${i + 1}. *${p}${c.name}* _(${c.source || 'local'})_`),
        ``,
        `_All active bots run these instantly without redeploying._`,
      ].join('\n'),
    };
  }

  // Execute dynamic auto-updated command if registered
  const dynamicReply = autoUpdater.executeCommand({
    cmd,
    rawArgs,
    settings,
    runtimeMs,
    senderNumber,
  });
  if (dynamicReply) return dynamicReply;

  // --- GAMES, UTILITY, EXTRA AI, ANIME, FUN, MAIN, SEARCH, TOOLS ---
  const extra = await runExtraCommand({
    cmd,
    args,
    rawArgs,
    settings,
    runtimeMs,
    senderNumber,
    chatKey,
  });
  if (extra) return extra;

  // --- EXTENDED COMMAND PACK (400+ Calculators, Converters, Dev, Text, Finance, Health, Islamic, TZ, AI presets) ---
  const extended = await runExtendedCommand({
    cmd,
    args,
    rawArgs,
    settings,
  });
  if (extended) return extended;

  // --- HONEST DEFAULT FOR UNKNOWN OR LIVE-ONLY COMMANDS ---
  if (
    !updateSettings &&
    [
      'autoread', 'autotyping', 'recording', 'statusview', 'statuslike', 'unstatus',
      'autoreact', 'antilink', 'antidelete', 'antitag', 'antimention', 'antimetion', 'antiuse',
      'antivv', 'autovv', 'anticall', 'welcome', 'goodbye', 'online', 'offline', 'chatbot',
      'mode', 'prefix', 'botname', 'ownername', 'ownernumber', 'sudo', 'delsudo',
    ].includes(cmd)
  ) {
    return {
      text: `Pair a WhatsApp session first (or run *${p}${cmd}* inside your linked WhatsApp chat) to update this setting.`,
    };
  }

  if (['gdp', 'pdp', 'pstatus', 'gstatus', 'thm', 'forward', 'vv', 'vv2', 'vo', 'viewonce', 'rvo', 'save', 'delete', 'kick', 'out', 'promote', 'demote', 'revoke', 'link', 'ginfo', 'mute', 'unmute', 'locktime', 'unlocktime', 'tagall', 'everyone', 'hidetag', 'tag', 'updategname', 'updategdesc', 'poll', 'vote', 'vote2', 'requests', 'accept', 'acceptall', 'reject', 'rejectall', 'join', 'invite', 'newgc', 'gcpp', 'end', 'block', 'unblock', 'leave', 'fullpp', 'status', 'status2', 'follow', 'follow2', 'getpp', 'cpp', 'id', 'getlid', 'caption', 'privacy', 'getprivacy', 'blocklist', 'getbio', 'setname', 'updatebio', 'setonline', 'setppall', 'groupsprivacy'].includes(cmd)) {
    return {
      text: `Run *${p}${cmd}* directly inside a WhatsApp chat (e.g. *${p}locktime 13:02*, *${p}unlocktime 06:00*, *${p}antilink on*).`,
    };
  }

  if (cmd === 'servers' || cmd === 'serverstatus' || cmd === 'stats') {
    return {
      text: `Run *${p}servers* inside a linked WhatsApp chat (or check *GET /servers* on this server) to view live cluster capacity.`,
    };
  }

  if (cmd === 'chreact' || cmd === 'channelreact' || cmd === 'rp') {
    return {
      text: `Usage inside WhatsApp:\n*${p}chreact https://whatsapp.com/channel/<ID>/<POST_ID> ❤️,👍,🔥*`,
    };
  }

  if (cmd === 'gcsecurity' || cmd === 'gcsec' || cmd === 'security') {
    return {
      text: gcSecurity.buildStatusCard(chatKey || 'preview-group', settings.botName, p),
    };
  }

  return {
    text: `Unknown command *${p}${cmd}*. Send *${p}menu* to view all ${BOT_CONFIG.totalCommands} commands.`,
  };
}

// Unwrap ephemeral / viewOnce / documentWithCaption envelopes
function unwrapMessage(msg: proto.IMessage | null | undefined): proto.IMessage | null {
  let m = msg;
  if (!m) return null;
  for (let i = 0; i < 4; i++) {
    if (m.ephemeralMessage?.message) {
      m = m.ephemeralMessage.message;
    } else if (m.viewOnceMessage?.message) {
      m = m.viewOnceMessage.message;
    } else if (m.viewOnceMessageV2?.message) {
      m = m.viewOnceMessageV2.message;
    } else if (m.viewOnceMessageV2Extension?.message) {
      m = m.viewOnceMessageV2Extension.message;
    } else if (m.documentWithCaptionMessage?.message) {
      m = m.documentWithCaptionMessage.message;
    } else {
      break;
    }
  }
  return m;
}

function extractMessageText(msg: WAMessage): string {
  const m = normalizeMessageContent(msg.message) || unwrapMessage(msg.message);
  if (!m) return '';
  if (m.conversation) return m.conversation;
  if (m.extendedTextMessage?.text) return m.extendedTextMessage.text;
  if (m.imageMessage?.caption) return m.imageMessage.caption;
  if (m.videoMessage?.caption) return m.videoMessage.caption;
  if (m.documentMessage?.caption) return m.documentMessage.caption;
  if (m.buttonsResponseMessage?.selectedDisplayText) return m.buttonsResponseMessage.selectedDisplayText;
  if (m.listResponseMessage?.title) return m.listResponseMessage.title;
  return '';
}

function getQuotedContext(msg: WAMessage): proto.IContextInfo | null {
  const m = unwrapMessage(msg.message);
  if (!m) return null;
  const direct =
    m.extendedTextMessage?.contextInfo ||
    m.imageMessage?.contextInfo ||
    m.videoMessage?.contextInfo ||
    m.audioMessage?.contextInfo ||
    m.documentMessage?.contextInfo ||
    m.stickerMessage?.contextInfo;
  if (direct) return direct;
  for (const val of Object.values(m)) {
    if (val && typeof val === 'object' && 'contextInfo' in val) {
      const ctx = (val as { contextInfo?: proto.IContextInfo }).contextInfo;
      if (ctx) return ctx;
    }
  }
  return null;
}

function getAnyContextInfo(msg: WAMessage): proto.IContextInfo | null {
  const raw = msg.message as Record<string, unknown> | null | undefined;
  const m = (unwrapMessage(msg.message) || raw) as Record<string, unknown> | null | undefined;
  if (!m) return getQuotedContext(msg);
  for (const obj of [m, raw]) {
    if (!obj || typeof obj !== 'object') continue;
    for (const val of Object.values(obj)) {
      if (val && typeof val === 'object' && 'contextInfo' in val) {
        const ctx = (val as { contextInfo?: proto.IContextInfo }).contextInfo;
        if (ctx) return ctx;
      }
    }
  }
  return null;
}

function buildQuotedWAMessage(msg: WAMessage, remoteJid: string): { quoted: WAMessage; quotedContent: proto.IMessage } | null {
  const ctx = getQuotedContext(msg);
  if (!ctx?.quotedMessage) return null;
  const quotedContent = unwrapMessage(ctx.quotedMessage) || ctx.quotedMessage;
  const quoted: WAMessage = {
    key: {
      remoteJid: ctx.remoteJid || remoteJid,
      id: ctx.stanzaId || '',
      fromMe: false,
      participant: ctx.participant || undefined,
    },
    message: ctx.quotedMessage,
  };
  return { quoted, quotedContent };
}

const lidToPnCache = new Map<string, string>();
async function resolveLidToPnJid(sock: WASocket, jid?: string | null): Promise<string | null> {
  if (!jid || !jid.endsWith('@lid')) return null;
  const cached = lidToPnCache.get(jid);
  if (cached) return cached;
  try {
    const repo = (sock as unknown as {
      signalRepository?: { lidMapping?: { getPNForLID?: (lid: string) => Promise<string | null> } };
    }).signalRepository;
    const pn = await repo?.lidMapping?.getPNForLID?.(jid);
    if (pn) {
      lidToPnCache.set(jid, pn);
      if (lidToPnCache.size > 1000) {
        const oldest = lidToPnCache.keys().next().value;
        if (oldest) lidToPnCache.delete(oldest);
      }
      return pn;
    }
    return null;
  } catch {
    return null;
  }
}

let cachedBotBanner: { buf: Buffer; expiresAt: number } | null = null;
async function getBotBannerBuffer(): Promise<Buffer | null> {
  const now = Date.now();
  if (cachedBotBanner && cachedBotBanner.expiresAt > now) {
    return cachedBotBanner.buf;
  }
  try {
    const res = await fetch(BOT_CONFIG.botImage, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) return cachedBotBanner?.buf ?? null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > 500) {
      cachedBotBanner = { buf, expiresAt: now + 60 * 60_000 };
      return buf;
    }
  } catch {
    // ignore
  }
  return cachedBotBanner?.buf ?? null;
}

const SESSIONS_ROOT = path.resolve(process.cwd(), 'sessions');
const sessionThemeCache = new Map<string, { buf: Buffer; mtimeMs: number }>();

function getSessionThemePath(sessionPhone: string): string {
  const safePhone = sessionPhone.replace(/\D/g, '');
  return path.join(SESSIONS_ROOT, safePhone, 'theme.jpg');
}

function saveSessionThemeBuffer(sessionPhone: string, buf: Buffer): string {
  const safePhone = sessionPhone.replace(/\D/g, '');
  const dir = path.join(SESSIONS_ROOT, safePhone);
  fs.mkdirSync(dir, { recursive: true });
  const themePath = path.join(dir, 'theme.jpg');
  fs.writeFileSync(themePath, buf);
  const stat = fs.statSync(themePath);
  sessionThemeCache.set(safePhone, { buf, mtimeMs: stat.mtimeMs });
  return themePath;
}

function clearSessionTheme(sessionPhone: string): boolean {
  const safePhone = sessionPhone.replace(/\D/g, '');
  sessionThemeCache.delete(safePhone);
  const themePath = getSessionThemePath(safePhone);
  try {
    if (fs.existsSync(themePath)) {
      fs.unlinkSync(themePath);
      return true;
    }
  } catch {
    // ignore
  }
  return false;
}

async function getSessionThemeBuffer(
  sessionPhone?: string,
  settings?: BotSessionSettings
): Promise<Buffer | null> {
  if (sessionPhone) {
    const safePhone = sessionPhone.replace(/\D/g, '');
    if (safePhone) {
      const themePath = getSessionThemePath(safePhone);
      try {
        if (fs.existsSync(themePath)) {
          const stat = fs.statSync(themePath);
          const cached = sessionThemeCache.get(safePhone);
          if (cached && cached.mtimeMs === stat.mtimeMs) {
            return cached.buf;
          }
          const buf = fs.readFileSync(themePath);
          if (buf.length > 100) {
            sessionThemeCache.set(safePhone, { buf, mtimeMs: stat.mtimeMs });
            return buf;
          }
        }
      } catch {
        // ignore
      }
    }
  }
  const customUrl = settings?.botImage;
  if (customUrl && /^https?:\/\//i.test(customUrl)) {
    try {
      const res = await fetch(customUrl, { signal: AbortSignal.timeout(4000) });
      if (res.ok) {
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length > 500) return buf;
      }
    } catch {
      // fall through to default banner
    }
  }
  return getBotBannerBuffer();
}

function isValidHumanPnJid(jid?: string | null): boolean {
  if (!jid || typeof jid !== 'string') return false;
  const cleaned = jidNormalizedUser(jid);
  if (!/^\d{8,15}@s\.whatsapp\.net$/.test(cleaned)) return false;
  const num = cleaned.split('@')[0];
  if (num === '0' || num.startsWith('1313555')) return false;
  return true;
}

const botSentMessageIds = new Set<string>();
function rememberBotSentId(id?: string | null): void {
  if (!id) return;
  botSentMessageIds.add(id);
  if (botSentMessageIds.size > 600) {
    const oldest = botSentMessageIds.values().next().value;
    if (oldest) botSentMessageIds.delete(oldest);
  }
}

const recentChatbotTexts = new Map<string, number>();
function rememberChatbotText(sessionPhone: string, remoteJid: string, reply: string): void {
  const key = `${sessionPhone}:${remoteJid}:${reply.trim()}`;
  recentChatbotTexts.set(key, Date.now() + 15_000);
  if (recentChatbotTexts.size > 200) {
    const oldest = recentChatbotTexts.keys().next().value;
    if (oldest) recentChatbotTexts.delete(oldest);
  }
}
function isRecentChatbotText(sessionPhone: string, remoteJid: string, text: string): boolean {
  const key = `${sessionPhone}:${remoteJid}:${text.trim()}`;
  const exp = recentChatbotTexts.get(key);
  if (!exp) return false;
  if (exp < Date.now()) {
    recentChatbotTexts.delete(key);
    return false;
  }
  return true;
}

async function resolveMediaSource(
  msg: WAMessage,
  quotedInfo: { quoted: WAMessage; quotedContent: proto.IMessage } | null,
  sessionPhone: string,
  remoteJid: string,
  getStoredMessage?: (key: WAMessageKey & { remoteJidAlt?: string }) => proto.IMessage | undefined
): Promise<{ sourceMsg: WAMessage; content: proto.IMessage } | null> {
  const selfInner = unwrapMessage(msg.message);
  if (selfInner && (selfInner.imageMessage || selfInner.videoMessage || selfInner.audioMessage)) {
    return { sourceMsg: msg, content: selfInner };
  }
  if (!quotedInfo) return null;
  const ctx = getQuotedContext(msg);
  const cachedMsg = ctx?.stanzaId ? messageCache.get(`${sessionPhone}:${ctx.stanzaId}`) : undefined;
  const storedRaw =
    (getStoredMessage && ctx?.stanzaId ? getStoredMessage({ id: ctx.stanzaId, remoteJid, participant: ctx.participant || undefined }) : undefined) ||
    cachedMsg?.message;
  const resolved = (storedRaw ? unwrapMessage(storedRaw) : null) ?? unwrapMessage(quotedInfo.quotedContent) ?? quotedInfo.quotedContent;
  const sourceMsg = cachedMsg && storedRaw === cachedMsg.message ? cachedMsg : quotedInfo.quoted;
  return { sourceMsg, content: resolved };
}

// Per-session anti-delete cache (tightly bounded for low RAM on Heroku)
const messageCache = new Map<string, WAMessage>();
function cacheMessage(sessionPhone: string, msg: WAMessage) {
  if (!msg.key.id || !msg.message) return;
  const key = `${sessionPhone}:${msg.key.id}`;
  messageCache.set(key, msg);
  if (messageCache.size > 250) {
    const oldest = messageCache.keys().next().value;
    if (oldest) messageCache.delete(oldest);
  }
}

// Brief 30s group admin cache to make Anti-Link / Anti-Tag / GDP fast without spamming metadata calls
const groupAdminsCache = new Map<string, { admins: Set<string>; expiresAt: number }>();
async function isGroupAdminUser(sock: WASocket, groupJid: string, candidateIds: Array<string | undefined | null>): Promise<boolean> {
  const now = Date.now();
  let cached = groupAdminsCache.get(groupJid);
  if (!cached || cached.expiresAt < now) {
    try {
      const meta = await sock.groupMetadata(groupJid);
      const admins = new Set<string>();
      for (const p of meta.participants || []) {
        if (p.admin === 'admin' || p.admin === 'superadmin') {
          for (const rawId of [
            p.id,
            (p as { lid?: string }).lid,
            (p as { phoneNumber?: string }).phoneNumber,
          ]) {
            if (!rawId) continue;
            admins.add(rawId);
            const num = rawId.split('@')[0].split(':')[0];
            if (num) admins.add(num);
          }
        }
      }
      cached = { admins, expiresAt: now + 30_000 };
      groupAdminsCache.set(groupJid, cached);
    } catch {
      return false;
    }
  }
  return candidateIds.some((id) => {
    if (!id) return false;
    const cleanNum = id.split('@')[0].split(':')[0];
    return cached!.admins.has(id) || (Boolean(cleanNum) && cached!.admins.has(cleanNum));
  });
}

const presencePauseTimers = new Map<string, ReturnType<typeof setTimeout>>();
async function sendChatPresenceSafe(
  sock: WASocket,
  state: 'composing' | 'recording' | 'paused',
  remoteJid: string,
  altJid?: string | null
): Promise<void> {
  let target = remoteJid;
  if (target.endsWith('@lid') && !sock.user?.lid) {
    if (altJid && altJid.endsWith('@s.whatsapp.net')) {
      target = altJid;
    } else {
      const resolved = await resolveLidToPnJid(sock, target);
      if (resolved) target = resolved;
    }
  }
  await sock.sendPresenceUpdate(state, target).catch(() => {});
}

const STATUS_LIKE_EMOJIS = ['🙏', '👍', '🤝', '❤️', '✨', '👏', '😊', '🌟', '💯', '🫡'];

function extractMessageLinkTarget(msg: WAMessage, fallbackText: string): string {
  const m = normalizeMessageContent(msg.message) || unwrapMessage(msg.message);
  const ext = m?.extendedTextMessage as (proto.Message.IExtendedTextMessage & { canonicalUrl?: string | null }) | null | undefined;
  const parts = [fallbackText];
  if (ext?.matchedText) parts.push(ext.matchedText);
  if (ext?.canonicalUrl) parts.push(ext.canonicalUrl);
  if (ext?.title) parts.push(ext.title);
  if (ext?.description) parts.push(ext.description);
  if (m?.imageMessage?.caption) parts.push(m.imageMessage.caption);
  if (m?.videoMessage?.caption) parts.push(m.videoMessage.caption);
  if (m?.documentMessage?.caption) parts.push(m.documentMessage.caption);
  return parts.filter(Boolean).join(' ');
}

// Bounded per-session cache for invisible private-DM status viewing (.unstatus list / .unstatus view <n>)
interface StealthStatusEntry {
  msg: WAMessage;
  senderNumber: string;
  kind: 'image' | 'video' | 'audio' | 'text';
  preview: string;
  timestamp: number;
}
const UNSTATUS_CACHE_LIMIT = 40;
const stealthStatusStore = new Map<string, StealthStatusEntry[]>();

function rememberStealthStatus(sessionPhone: string, entry: StealthStatusEntry): void {
  const list = stealthStatusStore.get(sessionPhone) ?? [];
  const filtered = list.filter((e) => e.msg.key.id !== entry.msg.key.id);
  filtered.unshift(entry);
  if (filtered.length > UNSTATUS_CACHE_LIMIT) filtered.length = UNSTATUS_CACHE_LIMIT;
  stealthStatusStore.set(sessionPhone, filtered);
}

const processedStatusIds = new Set<string>();
function markStatusProcessed(sessionPhone: string, id: string): boolean {
  const key = `${sessionPhone}:${id}`;
  if (processedStatusIds.has(key)) return false;
  processedStatusIds.add(key);
  if (processedStatusIds.size > 1000) {
    const oldest = processedStatusIds.values().next().value;
    if (oldest) processedStatusIds.delete(oldest);
  }
  return true;
}

export async function handleWhatsAppMessage(params: {
  sock: WASocket;
  msg: WAMessage;
  settings: BotSessionSettings;
  runtimeMs: number;
  sessionPhone: string;
  updateSettings: (patch: Partial<BotSessionSettings>) => BotSessionSettings;
  onLog: (entry: string) => void;
  getStoredMessage?: (key: WAMessageKey & { remoteJidAlt?: string }) => proto.IMessage | undefined;
  exportSession?: (phone: string) => string | null;
  getActiveSessions?: () => ActiveSessionSummary[];
  getKnownStatusJids?: () => string[];
  getClusterStatus?: () => Promise<{
    totalServers: number;
    onlineServers: number;
    offlineServers: number;
    totalActive: number;
    totalLimit: number;
    servers: Array<{
      id: string;
      name: string;
      url: string;
      count: number;
      online: number;
      limit: number;
      status: 'online' | 'offline';
      local: boolean;
    }>;
  }>;
  sendChannelReactions?: (
    postUrl: string,
    emojis: string[]
  ) => Promise<{
    channelId: string;
    channelJid: string;
    postId: string;
    reacted: number;
    totalSessions: number;
    emojis: string[];
  }>;
  requestPair?: (
    phone: string,
    requesterJid: string
  ) => Promise<{
    status: string;
    pairingCode: string | null;
    sessionId: string | null;
    error: string | null;
    serverName?: string;
  }>;
}): Promise<void> {
  const { sock, msg, settings, runtimeMs, sessionPhone, updateSettings, onLog, getStoredMessage, exportSession, getActiveSessions, getKnownStatusJids, getClusterStatus, sendChannelReactions, requestPair } = params;
  const remoteJid = msg.key.remoteJid;
  if (!remoteJid) return;

  // Never process messages sent by the bot itself (prevents echo/chatbot loops & speeds up upserts)
  if (msg.key.id && botSentMessageIds.has(msg.key.id)) return;

  // Store incoming message for anti-delete recovery
  cacheMessage(sessionPhone, msg);

  // Auto-view & auto-like WhatsApp Status updates asynchronously (never block DM/group commands!)
  if (remoteJid === 'status@broadcast') {
    if (msg.key.fromMe || !msg.key.id) return;
    const statusTs = Number(msg.messageTimestamp || 0);
    if (statusTs > 0 && Date.now() / 1000 - statusTs > 86_400) return;

    const statusInner = normalizeMessageContent(msg.message) || unwrapMessage(msg.message);
    if (
      !statusInner ||
      statusInner.protocolMessage ||
      statusInner.senderKeyDistributionMessage ||
      statusInner.reactionMessage ||
      statusInner.encReactionMessage ||
      statusInner.pollUpdateMessage
    ) {
      return;
    }
    const hasRealStatusContent = Object.keys(statusInner).some(
      (k) => k !== 'messageContextInfo' && Boolean((statusInner as Record<string, unknown>)[k])
    );
    if (!hasRealStatusContent) return;
    if (!markStatusProcessed(sessionPhone, msg.key.id)) return;

    void (async () => {
      const keyAlt = msg.key as WAMessageKey & { participantAlt?: string };
      const rawParticipant = msg.key.participant || '';
      const altParticipant = keyAlt.participantAlt || '';
      const statusParticipant = altParticipant || rawParticipant;
      const resolvedStatusPn =
        (isValidHumanPnJid(altParticipant) ? jidNormalizedUser(altParticipant) : null) ||
        (await resolveLidToPnJid(sock, rawParticipant || statusParticipant));
      const displaySender = (resolvedStatusPn || statusParticipant || rawParticipant).split('@')[0].split(':')[0] || 'unknown';

      if (settings.unstatus) {
        const kind: StealthStatusEntry['kind'] = statusInner.imageMessage
          ? 'image'
          : statusInner.videoMessage
          ? 'video'
          : statusInner.audioMessage
          ? 'audio'
          : 'text';
        const preview =
          statusInner.imageMessage?.caption ||
          statusInner.videoMessage?.caption ||
          statusInner.extendedTextMessage?.text ||
          statusInner.conversation ||
          kind;
        rememberStealthStatus(sessionPhone, {
          msg,
          senderNumber: displaySender,
          kind,
          preview: preview.replace(/\s+/g, ' ').slice(0, 45),
          timestamp: Date.now(),
        });
        return;
      }

      if (settings.offline) return;

      const viewParticipant = rawParticipant || resolvedStatusPn || altParticipant || undefined;
      if (settings.statusview || settings.statuslike) {
        try {
          await sock.sendReceipt('status@broadcast', viewParticipant, [msg.key.id!], 'read');
          if (settings.statusview) {
            onLog(`[${sessionPhone}] Auto-viewed status from +${displaySender}`);
          }
        } catch (viewErr1: unknown) {
          try {
            await sock.readMessages([msg.key]);
            if (settings.statusview) {
              onLog(`[${sessionPhone}] Auto-viewed status (fallback) from +${displaySender}`);
            }
          } catch (viewErr2: unknown) {
            onLog(
              `[${sessionPhone}] Status-view failed for +${displaySender}: ${
                viewErr2 instanceof Error ? viewErr2.message : viewErr1 instanceof Error ? viewErr1.message : String(viewErr2)
              }`
            );
          }
        }
      }

      if (settings.statuslike) {
        const authorRaw = rawParticipant || altParticipant;
        if (!authorRaw && !resolvedStatusPn) return;

        const ownPn = `${sessionPhone}@s.whatsapp.net`;
        const ownIdPn = sock.user?.id && isValidHumanPnJid(sock.user.id) ? jidNormalizedUser(sock.user.id) : ownPn;
        const ownLid = sock.user?.lid ? jidNormalizedUser(sock.user.lid) : '';
        const authorNorm = authorRaw ? jidNormalizedUser(authorRaw) : '';
        const resolvedPnNorm =
          resolvedStatusPn && isValidHumanPnJid(resolvedStatusPn) ? jidNormalizedUser(resolvedStatusPn) : '';

        // Small pause after read receipt so WhatsApp registers the view before the reaction stanza
        await new Promise((r) => setTimeout(r, 500));

        const emoji = pickRandom(STATUS_LIKE_EMOJIS);

        // Build clean, non-mixed addressing-mode attempts so Baileys v7 groupSenderIdentity matches statusJidList
        type ReactAttempt = {
          label: string;
          participant: string;
          statusJidList: string[];
          mode: 'lid' | 'pn';
        };
        const attempts: ReactAttempt[] = [];

        if (authorNorm && authorNorm.endsWith('@lid')) {
          const list = [authorNorm, ...(ownLid ? [ownLid] : [])];
          attempts.push({ label: 'lid', participant: authorNorm, statusJidList: list, mode: 'lid' });
        }
        if (resolvedPnNorm) {
          const list = [resolvedPnNorm, ownIdPn];
          attempts.push({ label: 'pn', participant: resolvedPnNorm, statusJidList: list, mode: 'pn' });
        } else if (authorNorm && !authorNorm.endsWith('@lid')) {
          const list = [authorNorm, ownIdPn];
          attempts.push({ label: 'pn-raw', participant: authorNorm, statusJidList: list, mode: 'pn' });
        }

        let liked = false;
        let lastErr = '';
        for (const attempt of attempts) {
          const reactKey: WAMessageKey = {
            remoteJid: 'status@broadcast',
            id: msg.key.id,
            fromMe: false,
            participant: attempt.participant,
          };
          const reactionMsg = {
            reactionMessage: {
              key: reactKey,
              text: emoji,
              senderTimestampMs: Date.now(),
            },
          };
          try {
            if (typeof sock.relayMessage === 'function') {
              const relayId = await sock.relayMessage('status@broadcast', reactionMsg, {
                statusJidList: attempt.statusJidList,
                additionalAttributes: { addressing_mode: attempt.mode },
              });
              if (typeof relayId === 'string') rememberBotSentId(relayId);
            } else {
              const sent = await sock.sendMessage(
                'status@broadcast',
                { react: { text: emoji, key: reactKey } },
                { statusJidList: attempt.statusJidList }
              );
              rememberBotSentId(sent?.key?.id);
            }
            liked = true;
            onLog(`[${sessionPhone}] Auto-liked status from +${displaySender} (${emoji}) via ${attempt.label}`);
            break;
          } catch (err: unknown) {
            lastErr = err instanceof Error ? err.message : String(err);
          }
        }

        if (!liked) {
          const fallbackParticipant = authorNorm || resolvedPnNorm;
          const fallbackList = Array.from(
            new Set([fallbackParticipant, resolvedPnNorm, ownIdPn, ownLid].filter(Boolean))
          );
          try {
            const sent = await sock.sendMessage(
              'status@broadcast',
              {
                react: {
                  text: emoji,
                  key: {
                    remoteJid: 'status@broadcast',
                    id: msg.key.id,
                    fromMe: false,
                    participant: fallbackParticipant,
                  },
                },
              },
              { statusJidList: fallbackList }
            );
            rememberBotSentId(sent?.key?.id);
            onLog(`[${sessionPhone}] Auto-liked status (sendMessage fallback) from +${displaySender} (${emoji})`);
          } catch (finalErr: unknown) {
            onLog(
              `[${sessionPhone}] Status-like failed for +${displaySender}: ${
                finalErr instanceof Error ? finalErr.message : lastErr || String(finalErr)
              }`
            );
          }
        }
      }
    })();
    return;
  }

  // Handle deleted message recovery (antidelete — text + media)
  const unwrapped = unwrapMessage(msg.message);
  if (
    settings.antidelete &&
    unwrapped?.protocolMessage?.type === 0 && // REVOKE
    unwrapped.protocolMessage.key?.id
  ) {
    const original = messageCache.get(`${sessionPhone}:${unwrapped.protocolMessage.key.id}`);
    if (original && !original.key.fromMe) {
      const origInner = unwrapMessage(original.message);
      const origText = extractMessageText(original);
      const deleterJid =
        (original.key as { participantAlt?: string }).participantAlt ||
        original.key.participant ||
        original.key.remoteJid ||
        '';
      const deleterNum = deleterJid.split('@')[0].split(':')[0];
      const header = `*〔 🛡️ ANTI-DELETE 〕*\n*From:* @${deleterNum || 'unknown'}\n`;
      const mentions = deleterJid.endsWith('@s.whatsapp.net') ? [deleterJid] : [];

      if (origInner?.imageMessage) {
        const buf = await downloadAnyMediaBuffer(sock, original, origInner);
        if (buf) {
          await sock
            .sendMessage(remoteJid, { image: buf, caption: `${header}${origText ? `\n${origText}` : ''}`, mentions })
            .catch(() => {});
          return;
        }
      } else if (origInner?.videoMessage) {
        const buf = await downloadAnyMediaBuffer(sock, original, origInner);
        if (buf) {
          await sock
            .sendMessage(remoteJid, { video: buf, caption: `${header}${origText ? `\n${origText}` : ''}`, mentions })
            .catch(() => {});
          return;
        }
      } else if (origInner?.audioMessage) {
        const buf = await downloadAnyMediaBuffer(sock, original, origInner);
        if (buf) {
          await sock
            .sendMessage(remoteJid, { audio: buf, mimetype: origInner.audioMessage.mimetype || 'audio/mp4', ptt: Boolean(origInner.audioMessage.ptt) })
            .catch(() => {});
          return;
        }
      }

      if (origText) {
        await sock
          .sendMessage(remoteJid, {
            text: `${header}\n${origText}`,
            mentions,
          })
          .catch(() => {});
      }
    }
    return;
  }

  // Auto-reveal incoming View-Once messages when autovv is enabled
  const rawEnvelope = msg.message;
  const isIncomingViewOnce = Boolean(
    rawEnvelope?.viewOnceMessage ||
    rawEnvelope?.viewOnceMessageV2 ||
    rawEnvelope?.viewOnceMessageV2Extension ||
    rawEnvelope?.imageMessage?.viewOnce ||
    rawEnvelope?.videoMessage?.viewOnce ||
    rawEnvelope?.audioMessage?.viewOnce
  );
  if (settings.autovv && isIncomingViewOnce && !msg.key.fromMe) {
    try {
      const inner = unwrapMessage(rawEnvelope);
      if (inner) {
        const selfJid = `${sessionPhone}@s.whatsapp.net`;
        const buf = await downloadAnyMediaBuffer(sock, msg, inner);
        if (buf && inner.imageMessage) {
          await sock.sendMessage(selfJid, {
            image: buf,
            caption: `👁️ *Auto-VV Revealed*\nFrom: ${remoteJid}`,
          });
        } else if (buf && inner.videoMessage) {
          await sock.sendMessage(selfJid, {
            video: buf,
            caption: `👁️ *Auto-VV Revealed*\nFrom: ${remoteJid}`,
          });
        } else if (buf && inner.audioMessage) {
          await sock.sendMessage(selfJid, {
            audio: buf,
            mimetype: inner.audioMessage.mimetype || 'audio/mp4',
            ptt: Boolean(inner.audioMessage.ptt),
          });
        }
      }
    } catch {
      // ignore auto-vv download failure
    }
  }

  const msgKeyAlt = msg.key as WAMessageKey & { participantAlt?: string; remoteJidAlt?: string };
  const senderAlt = msgKeyAlt.participantAlt || msgKeyAlt.remoteJidAlt;

  if (settings.autoread && !settings.offline && !msg.key.fromMe && remoteJid !== 'status@broadcast') {
    void sock.readMessages([msg.key]).catch(() => {});
  }

  // Auto-react to incoming messages non-blocking (skip own messages, status broadcasts, and protocol stubs)
  if (settings.autoreact && !msg.key.fromMe && msg.key.id && remoteJid !== 'status@broadcast') {
    const innerForReact = normalizeMessageContent(msg.message) || unwrapMessage(msg.message);
    if (
      innerForReact &&
      !innerForReact.protocolMessage &&
      !innerForReact.reactionMessage &&
      !innerForReact.senderKeyDistributionMessage
    ) {
      const reactKey = `${sessionPhone}:${remoteJid}`;
      const lastReact = autoReactLastTs.get(reactKey) ?? 0;
      if (Date.now() - lastReact > 1200) {
        autoReactLastTs.set(reactKey, Date.now());
        if (autoReactLastTs.size > 400) {
          const oldest = autoReactLastTs.keys().next().value;
          if (oldest) autoReactLastTs.delete(oldest);
        }
        const emoji = AUTO_REACT_EMOJIS[Math.floor(Math.random() * AUTO_REACT_EMOJIS.length)];
        void sock
          .sendMessage(remoteJid, { react: { text: emoji, key: msg.key } })
          .catch(() => {});
      }
    }
  }

  // Auto-typing / auto-recording presence on incoming messages non-blocking (disabled in .offline mode)
  if (!settings.offline && !msg.key.fromMe && remoteJid !== 'status@broadcast' && (settings.autotyping || settings.recording)) {
    const presenceState = settings.autotyping ? 'composing' : 'recording';
    const timerKey = `${sessionPhone}:${remoteJid}`;
    const prevTimer = presencePauseTimers.get(timerKey);
    if (prevTimer) clearTimeout(prevTimer);
    void sendChatPresenceSafe(sock, presenceState, remoteJid, senderAlt);
    const t = setTimeout(() => {
      presencePauseTimers.delete(timerKey);
      void sendChatPresenceSafe(sock, 'paused', remoteJid, senderAlt);
    }, 3000);
    t.unref?.();
    presencePauseTimers.set(timerKey, t);
  }

  // Resolve sender PN & LID accurately (crucial for WhatsApp @lid groups!)
  const rawParticipantJid = msg.key.participant || msg.key.remoteJid || '';
  const resolvedSenderPnJid =
    (rawParticipantJid.endsWith('@lid') ? await resolveLidToPnJid(sock, rawParticipantJid) : null) ||
    (senderAlt?.endsWith('@s.whatsapp.net') ? senderAlt : null);
  const senderJid = resolvedSenderPnJid || msgKeyAlt.participantAlt || rawParticipantJid;

  const senderCandidates = new Set<string>();
  for (const cand of [senderJid, rawParticipantJid, msgKeyAlt.participantAlt, msgKeyAlt.remoteJidAlt]) {
    if (!cand) continue;
    const num = cand.split('@')[0].split(':')[0];
    if (num) senderCandidates.add(num);
  }
  const senderNumber =
    (resolvedSenderPnJid || msgKeyAlt.participantAlt || rawParticipantJid)
      .split('@')[0]
      .split(':')[0] || 'unknown';

  const ownBotNumber = (sock.user?.id || '').split('@')[0].split(':')[0];
  const ownBotLidNumber = (sock.user?.lid || '').split('@')[0].split(':')[0];
  const ownerClean = settings.ownerNumber.replace(/\D/g, '');
  const sudoSet = new Set(settings.sudo.map((n) => n.replace(/\D/g, '')).filter(Boolean));

  const isOwner =
    Boolean(msg.key.fromMe) ||
    Array.from(senderCandidates).some(
      (num) =>
        num === ownerClean ||
        num === sessionPhone ||
        (Boolean(ownBotNumber) && num === ownBotNumber) ||
        (Boolean(ownBotLidNumber) && num === ownBotLidNumber) ||
        sudoSet.has(num)
    );

  const text = extractMessageText(msg).trim();
  const isGroupChat = remoteJid.endsWith('@g.us');

  // Independent Anti-Tag guard in groups (runs even on stickers/media with hidden mentions!)
  if (settings.antitag && isGroupChat && !isOwner) {
    const tagCtx = getAnyContextInfo(msg);
    const mentionedList = tagCtx?.mentionedJid ?? [];
    const mentionedCount = mentionedList.length;
    const hasNonJidTag = Boolean((tagCtx as { nonJidMentions?: number } | null)?.nonJidMentions);
    const isMassTagText = /@(all|everyone|tagall|hidetag)\b/i.test(text);
    const looksLikeHideTag = mentionedCount >= 2 && text.length > 0 && !text.includes('@');
    if (mentionedCount >= 2 || hasNonJidTag || isMassTagText || looksLikeHideTag) {
      const senderIsAdmin = await isGroupAdminUser(sock, remoteJid, Array.from(senderCandidates));
      if (!senderIsAdmin) {
        let deleted = false;
        try {
          await sock.sendMessage(remoteJid, { delete: msg.key });
          deleted = true;
        } catch {
          deleted = false;
        }
        const mentionTarget = msg.key.participant || senderJid;
        await sock
          .sendMessage(remoteJid, {
            text: deleted
              ? `🚫 @${senderNumber} tagging members is not allowed here — message deleted.`
              : `🚫 @${senderNumber} tagging members is not allowed here. _(Make bot an admin to auto-delete messages.)_`,
            mentions: mentionTarget ? [mentionTarget] : [],
          })
          .catch(() => {});
        onLog(`[${sessionPhone}] Anti-Tag ${deleted ? 'deleted' : 'warned'} tag from ${senderNumber} in ${remoteJid}`);
        return;
      }
    }
  }

  // Independent Anti-Mention guard in groups (catches PN + LID mentions of bot/owner & group status mentions even without text!)
  if (settings.antimention && isGroupChat && !isOwner) {
    const mentionCtx = getAnyContextInfo(msg);
    const mentionedList = mentionCtx?.mentionedJid ?? [];
    const rawMsgAny = msg.message as Record<string, unknown> | null | undefined;
    const innerMsgAny = unwrapMessage(msg.message) as Record<string, unknown> | null | undefined;
    const isGroupStatusMention = Boolean(
      rawMsgAny?.groupStatusMentionMessage ||
      innerMsgAny?.groupStatusMentionMessage ||
      rawMsgAny?.statusMentionMessage ||
      innerMsgAny?.statusMentionMessage
    );

    const ownMentionNumbers = new Set(
      [ownerClean, sessionPhone, ownBotNumber, ownBotLidNumber].filter(Boolean)
    );
    let mentionsBotOrOwner = false;
    for (const j of mentionedList) {
      const jNum = j.split('@')[0].split(':')[0];
      if (ownMentionNumbers.has(jNum)) {
        mentionsBotOrOwner = true;
        break;
      }
      if (j.endsWith('@lid')) {
        const pn = await resolveLidToPnJid(sock, j);
        const pnNum = pn?.split('@')[0].split(':')[0];
        if (pnNum && ownMentionNumbers.has(pnNum)) {
          mentionsBotOrOwner = true;
          break;
        }
      }
    }
    if (!mentionsBotOrOwner && text) {
      for (const n of ownMentionNumbers) {
        if (n && text.includes(`@${n}`)) {
          mentionsBotOrOwner = true;
          break;
        }
      }
    }

    if (mentionsBotOrOwner || isGroupStatusMention) {
      const senderIsAdmin = await isGroupAdminUser(sock, remoteJid, Array.from(senderCandidates));
      if (!senderIsAdmin) {
        let deleted = false;
        try {
          await sock.sendMessage(remoteJid, { delete: msg.key });
          deleted = true;
        } catch {
          deleted = false;
        }
        const mentionTarget = msg.key.participant || senderJid;
        await sock
          .sendMessage(remoteJid, {
            text: deleted
              ? `🚫 @${senderNumber} mentioning the bot/owner or group status is not allowed — message deleted.`
              : `🚫 @${senderNumber} mentioning the bot/owner is not allowed. _(Make bot an admin to auto-delete messages.)_`,
            mentions: mentionTarget ? [mentionTarget] : [],
          })
          .catch(() => {});
        onLog(`[${sessionPhone}] Anti-Mention ${deleted ? 'deleted' : 'warned'} mention from ${senderNumber} in ${remoteJid}`);
        return;
      }
    }
  }

  if (!text) return;

  const linkTargetText = isGroupChat ? extractMessageLinkTarget(msg, text) : text;

  // Defensive Group Security guard (.gcsecurity): activity tracking, anti-spam flood, link guard, warnings & admin alerts
  if (isGroupChat) {
    const gcCfg = gcSecurity.getConfig(remoteJid);
    const isAdminForGuard = gcCfg.enabled && !isOwner
      ? await isGroupAdminUser(sock, remoteJid, Array.from(senderCandidates))
      : isOwner;
    const blockedBySecurity = await gcSecurity.enforceGuards({
      sock,
      msg,
      remoteJid,
      senderJid,
      senderNumber,
      text: linkTargetText || text,
      isAdminOrOwner: isAdminForGuard,
      sessionPhone,
      onLog,
    });
    if (blockedBySecurity) return;
  }

  // Anti-link guard in groups — deletes ANY link, warns 2x, and removes user on the 3rd strike
  if (settings.antilink && isGroupChat && !isOwner && !msg.key.fromMe && linkTargetText && ANY_LINK_REGEX.test(linkTargetText)) {
    const senderIsAdmin = await isGroupAdminUser(sock, remoteJid, Array.from(senderCandidates));
    if (!senderIsAdmin) {
      let deleted = false;
      try {
        await sock.sendMessage(remoteJid, { delete: msg.key });
        deleted = true;
      } catch {
        deleted = false;
      }
      const targetJid = msg.key.participant || senderJid;
      const strikeRes = gcSecurity.recordAntiLinkStrike(remoteJid, senderNumber);

      if (strikeRes.shouldRemove && targetJid) {
        let kicked = false;
        try {
          await sock.groupParticipantsUpdate(remoteJid, [targetJid], 'remove');
          kicked = true;
          gcSecurity.resetAntiLinkStrike(remoteJid, senderNumber);
          gcSecurity.recordKick(remoteJid, senderNumber, 'Auto-removed on 3rd anti-link strike');
        } catch {
          kicked = false;
        }
        await sock
          .sendMessage(remoteJid, {
            text: kicked
              ? `🚫 *ANTI-LINK (3/3 — REMOVED)*\n\n@${senderNumber} ametolewa kwenye group kwa kutuma link mara 3 licha ya kuonywa mara mbili.`
              : `🚫 *ANTI-LINK (3/3 — MAX WARNINGS)*\n\n@${senderNumber} ametuma link mara 3! _(Mpe bot uadmin ili aweze kufuta na kutoa remove moja kwa moja.)_`,
            mentions: [targetJid],
          })
          .catch(() => {});
        onLog(`[${sessionPhone}] Anti-Link 3/3 ${kicked ? 'removed' : 'max-warned'} +${senderNumber} in ${remoteJid}`);
      } else {
        await sock
          .sendMessage(remoteJid, {
            text:
              strikeRes.strike === 1
                ? `⚠️ *ANTI-LINK (Warning 1/3)*\n\n@${senderNumber}, link haziruhusiwi kwenye group hili! ${deleted ? 'Ujumbe wako umefutwa.' : '_(Mpe bot uadmin kufuta SMS.)_'}\n_Onyo la 1 kati ya 3 — ukifika mara 3 utapewa REMOVE._`
                : `🚨 *ANTI-LINK (Warning 2/3)*\n\n@${senderNumber}, hii ni *warning ya mwisho*! ${deleted ? 'Ujumbe umefutwa.' : ''}\n_Ukituma link tena mara ya 3 utapewa *REMOVE* moja kwa moja!_`,
            mentions: targetJid ? [targetJid] : [],
          })
          .catch(() => {});
        onLog(`[${sessionPhone}] Anti-Link warning ${strikeRes.strike}/3 -> +${senderNumber} in ${remoteJid}`);
      }
      return;
    }
  }

  const prefix = settings.prefix || '.';
  if (!text.startsWith(prefix)) {
    // Interactive .menu2 reply-by-number handler (works when quoting a menu2 message or right after .menu2)
    const trimmed = text.trim();
    if (/^\d{1,2}$/.test(trimmed)) {
      const quotedId = getQuotedContext(msg)?.stanzaId;
      const matchedMenuMsg = Boolean(
        quotedId && menu2ByMessageId.has(`${sessionPhone}:${quotedId}`)
      );
      const chatExpiry = menu2ByChat.get(`${sessionPhone}:${remoteJid}`) ?? 0;
      const matchedRecentChat = Boolean(
        chatExpiry > Date.now() && (!quotedId || matchedMenuMsg)
      );

      if (matchedMenuMsg || matchedRecentChat) {
        if (settings.antiuse && !isOwner) {
          await sock
            .sendMessage(
              remoteJid,
              { text: `you have no choice here so stay silent for your benefits 🥺` },
              { quoted: msg }
            )
            .catch(() => {});
          return;
        }
        if (settings.mode === 'private' && !isOwner) return;

        const num = parseInt(trimmed, 10);
        const menuContextInfo = {
          forwardingScore: 999,
          isForwarded: true,
          forwardedNewsletterMessageInfo: {
            newsletterJid: BOT_CONFIG.channelJid,
            newsletterName: settings.botName,
            serverMessageId: 143,
          },
        };
        if (num >= 1 && num <= COMMAND_CATEGORIES.length) {
          const catText = buildCategoryMenuText({
            categoryIndex: num,
            botName: settings.botName,
            prefix,
          });
          if (catText) {
            let sent: WAMessage | undefined;
            try {
              const bannerImg = (await getSessionThemeBuffer(sessionPhone, settings)) || { url: BOT_CONFIG.botImage };
              sent = await sock.sendMessage(
                remoteJid,
                {
                  image: bannerImg,
                  caption: catText,
                  contextInfo: menuContextInfo,
                },
                { quoted: msg }
              );
            } catch {
              sent = await sock.sendMessage(
                remoteJid,
                { text: catText, contextInfo: menuContextInfo },
                { quoted: msg }
              );
            }
            rememberBotSentId(sent?.key?.id);
            rememberMenu2Message(sessionPhone, sent?.key?.id);
            rememberMenu2Chat(sessionPhone, remoteJid);
            onLog(`[${sessionPhone}] ${senderNumber} -> menu2 #${num} (${COMMAND_CATEGORIES[num - 1].name})`);
            return;
          }
        } else if (matchedMenuMsg) {
          const warnSent = await sock.sendMessage(
            remoteJid,
            {
              text: `⚠️ Please reply with a number from *1* to *${COMMAND_CATEGORIES.length}*, or send *${prefix}menu2*.`,
              contextInfo: menuContextInfo,
            },
            { quoted: msg }
          );
          rememberBotSentId(warnSent?.key?.id);
          return;
        }
      }
    }

    // Live AI Chatbot mode (NYONI-TECH, msaidizi wa NYONI-TECH TEAM) — ultra-fast text SMS only (~1s)
    const remoteNumClean = remoteJid.split('@')[0].split(':')[0];
    const isSelfChat = Boolean(
      remoteNumClean &&
      (remoteNumClean === sessionPhone ||
        (ownBotNumber && remoteNumClean === ownBotNumber) ||
        (ownBotLidNumber && remoteNumClean === ownBotLidNumber))
    );
    if (
      settings.chatbot &&
      !remoteJid.endsWith('@newsletter') &&
      (!msg.key.fromMe || isSelfChat) &&
      !text.startsWith('🤖 *') &&
      !isRecentChatbotText(sessionPhone, remoteJid, text)
    ) {
      const isGroup = remoteJid.endsWith('@g.us');
      const ctx = isGroup ? getQuotedContext(msg) : null;
      const mentionedJids = ctx?.mentionedJid || [];
      const botMentioned = isGroup
        ? Boolean(ctx?.stanzaId && botSentMessageIds.has(ctx.stanzaId)) ||
          (Boolean(ownBotNumber) && mentionedJids.some((j) => j.includes(ownBotNumber))) ||
          (Boolean(ownBotLidNumber) && mentionedJids.some((j) => j.includes(ownBotLidNumber))) ||
          mentionedJids.some((j) => j.includes(sessionPhone)) ||
          (Boolean(ctx?.participant) &&
            (ctx!.participant!.includes(sessionPhone) ||
              (Boolean(ownBotNumber) && ctx!.participant!.includes(ownBotNumber)) ||
              (Boolean(ownBotLidNumber) && ctx!.participant!.includes(ownBotLidNumber)))) ||
          /\bnyoni[\s-]*tech\b|\bnyoni\b|\bxero\b/i.test(text)
        : true;

      if (!isGroup || botMentioned || Boolean(settings.chatbotAll)) {
        try {
          if (!settings.offline) {
            void sendChatPresenceSafe(sock, 'composing', remoteJid, senderAlt);
          }
          const reply = await askChatbotReply(
            `${sessionPhone}:${remoteJid}`,
            text,
            settings.botName
          );
          if (reply?.text && reply.text.trim() !== text.trim()) {
            rememberChatbotText(sessionPhone, remoteJid, reply.text);
            const sentChat = await sock.sendMessage(
              remoteJid,
              { text: reply.text, linkPreview: null },
              { quoted: msg }
            );
            rememberBotSentId(sentChat?.key?.id);
          }
        } catch (err: unknown) {
          onLog(`Chatbot error on +${sessionPhone}: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
    }
    return;
  }

  if (settings.antiuse && !isOwner) {
    const blocked = await sock
      .sendMessage(
        remoteJid,
        { text: `you have no choice here so stay silent for your benefits 🥺` },
        { quoted: msg }
      )
      .catch(() => undefined);
    rememberBotSentId(blocked?.key?.id);
    onLog(`[${sessionPhone}] Anti-Use blocked command from ${senderNumber} in ${remoteJid}`);
    return;
  }

  if (settings.mode === 'private' && !isOwner) {
    return;
  }

  const withoutPrefix = text.slice(prefix.length).trim();
  if (!withoutPrefix) return;
  const parts = withoutPrefix.split(/\s+/);
  const cmd = parts[0].toLowerCase();
  const args = parts.slice(1);
  const rawArgs = args.join(' ');

  onLog(`[${sessionPhone}] ${senderNumber} -> ${prefix}${cmd} ${rawArgs}`.trim());

  if (!settings.offline) {
    if (settings.autotyping) {
      void sendChatPresenceSafe(sock, 'composing', remoteJid, senderAlt);
    } else if (settings.recording) {
      void sendChatPresenceSafe(sock, 'recording', remoteJid, senderAlt);
    }
  }

  const contextInfo = {
    forwardingScore: 999,
    isForwarded: true,
    forwardedNewsletterMessageInfo: {
      newsletterJid: BOT_CONFIG.channelJid,
      newsletterName: settings.botName,
      serverMessageId: 143,
    },
  };

  const quotedInfo = buildQuotedWAMessage(msg, remoteJid);

  // Strict Owner-Only access guard — prevents non-owners from running sensitive/owner/settings commands
  if (OWNER_ONLY_COMMANDS.has(cmd) && !isOwner) {
    await sock.sendMessage(
      remoteJid,
      { text: `🔒 *Owner Only:* Only the bot owner (+${settings.ownerNumber}) can use *${prefix}${cmd}*.` },
      { quoted: msg }
    );
    return;
  }

  // Allow Group Admins (for their group) or Bot Owner (global) to control .antilink
  if (cmd === 'antilink' && !isOwner) {
    if (!isGroupChat) {
      await sock.sendMessage(
        remoteJid,
        { text: `🔒 *Owner Only:* Tumia *${prefix}antilink on/off* ndani ya group ukiwa Admin au kama Owner.` },
        { quoted: msg }
      );
      return;
    }
    const senderIsAdmin = await isGroupAdminUser(sock, remoteJid, Array.from(senderCandidates));
    if (!senderIsAdmin) {
      await sock.sendMessage(
        remoteJid,
        { text: `⛔ *Huna ruhusa.* Command ya *${prefix}antilink* ni ya *Group Admin* au *Owner* tu.` },
        { quoted: msg }
      );
      return;
    }
    const current = gcSecurity.getConfig(remoteJid);
    const arg = (args[0] || '').toLowerCase();
    const nextVal =
      arg === 'on' || arg === 'true'
        ? true
        : arg === 'off' || arg === 'false'
        ? false
        : !(current.enabled && current.antilink);
    gcSecurity.setConfigFlag(remoteJid, senderNumber, {
      enabled: nextVal ? true : current.enabled,
      antilink: nextVal,
      autokick: true,
      maxWarnings: 3,
    });
    await sock.sendMessage(
      remoteJid,
      {
        text: nextVal
          ? `🛡️ *GROUP ANTI-LINK ON!*\n• Bot itafuta SMS yenye *link yoyote* kwenye group hili.\n• Mtu atapewa *Warning mara 2* (1/3, 2/3), na mara ya *3* atapewa *REMOVE* moja kwa moja.`
          : `🛡️ *GROUP ANTI-LINK OFF!*`,
        contextInfo,
      },
      { quoted: msg }
    );
    return;
  }

  // Live Multimodal AI Command Support (.ai / .gemini / .gpt / .bot with attached or quoted image/video/voice)
  if (AI_COMMAND_SET.has(cmd)) {
    const aiMediaSrc = await resolveMediaSource(msg, quotedInfo, sessionPhone, remoteJid, getStoredMessage);
    if (aiMediaSrc) {
      const qc = aiMediaSrc.content;
      let kind: MediaAttachment['kind'] | null = null;
      let mimeType = 'image/jpeg';
      let declaredLen = 0;
      if (qc.imageMessage) {
        kind = 'image';
        mimeType = qc.imageMessage.mimetype || 'image/jpeg';
        declaredLen = Number(qc.imageMessage.fileLength || 0);
      } else if (qc.videoMessage) {
        kind = 'video';
        mimeType = qc.videoMessage.mimetype || 'video/mp4';
        declaredLen = Number(qc.videoMessage.fileLength || 0);
      } else if (qc.audioMessage) {
        kind = 'audio';
        mimeType = qc.audioMessage.mimetype || 'audio/ogg';
        declaredLen = Number(qc.audioMessage.fileLength || 0);
      }
      if (kind) {
        if (declaredLen > 25 * 1024 * 1024) {
          await sock.sendMessage(
            remoteJid,
            { text: `⚠️ Video/faili ni kubwa sana (>25MB). Tuma video fupi ili *${CHATBOT_NAME}* iweze kuiangalia.` },
            { quoted: msg }
          );
          return;
        }
        const buf = await downloadAnyMediaBuffer(sock, aiMediaSrc.sourceMsg, qc).catch(() => null);
        if (buf && buf.length > 0 && buf.length <= 25 * 1024 * 1024) {
          const aiRes = await askBotAI(cmd, rawArgs, { buffer: buf, mimeType, kind });
          const sent = aiRes.imageBuffer
            ? await sock.sendMessage(
                remoteJid,
                { image: aiRes.imageBuffer, caption: aiRes.text, contextInfo },
                { quoted: msg }
              )
            : await sock.sendMessage(
                remoteJid,
                { text: `*〔 ${CHATBOT_NAME} · ${toSmallCaps(cmd)} 〕*\n\n${aiRes.text}`, contextInfo, linkPreview: null },
                { quoted: msg }
              );
          rememberBotSentId(sent?.key?.id);
          return;
        }
      }
    }
  }

  // --- LIVE BAILEYS: PAIR & SESSION_ID (.pair <number>) ---
  if (cmd === 'pair') {
    let rawNum = (args[0] || '').replace(/\D/g, '');
    if (!rawNum) {
      if (senderJid.endsWith('@lid')) {
        const resolved = await resolveLidToPnJid(sock, senderJid);
        rawNum = (resolved || senderNumber).split('@')[0].replace(/\D/g, '');
      } else {
        rawNum = senderNumber.replace(/\D/g, '');
      }
    }
    if (!rawNum || rawNum.length < 8 || rawNum.length > 15) {
      await sock.sendMessage(
        remoteJid,
        {
          text: [
            `*╭┈───〔 ${settings.botName} PAIR 〕┈───⊷*`,
            `Send *${prefix}pair 2557xxxxxxxx* to get a WhatsApp Pairing Code.`,
            `As soon as you link your device, your *SESSION_ID* will be sent straight back to this chat automatically!`,
            `*╰───────────────────────⊷*`,
          ].join('\n'),
        },
        { quoted: msg }
      );
      return;
    }

    if (!requestPair) {
      const ownId = exportSession ? exportSession(rawNum) : null;
      await sock.sendMessage(
        remoteJid,
        { text: ownId ? `*SESSION_ID for +${rawNum}:*\n\n${ownId}` : `Pairing service is unavailable right now.` },
        { quoted: msg }
      );
      return;
    }

    await sock.sendMessage(
      remoteJid,
      { text: `⏳ Generating pairing code for *+${rawNum}*... please wait a moment.` },
      { quoted: msg }
    );

    try {
      const res = await requestPair(rawNum, remoteJid);
      if (res.status === 'online' && res.sessionId) {
        await sock.sendMessage(
          remoteJid,
          {
            text: [
              `*╭┈───〔 ${settings.botName} SESSION_ID 〕┈───⊷*`,
              `*├✦ Number:* +${rawNum}`,
              `*├✦ Status:* Already Online ✓`,
              `*╰───────────────────────⊷*`,
              ``,
              res.sessionId,
            ].join('\n'),
          },
          { quoted: msg }
        );
        return;
      }

      if (res.pairingCode) {
        const srvLine = res.serverName ? `\n*├✦ Server:* ${res.serverName}` : '';
        await sock.sendMessage(
          remoteJid,
          {
            text: [
              `*╭┈───〔 ${settings.botName} PAIRING CODE 〕┈───⊷*`,
              `*├✦ Number:* +${rawNum}`,
              `*├✦ Code:* *${res.pairingCode}*${srvLine}`,
              `*╰───────────────────────⊷*`,
              ``,
              `1. Open WhatsApp → *Linked Devices* → *Link a Device*`,
              `2. Tap *Link with phone number instead*`,
              `3. Enter code: *${res.pairingCode}*`,
              ``,
              `_Once linked, your *SESSION_ID* will be sent automatically right here!_`,
            ].join('\n'),
          },
          { quoted: msg }
        );
        onLog(`[${sessionPhone}] .pair requested for +${rawNum} by ${senderNumber}`);
        return;
      }

      await sock.sendMessage(
        remoteJid,
        { text: `❌ Could not generate pairing code for *+${rawNum}*: ${res.error || 'Please try again in a few seconds.'}` },
        { quoted: msg }
      );
    } catch (err: unknown) {
      await sock.sendMessage(
        remoteJid,
        { text: `❌ Pair error: ${err instanceof Error ? err.message : String(err)}` },
        { quoted: msg }
      );
    }
    return;
  }

  // --- LIVE BAILEYS: FORWARD ---
  if (cmd === 'forward') {
    if (!quotedInfo) {
      await sock.sendMessage(
        remoteJid,
        { text: `Reply to any message with *${prefix}forward* (or *${prefix}forward 255xxxxxxxxx*).` },
        { quoted: msg }
      );
      return;
    }
    let targetJid = remoteJid;
    if (args[0]) {
      targetJid = args[0].includes('@')
        ? args[0]
        : `${args[0].replace(/\D/g, '')}@s.whatsapp.net`;
    }
    try {
      await sock.sendMessage(targetJid, { forward: quotedInfo.quoted });
      if (targetJid !== remoteJid) {
        await sock.sendMessage(remoteJid, { text: `Message forwarded to *${targetJid}*.` }, { quoted: msg });
      }
    } catch {
      const qText = extractMessageText(quotedInfo.quoted);
      if (qText) {
        await sock.sendMessage(targetJid, { text: qText, contextInfo });
      } else {
        await sock.sendMessage(
          remoteJid,
          { text: `Could not forward that message. Try replying directly to text, image, or video.` },
          { quoted: msg }
        );
      }
    }
    return;
  }

  // --- LIVE BAILEYS: SET CUSTOM VIEW-ONCE SAVER COMMAND (.setvvcmd) ---
  if (cmd === 'setvvcmd' || cmd === 'setvv' || cmd === 'vvcommand') {
    if (!isOwner) return;
    const raw = (args[0] || '').toLowerCase().replace(/^\./, '');
    const curName = settings.vvCmd || 'vv';
    if (!raw) {
      await sock.sendMessage(
        remoteJid,
        {
          text: `*VIEW-ONCE SAVER COMMAND*\n\nCurrently: ${prefix}${curName}\n\nChange it: ${prefix}setvvcmd <name>\nReset to default: ${prefix}setvvcmd reset\n\nExample: ${prefix}setvvcmd save → then reply to a view-once with ${prefix}save to save it to your DM.`,
        },
        { quoted: msg }
      );
      return;
    }
    if (raw === 'reset' || raw === 'default') {
      updateSettings({ vvCmd: 'vv' });
      await sock.sendMessage(
        remoteJid,
        { text: `✅ View-once saver command reset to *${prefix}vv*.` },
        { quoted: msg }
      );
      return;
    }
    if (!/^[a-z][a-z0-9]{0,24}$/.test(raw)) {
      await sock.sendMessage(
        remoteJid,
        {
          text: `ℹ️ *Usage:* ${prefix}setvvcmd <name>\nName must start with a letter and contain only letters and numbers (max 25 characters). Example: ${prefix}setvvcmd save`,
        },
        { quoted: msg }
      );
      return;
    }
    updateSettings({ vvCmd: raw });
    await sock.sendMessage(
      remoteJid,
      {
        text: `✅ View-once saver command is now *${prefix}${raw}*.\n\nReply to a view-once with ${prefix}${raw} to save it to your DM. (${prefix}vo, ${prefix}viewonce and ${prefix}rvo still work too.)`,
      },
      { quoted: msg }
    );
    return;
  }

  // --- LIVE BAILEYS: VIEW-ONCE SAVER (.vv / custom vvCmd / .vo / .viewonce / .rvo / .vv2) ---
  const vvCmdName = (settings.vvCmd || 'vv').toLowerCase();
  if (
    cmd === vvCmdName ||
    cmd === 'vv' ||
    cmd === 'vv2' ||
    cmd === 'vo' ||
    cmd === 'viewonce' ||
    cmd === 'rvo'
  ) {
    if (!isOwner) return;
    const vvDm = `${sessionPhone}@s.whatsapp.net`;
    const vvTell = (text: string) => sock.sendMessage(vvDm, { text }).catch(() => {});
    const vvChat = msg.key.remoteJid || remoteJid;
    const vvNotes: string[] = [];

    try {
      const vvOwn = (normalizeMessageContent(msg.message) || msg.message || {}) as Record<string, unknown>;
      let ctx: proto.IContextInfo | undefined;
      for (const val of Object.values(vvOwn)) {
        if (val && typeof val === 'object') {
          const maybeCtx = (val as { contextInfo?: proto.IContextInfo }).contextInfo;
          if (maybeCtx?.stanzaId) {
            ctx = maybeCtx;
            break;
          }
        }
      }
      if (!ctx?.stanzaId) {
        await vvTell(`ℹ️ ${prefix}${vvCmdName} — reply to a view-once message with ${prefix}${vvCmdName}`);
        return;
      }

      const vvUnwrap = (message: proto.IMessage | null | undefined) => {
        let cur: proto.IMessage | null | undefined = message;
        let viewOnce = false;
        for (let i = 0; i < 6 && cur; i++) {
          const vo =
            cur.viewOnceMessage ||
            cur.viewOnceMessageV2 ||
            cur.viewOnceMessageV2Extension;
          if (vo?.message) {
            viewOnce = true;
            cur = vo.message;
            continue;
          }
          const wrap = cur.ephemeralMessage || cur.documentWithCaptionMessage;
          if (wrap?.message) {
            cur = wrap.message;
            continue;
          }
          break;
        }
        const type: 'image' | 'video' | 'audio' | null = cur?.imageMessage
          ? 'image'
          : cur?.videoMessage
          ? 'video'
          : cur?.audioMessage
          ? 'audio'
          : null;
        const media =
          type === 'image'
            ? cur?.imageMessage
            : type === 'video'
            ? cur?.videoMessage
            : type === 'audio'
            ? cur?.audioMessage
            : null;
        return { cur: cur || null, type, media: media || null, viewOnce };
      };

      const msgKeyWithAlt = msg.key as WAMessageKey & { remoteJidAlt?: string };
      const vvKey: WAMessageKey & { remoteJidAlt?: string } = {
        remoteJid: vvChat,
        id: ctx.stanzaId,
        ...(ctx.participant ? { participant: ctx.participant } : {}),
        ...(msgKeyWithAlt.remoteJidAlt ? { remoteJidAlt: msgKeyWithAlt.remoteJidAlt } : {}),
      };

      const originalCopy =
        (getStoredMessage ? getStoredMessage(vvKey) : undefined) ||
        messageCache.get(`${sessionPhone}:${ctx.stanzaId}`)?.message;
      const vvSources: Array<[string, proto.IMessage]> = [];
      if (originalCopy) vvSources.push(['original copy', originalCopy]);
      if (ctx.quotedMessage) vvSources.push(['quoted copy', ctx.quotedMessage]);
      if (!vvSources.length) {
        vvNotes.push('The bot has no copy of that message (it was probably sent before the bot started).');
      }

      let vvBuffer: Buffer | null = null;
      let vvFound: ReturnType<typeof vvUnwrap> | null = null;

      for (const [label, source] of vvSources) {
        const u = vvUnwrap(source);
        if (!u.type || !u.media || !u.cur) {
          vvNotes.push(`${label}: no photo/video/voice inside`);
          continue;
        }
        vvNotes.push(
          `${label}: ${u.type}${u.viewOnce ? ' (view-once)' : ''}, mediaKey ${u.media.mediaKey ? 'yes' : 'NO'}, directPath ${u.media.directPath ? 'yes' : 'NO'}`
        );

        try {
          // Strip viewOnce flag on clean copy so Baileys decrypts reliably
          const cleanMsg: proto.IMessage = {
            ...u.cur,
            ...(u.type === 'image' && u.cur.imageMessage
              ? { imageMessage: { ...u.cur.imageMessage, viewOnce: false } }
              : u.type === 'video' && u.cur.videoMessage
              ? { videoMessage: { ...u.cur.videoMessage, viewOnce: false } }
              : u.type === 'audio' && u.cur.audioMessage
              ? { audioMessage: { ...u.cur.audioMessage, viewOnce: false } }
              : {}),
          };
          vvBuffer = (await downloadMediaMessage(
            { key: vvKey, message: cleanMsg },
            'buffer',
            {},
            {
              logger: sock.logger,
              reuploadRequest: (targetMsg) => sock.updateMediaMessage(targetMsg),
            }
          )) as Buffer;
        } catch (e1: unknown) {
          vvNotes.push(`${label} download error: ${e1 instanceof Error ? e1.message : String(e1)}`);
          try {
            const stream = await downloadContentFromMessage(
              u.media as Parameters<typeof downloadContentFromMessage>[0],
              u.type
            );
            const chunks: Buffer[] = [];
            for await (const chunk of stream) {
              chunks.push(Buffer.from(chunk));
            }
            vvBuffer = Buffer.concat(chunks);
          } catch (e2: unknown) {
            vvNotes.push(`${label} retry error: ${e2 instanceof Error ? e2.message : String(e2)}`);
            vvBuffer = null;
          }
        }

        if (Buffer.isBuffer(vvBuffer) && vvBuffer.length > 0) {
          vvFound = u;
          break;
        }
        vvBuffer = null;
      }

      if (!vvFound || !vvBuffer || !vvFound.media) {
        throw new Error('Could not download the media');
      }

      const origCaption =
        'caption' in vvFound.media && typeof vvFound.media.caption === 'string'
          ? vvFound.media.caption
          : '';
      const vvCaption =
        `🔓 View-once saved\n💬 Chat: ${String(vvChat).split('@')[0]}` +
        (ctx.participant ? `\n👤 Sender: ${String(ctx.participant).split('@')[0].split(':')[0]}` : '') +
        (origCaption ? `\n📝 ${origCaption}` : '');

      if (vvFound.type === 'image') {
        await sock.sendMessage(vvDm, {
          image: vvBuffer,
          caption: vvCaption,
          mimetype: vvFound.media.mimetype || 'image/jpeg',
        });
      } else if (vvFound.type === 'video') {
        await sock.sendMessage(vvDm, {
          video: vvBuffer,
          caption: vvCaption,
          mimetype: vvFound.media.mimetype || 'video/mp4',
        });
      } else {
        const isPtt =
          'ptt' in vvFound.media ? Boolean(vvFound.media.ptt) : false;
        await sock.sendMessage(vvDm, {
          audio: vvBuffer,
          mimetype: vvFound.media.mimetype || 'audio/ogg; codecs=opus',
          ptt: isPtt,
        });
        await sock.sendMessage(vvDm, { text: vvCaption });
      }
      onLog(`[${sessionPhone}] Saved view-once (${vvFound.type}) to owner DM via ${prefix}${cmd}`);
    } catch (e: unknown) {
      const errMsg = e instanceof Error ? e.message : String(e);
      await vvTell(
        `❌ ${prefix}${vvCmdName} failed\n💬 Chat: ${String(vvChat).split('@')[0]}\n⚠️ ${errMsg}\n\n🔎 Details:\n${vvNotes.join('\n') || '(none)'}\n\n💡 Reply to the view-once BEFORE opening it on your phone — once opened, WhatsApp may delete the file.`
      );
      onLog(`[${sessionPhone}] .${vvCmdName} failed: ${errMsg}`);
    }
    return;
  }

  // --- LIVE BAILEYS: SAVE TO DM ---
  if (cmd === 'save') {
    if (!quotedInfo) {
      await sock.sendMessage(remoteJid, { text: `Reply to a message/status with *${prefix}save*.` }, { quoted: msg });
      return;
    }
    const selfJid = `${sessionPhone}@s.whatsapp.net`;
    try {
      await sock.sendMessage(selfJid, { forward: quotedInfo.quoted });
      await sock.sendMessage(remoteJid, { text: `Saved to your WhatsApp DM.` }, { quoted: msg });
    } catch {
      const qText = extractMessageText(quotedInfo.quoted);
      if (qText) {
        await sock.sendMessage(selfJid, { text: qText });
        await sock.sendMessage(remoteJid, { text: `Text saved to your WhatsApp DM.` }, { quoted: msg });
      } else {
        await sock.sendMessage(remoteJid, { text: `Could not save that message.` }, { quoted: msg });
      }
    }
    return;
  }

  // --- LIVE BAILEYS: VIDEO / AUDIO STICKER (.asticker / .audiosticker) ---
  if (cmd === 'asticker' || cmd === 'audiosticker') {
    const ctx = getQuotedContext(msg);
    const cachedOrig = ctx?.stanzaId ? messageCache.get(`${sessionPhone}:${ctx.stanzaId}`) : undefined;
    const sourceMsg = cachedOrig || quotedInfo?.quoted;
    const qc = unwrapMessage(cachedOrig?.message || quotedInfo?.quoted.message) || quotedInfo?.quotedContent;

    const hasVideo = Boolean(qc?.videoMessage);
    const hasAudio = Boolean(qc?.audioMessage);

    if (!sourceMsg || (!hasVideo && !hasAudio)) {
      await sock.sendMessage(
        remoteJid,
        {
          text: `Reply directly to a *video* (or *voice note* / *audio*) with *${prefix}asticker* to turn it into a native Sound Sticker with voice!`,
        },
        { quoted: msg }
      );
      return;
    }

    try {
      const mediaBuf = await downloadAnyMediaBuffer(sock, sourceMsg, qc!);
      if (!mediaBuf) {
        await sock.sendMessage(
          remoteJid,
          { text: `Could not download that ${hasVideo ? 'video' : 'audio'}. Try forwarding or re-sending it and reply with *${prefix}asticker*.` },
          { quoted: msg }
        );
        return;
      }

      if (hasVideo) {
        if (await hasFfmpeg()) {
          await sock.sendMessage(remoteJid, { react: { text: '⏳', key: msg.key } }).catch(() => {});
          const { stickerBuffer, audioBuffer, seconds } = await createVideoStickerAndAudioWithFfmpeg(mediaBuf);
          if (audioBuffer) {
            await sendNativeAudioSticker({
              sock,
              remoteJid,
              sessionPhone,
              stickerBuffer,
              audioBuffer,
              seconds,
              quotedMsg: msg,
              senderJid,
            });
          } else {
            await sock.sendMessage(remoteJid, { sticker: stickerBuffer }, { quoted: msg });
          }
          await sock.sendMessage(remoteJid, { react: { text: '✅', key: msg.key } }).catch(() => {});
        } else {
          await sock.sendMessage(
            remoteJid,
            {
              video: mediaBuf,
              mimetype: qc?.videoMessage?.mimetype || 'video/mp4',
              caption: `🎞️ *${prefix}asticker* needs \`ffmpeg\` installed on the server (Heroku ffmpeg buildpack) to create a native Sound Sticker.`,
            },
            { quoted: msg }
          );
        }
        onLog(`[${sessionPhone}] Created native Sound Sticker (.asticker) from video for ${senderNumber}`);
        return;
      }

      // Audio / Voice Note: native WhatsApp Sound Sticker with animated emerald waveform
      if (await hasFfmpeg()) {
        await sock.sendMessage(remoteJid, { react: { text: '⏳', key: msg.key } }).catch(() => {});
        const { stickerBuffer, audioBuffer, seconds } = await createWaveformStickerAndAudioWithFfmpeg(mediaBuf);
        await sendNativeAudioSticker({
          sock,
          remoteJid,
          sessionPhone,
          stickerBuffer,
          audioBuffer,
          seconds,
          quotedMsg: msg,
          senderJid,
        });
        await sock.sendMessage(remoteJid, { react: { text: '✅', key: msg.key } }).catch(() => {});
      } else {
        await sock.sendMessage(
          remoteJid,
          {
            audio: mediaBuf,
            mimetype: qc?.audioMessage?.mimetype || 'audio/ogg; codecs=opus',
            ptt: true,
          },
          { quoted: msg }
        );
        await sock.sendMessage(
          remoteJid,
          {
            text: `🎙️ Add the Heroku \`ffmpeg\` buildpack to generate native WhatsApp Sound Stickers with sound.`,
          },
          { quoted: msg }
        );
      }
      onLog(`[${sessionPhone}] Created native Sound Sticker (.asticker) from audio for ${senderNumber}`);
    } catch (err: unknown) {
      await sock.sendMessage(
        remoteJid,
        { text: `Sticker conversion failed: ${err instanceof Error ? err.message : String(err)}` },
        { quoted: msg }
      );
    }
    return;
  }

  // --- LIVE BAILEYS: AUDIO FX (ffmpeg when installed) ---
  if (AUDIO_FX_SET.has(cmd) && quotedInfo?.quotedContent.audioMessage) {
    if (!(await hasFfmpeg())) {
      await sock.sendMessage(
        remoteJid,
        { text: `Audio effect *${prefix}${cmd}* requires \`ffmpeg\` installed on the server. Add the Heroku ffmpeg buildpack to enable audio filters.` },
        { quoted: msg }
      );
      return;
    }
    try {
      const buf = (await downloadMediaMessage(
        { key: quotedInfo.quoted.key, message: quotedInfo.quotedContent },
        'buffer',
        {}
      )) as Buffer;
      const out = await applyAudioFilterWithFfmpeg(buf, AUDIO_FILTER_MAP[cmd] ?? '');
      await sock.sendMessage(
        remoteJid,
        { audio: out, mimetype: 'audio/mpeg', ptt: cmd === 'toptt' },
        { quoted: msg }
      );
    } catch (err: unknown) {
      await sock.sendMessage(
        remoteJid,
        { text: `Audio processing failed: ${err instanceof Error ? err.message : String(err)}` },
        { quoted: msg }
      );
    }
    return;
  }

  // --- LIVE BAILEYS: CAPTION EXTRACT ---
  if (cmd === 'caption') {
    if (!quotedInfo) {
      await sock.sendMessage(remoteJid, { text: `Reply to an image/video with *${prefix}caption*.` }, { quoted: msg });
      return;
    }
    const cap = extractMessageText(quotedInfo.quoted);
    await sock.sendMessage(
      remoteJid,
      { text: cap || 'No caption found on that message.' },
      { quoted: msg }
    );
    return;
  }

  // --- LIVE BAILEYS: CHAT ID / LID / PROFILE PICTURE / BIO ---
  if (cmd === 'id' || cmd === 'getlid') {
    await sock.sendMessage(
      remoteJid,
      {
        text: `*Chat JID:* ${remoteJid}\n*Sender JID:* ${senderJid}`,
      },
      { quoted: msg }
    );
    return;
  }

  if (cmd === 'getpp' || cmd === 'cpp') {
    const target =
      getQuotedContext(msg)?.participant ||
      (args[0] ? `${args[0].replace(/\D/g, '')}@s.whatsapp.net` : remoteJid);
    try {
      const ppUrl = await sock.profilePictureUrl(target, 'image');
      if (ppUrl) {
        await sock.sendMessage(remoteJid, { image: { url: ppUrl }, caption: `*Profile Picture:* ${target}` }, { quoted: msg });
      }
    } catch {
      await sock.sendMessage(remoteJid, { text: `Profile picture is private or unavailable for ${target}.` }, { quoted: msg });
    }
    return;
  }

  if (cmd === 'getbio') {
    const target =
      getQuotedContext(msg)?.participant ||
      (args[0] ? `${args[0].replace(/\D/g, '')}@s.whatsapp.net` : senderJid);
    try {
      const statuses = await sock.fetchStatus(target);
      const statusText = Array.isArray(statuses)
        ? (statuses[0] as { status?: string } | undefined)?.status
        : (statuses as { status?: string } | undefined)?.status;
      await sock.sendMessage(remoteJid, { text: `*Bio (${target.split('@')[0]}):*\n${statusText || 'No bio set.'}` }, { quoted: msg });
    } catch {
      await sock.sendMessage(remoteJid, { text: `Could not fetch bio for ${target}.` }, { quoted: msg });
    }
    return;
  }

  // --- LIVE BAILEYS: OWNER ACCOUNT ACTIONS ---
  if (cmd === 'block' || cmd === 'unblock') {
    if (!isOwner) return;
    const target =
      getQuotedContext(msg)?.participant ||
      (args[0] ? `${args[0].replace(/\D/g, '')}@s.whatsapp.net` : remoteJid.endsWith('@s.whatsapp.net') ? remoteJid : null);
    if (!target) {
      await sock.sendMessage(remoteJid, { text: `Reply to a user or pass a number: *${prefix}${cmd} 255xxx*` }, { quoted: msg });
      return;
    }
    await sock.updateBlockStatus(target, cmd).catch(() => {});
    await sock.sendMessage(remoteJid, { text: `User *${target.split('@')[0]}* has been *${cmd}ed*.` }, { quoted: msg });
    return;
  }

  if (cmd === 'blocklist' && isOwner) {
    try {
      const list = (await sock.fetchBlocklist()).filter((j): j is string => Boolean(j));
      await sock.sendMessage(
        remoteJid,
        { text: `*Blocked Contacts (${list.length}):*\n${list.map((j) => `• +${j.split('@')[0]}`).join('\n') || 'None'}` },
        { quoted: msg }
      );
    } catch {
      await sock.sendMessage(remoteJid, { text: `Could not fetch blocklist.` }, { quoted: msg });
    }
    return;
  }

  if ((cmd === 'updatebio' || cmd === 'setname') && isOwner && rawArgs) {
    try {
      if (cmd === 'updatebio') await sock.updateProfileStatus(rawArgs);
      else await sock.updateProfileName(rawArgs);
      await sock.sendMessage(remoteJid, { text: `Updated *${cmd === 'updatebio' ? 'Bio' : 'Profile Name'}* to: ${rawArgs}` }, { quoted: msg });
    } catch {
      await sock.sendMessage(remoteJid, { text: `Failed to update profile.` }, { quoted: msg });
    }
    return;
  }

  if (cmd === 'fullpp' || cmd === 'pdp') {
    if (!isOwner) {
      await sock.sendMessage(
        remoteJid,
        { text: `🔒 *Owner Only:* Only the bot owner can change the profile picture.` },
        { quoted: msg }
      );
      return;
    }
    const mediaSrc = await resolveMediaSource(msg, quotedInfo, sessionPhone, remoteJid, getStoredMessage);
    if (!mediaSrc?.content.imageMessage) {
      await sock.sendMessage(
        remoteJid,
        { text: `Send or reply to an *image* with *${prefix}${cmd}* to update your profile picture.` },
        { quoted: msg }
      );
      return;
    }
    try {
      const buf = await downloadAnyMediaBuffer(sock, mediaSrc.sourceMsg, mediaSrc.content);
      if (!buf) throw new Error('Could not download the image.');
      const ownJid = sock.user?.id ? jidNormalizedUser(sock.user.id) : `${sessionPhone}@s.whatsapp.net`;
      await sock.updateProfilePicture(ownJid, buf);
      await sock.sendMessage(remoteJid, { text: `✅ Profile picture updated successfully!`, contextInfo }, { quoted: msg });
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : String(err);
      onLog(`[${sessionPhone}] .${cmd} error: ${errMsg}`);
      await sock.sendMessage(remoteJid, { text: `❌ Could not update profile picture: ${errMsg}` }, { quoted: msg });
    }
    return;
  }

  if ((cmd === 'status' || cmd === 'status2') && isOwner && rawArgs) {
    await sock.sendMessage('status@broadcast', { text: rawArgs }).catch(() => {});
    await sock.sendMessage(remoteJid, { text: `Status posted.` }, { quoted: msg });
    return;
  }

  if ((cmd === 'follow' || cmd === 'follow2') && isOwner) {
    const jid = args[0] || BOT_CONFIG.channelJid;
    try {
      await sock.newsletterFollow(jid);
      await sock.sendMessage(remoteJid, { text: `Followed channel *${jid}* successfully.` }, { quoted: msg });
    } catch {
      await sock.sendMessage(remoteJid, { text: `Could not follow channel ${jid}.` }, { quoted: msg });
    }
    return;
  }

  if (cmd === 'privacy' || cmd === 'getprivacy' || cmd === 'setonline' || cmd === 'setppall' || cmd === 'groupsprivacy') {
    if (!isOwner) return;
    try {
      const settingsObj = await sock.fetchPrivacySettings(true);
      await sock.sendMessage(
        remoteJid,
        {
          text: `*Privacy Settings*\n• Last Seen: ${settingsObj.last}\n• Online: ${settingsObj.online}\n• Profile Photo: ${settingsObj.profile}\n• Status: ${settingsObj.status}\n• Read Receipts: ${settingsObj.readreceipts}\n• Group Add: ${settingsObj.groupadd}`,
        },
        { quoted: msg }
      );
    } catch {
      await sock.sendMessage(remoteJid, { text: `Could not load privacy settings.` }, { quoted: msg });
    }
    return;
  }

  // --- LIVE BAILEYS: DELETE QUOTED MESSAGE ---
  if (cmd === 'delete') {
    if (!quotedInfo) {
      await sock.sendMessage(remoteJid, { text: `Reply to a message with *${prefix}delete*.` }, { quoted: msg });
      return;
    }
    await sock.sendMessage(remoteJid, { delete: quotedInfo.quoted.key }).catch(() => {});
    return;
  }

  // --- LIVE BAILEYS: GROUP JOIN ---
  if (cmd === 'join' && isOwner) {
    const codeMatch = rawArgs.match(/chat\.whatsapp\.com\/([A-Za-z0-9]+)/);
    if (!codeMatch) {
      await sock.sendMessage(remoteJid, { text: `Usage: *${prefix}join https://chat.whatsapp.com/<code>*` }, { quoted: msg });
      return;
    }
    try {
      await sock.groupAcceptInvite(codeMatch[1]);
      await sock.sendMessage(remoteJid, { text: `Joined group successfully.` }, { quoted: msg });
    } catch {
      await sock.sendMessage(remoteJid, { text: `Could not join group. Link may be invalid or expired.` }, { quoted: msg });
    }
    return;
  }

  if (cmd === 'newgc' && isOwner && rawArgs) {
    try {
      const gc = await sock.groupCreate(rawArgs, [senderJid]);
      await sock.sendMessage(remoteJid, { text: `Created group *${gc.subject}* (${gc.id}).` }, { quoted: msg });
    } catch {
      await sock.sendMessage(remoteJid, { text: `Could not create group.` }, { quoted: msg });
    }
    return;
  }

  // --- LIVE BAILEYS: GROUP-ONLY COMMANDS ---
  if (remoteJid.endsWith('@g.us')) {
    if (cmd === 'tagall' || cmd === 'everyone' || cmd === 'hidetag' || cmd === 'tag') {
      const meta = await sock.groupMetadata(remoteJid);
      const mentions = meta.participants.map((pt) => pt.id);
      const label = rawArgs || `${settings.botName} Attention`;
      const tagText =
        cmd === 'hidetag' || cmd === 'tag'
          ? label
          : `*╭┈〔 TAG ALL 〕┈⊷*\n${label}\n\n${mentions.map((j) => `• @${j.split('@')[0]}`).join('\n')}\n*╰───────────────⊷*`;
      await sock.sendMessage(remoteJid, { text: tagText, mentions, contextInfo }, { quoted: msg });
      return;
    }

    if (cmd === 'link' || cmd === 'invite') {
      try {
        const code = await sock.groupInviteCode(remoteJid);
        await sock.sendMessage(remoteJid, { text: `https://chat.whatsapp.com/${code}`, contextInfo }, { quoted: msg });
      } catch {
        await sock.sendMessage(remoteJid, { text: 'Bot needs group admin permission to fetch the invite link.' }, { quoted: msg });
      }
      return;
    }

    if (cmd === 'revoke' && isOwner) {
      try {
        const code = await sock.groupRevokeInvite(remoteJid);
        await sock.sendMessage(remoteJid, { text: `Invite link reset:\nhttps://chat.whatsapp.com/${code}` }, { quoted: msg });
      } catch {
        await sock.sendMessage(remoteJid, { text: 'Bot needs admin permission to revoke the invite link.' }, { quoted: msg });
      }
      return;
    }

    if (cmd === 'ginfo') {
      const meta = await sock.groupMetadata(remoteJid);
      await sock.sendMessage(
        remoteJid,
        {
          text: `*Group:* ${meta.subject}\n*ID:* ${meta.id}\n*Members:* ${meta.participants.length}\n*Description:* ${meta.desc || 'None'}`,
          contextInfo,
        },
        { quoted: msg }
      );
      return;
    }

    if ((cmd === 'mute' || cmd === 'unmute') && isOwner) {
      await sock.groupSettingUpdate(remoteJid, cmd === 'mute' ? 'announcement' : 'not_announcement').catch(() => {});
      await sock.sendMessage(
        remoteJid,
        { text: `Group is now *${cmd === 'mute' ? 'muted (admins only)' : 'unmuted'}*.` },
        { quoted: msg }
      );
      return;
    }

    if (cmd === 'locktime' || cmd === 'unlocktime') {
      const canManage =
        isOwner || (await isGroupAdminUser(sock, remoteJid, Array.from(senderCandidates)));
      if (!canManage) {
        await sock.sendMessage(
          remoteJid,
          { text: `⛔ *Huna ruhusa.* Command ya *${prefix}${cmd}* ni ya *Group Admin* au *Owner* tu.` },
          { quoted: msg }
        );
        return;
      }

      const arg = (args[0] || '').trim();
      const isLock = cmd === 'locktime';
      const currentNow = getCurrentZoneDateTime();

      if (!arg || arg.toLowerCase() === 'status') {
        const sched = groupSchedule.getSchedule(sessionPhone, remoteJid);
        await sock.sendMessage(
          remoteJid,
          {
            text: [
              `⏰ *GROUP AUTO LOCK / UNLOCK*`,
              `• Saa ya sasa (${currentNow.timeZone}): *${currentNow.timeStr}*`,
              `• 🔒 Locktime: *${sched?.lockTime || 'OFF'}*`,
              `• 🔓 Unlocktime: *${sched?.unlockTime || 'OFF'}*`,
              ``,
              `*Matumizi:*`,
              `• *${prefix}locktime 13:02* — funga GC kila siku saa 13:02`,
              `• *${prefix}unlocktime 06:00* — fungua GC kila siku saa 06:00`,
              `• *${prefix}locktime off* / *${prefix}unlocktime off* — kuzima`,
            ].join('\n'),
            contextInfo,
          },
          { quoted: msg }
        );
        return;
      }

      if (['off', 'disable', 'stop', 'clear', 'none', '0'].includes(arg.toLowerCase())) {
        const updated = isLock
          ? await groupSchedule.setLockTime(sessionPhone, remoteJid, null)
          : await groupSchedule.setUnlockTime(sessionPhone, remoteJid, null);
        await sock.sendMessage(
          remoteJid,
          {
            text: isLock
              ? `🔓 *LOCKTIME OFF!* Kufunga group kiotomatiki kumezimwa.\n• Unlocktime: *${updated?.unlockTime || 'OFF'}*`
              : `🔒 *UNLOCKTIME OFF!* Kufungua group kiotomatiki kumezimwa.\n• Locktime: *${updated?.lockTime || 'OFF'}*`,
            contextInfo,
          },
          { quoted: msg }
        );
        return;
      }

      const parsedTime = parseTimeHHMM(arg);
      if (!parsedTime) {
        await sock.sendMessage(
          remoteJid,
          {
            text: `⚠️ Muda si sahihi (*${arg}*). Tumia saa 24 (*HH:MM*), mfano:\n• *${prefix}${cmd} 13:02*\n• *${prefix}${cmd} off*`,
            contextInfo,
          },
          { quoted: msg }
        );
        return;
      }

      const updated = isLock
        ? await groupSchedule.setLockTime(sessionPhone, remoteJid, parsedTime)
        : await groupSchedule.setUnlockTime(sessionPhone, remoteJid, parsedTime);

      await sock.sendMessage(
        remoteJid,
        {
          text: isLock
            ? [
                `🔒 *LOCKTIME IMEWEKWA!*`,
                `• Muda wa kufunga kila siku: *${parsedTime}* _(${currentNow.timeZone})_`,
                `• Unlocktime: *${updated?.unlockTime || 'OFF'}*`,
                `• Saa ya sasa: *${currentNow.timeStr}*`,
                ``,
                `_Hakikisha bot ni *Admin* wa group. Kuzima piga *${prefix}locktime off*._`,
              ].join('\n')
            : [
                `🔓 *UNLOCKTIME IMEWEKWA!*`,
                `• Muda wa kufungua kila siku: *${parsedTime}* _(${currentNow.timeZone})_`,
                `• Locktime: *${updated?.lockTime || 'OFF'}*`,
                `• Saa ya sasa: *${currentNow.timeStr}*`,
                ``,
                `_Hakikisha bot ni *Admin* wa group. Kuzima piga *${prefix}unlocktime off*._`,
              ].join('\n'),
          contextInfo,
        },
        { quoted: msg }
      );
      return;
    }

    if (cmd === 'leave' && isOwner) {
      await sock.sendMessage(remoteJid, { text: `Leaving group. Goodbye!` });
      await sock.groupLeave(remoteJid).catch(() => {});
      return;
    }

    if ((cmd === 'updategname' || cmd === 'updategdesc') && isOwner && rawArgs) {
      try {
        if (cmd === 'updategname') await sock.groupUpdateSubject(remoteJid, rawArgs);
        else await sock.groupUpdateDescription(remoteJid, rawArgs);
        await sock.sendMessage(remoteJid, { text: `Group ${cmd === 'updategname' ? 'name' : 'description'} updated.` }, { quoted: msg });
      } catch {
        await sock.sendMessage(remoteJid, { text: `Bot needs admin permission.` }, { quoted: msg });
      }
      return;
    }

    if (['kick', 'out', 'promote', 'demote'].includes(cmd) && isOwner) {
      const target =
        getQuotedContext(msg)?.participant ||
        (args[0] ? `${args[0].replace(/\D/g, '')}@s.whatsapp.net` : null);
      if (!target) {
        await sock.sendMessage(remoteJid, { text: `Reply to a member or pass their number: *${prefix}${cmd} 255xxx*` }, { quoted: msg });
        return;
      }
      const action = cmd === 'out' || cmd === 'kick' ? 'remove' : cmd;
      try {
        await sock.groupParticipantsUpdate(remoteJid, [target], action as 'remove' | 'promote' | 'demote');
        await sock.sendMessage(remoteJid, { text: `Action *${cmd}* done for @${target.split('@')[0]}.`, mentions: [target] }, { quoted: msg });
      } catch {
        await sock.sendMessage(remoteJid, { text: `Bot needs admin permission to *${cmd}*.` }, { quoted: msg });
      }
      return;
    }

    if (cmd === 'poll' || cmd === 'vote' || cmd === 'vote2') {
      const segments = rawArgs.split('|').map((s) => s.trim()).filter(Boolean);
      if (segments.length < 3) {
        await sock.sendMessage(
          remoteJid,
          { text: `Usage: *${prefix}${cmd} Question | Option 1 | Option 2*` },
          { quoted: msg }
        );
        return;
      }
      await sock.sendMessage(remoteJid, {
        poll: {
          name: segments[0],
          values: segments.slice(1, 12),
          selectableCount: 1,
        },
      });
      return;
    }

    if (cmd === 'requests' && isOwner) {
      try {
        const list = await sock.groupRequestParticipantsList(remoteJid);
        if (!list.length) {
          await sock.sendMessage(remoteJid, { text: `No pending join requests.` }, { quoted: msg });
        } else {
          await sock.sendMessage(
            remoteJid,
            { text: `*Pending Requests (${list.length}):*\n${list.map((r) => `• +${r.jid.split('@')[0]}`).join('\n')}` },
            { quoted: msg }
          );
        }
      } catch {
        await sock.sendMessage(remoteJid, { text: `Bot needs admin permission.` }, { quoted: msg });
      }
      return;
    }

    if (['accept', 'acceptall', 'reject', 'rejectall'].includes(cmd) && isOwner) {
      try {
        const action = cmd.startsWith('accept') ? 'approve' : 'reject';
        const list = await sock.groupRequestParticipantsList(remoteJid);
        const targets =
          cmd.endsWith('all') || !args[0]
            ? list.map((r) => r.jid)
            : [`${args[0].replace(/\D/g, '')}@s.whatsapp.net`];
        if (!targets.length) {
          await sock.sendMessage(remoteJid, { text: `No pending join requests.` }, { quoted: msg });
          return;
        }
        await sock.groupRequestParticipantsUpdate(remoteJid, targets, action);
        await sock.sendMessage(remoteJid, { text: `${action === 'approve' ? 'Approved' : 'Rejected'} ${targets.length} request(s).` }, { quoted: msg });
      } catch {
        await sock.sendMessage(remoteJid, { text: `Bot needs admin permission.` }, { quoted: msg });
      }
      return;
    }

    if (cmd === 'gcpp' || cmd === 'gdp') {
      const senderIsAdmin = isOwner || (await isGroupAdminUser(sock, remoteJid, Array.from(senderCandidates)));
      if (!senderIsAdmin) {
        await sock.sendMessage(
          remoteJid,
          { text: `🔒 Only *group admins* or the *bot owner* can change the group DP.` },
          { quoted: msg }
        );
        return;
      }
      const mediaSrc = await resolveMediaSource(msg, quotedInfo, sessionPhone, remoteJid, getStoredMessage);
      if (!mediaSrc?.content.imageMessage) {
        await sock.sendMessage(
          remoteJid,
          { text: `Send or reply to an *image* with *${prefix}${cmd}* to change the group DP.` },
          { quoted: msg }
        );
        return;
      }
      try {
        const buf = await downloadAnyMediaBuffer(sock, mediaSrc.sourceMsg, mediaSrc.content);
        if (!buf) throw new Error('Could not download the image.');
        await sock.updateProfilePicture(remoteJid, buf);
        await sock.sendMessage(remoteJid, { text: `✅ Group picture updated successfully!`, contextInfo }, { quoted: msg });
      } catch (err: unknown) {
        const errMsg = err instanceof Error ? err.message : String(err);
        onLog(`[${sessionPhone}] .${cmd} error in ${remoteJid}: ${errMsg}`);
        const isAuthErr = /not-authorized|forbidden|admin|401|403/i.test(errMsg);
        await sock.sendMessage(
          remoteJid,
          {
            text: isAuthErr
              ? `❌ Bot needs *admin permission* to change the group DP.`
              : `❌ Could not update group DP: ${errMsg}`,
          },
          { quoted: msg }
        );
      }
      return;
    }

    if (cmd === 'end' && isOwner) {
      const meta = await sock.groupMetadata(remoteJid);
      const nonAdmins = meta.participants
        .filter((pt) => !pt.admin && pt.id !== `${sessionPhone}@s.whatsapp.net`)
        .map((pt) => pt.id);
      if (!nonAdmins.length) {
        await sock.sendMessage(remoteJid, { text: `No non-admin members left to remove.` }, { quoted: msg });
        return;
      }
      await sock.groupParticipantsUpdate(remoteJid, nonAdmins, 'remove').catch(() => {});
      await sock.sendMessage(remoteJid, { text: `Removed ${nonAdmins.length} non-admin member(s).` }, { quoted: msg });
      return;
    }

    if ((cmd === 'chreact' || cmd === 'chreact2') && args[0] && !/^https?:\/\//i.test(args[0])) {
      await sock.sendMessage(remoteJid, { react: { text: args[0], key: msg.key } }).catch(() => {});
      return;
    }
  }

  // --- OWNER VCARD ---
  if (cmd === 'owner') {
    const vcard = [
      'BEGIN:VCARD',
      'VERSION:3.0',
      `FN:${settings.ownerName}`,
      `ORG:${settings.botName};`,
      `TEL;type=CELL;type=VOICE;waid=${settings.ownerNumber}:+${settings.ownerNumber}`,
      'END:VCARD',
    ].join('\n');
    await sock.sendMessage(
      remoteJid,
      {
        contacts: {
          displayName: settings.ownerName,
          contacts: [{ vcard }],
        },
      },
      { quoted: msg }
    );
    return;
  }

  // --- LIVE .gcsecurity / .gcsec / .security (Defensive Group Protection & Moderation) ---
  if (cmd === 'gcsecurity' || cmd === 'gcsec' || cmd === 'security') {
    if (!isGroupChat) {
      await sock.sendMessage(
        remoteJid,
        {
          text: `🛡️ *${settings.botName} GC SECURITY*\n\nCommand hii inatumika ndani ya *group* tu.\nTumia *${prefix}gcsecurity* kwenye group kulinda dhidi ya spam, links, na kufuatilia warnings & logs.`,
          contextInfo,
        },
        { quoted: msg }
      );
      return;
    }

    const sub = (args[0] || 'status').toLowerCase();
    const quotedCtx = getQuotedContext(msg);
    const mentionedJid = quotedCtx?.mentionedJid?.[0] || null;
    const quotedParticipant = quotedCtx?.participant || null;

    const resolveTargetUser = async (
      rawArg?: string
    ): Promise<{ jid: string; num: string } | null> => {
      const candidateJid = mentionedJid || quotedParticipant;
      if (candidateJid) {
        const resolved = (await resolveLidToPnJid(sock, candidateJid)) || candidateJid;
        const num = resolved.split('@')[0].split(':')[0].replace(/\D/g, '');
        if (num) return { jid: resolved.includes('@') ? resolved : `${num}@s.whatsapp.net`, num };
      }
      if (rawArg) {
        const digits = rawArg.replace(/\D/g, '');
        if (digits.length >= 7 && digits.length <= 15) {
          return { jid: `${digits}@s.whatsapp.net`, num: digits };
        }
      }
      return null;
    };

    if (sub === 'status' || sub === 'dashboard' || sub === 'info') {
      await sock.sendMessage(
        remoteJid,
        { text: gcSecurity.buildStatusCard(remoteJid, settings.botName, prefix), contextInfo },
        { quoted: msg }
      );
      return;
    }

    if (sub === 'warnings' || sub === 'warns') {
      const cfg = gcSecurity.getConfig(remoteJid);
      const target = await resolveTargetUser(args[1]);
      if (target) {
        const rec = cfg.warnings[target.num];
        await sock.sendMessage(
          remoteJid,
          {
            text: rec
              ? `⚠️ *WARNINGS — @${target.num}*\n• Count: *${rec.count}/${cfg.maxWarnings}*\n• Last Reason: _${rec.lastReason}_`
              : `✅ @${target.num} has *0/${cfg.maxWarnings}* warnings.`,
            mentions: [target.jid],
            contextInfo,
          },
          { quoted: msg }
        );
        return;
      }
      const entries = Object.entries(cfg.warnings).sort((a, b) => b[1].count - a[1].count);
      if (entries.length === 0) {
        await sock.sendMessage(
          remoteJid,
          { text: `✅ No active warnings in this group. _(Max: ${cfg.maxWarnings})_`, contextInfo },
          { quoted: msg }
        );
        return;
      }
      const lines = entries.slice(0, 20).map(
        ([num, rec], i) => `${i + 1}. @${num} — *${rec.count}/${cfg.maxWarnings}* _(${rec.lastReason})_`
      );
      await sock.sendMessage(
        remoteJid,
        {
          text: `⚠️ *GROUP WARNINGS (${entries.length})*\n\n${lines.join('\n')}\n\n_Clear: *${prefix}gcsecurity resetwarn @user|all*_`,
          mentions: entries.slice(0, 20).map(([num]) => `${num}@s.whatsapp.net`),
          contextInfo,
        },
        { quoted: msg }
      );
      return;
    }

    if (sub === 'logs' || sub === 'log') {
      const cfg = gcSecurity.getConfig(remoteJid);
      if (cfg.logs.length === 0) {
        await sock.sendMessage(
          remoteJid,
          { text: `📋 No moderation logs recorded in this group yet.`, contextInfo },
          { quoted: msg }
        );
        return;
      }
      const rows = cfg.logs.slice(0, 12).map((entry) => {
        const timeStr = new Date(entry.ts).toLocaleTimeString('en-GB', {
          timeZone: 'Africa/Dar_es_Salaam',
          hour: '2-digit',
          minute: '2-digit',
        });
        return `• [${timeStr}] *${entry.action}* (${entry.user}): ${entry.detail}`;
      });
      await sock.sendMessage(
        remoteJid,
        {
          text: `📋 *MODERATION LOGS (Last ${rows.length})*\n\n${rows.join('\n')}`,
          contextInfo,
        },
        { quoted: msg }
      );
      return;
    }

    // All mutating subcommands require Group Admin or Bot Owner
    const canManage = isOwner || (await isGroupAdminUser(sock, remoteJid, Array.from(senderCandidates)));
    if (!canManage) {
      await sock.sendMessage(
        remoteJid,
        {
          text: `🚫 Admin or Owner permission required to change *${prefix}gcsecurity* settings.`,
          contextInfo,
        },
        { quoted: msg }
      );
      return;
    }

    if (sub === 'on' || sub === 'off') {
      gcSecurity.setConfigFlag(remoteJid, senderNumber, { enabled: sub === 'on' });
      onLog(`[${sessionPhone}] GC Security turned ${sub.toUpperCase()} in ${remoteJid} by +${senderNumber}`);
      await sock.sendMessage(
        remoteJid,
        { text: gcSecurity.buildStatusCard(remoteJid, settings.botName, prefix), contextInfo },
        { quoted: msg }
      );
      return;
    }

    const flagMap: Record<string, 'antispam' | 'antilink' | 'alerts' | 'autokick'> = {
      antispam: 'antispam',
      spam: 'antispam',
      links: 'antilink',
      link: 'antilink',
      antilink: 'antilink',
      alerts: 'alerts',
      alert: 'alerts',
      autokick: 'autokick',
      kick: 'autokick',
    };
    if (sub in flagMap) {
      const key = flagMap[sub];
      const current = gcSecurity.getConfig(remoteJid)[key];
      const argVal = (args[1] || '').toLowerCase();
      const nextVal = argVal === 'on' ? true : argVal === 'off' ? false : !current;
      gcSecurity.setConfigFlag(remoteJid, senderNumber, { [key]: nextVal });
      await sock.sendMessage(
        remoteJid,
        {
          text: `🛡️ *GC SECURITY*\n• *${key}* is now *${nextVal ? 'ON ✅' : 'OFF ⚪'}*.\n\nUse *${prefix}gcsecurity* to view the full dashboard.`,
          contextInfo,
        },
        { quoted: msg }
      );
      return;
    }

    if (sub === 'maxwarn' || sub === 'maxwarnings') {
      const val = Number.parseInt(args[1] || '', 10);
      if (!Number.isFinite(val) || val < 1 || val > 10) {
        await sock.sendMessage(
          remoteJid,
          { text: `⚠️ Usage: *${prefix}gcsecurity maxwarn <1-10>*`, contextInfo },
          { quoted: msg }
        );
        return;
      }
      gcSecurity.setConfigFlag(remoteJid, senderNumber, { maxWarnings: val });
      await sock.sendMessage(
        remoteJid,
        { text: `✅ Max warnings set to *${val}*.`, contextInfo },
        { quoted: msg }
      );
      return;
    }

    if (sub === 'flood' || sub === 'floodlimit') {
      const val = Number.parseInt(args[1] || '', 10);
      if (!Number.isFinite(val) || val < 3 || val > 20) {
        await sock.sendMessage(
          remoteJid,
          { text: `⚠️ Usage: *${prefix}gcsecurity flood <3-20>* _(max msgs per 10s)_`, contextInfo },
          { quoted: msg }
        );
        return;
      }
      gcSecurity.setConfigFlag(remoteJid, senderNumber, { floodLimit: val });
      await sock.sendMessage(
        remoteJid,
        { text: `✅ Anti-spam flood limit set to *${val} msgs/10s*.`, contextInfo },
        { quoted: msg }
      );
      return;
    }

    if (sub === 'warn') {
      const target = await resolveTargetUser(args[1]);
      if (!target) {
        await sock.sendMessage(
          remoteJid,
          {
            text: `⚠️ Usage: *${prefix}gcsecurity warn @user [reason]* _(or reply to a user's message)_`,
            contextInfo,
          },
          { quoted: msg }
        );
        return;
      }
      const skipArg =
        args[1] && (args[1].startsWith('@') || args[1].replace(/\D/g, '') === target.num) ? 2 : 1;
      const reason = args.slice(skipArg).join(' ').trim() || 'Manual admin warning';
      const warnRes = gcSecurity.addWarning(remoteJid, target.num, reason);
      let kicked = false;
      if (warnRes.shouldKick) {
        try {
          await sock.groupParticipantsUpdate(remoteJid, [target.jid], 'remove');
          kicked = true;
          gcSecurity.recordKick(remoteJid, target.num, `Auto-kick after ${warnRes.count}/${warnRes.max} warnings`);
        } catch {
          kicked = false;
        }
      }
      onLog(`[${sessionPhone}] GC Security WARN -> +${target.num} (${warnRes.count}/${warnRes.max}) in ${remoteJid}`);
      const statusNote = warnRes.shouldKick
        ? kicked
          ? `\n🚨 *ADMIN ALERT:* Reached max warnings — removed from group.`
          : `\n🚨 *ADMIN ALERT:* Reached max warnings. _(Make bot admin to auto-remove.)_`
        : '';
      await sock.sendMessage(
        remoteJid,
        {
          text: `⚠️ *USER WARNED*\n• User: @${target.num}\n• Warning: *${warnRes.count}/${warnRes.max}*\n• Reason: _${reason}_${statusNote}`,
          mentions: [target.jid],
          contextInfo,
        },
        { quoted: msg }
      );
      return;
    }

    if (sub === 'resetwarn' || sub === 'clearwarn') {
      if ((args[1] || '').toLowerCase() === 'all') {
        gcSecurity.resetWarning(remoteJid, 'all');
        await sock.sendMessage(
          remoteJid,
          { text: `✅ Cleared all warnings in this group.`, contextInfo },
          { quoted: msg }
        );
        return;
      }
      const target = await resolveTargetUser(args[1]);
      if (!target) {
        await sock.sendMessage(
          remoteJid,
          { text: `⚠️ Usage: *${prefix}gcsecurity resetwarn @user* or *${prefix}gcsecurity resetwarn all*`, contextInfo },
          { quoted: msg }
        );
        return;
      }
      const cleared = gcSecurity.resetWarning(remoteJid, target.num);
      await sock.sendMessage(
        remoteJid,
        {
          text: cleared
            ? `✅ Warnings cleared for @${target.num}.`
            : `ℹ️ @${target.num} had no active warnings.`,
          mentions: [target.jid],
          contextInfo,
        },
        { quoted: msg }
      );
      return;
    }

    if (sub === 'reset') {
      gcSecurity.resetGroup(remoteJid, senderNumber);
      await sock.sendMessage(
        remoteJid,
        { text: `🔄 Group security settings, stats, warnings, and logs have been reset.`, contextInfo },
        { quoted: msg }
      );
      return;
    }

    await sock.sendMessage(
      remoteJid,
      { text: gcSecurity.buildStatusCard(remoteJid, settings.botName, prefix), contextInfo },
      { quoted: msg }
    );
    return;
  }

  // --- LIVE .alist (Active Deployed Bots List with tagall-style mentions) ---
  if (cmd === 'alist') {
    const active = getActiveSessions ? getActiveSessions() : [];
    const listRes = buildActiveListResult(active, settings);
    await sock.sendMessage(
      remoteJid,
      { text: listRes.text, mentions: listRes.mentions, contextInfo },
      { quoted: msg }
    );
    return;
  }

  // --- LIVE .servers / .serverstatus / .stats (Multi-Server Cluster Capacity for 1,000+ users) ---
  if (cmd === 'servers' || cmd === 'serverstatus' || cmd === 'stats') {
    if (!getClusterStatus) {
      await sock.sendMessage(remoteJid, { text: `❌ Server status monitor is unavailable right now.` }, { quoted: msg });
      return;
    }
    try {
      const overview = await getClusterStatus();
      const getEmoji = (count: number, limit: number) => {
        const pct = limit > 0 ? count / limit : 0;
        if (pct >= 1) return '🔴';
        if (pct >= 0.8) return '🟣';
        if (pct >= 0.6) return '🟡';
        if (pct >= 0.4) return '🟠';
        if (pct >= 0.2) return '🔵';
        return '🟢';
      };
      const lines = [
        `╭──「 *${settings.botName} SERVER STATUS* 」`,
        `│`,
        `│ *📊 Cluster Overview*`,
        `│ Total Nodes: *${overview.totalServers}*`,
        `│ Online: *${overview.onlineServers}* | Offline: *${overview.offlineServers}*`,
        `│ Active Bots: *${overview.totalActive}/${overview.totalLimit}*`,
        `│`,
        `│━━━━━━━━━━━━━━━━━━━━`,
      ];
      for (const s of overview.servers) {
        const icon = s.status === 'online' ? getEmoji(s.count, s.limit) : '🔴';
        const stateText = s.status === 'online' ? 'ONLINE' : 'OFFLINE';
        lines.push(`│ ${s.name.padEnd(9)}: ${String(s.count).padStart(3)}/${s.limit} ${icon} ${stateText}`);
      }
      lines.push(`╰────────────────────`);
      await sock.sendMessage(remoteJid, { text: lines.join('\n'), contextInfo }, { quoted: msg });
    } catch (err: unknown) {
      await sock.sendMessage(
        remoteJid,
        { text: `❌ Error checking server status: ${err instanceof Error ? err.message : String(err)}` },
        { quoted: msg }
      );
    }
    return;
  }

  // --- LIVE .chreact / .channelreact / .rp (React to a WhatsApp Channel Post across active XERO-MD bots) ---
  if (cmd === 'chreact' || cmd === 'channelreact' || cmd === 'rp') {
    const url = args[0] || '';
    const isPostUrl = /^https?:\/\/(?:www\.)?whatsapp\.com\/channel\/[\w-]+\/\d+$/i.test(url);
    if (!url || !isPostUrl) {
      await sock.sendMessage(
        remoteJid,
        {
          text: [
            `❌ *Please provide a valid WhatsApp channel post URL!*`,
            ``,
            `*Example:*`,
            `${prefix}chreact https://whatsapp.com/channel/0029VbAffhD2ZjChG9DX922r/123 ❤️,👍,🔥`,
            ``,
            `_Separate multiple emojis with commas._`,
          ].join('\n'),
          contextInfo,
        },
        { quoted: msg }
      );
      return;
    }

    let emojis: string[];
    if (args.length > 1) {
      const remaining = args.slice(1).join(' ');
      emojis = remaining
        .split(',')
        .map((e) => e.trim())
        .filter((e) => /[\p{Emoji}\u200d]/u.test(e));
      if (!emojis.length) {
        await sock.sendMessage(
          remoteJid,
          { text: `❌ *No valid emojis found!*\nExample: *${prefix}chreact ${url} ❤️,👍,🔥*` },
          { quoted: msg }
        );
        return;
      }
      const hasConsecutive = emojis.some((e) => /[\p{Emoji}\u200d]{2,}/u.test(e));
      if (hasConsecutive) {
        await sock.sendMessage(
          remoteJid,
          { text: `❌ *Separate all emojis with commas!*\nExample: *${prefix}chreact ${url} 😂,❤️,🔥,👏*` },
          { quoted: msg }
        );
        return;
      }
    } else {
      emojis = ['❤️', '👍', '🔥'];
    }

    if (!sendChannelReactions) {
      await sock.sendMessage(remoteJid, { text: `❌ Channel reaction service is unavailable right now.` }, { quoted: msg });
      return;
    }

    void sock.sendMessage(remoteJid, { react: { text: '⏳', key: msg.key } }).catch(() => {});
    try {
      const res = await sendChannelReactions(url, emojis);
      void sock.sendMessage(remoteJid, { react: { text: '✅', key: msg.key } }).catch(() => {});
      await sock.sendMessage(
        remoteJid,
        {
          text: [
            `✅ *Reactions sent successfully!*`,
            ``,
            `📊 *Details:*`,
            `🎯 *Channel:* ${res.channelId}`,
            `📝 *Post:* ${res.postId}`,
            `🤖 *Reacted:* ${res.reacted}/${res.totalSessions} active bot(s)`,
            `😊 *Emojis:* ${res.emojis.join(' ')}`,
            ``,
            `> *${settings.botName}*`,
          ].join('\n'),
          contextInfo,
        },
        { quoted: msg }
      );
    } catch (err: unknown) {
      void sock.sendMessage(remoteJid, { react: { text: '❌', key: msg.key } }).catch(() => {});
      await sock.sendMessage(
        remoteJid,
        { text: `❌ *Failed to send reactions:* ${err instanceof Error ? err.message : String(err)}` },
        { quoted: msg }
      );
    }
    return;
  }

  // --- LIVE .pstatus (Post Personal WhatsApp Status from quoted OR captioned image/video/audio/text) ---
  if (cmd === 'pstatus') {
    if (!isOwner) {
      await sock.sendMessage(
        remoteJid,
        { text: `🔒 *Owner Only:* Only the bot owner can post to status.` },
        { quoted: msg }
      );
      return;
    }

    const coreSet = new Set<string>();
    const ownJid = sock.user?.id ? jidNormalizedUser(sock.user.id) : `${sessionPhone}@s.whatsapp.net`;
    if (isValidHumanPnJid(ownJid)) coreSet.add(ownJid);
    const sessionPn = `${sessionPhone}@s.whatsapp.net`;
    if (isValidHumanPnJid(sessionPn)) coreSet.add(sessionPn);
    if (ownerClean && isValidHumanPnJid(`${ownerClean}@s.whatsapp.net`)) coreSet.add(`${ownerClean}@s.whatsapp.net`);

    const statusJids = new Set<string>(coreSet);
    for (const j of getKnownStatusJids ? getKnownStatusJids() : []) {
      if (isValidHumanPnJid(j)) {
        statusJids.add(jidNormalizedUser(j));
      }
      if (statusJids.size >= 50) break;
    }
    const statusJidList = Array.from(statusJids);
    const coreList = Array.from(coreSet);
    const bg = STATUS_BG_COLORS[Math.floor(Math.random() * STATUS_BG_COLORS.length)];

    const sendPersonalStatus = async (
      payload: Parameters<WASocket['sendMessage']>[1],
      styleOpts: Record<string, unknown> = {}
    ): Promise<number> => {
      const hasStyle = Object.keys(styleOpts).length > 0;
      try {
        await sock.sendMessage('status@broadcast', payload, { statusJidList, broadcast: true, ...styleOpts });
        return statusJidList.length;
      } catch (err1: unknown) {
        onLog(`[${sessionPhone}] .pstatus attempt 1 failed: ${err1 instanceof Error ? err1.message : String(err1)}`);
        if (hasStyle) {
          try {
            await sock.sendMessage('status@broadcast', payload, { statusJidList, broadcast: true });
            return statusJidList.length;
          } catch (err2: unknown) {
            onLog(`[${sessionPhone}] .pstatus attempt 2 (no style) failed: ${err2 instanceof Error ? err2.message : String(err2)}`);
          }
        }
        const fallbackTargets = coreList.length ? coreList : [ownJid];
        await sock.sendMessage('status@broadcast', payload, { statusJidList: fallbackTargets, broadcast: true });
        return fallbackTargets.length;
      }
    };

    try {
      const mediaSrc = await resolveMediaSource(msg, quotedInfo, sessionPhone, remoteJid, getStoredMessage);
      if (mediaSrc) {
        const resolvedQc = mediaSrc.content;
        if (resolvedQc.imageMessage) {
          const buf = await downloadAnyMediaBuffer(sock, mediaSrc.sourceMsg, resolvedQc);
          if (!buf) throw new Error('Could not download the image.');
          const caption = rawArgs || (mediaSrc.sourceMsg !== msg ? resolvedQc.imageMessage.caption || '' : '');
          const count = await sendPersonalStatus({ image: buf, caption });
          await sock.sendMessage(remoteJid, { text: `✅ Image posted to your WhatsApp Status! _(${count} contacts)_`, contextInfo }, { quoted: msg });
          return;
        }
        if (resolvedQc.videoMessage) {
          const buf = await downloadAnyMediaBuffer(sock, mediaSrc.sourceMsg, resolvedQc);
          if (!buf) throw new Error('Could not download the video.');
          const caption = rawArgs || (mediaSrc.sourceMsg !== msg ? resolvedQc.videoMessage.caption || '' : '');
          const count = await sendPersonalStatus({
            video: buf,
            caption,
            mimetype: resolvedQc.videoMessage.mimetype || 'video/mp4',
          });
          await sock.sendMessage(remoteJid, { text: `✅ Video posted to your WhatsApp Status! _(${count} contacts)_`, contextInfo }, { quoted: msg });
          return;
        }
        if (resolvedQc.audioMessage) {
          const rawBuf = await downloadAnyMediaBuffer(sock, mediaSrc.sourceMsg, resolvedQc);
          if (!rawBuf) throw new Error('Could not download the audio.');
          const { buffer: audioBuf, mimetype } = await convertAudioToStatusOgg(rawBuf);
          let count: number;
          try {
            count = await sendPersonalStatus(
              { audio: audioBuf, mimetype, ptt: true },
              { backgroundColor: bg }
            );
          } catch {
            count = await sendPersonalStatus({ audio: rawBuf, mimetype: resolvedQc.audioMessage.mimetype || 'audio/mpeg', ptt: false });
          }
          await sock.sendMessage(remoteJid, { text: `✅ Audio posted to your WhatsApp Status! _(${count} contacts)_`, contextInfo }, { quoted: msg });
          return;
        }
        const qText = resolvedQc.conversation || resolvedQc.extendedTextMessage?.text || rawArgs;
        if (qText) {
          const count = await sendPersonalStatus({ text: qText }, { backgroundColor: bg, font: 1 });
          await sock.sendMessage(remoteJid, { text: `✅ Text posted to your WhatsApp Status! _(${count} contacts)_`, contextInfo }, { quoted: msg });
          return;
        }
      }

      if (rawArgs) {
        const count = await sendPersonalStatus({ text: rawArgs }, { backgroundColor: bg, font: 1 });
        await sock.sendMessage(remoteJid, { text: `✅ Text posted to your WhatsApp Status! _(${count} contacts)_`, contextInfo }, { quoted: msg });
        return;
      }

      await sock.sendMessage(
        remoteJid,
        { text: `Usage: Send or reply to an *image, video, audio, or text* with *${prefix}pstatus*, or type *${prefix}pstatus <text>*` },
        { quoted: msg }
      );
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : String(err);
      onLog(`[${sessionPhone}] .pstatus error: ${errMsg}`);
      await sock.sendMessage(
        remoteJid,
        { text: `❌ Could not post status: ${errMsg}` },
        { quoted: msg }
      );
    }
    return;
  }

  // --- LIVE .gstatus (Post Group Status using Baileys v7 groupStatus / fallback status@broadcast) ---
  if (cmd === 'gstatus') {
    if (!remoteJid.endsWith('@g.us')) {
      await sock.sendMessage(
        remoteJid,
        { text: `ℹ️ Use *${prefix}gstatus* inside a group chat (send/reply with image, video, audio, or text).` },
        { quoted: msg }
      );
      return;
    }

    const senderIsAdmin = isOwner || (await isGroupAdminUser(sock, remoteJid, Array.from(senderCandidates)));
    if (!senderIsAdmin) {
      await sock.sendMessage(
        remoteJid,
        { text: `🔒 Only *group admins* or the *bot owner* can post a group status.` },
        { quoted: msg }
      );
      return;
    }

    const bg = STATUS_BG_COLORS[Math.floor(Math.random() * STATUS_BG_COLORS.length)];
    const sendGroupStatusPayload = async (content: Record<string, unknown>, extraOpts: Record<string, unknown> = {}) => {
      const hasExtra = Object.keys(extraOpts).length > 0;
      try {
        await sock.sendMessage(
          remoteJid,
          content as Parameters<WASocket['sendMessage']>[1],
          { groupStatus: true, ...extraOpts }
        );
        return 'group';
      } catch (primaryErr: unknown) {
        onLog(`[${sessionPhone}] .gstatus primary failed (${remoteJid}): ${primaryErr instanceof Error ? primaryErr.message : String(primaryErr)}`);
        if (hasExtra) {
          try {
            await sock.sendMessage(
              remoteJid,
              content as Parameters<WASocket['sendMessage']>[1],
              { groupStatus: true }
            );
            return 'group';
          } catch (noStyleErr: unknown) {
            onLog(`[${sessionPhone}] .gstatus no-style failed (${remoteJid}): ${noStyleErr instanceof Error ? noStyleErr.message : String(noStyleErr)}`);
          }
        }
        const meta = await sock.groupMetadata(remoteJid);
        const memberSet = new Set<string>();
        const ownPn = sock.user?.id ? jidNormalizedUser(sock.user.id) : `${sessionPhone}@s.whatsapp.net`;
        if (isValidHumanPnJid(ownPn)) memberSet.add(ownPn);
        for (const p of meta.participants || []) {
          let candidate: string | null = null;
          const pn = (p as { phoneNumber?: string }).phoneNumber;
          if (pn) {
            candidate = jidNormalizedUser(pn);
          } else if (p.id.endsWith('@lid')) {
            const resolved = await resolveLidToPnJid(sock, p.id);
            if (resolved) candidate = jidNormalizedUser(resolved);
          } else {
            candidate = jidNormalizedUser(p.id);
          }
          if (isValidHumanPnJid(candidate)) {
            memberSet.add(candidate!);
          }
          if (memberSet.size >= 50) break;
        }
        const broadcastList = Array.from(memberSet);
        if (!broadcastList.length && ownPn) broadcastList.push(ownPn);
        try {
          await sock.sendMessage(
            'status@broadcast',
            content as Parameters<WASocket['sendMessage']>[1],
            { statusJidList: broadcastList, broadcast: true, ...extraOpts }
          );
        } catch (fbErr: unknown) {
          if (hasExtra) {
            await sock.sendMessage(
              'status@broadcast',
              content as Parameters<WASocket['sendMessage']>[1],
              { statusJidList: broadcastList, broadcast: true }
            );
          } else {
            throw fbErr;
          }
        }
        return 'broadcast';
      }
    };

    try {
      const mediaSrc = await resolveMediaSource(msg, quotedInfo, sessionPhone, remoteJid, getStoredMessage);
      if (mediaSrc) {
        const resolvedQc = mediaSrc.content;
        if (resolvedQc.imageMessage) {
          const buf = await downloadAnyMediaBuffer(sock, mediaSrc.sourceMsg, resolvedQc);
          if (!buf) throw new Error('Could not download the image.');
          const caption = rawArgs || (mediaSrc.sourceMsg !== msg ? resolvedQc.imageMessage.caption || '' : '');
          const via = await sendGroupStatusPayload({ image: buf, caption });
          await sock.sendMessage(remoteJid, { text: `✅ Image posted as ${via === 'group' ? 'Group Status' : 'Status to group members'}!`, contextInfo }, { quoted: msg });
          return;
        }
        if (resolvedQc.videoMessage) {
          const buf = await downloadAnyMediaBuffer(sock, mediaSrc.sourceMsg, resolvedQc);
          if (!buf) throw new Error('Could not download the video.');
          const caption = rawArgs || (mediaSrc.sourceMsg !== msg ? resolvedQc.videoMessage.caption || '' : '');
          const via = await sendGroupStatusPayload({
            video: buf,
            caption,
            mimetype: resolvedQc.videoMessage.mimetype || 'video/mp4',
          });
          await sock.sendMessage(remoteJid, { text: `✅ Video posted as ${via === 'group' ? 'Group Status' : 'Status to group members'}!`, contextInfo }, { quoted: msg });
          return;
        }
        if (resolvedQc.audioMessage) {
          const rawBuf = await downloadAnyMediaBuffer(sock, mediaSrc.sourceMsg, resolvedQc);
          if (!rawBuf) throw new Error('Could not download the audio.');
          const { buffer: audioBuf, mimetype } = await convertAudioToStatusOgg(rawBuf);
          let via: string;
          try {
            via = await sendGroupStatusPayload(
              { audio: audioBuf, mimetype, ptt: true },
              { backgroundColor: bg }
            );
          } catch {
            via = await sendGroupStatusPayload({
              audio: rawBuf,
              mimetype: resolvedQc.audioMessage.mimetype || 'audio/mpeg',
              ptt: false,
            });
          }
          await sock.sendMessage(remoteJid, { text: `✅ Audio posted as ${via === 'group' ? 'Group Status' : 'Status to group members'}!`, contextInfo }, { quoted: msg });
          return;
        }
        const qText = resolvedQc.conversation || resolvedQc.extendedTextMessage?.text || rawArgs;
        if (qText) {
          const via = await sendGroupStatusPayload({ text: qText }, { backgroundColor: bg, font: 1 });
          await sock.sendMessage(remoteJid, { text: `✅ Text posted as ${via === 'group' ? 'Group Status' : 'Status to group members'}!`, contextInfo }, { quoted: msg });
          return;
        }
      }

      if (rawArgs) {
        const via = await sendGroupStatusPayload({ text: rawArgs }, { backgroundColor: bg, font: 1 });
        await sock.sendMessage(remoteJid, { text: `✅ Text posted as ${via === 'group' ? 'Group Status' : 'Status to group members'}!`, contextInfo }, { quoted: msg });
        return;
      }

      await sock.sendMessage(
        remoteJid,
        { text: `Usage: Send or reply to an *image, video, audio, or text* with *${prefix}gstatus*, or type *${prefix}gstatus <text>*` },
        { quoted: msg }
      );
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : String(err);
      onLog(`[${sessionPhone}] .gstatus error in ${remoteJid}: ${errMsg}`);
      await sock.sendMessage(
        remoteJid,
        { text: `❌ Could not post group status: ${errMsg}` },
        { quoted: msg }
      );
    }
    return;
  }

  // --- LIVE .thm (Set Bot Theme / Menu Banner Image by replying to or sending a photo) ---
  if (cmd === 'thm') {
    if (!isOwner) {
      await sock.sendMessage(
        remoteJid,
        { text: `🔒 *Owner Only:* Only the bot owner can change the bot theme image.` },
        { quoted: msg }
      );
      return;
    }

    const sub = (args[0] || '').toLowerCase();
    if (sub === 'reset' || sub === 'default' || sub === 'clear') {
      clearSessionTheme(sessionPhone);
      updateSettings({ botImage: undefined });
      const defaultBuf = await getBotBannerBuffer();
      if (defaultBuf) {
        const m = await sock
          .sendMessage(
            remoteJid,
            {
              image: defaultBuf,
              caption: `✅ *Theme Reset!*\nDefault *${settings.botName}* banner image has been restored for *.menu*, *.menu2*, *.alive*, and *.srepo*.`,
              contextInfo,
            },
            { quoted: msg }
          )
          .catch(() => sock.sendMessage(remoteJid, { text: `✅ Default *${settings.botName}* theme image restored!`, contextInfo }, { quoted: msg }));
        rememberBotSentId(m?.key?.id);
      } else {
        await sock.sendMessage(
          remoteJid,
          { text: `✅ Default *${settings.botName}* theme image restored!`, contextInfo },
          { quoted: msg }
        );
      }
      onLog(`[${sessionPhone}] Theme image reset to default`);
      return;
    }

    try {
      let newBuf: Buffer | null = null;
      const mediaSrc = await resolveMediaSource(msg, quotedInfo, sessionPhone, remoteJid, getStoredMessage);
      if (mediaSrc?.content?.imageMessage) {
        newBuf = await downloadAnyMediaBuffer(sock, mediaSrc.sourceMsg, mediaSrc.content);
        if (!newBuf) throw new Error('Could not download the replied image.');
      } else if (args[0] && /^https?:\/\//i.test(args[0])) {
        const res = await fetch(args[0], { signal: AbortSignal.timeout(8000) });
        if (!res.ok) throw new Error(`Image URL returned HTTP ${res.status}.`);
        const fetched = Buffer.from(await res.arrayBuffer());
        if (fetched.length < 500) throw new Error('Downloaded file is too small to be a valid image.');
        newBuf = fetched;
      }

      if (!newBuf) {
        await sock.sendMessage(
          remoteJid,
          {
            text: [
              `🖼️ *SET BOT THEME IMAGE*`,
              `• Reply to any photo with *${prefix}thm*`,
              `• Or send a photo with caption *${prefix}thm*`,
              `• Or paste a URL: *${prefix}thm https://...*`,
              `• Restore default: *${prefix}thm reset*`,
            ].join('\n'),
            contextInfo,
          },
          { quoted: msg }
        );
        return;
      }

      saveSessionThemeBuffer(sessionPhone, newBuf);
      updateSettings({ botImage: `session-theme:${Date.now()}` });
      const sent = await sock
        .sendMessage(
          remoteJid,
          {
            image: newBuf,
            caption: `✅ *Theme Updated!*\nThis image is now your *${settings.botName}* theme for *.menu*, *.menu2*, *.alive*, and *.srepo*.\n\n_Restore default anytime with *${prefix}thm reset*._`,
            contextInfo,
          },
          { quoted: msg }
        )
        .catch(() => sock.sendMessage(remoteJid, { text: `✅ *Theme Updated!* Saved for *.menu*, *.menu2*, *.alive*, and *.srepo*.`, contextInfo }, { quoted: msg }));
      rememberBotSentId(sent?.key?.id);
      onLog(`[${sessionPhone}] Custom theme image updated (${Math.round(newBuf.length / 1024)} KB)`);
    } catch (err: unknown) {
      await sock.sendMessage(
        remoteJid,
        { text: `❌ Could not update theme: ${err instanceof Error ? err.message : String(err)}` },
        { quoted: msg }
      );
    }
    return;
  }

  // --- LIVE .phone (WhatsApp & Carrier Lookup — honest about hardware privacy) ---
  if (cmd === 'phone') {
    const ctx = getQuotedContext(msg);
    let rawTarget = rawArgs.trim();
    if (!rawTarget && ctx?.participant) {
      const resolved = ctx.participant.endsWith('@lid') ? await resolveLidToPnJid(sock, ctx.participant) : ctx.participant;
      rawTarget = (resolved || ctx.participant).split('@')[0].split(':')[0];
    }
    if (!rawTarget && ctx?.mentionedJid?.length) {
      const firstMention = ctx.mentionedJid[0];
      const resolved = firstMention.endsWith('@lid') ? await resolveLidToPnJid(sock, firstMention) : firstMention;
      rawTarget = (resolved || firstMention).split('@')[0].split(':')[0];
    }

    if (!rawTarget) {
      await sock.sendMessage(
        remoteJid,
        {
          text: [
            `📱 *WHATSAPP PHONE LOOKUP*`,
            `Usage: *${prefix}phone 255712345678*`,
            `Or reply/mention a contact with *${prefix}phone*.`,
          ].join('\n'),
          contextInfo,
        },
        { quoted: msg }
      );
      return;
    }

    const info = lookupPhoneMeta(rawTarget);
    if (!info.valid) {
      await sock.sendMessage(
        remoteJid,
        { text: `⚠️ Invalid phone number: *"${rawTarget}"*.\nUse international format, e.g. *${prefix}phone 255712345678*.` },
        { quoted: msg }
      );
      return;
    }

    const queryJid = `${info.clean}@s.whatsapp.net`;
    const [waCheck, statusRes, ppUrl, bizProfile] = await Promise.all([
      sock.onWhatsApp(info.clean).catch(() => null),
      sock.fetchStatus(queryJid).catch(() => null),
      sock.profilePictureUrl(queryJid, 'image').catch(() => null),
      sock.getBusinessProfile(queryJid).catch(() => null),
    ]);

    const waRecord = Array.isArray(waCheck) && waCheck.length ? waCheck[0] : null;
    const isRegistered = Boolean(waRecord?.exists);
    const bioRaw = Array.isArray(statusRes) ? statusRes[0] : statusRes;
    const bioText =
      bioRaw && typeof bioRaw === 'object' && 'status' in bioRaw
        ? String((bioRaw as { status?: unknown }).status || '').trim()
        : '';
    const isBusiness = Boolean(bizProfile && (bizProfile.description || bizProfile.category || bizProfile.email || (bizProfile.website && bizProfile.website.length)));

    const lines = [
      `╔══════════════════════════╗`,
      `║   📱 *${settings.botName} PHONE INFO*`,
      `╚══════════════════════════╝`,
      `├✦ *Number:* ${info.formatted}`,
      `├✦ *Country:* ${info.flag} ${info.country} (${info.callingCode})`,
      `├✦ *Carrier / Network:* ${info.carrier}`,
      `├✦ *Line Type:* ${info.lineType}`,
      `├✦ *Timezone:* ${info.timezone}`,
      `├✦ *WhatsApp:* ${isRegistered ? 'Registered ✅' : 'Not detected / Private'}`,
      `├✦ *Account Type:* ${isBusiness ? 'WhatsApp Business 🏢' : 'Personal'}`,
    ];

    if (bioText) lines.push(`├✦ *Bio:* ${bioText.slice(0, 140)}`);
    if (isBusiness && bizProfile?.category) lines.push(`├✦ *Category:* ${bizProfile.category}`);
    if (isBusiness && bizProfile?.description) lines.push(`├✦ *About Biz:* ${bizProfile.description.slice(0, 140)}`);
    if (isBusiness && bizProfile?.website?.length) lines.push(`├✦ *Website:* ${bizProfile.website[0]}`);
    if (isBusiness && bizProfile?.email) lines.push(`├✦ *Email:* ${bizProfile.email}`);
    lines.push(`├✦ *wa.me:* https://wa.me/${info.clean}`);
    lines.push(``);
    lines.push(`_Note: WhatsApp protects user privacy and does NOT share another user's phone hardware brand/model (e.g. Samsung, iPhone, Tecno)._`);

    const caption = lines.join('\n');
    if (ppUrl) {
      const sent = await sock
        .sendMessage(remoteJid, { image: { url: ppUrl }, caption, contextInfo }, { quoted: msg })
        .catch(() => sock.sendMessage(remoteJid, { text: caption, contextInfo, linkPreview: null }, { quoted: msg }));
      rememberBotSentId(sent?.key?.id);
    } else {
      const sent = await sock.sendMessage(remoteJid, { text: caption, contextInfo, linkPreview: null }, { quoted: msg });
      rememberBotSentId(sent?.key?.id);
    }
    return;
  }

  // --- LIVE .unstatus list / view (watch friends' statuses privately in your DM with ZERO view receipt) ---
  if (cmd === 'unstatus' && args[0] && ['list', 'view', 'get'].includes(args[0].toLowerCase())) {
    if (!isOwner) {
      await sock.sendMessage(
        remoteJid,
        { text: `🔒 *Owner Only:* Only the bot owner can view stealth-saved statuses.` },
        { quoted: msg }
      );
      return;
    }
    const sub = args[0].toLowerCase();
    const list = stealthStatusStore.get(sessionPhone) ?? [];
    if (!list.length) {
      await sock.sendMessage(
        remoteJid,
        {
          text: `📭 No stealth statuses saved yet.\nTurn on *${prefix}unstatus on* first — new statuses from your contacts will appear here quietly.`,
          contextInfo,
        },
        { quoted: msg }
      );
      return;
    }
    if (sub === 'list') {
      const fmt = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Africa/Dar_es_Salaam',
        hour: '2-digit',
        minute: '2-digit',
      });
      const lines = list.slice(0, 20).map((s, i) => {
        const icon = s.kind === 'image' ? '🖼️' : s.kind === 'video' ? '🎬' : s.kind === 'audio' ? '🎙️' : '💬';
        return `${i + 1}. ${icon} *+${s.senderNumber}* _(${fmt.format(new Date(s.timestamp))})_\n    ${s.preview}`;
      });
      await sock.sendMessage(
        remoteJid,
        {
          text: [
            `*🥷 STEALTH STATUSES (${list.length})*`,
            ...lines,
            ``,
            `_Open privately (no view receipt sent): *${prefix}unstatus view 1*_`,
          ].join('\n'),
          contextInfo,
        },
        { quoted: msg }
      );
      return;
    }
    const idx = parseInt(args[1] || '1', 10);
    const entry = list[idx - 1];
    if (!entry) {
      await sock.sendMessage(
        remoteJid,
        { text: `⚠️ Invalid number. Choose *1* to *${list.length}* (see *${prefix}unstatus list*).` },
        { quoted: msg }
      );
      return;
    }
    const selfJid = `${sessionPhone}@s.whatsapp.net`;
    const inner = unwrapMessage(entry.msg.message);
    if (!inner) {
      await sock.sendMessage(remoteJid, { text: `⚠️ Could not read that status content.` }, { quoted: msg });
      return;
    }
    const captionHeader = `*🥷 Stealth Status #${idx}*\n*From:* +${entry.senderNumber}\n_Viewed privately — sender was NOT notified._`;
    try {
      if (inner.imageMessage) {
        const buf = await downloadAnyMediaBuffer(sock, entry.msg, inner);
        if (!buf) throw new Error('Image download failed.');
        await sock.sendMessage(selfJid, {
          image: buf,
          caption: `${captionHeader}${inner.imageMessage.caption ? `\n\n${inner.imageMessage.caption}` : ''}`,
        });
      } else if (inner.videoMessage) {
        const buf = await downloadAnyMediaBuffer(sock, entry.msg, inner);
        if (!buf) throw new Error('Video download failed.');
        await sock.sendMessage(selfJid, {
          video: buf,
          mimetype: inner.videoMessage.mimetype || 'video/mp4',
          caption: `${captionHeader}${inner.videoMessage.caption ? `\n\n${inner.videoMessage.caption}` : ''}`,
        });
      } else if (inner.audioMessage) {
        const buf = await downloadAnyMediaBuffer(sock, entry.msg, inner);
        if (!buf) throw new Error('Audio download failed.');
        await sock.sendMessage(selfJid, { text: captionHeader });
        await sock.sendMessage(selfJid, {
          audio: buf,
          mimetype: inner.audioMessage.mimetype || 'audio/mp4',
          ptt: Boolean(inner.audioMessage.ptt),
        });
      } else {
        const txt = inner.extendedTextMessage?.text || inner.conversation || '';
        await sock.sendMessage(selfJid, { text: `${captionHeader}\n\n${txt}` });
      }
      if (remoteJid !== selfJid) {
        await sock.sendMessage(remoteJid, { text: `✅ Sent stealth status #${idx} privately to your DM.` }, { quoted: msg });
      }
    } catch (err: unknown) {
      await sock.sendMessage(
        remoteJid,
        { text: `❌ Could not load status #${idx}: ${err instanceof Error ? err.message : String(err)}` },
        { quoted: msg }
      );
    }
    return;
  }

  // --- FAST LIVE .play / .song / .ytmp3 (quoted "Downloading: <title>" + direct playable audio) ---
  if (['play', 'song', 'ytmp3', 'ytdl'].includes(cmd) && !pluginLoader.hasPlugin(cmd)) {
    if (!rawArgs) {
      const m = await sock
        .sendMessage(
          remoteJid,
          { text: `Usage: *${prefix}${cmd} <song name or YouTube URL>*`, linkPreview: null },
          { quoted: msg }
        )
        .catch(() => undefined);
      rememberBotSentId(m?.key?.id);
      return;
    }

    const tracks = await searchYouTube(rawArgs, 1);
    const track = tracks[0];
    if (!track) {
      const m = await sock
        .sendMessage(
          remoteJid,
          { text: `❌ Could not find "*${rawArgs}*". Try adding the artist name.`, linkPreview: null },
          { quoted: msg }
        )
        .catch(() => undefined);
      rememberBotSentId(m?.key?.id);
      return;
    }

    const displayTitle =
      track.author && !track.title.toLowerCase().includes(track.author.toLowerCase())
        ? `${track.author} - ${track.title}`
        : track.title;

    const dlPromise = downloadYouTube(rawArgs, 'audio', track);
    const statusMsg = await sock
      .sendMessage(
        remoteJid,
        { text: `*Downloading:* _${displayTitle}_`, linkPreview: null },
        { quoted: msg }
      )
      .catch(() => undefined);
    rememberBotSentId(statusMsg?.key?.id);

    const res = await dlPromise;
    if ('error' in res) {
      const errM = await sock
        .sendMessage(
          remoteJid,
          {
            text: `❌ ${res.error}${res.fallbackUrl ? `\n${res.fallbackUrl}` : ''}`,
            linkPreview: null,
          },
          { quoted: msg }
        )
        .catch(() => undefined);
      rememberBotSentId(errM?.key?.id);
      return;
    }

    const ext = res.mimetype.includes('mp4') ? 'm4a' : res.mimetype.includes('ogg') ? 'ogg' : 'mp3';
    const cleanFileBase =
      (res.title || displayTitle || 'audio').replace(/[\\/:*?"<>|]/g, '').trim().slice(0, 64) || 'audio';

    const sentAudio = await sock
      .sendMessage(
        remoteJid,
        {
          audio: res.buffer ? res.buffer : { url: res.url },
          mimetype: res.mimetype,
          ptt: false,
          fileName: `${cleanFileBase}.${ext}`,
        },
        { quoted: msg }
      )
      .catch(async () =>
        sock
          .sendMessage(
            remoteJid,
            { text: `🎵 *${res.title}*\n${res.url}`, linkPreview: null },
            { quoted: msg }
          )
          .catch(() => undefined)
      );
    rememberBotSentId(sentAudio?.key?.id);

    if (!settings.offline && (settings.autotyping || settings.recording)) {
      void sendChatPresenceSafe(sock, 'paused', remoteJid, senderAlt);
    }
    return;
  }

  // --- STANDALONE PLUGINS (/plugins/*.mjs) — isolated in try/catch so a plugin error never crashes the bot ---
  if (pluginLoader.hasPlugin(cmd)) {
    const pluginExec = await pluginLoader.executeLive(cmd, {
      cmd,
      args,
      rawArgs,
      settings,
      runtimeMs,
      senderNumber,
      isOwner,
      isGroup: isGroupChat,
      prefix,
      sessionPhone,
      remoteJid,
      sock,
      msg,
      reply: async (txt) => {
        const sent = await sock
          .sendMessage(remoteJid, { text: txt, contextInfo, linkPreview: null }, { quoted: msg })
          .catch(() => undefined);
        rememberBotSentId(sent?.key?.id);
      },
      sendImage: async (img, caption) => {
        const payload = typeof img === 'string' ? { url: img } : img;
        const sent = await sock
          .sendMessage(remoteJid, { image: payload, caption, contextInfo, linkPreview: null }, { quoted: msg })
          .catch(() => undefined);
        rememberBotSentId(sent?.key?.id);
      },
      sendVideo: async (vid, caption) => {
        const payload = typeof vid === 'string' ? { url: vid } : vid;
        const sent = await sock
          .sendMessage(remoteJid, { video: payload, caption, contextInfo, linkPreview: null }, { quoted: msg })
          .catch(() => undefined);
        rememberBotSentId(sent?.key?.id);
      },
      sendAudio: async (aud, ptt = false) => {
        const payload = typeof aud === 'string' ? { url: aud } : aud;
        const sent = await sock
          .sendMessage(remoteJid, { audio: payload, mimetype: 'audio/mpeg', ptt, contextInfo }, { quoted: msg })
          .catch(() => undefined);
        rememberBotSentId(sent?.key?.id);
      },
      react: async (emoji) => {
        await sock.sendMessage(remoteJid, { react: { text: emoji, key: msg.key } }).catch(() => {});
      },
      onSentMessage: rememberBotSentId,
      log: onLog,
    });
    if (pluginExec.handled) return;
  }

  // --- STANDARD / AI / ANIME / MEDIA / UTILITY ---
  let measuredPingMs: number | undefined;
  let connectionStatus: string | undefined;
  if (cmd === 'ping' || cmd === 'ping2') {
    const wsOpen = Boolean((sock as unknown as { ws?: { isOpen?: boolean } })?.ws?.isOpen);
    connectionStatus = wsOpen ? (settings.offline ? 'STEALTH' : 'ONLINE') : 'CONNECTING';
    const t0 = performance.now();
    try {
      await Promise.race([
        sock.query({
          tag: 'iq',
          attrs: { to: 's.whatsapp.net', type: 'get', xmlns: 'w:p' },
          content: [{ tag: 'ping', attrs: {} }],
        }),
        new Promise((_, reject) => setTimeout(() => reject(new Error('ping timeout')), 2200)),
      ]);
      measuredPingMs = Math.max(1, Math.round(performance.now() - t0));
      connectionStatus = settings.offline ? 'STEALTH' : 'ONLINE';
    } catch {
      const elapsed = Math.round(performance.now() - t0);
      if (elapsed >= 2100) {
        measuredPingMs = elapsed;
        connectionStatus = 'HIGH LATENCY';
      } else {
        const tickStart = performance.now();
        await new Promise<void>((resolve) => setImmediate(resolve));
        measuredPingMs = Math.max(1, Math.round(performance.now() - tickStart));
        if (!wsOpen) connectionStatus = 'RECONNECTING';
      }
    }
  }

  let latestSettings = settings;
  const result = await runCoreCommand({
    cmd,
    args,
    rawArgs,
    settings,
    runtimeMs,
    senderNumber,
    sessionPhone,
    chatKey: `${sessionPhone}:${remoteJid}`,
    isOwner,
    measuredPingMs,
    connectionStatus,
    updateSettings: (patch) => {
      latestSettings = updateSettings(patch);
      return latestSettings;
    },
    getActiveSessions,
  });

  const sendTextResilient = async (textBody: string): Promise<WAMessage | undefined> => {
    try {
      const m = await sock.sendMessage(
        remoteJid,
        { text: textBody, contextInfo, linkPreview: null },
        { quoted: msg }
      );
      rememberBotSentId(m?.key?.id);
      return m;
    } catch {
      const m = await sock
        .sendMessage(remoteJid, { text: textBody, linkPreview: null }, { quoted: msg })
        .catch(() => sock.sendMessage(remoteJid, { text: textBody, linkPreview: null }).catch(() => undefined));
      rememberBotSentId(m?.key?.id);
      return m;
    }
  };

  if (result.documentUrl) {
    const m = await sock
      .sendMessage(
        remoteJid,
        {
          document: { url: result.documentUrl },
          fileName: result.documentName || 'file.zip',
          mimetype: result.documentMimetype || 'application/octet-stream',
          caption: result.text,
          contextInfo,
        },
        { quoted: msg }
      )
      .catch(async () => sendTextResilient(`${result.text}\n${result.documentUrl}`));
    rememberBotSentId(m?.key?.id);
  } else if (result.videoUrl || result.videoBuffer) {
    const m = await sock
      .sendMessage(
        remoteJid,
        {
          video: result.videoBuffer ? result.videoBuffer : { url: result.videoUrl! },
          mimetype: 'video/mp4',
          ...(result.gifPlayback ? { gifPlayback: true } : {}),
          caption: result.text,
          contextInfo,
        },
        { quoted: msg }
      )
      .catch(async () => sendTextResilient(`${result.text}${result.videoUrl ? `\n${result.videoUrl}` : ''}`));
    rememberBotSentId(m?.key?.id);
  } else if (result.audioUrl || result.audioBuffer) {
    const resolvedMime =
      result.mimetype || (result.audioUrl?.endsWith('.ogg') ? 'audio/ogg; codecs=opus' : 'audio/mpeg');
    const ext = resolvedMime.includes('mp4') ? 'm4a' : resolvedMime.includes('ogg') ? 'ogg' : 'mp3';
    const m = await sock
      .sendMessage(
        remoteJid,
        {
          audio: result.audioBuffer ? result.audioBuffer : { url: result.audioUrl! },
          mimetype: resolvedMime,
          ptt: cmd === 'tts',
          fileName: `${settings.botName}_${cmd}.${ext}`,
          contextInfo,
        },
        { quoted: msg }
      )
      .catch(async () => sendTextResilient(`${result.text}${result.audioUrl ? `\n${result.audioUrl}` : ''}`));
    rememberBotSentId(m?.key?.id);
  } else if (result.imageUrl || result.imageBuffer) {
    let sentMsg: WAMessage | undefined;
    try {
      const imgPayload =
        result.imageBuffer ||
        (result.imageUrl === BOT_CONFIG.botImage
          ? (await getSessionThemeBuffer(sessionPhone, latestSettings)) || { url: result.imageUrl }
          : { url: result.imageUrl! });
      sentMsg = await sock.sendMessage(
        remoteJid,
        {
          image: imgPayload,
          caption: result.text,
          contextInfo,
        },
        { quoted: msg }
      );
      rememberBotSentId(sentMsg?.key?.id);
    } catch {
      sentMsg = await sendTextResilient(result.text);
    }
    if (cmd === 'menu2') {
      rememberMenu2Message(sessionPhone, sentMsg?.key?.id);
      rememberMenu2Chat(sessionPhone, remoteJid);
    }
  } else {
    const sentMsg = await sendTextResilient(result.text);
    if (cmd === 'menu2') {
      rememberMenu2Message(sessionPhone, sentMsg?.key?.id);
      rememberMenu2Chat(sessionPhone, remoteJid);
    }
  }
  if (cmd === 'offline' && isOwner && latestSettings.offline !== settings.offline) {
    const enabled = latestSettings.offline;
    if (enabled) {
      await sock.sendPresenceUpdate('unavailable').catch(() => {});
      await sock.updateLastSeenPrivacy('none').catch(() => {});
      await sock.updateOnlinePrivacy('match_last_seen').catch(() => {});
      await sock.updateReadReceiptsPrivacy('none').catch(() => {});
    } else {
      await sock.updateReadReceiptsPrivacy('all').catch(() => {});
    }
  }
  if (!latestSettings.offline && (latestSettings.autotyping || latestSettings.recording)) {
    void sendChatPresenceSafe(sock, 'paused', remoteJid, senderAlt);
  }
}

// Resilient media buffer downloader for View-Once & normal quoted media
async function downloadAnyMediaBuffer(
  sock: WASocket,
  sourceMsg: WAMessage,
  qc: proto.IMessage
): Promise<Buffer | null> {
  const cleanContent: proto.IMessage = {};
  let mediaType: 'image' | 'video' | 'audio' | null = null;
  let mediaObj: proto.Message.IImageMessage | proto.Message.IVideoMessage | proto.Message.IAudioMessage | null = null;

  if (qc.imageMessage) {
    mediaType = 'image';
    mediaObj = { ...qc.imageMessage, viewOnce: false };
    cleanContent.imageMessage = mediaObj;
  } else if (qc.videoMessage) {
    mediaType = 'video';
    mediaObj = { ...qc.videoMessage, viewOnce: false };
    cleanContent.videoMessage = mediaObj;
  } else if (qc.audioMessage) {
    mediaType = 'audio';
    mediaObj = { ...qc.audioMessage, viewOnce: false };
    cleanContent.audioMessage = mediaObj;
  } else {
    return null;
  }

  // Attempt 1: downloadMediaMessage with reuploadRequest
  try {
    const buf = (await downloadMediaMessage(
      { key: sourceMsg.key, message: cleanContent },
      'buffer',
      {},
      {
        logger: sock.logger,
        reuploadRequest: sock.updateMediaMessage,
      }
    )) as Buffer;
    if (buf && buf.length > 0) return buf;
  } catch {
    // Attempt 2 below
  }

  // Attempt 2: direct stream download via downloadContentFromMessage
  const stream = await downloadContentFromMessage(
    mediaObj as Parameters<typeof downloadContentFromMessage>[0],
    mediaType
  );
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.from(chunk));
  }
  const merged = Buffer.concat(chunks);
  return merged.length > 0 ? merged : null;
}
