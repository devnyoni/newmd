// plugins/times.js
// Command: .times — PARALLEL SENDING (batch) + English
// Category: setting
// ⚠️ WARNING: Parallel sending = high ban risk

const GROUP_LIMIT = 1000;
const DM_LIMIT = 1000;
const BATCH_SIZE = 20;          // ⚡ Send 20 messages at once
const BATCH_DELAY_MS = 800;     // Wait 800ms between batches
const COOLDOWN_MS = 10000;
const MAX_FAILED = 10;
const DEFAULT_TEXT = "Hello";

const activeJobs = new Map();
const lastRunAt = new Map();

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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

  if (quoted) return { count: 10, body: quoted.trim() };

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

  // Stop command
  if (first === "stop" || first === "cancel") {
    const job = activeJobs.get(chatId);
    if (!job) return reply("❌ No `.times` running here.");
    job.cancel = true;
    return reply("🛑 `.times` stopped.");
  }

  // Help
  if (first === "help" || first === "?" || safeArgs.length === 0) {
    return reply(
      "⚡ *TIMES — PARALLEL MODE*\n\n" +
        "• `.times 700 Hello` — send fast (parallel)\n" +
        "• `.times 700` (reply) — send replied message\n" +
        "• `.times stop` — stop\n\n" +
        `⚠️ Limit: ${GROUP_LIMIT}\n` +
        `⚡ Batch: ${BATCH_SIZE} msgs at once, ${BATCH_DELAY_MS}ms delay\n` +
        `⚠️ WARNING: Parallel sending can get your bot banned!`
    );
  }

  const parsed = parseInput(m, safeArgs, text);
  if (!parsed) return reply("❌ Use: `.times 700 Hello` or `.times stop`");

  const { count, body } = parsed;

  if (!Number.isFinite(count) || count < 1) {
    return reply("❌ Count must be a number starting from 1.");
  }

  const limit = isGroup ? GROUP_LIMIT : DM_LIMIT;
  if (count > limit) {
    return reply(`⚠️ Limit is *${limit}* only.`);
  }

  if (activeJobs.has(chatId)) {
    return reply("⏳ `.times` already running here. Use `.times stop` first.");
  }

  const prev = lastRunAt.get(senderId) || 0;
  const elapsed = Date.now() - prev;
  if (elapsed < COOLDOWN_MS) {
    const waitSec = Math.ceil((COOLDOWN_MS - elapsed) / 1000);
    return reply(`🕐 Wait *${waitSec}* seconds before next `.times`.`);
  }

  const job = { cancel: false, startedAt: Date.now() };
  activeJobs.set(chatId, job);
  lastRunAt.set(senderId, Date.now());

  let sent = 0;
  let failed = 0;
  const totalBatches = Math.ceil(count / BATCH_SIZE);

  try {
    await reply(
      `⚡ *TIMES PARALLEL started*\n` +
        `📨 Count: ${count}\n` +
        `📦 Batches: ${totalBatches} × ${BATCH_SIZE}\n` +
        `⏱️ Batch delay: ${BATCH_DELAY_MS}ms\n` +
        `🛑 \`.times stop\` to stop`
    );

    for (let b = 0; b < totalBatches; b++) {
      if (job.cancel) break;

      const remaining = count - sent - failed;
      const batchCount = Math.min(BATCH_SIZE, remaining);

      // ⚡ Send batch in PARALLEL using Promise.allSettled
      const promises = [];
      for (let j = 0; j < batchCount; j++) {
        promises.push(
          conn
            .sendMessage(chatId, { text: body })
            .then(() => ({ ok: true }))
            .catch((err) => ({ ok: false, err }))
        );
      }

      const results = await Promise.allSettled(promises);

      for (const r of results) {
        if (r.status === "fulfilled" && r.value.ok) {
          sent++;
        } else {
          failed++;
        }
      }

      if (failed >= MAX_FAILED) {
        await reply(`⚠️ Stopped: ${failed} failures. WhatsApp may be blocking.`);
        break;
      }

      if (b < totalBatches - 1 && !job.cancel) {
        await sleep(BATCH_DELAY_MS);
      }
    }

    const elapsedSec = ((Date.now() - job.startedAt) / 1000).toFixed(1);
    const status = job.cancel ? "🛑 Stopped" : "✅ Completed";

    await reply(
      `${status}\n` +
        `📨 Sent: ${sent}/${count}\n` +
        `❌ Failed: ${failed}\n` +
        `⏱️ Time: ${elapsedSec}s`
    );
  } finally {
    activeJobs.delete(chatId);
  }
};

handler.help = ["times <count> [message]", "times stop", "times help"];
handler.tags = ["setting"];
handler.command = /^times$/i;

export default handler;
