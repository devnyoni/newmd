/**
 * ISLAMIC Category Commands Plugin (plugins/islamic.mjs)
 *
 * Ongeza command mpya kwenye `commands` na weka code yake kwenye `handlers`,
 * au weka `{ name, aliases, description, run }` moja kwa moja ndani ya `commands`.
 * Itajipakia moja kwa moja na kuonekana chini ya ISLAMIC kwenye .menu na .menu2.
 */
export default {
  category: "ISLAMIC",
  isCategoryPack: true,
  commands: [
    "asma", "asma99", "dua", "dhikr", "tasbih", "hijri",
    "hadith", "ayah", "zakat", "ramadan", "jumuah", "surahlist",
    "qibla", "wudu", "salah", "pillars", "iman", "prophets",
    "months_hi", "sadaqah", "istighfar", "salawat", "morningdua", "eveningdua",
  ],
  handlers: {
    // Mfano: ongeza command mpya hapa:
    // mycmd: async ({ rawArgs, reply }) => reply("Hello " + (rawArgs || "world")),
  },
};
