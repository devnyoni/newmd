/**
 * SOUND Category Commands Plugin (plugins/sound.mjs)
 *
 * Ongeza command mpya kwenye `commands` na weka code yake kwenye `handlers`,
 * au weka `{ name, aliases, description, run }` moja kwa moja ndani ya `commands`.
 * Itajipakia moja kwa moja na kuonekana chini ya SOUND kwenye .menu na .menu2.
 */
export default {
  category: "SOUND",
  isCategoryPack: true,
  commands: [
    "sound", "sound2", "sound3", "sound4", "sound5",
  ],
  handlers: {
    // Mfano: ongeza command mpya hapa:
    // mycmd: async ({ rawArgs, reply }) => reply("Hello " + (rawArgs || "world")),
  },
};
