import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/preact";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const browserMock = vi.hoisted(() => {
  const messageListeners = new Set<(message: unknown) => void>();
  const activatedListeners = new Set<() => void>();
  const updatedListeners = new Set<() => void>();
  const tabEvent = (listeners: Set<() => void>) => ({
    addListener: vi.fn((listener: () => void) => listeners.add(listener)),
    removeListener: vi.fn((listener: () => void) => listeners.delete(listener)),
  });
  return {
    messageListeners,
    activatedListeners,
    updatedListeners,
    runtime: {
      onMessage: {
        addListener: vi.fn((listener: (message: unknown) => void) =>
          messageListeners.add(listener),
        ),
        removeListener: vi.fn((listener: (message: unknown) => void) =>
          messageListeners.delete(listener),
        ),
      },
      getURL: vi.fn((path: string) => `chrome-extension://test/${path}`),
      openOptionsPage: vi.fn().mockResolvedValue(undefined),
    },
    tabs: {
      getCurrent: vi.fn().mockResolvedValue(undefined),
      get: vi.fn(),
      query: vi.fn(),
      sendMessage: vi.fn(),
      captureVisibleTab: vi.fn(),
      create: vi.fn().mockResolvedValue(undefined),
      onActivated: tabEvent(activatedListeners),
      onUpdated: tabEvent(updatedListeners),
    },
    storage: {
      local: { get: vi.fn(), set: vi.fn() },
      session: { get: vi.fn(), set: vi.fn(), remove: vi.fn() },
      onChanged: { addListener: vi.fn(), removeListener: vi.fn() },
    },
  };
});

vi.mock("webextension-polyfill", () => ({ default: browserMock }));

import { DEFAULT_CONFIG } from "../../src/shared/config";
import type { AssistantClient } from "../../src/shared/k-assistant";
import { SidePanel } from "../../src/ui/sidepanel/index";

let storage: Record<string, unknown>;
let session: Record<string, unknown>;
let currentTab: { id: number; title: string; url: string; windowId?: number };
let translated: Set<number>;
const writeClipboard = vi.fn().mockResolvedValue(undefined);
const IMAGE_DATA_URL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl1sAAAAASUVORK5CYII=";
const IMAGE_SOURCE = "Hello from screenshot";
const IMAGE_TRANSLATION = "截图中的你好";
const IMAGE_RESPONSE = JSON.stringify({
  source: IMAGE_SOURCE,
  translation: IMAGE_TRANSLATION,
});

class MockUtterance {
  lang = "";
  rate = 1;
  voice: SpeechSynthesisVoice | null = null;
  onend: (() => void) | null = null;
  onerror: ((event: { error: string }) => void) | null = null;
  constructor(public text: string) {}
}

const speak = vi.fn();

function pasteImage(element: Element): void {
  const bytes = Uint8Array.from(
    atob(IMAGE_DATA_URL.split(",")[1]!),
    (character) => character.charCodeAt(0),
  );
  const file = new File([bytes], "clipboard.png", { type: "image/png" });
  fireEvent.paste(element, {
    clipboardData: {
      items: [{ kind: "file", type: file.type, getAsFile: () => file }],
    },
  });
}

function idleAssistant(): AssistantClient {
  return {
    complete: vi.fn().mockResolvedValue("你好"),
    supportsStreaming: vi.fn().mockResolvedValue(false),
    stream: vi.fn(),
  };
}

function imageAssistant(): AssistantClient {
  return {
    ...idleAssistant(),
    complete: vi.fn().mockResolvedValue(IMAGE_RESPONSE),
  };
}

