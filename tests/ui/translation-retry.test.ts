import { afterEach, it, vi, expect } from "vitest";
import { AssistantError } from "../../src/shared/k-assistant";
import { translateWithRetry } from "../../src/ui/sidepanel/translation-retry";

afterEach(() => {
  vi.useRealTimers();
});

it("retries an overloaded paragraph after 3 and 8 seconds and then stops", async () => {
  vi.useFakeTimers();
  const run = vi
    .fn()
    .mockRejectedValue(new Error("Our servers are currently overloaded."));
  const result = expect(
    translateWithRetry(run, new AbortController().signal, vi.fn()),
  ).rejects.toThrow("overloaded");
  await vi.advanceTimersByTimeAsync(2999);
  expect(run).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(8000);
  expect(run).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(1);
  await result;
  expect(run).toHaveBeenCalledTimes(3);
  expect(vi.getTimerCount()).toBe(0);
});

it("honors retry-after and returns only the successful attempt", async () => {
  vi.useFakeTimers();
  const run = vi
    .fn()
    .mockRejectedValueOnce(new AssistantError("busy", true, 12))
    .mockResolvedValueOnce("ok");
  const result = translateWithRetry(run, new AbortController().signal, vi.fn());
  await vi.advanceTimersByTimeAsync(11999);
  expect(run).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(1);
  await expect(result).resolves.toBe("ok");
});

it.each([
  new AssistantError("credentials", false),
  new AssistantError("slow", true, 120),
])("does not retry %s", async (error) => {
  const run = vi.fn().mockRejectedValue(error);
  await expect(
    translateWithRetry(run, new AbortController().signal, vi.fn()),
  ).rejects.toBe(error);
  expect(run).toHaveBeenCalledOnce();
});
