/**
 * Sample standalone plugin for XERO-MD.
 * Drop any new .mjs or .js file inside the /plugins folder — it auto-loads
 * without restarting or crashing the bot.
 */
export default {
  name: 'hello',
  aliases: ['habari'],
  description: 'Sample standalone command loaded from plugins/hello.mjs',
  category: 'PLUGINS',
  ownerOnly: false,

  async run({ rawArgs, settings, senderNumber, reply }) {
    const who = rawArgs.trim() || `+${senderNumber}`;
    await reply(
      `👋 *Hello ${who}!*\n` +
        `This reply came from standalone plugin *plugins/hello.mjs* on *${settings.botName}*.`
    );
  },
};
