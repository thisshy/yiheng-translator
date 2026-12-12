/** Current Codex sign-in models, also used when the account catalog is unavailable. */
export const DEFAULT_CHATGPT_MODEL = "gpt-6.2-sol";
export const DEFAULT_CHATGPT_REASONING_EFFORT = "medium";
export const CHATGPT_FALLBACK_MODELS = [
  "gpt-6.3-astra",
  DEFAULT_CHATGPT_MODEL,
  "gpt-6.2-astra",
] as const;

/** Filter picker suggestions only. Leave saved models and custom aliases intact. */
export function showChatgptModel(name: string): boolean {
  const match = /^gpt-(\d+)(?:\.(\d+))?/i.exec(name.trim());
  if (!match) return true;
  const major = Number(match[1]);
  const minor = Number(match[2] ?? 0);
  return major > 6 || (major === 6 && minor >= 2);
}
