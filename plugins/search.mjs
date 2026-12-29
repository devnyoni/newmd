/**
 * SEARCH Category Commands Plugin (plugins/search.mjs)
 *
 * Ongeza command mpya kwenye `commands` na weka code yake kwenye `handlers`,
 * au weka `{ name, aliases, description, run }` moja kwa moja ndani ya `commands`.
 * Itajipakia moja kwa moja na kuonekana chini ya SEARCH kwenye .menu na .menu2.
 */
export default {
  category: "SEARCH",
  isCategoryPack: true,
  commands: [
    "img", "define", "wthr", "npm", "praytime", "wiki",
    "urban", "movie", "lyrics", "book", "country", "crypto",
    "currency", "ip", "news", "github", "bible",
  ],
  handlers: {
    // Mfano: ongeza command mpya hapa:
    // mycmd: async ({ rawArgs, reply }) => reply("Hello " + (rawArgs || "world")),
  },
};
