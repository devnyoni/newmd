/**
 * TANZANIA Category Commands Plugin (plugins/tanzania.mjs)
 *
 * Ongeza command mpya kwenye `commands` na weka code yake kwenye `handlers`,
 * au weka `{ name, aliases, description, run }` moja kwa moja ndani ya `commands`.
 * Itajipakia moja kwa moja na kuonekana chini ya TANZANIA kwenye .menu na .menu2.
 */
export default {
  category: "TANZANIA",
  isCategoryPack: true,
  commands: [
    "mkoa", "mikoa", "carrier", "tzcode", "tzemergency", "tzholidays",
    "methali", "nahau", "misemo", "salama", "swanum", "swadays",
    "swamonths", "eacapitals", "eacurrency", "payetz", "nssf", "vatz",
    "ussdtz", "mpesafee", "tigofee", "airtelfee", "halopesa", "simba",
    "yanga", "tanzania", "kenya", "uganda", "rwanda", "burundi",
  ],
  handlers: {
    // Mfano: ongeza command mpya hapa:
    // mycmd: async ({ rawArgs, reply }) => reply("Hello " + (rawArgs || "world")),
  },
};
