import browser from "webextension-polyfill";

import type {
  ControllerCommandMessage,
  PageCommandId,
  PageTranslationState,
  PageTranslationStateMessage,
} from "../../shared/j-types";
import { detectLang } from "../../shared/lang";
import { sendToBackground, type Msg } from "../../shared/messages";
import type { Config } from "../../shared/types";
import {
  readingThemes,
  type SiteReading,
  type FeatureContext,
} from "../features/context";
import { init as initParagraphTools } from "../features/paragraph-tools";
import { init as initFloatBall } from "../features/float-ball";
import { init as initHoverTranslation } from "../features/hover-translate";
import { init as initInputTranslation } from "../features/input-translate";
import { init as initSelectionTranslation } from "../features/selection-translate";
import { init as initAiWriting } from "../features/ai-writing";
import { init as initSearchEnhancement } from "../features/search-enhancement";
import { initSubtitles } from "../features/subtitle";
import { onUrlChange } from "../observe/url-change";
import { isPageCommandId, runPageCommand } from "./commands";
import { createFrameSync, frameHasEnoughText } from "./frame-sync";

import { mergePageStates } from "./page-state";
import { TranslationController } from "./translation-controller";

export { TranslationController } from "./translation-controller";
export * from "./commands";

export interface ImtPhase3DebugState {
  readonly version: "phase3";
  ready: boolean;
  active: boolean;
  config?: Config;
  error?: unknown;
}

declare global {
  interface Window {
    __imt: ImtPhase3DebugState;
  }
}

function showSelectionTranslation(text: string): void {
  document.dispatchEvent(
    new CustomEvent("imt:translate-selection", {
      detail: { text },
      cancelable: true,
    }),
  );
}

function sitePreference(value: unknown): SiteReading | undefined {
  if (!value || typeof value !== "object") return;
  const { mode, theme } = value as SiteReading;
  return {
    ...(mode === "dual" || mode === "translation" ? { mode } : {}),
    ...(theme && readingThemes.includes(theme) ? { theme } : {}),
  };
}

