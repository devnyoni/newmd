// plugins/addai.js
// XERO-MD - Add Meta AI to group (handler format)

const META_CANDIDATES = ['867051314767696@bot', '13135550002@s.whatsapp.net'];

function jidUser(jid = '') {
  return String(jid).split('@')[0].split(':')[0].trim();
}

function isMetaParticipant(p) {
  const ids = [p?.id, p?.jid, p?.lid].filter(Boolean).map(String);
  return ids.some(
    (id) =>
      id.endsWith('@bot') ||
      jidUser(id) === '867051314767696' ||
      jidUser(id) === '13135550002'
  );
}

let handler = async (m, { conn, from, reply }) => {
  const chatId = from || m.from || m.chat;

  if (!chatId || !String(chatId).endsWith('@g.us')) {
    return reply('❌ This command only works in WhatsApp groups.');
  }

  if (typeof conn?.groupParticipantsUpdate !== 'function') {
    return reply('⚠️ Live WhatsApp group connection is required for this command.');
  }

  try {
    let meta = null;
    if (typeof conn.groupMetadata === 'function') {
      try {
        meta = await conn.groupMetadata(chatId);
      } catch {
        meta = null;
      }
    }

    const participants = Array.isArray(meta?.participants) ? meta.participants : [];

    // 1. Check if Meta AI is already inside the group
    const existingMeta = participants.find(isMetaParticipant);
    if (existingMeta) {
      const existingJid = existingMeta.id || existingMeta.jid || META_CANDIDATES[0];
      const tag = jidUser(existingJid) || 'MetaAI';
      await conn
        .sendMessage(
          chatId,
          {
            text:
              `🤖 *Meta AI is already in this group!*\n\n` +
              `◉ Tag *@${tag}* in your message to chat with Meta AI.`,
            mentions: [existingJid],
          },
          m?.key ? { quoted: m } : undefined
        )
        .catch(() => reply(`🤖 Meta AI (@${tag}) is already in this group.`));
      return;
    }

    // 2. Check if bot is admin when participant list matches bot JID/LID
    const botIds = new Set(
      [conn.user?.id, conn.user?.lid].filter(Boolean).map((id) => jidUser(id))
    );
    if (participants.length > 0 && botIds.size > 0) {
      const botEntry = participants.find((p) => {
        const pIds = [p?.id, p?.jid, p?.lid].filter(Boolean).map((id) => jidUser(id));
        return pIds.some((u) => botIds.has(u));
      });
      if (botEntry && botEntry.admin !== 'admin' && botEntry.admin !== 'superadmin') {
        return reply(
          '⛔ *Bot must be a Group Admin* to add Meta AI.\nPlease promote the bot to admin first and run *.addai* again.'
        );
      }
    }

    // 3. Try adding Meta AI via primary @bot JID, then fallback PN JID
    let addedJid = '';
    let lastStatus = '';
    let lastErrorMsg = '';

    for (const candidate of META_CANDIDATES) {
      try {
        const res = await conn.groupParticipantsUpdate(chatId, [candidate], 'add');
        const first = Array.isArray(res) ? res[0] : res;
        const status = String(first?.status ?? '200');
        lastStatus = status;

        if (status === '200' || status === '409') {
          addedJid = first?.jid || candidate;
          break;
        }
      } catch (err) {
        lastErrorMsg = err?.message || String(err);
      }
    }

    if (addedJid && (lastStatus === '200' || lastStatus === '409')) {
      const tag = jidUser(addedJid);
      const statusLine =
        lastStatus === '409'
          ? '✦ *Meta AI is already in this group!*'
          : '✦ *Meta AI Added Successfully!*';

      const successText =
        `${statusLine}\n\n` +
        `◉ AI Assistant is ready in the group\n` +
        `◉ Mention *@${tag}* to ask questions or chat\n\n` +
        `© POWERED BY *XERO-MD*`;

      try {
        await conn.sendMessage(
          chatId,
          {
            text: successText,
            mentions: [addedJid],
          },
          m?.key ? { quoted: m } : undefined
        );
      } catch {
        await reply(successText);
      }
      return;
    }

    if (lastStatus === '403') {
      return reply(
        '⛔ *Failed (403 - Forbidden):* Make sure the bot is a *Group Admin* and group settings allow adding members.'
      );
    }

    if (['400', '401', '404', '406', '408', '500'].includes(lastStatus)) {
      return reply(
        `⚠️ WhatsApp rejected direct Meta AI invite for this group (code *${lastStatus}*).\n` +
          `💡 Tip: Type *@Meta AI* directly in the group chat to activate Meta AI.`
      );
    }

    return reply(
      `✖ Failed to add Meta AI${lastStatus ? ` (code ${lastStatus})` : ''}${lastErrorMsg ? `: ${lastErrorMsg}` : '.'}`
    );
  } catch (error) {
    console.error('[addai]', error);
    await reply(`✖ Failed to add Meta AI: ${error?.message || error}`);
  }
};

handler.tags = ['GROUP'];
handler.command = /^(addai|addmeta|addbot)$/i;
handler.owner = false;

export default handler;
