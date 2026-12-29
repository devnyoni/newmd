/**
 * CONVERTERS Category Commands Plugin (plugins/converters.mjs)
 *
 * Ongeza command mpya kwenye `commands` na weka code yake kwenye `handlers`,
 * au weka `{ name, aliases, description, run }` moja kwa moja ndani ya `commands`.
 * Itajipakia moja kwa moja na kuonekana chini ya CONVERTERS kwenye .menu na .menu2.
 */
export default {
  category: "CONVERTERS",
  isCategoryPack: true,
  commands: [
    "km2mi", "mi2km", "m2ft", "ft2m", "cm2in", "in2cm",
    "kg2lb", "lb2kg", "g2oz", "oz2g", "c2f", "f2c",
    "c2k", "k2c", "l2gal", "gal2l", "ml2oz", "oz2ml",
    "mb2gb", "gb2mb", "gb2tb", "tb2gb", "kb2mb", "mb2kb",
    "b2kb", "kmh2mph", "mph2kmh", "ms2kmh", "kmh2ms", "hr2min",
    "min2sec", "day2hr", "wk2day", "yr2day", "deg2rad", "rad2deg",
    "sqm2sqft", "sqft2sqm", "acre2sqm", "ha2acre", "bar2psi", "psi2bar",
    "j2cal", "cal2j", "w2hp",
  ],
  handlers: {
    // Mfano: ongeza command mpya hapa:
    // mycmd: async ({ rawArgs, reply }) => reply("Hello " + (rawArgs || "world")),
  },
};
