export interface BotSessionSettings {
  prefix: string;
  mode: 'public' | 'private';
  botName: string;
  ownerName: string;
  ownerNumber: string;
  autoread: boolean;
  autotyping: boolean;
  recording: boolean;
  statusview: boolean;
  statuslike: boolean;
  autoreact: boolean;
  antilink: boolean;
  antidelete: boolean;
  antitag: boolean;
  antimention: boolean;
  antiuse: boolean;
  antivv: boolean;
  autovv: boolean;
  anticall: boolean;
  welcome: boolean;
  goodbye: boolean;
  online: boolean;
  offline: boolean;
  unstatus: boolean;
  chatbot: boolean;
  chatbotAll?: boolean;
  vvCmd: string;
  botImage?: string;
  sudo: string[];
}

export const DEFAULT_SESSION_SETTINGS: BotSessionSettings = {
  prefix: '.',
  mode: 'public',
  botName: '𝚇𝙴𝚁𝙾-𝙼𝙳',
  ownerName: '𝚇𝙴𝚁𝙾-𝙼𝙳',
  ownerNumber: '255610209120',
  autoread: false,
  autotyping: false,
  recording: false,
  statusview: true,
  statuslike: true,
  autoreact: false,
  antilink: false,
  antidelete: false,
  antitag: false,
  antimention: false,
  antiuse: false,
  antivv: false,
  autovv: false,
  anticall: false,
  welcome: true,
  goodbye: true,
  online: true,
  offline: false,
  unstatus: false,
  chatbot: false,
  chatbotAll: false,
  vvCmd: 'vv',
  sudo: ['255610209120'],
};

const SMALL_CAPS_MAP: Record<string, string> = {
  a: 'ᴀ', b: 'ʙ', c: 'ᴄ', d: 'ᴅ', e: 'ᴇ', f: 'ғ', g: 'ɢ', h: 'ʜ', i: 'ɪ',
  j: 'ᴊ', k: 'ᴋ', l: 'ʟ', m: 'ᴍ', n: 'ɴ', o: 'ᴏ', p: 'ᴘ', q: 'ǫ', r: 'ʀ',
  s: 's', t: 'ᴛ', u: 'ᴜ', v: 'ᴠ', w: 'ᴡ', x: 'x', y: 'ʏ', z: 'ᴢ',
};

export function toSmallCaps(text: string): string {
  return text
    .toLowerCase()
    .split('')
    .map((ch) => SMALL_CAPS_MAP[ch] ?? ch)
    .join('');
}

export interface CommandCategory {
  name: string;
  commands: string[];
}

