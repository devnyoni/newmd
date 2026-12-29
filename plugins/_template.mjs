/**
 * XERO-MD / NYONI-TECH — Standalone Plugin Template (plugins/_template.mjs)
 *
 * Unaweza kutumia faili la `.js` au `.mjs` (ESM `export default` au CommonJS `module.exports`).
 * Bot inakubali mitindo YOTE MIWILI:
 *   1) `export default { name, category, run }`
 *   2) `let handler = async (m, { conn, text, args, isGroup, reply }) => ...`
 *      na `handler.tags = ['CATEGORY_YAKO']` + `handler.command = /^jina$/i`
 *
 * Ukiiweka kwenye `plugins/jina.js`, inajipakia yenyewe na kuingia moja kwa moja
 * kwenye `.menu` chini ya category yake (hata kama ni category mpya kabisa!).
 */

let handler = async (m, { conn, text, args, usedPrefix, command, isGroup, reply }) => {
  const name = text.trim() || 'Rafiki';
  await reply(`✅ *${usedPrefix}${command}* kutoka plugin mpya!\n• Salamu kwa: *${name}*`);
};

handler.help = ['happy [ujumbe]'];
handler.tags = ['HAPPY']; // <-- Category mpya au iliyopo (mfano: HAPPY, FUN, TOOLS, VIP)
handler.command = /^happy$/i;

export default handler;
