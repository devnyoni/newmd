/**
 * XERO-MD / NYONI-TECH — Standalone Plugin Template (plugins/_template.mjs)
 *
 * Jinsi ya kuongeza command mpya bila kuzima bot:
 * 1) Copy faili hili kuwa jina jipya (mfano: plugins/salimia.mjs — BILA "_" mwanzoni!)
 *    au weka ndani ya folder la category (mfano: plugins/FUN/salimia.mjs)
 * 2) Badilisha `name`, `category` (mfano: 'AI', 'FUN', 'GROUP', 'TOOLS', 'MAIN', 'PLUGINS', n.k.),
 *    na code ndani ya `async run(...)`
 * 3) Save faili — bot itaipakia yenyewe na kuiweka kwenye .menu chini ya category yake!
 */
export default {
  name: 'samplecmd',
  aliases: ['sc'],
  category: 'TOOLS', // <-- Chagua category ya menu: AI, FUN, GROUP, TOOLS, MAIN, TANZANIA, n.k.
  description: 'Maelezo mafupi ya command yako',
  ownerOnly: false,

  async run({ args, rawArgs, settings, senderNumber, prefix, isGroup, reply, react }) {
    await react('⚡');
    const text = rawArgs.trim() || 'Hakuna ujumbe ulioandikwa';
    await reply(`✅ *${prefix}samplecmd* imefanya kazi!\n• Kutoka: +${senderNumber}\n• Ujumbe: ${text}`);
  },
};
