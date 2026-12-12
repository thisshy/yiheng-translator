import {
  expect,
  test,
  type BrowserContext,
  type BrowserType,
  type Worker,
} from "@playwright/test";
import { createServer, type Server } from "node:http";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { PDFDocument, StandardFonts } from "pdf-lib";

interface ExtensionApi {
  storage: {
    local: {
      get(key: string): Promise<Record<string, unknown>>;
      set(items: Record<string, unknown>): Promise<void>;
    };
    session: {
      set(items: Record<string, unknown>): Promise<void>;
    };
  };
  tabs: {
    query(
      query: Record<string, unknown>,
    ): Promise<Array<{ id?: number; url?: string }>>;
    sendMessage(tabId: number, message: unknown): Promise<unknown>;
  };
  scripting: {
    executeScript(
      details: Record<string, unknown>,
    ): Promise<Array<{ result?: unknown }>>;
  };
}

interface ExtensionWorkerGlobal {
  chrome: ExtensionApi;
}

let server: Server;
let origin: string;
let fixturePdf: Uint8Array;
let profileSequence = 0;

test.beforeAll(async () => {
  const fixture = await readFile(
    path.resolve("tests/e2e/fixtures/article.html"),
    "utf8",
  );
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const pdfPage = pdf.addPage([420, 240]);
  pdfPage.drawText("Tiny PDF paragraph for translation.", {
    x: 40,
    y: 160,
    size: 15,
    font,
  });
  fixturePdf = await pdf.save();

  server = createServer((request, response) => {
    if (request.url === "/fixture.pdf") {
      response.writeHead(200, {
        "Access-Control-Allow-Origin": "*",
        "Content-Type": "application/pdf",
      });
      response.end(Buffer.from(fixturePdf));
      return;
    }
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    response.end(fixture);
  });
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("Could not start the fixture server.");
  }
  origin = `http://127.0.0.1:${address.port}`;
});

test.afterAll(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
    server.closeAllConnections();
  });
});

async function extensionWorker(context: BrowserContext): Promise<Worker> {
  return context.serviceWorkers()[0] ?? context.waitForEvent("serviceworker");
}

async function launchExtension(playwright: {
  chromium: BrowserType;
}): Promise<{ context: BrowserContext; worker: Worker; extensionId: string }> {
  const extensionPath = path.resolve("dist");
  const userDataDir = path.join(
    tmpdir(),
    `bilingual-translator-e2e-${process.pid}-${++profileSequence}`,
  );
  const context = await playwright.chromium.launchPersistentContext(
    userDataDir,
    {
      channel: "chromium",
      headless: true,
      args: [
        `--disable-extensions-except=${extensionPath}`,
        `--load-extension=${extensionPath}`,
        "--lang=zh-CN",
      ],
    },
  );
  const worker = await extensionWorker(context);
  return {
    context,
    worker,
    extensionId: new URL(worker.url()).host,
  };
}

