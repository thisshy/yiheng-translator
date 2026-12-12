import { AssistantError, isServiceOverloaded } from "../../shared/k-assistant";

const delays = [3, 8];
export interface RetryWait {
  attempt: number;
  limit: number;
  seconds: number;
}

function retryDelay(error: unknown, attempt: number): number | undefined {
  const delay = delays[attempt];
  if (
    delay === undefined ||
    !(error instanceof Error) ||
    error.name === "AbortError"
  )
    return;
  const hint = error instanceof AssistantError ? error : undefined;
  if (!(hint?.retryable ?? isServiceOverloaded(error.message))) return;
  const seconds = Math.max(delay, Math.ceil(hint?.retryAfter ?? 0));
  // A longer Retry-After requires manual continuation, never an early retry.
  if (seconds <= 60) return seconds;
}

function waitForRetry(
  seconds: number,
  signal: AbortSignal,
  tick: (remaining: number) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const deadline = Date.now() + seconds * 1000;
    let timer: number;
    const abort = () => {
      window.clearTimeout(timer);
      reject(signal.reason);
    };
    const update = () => {
      const ms = deadline - Date.now();
      if (ms <= 0) {
        signal.removeEventListener("abort", abort);
        resolve();
        return;
      }
      timer = window.setTimeout(update, Math.min(1000, ms));
      tick(Math.ceil(ms / 1000));
    };
    signal.addEventListener("abort", abort, { once: true });
    update();
  });
}

/** Each attempt replaces the same paragraph. Never append a failed stream. */
export async function translateWithRetry(
  run: () => Promise<string>,
  signal: AbortSignal,
  onWait: (wait?: RetryWait) => void,
): Promise<string> {
  for (let attempt = 0; ; attempt++) {
    signal.throwIfAborted();
    try {
      return await run();
    } catch (error) {
      signal.throwIfAborted();
      const delay = retryDelay(error, attempt);
      if (delay === undefined) throw error;
      try {
        await waitForRetry(delay, signal, (seconds) =>
          onWait({ attempt: attempt + 1, limit: delays.length, seconds }),
        );
      } finally {
        onWait();
      }
    }
  }
}
