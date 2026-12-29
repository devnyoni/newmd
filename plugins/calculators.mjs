/**
 * CALCULATORS Category Commands Plugin (plugins/calculators.mjs)
 *
 * Ongeza command mpya kwenye `commands` na weka code yake kwenye `handlers`,
 * au weka `{ name, aliases, description, run }` moja kwa moja ndani ya `commands`.
 * Itajipakia moja kwa moja na kuonekana chini ya CALCULATORS kwenye .menu na .menu2.
 */
export default {
  category: "CALCULATORS",
  isCategoryPack: true,
  commands: [
    "add", "sub", "mul", "div", "pow", "sqrt",
    "cbrt", "abs", "mod", "log", "ln", "sin",
    "cos", "tan", "asin", "acos", "atan", "factorial",
    "fib", "prime", "factors", "gcd", "lcm", "ncr",
    "npr", "mean", "median", "modecalc", "stddev", "variance",
    "sumlist", "minlist", "maxlist", "rangelist", "quadratic", "pythag",
    "hypotenuse", "slope", "midpoint", "area_circle", "area_rect", "area_tri",
    "area_trap", "perim_rect", "perim_circle", "vol_cube", "vol_sphere", "vol_cyl",
    "vol_cone", "ratio",
  ],
  handlers: {
    // Mfano: ongeza command mpya hapa:
    // mycmd: async ({ rawArgs, reply }) => reply("Hello " + (rawArgs || "world")),
  },
};
