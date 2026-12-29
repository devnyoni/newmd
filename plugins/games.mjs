/**
 * GAMES Category Commands Plugin (plugins/games.mjs)
 *
 * Ongeza command mpya kwenye `commands` na weka code yake kwenye `handlers`,
 * au weka `{ name, aliases, description, run }` moja kwa moja ndani ya `commands`.
 * Itajipakia moja kwa moja na kuonekana chini ya GAMES kwenye .menu na .menu2.
 */
export default {
  category: "GAMES",
  isCategoryPack: true,
  commands: [
    "ttt", "move", "trivia", "ans", "mathquiz", "riddle",
    "scramble", "guess", "rps", "slots", "flip", "highlow",
    "blackjack", "hangman", "letter", "flag", "emojiq", "anagram",
    "dicebattle", "roulette", "daregame", "score", "top", "resetgame",
  ],
  handlers: {
    // Mfano: ongeza command mpya hapa:
    // mycmd: async ({ rawArgs, reply }) => reply("Hello " + (rawArgs || "world")),
  },
};