export const COMMAND_CATEGORIES: CommandCategory[] = [
  {
    name: 'AI',
    commands: [
      'ai', 'bot', 'gpt', 'gpt4o', 'chatgpt', 'deepseek',
      'gemini', 'claude', 'grok', 'qwen', 'llama',
      'summarize', 'translate', 'explain', 'code',
      'essay', 'story', 'poem', 'speech', 'bioai',
      'captionai', 'emailai', 'interview', 'swahili', 'english',
      'fixgrammar', 'rewrite', 'bullets', 'proscons', 'quizme',
      'studyplan', 'workout', 'recipe', 'debug', 'sql',
      'regexai', 'businessplan', 'marketing', 'slogan', 'jokeai',
      'roastai', 'formalletter', 'apology', 'cv', 'tagline',
    ],
  },
  {
    name: 'ANIME',
    commands: [
      'waifu', 'neko', 'megumin', 'maid', 'awoo', 'garl',
      'husbando', 'kitsune', 'shinobu', 'pokeimg', 'foxgirl', 'neko2',
    ],
  },
  {
    name: 'AUDIO',
    commands: [
      'bass', 'deep', 'nightcore', 'robot', 'chipmunk',
      'slow', 'fast', 'reverse', 'tomp3', 'toptt',
    ],
  },
  {
    name: 'CALCULATORS',
    commands: [
      'add', 'sub', 'mul', 'div', 'pow', 'sqrt', 'cbrt', 'abs', 'mod', 'log',
      'ln', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'factorial', 'fib', 'prime',
      'factors', 'gcd', 'lcm', 'ncr', 'npr', 'mean', 'median', 'modecalc', 'stddev', 'variance',
      'sumlist', 'minlist', 'maxlist', 'rangelist', 'quadratic', 'pythag', 'hypotenuse', 'slope', 'midpoint', 'area_circle',
      'area_rect', 'area_tri', 'area_trap', 'perim_rect', 'perim_circle', 'vol_cube', 'vol_sphere', 'vol_cyl', 'vol_cone', 'ratio',
    ],
  },
  {
    name: 'CONVERTERS',
    commands: [
      'km2mi', 'mi2km', 'm2ft', 'ft2m', 'cm2in', 'in2cm', 'kg2lb', 'lb2kg', 'g2oz', 'oz2g',
      'c2f', 'f2c', 'c2k', 'k2c', 'l2gal', 'gal2l', 'ml2oz', 'oz2ml', 'mb2gb', 'gb2mb',
      'gb2tb', 'tb2gb', 'kb2mb', 'mb2kb', 'b2kb', 'kmh2mph', 'mph2kmh', 'ms2kmh', 'kmh2ms', 'hr2min',
      'min2sec', 'day2hr', 'wk2day', 'yr2day', 'deg2rad', 'rad2deg', 'sqm2sqft', 'sqft2sqm', 'acre2sqm', 'ha2acre',
      'bar2psi', 'psi2bar', 'j2cal', 'cal2j', 'w2hp',
    ],
  },
  {
    name: 'DEVELOPER',
    commands: [
      'sha1', 'sha256', 'sha512', 'md5', 'uuidv4', 'urlenc', 'urldec', 'htmlesc', 'htmlunesc', 'jsonfmt',
      'jsonmin', 'jsoncheck', 'jwtdec', 'regextest', 'slug', 'camel', 'snake', 'kebab', 'pascal', 'ascii',
      'fromascii', 'dec2hex', 'hex2dec', 'dec2bin', 'bin2dec', 'dec2oct', 'oct2dec', 'hex2rgb', 'rgb2hex', 'hex2hsl',
      'unix', 'fromunix', 'cron', 'http', 'mime', 'cidr', 'ipint', 'intip', 'semver', 'csscolor',
      'gitignore', 'readme', 'dockerfile', 'sqlfmt', 'htmltpl',
    ],
  },
  {
    name: 'DOWNLOAD',
    commands: [
      'play', 'song', 'yts', 'ytmp3', 'ytmp4', 'video',
      'ig', 'insta', 'tt', 'tiktok', 'fb', 'facebook',
      'pindl', 'apk', 'save', 'surah', 'tts', 'gitclone',
    ],
  },
  {
    name: 'EDUCATION',
    commands: [
      'element', 'planet', 'continent', 'capital', 'curcode', 'dialcode', 'airport', 'nato', 'roman', 'unroman',
      'braille', 'zodiac', 'czodiac', 'morse2', 'binary2', 'periodic', 'ohms', 'kinetic', 'potential', 'force',
      'pressure', 'density', 'velocity', 'accel', 'wavelength', 'ph', 'molarity', 'gravity', 'coulomb', 'snell',
      'gpa', 'grade', 'cgpa', 'flashcard', 'study',
    ],
  },
  {
    name: 'FINANCE',
    commands: [
      'loan', 'emi', 'compound', 'simpleint', 'roi', 'vat', 'tax', 'margin', 'markup', 'profit',
      'breakeven', 'discount', 'salaryhr', 'salaryday', 'salarywk', 'salarymo', 'salaryyr', 'savings', 'inflation', 'deprec',
      'splitbill', 'budget', 'networth', 'debtpay', 'rule72', 'cagr', 'fv', 'pv', 'invoice', 'receipt',
      'agenda', 'pitch', 'quotation', 'contract', 'resignation',
    ],
  },
  {
    name: 'FUN',
    commands: [
      'joke', 'quote', 'fact', 'roast', 'compliment', 'flirt', 'pickup',
      'truth', 'dare', 'wyr', '8ball', 'rate', 'aura', 'sigma', 'rizz',
      'compatibility', 'lovetest', 'dice', 'coin', 'horoscope',
      'hug', 'kiss', 'slap', 'pat', 'dance', 'cuddle', 'boydp', 'girldp', 'dog',
      'advice', 'insult', 'bored', 'catfact', 'dogfact', 'yesno', 'choose',
      'mock', 'reverseword', 'clap', 'vaporwave', 'zalgo', 'pollidea', 'statusquote',
    ],
  },
  {
    name: 'GAMES',
    commands: [
      'ttt', 'move', 'trivia', 'ans', 'mathquiz', 'riddle',
      'scramble', 'guess', 'rps', 'slots', 'flip', 'highlow',
      'blackjack', 'hangman', 'letter', 'flag', 'emojiq', 'anagram',
      'dicebattle', 'roulette', 'daregame', 'score', 'top', 'resetgame',
    ],
  },
  {
    name: 'GENERATORS',
    commands: [
      'pin', 'otp', 'username', 'wifiname', 'bizname', 'gamertag', 'nickname', 'bio', 'hashtags', 'teams',
      'randnum', 'lottery', 'palette', 'gradientcss', 'asciibox', 'drawcard', 'bingo', 'randdate', 'randtime', 'randcountry',
      'randcity', 'randanimal', 'randemoji', 'randcolor', 'affirmation', 'motivation', 'pickup2', 'excuse', 'compliment2', 'dare2',
      'truth2', 'topic', 'icebreaker', 'storyprompt', 'pollq', 'macgen', 'ipv4gen', 'hexgen', 'passphrase', 'codename',
    ],
  },
  {
    name: 'GROUP',
    commands: [
      'kick', 'promote', 'demote', 'mute', 'unmute', 'locktime', 'unlocktime', 'tagall', 'everyone',
      'hidetag', 'tag', 'ginfo', 'link', 'revoke', 'delete', 'poll', 'vote',
      'gstatus', 'gdp',
      'requests', 'accept', 'acceptall', 'reject', 'rejectall',
      'updategname', 'updategdesc', 'invite', 'join', 'out',
    ],
  },
  {
    name: 'HEALTH',
    commands: [
      'bmr', 'tdee', 'calories', 'water', 'idealwt', 'bodyfat', 'whr', 'hrzone', 'pace', 'steps',
      'protein', 'carbs', 'fats', 'sleepcalc', 'due', 'ovulation', 'bloodcompat', 'burnrate', 'hydration', 'macros',
      'vo2', 'onerm', 'deficit', 'surplus', 'medremind',
    ],
  },
  {
    name: 'ISLAMIC',
    commands: [
      'asma', 'asma99', 'dua', 'dhikr', 'tasbih', 'hijri', 'hadith', 'ayah', 'zakat', 'ramadan',
      'jumuah', 'surahlist', 'qibla', 'wudu', 'salah', 'pillars', 'iman', 'prophets', 'months_hi', 'sadaqah',
      'istighfar', 'salawat', 'morningdua', 'eveningdua',
    ],
  },
  {
    name: 'LOGO',
    commands: [
      'neon', 'glitch', 'galaxy', 'luxurygold', 'gradient',
      'royal', 'clouds', 'papercut', 'amongus', 'typography',
    ],
  },
  {
    name: 'MAIN',
    commands: [
      'menu', 'menu2', 'help', 'ping', 'alive', 'uptime', 'time', 'pair',
      'alist', 'xero', 'owner', 'fetch', 'githubstalk',
      'speed', 'system', 'repo', 'credits', 'rules', 'changelog',
    ],
  },
  {
    name: 'OWNER',
    commands: [
      'vv', 'vv2', 'vo', 'viewonce', 'rvo', 'setvvcmd',
      'pstatus', 'pdp', 'thm', 'update', 'addcmd', 'delcmd', 'listcmd',
      'forward', 'block', 'unblock', 'blocklist', 'leave',
      'fullpp', 'setname', 'updatebio', 'follow', 'status', 'privacy',
    ],
  },
  {
    name: 'SEARCH',
    commands: [
      'img', 'define', 'wthr', 'npm', 'praytime',
      'wiki', 'urban', 'movie', 'lyrics', 'book', 'country',
      'crypto', 'currency', 'ip', 'news', 'github', 'bible',
    ],
  },
  {
    name: 'SETTINGS',
    commands: [
      'settings', 'mode', 'prefix', 'botname', 'ownername', 'chatbot',
      'autoread', 'autotyping', 'recording', 'statusview', 'statuslike',
      'unstatus', 'autoreact', 'antilink', 'antidelete', 'antitag', 'antimention', 'antiuse',
      'antivv', 'autovv', 'offline', 'welcome', 'goodbye', 'sudo', 'delsudo', 'listsudo',
    ],
  },
  {
    name: 'SOUND',
    commands: ['sound', 'sound2', 'sound3', 'sound4', 'sound5'],
  },
  {
    name: 'TANZANIA',
    commands: [
      'mkoa', 'mikoa', 'carrier', 'tzcode', 'tzemergency', 'tzholidays', 'methali', 'nahau', 'misemo', 'salama',
      'swanum', 'swadays', 'swamonths', 'eacapitals', 'eacurrency', 'payetz', 'nssf', 'vatz', 'ussdtz', 'mpesafee',
      'tigofee', 'airtelfee', 'halopesa', 'simba', 'yanga', 'tanzania', 'kenya', 'uganda', 'rwanda', 'burundi',
    ],
  },
  {
    name: 'TEXT',
    commands: [
      'revtext', 'palindrome', 'anagramchk', 'wordfreq', 'readtime', 'charcount', 'linecount', 'sentcount', 'vowelcount', 'conscount',
      'boldtext', 'italictext', 'monotext', 'scripttext', 'bubbletext', 'striketext', 'undertext', 'upsidedown', 'boxedtext', 'smalltext',
      'dedup', 'sortlines', 'revlines', 'shufflelines', 'numlines', 'trimtext', 'strippunct', 'stripdigits', 'onlydigits', 'onlyalpha',
      'getemails', 'geturls', 'getphones', 'gettags', 'getnums', 'wrap', 'trunc', 'censor', 'leet', 'rot13',
      'caesar', 'uncaesar', 'repeat', 'spaceout', 'slugify',
    ],
  },
  {
    name: 'TOOLS',
    commands: [
      'asticker', 'audiosticker', 'sticker', 'attp', 'font', 'fancy',
      'unban', 'gpass', 'convert', 'url', 'caption', 'id', 'getpp', 'getbio',
      'calc', 'qr', 'b64enc', 'b64dec', 'hex', 'unhex', 'binary', 'unbinary',
      'morse', 'unmorse', 'upper', 'lower', 'title', 'len', 'wordcount',
      'shorturl', 'uuid', 'passchk', 'ss', 'phone',
    ],
  },
  {
    name: 'UTILITY',
    commands: [
      'bmi', 'age', 'daysuntil', 'countdown', 'remind', 'color',
      'timezone', 'temp', 'distance', 'weight', 'tip', 'percent',
    ],
  },
];

