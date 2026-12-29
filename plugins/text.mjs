/**
 * TEXT Category Commands Plugin (plugins/text.mjs)
 *
 * Ongeza command mpya kwenye `commands` na weka code yake kwenye `handlers`,
 * au weka `{ name, aliases, description, run }` moja kwa moja ndani ya `commands`.
 * Itajipakia moja kwa moja na kuonekana chini ya TEXT kwenye .menu na .menu2.
 */
export default {
  category: "TEXT",
  isCategoryPack: true,
  commands: [
    "revtext", "palindrome", "anagramchk", "wordfreq", "readtime", "charcount",
    "linecount", "sentcount", "vowelcount", "conscount", "boldtext", "italictext",
    "monotext", "scripttext", "bubbletext", "striketext", "undertext", "upsidedown",
    "boxedtext", "smalltext", "dedup", "sortlines", "revlines", "shufflelines",
    "numlines", "trimtext", "strippunct", "stripdigits", "onlydigits", "onlyalpha",
    "getemails", "geturls", "getphones", "gettags", "getnums", "wrap",
    "trunc", "censor", "leet", "rot13", "caesar", "uncaesar",
    "repeat", "spaceout", "slugify",
  ],
  handlers: {
    // Mfano: ongeza command mpya hapa:
    // mycmd: async ({ rawArgs, reply }) => reply("Hello " + (rawArgs || "world")),
  },
};
