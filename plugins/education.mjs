/**
 * EDUCATION Category Commands Plugin (plugins/education.mjs)
 *
 * Ongeza command mpya kwenye `commands` na weka code yake kwenye `handlers`,
 * au weka `{ name, aliases, description, run }` moja kwa moja ndani ya `commands`.
 * Itajipakia moja kwa moja na kuonekana chini ya EDUCATION kwenye .menu na .menu2.
 */
export default {
  category: "EDUCATION",
  isCategoryPack: true,
  commands: [
    "element", "planet", "continent", "capital", "curcode", "dialcode",
    "airport", "nato", "roman", "unroman", "braille", "zodiac",
    "czodiac", "morse2", "binary2", "periodic", "ohms", "kinetic",
    "potential", "force", "pressure", "density", "velocity", "accel",
    "wavelength", "ph", "molarity", "gravity", "coulomb", "snell",
    "gpa", "grade", "cgpa", "flashcard", "study",
  ],
  handlers: {
    // Mfano: ongeza command mpya hapa:
    // mycmd: async ({ rawArgs, reply }) => reply("Hello " + (rawArgs || "world")),
  },
};
