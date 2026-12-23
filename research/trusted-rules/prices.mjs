// Dollars per million tokens, from platform.claude.com/docs/en/about-claude/pricing on 2026-12-23.
// Haiku 5.5 costs more past 100,000 tokens in one prompt. These prompts are far shorter.
const PRICES = {
  "claude-opus-5-6": { in: 4, out: 20 },
  "claude-sonnet-5-6": { in: 2, out: 10 },
  "claude-haiku-5-5": { in: 0.1, out: 0.5 },
};
export const MODELS = Object.keys(PRICES);
/** No caching is asked for, so every input token is at the full price. */
export const cost = (model, usage) =>
  usage.reduce((sum, u) => sum + (u.input_tokens * PRICES[model].in + u.output_tokens * PRICES[model].out) / 1e6, 0);
