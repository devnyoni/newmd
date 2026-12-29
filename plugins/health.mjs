/**
 * HEALTH Category Commands Plugin (plugins/health.mjs)
 *
 * Ongeza command mpya kwenye `commands` na weka code yake kwenye `handlers`,
 * au weka `{ name, aliases, description, run }` moja kwa moja ndani ya `commands`.
 * Itajipakia moja kwa moja na kuonekana chini ya HEALTH kwenye .menu na .menu2.
 */
export default {
  category: "HEALTH",
  isCategoryPack: true,
  commands: [
    "bmr", "tdee", "calories", "water", "idealwt", "bodyfat",
    "whr", "hrzone", "pace", "steps", "protein", "carbs",
    "fats", "sleepcalc", "due", "ovulation", "bloodcompat", "burnrate",
    "hydration", "macros", "vo2", "onerm", "deficit", "surplus",
    "medremind",
  ],
  handlers: {
    // Mfano: ongeza command mpya hapa:
    // mycmd: async ({ rawArgs, reply }) => reply("Hello " + (rawArgs || "world")),
  },
};