async function selectMockService(
  worker: Worker,
  patch: Record<string, unknown> = {},
): Promise<void> {
  await worker.evaluate(async (configPatch) => {
    const api = (globalThis as unknown as ExtensionWorkerGlobal).chrome;
    let config: Record<string, unknown> | undefined;
    for (let attempt = 0; attempt < 100 && !config; attempt += 1) {
      const stored = await api.storage.local.get("config");
      if (stored.config && typeof stored.config === "object") {
        config = stored.config as Record<string, unknown>;
      } else {
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
    }
    if (!config) throw new Error("Extension defaults were not installed.");
    const services = config.services as Record<string, unknown>;
    const google = services.google as Record<string, unknown> | undefined;
    if (
      config.service !== "chatgpt" ||
      google?.enabled !== true ||
      google.apiKey !== undefined
    ) {
      throw new Error("Fresh-install service defaults are invalid.");
    }
    await api.storage.local.set({
      config: {
        ...config,
        ...configPatch,
        service: "mock",
        sidePanel: {
          ...(config.sidePanel as Record<string, unknown>),
          service: "mock",
        },
        services: {
          ...services,
          ...((configPatch.services as Record<string, unknown> | undefined) ??
            {}),
          mock: { kind: "mock", enabled: true },
        },
        floatBall: configPatch.floatBall ?? {
          enabled: false,
          position: "right",
        },
        hover: { enabled: false, holdKey: "Alt" },
        selection: configPatch.selection ?? { enabled: false },
        input: { enabled: false, trigger: "//" },
        subtitle: {
          ...(config.subtitle as Record<string, unknown>),
          youtube: false,
        },
      },
    });
  }, patch);
}

async function sendToArticleTab(
  worker: Worker,
  message: Record<string, unknown>,
): Promise<boolean> {
  return worker.evaluate(
    async ({ pageOrigin, runtimeMessage }) => {
      const api = (globalThis as unknown as ExtensionWorkerGlobal).chrome;
      const tabs = await api.tabs.query({});
      const tab = tabs.find((candidate) =>
        candidate.url?.startsWith(pageOrigin),
      );
      if (tab?.id === undefined) return false;
      try {
        await api.tabs.sendMessage(tab.id, runtimeMessage);
        return true;
      } catch {
        return false;
      }
    },
    { pageOrigin: origin, runtimeMessage: message },
  );
}

async function toggleActivePage(worker: Worker): Promise<boolean> {
  return sendToArticleTab(worker, { type: "toggleTranslate" });
}

async function runPageCommand(
  worker: Worker,
  command: string,
): Promise<boolean> {
  return sendToArticleTab(worker, { type: "pageControllerCommand", command });
}

async function contentState(worker: Worker): Promise<{
  ready: boolean;
  active: boolean;
  error?: string;
}> {
  return worker.evaluate(async (pageOrigin) => {
    const api = (globalThis as unknown as ExtensionWorkerGlobal).chrome;
    const tabs = await api.tabs.query({});
    const tab = tabs.find((candidate) => candidate.url?.startsWith(pageOrigin));
    if (tab?.id === undefined) return { ready: false, active: false };
    const [execution] = await api.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => ({
        ready: window.__imt?.ready ?? false,
        active: window.__imt?.active ?? false,
        error: window.__imt?.error ? String(window.__imt.error) : undefined,
      }),
    });
    return execution?.result as {
      ready: boolean;
      active: boolean;
      error?: string;
    };
  }, origin);
}

test("translates article paragraphs once and restores the DOM", async ({
  playwright,
}) => {
  const { context, worker } = await launchExtension(playwright);
  try {
    await selectMockService(worker);
    const page = await context.newPage();
    await page.goto(`${origin}/article.html`);
    const originalBody = await page.locator("body").innerHTML();

    await expect
      .poll(() => contentState(worker))
      .toMatchObject({ ready: true });
    await expect.poll(() => toggleActivePage(worker)).toBe(true);
    await expect
      .poll(() =>
        page
          .locator("article > p")
          .evaluateAll((paragraphs) =>
            paragraphs.map(
              (paragraph) =>
                paragraph.querySelectorAll("font[data-imt='target']").length,
            ),
          ),
      )
      .toEqual([1, 1, 1]);

    await expect(
      page.locator("article > p font[data-imt='target']"),
    ).toHaveCount(3);
    await expect(
      page.locator("article > p font[data-imt='target']").first(),
    ).toContainText("[zh]");
    await expect(page.locator("nav font[data-imt='target']")).toHaveCount(0);
    await expect(page.locator("pre font[data-imt='target']")).toHaveCount(0);
    await expect(page.locator("code font[data-imt='target']")).toHaveCount(0);

    await expect.poll(() => toggleActivePage(worker)).toBe(true);
    await expect(page.locator("font[data-imt='target']")).toHaveCount(0);
    await expect
      .poll(() => page.locator("body").innerHTML())
      .toBe(originalBody);
  } finally {
    await context.close();
  }
});

