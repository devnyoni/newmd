/**
 * GROUP Category Commands Plugin (plugins/group.mjs)
 *
 * Ongeza command mpya kwenye `commands` na weka code yake kwenye `handlers`,
 * au weka `{ name, aliases, description, run }` moja kwa moja ndani ya `commands`.
 * Itajipakia moja kwa moja na kuonekana chini ya GROUP kwenye .menu na .menu2.
 */
export default {
  category: "GROUP",
  isCategoryPack: true,
  commands: [
    "kick", "promote", "demote", "mute", "unmute", "locktime", "unlocktime", "tagall",
    "everyone", "hidetag", "tag", "ginfo", "link", "revoke",
    "delete", "poll", "vote", "gstatus", "gdp", "requests",
    "accept", "acceptall", "reject", "rejectall", "updategname", "updategdesc",
    "invite", "join", "out",
  ],
  handlers: {
    // Mfano: ongeza command mpya hapa:
    // mycmd: async ({ rawArgs, reply }) => reply("Hello " + (rawArgs || "world")),
  },
};
