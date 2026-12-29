/**
 * LOGO Category Commands Plugin (plugins/logo.mjs)
 *
 * Ongeza command mpya kwenye `commands` na weka code yake kwenye `handlers`,
 * au weka `{ name, aliases, description, run }` moja kwa moja ndani ya `commands`.
 * Itajipakia moja kwa moja na kuonekana chini ya LOGO kwenye .menu na .menu2.
 */
export default {
  category: "LOGO",
  isCategoryPack: true,
  commands: [
    "neon", "glitch", "galaxy", "luxurygold", "gradient", "royal",
    "clouds", "papercut", "amongus", "typography",
  ],
  handlers: {
    // Mfano: ongeza command mpya hapa:
    // mycmd: async ({ rawArgs, reply }) => reply("Hello " + (rawArgs || "world")),
  },
};
