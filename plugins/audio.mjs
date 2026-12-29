/**
 * AUDIO Category Commands Plugin (plugins/audio.mjs)
 *
 * Ongeza command mpya kwenye `commands` na weka code yake kwenye `handlers`,
 * au weka `{ name, aliases, description, run }` moja kwa moja ndani ya `commands`.
 * Itajipakia moja kwa moja na kuonekana chini ya AUDIO kwenye .menu na .menu2.
 */
export default {
  category: "AUDIO",
  isCategoryPack: true,
  commands: [
    "bass", "deep", "nightcore", "robot", "chipmunk", "slow",
    "fast", "reverse", "tomp3", "toptt",
  ],
  handlers: {
    // Mfano: ongeza command mpya hapa:
    // mycmd: async ({ rawArgs, reply }) => reply("Hello " + (rawArgs || "world")),
  },
};
