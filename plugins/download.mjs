/**
 * DOWNLOAD Category Commands Plugin (plugins/download.mjs)
 *
 * Ongeza command mpya kwenye `commands` na weka code yake kwenye `handlers`,
 * au weka `{ name, aliases, description, run }` moja kwa moja ndani ya `commands`.
 * Itajipakia moja kwa moja na kuonekana chini ya DOWNLOAD kwenye .menu na .menu2.
 */
export default {
  category: "DOWNLOAD",
  isCategoryPack: true,
  commands: [
    "play", "song", "yts", "ytmp3", "ytmp4", "video",
    "ig", "insta", "tt", "tiktok", "fb", "facebook",
    "pindl", "apk", "save", "surah", "tts", "gitclone",
  ],
  handlers: {
    // Mfano: ongeza command mpya hapa:
    // mycmd: async ({ rawArgs, reply }) => reply("Hello " + (rawArgs || "world")),
  },
};
