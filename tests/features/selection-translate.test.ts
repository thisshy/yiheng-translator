import { afterEach, describe, expect, it, vi } from "vitest";

import type { FeatureContext } from "../../src/content/features/context";
import {
  init,
  isSingleWord,
  matchesSite,
  parseDictionaryResponse,
  selectVoice,
  wordContext,
} from "../../src/content/features/selection-translate";

afterEach(() => {
  document.body.replaceChildren();
  document.documentElement
    .querySelectorAll('[data-imt="selection"]')
    .forEach((element) => element.remove());
  vi.restoreAllMocks();
});

describe("selection translation", () => {
  it("shows the translated panel and closes it with Escape", async () => {
    const paragraph = document.createElement("p");
    paragraph.textContent = "Selected text";
    document.body.append(paragraph);
    const range = {
      getBoundingClientRect: () => ({
        left: 10,
        top: 20,
        right: 80,
        bottom: 35,
        width: 70,
        height: 15,
      }),
    } as unknown as Range;
    vi.spyOn(window, "getSelection").mockReturnValue({
      anchorNode: paragraph.firstChild,
      focusNode: paragraph.firstChild,
      rangeCount: 1,
      getRangeAt: () => range,
      toString: () => "Selected text",
    } as unknown as Selection);

    const ctx: FeatureContext = {
      config: {
        sourceLanguage: "auto",
        targetLanguage: "zh-CN",
        selection: { enabled: true },
      } as FeatureContext["config"],
      rule: { matches: ["<all_urls>"] },
      translateText: vi.fn().mockResolvedValue("选中的文字"),
      translateParagraph: vi.fn(),
      toggleTranslate: vi.fn(),
      isTranslated: vi.fn(),
    };
    const dispose = init(ctx);

    paragraph.dispatchEvent(
      new MouseEvent("mouseup", { bubbles: true, clientX: 80, clientY: 35 }),
    );
    const host = document.querySelector<HTMLElement>('[data-imt="selection"]')!;
    expect(host).not.toBeNull();
    host.shadowRoot!.querySelector<HTMLButtonElement>(".trigger")!.click();

    await vi.waitFor(() => {
      expect(host.shadowRoot!.querySelector(".result")!.textContent).toBe(
        "选中的文字",
      );
    });
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(document.querySelector('[data-imt="selection"]')).toBeNull();
    dispose();
  });

  it("opens the same panel directly for a context-menu selection", async () => {
    const ctx: FeatureContext = {
      config: {
        sourceLanguage: "en",
        targetLanguage: "zh-CN",
        selection: {
          enabled: true,
          dictionary: false,
          triggerMode: "icon-click",
        },
      } as unknown as FeatureContext["config"],
      rule: { matches: ["<all_urls>"] },
      translateText: vi.fn().mockResolvedValue("选中的文字"),
      translateParagraph: vi.fn(),
      toggleTranslate: vi.fn(),
      isTranslated: vi.fn(),
    };
    const dispose = init(ctx);

    const event = new CustomEvent("imt:translate-selection", {
      cancelable: true,
      detail: { text: "Selected text" },
    });
    expect(document.dispatchEvent(event)).toBe(false);

    const host = document.querySelector<HTMLElement>('[data-imt="selection"]')!;
    expect(
      host.shadowRoot!.querySelector<HTMLButtonElement>(".trigger")!.hidden,
    ).toBe(true);
    await vi.waitFor(() => {
      expect(host.shadowRoot!.querySelector(".result")!.textContent).toBe(
        "选中的文字",
      );
    });
    expect(ctx.translateText).toHaveBeenCalledWith(
      "Selected text",
      "en",
      "zh-CN",
    );
    dispose();
  });

  it("keeps prices as wrapping prose alongside real inline math", async () => {
    const ctx: FeatureContext = {
      config: {
        sourceLanguage: "en",
        targetLanguage: "zh-CN",
        selection: { enabled: true, dictionary: false },
      } as FeatureContext["config"],
      rule: { matches: ["<all_urls>"] },
      translateText: vi
        .fn()
        .mockResolvedValue("支付了 $100k，又支付了 $100k。公式 $x^2$"),
      translateParagraph: vi.fn(),
      toggleTranslate: vi.fn(),
      isTranslated: vi.fn(),
    };
    const dispose = init(ctx);
    const text =
      "They refused to refund the $100k I paid for research. I paid $100k. See $x^2$.";
    document.dispatchEvent(
      new CustomEvent("imt:translate-selection", { detail: { text } }),
    );
    const card = document.querySelector('[data-imt="selection"]')!.shadowRoot!;
    await vi.waitFor(() =>
      expect(card.querySelectorAll("math")).toHaveLength(2),
    );
    expect(card.querySelector(".source")!.textContent).toContain(
      text.split(" See")[0],
    );
    expect(card.querySelector(".result")!.textContent).toContain(
      "支付了 $100k，又支付了 $100k。",
    );
    expect(
      [...card.querySelectorAll("annotation")].map((el) => el.textContent),
    ).toEqual(["x^2", "x^2"]);
    dispose();
  });

  it("renders a structured dictionary directly for a single word", async () => {
    const paragraph = document.createElement("p");
    paragraph.textContent = "hello";
    document.body.append(paragraph);
    vi.spyOn(window, "getSelection").mockReturnValue({
      anchorNode: paragraph.firstChild,
      focusNode: paragraph.firstChild,
      rangeCount: 1,
      getRangeAt: () =>
        ({
          getBoundingClientRect: () => ({
            right: 60,
            bottom: 30,
            width: 40,
            height: 12,
          }),
        }) as unknown as Range,
      toString: () => "hello",
    } as unknown as Selection);
    const assistant = {
      complete: vi.fn().mockResolvedValue(
        JSON.stringify({
          word: "hello",
          phonetic: "/həˈloʊ/",
          parts: [
            {
              partOfSpeech: "interjection",
              definitions: ["问候语"],
              examples: ["Hello, world."],
            },
          ],
        }),
      ),
    };
    const dispose = init(
      {
        config: {
          sourceLanguage: "en",
          targetLanguage: "zh-CN",
          service: "openai-compatible",
          selection: {
            enabled: true,
            dictionary: true,
            triggerMode: "direct",
          },
        } as unknown as FeatureContext["config"],
        rule: { matches: ["<all_urls>"] },
        translateText: vi.fn(),
        translateParagraph: vi.fn(),
        toggleTranslate: vi.fn(),
        isTranslated: vi.fn(),
      },
      { assistant },
    );

    paragraph.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
    const host = document.querySelector<HTMLElement>('[data-imt="selection"]')!;
    await vi.waitFor(() =>
      expect(host.shadowRoot!.querySelector(".result")!.textContent).toContain(
        "问候语",
      ),
    );
    expect(assistant.complete).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "dictionary", text: "hello" }),
      expect.any(AbortSignal),
    );
    dispose();
  });

  it("uses only the sentence around the selected term", () => {
    const node = document.createTextNode(
      "Previous. We measure strain in spacetime. Next.",
    );
    const range = document.createRange();
    range.setStart(node, node.data.indexOf("strain"));
    range.setEnd(node, range.startOffset + 6);
    expect(
      wordContext({ getRangeAt: () => range } as unknown as Selection),
    ).toBe("We measure strain in spacetime");
    expect(isSingleWord("这是一个很长的句子")).toBe(false);
  });

  it("streams a sentence and cancels in-flight work when dismissed", async () => {
    const stream = vi.fn().mockImplementation((_request, emit, signal) => {
      emit("译文片段");
      return new Promise((_resolve, reject) =>
        signal.addEventListener("abort", () => reject(signal.reason)),
      );
    });
    const dispose = init(
      {
        config: {
          service: "chatgpt",
          sourceLanguage: "auto",
          targetLanguage: "zh-CN",
          selection: { enabled: true },
        } as FeatureContext["config"],
        rule: { matches: ["<all_urls>"] },
        translateText: vi.fn(),
        translateParagraph: vi.fn(),
        toggleTranslate: vi.fn(),
        isTranslated: vi.fn(),
      },
      {
        assistant: {
          stream,
          complete: vi.fn(),
          supportsStreaming: async () => true,
        },
      },
    );
    document.dispatchEvent(
      new CustomEvent("imt:translate-selection", {
        detail: { text: "Measure the strain" },
      }),
    );
    const card = document.querySelector('[data-imt="selection"]')!.shadowRoot!;
    await vi.waitFor(() =>
      expect(card.querySelector(".result")?.textContent).toBe("译文片段"),
    );
    expect(stream).toHaveBeenCalledTimes(1);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(stream.mock.calls[0]![2].aborted).toBe(true);
    dispose();
  });

  it("validates dictionary data, site patterns, and language voices", () => {
    expect(isSingleWord("mother-in-law")).toBe(true);
    expect(isSingleWord("two words")).toBe(false);
    expect(
      parseDictionaryResponse(
        '{"word":"run","parts":[{"partOfSpeech":"verb","definitions":["跑"],"examples":[]}]}',
      )?.parts[0]?.definitions,
    ).toEqual(["跑"]);
    expect(matchesSite("https://docs.example.com/a", ["*.example.com"])).toBe(
      true,
    );
    const voices = [
      { name: "English", lang: "en-US", default: false },
      { name: "Japanese", lang: "ja-JP", default: false },
    ] as SpeechSynthesisVoice[];
    expect(selectVoice(voices, "ja", "Japanese")?.name).toBe("Japanese");
  });
});
