/**
 * ANIME Category Commands Plugin (plugins/anime.mjs)
 *
 * Ongeza command mpya kwenye `commands` na weka code yake kwenye `handlers`,
 * au weka `{ name, aliases, description, run }` moja kwa moja ndani ya `commands`.
 * Itajipakia moja kwa moja na kuonekana chini ya ANIME kwenye .menu na .menu2.
 */
export default {
  category: "ANIME",
  isCategoryPack: true,
  commands: [
    "waifu", "neko", "megumin", "maid", "awoo", "garl",
    "husbando", "kitsune", "shinobu", "pokeimg", "foxgirl", "neko2",
  ],
  handlers: {
    // Mfano: ongeza command mpya hapa:
    // mycmd: async ({ rawArgs, reply }) => reply("Hello " + (rawArgs || "world")),
  },
};