const UNIQUE_COMMAND_COUNT = new Set(
  COMMAND_CATEGORIES.flatMap((c) => c.commands)
).size;

const getEnv = (key: string): string | undefined =>
  typeof process !== 'undefined' && process.env ? process.env[key] : undefined;

export const BOT_CONFIG = {
  botName: getEnv('BOT_NAME') || '𝚇𝙴𝚁𝙾-𝙼𝙳',
  ownerNumber: getEnv('OWNER_NUMBER') || '255610209120',
  ownerName: '𝚇𝙴𝚁𝙾-𝙼𝙳',
  prefix: getEnv('PREFIX') || '.',
  mode: (getEnv('MODE') as 'public' | 'private') || 'public',
  version: '7.0.0 Bᴇᴛᴀ',
  botImage:
    getEnv('BOT_IMAGE') ||
    'https://img3.pixhost.to/images/7842/825032322_upload.jpg',
  channelUrl:
    getEnv('CHANNEL_URL') ||
    'https://whatsapp.com/channel/0029VbAffhD2ZjChG9DX922r',
  channelJid:
    getEnv('CHANNEL_JID') || '120363399470975987@newsletter',
  totalCommands: UNIQUE_COMMAND_COUNT,
};

export function formatRuntime(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return `${hours}h ${minutes}m ${seconds}s`;
}