/** Register the phase-3 page controller. The content entry calls this once. */
export async function init(): Promise<() => void> {
  const debugState: ImtPhase3DebugState = {
    version: "phase3",
    ready: false,
    active: false,
  };
  (window as unknown as { __imt: ImtPhase3DebugState }).__imt = debugState;

  let controller: TranslationController | undefined;
  let featureDisposers: Array<() => void> = [];
  let refreshQueue = Promise.resolve();
  let ownState: PageTranslationState = {
    status: "idle",
    total: 0,
    pending: 0,
    translated: 0,
    errors: 0,
  };
  const frameStates = new Map<string, PageTranslationState>();

  const sendState = (): void => {
    if (!frameSync.isTop) {
      frameSync.report(ownState);
      return;
    }
    const message: PageTranslationStateMessage = {
      type: "pageTranslationState",
      state: mergePageStates(ownState, frameStates.values()),
    };
    void browser.runtime.sendMessage(message).catch(() => undefined);
  };
  const runCommand = (command: PageCommandId): void => {
    if (!controller) return;
    runPageCommand(command, controller);
    debugState.active = controller.isTranslated();
  };
  const frameSync = createFrameSync(window, runCommand, (frameId, state) => {
    frameStates.set(frameId, state);
    sendState();
  });

  const preferenceKey = "reading:" + location.host;
  const preferenceChange = (
    changes: Record<string, browser.Storage.StorageChange>,
    area: string,
  ) => {
    if (area === "local" && changes[preferenceKey]) {
      controller?.setSiteReading(
        sitePreference(changes[preferenceKey].newValue),
      );
    }
  };
  browser.storage.onChanged?.addListener(preferenceChange);
  const mountFeatures = (current: TranslationController): void => {
    for (const dispose of featureDisposers) dispose();
    let explain: (text: string, rect: DOMRect) => void = () => {};
    const context: FeatureContext = {
      reading: {
        state: () => current.readingState(),
        async choose(value) {
          const state = current.readingState();
          const next = value
            ? {
                mode: state.mode,
                ...(readingThemes.includes(
                  state.theme as (typeof readingThemes)[number],
                )
                  ? { theme: state.theme }
                  : {}),
                ...value,
              }
            : undefined;
          if (next) await browser.storage.local.set({ [preferenceKey]: next });
          else await browser.storage.local.remove(preferenceKey);
          current.setSiteReading(sitePreference(next));
          if (value && !current.isTranslated()) current.start();
        },
        retranslate: (container) => current.retranslate(container),
        original: (container) => current.original(container),
      },
      get config() {
        return current.config;
      },
      get rule() {
        return current.rule;
      },
      translateText: (text, from, to) => current.translateText(text, from, to),
      translateParagraph: (container) => current.translateParagraph(container),
      toggleTranslate: () => current.toggleTranslate(),
      isTranslated: () => current.isTranslated(),
    };
    featureDisposers = [
      ...(frameSync.isTop ? [initFloatBall(context)] : []),
      initHoverTranslation(context),
      initSelectionTranslation(context, {
        onExplain: (open) => {
          explain = open;
        },
      }),
      initParagraphTools(context, explain),
      initInputTranslation(context),
      initAiWriting(context),
      initSearchEnhancement(context),
      initSubtitles(context),
    ];
  };

  const refresh = async (incomingConfig?: Config): Promise<void> => {
    // Editing a glossary or changing the reading style must not invalidate
    // ongoing translations or collapse a pinned selection card.
    if (incomingConfig && controller && debugState.config) {
      // Chrome storage and runtime messages may enumerate service keys in a different order.
      const stable = (v: Config) =>
        JSON.stringify(
          {
            ...v,
            glossaries: undefined,
            theme: undefined,
            translationMode: undefined,
          },
          (_key, value: unknown) =>
            value && typeof value === "object" && !Array.isArray(value)
              ? Object.fromEntries(
                  Object.entries(value).sort(([a], [b]) => a.localeCompare(b)),
                )
              : value,
        );
      if (stable(incomingConfig) === stable(debugState.config)) {
        const appearance =
          incomingConfig.theme !== debugState.config.theme ||
          incomingConfig.translationMode !== debugState.config.translationMode;
        controller.config = incomingConfig;
        debugState.config = incomingConfig;
        if (appearance) controller.refreshAppearance();
        return;
      }
    }
    const [config, rule, preferences] = await Promise.all([
      incomingConfig ?? sendToBackground({ type: "getConfig" }),
      sendToBackground({ type: "getRule", url: window.location.href }),
      browser.storage.local
        .get(preferenceKey)
        .catch(() => ({}) as Record<string, unknown>),
    ]);
    const minimum =
      (rule as { mainFrameMinTextCount?: number }).mainFrameMinTextCount ??
      (config as { mainFrameMinTextCount?: number }).mainFrameMinTextCount ??
      50;
    if (!frameSync.isTop && !frameHasEnoughText(document, minimum)) {
      controller?.destroy();
      controller = undefined;
      ownState = {
        status: "idle",
        total: 0,
        pending: 0,
        translated: 0,
        errors: 0,
      };
      sendState();
      debugState.ready = true;
      debugState.active = false;
      debugState.config = config;
      return;
    }
    if (!controller) {
      controller = new TranslationController(config, rule, {
        reportState(state) {
          ownState = state;
          debugState.active = state.status !== "idle";
          sendState();
        },
      });
    } else {
      controller.update(config, rule);
    }
    controller.setSiteReading(sitePreference(preferences[preferenceKey]));
    mountFeatures(controller);
    if (!controller.isTranslated() && controller.shouldAutoTranslate())
      controller.start();
    debugState.ready = true;
    debugState.error = undefined;
    debugState.config = config;
    debugState.active = controller.isTranslated();
  };

  const runtimeListener = (message: unknown): unknown => {
    if (
      typeof message !== "object" ||
      message === null ||
      !("type" in message)
    ) {
      return undefined;
    }
    const type = (message as { type: unknown }).type;
    if (type === "pageControllerCommand") {
      const command = (message as ControllerCommandMessage).command;
      if (frameSync.isTop && isPageCommandId(command)) {
        runCommand(command);
        frameSync.broadcast(command);
      }
      return undefined;
    }

    const incoming = message as Msg;
    if (incoming.type === "getPageState") {
      return Promise.resolve({
        title: document.title,
        url: location.href,
        translated: controller?.isTranslated() ?? false,
        detectedLanguage: detectLang(
          document.body?.innerText.slice(0, 2_000) ?? "",
        ),
      });
    }
    if (incoming.type === "getSelectionText") {
      const active = document.activeElement;
      const text =
        active instanceof HTMLInputElement ||
        active instanceof HTMLTextAreaElement
          ? active.value.slice(
              active.selectionStart ?? 0,
              active.selectionEnd ?? 0,
            )
          : (window.getSelection()?.toString() ?? "");
      return Promise.resolve({ text: text.trim() });
    }
    if (incoming.type === "toggleTranslate" && frameSync.isTop) {
      const command =
        incoming.scope === "whole"
          ? "toggleTranslateTheWholePage"
          : "toggleTranslateTheMainPage";
      runCommand(command);
      frameSync.broadcast(command);
    } else if (incoming.type === "translateInput" && frameSync.isTop) {
      controller?.translateActiveInput();
    } else if (incoming.type === "translateSelection" && frameSync.isTop) {
      if (controller) showSelectionTranslation(incoming.text);
    } else if (incoming.type === "configChanged") {
      refreshQueue = refreshQueue.then(() => refresh(incoming.config));
    }
    return undefined;
  };
  browser.runtime.onMessage.addListener(runtimeListener);
  const stopUrl = onUrlChange(() => {
    refreshQueue = refreshQueue.then(() => refresh());
  });

  try {
    await refresh();
  } catch (error) {
    debugState.error = error;
    console.error("[imt] Content initialization failed", error);
  }

  return () => {
    browser.storage.onChanged?.removeListener(preferenceChange);
    browser.runtime.onMessage.removeListener(runtimeListener);
    stopUrl();
    frameSync.dispose();
    controller?.destroy();
    for (const dispose of featureDisposers) dispose();
  };
}

/** Alias for hosts that use register naming. */
export const register = init;
