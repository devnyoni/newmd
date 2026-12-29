/**
 * OWNER Category Commands Plugin (plugins/owner.mjs)
 *
 * Ongeza command mpya kwenye `commands` na weka code yake kwenye `handlers`,
 * au weka `{ name, aliases, description, run }` moja kwa moja ndani ya `commands`.
 * Itajipakia moja kwa moja na kuonekana chini ya OWNER kwenye .menu na .menu2.
 */
export default {
  category: "OWNER",
  isCategoryPack: true,
  commands: [
    "vv", "vv2", "vo", "viewonce", "rvo", "setvvcmd",
    "pstatus", "pdp", "thm", "update", "addcmd", "delcmd",
    "listcmd", "forward", "block", "unblock", "blocklist", "leave",
    "fullpp", "setname", "updatebio", "follow", "status", "privacy",
  ],
  handlers: {
    // Mfano: ongeza command mpya hapa:
    // mycmd: async ({ rawArgs, reply }) => reply("Hello " + (rawArgs || "world")),
  },
};
