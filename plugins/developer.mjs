/**
 * DEVELOPER Category Commands Plugin (plugins/developer.mjs)
 *
 * Ongeza command mpya kwenye `commands` na weka code yake kwenye `handlers`,
 * au weka `{ name, aliases, description, run }` moja kwa moja ndani ya `commands`.
 * Itajipakia moja kwa moja na kuonekana chini ya DEVELOPER kwenye .menu na .menu2.
 */
export default {
  category: "DEVELOPER",
  isCategoryPack: true,
  commands: [
    "sha1", "sha256", "sha512", "md5", "uuidv4", "urlenc",
    "urldec", "htmlesc", "htmlunesc", "jsonfmt", "jsonmin", "jsoncheck",
    "jwtdec", "regextest", "slug", "camel", "snake", "kebab",
    "pascal", "ascii", "fromascii", "dec2hex", "hex2dec", "dec2bin",
    "bin2dec", "dec2oct", "oct2dec", "hex2rgb", "rgb2hex", "hex2hsl",
    "unix", "fromunix", "cron", "http", "mime", "cidr",
    "ipint", "intip", "semver", "csscolor", "gitignore", "readme",
    "dockerfile", "sqlfmt", "htmltpl",
  ],
  handlers: {
    // Mfano: ongeza command mpya hapa:
    // mycmd: async ({ rawArgs, reply }) => reply("Hello " + (rawArgs || "world")),
  },
};
