/**
 * GENERATORS Category Commands Plugin (plugins/generators.mjs)
 *
 * Ongeza command mpya kwenye `commands` na weka code yake kwenye `handlers`,
 * au weka `{ name, aliases, description, run }` moja kwa moja ndani ya `commands`.
 * Itajipakia moja kwa moja na kuonekana chini ya GENERATORS kwenye .menu na .menu2.
 */
export default {
  category: "GENERATORS",
  isCategoryPack: true,
  commands: [
    "pin", "otp", "username", "wifiname", "bizname", "gamertag",
    "nickname", "bio", "hashtags", "teams", "randnum", "lottery",
    "palette", "gradientcss", "asciibox", "drawcard", "bingo", "randdate",
    "randtime", "randcountry", "randcity", "randanimal", "randemoji", "randcolor",
    "affirmation", "motivation", "pickup2", "excuse", "compliment2", "dare2",
    "truth2", "topic", "icebreaker", "storyprompt", "pollq", "macgen",
    "ipv4gen", "hexgen", "passphrase", "codename",
  ],
  handlers: {
    // Mfano: ongeza command mpya hapa:
    // mycmd: async ({ rawArgs, reply }) => reply("Hello " + (rawArgs || "world")),
  },
};
