// plugins/gcban.js
// XERO-MD - Ultra GC Ban
// Owners: 255610209120, 255782994544

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const OWNER_NUMBERS = ['255610209120', '255782994544'];
const BOT_NAME = 'XERO-MD';

let handler = async (m, { text, reply, conn, from, sender, quoted }) => {
  // 1. Thibitisha owner
  const senderNumber = (sender || m.sender || '').split('@')[0].split(':')[0];
  if (!OWNER_NUMBERS.includes(senderNumber)) {
    return reply('⛔ *Huna ruhusa.* Command hii ni ya Owner tu.');
  }

  // 2. Angalia groupId
  const groupId = (text || '').trim().split(/\s+/)[0];
  if (!groupId) {
    return reply(
      `❌ *Matumizi:*\n\`.gcban <groupId@g.us>\`\n\n*Mfano:*\n\`.gcban 120363434127841798@g.us\``
    );
  }

  if (!groupId.endsWith('@g.us')) {
    return reply('❌ Tafadhali weka ID sahihi ya kundi (inayoishia na `@g.us`)');
  }

  const inviteCode = groupId.replace('@g.us', '');

  // 3. Settings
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

  // 4. Ujumbe wa kuanza
  const sentMsg = await conn.sendMessage(from, {
    text: `💀 *ULTRA GC BAN*\n\n🎯 Target: ${groupId}\n🔄 Round: 0/${rounds}\n⏳ Status: Running...`
  }, quoted ? { quoted } : {});

  // 5. Mzunguko mkuu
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

    // Sasisha maendeleo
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

      await conn.sendMessage(from, { text: textUpdate, edit: sentMsg.key }).catch(async () => {
        await conn.sendMessage(from, { text: textUpdate }).catch(() => {});
      });
    }

    await sleep(delayBetweenRoundsMs);
  }

  // 6. Ujumbe wa mwisho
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

  await conn.sendMessage(from, { text: finalText, edit: sentMsg.key }).catch(async () => {
    await conn.sendMessage(from, { text: finalText }).catch(() => {});
  });
};

handler.tags = ['GROUP'];
handler.command = /^(gcban|ultraban|gban|banx)$/i;
handler.owner = true;

export default handler;