const CATEGORY_ICONS: Record<string, string> = {
  AI: '🤖',
  ANIME: '🌸',
  AUDIO: '🎧',
  CALCULATORS: '🧮',
  CONVERTERS: '🔄',
  DEVELOPER: '💻',
  DOWNLOAD: '📥',
  EDUCATION: '📚',
  FINANCE: '💰',
  FUN: '🎭',
  GAMES: '🎮',
  GENERATORS: '🎲',
  GROUP: '👥',
  HEALTH: '🩺',
  ISLAMIC: '🌙',
  LOGO: '🎨',
  MAIN: '⚡',
  OWNER: '👑',
  SEARCH: '🔎',
  SETTINGS: '⚙️',
  SOUND: '🔊',
  TANZANIA: '🇹🇿',
  TEXT: '✍️',
  TOOLS: '🧰',
  UTILITY: '💠',
  PLUGINS: '🔌',
  CUSTOM: '✨',
};

const CORE_CATEGORIES_SNAPSHOT: CommandCategory[] = COMMAND_CATEGORIES.map((c) => ({
  name: c.name,
  commands: [...c.commands],
}));

let customAutoCmds: string[] = [];
let pluginManifestEntries: Array<{ name: string; category: string }> = [];
let replaceCoreWithPlugins = false;

