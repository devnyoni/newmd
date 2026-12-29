/**
 * AI Category Commands Plugin (plugins/ai.mjs)
 *
 * Ongeza command mpya kwenye `commands` na weka code yake kwenye `handlers`,
 * au weka `{ name, aliases, description, run }` moja kwa moja ndani ya `commands`.
 * Itajipakia moja kwa moja na kuonekana chini ya AI kwenye .menu na .menu2.
 */
export default {
  category: "AI",
  isCategoryPack: true,
  commands: [
    "ai", "bot", "gpt", "gpt4o", "chatgpt", "deepseek",
    "gemini", "claude", "grok", "qwen", "llama", "summarize",
    "translate", "explain", "code", "essay", "story", "poem",
    "speech", "bioai", "captionai", "emailai", "interview", "swahili",
    "english", "fixgrammar", "rewrite", "bullets", "proscons", "quizme",
    "studyplan", "workout", "recipe", "debug", "sql", "regexai",
    "businessplan", "marketing", "slogan", "jokeai", "roastai", "formalletter",
    "apology", "cv", "tagline",
  ],
  handlers: {
    // Mfano: ongeza command mpya hapa:
    // mycmd: async ({ rawArgs, reply }) => reply("Hello " + (rawArgs || "world")),
  },
};