beforeEach(() => {
  storage = {
    config: { ...structuredClone(DEFAULT_CONFIG), uiLanguage: "zh-CN" },
    kSidePanelHistory: [],
  };
  session = {};
  window.history.replaceState(null, "", window.location.pathname);
  browserMock.tabs.getCurrent.mockReset().mockResolvedValue(undefined);
  browserMock.storage.session.remove.mockImplementation(async (key) => {
    delete session[key];
  });
  currentTab = {
    id: 8,
    title: "Article",
    url: "https://example.com/article",
    windowId: 2,
  };
  translated = new Set();
  browserMock.messageListeners.clear();
  browserMock.activatedListeners.clear();
  browserMock.updatedListeners.clear();
  browserMock.tabs.query
    .mockReset()
    .mockImplementation(async () => [{ ...currentTab }]);
  browserMock.tabs.captureVisibleTab
    .mockReset()
    .mockResolvedValue(IMAGE_DATA_URL);
  browserMock.tabs.sendMessage
    .mockReset()
    .mockImplementation(async (id, message) => {
      if (message.type === "getPageState") {
        return {
          title: currentTab.title,
          url: currentTab.url,
          translated: translated.has(id),
        };
      }
      if (message.type === "getSelectionText")
        return { text: "selected sentence" };
      if (message.type === "toggleTranslate") {
        if (translated.has(id)) translated.delete(id);
        else translated.add(id);
      }
      return undefined;
    });
  browserMock.storage.local.get.mockReset().mockImplementation(async (key) => ({
    [key]: storage[key],
  }));
  browserMock.storage.local.set
    .mockReset()
    .mockImplementation(async (value) => {
      Object.assign(storage, value);
    });
  browserMock.storage.session.get
    .mockReset()
    .mockImplementation(async (key) => ({ [key]: session[key] }));
  browserMock.storage.session.set
    .mockReset()
    .mockImplementation(async (value) => Object.assign(session, value));
  browserMock.storage.onChanged.addListener.mockReset();
  browserMock.storage.onChanged.removeListener.mockReset();
  speak.mockReset();
  vi.stubGlobal("SpeechSynthesisUtterance", MockUtterance);
  vi.stubGlobal("speechSynthesis", {
    getVoices: vi.fn(() => [
      { lang: "en-US", localService: true, name: "English" },
      { lang: "zh-CN", localService: true, name: "Chinese" },
    ]),
    speak,
    cancel: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
  writeClipboard.mockClear();
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: {
      writeText: writeClipboard,
      readText: vi.fn().mockResolvedValue(""),
    },
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("SidePanel", () => {
  it("opens ready for input and only fills selected text without model requests", async () => {
    const assistant = idleAssistant();
    render(<SidePanel assistant={assistant} />);
    const source = await screen.findByLabelText("输入要翻译的文字");
    await waitFor(() => expect(document.activeElement).toBe(source));
    expect(
      screen.queryByRole("button", { name: /粘贴文本|试读论文示例/ }),
    ).toBeNull();
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "翻译文字" })
        .disabled,
    ).toBe(true);
    const readSelection = screen.getByRole<HTMLButtonElement>("button", {
      name: "读取网页选中内容",
    });
    await waitFor(() => expect(readSelection.disabled).toBe(false));
    fireEvent.click(readSelection);
    await screen.findByDisplayValue("selected sentence");
    expect(browserMock.tabs.sendMessage).toHaveBeenCalledWith(
      8,
      { type: "getSelectionText" },
      { frameId: 0 },
    );
    const token = "11111111-1111-1111-1111-111111111111";
    session[`kWorkspaceSelection:${token}`] = " new selection ";
    act(() => {
      window.history.replaceState(null, "", `#${token}`);
      window.dispatchEvent(new Event("hashchange"));
    });
    await screen.findByDisplayValue("new selection");
    expect(window.location.hash).toBe("");
    expect(assistant.complete).not.toHaveBeenCalled();
    expect(assistant.stream).not.toHaveBeenCalled();
    expect(assistant.supportsStreaming).not.toHaveBeenCalled();
  });

  it("translates with Ctrl+Enter, copies output, and restores its draft after reopening", async () => {
    const assistant: AssistantClient = {
      complete: vi.fn(),
      supportsStreaming: vi.fn().mockResolvedValue(true),
      stream: vi.fn().mockImplementation(async (_request, onPartial) => {
        onPartial("你");
        onPartial("你好");
        return "你好";
      }),
    };
    const view = render(<SidePanel assistant={assistant} />);
    const source = await screen.findByLabelText("输入要翻译的文字");
    fireEvent.input(source, { target: { value: "hello" } });
    fireEvent.keyDown(source, { key: "Enter", ctrlKey: true });
    await waitFor(() =>
      expect(storage.kSidePanelHistory).toEqual([
        expect.objectContaining({ source: "hello", translation: "你好" }),
      ]),
    );
    expect(assistant.stream).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "translate", text: "hello" }),
      expect.any(Function),
      expect.any(AbortSignal),
    );
    fireEvent.click(screen.getByRole("button", { name: "更多复制方式" }));
    fireEvent.click(screen.getByRole("button", { name: "复制译文" }));
    await waitFor(() => expect(writeClipboard).toHaveBeenCalledWith("你好"));
    await screen.findByText("已复制");
    await waitFor(() =>
      expect(session.kSidePanelDraft).toEqual(
        expect.objectContaining({ source: "hello", output: "你好" }),
      ),
    );
    view.unmount();
    const reopened = render(<SidePanel assistant={assistant} />);
    await screen.findByDisplayValue("hello");
    await waitFor(() =>
      expect(
        reopened.container.querySelector(".side-output")?.textContent,
      ).toBe("你好"),
    );
    expect(assistant.stream).toHaveBeenCalledTimes(1);
  });

  it("copies a display formula and exits focus with Escape", async () => {
    const assistant = idleAssistant();
    const view = render(<SidePanel assistant={assistant} />);
    const source = await screen.findByLabelText("输入要翻译的文字");
    fireEvent.input(source, { target: { value: "$$E=mc^2$$" } });
    fireEvent.click(screen.getByRole("button", { name: "公式预览" }));
    fireEvent.click(
      screen.getAllByRole("button", { name: "复制 LaTeX 公式" })[0],
    );
    expect(writeClipboard).toHaveBeenCalledWith("E=mc^2");
    fireEvent.click(screen.getByRole("button", { name: "专注阅读" }));
    expect(
      view.container.querySelector("main")?.getAttribute("data-focus"),
    ).toBe("true");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(
      view.container.querySelector("main")?.getAttribute("data-focus"),
    ).toBe("false");
    expect(assistant.complete).not.toHaveBeenCalled();
    expect(assistant.stream).not.toHaveBeenCalled();
    expect(storage.kSidePanelHistory).toEqual([]);
  });

  it("defines matching glossary terms only on demand without replacing the translation", async () => {
    storage.config = {
      ...DEFAULT_CONFIG,
      glossaries: [{ k: "chirp mass", v: "啁啾质量" }],
    };
    const assistant = idleAssistant();
    vi.mocked(assistant.complete)
      .mockResolvedValueOnce("测量啁啾质量。")
      .mockResolvedValueOnce(
        JSON.stringify({
          source: "chirp mass",
          translation: "啁啾质量",
          definition: "由双星质量决定。",
        }),
      );
    const view = render(<SidePanel assistant={assistant} />);
    const source = await screen.findByLabelText("输入要翻译的文字");
    fireEvent.input(source, { target: { value: "Measure the chirp mass." } });
    fireEvent.click(screen.getByRole("button", { name: "翻译文字" }));
    const term = await screen.findByRole("button", { name: "啁啾质量" });
    expect(assistant.complete).toHaveBeenCalledTimes(1);
    fireEvent.click(term);
    await screen.findByText("由双星质量决定。");
    fireEvent.click(screen.getByRole("button", { name: "复制术语" }));
    expect(writeClipboard).toHaveBeenCalledWith("chirp mass · 啁啾质量");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(view.container.querySelector(".side-output")?.textContent).toBe(
      "测量啁啾质量。",
    );
    expect(assistant.complete).toHaveBeenCalledTimes(2);
  });

  it("renders source and translation formulas while preserving editable and copied LaTeX", async () => {
    const original = String.raw`Energy \(E=mc^2\).`;
    const translation = String.raw`能量 \(E=mc^2\)。\n\[\frac{a}{b}=\sqrt{x}\]`;
    const assistant = {
      ...idleAssistant(),
      complete: vi.fn().mockResolvedValue(translation),
    };
    const view = render(<SidePanel assistant={assistant} />);
    const source =
      await screen.findByLabelText<HTMLTextAreaElement>("输入要翻译的文字");
    fireEvent.input(source, { target: { value: original } });
    fireEvent.click(screen.getByRole("button", { name: "翻译文字" }));
    await waitFor(() =>
      expect(
        view.container.querySelectorAll(".side-output .katex"),
      ).toHaveLength(2),
    );
    expect(
      view.container.querySelectorAll(".side-source-preview .katex"),
    ).toHaveLength(1);
    expect(source.hidden).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "更多复制方式" }));
    fireEvent.click(screen.getByRole("button", { name: "复制译文" }));
    await waitFor(() =>
      expect(writeClipboard).toHaveBeenCalledWith(translation),
    );
    fireEvent.click(screen.getByRole("button", { name: "编辑原文" }));
    await waitFor(() => expect(source.hidden).toBe(false));
    expect(document.activeElement).toBe(source);
    expect(source.value).toBe(original);
    fireEvent.input(source, { target: { value: String.raw`New \(x^2\).` } });
    fireEvent.click(screen.getByRole("button", { name: "公式预览" }));
    await waitFor(() => expect(source.hidden).toBe(true));
    expect(
      view.container.querySelector(".side-source-preview annotation")
        ?.textContent,
    ).toBe("x^2");
    expect(assistant.complete).toHaveBeenCalledTimes(1);
    expect(assistant.stream).not.toHaveBeenCalled();
    fireEvent.keyDown(view.container.querySelector(".side-source-preview")!, {
      key: "Enter",
      ctrlKey: true,
    });
    await waitFor(() => expect(assistant.complete).toHaveBeenCalledTimes(2));
  });

  it("renders recognized image formulas and restores formula previews from the session draft", async () => {
    const original = String.raw`Growth \(\tilde{\ell}\gg1\).`;
    const translation = String.raw`增长 \(\tilde{\ell}\gg1\)。`;
    const assistant = {
      ...idleAssistant(),
      complete: vi
        .fn()
        .mockResolvedValue(JSON.stringify({ source: original, translation })),
    };
    const view = render(<SidePanel assistant={assistant} />);
    pasteImage(await screen.findByLabelText("输入要翻译的文字"));
    fireEvent.click(await screen.findByRole("button", { name: "翻译图片" }));
    await waitFor(() =>
      expect(
        view.container.querySelectorAll(".side-source-preview .katex"),
      ).toHaveLength(1),
    );
    expect(view.container.querySelectorAll(".side-output .katex")).toHaveLength(
      1,
    );
    fireEvent.click(screen.getByRole("button", { name: "朗读原文" }));
    expect(speak).toHaveBeenCalledWith(
      expect.objectContaining({ text: original }),
    );
    await waitFor(() =>
      expect(session.kSidePanelDraft).toEqual(
        expect.objectContaining({
          imageOriginal: original,
          output: translation,
        }),
      ),
    );
    view.unmount();
    const reopened = render(<SidePanel assistant={assistant} />);
    await waitFor(() =>
      expect(
        reopened.container.querySelectorAll(".side-source-preview .katex"),
      ).toHaveLength(1),
    );
    expect(
      reopened.container.querySelectorAll(".side-output .katex"),
    ).toHaveLength(1);
    expect(assistant.complete).toHaveBeenCalledTimes(1);
  });

  it("persists a preset, previews custom colors and restores the theme paper", async () => {
    const view = render(<SidePanel assistant={idleAssistant()} />);
    fireEvent.click(await screen.findByRole("button", { name: "底色" }));
    fireEvent.click(screen.getByRole("button", { name: "豆沙绿" }));
    const storedPaper = () =>
      (storage.config as typeof DEFAULT_CONFIG).sidePanel.backgroundColor;
    await waitFor(() => expect(storedPaper()).toBe("#cadaca"));
    view.unmount();
    render(<SidePanel assistant={idleAssistant()} />);
    fireEvent.click(await screen.findByRole("button", { name: "底色" }));
    const paper = () =>
      screen.getByRole("main").style.getPropertyValue("--paper-color");
    expect(paper()).toBe("#cadaca");
    const picker = screen.getByLabelText("自选颜色");
    fireEvent.input(picker, { target: { value: "#000000" } });
    expect(paper()).toBe("#848484");
    fireEvent.change(picker, { target: { value: "#000000" } });
    await waitFor(() => expect(storedPaper()).toBe("#000000"));
    fireEvent.click(screen.getByRole("button", { name: "恢复主题底色" }));
    await waitFor(() => expect(storedPaper()).toBeUndefined());
    expect(paper()).toBe("#e9e4d8");
  });

  it("clears a previous translation when the original is erased", async () => {
    render(<SidePanel assistant={idleAssistant()} />);
    const source = await screen.findByLabelText("输入要翻译的文字");
    fireEvent.input(source, { target: { value: "hello" } });
    fireEvent.click(screen.getByRole("button", { name: "翻译文字" }));
    await screen.findByText("你好", { selector: ".side-output" });
    fireEvent.input(source, { target: { value: " " } });
    await screen.findByText("译文会显示在这里");
    expect(screen.queryByText("原文已修改，点击翻译更新结果")).toBeNull();
  });

  it.each([
    {
      source: "First paragraph.\n\nSecond paragraph.",
      preview: "#read-source-1",
      shortcut: { ctrlKey: true },
    },
    {
      source: "Mass is $m_1 + m_2$.",
      preview: "#side-source-preview",
      shortcut: { metaKey: true },
    },
  ])(
    "selects the raw original from a reading preview with the select-all shortcut",
    async ({ source, preview, shortcut }) => {
      const view = render(<SidePanel assistant={idleAssistant()} />);
      const editor =
        await screen.findByLabelText<HTMLTextAreaElement>("输入要翻译的文字");
      fireEvent.input(editor, { target: { value: source } });
      fireEvent.click(screen.getByRole("button", { name: "翻译文字" }));
      await waitFor(() =>
        expect(view.container.querySelector(preview)).not.toBeNull(),
      );
      const trigger = view.container.querySelector(preview)!;
      expect(editor.hidden).toBe(true);
      expect(fireEvent.keyDown(trigger, { key: "a", ...shortcut })).toBe(false);
      expect(editor.hidden).toBe(false);
      expect(document.activeElement).toBe(editor);
      expect(
        editor.value.slice(editor.selectionStart, editor.selectionEnd),
      ).toBe(source);
      fireEvent.input(editor, { target: { value: "" } });
      await screen.findByText("译文会显示在这里");
    },
  );

  it("copies the matching source directly and returns to the full source after deselection", async () => {
    const highlights = new Map();
    vi.stubGlobal("CSS", { highlights });
    vi.stubGlobal("Highlight", class {});
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        disconnect() {}
      },
    );
    const originalRects = Range.prototype.getClientRects;
    Object.defineProperty(Range.prototype, "getClientRects", {
      configurable: true,
      value: () => [],
    });
    const assistant = idleAssistant();
    vi.mocked(assistant.complete)
      .mockResolvedValueOnce("第一段。")
      .mockResolvedValueOnce("第二段。");
    const view = render(<SidePanel assistant={assistant} />);
    const input = await screen.findByLabelText("输入要翻译的文字");
    const original = "First.\n\nSecond.";
    fireEvent.input(input, { target: { value: original } });
    fireEvent.click(screen.getByRole("button", { name: "翻译文字" }));
    const result = await screen.findByText("第二段。");
    const copy = screen.getByRole("button", { name: "复制原文" });
    expect(screen.queryByRole("button", { name: "复制译文" })).toBeNull();
    const selection = window.getSelection()!;
    const range = document.createRange();
    range.selectNodeContents(result);
    selection.removeAllRanges();
    selection.addRange(range);
    fireEvent(document, new Event("selectionchange"));
    await waitFor(() => expect(copy.title).toBe("复制对应原文"));
    expect(fireEvent.mouseDown(copy, { button: 0 })).toBe(false);
    fireEvent.click(copy);
    expect(writeClipboard).toHaveBeenLastCalledWith("Second.");
    selection.removeAllRanges();
    fireEvent(document, new Event("selectionchange"));
    await waitFor(() => expect(copy.title).toBe(""));
    fireEvent.click(copy);
    expect(writeClipboard).toHaveBeenLastCalledWith(original);
    view.unmount();
    Object.defineProperty(Range.prototype, "getClientRects", {
      configurable: true,
      value: originalRects,
    });
  });

  it("aligns actual translation units, keeps favorites searchable and swaps complete text", async () => {
    const assistant = idleAssistant();
    vi.mocked(assistant.complete)
      .mockResolvedValueOnce("首段。\n\n补充。")
      .mockResolvedValueOnce("末段。");
    const view = render(<SidePanel assistant={assistant} />);
    const source = await screen.findByLabelText("输入要翻译的文字");
    fireEvent.input(source, {
      target: { value: "The first paragraph.\n\nThe second paragraph." },
    });
    fireEvent.click(screen.getByRole("button", { name: "翻译文字" }));
    await waitFor(() =>
      expect(
        view.container.querySelectorAll("[id^=read-source-]"),
      ).toHaveLength(2),
    );
    expect(assistant.complete).toHaveBeenCalledTimes(2);
    fireEvent.click(view.container.querySelector("#read-source-1")!);
    expect(
      view.container
        .querySelector("#read-result-1")
        ?.getAttribute("data-active"),
    ).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "更多复制方式" }));
    fireEvent.click(screen.getByRole("button", { name: "复制双语" }));
    expect(writeClipboard).toHaveBeenCalledWith(
      "The first paragraph.\n首段。\n\n补充。\n\nThe second paragraph.\n末段。",
    );
    fireEvent.click(
      view.container.querySelector<HTMLButtonElement>(
        ".side-result-card button[aria-pressed=false]:last-child",
      )!,
    );
    await waitFor(() =>
      expect(storage.kSidePanelHistory).toEqual([
        expect.objectContaining({ starred: true }),
      ]),
    );
    const library = view.container.querySelector<HTMLDetailsElement>(
      ".side-history-disclosure",
    )!;
    library.open = true;
    fireEvent.click(screen.getByRole("button", { name: "只看收藏" }));
    fireEvent.input(screen.getByRole("searchbox"), {
      target: { value: "missing phrase" },
    });
    await screen.findByText("没有匹配的记录");
    fireEvent.input(screen.getByRole("searchbox"), {
      target: { value: "补充" },
    });
    expect(library.querySelectorAll("li")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "清空历史" }));
    await waitFor(() => expect(library.querySelectorAll("li")).toHaveLength(1));
    fireEvent.click(screen.getByRole("button", { name: "交换语言" }));
    await waitFor(() =>
      expect((source as HTMLTextAreaElement).value).toBe(
        "首段。\n\n补充。\n\n末段。",
      ),
    );
    expect(view.container.querySelector("#read-result-0")?.textContent).toBe(
      "The first paragraph.",
    );
    expect((screen.getByLabelText("原文语言") as HTMLSelectElement).value).toBe(
      "zh-CN",
    );
    expect((screen.getByLabelText("目标语言") as HTMLSelectElement).value).toBe(
      "en",
    );
  });

  it("edits only the selected occurrence and saves its source term for future translations", async () => {
    const assistant = idleAssistant();
    vi.mocked(assistant.complete)
      .mockResolvedValueOnce("合并与合并")
      .mockResolvedValueOnce(
        JSON.stringify({ source: "merger", alternatives: ["并合"] }),
      )
      .mockResolvedValueOnce("并合");
    const view = render(<SidePanel assistant={assistant} />);
    const input = await screen.findByLabelText("输入要翻译的文字");
    fireEvent.input(input, { target: { value: "The merger and the merger" } });
    fireEvent.click(screen.getByRole("button", { name: "翻译文字" }));
    await waitFor(() =>
      expect(view.container.querySelector("[data-term-offset]")).toBeTruthy(),
    );
    const span =
      view.container.querySelector<HTMLElement>("[data-term-offset]")!;
    const range = document.createRange();
    range.setStart(span.firstChild!, 3);
    range.setEnd(span.firstChild!, 5);
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(range);
    fireEvent.click(span);
    expect(window.getSelection()?.toString()).toBe("合并");
    expect(view.container.querySelector(".term-editor")).toBeNull();
    expect(assistant.complete).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "备选译法" }));
    fireEvent.click(await screen.findByRole("button", { name: "并合" }));
    fireEvent.click(screen.getByRole("button", { name: "加入术语表" }));
    await screen.findByText("已保存到术语表");
    expect((storage.config as typeof DEFAULT_CONFIG).glossaries).toContainEqual(
      { k: "merger", v: "并合" },
    );
    fireEvent.click(screen.getByRole("button", { name: "替换选中词" }));
    expect(view.container.querySelector(".side-output")?.textContent).toBe(
      "合并与并合",
    );
    fireEvent.click(screen.getByRole("button", { name: "翻译文字" }));
    await waitFor(() =>
      expect(assistant.complete).toHaveBeenLastCalledWith(
        expect.objectContaining({
          instruction: expect.stringContaining("merger"),
        }),
        expect.anything(),
      ),
    );
  });

  it("cleans just the pasted range, preserving paragraphs, caret and undo", async () => {
    render(<SidePanel assistant={idleAssistant()} />);
    const input =
      await screen.findByLabelText<HTMLTextAreaElement>("输入要翻译的文字");
    fireEvent.input(input, { target: { value: "Keep\nthis [here] end" } });
    input.setSelectionRange(10, 16);
    const raw =
      "A black hole merger in\r\nanother galaxy.\r\n\r\n另一段的\r\n内容。";
    const formatted =
      "A black hole merger in another galaxy.\n\n另一段的内容。";
    fireEvent.paste(input, {
      clipboardData: { items: [], getData: () => raw },
    });
    expect(input.value).toBe("Keep\nthis " + formatted + " end");
    expect(input.selectionStart).toBe(10 + formatted.length);
    fireEvent.click(screen.getByRole("button", { name: "撤销整理" }));
    expect(input.value).toBe(
      "Keep\nthis " + raw.replaceAll("\r\n", "\n") + " end",
    );
  });

  it("applies the same cleanup to the paste button", async () => {
    render(<SidePanel assistant={idleAssistant()} />);
    const input =
      await screen.findByLabelText<HTMLTextAreaElement>("输入要翻译的文字");
    fireEvent.input(input, { target: { value: "old text" } });
    vi.mocked(navigator.clipboard.readText).mockResolvedValueOnce(
      "First\nline.\n\nSecond\nline.",
    );
    fireEvent.click(screen.getByRole("button", { name: "粘贴" }));
    await waitFor(() =>
      expect(input.value).toBe("First line.\n\nSecond line."),
    );
    fireEvent.click(screen.getByRole("button", { name: "撤销整理" }));
    expect(input.value).toBe("First\nline.\n\nSecond\nline.");
  });

  it("can undo PDF cleanup before translation", async () => {
    render(<SidePanel assistant={idleAssistant()} />);
    const input = await screen.findByLabelText("输入要翻译的文字");
    fireEvent.input(input, { target: { value: "The first\nline." } });
    fireEvent.click(screen.getByRole("button", { name: "整理断行" }));
    await screen.findByDisplayValue("The first line.");
    fireEvent.click(screen.getByRole("button", { name: "撤销整理" }));
    await waitFor(() =>
      expect((input as HTMLTextAreaElement).value).toBe("The first\nline."),
    );
  });

  it("offers the new ChatGPT models even when the catalog is offline", async () => {
    const config = structuredClone(DEFAULT_CONFIG);
    config.services.chatgpt = {
      ...config.services.chatgpt!,
      enabled: true,
      model: "gpt-6.2-sol",
    };
    storage.config = { ...config, uiLanguage: "zh-CN" };
    const assistant = idleAssistant();
    const view = render(<SidePanel assistant={assistant} />);
    await screen.findByLabelText("输入要翻译的文字");
    fireEvent.click(view.container.querySelector(".side-service-label")!);
    fireEvent.click(await screen.findByRole("button", { name: "选择模型" }));
    const list = await screen.findByRole("list", { name: "选择模型" });
    expect(
      Array.from(
        list.querySelectorAll("button"),
        (button) => button.textContent,
      ),
    ).toEqual(["gpt-6.3-astra", "gpt-6.2-sol", "gpt-6.2-astra"]);
    expect(list.querySelector('[aria-current="true"]')?.textContent).toBe(
      "gpt-6.2-sol",
    );
    expect(assistant.complete).not.toHaveBeenCalled();
    expect(assistant.stream).not.toHaveBeenCalled();
  });

  it("loads older settings with a readable font and persists the chosen size", async () => {
    const oldConfig = structuredClone(DEFAULT_CONFIG);
    storage.config = {
      ...oldConfig,
      uiLanguage: "zh-CN",
      sidePanel: { enabled: true, service: "chatgpt", historyLimit: 50 },
    };
    const assistant = idleAssistant();
    const view = render(<SidePanel assistant={assistant} />);
    await screen.findByLabelText("输入要翻译的文字");
    const shell = view.container.querySelector<HTMLElement>(".side-shell")!;
    expect(shell.style.getPropertyValue("--side-font-size")).toBe("16px");
    fireEvent.click(screen.getByRole("button", { name: "增大字号" }));
    await waitFor(() =>
      expect(storage.config).toEqual(
        expect.objectContaining({
          sidePanel: expect.objectContaining({ fontSize: 17 }),
        }),
      ),
    );
    view.unmount();
    const reopened = render(<SidePanel assistant={assistant} />);
    await screen.findByLabelText("输入要翻译的文字");
    expect(
      reopened.container
        .querySelector<HTMLElement>(".side-shell")!
        .style.getPropertyValue("--side-font-size"),
    ).toBe("17px");
  });

  it("saves source and translation speeds separately and restores playback at those speeds", async () => {
    session.kSidePanelDraft = {
      source: "Hello",
      output: "你好",
      resultSource: "Hello",
      tool: "translate",
    };
    const assistant = idleAssistant();
    const view = render(<SidePanel assistant={assistant} />);
    const sourceRate = await screen.findByRole<HTMLSelectElement>("combobox", {
      name: "原文语速",
    });
    const translationRate = screen.getByRole<HTMLSelectElement>("combobox", {
      name: "译文语速",
    });
    expect(sourceRate.value).toBe("0.8");
    expect(translationRate.value).toBe("1");
    fireEvent.change(sourceRate, { target: { value: "0.6" } });
    await waitFor(() =>
      expect(storage.config).toMatchObject({
        sidePanel: { sourceSpeechRate: 0.6, translationSpeechRate: 1 },
      }),
    );
    fireEvent.change(translationRate, { target: { value: "1.25" } });
    await waitFor(() =>
      expect(storage.config).toMatchObject({
        sidePanel: { sourceSpeechRate: 0.6, translationSpeechRate: 1.25 },
      }),
    );
    view.unmount();
    render(<SidePanel assistant={assistant} />);
    expect(
      (
        await screen.findByRole<HTMLSelectElement>("combobox", {
          name: "原文语速",
        })
      ).value,
    ).toBe("0.6");
    expect(
      screen.getByRole<HTMLSelectElement>("combobox", { name: "译文语速" })
        .value,
    ).toBe("1.25");
    await screen.findByDisplayValue("Hello");
    fireEvent.click(screen.getByRole("button", { name: "朗读原文" }));
    expect(speak).toHaveBeenLastCalledWith(
      expect.objectContaining({ text: "Hello", lang: "en-US", rate: 0.6 }),
    );
    fireEvent.click(screen.getByRole("button", { name: "朗读译文" }));
    expect(speak).toHaveBeenLastCalledWith(
      expect.objectContaining({ text: "你好", lang: "zh-CN", rate: 1.25 }),
    );
    expect(assistant.complete).not.toHaveBeenCalled();
    expect(assistant.stream).not.toHaveBeenCalled();
  });

  it("previews a pasted image and only submits its image-only translation when requested", async () => {
    const assistant = imageAssistant();
    render(<SidePanel assistant={assistant} />);
    const source =
      await screen.findByLabelText<HTMLTextAreaElement>("输入要翻译的文字");
    pasteImage(source);
    const preview = await screen.findByRole<HTMLImageElement>("img", {
      name: "待翻译的图片",
    });
    expect(preview.src).toBe(IMAGE_DATA_URL);
    expect(source.value).toBe("");
    expect(assistant.supportsStreaming).not.toHaveBeenCalled();
    expect(assistant.complete).not.toHaveBeenCalled();
    expect(assistant.stream).not.toHaveBeenCalled();
    const translate = screen.getByRole<HTMLButtonElement>("button", {
      name: "翻译图片",
    });
    expect(translate.disabled).toBe(false);
    fireEvent.click(translate);
    await waitFor(() =>
      expect(assistant.complete).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: "translate",
          service: "chatgpt",
          text: "请翻译图片中的文字。",
          image: { dataUrl: IMAGE_DATA_URL },
        }),
        expect.any(AbortSignal),
      ),
    );
    expect(storage.kSidePanelHistory).toEqual([]);
  });

  it.each(["finish", "stop"])(
    "previews image deltas without rewriting the image and saves the latest result on %s",
    async (action) => {
      let emit!: (text: string) => void;
      let finish!: (text: string) => void;
      const assistant = idleAssistant();
      vi.mocked(assistant.supportsStreaming!).mockResolvedValue(true);
      vi.mocked(assistant.stream!).mockImplementation(
        (_request, onPartial, signal) =>
          new Promise<string>((resolve, reject) => {
            emit = onPartial;
            finish = resolve;
            signal?.addEventListener("abort", () => reject(signal.reason));
          }),
      );
      render(<SidePanel assistant={assistant} />);
      pasteImage(await screen.findByLabelText("输入要翻译的文字"));
      await screen.findByRole("img", { name: "待翻译的图片" });
      await waitFor(() =>
        expect(session.kSidePanelDraft).toMatchObject({
          image: { dataUrl: IMAGE_DATA_URL },
        }),
      );
      const writes = browserMock.storage.session.set;
      writes.mockClear();
      fireEvent.click(screen.getByRole("button", { name: "翻译图片" }));
      await waitFor(() => expect(assistant.stream).toHaveBeenCalledOnce());
      const prefix = IMAGE_RESPONSE.slice(
        0,
        IMAGE_RESPONSE.indexOf(IMAGE_TRANSLATION),
      );
      emit(prefix + "截图");
      await screen.findByText("截图", { selector: ".side-output" });
      emit(prefix + "截图中");
      await screen.findByText("截图中", { selector: ".side-output" });
      expect(writes).not.toHaveBeenCalled();

      // A final response or stop can arrive before the next preview tick.
      emit(prefix + "截图中的");
      if (action === "stop") {
        fireEvent.click(screen.getByRole("button", { name: "停止" }));
        await screen.findByText("已停止，保留已生成内容");
      } else {
        finish(IMAGE_RESPONSE);
      }
      const expected = action === "stop" ? "截图中的" : IMAGE_TRANSLATION;
      await waitFor(() =>
        expect(session.kSidePanelDraft).toMatchObject({
          image: { dataUrl: IMAGE_DATA_URL },
          imageOriginal: IMAGE_SOURCE,
          output: expected,
        }),
      );
      expect(writes).toHaveBeenCalledOnce();
      expect(assistant.complete).not.toHaveBeenCalled();
    },
  );

  it("reads both sides locally when Doubao is selected without a key", async () => {
    storage.doubaoSpeechConfig = { provider: "doubao", apiKey: "  " };
    session.kSidePanelDraft = {
      source: "Zenodo",
      output: "Zenodo",
      resultSource: "Zenodo",
      tool: "translate",
    };
    render(<SidePanel assistant={idleAssistant()} />);
    await screen.findByDisplayValue("Zenodo");
    for (const name of ["朗读原文", "朗读译文"]) {
      const button = screen.getByRole<HTMLButtonElement>("button", { name });
      await waitFor(() => expect(button.title).toContain("使用系统语音"));
      expect(button.disabled).toBe(false);
      fireEvent.click(button);
    }
    expect(speak).toHaveBeenCalledTimes(2);
    expect(speak).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ text: "Zenodo", lang: "en-US" }),
    );
    expect(speak).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ text: "Zenodo", lang: "zh-CN" }),
    );
  });

  it("restores an image draft without translating and prevents empty submission after removal", async () => {
    const assistant = idleAssistant();
    const view = render(<SidePanel assistant={assistant} />);
    pasteImage(await screen.findByLabelText("输入要翻译的文字"));
    await screen.findByRole("img", { name: "待翻译的图片" });
    await waitFor(() =>
      expect(session.kSidePanelDraft).toEqual(
        expect.objectContaining({
          source: "",
          image: { dataUrl: IMAGE_DATA_URL, name: "clipboard.png" },
        }),
      ),
    );
    view.unmount();
    render(<SidePanel assistant={assistant} />);
    const restored = await screen.findByRole<HTMLImageElement>("img", {
      name: "待翻译的图片",
    });
    expect(restored.src).toBe(IMAGE_DATA_URL);
    expect(assistant.supportsStreaming).not.toHaveBeenCalled();
    expect(assistant.complete).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "移除图片" }));
    expect(screen.queryByRole("img", { name: "待翻译的图片" })).toBeNull();
    const translate = screen.getByRole<HTMLButtonElement>("button", {
      name: "翻译文字",
    });
    expect(translate.disabled).toBe(true);
    fireEvent.click(translate);
    expect(assistant.complete).not.toHaveBeenCalled();
    expect(assistant.stream).not.toHaveBeenCalled();
  });

  it("previews a captured webpage without using the model until translation is requested", async () => {
    const assistant = imageAssistant();
    render(<SidePanel assistant={assistant} />);
    await screen.findByLabelText("输入要翻译的文字");
    fireEvent.click(screen.getByRole("button", { name: "图片" }));
    fireEvent.click(screen.getByRole("button", { name: "截取网页" }));
    await screen.findByRole("img", { name: "待翻译的图片" });
    expect(browserMock.tabs.captureVisibleTab).toHaveBeenCalledWith(2, {
      format: "png",
    });
    expect(assistant.supportsStreaming).not.toHaveBeenCalled();
    expect(assistant.complete).not.toHaveBeenCalled();
    expect(assistant.stream).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "翻译图片" }));
    await waitFor(() =>
      expect(assistant.complete).toHaveBeenCalledWith(
        expect.objectContaining({ image: { dataUrl: IMAGE_DATA_URL } }),
        expect.any(AbortSignal),
      ),
    );
  });

  it("reads the recognized original image text instead of the translation response envelope", async () => {
    const assistant = imageAssistant();
    const view = render(<SidePanel assistant={assistant} />);
    const source =
      await screen.findByLabelText<HTMLTextAreaElement>("输入要翻译的文字");
    pasteImage(source);
    await screen.findByRole("img", { name: "待翻译的图片" });
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "朗读原文" })
        .disabled,
    ).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "翻译图片" }));
    await waitFor(() => expect(source.value).toBe(IMAGE_SOURCE));
    expect(view.container.querySelector(".side-output")?.textContent).toBe(
      IMAGE_TRANSLATION,
    );
    fireEvent.click(screen.getByRole("button", { name: "朗读原文" }));
    expect(speak).toHaveBeenLastCalledWith(
      expect.objectContaining({ text: IMAGE_SOURCE, lang: "en-US" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "朗读译文" }));
    expect(speak).toHaveBeenLastCalledWith(
      expect.objectContaining({ text: IMAGE_TRANSLATION, lang: "zh-CN" }),
    );
    expect(assistant.complete).toHaveBeenCalledTimes(1);
    expect(assistant.stream).not.toHaveBeenCalled();
  });

  it("keeps image instructions separate from the recognized original on retry and draft restore", async () => {
    const assistant = imageAssistant();
    const view = render(<SidePanel assistant={assistant} />);
    const source =
      await screen.findByLabelText<HTMLTextAreaElement>("输入要翻译的文字");
    pasteImage(source);
    await screen.findByRole("img", { name: "待翻译的图片" });
    const notes = await screen.findByLabelText("翻译要求（可选）");
    fireEvent.input(notes, { target: { value: "保留英文人名" } });
    fireEvent.click(screen.getByRole("button", { name: "翻译图片" }));
    await waitFor(() => expect(source.value).toBe(IMAGE_SOURCE));
    fireEvent.click(screen.getByRole("button", { name: "翻译图片" }));
    await waitFor(() => expect(assistant.complete).toHaveBeenCalledTimes(2));
    for (const [request] of vi.mocked(assistant.complete).mock.calls) {
      expect(request).toEqual(
        expect.objectContaining({
          text: "保留英文人名",
          image: { dataUrl: IMAGE_DATA_URL },
        }),
      );
    }
    await waitFor(() =>
      expect(session.kSidePanelDraft).toEqual(
        expect.objectContaining({
          source: "保留英文人名",
          imageOriginal: IMAGE_SOURCE,
          output: IMAGE_TRANSLATION,
        }),
      ),
    );
    view.unmount();
    const reopened = render(<SidePanel assistant={assistant} />);
    await screen.findByDisplayValue(IMAGE_SOURCE);
    await screen.findByDisplayValue("保留英文人名");
    expect(reopened.container.querySelector(".side-output")?.textContent).toBe(
      IMAGE_TRANSLATION,
    );
    expect(assistant.complete).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole("button", { name: "移除图片" }));
    expect(screen.queryByRole("img", { name: "待翻译的图片" })).toBeNull();
    expect(
      screen.getByLabelText<HTMLTextAreaElement>("输入要翻译的文字").value,
    ).toBe(IMAGE_SOURCE);
    expect(screen.queryByLabelText("翻译要求（可选）")).toBeNull();
    expect(assistant.complete).toHaveBeenCalledTimes(2);
  });

  it("reports missing recognized image text without retrying or reading the translation as original", async () => {
    const assistant = imageAssistant();
    vi.mocked(assistant.complete).mockResolvedValue(
      JSON.stringify({ translation: IMAGE_TRANSLATION }),
    );
    render(<SidePanel assistant={assistant} />);
    const source =
      await screen.findByLabelText<HTMLTextAreaElement>("输入要翻译的文字");
    pasteImage(source);
    await screen.findByRole("img", { name: "待翻译的图片" });
    fireEvent.click(screen.getByRole("button", { name: "翻译图片" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/识别|原文/);
    expect(source.value).toBe("");
    const readOriginal = screen.getByRole<HTMLButtonElement>("button", {
      name: "朗读原文",
    });
    expect(readOriginal.disabled).toBe(true);
    fireEvent.click(readOriginal);
    expect(speak).not.toHaveBeenCalled();
    expect(assistant.complete).toHaveBeenCalledTimes(1);
    expect(assistant.stream).not.toHaveBeenCalled();
  });

  it("explains that image translation requires ChatGPT before making any model request", async () => {
    storage.config = {
      ...structuredClone(DEFAULT_CONFIG),
      uiLanguage: "zh-CN",
      service: "google",
      sidePanel: { ...DEFAULT_CONFIG.sidePanel, service: "google" },
    };
    const assistant = idleAssistant();
    render(<SidePanel assistant={assistant} />);
    pasteImage(await screen.findByLabelText("输入要翻译的文字"));
    await screen.findByRole("img", { name: "待翻译的图片" });
    fireEvent.click(screen.getByRole("button", { name: "翻译图片" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(
      "图片翻译目前支持 ChatGPT 账号（OAuth），请在设置中切换翻译服务。",
    );
    expect(assistant.supportsStreaming).not.toHaveBeenCalled();
    expect(assistant.complete).not.toHaveBeenCalled();
    expect(assistant.stream).not.toHaveBeenCalled();
  });

  it("stops the request and keeps partial output without adding completed history", async () => {
    let requestSignal: AbortSignal | undefined;
    const assistant: AssistantClient = {
      complete: vi.fn(),
      supportsStreaming: vi.fn().mockResolvedValue(true),
      stream: vi.fn().mockImplementation((_request, onPartial, signal) => {
        requestSignal = signal;
        onPartial("部分译文");
        return new Promise<string>((_resolve, reject) => {
          signal.addEventListener("abort", () =>
            reject(new DOMException("Stopped", "AbortError")),
          );
        });
      }),
    };
    const view = render(<SidePanel assistant={assistant} />);
    const source = await screen.findByLabelText("输入要翻译的文字");
    fireEvent.input(source, { target: { value: "long text" } });
    fireEvent.click(screen.getByRole("button", { name: "翻译文字" }));
    await screen.findByText("部分译文");
    fireEvent.click(screen.getByRole("button", { name: "停止" }));
    await screen.findByText("已停止，保留已生成内容");
    expect(requestSignal?.aborted).toBe(true);
    expect(view.container.querySelector(".side-output")?.textContent).toBe(
      "部分译文",
    );
    expect(storage.kSidePanelHistory).toEqual([]);
    expect(assistant.complete).not.toHaveBeenCalled();
  });

  it("stops an overload countdown and resumes only unfinished paragraphs after reopening", async () => {
    const calls: string[] = [];
    const assistant: AssistantClient = {
      ...idleAssistant(),
      supportsStreaming: async () => true,
      stream: async ({ text }, partial) => {
        calls.push(text);
        if (calls.length === 2) {
          partial("半句");
          throw new Error(
            "Our servers are currently overloaded. Please try again later.",
          );
        }
        return text === "first"
          ? "甲\n\n附注"
          : text === "second"
            ? "乙"
            : "丙";
      },
    };
    const view = render(<SidePanel assistant={assistant} />);
    const source = await screen.findByLabelText("输入要翻译的文字");
    fireEvent.input(source, { target: { value: "first\n\nsecond\n\nthird" } });
    fireEvent.keyDown(source, { key: "Enter", ctrlKey: true });
    await screen.findByText(/第 2\/3 段暂时中断/);
    fireEvent.click(screen.getByRole("button", { name: "停止" }));
    await waitFor(() =>
      expect(session.kSidePanelDraft).toMatchObject({
        output: "甲\n\n附注\n\n半句",
        progress: { ends: [5], total: 3 },
      }),
    );
    expect(storage.kSidePanelHistory).toEqual([]);
    view.unmount();
    render(<SidePanel assistant={assistant} />);
    fireEvent.click(await screen.findByRole("button", { name: "继续翻译" }));
    await waitFor(() =>
      expect(storage.kSidePanelHistory).toMatchObject([
        {
          translation: "甲\n\n附注\n\n乙\n\n丙",
          reading: {
            pairs: [
              { source: "first", translation: "甲\n\n附注" },
              { source: "second", translation: "乙" },
              { source: "third", translation: "丙" },
            ],
          },
        },
      ]),
    );
    expect(calls).toEqual(["first", "second", "second", "third"]);
  });

  it("discards stale progress when the source changes", async () => {
    const assistant = idleAssistant();
    vi.mocked(assistant.complete)
      .mockResolvedValueOnce("甲")
      .mockRejectedValueOnce(new Error("Unavailable model"));
    render(<SidePanel assistant={assistant} />);
    const source = await screen.findByLabelText("输入要翻译的文字");
    fireEvent.input(source, { target: { value: "one\n\ntwo" } });
    fireEvent.keyDown(source, { key: "Enter", ctrlKey: true });
    await screen.findByText("从第 2 段继续");
    fireEvent.input(source, { target: { value: "new\n\ntwo" } });
    fireEvent.click(await screen.findByRole("button", { name: "翻译文字" }));
    await waitFor(() => expect(assistant.complete).toHaveBeenCalledTimes(4));
    expect(vi.mocked(assistant.complete).mock.calls[2]?.[0].text).toBe("new");
  });

  it("shows the specific error and retries only when requested", async () => {
    const assistant = idleAssistant();
    vi.mocked(assistant.complete)
      .mockRejectedValueOnce(new Error("Model unavailable for this account"))
      .mockResolvedValueOnce("重试成功");
    const view = render(<SidePanel assistant={assistant} />);
    const source = await screen.findByLabelText("输入要翻译的文字");
    fireEvent.input(source, { target: { value: "hello" } });
    fireEvent.click(screen.getByRole("button", { name: "翻译文字" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Model unavailable for this account");
    expect(assistant.complete).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "重试" }));
    await waitFor(() =>
      expect(view.container.querySelector(".side-output")?.textContent).toBe(
        "重试成功",
      ),
    );
    expect(assistant.complete).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("does not offer a model retry or resend translation after copying fails", async () => {
    const assistant = idleAssistant();
    const view = render(<SidePanel assistant={assistant} />);
    const source = await screen.findByLabelText("输入要翻译的文字");
    fireEvent.input(source, { target: { value: "hello" } });
    fireEvent.click(screen.getByRole("button", { name: "翻译文字" }));
    await waitFor(() =>
      expect(view.container.querySelector(".side-output")?.textContent).toBe(
        "你好",
      ),
    );
    writeClipboard.mockRejectedValueOnce(new Error("Clipboard unavailable"));
    fireEvent.click(screen.getByRole("button", { name: "复制原文" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("复制失败，请手动选择文字复制");
    expect(screen.queryByRole("button", { name: "重试" })).toBeNull();
    expect(assistant.complete).toHaveBeenCalledTimes(1);
    expect(assistant.stream).not.toHaveBeenCalled();
    expect(view.container.querySelector(".side-output")?.textContent).toBe(
      "你好",
    );
  });

  it("uses the current tab for page actions and reads back the resulting state", async () => {
    const assistant = idleAssistant();
    render(<SidePanel assistant={assistant} />);
    await screen.findByLabelText("输入要翻译的文字");
    fireEvent.click(screen.getByRole("tab", { name: "网页翻译" }));
    await screen.findByText("Article");
    currentTab = {
      id: 12,
      title: "New article",
      url: "https://new.example.com/article",
    };
    act(() => {
      for (const listener of browserMock.activatedListeners) listener();
    });
    await screen.findByText("New article");
    fireEvent.click(screen.getByRole("button", { name: "翻译", exact: true }));
    await screen.findByRole("button", { name: "显示原文" });
    expect(browserMock.tabs.sendMessage).toHaveBeenCalledWith(12, {
      type: "toggleTranslate",
      tabId: 12,
    });
    expect(browserMock.tabs.sendMessage).toHaveBeenLastCalledWith(
      12,
      { type: "getPageState" },
      { frameId: 0 },
    );
    expect(assistant.complete).not.toHaveBeenCalled();
  });
});