test("applies glossary entries and toggles mask and translation-only mode", async ({
  playwright,
}) => {
  const { context, worker } = await launchExtension(playwright);
  try {
    await selectMockService(worker, {
      glossaries: [{ k: "first paragraph", v: "首段术语" }],
      translateToPageEndImmediately: true,
    });
    const page = await context.newPage();
    await page.goto(`${origin}/article.html`);
    await expect
      .poll(() => contentState(worker))
      .toMatchObject({ ready: true });
    await expect.poll(() => toggleActivePage(worker)).toBe(true);

    const firstTranslation = page
      .locator("#first font[data-imt='target']")
      .first();
    await expect(firstTranslation).toContainText("[zh] This is the 首段术语");

    await expect
      .poll(() => runPageCommand(worker, "toggleTranslationMask"))
      .toBe(true);
    await expect(page.locator("html")).toHaveClass(/imt-translation-mask/u);

    await expect
      .poll(() => runPageCommand(worker, "toggleOnlyTranslation"))
      .toBe(true);
    await expect(page.locator("#first [data-imt='source']")).toHaveClass(
      /imt-source-hidden/u,
    );
    await expect(firstTranslation).toBeVisible();
  } finally {
    await context.close();
  }
});

test("opens a PDF URL and translates its extracted paragraph", async ({
  playwright,
}) => {
  const { context, worker, extensionId } = await launchExtension(playwright);
  try {
    await selectMockService(worker);
    const page = await context.newPage();
    const reader = new URL(
      `chrome-extension://${extensionId}/src/pdf/index.html`,
    );
    reader.searchParams.set("file", `${origin}/fixture.pdf`);
    await page.goto(reader.href);

    await expect(page.locator(".pdf-page-shell")).toHaveCount(1);
    await expect(page.locator(".pdf-translation").first()).toContainText(
      "[zh] Tiny PDF paragraph for translation.",
    );
  } finally {
    await context.close();
  }
});

test("translates every cue in a local SRT file", async ({ playwright }) => {
  const { context, worker, extensionId } = await launchExtension(playwright);
  try {
    await selectMockService(worker);
    const page = await context.newPage();
    await page.goto(
      `chrome-extension://${extensionId}/src/subtitle-file/index.html`,
    );
    const srt = [
      "1",
      "00:00:00,000 --> 00:00:01,000",
      "First cue",
      "",
      "2",
      "00:00:01,500 --> 00:00:02,500",
      "Second cue",
      "",
      "3",
      "00:00:03,000 --> 00:00:04,000",
      "Third cue",
      "",
    ].join("\n");
    await page.locator("input[type='file']").setInputFiles({
      name: "fixture.srt",
      mimeType: "application/x-subrip",
      buffer: Buffer.from(srt),
    });
    await expect(page.locator("tbody tr")).toHaveCount(3);
    await page
      .getByRole("button", {
        name: /翻译全部字幕|Translate all subtitles/u,
      })
      .click();
    await expect(page.locator("tbody tr td:last-child")).toHaveText([
      "[zh] First cue",
      "[zh] Second cue",
      "[zh] Third cue",
    ]);
  } finally {
    await context.close();
  }
});

test("loads the translation workspace and round-trips text through the mock service", async ({
  playwright,
}) => {
  const { context, worker, extensionId } = await launchExtension(playwright);
  try {
    await selectMockService(worker);
    const page = await context.newPage();
    await page.goto(`chrome-extension://${extensionId}/translator.html`);
    await page
      .getByRole("textbox", {
        name: /输入要翻译的文字|Enter text to translate/u,
      })
      .fill("Workspace sample");
    await page
      .getByRole("button", { name: /翻译文字|Translate text/u })
      .click();
    await expect(page.locator(".side-output")).toHaveText(
      "[zh] Workspace sample",
    );
  } finally {
    await context.close();
  }
});

