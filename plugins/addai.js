// plugins/addai.js
// XERO-MD - Add Meta AI to group (handler format)

const META_BOT_JID = '867051314767696@bot';
const META_BOT_NUMBER = '867051314767696';
const RATE_LIMIT_COOLDOWN_MS = 60_000;
const groupCooldowns = new Map();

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

    // 2. Check if bot is admin before calling groupParticipantsUpdate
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
          '⛔ *Bot anahitaji kuwa Admin wa Group* ili kuongeza Meta AI.\nMpe bot uadmin kwanza kisha piga *.addai* tena.'
        );
      }
    }

    // 3. Avoid hammering WhatsApp if this group recently hit 431 rate-overlimit
    const cooldownUntil = groupCooldowns.get(chatId) || 0;
    const now = Date.now();
    if (cooldownUntil > now) {
      const secsLeft = Math.ceil((cooldownUntil - now) / 1000);
      await conn
        .sendMessage(
          chatId,
          {
            text:
              `⏳ *WhatsApp imepunguza maombi ya kuongeza Meta AI (431 rate limit).* Subiri sekunde *${secsLeft}s* kisha jaribu *.addai* tena.\n\n` +
              `💡 Au tumia Meta AI moja kwa moja hapa groupuni kwa kumtag *@${META_BOT_NUMBER}* (mfano: _@Meta AI habari_).`,
            mentions: [META_BOT_JID],
          },
          m?.key ? { quoted: m } : undefined
        )
        .catch(() =>
          reply(`⏳ Subiri sekunde *${secsLeft}s* kabla ya kujaribu *.addai* tena, au andika *@Meta AI* moja kwa moja.`)
        );
      return;
    }

    // 4. Single clean groupParticipantsUpdate call for Meta AI @bot JID (never fire back-to-back multi-JID adds)
    let status = '';
    let errorMsg = '';
    let addedJid = META_BOT_JID;

    try {
      const res = await conn.groupParticipantsUpdate(chatId, [META_BOT_JID], 'add');
      const first = Array.isArray(res) ? res[0] : res;
      status = String(first?.status ?? '200');
      if (first?.jid) addedJid = first.jid;
    } catch (err) {
      const errCode =
        err?.output?.statusCode ??
        err?.data ??
        err?.status ??
        '';
      errorMsg = err?.message || String(err);
      status = String(errCode || (/431|rate[-_]?overlimit/i.test(errorMsg) ? '431' : ''));
    }

    if (status === '200' || status === '409') {
      groupCooldowns.delete(chatId);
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
      groupCooldowns.set(chatId, Date.now() + RATE_LIMIT_COOLDOWN_MS);
      await conn
        .sendMessage(
          chatId,
          {
            text:
              `⚠️ *WhatsApp imeweka kikomo cha muda (431 rate-overlimit)* kuongeza *@${META_BOT_NUMBER}* kwenye group hili.\n\n` +
              `✅ *Suluhisho:*\n` +
              `1. Andika *@Meta AI* moja kwa moja hapa kwenye group ili kumwita bila kumuadd.\n` +
              `2. Au subiri dakika 1–2 kisha piga *.addai* tena.`,
            mentions: [META_BOT_JID],
          },
          m?.key ? { quoted: m } : undefined
        )
        .catch(() =>
          reply(
            `⚠️ WhatsApp imeweka kikomo cha muda (431 rate-overlimit). Andika *@Meta AI* moja kwa moja kwenye group au subiri dakika 1–2 kisha jaribu *.addai* tena.`
          )
        );
      return;
    }

    if (status === '403') {
      return reply(
        '⛔ *Imekataliwa (403):* Hakikisha bot ni *Admin wa Group* na mipangilio ya group inaruhusu kuongeza washiriki.'
      );
    }

    if (['400', '401', '404', '406', '408', '500'].includes(status)) {
      await conn
        .sendMessage(
          chatId,
          {
            text:
              `⚠️ WhatsApp hairuhusu kuongeza Meta AI moja kwa moja kwa group hili (code *${status}*).\n` +
              `💡 Tumia *@${META_BOT_NUMBER}* au andika *@Meta AI* moja kwa moja kwenye chat ili kuchat naye.`,
            mentions: [META_BOT_JID],
          },
          m?.key ? { quoted: m } : undefined
        )
        .catch(() =>
          reply(
            `⚠️ WhatsApp hairuhusu kuongeza Meta AI moja kwa moja (code ${status}). Andika *@Meta AI* kwenye group chat.`
          )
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
