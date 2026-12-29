/**
 * FINANCE Category Commands Plugin (plugins/finance.mjs)
 *
 * Ongeza command mpya kwenye `commands` na weka code yake kwenye `handlers`,
 * au weka `{ name, aliases, description, run }` moja kwa moja ndani ya `commands`.
 * Itajipakia moja kwa moja na kuonekana chini ya FINANCE kwenye .menu na .menu2.
 */
export default {
  category: "FINANCE",
  isCategoryPack: true,
  commands: [
    "loan", "emi", "compound", "simpleint", "roi", "vat",
    "tax", "margin", "markup", "profit", "breakeven", "discount",
    "salaryhr", "salaryday", "salarywk", "salarymo", "salaryyr", "savings",
    "inflation", "deprec", "splitbill", "budget", "networth", "debtpay",
    "rule72", "cagr", "fv", "pv", "invoice", "receipt",
    "agenda", "pitch", "quotation", "contract", "resignation",
  ],
  handlers: {
    // Mfano: ongeza command mpya hapa:
    // mycmd: async ({ rawArgs, reply }) => reply("Hello " + (rawArgs || "world")),
  },
};