function rebuildCommandCategories(): number {
  const map = new Map<string, string[]>();
  const seen = new Set<string>();

  const addCmd = (catRaw: string, nameRaw: string) => {
    const cat = (catRaw || 'PLUGINS').trim().toUpperCase() || 'PLUGINS';
    const cmd = nameRaw.toLowerCase().replace(/^\./, '').trim();
    if (!/^[a-z0-9_-]{1,32}$/.test(cmd)) return;
    if (seen.has(cmd)) return;
    seen.add(cmd);
    let list = map.get(cat);
    if (!list) {
      list = [];
      map.set(cat, list);
    }
    list.push(cmd);
  };

  if (!replaceCoreWithPlugins) {
    for (const coreCat of CORE_CATEGORIES_SNAPSHOT) {
      for (const cmd of coreCat.commands) {
        addCmd(coreCat.name, cmd);
      }
    }
  }

  for (const entry of pluginManifestEntries) {
    addCmd(entry.category, entry.name);
  }

  for (const custom of customAutoCmds) {
    addCmd('CUSTOM', custom);
  }

  // Keep core categories in their canonical order first, then any custom/new plugin categories
  const coreOrder = CORE_CATEGORIES_SNAPSHOT.map((c) => c.name);
  const nextCategories: CommandCategory[] = [];
  for (const name of coreOrder) {
    const cmds = map.get(name);
    if (cmds && cmds.length > 0) {
      nextCategories.push({ name, commands: cmds });
      map.delete(name);
    }
  }
  const extraNames = Array.from(map.keys()).sort((a, b) => {
    if (a === 'CUSTOM') return 1;
    if (b === 'CUSTOM') return -1;
    return a.localeCompare(b);
  });
  for (const name of extraNames) {
    const cmds = map.get(name);
    if (cmds && cmds.length > 0) {
      nextCategories.push({ name, commands: cmds });
    }
  }

  COMMAND_CATEGORIES.splice(0, COMMAND_CATEGORIES.length, ...nextCategories);
  BOT_CONFIG.totalCommands = new Set(
    COMMAND_CATEGORIES.flatMap((c) => c.commands)
  ).size;
  return BOT_CONFIG.totalCommands;
}

