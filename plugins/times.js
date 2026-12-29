const GROUP_LIMIT = 1000;
const DM_LIMIT = 1000;
const BASE_DELAY_MS = 450;
const COOLDOWN_MS = 15000;
const DEFAULT_TEXT = "tombaaa 🖕🖕🖕";

// Huzuia mtu mmoja kuanzisha flood mbili kwa wakati mmoja kwenye chat ileile
const activeJobs = new Map(); // chatId -> { cancel: false }
const lastRunAt = new Map(); // senderId -> timestamp

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const getDelay = (count, isGroup) => {
  if (count > 300) return isGroup ? 1600 : 1200;
  if (count > 100) return isGroup ? 950 : 750;
  return BASE_DELAY_MS;
};

const parseTimesInput = (m, args, text) => {
  const raw = (text || "").trim();

  // Msaada wa mfumo wa quoted text (ukireply ujumbe)
  const quotedText =
    m?.quoted?.text ||
    m?.quoted?.message?.conversation ||
    m?.quoted?.message?.extendedTextMessage?.text ||
    "";

  if (args?.[0] && /^\d+$/.test(args[0])) {
    const count = parseInt(args[0], 10);
    const bodyText = args.slice(1).join(" ").trim() || quotedText.trim() || DEFAULT_TEXT;
    return { count, messageText: bodyText };
  }

  // Fallback kama base yako haikati prefix vizuri
  const match = raw.match(/^\.?times\s+(\d+)(?:\s+([\s\S]+))?$/i);
  if (!match) return null;

  const count = parseInt(match[1], 10);
  const messageText = (match[2] || quotedText || DEFAULT_TEXT).trim();
  return { count, messageText };
};

let handler = async (m, { conn, text, args, isGroup, reply }) => {
  const chatId = m.chat;
  const senderId = m.sender || chatId;
  const firstArg = (args?.[0] || "").toLowerCase();

  // Kusimamisha zoezi linaloendelea kwenye chat hiyo
  if (firstArg === "stop" || firstArg === "cancel") {
    const job = activeJobs.get(chatId);
    if (!job) return reply("Hakuna zoezi la .times linaloendelea hapa.");
    job.cancel = true;
    return reply("Zoezi la .times limesimamishwa.");
  }

  const parsed = parseTimesInput(m, args, text);
  if (!parsed) {
    return reply(
      "Tumia:\n" +
        "• .times 700 tombaaa 🖕🖕🖕\n" +
        "• .times 700 (ukireply ujumbe au kutumia default)\n" +
        "• .times stop (kusimamisha)"
    );
  }

  const { count, messageText } = parsed;

  if (!Number.isFinite(count) || count < 1) {
    return reply("Idadi lazima iwe namba kuanzia 1.");
  }

  const limit = isGroup ? GROUP_LIMIT : DM_LIMIT;
  if (count > limit) {
    return reply(`Limit ya kutuma${isGroup ? " kwa group" : ""} ni ${limit} tu.`);
  }

  if (activeJobs.has(chatId)) {
    return reply("Tayari kuna .times inaendelea hapa. Tumia `.times stop` kwanza.");
  }

  const prevRun = lastRunAt.get(senderId) || 0;
  const elapsed = Date.now() - prevRun;
  if (elapsed < COOLDOWN_MS) {
    const waitSec = Math.ceil((COOLDOWN_MS - elapsed) / 1000);
    return reply(`Subiri sekunde ${waitSec} kabla ya kutuma .times nyingine.`);
  }

  const job = { cancel: false };
  activeJobs.set(chatId, job);
  lastRunAt.set(senderId, Date.now());

  const delayMs = getDelay(count, isGroup);
  let sent = 0;
  let failed = 0;

  try {
    await reply(`Inaanza kutuma mara ${count} (delay ~${delayMs}ms). Tuma \`.times stop\` kusitisha.`);

    for (let i = 0; i < count; i++) {
      if (job.cancel) break;

      try {
        // Tumia { quoted: m } ukihitaji kila sms i-quote; bila quoted inafanana zaidi na picha
        await conn.sendMessage(chatId, { text: messageText });
        sent++;
      } catch (err) {
        failed++;
        // Backoff fupi ikitokea rate-limit au disconnect ya muda
        await sleep(2500);
        if (failed >= 15 && sent === 0) break;
      }

      if (i < count - 1 && !job.cancel) {
        await sleep(delayMs);
      }
    }

    const status = job.cancel ? "Imesitishwa" : "Imekamilika";
    await reply(`${status}: zimetumwa ${sent}/${count}${failed ? ` (zilizofeli: ${failed})` : ""}.`);
  } finally {
    activeJobs.delete(chatId);
  }
};

handler.help = ["times <idadi> [ujumbe]", "times stop"];
handler.tags = ["tools"];
handler.command = /^times$/i;

export default handler;
