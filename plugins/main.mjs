/**
 * MAIN Category Commands Plugin (plugins/main.mjs)
 *
 * Ongeza command mpya kwenye `commands` na weka code yake kwenye `handlers`,
 * au weka `{ name, aliases, description, run }` moja kwa moja ndani ya `commands`.
 * Itajipakia moja kwa moja na kuonekana chini ya MAIN kwenye .menu na .menu2.
 */
export default {
  category: "MAIN",
  isCategoryPack: true,
  commands: [
    "menu", "menu2", "help", "ping", "alive", "uptime",
    "time", "pair", "alist", "xero", "owner", "fetch",
    "githubstalk", "speed", "system", "repo", "credits", "rules",
    "changelog",
  ],
  handlers: {
    // Mfano: ongeza command mpya hapa:
    // mycmd: async ({ rawArgs, reply }) => reply("Hello " + (rawArgs || "world")),
  },
};