export function syncPluginCommandsByCategory(
  entries: Array<{ name: string; category: string }>,
  hasCategoryPacks = false
): number {
  pluginManifestEntries = entries.map((e) => ({
    name: e.name,
    category: e.category || 'PLUGINS',
  }));
  replaceCoreWithPlugins = hasCategoryPacks;
  return rebuildCommandCategories();
}

export function syncCustomCommandNames(names: string[]): number {
  customAutoCmds = Array.from(
    new Set(
      names
        .map((n) => n.toLowerCase().replace(/^\./, '').trim())
        .filter((n) => /^[a-z0-9_]{1,28}$/.test(n))
    )
  ).sort();
  return rebuildCommandCategories();
}

export function buildMenuText(options: {
  botName?: string;
  ownerName?: string;
  ownerNumber?: string;
  prefix?: string;
  mode?: string;
  chatbot?: boolean;
  runtimeMs?: number;
  categoryFilter?: string;
  categories?: CommandCategory[];
}): string {
  const allCats = options.categories || COMMAND_CATEGORIES;
  const totalCount = new Set(allCats.flatMap((c) => c.commands)).size;
  const botName = options.botName || BOT_CONFIG.botName;
  const owner = options.ownerNumber || BOT_CONFIG.ownerNumber;
  const prefix = options.prefix || BOT_CONFIG.prefix;
  const mode = options.mode || BOT_CONFIG.mode;
  const chatbotState = options.chatbot ? 'ON' : 'OFF';
  const runtime = formatRuntime(options.runtimeMs ?? 0);

  const header = [
    `╔════════════════════════╗`,
    `║   ⚡ *${botName}* ⚡`,
    `╠════════════════════════╣`,
    `║ ◈ *ᴏᴡɴᴇʀ:* +${owner}`,
    `║ ◈ *ᴘʀᴇғɪx:* [ ${prefix} ]`,
    `║ ◈ *ᴍᴏᴅᴇ:* ${toSmallCaps(mode)}`,
    `║ ◈ *ᴄʜᴀᴛʙᴏᴛ:* ${chatbotState}`,
    `║ ◈ *ᴄᴏᴍᴍᴀɴᴅs:* ${totalCount}`,
    `║ ◈ *ʀᴜɴᴛɪᴍᴇ:* ${runtime}`,
    `║ ◈ *ᴠᴇʀsɪᴏɴ:* ${BOT_CONFIG.version}`,
    `╚════════════════════════╝`,
    `> _Tip: Send *${prefix}menu <category>* (e.g. *${prefix}menu download*)_`,
  ].join('\n');

  const categories = options.categoryFilter
    ? allCats.filter(
        (c) => c.name.toLowerCase() === options.categoryFilter?.toLowerCase()
      )
    : allCats;

  const body = categories
    .map((cat) => {
      const icon = CATEGORY_ICONS[cat.name] || '◈';
      const lines = cat.commands.map((cmd) => `┃ ✦ ${prefix}${toSmallCaps(cmd)}`);
      return [
        ``,
        `┏━━━「 ${icon} *${cat.name}* (${cat.commands.length}) 」━━━┓`,
        ...lines,
        `┗━━━━━━━━━━━━━━━━━━━━━━━━┛`,
      ].join('\n');
    })
    .join('\n');

  const footer = [
    ``,
    `╭────────────────────────╮`,
    `│ 📢 *ɴᴇᴡsʟᴇᴛᴛᴇʀ ᴊɪᴅ:*`,
    `│ ${BOT_CONFIG.channelJid}`,
    `╰────────────────────────╯`,
  ].join('\n');

  return `${header}${body}${footer}`;
}

