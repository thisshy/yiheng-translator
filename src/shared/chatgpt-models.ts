/** Current Codex sign-in models, also used when the account catalog is unavailable. */
export const DEFAULT_CHATGPT_MODEL = "gpt-6.2-sol";
export const DEFAULT_CHATGPT_REASONING_EFFORT = "medium";
export const CHATGPT_FALLBACK_MODELS = [
  "gpt-6.3-astra",
  DEFAULT_CHATGPT_MODEL,
  "gpt-6.2-astra",
  "gpt-6.1-terra",
  "gpt-6.1-sol",
  "gpt-6-astra",
  "gpt-6-sol",
  "gpt-6-luna",
  "gpt-5.6-sol",
  "gpt-5.6-terra",
  "gpt-5.6-luna",
] as const;
