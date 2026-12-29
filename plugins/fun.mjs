/**
 * FUN Category Commands Plugin (plugins/fun.mjs)
 *
 * Ongeza command mpya kwenye `commands` na weka code yake kwenye `handlers`,
 * au weka `{ name, aliases, description, run }` moja kwa moja ndani ya `commands`.
 * Itajipakia moja kwa moja na kuonekana chini ya FUN kwenye .menu na .menu2.
 */
export default {
  category: "FUN",
  isCategoryPack: true,
  commands: [
    "joke", "quote", "fact", "roast", "compliment", "flirt",
    "pickup", "truth", "dare", "wyr", "8ball", "rate",
    "aura", "sigma", "rizz", "compatibility", "lovetest", "dice",
    "coin", "horoscope", "hug", "kiss", "slap", "pat",
    "dance", "cuddle", "boydp", "girldp", "dog", "advice",
    "insult", "bored", "catfact", "dogfact", "yesno", "choose",
    "mock", "reverseword", "clap", "vaporwave", "zalgo", "pollidea",
    "statusquote",
  ],
  handlers: {
    // Mfano: ongeza command mpya hapa:
    // mycmd: async ({ rawArgs, reply }) => reply("Hello " + (rawArgs || "world")),
  },
};
