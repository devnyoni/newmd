// plugins/addai.js
// XERO-MD - Add Meta AI to group (handler format)

const META_BOT_JID = '867051314767696@bot';
const META_BOT_NUMBER = '867051314767696';

function jidUser(jid = '') {
  return String(jid).split('@')[0].split(':')[0].trim();
}

function isMetaParticipant(p) {
  const ids = [p?.id, p?.jid, p?.lid].filter(Boolean).map(String);
  return ids.some(
    (id) =>
      id.endsWith('@bot') ||
      jidUser(id) === META_BOT_NUMBER ||
      jidUser(id) === '13135550002'
  );
}

let handler = async (m, { conn, from, reply }) => {
  const chatId = from || m.from || m.chat;

  if (!chatId || !String(chatId).endsWith('@g.us')) {
    return reply('❌ Command hii inafanya kazi kwenye WhatsApp groups pekee.');
  }

  if (typeof conn?.groupParticipantsUpdate !== 'function') {
    return reply('⚠️ Live WhatsApp group connection is required for this command.');
  }

  try {
    // Check if Meta AI is already in the group (never block if metadata lookup fails)
    if (typeof conn.groupMetadata === 'function') {
      try {
        const meta = await conn.groupMetadata(chatId);
        const participants = Array.isArray(meta?.participants) ? meta.participants : [];
        const existingMeta = participants.find(isMetaParticipant);
        if (existingMeta) {
          const existingJid = existingMeta.id || existingMeta.jid || META_BOT_JID;
          const tag = jidUser(existingJid) || META_BOT_NUMBER;
          await conn
            .sendMessage(
              chatId,
              {
                text:
                  `🤖 *Meta AI tayari yupo kwenye group hili!*\n\n` +
                  `◉ Mtag *@${tag}* au andika *@Meta AI* kuchat naye.`,
                mentions: [existingJid],
              },
              m?.key ? { quoted: m } : undefined
            )
            .catch(() => reply(`🤖 Meta AI (@${tag}) tayari yupo kwenye group hili.`));
          return;
        }
      } catch {
        // Proceed straight to groupParticipantsUpdate
      }
    }

    // Direct Meta AI add (same reliable call without premature admin block or lockout cooldown)
    let status = '';
    let errorMsg = '';
    let addedJid = META_BOT_JID;

    try {
      const res = await conn.groupParticipantsUpdate(chatId, [META_BOT_JID], 'add');
      const first = Array.isArray(res) ? res[0] : res;
      status = String(first?.status ?? '200');
      if (first?.jid) addedJid = first.jid;
    } catch (err) {
      const errCode = err?.output?.statusCode ?? err?.data ?? err?.status ?? '';
      errorMsg = err?.message || String(err);
      status = String(errCode || (/431|rate[-_]?overlimit/i.test(errorMsg) ? '431' : ''));
    }

    if (status === '200' || status === '409') {
      const tag = jidUser(addedJid) || META_BOT_NUMBER;
      const statusLine =
        status === '409'
          ? '✦ *Meta AI tayari yupo kwenye group hili!*'
          : '✦ *Meta AI Ameongezwa Kwa Mafanikio!*';

      const successText =
        `${statusLine}\n\n` +
        `◉ AI Assistant sasa yupo tayari kwenye group\n` +
        `◉ Mtag *@${tag}* au andika *@Meta AI* kuuliza chochote\n\n` +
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

    if (status === '431' || /rate[-_]?overlimit/i.test(errorMsg)) {
      await conn
        .sendMessage(
          chatId,
          {
            text:
              `⚠️ WhatsApp imeweka kikomo cha muda (431 rate-overlimit). Subiri kidogo kisha piga *.addai* tena, au andika *@Meta AI* moja kwa moja kwenye chat.`,
            mentions: [META_BOT_JID],
          },
          m?.key ? { quoted: m } : undefined
        )
        .catch(() =>
          reply(`⚠️ WhatsApp imeweka kikomo cha muda (431). Andika *@Meta AI* moja kwa moja au jaribu *.addai* tena baadaye.`)
        );
      return;
    }

    if (status === '403') {
      return reply(
        '⛔ *Imekataliwa (403):* Hakikisha bot ni *Admin wa Group* na group linaruhusu kuongeza washiriki.'
      );
    }

    if (['400', '401', '404', '406', '408', '500'].includes(status)) {
      await conn
        .sendMessage(
          chatId,
          {
            text:
              `⚠️ WhatsApp imekataa kuongeza Meta AI moja kwa moja (code *${status}*).\n` +
              `💡 Andika *@Meta AI* moja kwa moja kwenye group ili kumtumia.`,
            mentions: [META_BOT_JID],
          },
          m?.key ? { quoted: m } : undefined
        )
        .catch(() =>
          reply(`⚠️ Imeshindwa (code ${status}). Andika *@Meta AI* moja kwa moja kwenye group.`)
        );
      return;
    }

    return reply(
      `✖ Imeshindwa kuongeza Meta AI${status ? ` (code ${status})` : ''}${errorMsg ? `: ${errorMsg}` : '.'}`
    );
  } catch (error) {
    console.error('[addai]', error);
    await reply(`✖ Imeshindwa kuongeza Meta AI: ${error?.message || error}`);
  }
};

handler.tags = ['GROUP'];
handler.command = /^(addai|addmeta|addbot)$/i;
handler.owner = false;

export default handler;
