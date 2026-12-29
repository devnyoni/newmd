
// plugins/times.js
// Command: .times — kutuma ujumbe mara kadhaa (kwa njia salama)
// Kategoria: setting (imewekwa ndani ya handler.tags)

const GROUP_LIMIT = 50;
const DM_LIMIT = 100;
const MIN_DELAY_MS = 3000;
const MAX_DELAY_MS = 6000;
const COOLDOWN_MS = 60000;
const MAX_FAILED = 5;
const DEFAULT_TEXT = "Habari";

const activeJobs = new Map();
const lastRunAt = new Map();

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const randomDelay = () =>
  Math.floor(Math.random() * (MAX_DELAY_MS - MIN_DELAY_MS + 1)) + MIN_DELAY_MS;

const calcDelay = (count) => {
  if (count > 40) return MAX_DELAY_MS;
  if (count > 20) return Math.floor((MIN_DELAY_MS + MAX_DELAY_MS) / 2);
  return MIN_DELAY_MS;
};

const parseInput = (m, args, text) => {
  const safeArgs = Array.isArray(args) ? args : [];
  const raw = (text || "").trim();

  const quoted =
    m?.quoted?.text ||
    m?.quoted?.message?.conversation ||
    m?.quoted?.message?.extendedTextMessage?.text ||
    "";

  if (safeArgs[0] && /^\d+$/.test(safeArgs[0])) {
    const count = parseInt(safeArgs[0], 10);
    const body =
      safeArgs.slice(1).join(" ").trim() || quoted.trim() || DEFAULT_TEXT;
    return { count, body };
  }

  if (quoted) {
    return { count: 5, body: quoted.trim() };
  }

  const match = raw.match(/^\.?times\s+(\d+)(?:\s+([\s\S]+))?$/i);
  if (!match) return null;

  return {
    count: parseInt(match[1], 10),
    body: (match[2] || quoted || DEFAULT_TEXT).trim(),
  };
};

let handler = async (m, { conn, text, args, reply }) => {
  const chatId = m.chat;
  const senderId = m.sender || chatId;
  const isGroup = !!m.isGroup;
  const safeArgs = Array.isArray(args) ? args : [];
  const first = (safeArgs[0] || "").toLowerCase();

  // Amri ya kusimamisha
  if (first === "stop" || first === "cancel") {
    const job = activeJobs.get(chatId);
    if (!job) return reply("❌ Hakuna `.times` inayoendelea hapa.");
    job.cancel = true;
    return reply("🛑 `.times` imesimamishwa.");
  }

  // Msaada
  if (first === "help" || first === "?" || safeArgs.length === 0) {
    return reply(
      "📋 *TIMES — Msaada*\n\n" +
        "• `.times 10 Habari` — tuma mara 10\n" +
        "• `.times 5` (reply ujumbe) — tuma ujumbe ulioreply\n" +
        "• `.times stop` — simamisha\n\n" +
        `⚠️ Kikomo: ${GROUP_LIMIT} (kikundi) / ${DM_LIMIT} (DM)\n` +
        `⏱️ Muda kati ya ujumbe: ${MIN_DELAY_MS / 1000}-${MAX_DELAY_MS / 1000}s\n` +
        `🕐 Muda wa kupoa: ${COOLDOWN_MS / 1000}s`
    );
  }

  const parsed = parseInput(m, safeArgs, text);
  if (!parsed) {
    return reply("❌ Tumia: `.times 10 ujumbe` au `.times stop`");
  }

  const { count, body } = parsed;

  if (!Number.isFinite(count) || count < 1) {
    return reply("❌ Idadi lazima iwe namba kuanzia 1.");
  }

  const limit = isGroup ? GROUP_LIMIT : DM_LIMIT;
  if (count > limit) {
    return reply(
      `⚠️ Kikomo${isGroup ? " kwa kikundi" : ""} ni *${limit}* tu.\n` +
        `Kutuma ${count} kunaweza kusababisha bot kufungiwa na WhatsApp.`
    );
  }

  if (activeJobs.has(chatId)) {
    return reply("⏳ Tayari kuna `.times` inaendelea hapa. Tumia `.times stop` kwanza.");
  }

  const prev = lastRunAt.get(senderId) || 0;
  const elapsed = Date.now() - prev;
  if (elapsed < COOLDOWN_MS) {
    const waitSec = Math.ceil((COOLDOWN_MS - elapsed) / 1000);
    return reply(`🕐 Subiri sekunde *${waitSec}* kabla ya `.times` nyingine.`);
  }

  const job = { cancel: false, startedAt: Date.now() };
  activeJobs.set(chatId, job);
  lastRunAt.set(senderId, Date.now());

  const baseDelay = calcDelay(count);
  let sent = 0;
  let failed = 0;

  try {
    await reply(
      `🚀 *TIMES imeanza*\n` +
        `📨 Idadi: ${count}\n` +
        `⏱️ Muda: ~${baseDelay / 1000}s kati ya ujumbe\n` +
        `🛑 \`.times stop\` kusitisha`
    );

    for (let i = 0; i < count; i++) {
      if (job.cancel) break;

      try {
        await conn.sendMessage(chatId, { text: body });
        sent++;
        failed = 0;
      } catch (err) {
        failed++;
        await sleep(5000);

        if (failed >= MAX_FAILED) {
          await reply(
            `⚠️ Imesimamishwa: kushindwa ${failed} mara mfululizo. ` +
              `Inawezekana WhatsApp imezuia.`
          );
          break;
        }
      }

      if (i < count - 1 && !job.cancel) {
        const d = randomDelay() + baseDelay;
        await sleep(d);
      }
    }

    const elapsedSec = Math.round((Date.now() - job.startedAt) / 1000);
    const status = job.cancel ? "🛑 Imesitishwa" : "✅ Imekamilika";

    await reply(
      `${status}\n` +
        `📨 Zimetumwa: ${sent}/${count}\n` +
        `❌ Zilizofeli: ${failed}\n` +
        `⏱️ Muda: ${elapsedSec}s`
    );
  } finally {
    activeJobs.delete(chatId);
  }
};

handler.help = ["times <idadi> [ujumbe]", "times stop", "times help"];
handler.tags = ["setting"];   // ✅ Kategoria ndani ya command
handler.command = /^times$/i;

export default handler;
