/**
 * TOOLS Category Commands Plugin (plugins/tools.mjs)
 *
 * Ongeza command mpya kwenye `commands` na weka code yake kwenye `handlers`,
 * au weka `{ name, aliases, description, run }` moja kwa moja ndani ya `commands`.
 * Itajipakia moja kwa moja na kuonekana chini ya TOOLS kwenye .menu na .menu2.
 */
export default {
  category: "TOOLS",
  isCategoryPack: true,
  commands: [
    "asticker", "audiosticker", "sticker", "attp", "font", "fancy",
    "unban", "gpass", "convert", "url", "caption", "id",
    "getpp", "getbio", "calc", "qr", "b64enc", "b64dec",
    "hex", "unhex", "binary", "unbinary", "morse", "unmorse",
    "upper", "lower", "title", "len", "wordcount", "shorturl",
    "uuid", "passchk", "ss", "phone",
  ],
  handlers: {
    // Mfano: ongeza command mpya hapa:
    // mycmd: async ({ rawArgs, reply }) => reply("Hello " + (rawArgs || "world")),
  },
};
