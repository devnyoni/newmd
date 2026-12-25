import crypto from 'crypto';
import os from 'os';
import QRCode from 'qrcode';
import { BOT_CONFIG, type BotSessionSettings, formatRuntime } from '../shared/botData.ts';
import { askBotAI } from './gemini.ts';

export interface ExtraCommandReply {
  text: string;
  imageUrl?: string;
  imageBuffer?: Buffer;
}

const pick = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];

async function fetchJson<T>(url: string, timeoutMs = 8000): Promise<T> {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'XERO-MD/7.0' },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as T;
}

async function fetchText(url: string, timeoutMs = 8000): Promise<string> {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'XERO-MD/7.0' },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return await res.text();
}

// ============================================================
// LIGHTWEIGHT BOUNDED GAME STATE & LEADERBOARD (LOW RAM)
// ============================================================
interface ActiveQuiz {
  kind: 'trivia' | 'math' | 'riddle' | 'scramble' | 'flag' | 'emoji' | 'anagram';
  answer: string;
  displayAnswer: string;
  points: number;
  hint?: string;
}

interface ActiveTTT {
  board: string[]; // 9 cells: '1'..'9' | 'X' | 'O'
}

interface ActiveHangman {
  word: string;
  guessed: string[];
  wrong: number;
}

interface ActiveGuess {
  secret: number;
  tries: number;
}

interface ChatGameState {
  quiz?: ActiveQuiz;
  ttt?: ActiveTTT;
  hangman?: ActiveHangman;
  guess?: ActiveGuess;
  updatedAt: number;
}

const MAX_GAME_CHATS = 200;
const gameStates = new Map<string, ChatGameState>();
const scoreBoard = new Map<string, { points: number; wins: number }>();

function getGame(chatKey: string): ChatGameState {
  let st = gameStates.get(chatKey);
  if (!st) {
    st = { updatedAt: Date.now() };
    gameStates.set(chatKey, st);
    while (gameStates.size > MAX_GAME_CHATS) {
      const oldest = gameStates.keys().next().value;
      if (oldest === undefined) break;
      gameStates.delete(oldest);
    }
  } else {
    st.updatedAt = Date.now();
  }
  return st;
}

function addScore(playerId: string, pts: number) {
  const cur = scoreBoard.get(playerId) || { points: 0, wins: 0 };
  cur.points += pts;
  if (pts > 0) cur.wins += 1;
  scoreBoard.set(playerId, cur);
  if (scoreBoard.size > 400) {
    const oldest = scoreBoard.keys().next().value;
    if (oldest !== undefined) scoreBoard.delete(oldest);
  }
}

function renderTTTBoard(board: string[]): string {
  const sym = (c: string) => (c === 'X' ? '❌' : c === 'O' ? '⭕' : `${c}️⃣`);
  return [
    `${sym(board[0])} │ ${sym(board[1])} │ ${sym(board[2])}`,
    `───┼───┼───`,
    `${sym(board[3])} │ ${sym(board[4])} │ ${sym(board[5])}`,
    `───┼───┼───`,
    `${sym(board[6])} │ ${sym(board[7])} │ ${sym(board[8])}`,
  ].join('\n');
}

function checkTTTWinner(b: string[]): string | null {
  const lines = [
    [0, 1, 2], [3, 4, 5], [6, 7, 8],
    [0, 3, 6], [1, 4, 7], [2, 5, 8],
    [0, 4, 8], [2, 4, 6],
  ];
  for (const [a, c, d] of lines) {
    if (b[a] === b[c] && b[c] === b[d]) return b[a];
  }
  return b.every((x) => x === 'X' || x === 'O') ? 'DRAW' : null;
}