export function buildMenu2Text(options: {
  botName?: string;
  ownerNumber?: string;
  prefix?: string;
  mode?: string;
  chatbot?: boolean;
  runtimeMs?: number;
}): string {
  const botName = options.botName || BOT_CONFIG.botName;
  const owner = options.ownerNumber || BOT_CONFIG.ownerNumber;
  const prefix = options.prefix || BOT_CONFIG.prefix;
  const mode = options.mode || BOT_CONFIG.mode;
  const chatbotState = options.chatbot ? 'ON' : 'OFF';
  const runtime = formatRuntime(options.runtimeMs ?? 0);
  const groupNum = COMMAND_CATEGORIES.findIndex((c) => c.name === 'GROUP') + 1;

  const header = [
    `╔════════════════════════╗`,
    `║   ⚡ *${botName}* ⚡`,
    `╠════════════════════════╣`,
    `║ ◈ *ᴏᴡɴᴇʀ:* +${owner}`,
    `║ ◈ *ᴘʀᴇғɪx:* [ ${prefix} ]`,
    `║ ◈ *ᴍᴏᴅᴇ:* ${toSmallCaps(mode)}`,
    `║ ◈ *ᴄʜᴀᴛʙᴏᴛ:* ${chatbotState}`,
    `║ ◈ *ᴄᴏᴍᴍᴀɴᴅs:* ${BOT_CONFIG.totalCommands}`,
    `║ ◈ *ʀᴜɴᴛɪᴍᴇ:* ${runtime}`,
    `║ ◈ *ᴠᴇʀsɪᴏɴ:* ${BOT_CONFIG.version}`,
    `╚════════════════════════╝`,
  ].join('\n');

  const categoryLines = COMMAND_CATEGORIES.map((cat, idx) => {
    const icon = CATEGORY_ICONS[cat.name] || '◈';
    return `┃ *${idx + 1}.* ${icon} ${toSmallCaps(cat.name)} (${cat.commands.length})`;
  });

  const body = [
    ``,
    `┏━━━「 📂 *ᴄᴀᴛᴇɢᴏʀʏ ᴍᴇɴᴜ* 」━━━┓`,
    ...categoryLines,
    `┗━━━━━━━━━━━━━━━━━━━━━━━━┛`,
    ``,
    `> _Reply to this message with a number (*1–${COMMAND_CATEGORIES.length}*) to open its commands._`,
    `> _Example: reply *${groupNum}* for GROUP commands._`,
  ].join('\n');

  const footer = [
    ``,
    `╭────────────────────────╮`,
    `│ 📢 *ɴᴇᴡsʟᴇᴛᴛᴇʀ ᴊɪᴅ:*`,
    `│ ${BOT_CONFIG.channelJid}`,
    `╰────────────────────────╯`,
  ].join('\n');

  return `${header}${body}${footer}`;
}

export function buildCategoryMenuText(options: {
  categoryIndex: number;
  botName?: string;
  prefix?: string;
}): string | null {
  const cat = COMMAND_CATEGORIES[options.categoryIndex - 1];
  if (!cat) return null;

  const botName = options.botName || BOT_CONFIG.botName;
  const prefix = options.prefix || BOT_CONFIG.prefix;
  const icon = CATEGORY_ICONS[cat.name] || '◈';
  const lines = cat.commands.map((cmd) => `┃ ✦ ${prefix}${toSmallCaps(cmd)}`);

  return [
    `╔════════════════════════╗`,
    `║   ⚡ *${botName}* ⚡`,
    `╚════════════════════════╝`,
    ``,
    `┏━━━「 ${icon} *${options.categoryIndex}. ${cat.name}* (${cat.commands.length}) 」━━━┓`,
    ...lines,
    `┗━━━━━━━━━━━━━━━━━━━━━━━━┛`,
    ``,
    `> _Reply with another number (*1–${COMMAND_CATEGORIES.length}*) or send *${prefix}menu2* to view all categories._`,
  ].join('\n');
}
