/**
 * SETTINGS Category Commands Plugin (plugins/settings.mjs)
 *
 * Ongeza command mpya kwenye `commands` na weka code yake kwenye `handlers`,
 * au weka `{ name, aliases, description, run }` moja kwa moja ndani ya `commands`.
 * Itajipakia moja kwa moja na kuonekana chini ya SETTINGS kwenye .menu na .menu2.
 */
export default {
  category: "SETTINGS",
  isCategoryPack: true,
  commands: [
    "settings", "mode", "prefix", "botname", "ownername", "chatbot",
    "autoread", "autotyping", "recording", "statusview", "statuslike", "unstatus",
    "autoreact", "antilink", "antidelete", "antitag", "antimention", "antiuse",
    "antivv", "autovv", "offline", "welcome", "goodbye", "sudo",
    "delsudo", "listsudo", "times",
  ],
  handlers: {
    // Mfano: ongeza command mpya hapa:
    // mycmd: async ({ rawArgs, reply }) => reply("Hello " + (rawArgs || "world")),
  },
};