function decodeHtml(s: string): string {
  return s
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

const RIDDLES: Array<[string, string]> = [
  ['I speak without a mouth and hear without ears. What am I?', 'echo'],
  ['The more you take, the more you leave behind. What am I?', 'footsteps'],
  ['What has keys that open no locks?', 'piano'],
  ['What has hands, but can not clap?', 'clock'],
  ['What gets wet while drying?', 'towel'],
  ['What has to be broken before you can use it?', 'egg'],
  ['What goes up but never comes down?', 'age'],
  ['What has a head and a tail, but no body?', 'coin'],
  ['What can you catch, but not throw?', 'cold'],
  ['What runs all around a backyard, yet never moves?', 'fence'],
];

const WORDS_LIST = [
  'tanzania', 'serengeti', 'kilimanjaro', 'zanzibar', 'javascript',
  'whatsapp', 'heroku', 'diamond', 'champion', 'internet', 'galaxy',
  'developer', 'robotics', 'treasure', 'volcano', 'keyboard', 'football',
  'butterfly', 'notebook', 'calendar',
];

const ANAGRAMS: Array<[string, string]> = [
  ['listen', 'silent'],
  ['earth', 'heart'],
  ['elbow', 'below'],
  ['state', 'taste'],
  ['night', 'thing'],
  ['angel', 'glean'],
  ['peach', 'cheap'],
  ['bread', 'beard'],
];

const FLAGS_QUIZ: Array<[string, string]> = [
  ['🇹🇿', 'tanzania'], ['🇰🇪', 'kenya'], ['🇺🇬', 'uganda'], ['🇳🇬', 'nigeria'],
  ['🇿🇦', 'south africa'], ['🇪🇬', 'egypt'], ['🇬🇭', 'ghana'], ['🇲🇦', 'morocco'],
  ['🇧🇷', 'brazil'], ['🇯🇵', 'japan'], ['🇰🇷', 'south korea'], ['🇩🇪', 'germany'],
  ['🇫🇷', 'france'], ['🇬🇧', 'united kingdom'], ['🇺🇸', 'united states'], ['🇮🇳', 'india'],
  ['🇨🇦', 'canada'], ['🇦🇺', 'australia'], ['🇮🇹', 'italy'], ['🇪🇸', 'spain'],
];

const EMOJI_QUIZ: Array<[string, string]> = [
  ['🦁👑', 'lion king'],
  ['🕷️🧑', 'spiderman'],
  ['🦇🧑', 'batman'],
  ['❄️👸', 'frozen'],
  ['🚢🧊💔', 'titanic'],
  ['⚡👓🧙', 'harry potter'],
  ['🐼🥋', 'kung fu panda'],
  ['🐟🔍', 'finding nemo'],
  ['🏴‍☠️💎', 'pirates'],
  ['⚽🌍🏆', 'world cup'],
];

const FALLBACK_TRIVIA: Array<{ q: string; opts: string[]; ans: string }> = [
  { q: 'Which planet is known as the Red Planet?', opts: ['Venus', 'Mars', 'Jupiter', 'Mercury'], ans: 'mars' },
  { q: 'What is the capital city of Tanzania?', opts: ['Dar es Salaam', 'Arusha', 'Dodoma', 'Mwanza'], ans: 'dodoma' },
  { q: 'Which ocean is the largest on Earth?', opts: ['Atlantic', 'Indian', 'Arctic', 'Pacific'], ans: 'pacific' },
  { q: 'Who wrote "Romeo and Juliet"?', opts: ['Dickens', 'Shakespeare', 'Tolstoy', 'Twain'], ans: 'shakespeare' },
  { q: 'How many minutes are in one full day?', opts: ['1240', '1440', '1600', '1320'], ans: '1440' },
];

const INSULTS = [
  'You bring everyone so much joy… when you leave the group.',
  'I would agree with you, but then we would both be wrong.',
  'You have something on your chin… no, the third one down.',
  'You are like a cloud. When you disappear, it is a sunny day.',
  'Your Wi-Fi signal has better stability than your logic.',
];

const STATUS_QUOTES = [
  'Silence is louder when success starts talking.',
  'Build in private, shock them in public.',
  'Consistency beats talent when talent gets lazy.',
  'Focus on your lane — traffic there is always lighter.',
  'Small daily steps create unstoppable momentum.',
];

const POLL_IDEAS = [
  'Best East African music genre? | Bongo Flava | Amapiano | Afrobeats | Hip-Hop',
  'Android or iPhone? | Android | iPhone | Both',
  'Favorite time of day? | Morning | Afternoon | Night',
  'Coffee or Chai? | Coffee | Chai | Juice',
];

const HANGMAN_STAGES = [
  '```\n +---+\n     |\n     |\n     |\n    ===```',
  '```\n +---+\n O   |\n     |\n     |\n    ===```',
  '```\n +---+\n O   |\n |   |\n     |\n    ===```',
  '```\n +---+\n O   |\n/|   |\n     |\n    ===```',
  '```\n +---+\n O   |\n/|\\  |\n     |\n    ===```',
  '```\n +---+\n O   |\n/|\\  |\n/    |\n    ===```',
  '```\n +---+\n O   |\n/|\\  |\n/ \\  |\n    ===```',
];

function scrambleWord(word: string): string {
  const arr = word.split('');
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  const out = arr.join('');
  return out === word ? arr.reverse().join('') : out;
}

// ============================================================
// SAFE ARITHMETIC EVALUATOR (NO eval / NO new Function!)
// ============================================================
function safeEvalMath(expr: string): number {
  const tokens = expr.replace(/\s+/g, '').replace(/×/g, '*').replace(/÷/g, '/').match(/(\d+(?:\.\d+)?|[+\-*/%^()])/g);
  if (!tokens || tokens.join('') !== expr.replace(/\s+/g, '').replace(/×/g, '*').replace(/÷/g, '/')) {
    throw new Error('Invalid characters in expression.');
  }
  let pos = 0;
  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  function parseExpr(): number {
    let left = parseTerm();
    while (peek() === '+' || peek() === '-') {
      const op = consume();
      const right = parseTerm();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseTerm(): number {
    let left = parsePower();
    while (peek() === '*' || peek() === '/' || peek() === '%') {
      const op = consume();
      const right = parsePower();
      if (op === '*') left *= right;
      else if (op === '/') {
        if (right === 0) throw new Error('Cannot divide by zero.');
        left /= right;
      } else left %= right;
    }
    return left;
  }

  function parsePower(): number {
    let base = parsePrimary();
    if (peek() === '^') {
      consume();
      const exp = parsePower();
      base = Math.pow(base, exp);
    }
    return base;
  }

  function parsePrimary(): number {
    const t = peek();
    if (t === '-') {
      consume();
      return -parsePrimary();
    }
    if (t === '+') {
      consume();
      return parsePrimary();
    }
    if (t === '(') {
      consume();
      const val = parseExpr();
      if (consume() !== ')') throw new Error('Mismatched parentheses.');
      return val;
    }
    if (t && /^\d/.test(t)) {
      consume();
      return parseFloat(t);
    }
    throw new Error('Unexpected token.');
  }

  const res = parseExpr();
  if (pos !== tokens.length || !Number.isFinite(res)) {
    throw new Error('Invalid math expression.');
  }
  return res;
}

const MORSE_MAP: Record<string, string> = {
  a: '.-', b: '-...', c: '-.-.', d: '-..', e: '.', f: '..-.', g: '--.', h: '....',
  i: '..', j: '.---', k: '-.-', l: '.-..', m: '--', n: '-.', o: '---', p: '.--.',
  q: '--.-', r: '.-.', s: '...', t: '-', u: '..-', v: '...-', w: '.--', x: '-..-',
  y: '-.--', z: '--..', '0': '-----', '1': '.----', '2': '..---', '3': '...--',
  '4': '....-', '5': '.....', '6': '-....', '7': '--...', '8': '---..', '9': '----.',
  ' ': '/',
};
const MORSE_REV: Record<string, string> = Object.fromEntries(
  Object.entries(MORSE_MAP).map(([k, v]) => [v, k])
);

const ZALGO_UP = ['\u030d', '\u030e', '\u0304', '\u0305', '\u033f', '\u0311', '\u0306', '\u0310'];
const ZALGO_DOWN = ['\u0316', '\u0317', '\u0318', '\u0319', '\u031c', '\u031d', '\u031e', '\u031f'];

// ============================================================
// MAIN DISPATCHER FOR EXTRA COMMANDS (RETURNS null IF UNHANDLED)
// ============================================================
export async function runExtraCommand(params: {
  cmd: string;
  args: string[];
  rawArgs: string;
  settings: BotSessionSettings;
  runtimeMs: number;
  senderNumber?: string;
  chatKey?: string;
}): Promise<ExtraCommandReply | null> {
  const { cmd, args, rawArgs, settings, runtimeMs, senderNumber } = params;
  const p = settings.prefix;
  const player = senderNumber || settings.ownerNumber;
  const chatKey = params.chatKey || `sim:${player}`;

  // -------------------- AI HELPERS --------------------
  if (['summarize', 'translate', 'explain', 'code'].includes(cmd)) {
    if (!rawArgs) {
      return { text: `Usage: *${p}${cmd} <your text>*` };
    }
    const promptMap: Record<string, string> = {
      summarize: `Summarize the following clearly in 3-5 short bullet points:\n\n${rawArgs}`,
      translate: `Translate the following text clearly (detect language; if Swahili translate to English, otherwise translate to Swahili unless another language is specified):\n\n${rawArgs}`,
      explain: `Explain the following simply and clearly for a beginner:\n\n${rawArgs}`,
      code: `Write clean, concise working code for this request (brief explanation only):\n\n${rawArgs}`,
    };
    try {
      const answer = await askBotAI(cmd, promptMap[cmd]);
      return { text: `*╭┈〔 ${cmd.toUpperCase()} AI 〕┈⊷*\n${answer}\n*╰───────────────────⊷*` };
    } catch (err: unknown) {
      return { text: `AI error: ${err instanceof Error ? err.message : String(err)}` };
    }
  }

  // -------------------- EXTRA ANIME --------------------
  if (['husbando', 'kitsune', 'shinobu', 'pokeimg', 'foxgirl', 'neko2'].includes(cmd)) {
    const endpointMap: Record<string, string[]> = {
      husbando: ['https://nekos.best/api/v2/husbando'],
      kitsune: ['https://nekos.best/api/v2/kitsune'],
      shinobu: ['https://api.waifu.pics/sfw/shinobu'],
      pokeimg: ['https://api.waifu.pics/sfw/poke'],
      foxgirl: ['https://nekos.best/api/v2/kitsune'],
      neko2: ['https://nekos.best/api/v2/neko', 'https://api.waifu.pics/sfw/neko'],
    };
    for (const url of endpointMap[cmd]) {
      try {
        const data = await fetchJson<{ url?: string; results?: Array<{ url?: string }> }>(url);
        const imgUrl = data.url || data.results?.[0]?.url;
        if (imgUrl) return { text: `*${settings.botName}* — ${cmd}`, imageUrl: imgUrl };
      } catch {
        // try next
      }
    }
    return { text: `Anime server busy for *${p}${cmd}*. Please try again.` };
  }

  // -------------------- GAMES --------------------
  if (cmd === 'ttt') {
    const st = getGame(chatKey);
    st.ttt = { board: ['1', '2', '3', '4', '5', '6', '7', '8', '9'] };
    return {
      text: [
        `*🎮 TIC-TAC-TOE (You ❌ vs Bot ⭕)*`,
        '',
        renderTTTBoard(st.ttt.board),
        '',
        `Play with *${p}move 1* to *${p}move 9*!`,
      ].join('\n'),
    };
  }

  if (cmd === 'move') {
    const st = getGame(chatKey);
    if (!st.ttt) return { text: `No active Tic-Tac-Toe game. Start one with *${p}ttt*!` };
    const slot = parseInt(args[0] || '', 10) - 1;
    if (isNaN(slot) || slot < 0 || slot > 8 || st.ttt.board[slot] === 'X' || st.ttt.board[slot] === 'O') {
      return { text: `Pick an open number from *1–9*:\n\n${renderTTTBoard(st.ttt.board)}` };
    }
    st.ttt.board[slot] = 'X';
    let win = checkTTTWinner(st.ttt.board);
    if (win) {
      const boardText = renderTTTBoard(st.ttt.board);
      st.ttt = undefined;
      if (win === 'X') {
        addScore(player, 20);
        return { text: `🎉 *YOU WIN! (+20 pts)*\n\n${boardText}` };
      }
      return { text: `🤝 *It's a DRAW!*\n\n${boardText}` };
    }
    // Simple smart bot move: win, block, center, or random open
    const empty = st.ttt.board.map((v, i) => (v !== 'X' && v !== 'O' ? i : -1)).filter((i) => i >= 0);
    let pickIdx = empty.includes(4) ? 4 : pick(empty);
    for (const sym of ['O', 'X']) {
      for (const i of empty) {
        const copy = [...st.ttt.board];
        copy[i] = sym;
        if (checkTTTWinner(copy) === sym) {
          pickIdx = i;
          break;
        }
      }
    }
    st.ttt.board[pickIdx] = 'O';
    win = checkTTTWinner(st.ttt.board);
    const boardText = renderTTTBoard(st.ttt.board);
    if (win) {
      st.ttt = undefined;
      if (win === 'O') return { text: `🤖 *BOT WINS!*\n\n${boardText}\n\nRematch: *${p}ttt*` };
      return { text: `🤝 *It's a DRAW!*\n\n${boardText}\n\nRematch: *${p}ttt*` };
    }
    return { text: `*Bot played #${pickIdx + 1}*\n\n${boardText}\n\nYour turn: *${p}move <1-9>*` };
  }

  if (cmd === 'trivia') {
    const st = getGame(chatKey);
    try {
      const data = await fetchJson<{ results?: Array<{ question: string; correct_answer: string; incorrect_answers: string[]; category: string }> }>(
        'https://opentdb.com/api.php?amount=1&type=multiple',
        6000
      );
      const q = data.results?.[0];
      if (q) {
        const correct = decodeHtml(q.correct_answer);
        const options = [...q.incorrect_answers.map(decodeHtml), correct].sort(() => Math.random() - 0.5);
        st.quiz = { kind: 'trivia', answer: correct.toLowerCase(), displayAnswer: correct, points: 15 };
        return {
          text: [
            `*🧠 TRIVIA (${decodeHtml(q.category)})*`,
            '',
            decodeHtml(q.question),
            '',
            ...options.map((o, i) => `${i + 1}. ${o}`),
            '',
            `Reply with *${p}ans <answer>* (+15 pts)`,
          ].join('\n'),
        };
      }
    } catch {
      // use fallback
    }
    const fb = pick(FALLBACK_TRIVIA);
    st.quiz = { kind: 'trivia', answer: fb.ans, displayAnswer: fb.ans.toUpperCase(), points: 15 };
    return {
      text: [
        `*🧠 TRIVIA*`,
        '',
        fb.q,
        '',
        ...fb.opts.map((o, i) => `${i + 1}. ${o}`),
        '',
        `Reply with *${p}ans <answer>* (+15 pts)`,
      ].join('\n'),
    };
  }

  if (cmd === 'mathquiz') {
    const st = getGame(chatKey);
    const ops = ['+', '-', '*'];
    const op = pick(ops);
    const a = op === '*' ? Math.floor(Math.random() * 12) + 2 : Math.floor(Math.random() * 50) + 5;
    const b = op === '*' ? Math.floor(Math.random() * 12) + 2 : Math.floor(Math.random() * 40) + 3;
    const ans = op === '+' ? a + b : op === '-' ? a - b : a * b;
    st.quiz = { kind: 'math', answer: String(ans), displayAnswer: String(ans), points: 10 };
    return { text: `*➗ MATH QUIZ*\n\nWhat is *${a} ${op} ${b}*?\n\nReply: *${p}ans <number>* (+10 pts)` };
  }

  if (cmd === 'riddle') {
    const st = getGame(chatKey);
    const [q, a] = pick(RIDDLES);
    st.quiz = { kind: 'riddle', answer: a.toLowerCase(), displayAnswer: a, points: 15 };
    return { text: `*🧩 RIDDLE*\n\n${q}\n\nReply: *${p}ans <word>* (+15 pts)` };
  }

  if (cmd === 'scramble') {
    const st = getGame(chatKey);
    const word = pick(WORDS_LIST);
    st.quiz = { kind: 'scramble', answer: word, displayAnswer: word, points: 12 };
    return { text: `*🔤 WORD SCRAMBLE*\n\nUnscramble: *${scrambleWord(word).toUpperCase()}*\n\nReply: *${p}ans <word>* (+12 pts)` };
  }

  if (cmd === 'anagram') {
    const st = getGame(chatKey);
    const [from, to] = pick(ANAGRAMS);
    st.quiz = { kind: 'anagram', answer: to, displayAnswer: to, points: 12 };
    return { text: `*🔁 ANAGRAM*\n\nRearrange all letters of *${from.toUpperCase()}* to form a different word!\n\nReply: *${p}ans <word>* (+12 pts)` };
  }

  if (cmd === 'flag') {
    const st = getGame(chatKey);
    const [emoji, country] = pick(FLAGS_QUIZ);
    st.quiz = { kind: 'flag', answer: country.toLowerCase(), displayAnswer: country.toUpperCase(), points: 15 };
    return { text: `*🌍 GUESS THE FLAG*\n\n${emoji}\n\nReply: *${p}ans <country>* (+15 pts)` };
  }

  if (cmd === 'emojiq') {
    const st = getGame(chatKey);
    const [emojis, phrase] = pick(EMOJI_QUIZ);
    st.quiz = { kind: 'emoji', answer: phrase.toLowerCase(), displayAnswer: phrase.toUpperCase(), points: 15 };
    return { text: `*🎬 EMOJI QUIZ*\n\nGuess the movie/phrase: ${emojis}\n\nReply: *${p}ans <answer>* (+15 pts)` };
  }

  if (cmd === 'ans') {
    const st = getGame(chatKey);
    if (!st.quiz) {
      return { text: `No active quiz! Try *${p}trivia*, *${p}riddle*, *${p}scramble*, *${p}flag*, or *${p}mathquiz*.` };
    }
    if (!rawArgs) return { text: `Usage: *${p}ans <your answer>*` };
    const guess = rawArgs.trim().toLowerCase();
    if (guess === st.quiz.answer || (st.quiz.answer.length >= 4 && guess.includes(st.quiz.answer))) {
      const pts = st.quiz.points;
      const disp = st.quiz.displayAnswer;
      st.quiz = undefined;
      addScore(player, pts);
      return { text: `✅ *CORRECT!* The answer is *${disp}*!\n+${pts} points added to *+${player}*.` };
    }
    return { text: `❌ Not quite! Try again or start a new game with *${p}resetgame*.` };
  }

  if (cmd === 'guess') {
    const st = getGame(chatKey);
    if (!args[0] || !st.guess) {
      const secret = Math.floor(Math.random() * 50) + 1;
      st.guess = { secret, tries: 0 };
      if (!args[0]) {
        return { text: `*🎯 GUESS THE NUMBER (1–50)*\nI picked a number between *1* and *50*.\nSend *${p}guess <number>*!` };
      }
    }
    const n = parseInt(args[0], 10);
    if (isNaN(n) || n < 1 || n > 50) return { text: `Enter a number between *1* and *50*.` };
    st.guess.tries += 1;
    if (n === st.guess.secret) {
      const tries = st.guess.tries;
      st.guess = undefined;
      addScore(player, Math.max(5, 25 - tries * 2));
      return { text: `🎉 *BINGO!* It was *${n}* — solved in *${tries}* tries!` };
    }
    return { text: n < st.guess.secret ? `⬆️ Higher than *${n}*! (Try #${st.guess.tries})` : `⬇️ Lower than *${n}*! (Try #${st.guess.tries})` };
  }

  if (cmd === 'rps') {
    const choices = ['rock', 'paper', 'scissors'];
    const icons: Record<string, string> = { rock: '🪨', paper: '📄', scissors: '✂️' };
    const user = (args[0] || '').toLowerCase();
    if (!choices.includes(user)) {
      return { text: `Usage: *${p}rps rock*, *${p}rps paper*, or *${p}rps scissors*` };
    }
    const bot = pick(choices);
    let outcome = 'DRAW 🤝';
    if (
      (user === 'rock' && bot === 'scissors') ||
      (user === 'paper' && bot === 'rock') ||
      (user === 'scissors' && bot === 'paper')
    ) {
      outcome = 'YOU WIN! (+10 pts) 🎉';
      addScore(player, 10);
    } else if (user !== bot) {
      outcome = 'BOT WINS! 🤖';
    }
    return { text: `*RPS:* ${icons[user]} ${user} vs ${icons[bot]} ${bot}\nResult: *${outcome}*` };
  }

  if (cmd === 'slots') {
    const syms = ['🍒', '🍋', '🍇', '🔔', '💎', '7️⃣'];
    const a = pick(syms), b = pick(syms), c = pick(syms);
    let msg = 'Better luck next spin!';
    if (a === b && b === c) {
      addScore(player, 50);
      msg = 'JACKPOT!! +50 pts 🎉';
    } else if (a === b || b === c || a === c) {
      addScore(player, 10);
      msg = 'Two match! +10 pts ✨';
    }
    return { text: `*🎰 SLOTS*\n\n╔═════════╗\n║ ${a} │ ${b} │ ${c} ║\n╚═════════╝\n\n*${msg}*` };
  }

  if (cmd === 'flip') {
    const bet = (args[0] || '').toLowerCase();
    const result = Math.random() < 0.5 ? 'heads' : 'tails';
    if (bet === 'heads' || bet === 'tails') {
      const won = bet === result;
      if (won) addScore(player, 8);
      return { text: `🪙 Coin landed on *${result.toUpperCase()}*!\n${won ? '✅ You called it! (+8 pts)' : '❌ Wrong call!'}` };
    }
    return { text: `🪙 Coin flip: *${result.toUpperCase()}*\n_Call it with *${p}flip heads* or *${p}flip tails*._` };
  }

  if (cmd === 'highlow') {
    const cards = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
    const c1 = Math.floor(Math.random() * 13);
    const c2 = Math.floor(Math.random() * 13);
    const guess = (args[0] || '').toLowerCase();
    if (guess !== 'high' && guess !== 'low') {
      return { text: `*🃏 HIGH / LOW*\nUsage: *${p}highlow high* or *${p}highlow low*` };
    }
    const won = (guess === 'high' && c2 >= c1) || (guess === 'low' && c2 <= c1);
    if (won) addScore(player, 10);
    return {
      text: `*🃏 HIGH / LOW*\nFirst: *${cards[c1]}* → Next: *${cards[c2]}*\n${won ? '✅ You won! (+10 pts)' : '❌ You lost!'}`,
    };
  }

  if (cmd === 'blackjack') {
    const draw = () => Math.min(10, Math.floor(Math.random() * 11) + 1);
    const p1 = draw(), p2 = draw(), pTotal = p1 + p2;
    const d1 = draw(), d2 = draw(), dTotal = d1 + d2;
    let res = 'DRAW 🤝';
    if (pTotal === 21 || (pTotal <= 21 && (dTotal > 21 || pTotal > dTotal))) {
      res = 'YOU WIN! (+15 pts) 🎉';
      addScore(player, 15);
    } else if (pTotal !== dTotal) {
      res = 'DEALER WINS! 🃏';
    }
    return { text: `*🃏 BLACKJACK*\nYou: ${p1} + ${p2} = *${pTotal}*\nDealer: ${d1} + ${d2} = *${dTotal}*\n\n*${res}*` };
  }

  if (cmd === 'hangman') {
    const st = getGame(chatKey);
    const word = pick(WORDS_LIST);
    st.hangman = { word, guessed: [], wrong: 0 };
    const masked = word.split('').map(() => '_').join(' ');
    return { text: `*🪢 HANGMAN*\n${HANGMAN_STAGES[0]}\n\nWord: \`${masked}\` (${word.length} letters)\nGuess: *${p}letter a*` };
  }

  if (cmd === 'letter') {
    const st = getGame(chatKey);
    if (!st.hangman) return { text: `No active Hangman game. Start with *${p}hangman*!` };
    const ch = (args[0] || '').toLowerCase().slice(0, 1);
    if (!/^[a-z]$/.test(ch)) return { text: `Send a single letter: *${p}letter a*` };
    if (st.hangman.guessed.includes(ch)) return { text: `You already guessed *${ch}*!` };
    st.hangman.guessed.push(ch);
    if (!st.hangman.word.includes(ch)) st.hangman.wrong += 1;
    const masked = st.hangman.word
      .split('')
      .map((l) => (st.hangman!.guessed.includes(l) ? l : '_'))
      .join(' ');
    if (!masked.includes('_')) {
      const w = st.hangman.word.toUpperCase();
      st.hangman = undefined;
      addScore(player, 25);
      return { text: `🎉 *YOU SAVED HIM! (+25 pts)*\nWord: *${w}*` };
    }
    if (st.hangman.wrong >= 6) {
      const w = st.hangman.word.toUpperCase();
      st.hangman = undefined;
      return { text: `💀 *GAME OVER!*\n${HANGMAN_STAGES[6]}\nWord was: *${w}*` };
    }
    return {
      text: `*🪢 HANGMAN* (${6 - st.hangman.wrong} tries left)\n${HANGMAN_STAGES[st.hangman.wrong]}\n\nWord: \`${masked}\`\nUsed: ${st.hangman.guessed.join(', ')}`,
    };
  }

  if (cmd === 'dicebattle') {
    const u = Math.floor(Math.random() * 6) + 1;
    const b = Math.floor(Math.random() * 6) + 1;
    if (u > b) addScore(player, 10);
    return {
      text: `*🎲 DICE BATTLE*\nYou rolled: *${u}*\nBot rolled: *${b}*\n\n${u > b ? '🏆 YOU WIN (+10 pts)!' : u < b ? '🤖 BOT WINS!' : '🤝 DRAW!'}`,
    };
  }

  if (cmd === 'roulette') {
    const bang = Math.floor(Math.random() * 6) === 0;
    if (!bang) addScore(player, 5);
    return {
      text: bang
        ? `💥 *BANG!* You got eliminated this round. Better luck next time!`
        : `😮‍💨 *Click!* Chamber was empty — you survived! (+5 pts)`,
    };
  }

  if (cmd === 'daregame') {
    const options = ['Send a voice note singing 5 seconds!', 'Change your bio to "XERO-MD Fan" for 1 hour!', 'Send the 3rd photo in your gallery (safe)!', 'Text your crush "Hey!" right now!', 'Type your favorite song lyrics!'];
    return { text: `*🎯 DARE WHEEL*\n\nYour dare: *${pick(options)}*` };
  }

  if (cmd === 'score') {
    const entry = scoreBoard.get(player) || { points: 0, wins: 0 };
    return { text: `*🏆 GAME SCORE (+${player})*\n• Points: *${entry.points}*\n• Wins: *${entry.wins}*` };
  }

  if (cmd === 'top') {
    const ranked = Array.from(scoreBoard.entries())
      .sort((a, b) => b[1].points - a[1].points)
      .slice(0, 10);
    if (!ranked.length) return { text: `*🏆 LEADERBOARD*\nNo scores yet! Play *${p}trivia*, *${p}ttt*, or *${p}slots*.` };
    return {
      text: `*🏆 TOP PLAYERS*\n\n${ranked.map(([num, s], i) => `${i + 1}. +${num} — *${s.points} pts* (${s.wins} wins)`).join('\n')}`,
    };
  }

  if (cmd === 'resetgame') {
    gameStates.delete(chatKey);
    return { text: `✅ Active game in this chat cleared.` };
  }

  // -------------------- EXTRA FUN --------------------
  if (cmd === 'advice') {
    try {
      const data = await fetchJson<{ slip?: { advice?: string } }>('https://api.adviceslip.com/advice');
      if (data.slip?.advice) return { text: `💡 *Advice:* ${data.slip.advice}` };
    } catch {
      // fallback
    }
    return { text: `💡 *Advice:* ${pick(STATUS_QUOTES)}` };
  }
  if (cmd === 'insult') return { text: `${rawArgs ? `${rawArgs} — ` : ''}${pick(INSULTS)}` };
  if (cmd === 'bored') {
    const acts = ['Try learning 10 new Swahili/English words', 'Build a small project idea', 'Go for a 15-minute walk', 'Play `.trivia` or `.hangman` here!', 'Clean up old files on your phone'];
    return { text: `🎲 *Activity Idea:* ${pick(acts)}` };
  }
  if (cmd === 'catfact') {
    try {
      const data = await fetchJson<{ fact?: string }>('https://catfact.ninja/fact');
      if (data.fact) return { text: `🐱 *Cat Fact:* ${data.fact}` };
    } catch {
      // fallback
    }
    return { text: `🐱 *Cat Fact:* Cats sleep roughly 70% of their lives.` };
  }
  if (cmd === 'dogfact') {
    try {
      const data = await fetchJson<{ data?: Array<{ attributes?: { body?: string } }> }>('https://dogapi.dog/api/v2/facts');
      const fact = data.data?.[0]?.attributes?.body;
      if (fact) return { text: `🐶 *Dog Fact:* ${fact}` };
    } catch {
      // fallback
    }
    return { text: `🐶 *Dog Fact:* A dog's nose print is unique, just like a human fingerprint.` };
  }
  if (cmd === 'yesno') {
    const ans = Math.random() < 0.5 ? 'YES ✅' : 'NO ❌';
    return { text: `*Question:* ${rawArgs || 'Should I do it?'}\n*Answer:* ${ans}` };
  }
  if (cmd === 'choose') {
    const opts = rawArgs.split(/[|,]/).map((s) => s.trim()).filter(Boolean);
    if (opts.length < 2) return { text: `Usage: *${p}choose Pizza | Burgers | Pilau*` };
    return { text: `🎯 I choose: *${pick(opts)}*` };
  }
  if (cmd === 'mock') {
    if (!rawArgs) return { text: `Usage: *${p}mock hello world*` };
    return { text: rawArgs.split('').map((c, i) => (i % 2 === 0 ? c.toLowerCase() : c.toUpperCase())).join('') };
  }
  if (cmd === 'reverseword') return { text: (rawArgs || settings.botName).split('').reverse().join('') };
  if (cmd === 'clap') return { text: (rawArgs || 'XERO MD').trim().split(/\s+/).join(' 👏 ') + ' 👏' };
  if (cmd === 'vaporwave') return { text: (rawArgs || 'XERO MD').split('').map((c) => { const code = c.charCodeAt(0); return code >= 33 && code <= 126 ? String.fromCharCode(code + 65248) : c; }).join('') };
  if (cmd === 'zalgo') return { text: (rawArgs || 'XERO-MD').split('').map((c) => c + pick(ZALGO_UP) + pick(ZALGO_DOWN)).join('') };
  if (cmd === 'pollidea') return { text: `💡 *Poll Idea:*\n${pick(POLL_IDEAS)}` };
  if (cmd === 'statusquote') return { text: `✨ *Status Quote:*\n"${pick(STATUS_QUOTES)}"` };

  // -------------------- EXTRA MAIN --------------------
  if (cmd === 'speed') {
    const t0 = Date.now();
    await Promise.resolve();
    return { text: `⚡ *Response Speed:* ${Date.now() - t0 + 1}ms\n*Uptime:* ${formatRuntime(runtimeMs)}\n*Commands:* ${BOT_CONFIG.totalCommands}` };
  }
  if (cmd === 'system') {
    const mem = process.memoryUsage();
    return {
      text: [
        `*╭┈〔 SYSTEM INFO 〕┈⊷*`,
        `*├✦ Platform:* ${os.platform()} (${os.arch()})`,
        `*├✦ Node:* ${process.version}`,
        `*├✦ RAM Used:* ${(mem.rss / 1024 / 1024).toFixed(1)} MB`,
        `*├✦ Heap:* ${(mem.heapUsed / 1024 / 1024).toFixed(1)} MB`,
        `*├✦ Uptime:* ${formatRuntime(runtimeMs)}`,
        `*╰───────────────────⊷*`,
      ].join('\n'),
    };
  }
  if (cmd === 'repo') {
    return { text: `*${settings.botName}*\nChannel: ${BOT_CONFIG.channelUrl}\nDeploy your own copy directly from the GitHub branch using *Procfile*.` };
  }
  if (cmd === 'credits') {
    return { text: `*${settings.botName} Credits*\n• Owner: +${settings.ownerNumber}\n• Engine: Baileys v7 + Node.js 22\n• Channel: ${BOT_CONFIG.channelUrl}` };
  }
  if (cmd === 'rules') {
    return { text: `*📜 BOT RULES*\n1. Do not spam commands.\n2. Respect group admins.\n3. No hate speech or scams.\n4. Owner commands are locked to +${settings.ownerNumber}.` };
  }
  if (cmd === 'changelog') {
    return { text: `*📋 XERO-MD ${BOT_CONFIG.version}*\n• Native WhatsApp Sound Stickers (.asticker)\n• Full Android View-Once Saver (.vv / .setvvcmd)\n• Live .pair <number> → SESSION_ID delivery\n• Anti-Link deletion & Status Auto-View/Like\n• 24+ Interactive Games & ${BOT_CONFIG.totalCommands} total commands!` };
  }

  // -------------------- EXTRA SEARCH --------------------
  if (cmd === 'wiki') {
    if (!rawArgs) return { text: `Usage: *${p}wiki Tanzania*` };
    try {
      const data = await fetchJson<{ title?: string; extract?: string; content_urls?: { desktop?: { page?: string } } }>(
        `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(rawArgs)}`
      );
      if (data.extract) {
        return { text: `*📖 ${data.title}*\n\n${data.extract.slice(0, 700)}\n\n${data.content_urls?.desktop?.page || ''}` };
      }
    } catch {
      // fall through
    }
    return { text: `No Wikipedia article found for "${rawArgs}".` };
  }

  if (cmd === 'urban') {
    if (!rawArgs) return { text: `Usage: *${p}urban rizz*` };
    try {
      const data = await fetchJson<{ list?: Array<{ definition: string; example?: string }> }>(
        `https://api.urbandictionary.com/v0/define?term=${encodeURIComponent(rawArgs)}`
      );
      const item = data.list?.[0];
      if (item) {
        return { text: `*Urban: ${rawArgs}*\n\n${item.definition.replace(/[\[\]]/g, '').slice(0, 500)}${item.example ? `\n\n_Example:_ ${item.example.replace(/[\[\]]/g, '')}` : ''}` };
      }
    } catch {
      // fall through
    }
    return { text: `No Urban Dictionary result for "${rawArgs}".` };
  }

  if (cmd === 'lyrics') {
    if (!rawArgs) return { text: `Usage: *${p}lyrics Diamond Platnumz*` };
    try {
      const list = await fetchJson<Array<{ trackName?: string; artistName?: string; plainLyrics?: string }>>(
        `https://lrclib.net/api/search?q=${encodeURIComponent(rawArgs)}`
      );
      const hit = list.find((x) => x.plainLyrics);
      if (hit?.plainLyrics) {
        return { text: `*🎵 ${hit.trackName} — ${hit.artistName}*\n\n${hit.plainLyrics.slice(0, 1200)}` };
      }
    } catch {
      // fall through
    }
    return { text: `Lyrics not found for "${rawArgs}".` };
  }

  if (cmd === 'book') {
    if (!rawArgs) return { text: `Usage: *${p}book Atomic Habits*` };
    try {
      const data = await fetchJson<{ docs?: Array<{ title?: string; author_name?: string[]; first_publish_year?: number }> }>(
        `https://openlibrary.org/search.json?q=${encodeURIComponent(rawArgs)}&limit=3`
      );
      const docs = data.docs || [];
      if (docs.length) {
        return {
          text: `*📚 Books for "${rawArgs}":*\n\n${docs.map((d, i) => `${i + 1}. *${d.title}* — ${d.author_name?.[0] || 'Unknown'} (${d.first_publish_year || 'N/A'})`).join('\n')}`,
        };
      }
    } catch {
      // fall through
    }
    return { text: `No books found for "${rawArgs}".` };
  }

  if (cmd === 'country') {
    if (!rawArgs) return { text: `Usage: *${p}country Tanzania*` };
    try {
      const list = await fetchJson<Array<{ name?: { common?: string }; capital?: string[]; population?: number; region?: string; currencies?: Record<string, { name?: string }> }>>(
        `https://restcountries.com/v3.1/name/${encodeURIComponent(rawArgs)}`
      );
      const c = Array.isArray(list) ? list[0] : undefined;
      if (c && c.name?.common) {
        const curr = c.currencies ? Object.values(c.currencies)[0]?.name : 'N/A';
        return {
          text: `*🌍 ${c.name.common}*\n• Capital: ${c.capital?.[0] || 'N/A'}\n• Region: ${c.region || 'N/A'}\n• Population: ${c.population?.toLocaleString() || 'N/A'}\n• Currency: ${curr}`,
        };
      }
    } catch {
      // fall through
    }
    try {
      const wiki = await fetchJson<{ title?: string; description?: string; extract?: string }>(
        `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(rawArgs.trim().replace(/\s+/g, '_'))}`
      );
      if (wiki?.extract) {
        return {
          text: `*🌍 ${wiki.title || rawArgs}*\n${wiki.description ? `_${wiki.description}_\n\n` : ''}${wiki.extract.slice(0, 600)}`,
        };
      }
    } catch {
      // fall through
    }
    return { text: `Country "${rawArgs}" not found.` };
  }

  if (cmd === 'crypto') {
    const coin = (args[0] || 'bitcoin').toLowerCase();
    try {
      const data = await fetchJson<Record<string, { usd?: number; usd_24h_change?: number }>>(
        `https://api.coingecko.com/api/v3/simple/price?ids=${encodeURIComponent(coin)}&vs_currencies=usd&include_24hr_change=true`
      );
      const info = data[coin];
      if (info?.usd !== undefined) {
        return { text: `*🪙 ${coin.toUpperCase()}*\n• Price: $${info.usd.toLocaleString()}\n• 24h: ${(info.usd_24h_change || 0).toFixed(2)}%` };
      }
    } catch {
      // fall through
    }
    return { text: `Could not fetch price for "${coin}". Try *${p}crypto bitcoin* or *ethereum*.` };
  }

  if (cmd === 'currency') {
    if (!args[0]) return { text: `Usage: *${p}currency 100 USD TZS*` };
    const amount = parseFloat(args[0]) || 1;
    const from = (args[1] || 'USD').toUpperCase();
    const to = (args[2] || 'TZS').toUpperCase();
    try {
      const data = await fetchJson<{ rates?: Record<string, number> }>(
        `https://open.er-api.com/v6/latest/${encodeURIComponent(from)}`
      );
      const unitRate = data.rates?.[to];
      if (unitRate !== undefined) {
        return { text: `*💱 Currency:*\n${amount.toLocaleString()} ${from} = *${(amount * unitRate).toLocaleString(undefined, { maximumFractionDigits: 2 })} ${to}*` };
      }
    } catch {
      // fall through to Frankfurter
    }
    try {
      const data = await fetchJson<{ rates?: Record<string, number> }>(
        `https://api.frankfurter.app/latest?amount=${amount}&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`
      );
      const rate = data.rates?.[to];
      if (rate !== undefined) {
        return { text: `*💱 Currency:*\n${amount.toLocaleString()} ${from} = *${rate.toLocaleString(undefined, { maximumFractionDigits: 2 })} ${to}*` };
      }
    } catch {
      // fall through
    }
    return { text: `Could not convert *${from}* to *${to}*. Example: *${p}currency 100 USD TZS*` };
  }

  if (cmd === 'ip') {
    const target = args[0] || '';
    if (!target) return { text: `Usage: *${p}ip 8.8.8.8*` };
    try {
      const d = await fetchJson<{ status?: string; country?: string; city?: string; isp?: string; query?: string }>(
        `http://ip-api.com/json/${encodeURIComponent(target)}`
      );
      if (d.status === 'success') {
        return { text: `*🌐 IP Info (${d.query})*\n• Country: ${d.country}\n• City: ${d.city}\n• ISP: ${d.isp}` };
      }
    } catch {
      // fall through
    }
    return { text: `Could not lookup IP "${target}".` };
  }

  if (cmd === 'news') {
    try {
      const ids = await fetchJson<number[]>('https://hacker-news.firebaseio.com/v0/topstories.json');
      const items = await Promise.all(
        ids.slice(0, 5).map((id) =>
          fetchJson<{ title?: string; url?: string }>(`https://hacker-news.firebaseio.com/v0/item/${id}.json`).catch(
            (): { title?: string; url?: string } => ({})
          )
        )
      );
      return {
        text: `*📰 Top Tech Headlines*\n\n${items.map((it, i) => `${i + 1}. ${it.title || 'Story'}\n${it.url || ''}`).join('\n\n')}`,
      };
    } catch {
      return { text: `Could not load news right now.` };
    }
  }

  if (cmd === 'github') {
    if (!rawArgs) return { text: `Usage: *${p}github baileys*` };
    try {
      const data = await fetchJson<{ items?: Array<{ full_name?: string; stargazers_count?: number; html_url?: string }> }>(
        `https://api.github.com/search/repositories?q=${encodeURIComponent(rawArgs)}&per_page=3`
      );
      if (data.items?.length) {
        return {
          text: `*💻 GitHub Repos for "${rawArgs}":*\n\n${data.items.map((r, i) => `${i + 1}. *${r.full_name}* (⭐ ${r.stargazers_count})\n${r.html_url}`).join('\n\n')}`,
        };
      }
    } catch {
      // fall through
    }
    return { text: `No repos found for "${rawArgs}".` };
  }

  if (cmd === 'bible') {
    const ref = rawArgs || 'John 3:16';
    try {
      const d = await fetchJson<{ reference?: string; text?: string }>(`https://bible-api.com/${encodeURIComponent(ref)}`);
      if (d.text) return { text: `*📖 ${d.reference}*\n\n${d.text.trim()}` };
    } catch {
      // fall through
    }
    return { text: `Verse not found. Example: *${p}bible John 3:16*` };
  }

  // -------------------- EXTRA TOOLS --------------------
  if (cmd === 'calc') {
    if (!rawArgs) return { text: `Usage: *${p}calc (25 * 4) + 10*` };
    try {
      return { text: `*🧮 Calc:* \`${rawArgs}\` = *${safeEvalMath(rawArgs)}*` };
    } catch (err: unknown) {
      return { text: `Math error: ${err instanceof Error ? err.message : String(err)}` };
    }
  }

  if (cmd === 'qr') {
    if (!rawArgs) return { text: `Usage: *${p}qr https://whatsapp.com/channel/...*` };
    try {
      const pngBuffer = await QRCode.toBuffer(rawArgs, { width: 420, margin: 2 });
      return { text: `*QR Code generated for:*\n${rawArgs}`, imageBuffer: pngBuffer };
    } catch {
      return { text: `Could not generate QR code.` };
    }
  }

  if (cmd === 'b64enc') return { text: rawArgs ? Buffer.from(rawArgs, 'utf-8').toString('base64') : `Usage: *${p}b64enc Hello*` };
  if (cmd === 'b64dec') {
    try {
      return { text: rawArgs ? Buffer.from(rawArgs, 'base64').toString('utf-8') : `Usage: *${p}b64dec SGVsbG8=*` };
    } catch {
      return { text: `Invalid Base64 string.` };
    }
  }
  if (cmd === 'hex') return { text: rawArgs ? Buffer.from(rawArgs, 'utf-8').toString('hex') : `Usage: *${p}hex Hello*` };
  if (cmd === 'unhex') return { text: rawArgs ? Buffer.from(rawArgs.replace(/\s+/g, ''), 'hex').toString('utf-8') : `Usage: *${p}unhex 48656c6c6f*` };
  if (cmd === 'binary') return { text: rawArgs ? rawArgs.split('').map((c) => c.charCodeAt(0).toString(2).padStart(8, '0')).join(' ') : `Usage: *${p}binary Hi*` };
  if (cmd === 'unbinary') return { text: rawArgs ? rawArgs.split(/\s+/).map((b) => String.fromCharCode(parseInt(b, 2))).join('') : `Usage: *${p}unbinary 01001000 01101001*` };
  if (cmd === 'morse') return { text: rawArgs ? rawArgs.toLowerCase().split('').map((c) => MORSE_MAP[c] || c).join(' ') : `Usage: *${p}morse SOS*` };
  if (cmd === 'unmorse') return { text: rawArgs ? rawArgs.split(/\s+/).map((m) => MORSE_REV[m] || m).join('').toUpperCase() : `Usage: *${p}unmorse ... --- ...*` };
  if (cmd === 'upper') return { text: (rawArgs || '').toUpperCase() || `Usage: *${p}upper hello*` };
  if (cmd === 'lower') return { text: (rawArgs || '').toLowerCase() || `Usage: *${p}lower HELLO*` };
  if (cmd === 'title') return { text: rawArgs ? rawArgs.replace(/\w\S*/g, (w) => w[0].toUpperCase() + w.slice(1).toLowerCase()) : `Usage: *${p}title hello world*` };
  if (cmd === 'len') return { text: `*Length:* ${rawArgs.length} characters (${rawArgs.replace(/\s/g, '').length} without spaces)` };
  if (cmd === 'wordcount') return { text: `*Words:* ${rawArgs.trim() ? rawArgs.trim().split(/\s+/).length : 0} | *Chars:* ${rawArgs.length}` };
  if (cmd === 'uuid') return { text: crypto.randomUUID() };
  if (cmd === 'shorturl') {
    if (!rawArgs) return { text: `Usage: *${p}shorturl https://example.com/long-url*` };
    try {
      const short = (await fetchText(`https://tinyurl.com/api-create.php?url=${encodeURIComponent(rawArgs)}`)).trim();
      return { text: `*🔗 Short URL:*\n${short}` };
    } catch {
      return { text: `Could not shorten that URL.` };
    }
  }
  if (cmd === 'passchk') {
    if (!rawArgs) return { text: `Usage: *${p}passchk MyP@ss123*` };
    let score = 0;
    if (rawArgs.length >= 8) score += 1;
    if (rawArgs.length >= 12) score += 1;
    if (/[A-Z]/.test(rawArgs)) score += 1;
    if (/[0-9]/.test(rawArgs)) score += 1;
    if (/[^A-Za-z0-9]/.test(rawArgs)) score += 1;
    const label = score >= 5 ? 'Very Strong 💪' : score >= 4 ? 'Strong ✅' : score >= 3 ? 'Medium ⚠️' : 'Weak ❌';
    return { text: `*Password Strength:* ${label} (${score}/5)` };
  }

  if (cmd === 'ss' || cmd === 'screenshot') {
    const rawTarget = (args[0] || rawArgs).trim();
    if (!rawTarget) {
      return { text: `Usage: *${p}ss <website url>*\nExample: *${p}ss https://example.com*` };
    }
    const candidate = /^https?:\/\//i.test(rawTarget) ? rawTarget : `https://${rawTarget}`;
    let parsed: URL;
    try {
      parsed = new URL(candidate);
    } catch {
      return { text: `Invalid URL. Example: *${p}ss https://example.com*` };
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { text: `Only *http://* and *https://* websites are supported.` };
    }
    const host = parsed.hostname.toLowerCase();
    const isPrivateHost =
      host === 'localhost' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host === '[::1]' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host);
    if (isPrivateHost || !host.includes('.')) {
      return { text: `Please provide a valid public website domain (e.g. *${p}ss https://google.com*).` };
    }

    const targetUrl = parsed.toString();

    // Provider 1: thum.io (direct PNG/JPEG screenshot)
    try {
      const ssRes = await fetch(
        `https://image.thum.io/get/width/1280/crop/720/noanimate/${targetUrl}`,
        {
          signal: AbortSignal.timeout(22_000),
          headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
        }
      );
      const ct = (ssRes.headers.get('content-type') || '').toLowerCase();
      if (ssRes.ok && ct.startsWith('image/')) {
        const buf = Buffer.from(await ssRes.arrayBuffer());
        if (buf.length > 1000) {
          return { text: `📸 *Screenshot:* ${targetUrl}`, imageBuffer: buf };
        }
      }
    } catch {
      // fallback to microlink
    }

    // Provider 2: microlink.io
    try {
      const ml = await fetchJson<{ status?: string; data?: { screenshot?: { url?: string } } }>(
        `https://api.microlink.io/?url=${encodeURIComponent(targetUrl)}&screenshot=true&meta=false`,
        18_000
      );
      const imgUrl = ml.data?.screenshot?.url;
      if (imgUrl) {
        const imgRes = await fetch(imgUrl, { signal: AbortSignal.timeout(15_000) });
        if (imgRes.ok) {
          const buf = Buffer.from(await imgRes.arrayBuffer());
          if (buf.length > 1000) {
            return { text: `📸 *Screenshot:* ${targetUrl}`, imageBuffer: buf };
          }
        }
      }
    } catch {
      // ignore
    }

    return { text: `❌ Could not capture screenshot of *${targetUrl}* right now.` };
  }

  // -------------------- UTILITY --------------------
  if (cmd === 'bmi') {
    const w = parseFloat(args[0] || '');
    const hCm = parseFloat(args[1] || '');
    if (isNaN(w) || isNaN(hCm) || hCm <= 0) return { text: `Usage: *${p}bmi <weight_kg> <height_cm>* (e.g. *${p}bmi 70 175*)` };
    const bmi = w / Math.pow(hCm / 100, 2);
    const cat = bmi < 18.5 ? 'Underweight' : bmi < 25 ? 'Normal' : bmi < 30 ? 'Overweight' : 'Obese';
    return { text: `*⚖️ BMI:* ${bmi.toFixed(1)} (${cat})` };
  }
  if (cmd === 'age') {
    const year = parseInt(args[0] || '', 10);
    if (isNaN(year) || year < 1900 || year > new Date().getFullYear()) return { text: `Usage: *${p}age 2002*` };
    return { text: `🎂 Born in *${year}* → approx *${new Date().getFullYear() - year}* years old.` };
  }
  if (cmd === 'daysuntil') {
    const dStr = args[0];
    if (!dStr) return { text: `Usage: *${p}daysuntil 2027-01-01*` };
    const diff = Math.ceil((new Date(dStr).getTime() - Date.now()) / 86400000);
    if (isNaN(diff)) return { text: `Invalid date. Use YYYY-MM-DD.` };
    return { text: diff >= 0 ? `📅 *${diff}* days until *${dStr}*.` : `📅 *${dStr}* was *${Math.abs(diff)}* days ago.` };
  }
  if (cmd === 'countdown') {
    const nextYear = new Date().getFullYear() + 1;
    const diff = Math.ceil((new Date(`${nextYear}-01-01T00:00:00Z`).getTime() - Date.now()) / 86400000);
    return { text: `🎆 *${diff}* days remaining until *${nextYear}*!` };
  }
  if (cmd === 'remind') {
    if (!rawArgs) return { text: `Usage: *${p}remind Drink water*` };
    return { text: `⏰ *Reminder noted:* ${rawArgs}` };
  }
  if (cmd === 'color') {
    const hex = (args[0] || '#10b981').replace('#', '');
    if (!/^[0-9a-fA-F]{6}$/.test(hex)) return { text: `Usage: *${p}color #10b981*` };
    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    return { text: `*🎨 Color #${hex.toUpperCase()}*\n• RGB: rgb(${r}, ${g}, ${b})` };
  }
  if (cmd === 'timezone') {
    const zones = ['Africa/Dar_es_Salaam', 'Africa/Nairobi', 'Africa/Lagos', 'Europe/London', 'America/New_York', 'Asia/Dubai'];
    const now = new Date();
    return {
      text: `*🌐 World Clocks*\n${zones.map((z) => `• ${z.split('/')[1].replace('_', ' ')}: *${new Intl.DateTimeFormat('en-GB', { timeZone: z, hour: '2-digit', minute: '2-digit', hour12: true }).format(now)}*`).join('\n')}`,
    };
  }
  if (cmd === 'temp') {
    const val = parseFloat(args[0] || '');
    const unit = (args[1] || 'c').toLowerCase();
    if (isNaN(val)) return { text: `Usage: *${p}temp 30 c* or *${p}temp 86 f*` };
    if (unit === 'f') return { text: `${val}°F = *${(((val - 32) * 5) / 9).toFixed(1)}°C*` };
    if (unit === 'k') return { text: `${val}K = *${(val - 273.15).toFixed(1)}°C*` };
    return { text: `${val}°C = *${((val * 9) / 5 + 32).toFixed(1)}°F* | *${(val + 273.15).toFixed(1)}K*` };
  }
  if (cmd === 'distance') {
    const val = parseFloat(args[0] || '');
    const unit = (args[1] || 'km').toLowerCase();
    if (isNaN(val)) return { text: `Usage: *${p}distance 10 km* or *${p}distance 10 mi*` };
    return unit === 'mi'
      ? { text: `${val} mi = *${(val * 1.60934).toFixed(2)} km*` }
      : { text: `${val} km = *${(val * 0.621371).toFixed(2)} mi* | *${(val * 1000).toFixed(0)} m*` };
  }
  if (cmd === 'weight') {
    const val = parseFloat(args[0] || '');
    const unit = (args[1] || 'kg').toLowerCase();
    if (isNaN(val)) return { text: `Usage: *${p}weight 70 kg* or *${p}weight 150 lb*` };
    return unit === 'lb'
      ? { text: `${val} lb = *${(val * 0.453592).toFixed(2)} kg*` }
      : { text: `${val} kg = *${(val * 2.20462).toFixed(2)} lb*` };
  }
  if (cmd === 'tip') {
    const bill = parseFloat(args[0] || '');
    const pct = parseFloat(args[1] || '10');
    const people = parseInt(args[2] || '1', 10) || 1;
    if (isNaN(bill)) return { text: `Usage: *${p}tip <bill> <percent> <people>*` };
    const total = bill + (bill * pct) / 100;
    return { text: `*🧾 Bill Split*\n• Tip (${pct}%): ${((bill * pct) / 100).toFixed(2)}\n• Total: *${total.toFixed(2)}*\n• Per Person (${people}): *${(total / people).toFixed(2)}*` };
  }
  if (cmd === 'percent') {
    const pct = parseFloat(args[0] || '');
    const total = parseFloat(args[1] || '');
    if (isNaN(pct) || isNaN(total)) return { text: `Usage: *${p}percent 20 500*` };
    return { text: `*${pct}%* of *${total}* = *${((pct / 100) * total).toFixed(2)}*` };
  }

  return null;
}