test("keeps translated paragraphs aligned, then lets the reader unlink panes", async ({
  playwright,
}) => {
  const { context, worker, extensionId } = await launchExtension(playwright);
  try {
    await selectMockService(worker, { uiLanguage: "zh-CN" });
    const page = await context.newPage();
    await page.setViewportSize({ width: 1366, height: 768 });
    const sample = Array.from(
      { length: 15 },
      (_, i) =>
        `Paragraph ${i + 1}. The stars orbit faster as the system loses energy.`,
    ).join("\n\n");
    await page.goto(`chrome-extension://${extensionId}/translator.html`);
    await page.locator("#side-source").fill(sample);
    await page.getByRole("button", { name: "翻译文字" }).click();
    const left = page.locator(".side-source-body"),
      right = page.locator(".side-result-body");
    await expect(left.locator(".read-paragraph")).toHaveCount(15);
    await left.locator("#read-source-1").hover();
    await expect(right.locator("#read-result-1")).toHaveAttribute(
      "data-hovered",
      "true",
    );
    await left.evaluate((e) => {
      e.scrollTop = 150;
    });
    await expect
      .poll(() => right.evaluate((e) => e.scrollTop))
      .toBeGreaterThan(145);
    await page.locator(".reading-switches .ui-toggle").click();
    await expect(page.locator(".side-workspace")).toHaveAttribute(
      "data-linked",
      "false",
    );
    await right.evaluate((e) => {
      e.scrollTop = 0;
    });
    await expect
      .poll(() => left.evaluate((e) => e.scrollTop))
      .toBeGreaterThan(145);
    await page.getByRole("button", { name: "更多复制方式" }).click();
    await expect(page.getByRole("button", { name: "复制双语" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator(".copy-menu .side-popover")).toHaveCount(0);
  } finally {
    await context.close();
  }
});

test("scrolls a long translation in the result pane", async ({
  playwright,
}) => {
  const { context, worker, extensionId } = await launchExtension(playwright);
  try {
    const formula = `$$${Array(40).fill("x_i").join("+")}$$`;
    const output = [
      "Workspace translation",
      formula,
      ...Array.from(
        { length: 64 },
        (_, index) => `Translation line ${index + 1}.`,
      ),
    ].join("\n");
    await worker.evaluate(async (translation) => {
      const api = (globalThis as unknown as ExtensionWorkerGlobal).chrome;
      await api.storage.session.set({
        kSidePanelDraft: {
          source: "Workspace sample",
          output: translation,
          resultSource: "Workspace sample",
          tool: "translate",
          reading: null,
        },
      });
    }, output);
    const page = await context.newPage();
    await page.goto(`chrome-extension://${extensionId}/translator.html`);
    const resultPane = page.locator(".side-result-body");
    const translation = resultPane.locator(".side-output");
    await expect(translation).toContainText("Workspace translation");
    await expect(translation).toContainText("Translation line 64.");
    await expect(resultPane.locator(".side-math-text").first()).toHaveCSS(
      "overflow-y",
      "visible",
    );

    const scrollTop = () => resultPane.evaluate((pane) => pane.scrollTop);
    await translation.hover({ position: { x: 32, y: 24 } });
    const startingScroll = await scrollTop();
    await page.mouse.wheel(0, 300);
    await expect.poll(scrollTop).toBeGreaterThan(startingScroll);

    const displayFormula = translation.locator(".katex-display");
    await displayFormula.hover();
    const formulaScroll = await scrollTop();
    await page.mouse.wheel(0, 300);
    await expect.poll(scrollTop).toBeGreaterThan(formulaScroll);
  } finally {
    await context.close();
  }
});

test("reads and remembers a site without replacing paragraphs, then resets", async ({
  playwright,
}) => {
  const { context, worker } = await launchExtension(playwright);
  try {
    await selectMockService(worker, {
      floatBall: { enabled: true, position: "right" },
      uiLanguage: "zh-CN",
    });
    const page = await context.newPage();
    await page.goto(`${origin}/article.html`);
    const ball = page.locator('[data-imt="float-ball"]');
    await ball.locator(".ball").hover();
    await ball.locator('[data-action="academic"]').click();
    const first = page.locator('#first [data-imt="target"]');
    await expect(first).toHaveClass(/imt-theme-academic/);
    const node = await first.elementHandle();
    await ball.locator('[data-action="minimal"]').click();
    await expect(first).toHaveClass(/imt-theme-minimal/);
    expect(await node!.evaluate((n) => n.isConnected)).toBe(true);
    await ball.locator('[data-action="translation"]').click();
    await expect(page.locator("#first .imt-source-hidden")).toBeHidden();
    await page.reload();
    await ball.locator(".ball").click();
    await expect(first).toHaveClass(/imt-theme-minimal/);
    await expect(page.locator("#first .imt-source-hidden")).toHaveCount(1);
    await page.mouse.move(20, 20);
    await ball.locator(".ball").hover();
    await ball.locator('[data-action="reset"]').click();
    await expect(first).toHaveClass(/imt-theme-immersive/);
    await expect(page.locator("#first .imt-source-hidden")).toHaveCount(0);
    await first.hover();
    const tools = page.locator('[data-imt="paragraph-tools"]');
    await expect(tools.locator(".toolbar")).toBeVisible();
    await tools.locator('[data-action="redo"]').click();
    await expect(first).toHaveText(/\[zh\]/);
    await expect(page.locator("#first")).not.toHaveAttribute("data-imt-focus");
  } finally {
    await context.close();
  }
});

test("selection stays visible at the viewport edge, saves a term and hands off raw math", async ({
  playwright,
}) => {
  const { context, worker } = await launchExtension(playwright);
  try {
    await selectMockService(worker, {
      selection: { enabled: true, triggerMode: "icon-click" },
      uiLanguage: "zh-CN",
    });
    const page = await context.newPage();
    await page.setViewportSize({ width: 380, height: 460 });
    await page.goto(`${origin}/article.html`);
    await expect
      .poll(() => contentState(worker))
      .toMatchObject({ ready: true });
    const source = "The measured strain is $h^2$.";
    await page.locator("#first").evaluate((element, text) => {
      element.textContent = text;
      element.style.cssText = "position:fixed;right:0;bottom:2px;margin:0";
      const range = document.createRange();
      range.selectNodeContents(element);
      const selection = window.getSelection()!;
      selection.removeAllRanges();
      selection.addRange(range);
      element.dispatchEvent(
        new MouseEvent("mouseup", {
          bubbles: true,
          clientX: innerWidth - 1,
          clientY: innerHeight - 5,
        }),
      );
    }, source);
    const card = page.locator('[data-imt="selection"]');
    await card.locator(".trigger").click();
    await expect(card.locator(".result math")).toHaveCount(1);
    const box = (await card.locator(".panel").boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(7);
    expect(box.x + box.width).toBeLessThanOrEqual(373);
    expect(box.y + box.height).toBeLessThan(440);
    await card.locator('[data-action="pin"]').click();
    await page.mouse.click(12, 12);
    await expect(card.locator(".panel")).toBeVisible();
    await card.locator('[data-action="term"]').click();
    await card.locator('[name="source"]').fill("strain");
    await card.locator('[name="target"]').fill("应变");
    await card.locator('[data-action="save"]').click();
    await expect(card.locator(".status")).toHaveText("已加入术语表");
    await expect(card.locator('[data-action="open"]')).toBeVisible();
    const next = context.waitForEvent("page");
    await card.locator('[data-action="open"]').click();
    const workspace = await next;
    await expect(workspace.locator("#side-source")).toHaveValue(source);
    await page.bringToFront();
    await page.keyboard.press("Escape");
    await expect(card).toHaveCount(0);
  } finally {
    await context.close();
  }
});
