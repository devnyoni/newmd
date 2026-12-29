/**
 * UTILITY Category Commands Plugin (plugins/utility.mjs)
 *
 * Ongeza command mpya kwenye `commands` na weka code yake kwenye `handlers`,
 * au weka `{ name, aliases, description, run }` moja kwa moja ndani ya `commands`.
 * Itajipakia moja kwa moja na kuonekana chini ya UTILITY kwenye .menu na .menu2.
 */
export default {
  category: "UTILITY",
  isCategoryPack: true,
  commands: [
    "bmi", "age", "daysuntil", "countdown", "remind", "color",
    "timezone", "temp", "distance", "weight", "tip", "percent",
  ],
  handlers: {
    // Mfano: ongeza command mpya hapa:
    // mycmd: async ({ rawArgs, reply }) => reply("Hello " + (rawArgs || "world")),
  },
};
