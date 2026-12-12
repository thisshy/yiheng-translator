import browser from "webextension-polyfill";

import { init as initPdfInterception } from "../pdf/intercept";
import { loadConfig, onConfigChange, saveConfig } from "../shared/config";
import {
  ASSISTANT_PORT_NAME,
  isServiceOverloaded,
  type AssistantRequest,
} from "../shared/k-assistant";
import {
  onTranslatePort,
  sendToTab,
  type BackgroundRequest,
  type ServiceInfo,
  type TranslateMessage,
} from "../shared/messages";
import type { Rule, ServiceConfig } from "../shared/types";
import {
  clearTranslationCache,
  cleanupTranslationCache,
  getTranslationCacheCount,
} from "./cache";
import {
  isPageTranslationStateMessage,
  PageBadgeController,
  type BadgeActionApi,
} from "./badge";
import { routeExtensionCommand } from "./commands";
import { createContextMenus, routeContextMenuClick } from "./context-menus";
import { syncDriveGlossary } from "./glossary-drive";
import { registerGlossarySync } from "./glossary-sync";
import { matchRule, validateRule } from "./rules/match";
import { getRemoteRules, registerRemoteRules } from "./rules/remote-rules";
import { cancel, cancelTab, translate } from "./scheduler";
import {
  createService,
  getService,
  initTranslationServices,
  listServices,
} from "./services";
import { TranslateError, type TranslationService } from "./services/base";
import {
  assertAssistantRequestSupported,
  completeAssistantRequest,
} from "./services/assistant";
import { openTranslationWorkspace } from "./translation-workspace";
import { runServiceTest } from "./service-test";
import { getChatgptModels } from "./services/chatgpt-oauth/service";
import {
  cancelChatgptOauth,
  getChatgptOauthStatus,
  importCodexCliAuth,
  logoutChatgptOauth,
  registerChatgptOauthPolling,
  startChatgptOauth,
} from "./services/chatgpt-oauth/auth";

function actionApi(): BadgeActionApi {
  const native = (
    globalThis as unknown as { chrome?: { action?: BadgeActionApi } }
  ).chrome?.action;
  return native ?? (browser.action as unknown as BadgeActionApi);
}

initTranslationServices();
registerRemoteRules();
initPdfInterception();
registerChatgptOauthPolling();
registerGlossarySync();
const pageBadges = new PageBadgeController(actionApi());

async function configuredRule(url: string): Promise<Rule> {
  const [config, remoteRules] = await Promise.all([
    loadConfig(),
    getRemoteRules(),
  ]);
  return matchRule(url, config.userRules, {
    remoteRules,
    baseOverrides: {
      translationMode: config.translationMode,
      theme: config.theme,
    },
  });
}

async function serviceList(): Promise<ServiceInfo[]> {
  const config = await loadConfig();
  const builtins = new Map(
    listServices().map((service) => [service.id, service]),
  );

  return Object.entries(config.services).map(([id, serviceConfig]) => {
    const service = builtins.get(id) ?? createService(id, serviceConfig);
    return {
      id,
      name: service.name,
      kind: serviceConfig.kind,
      enabled: serviceConfig.enabled === true,
      placeholder: service.placeholder,
    };
  });
}

async function configuredService(serviceId: string): Promise<{
  service: TranslationService;
  config: Awaited<ReturnType<typeof loadConfig>>;
}> {
  const config = await loadConfig();
  const serviceConfig = config.services[serviceId];
  if (serviceConfig?.enabled === false) {
    throw new TranslateError(
      "invalid_config",
      `Translation service ${serviceId} is disabled.`,
      { serviceId, retryable: false },
    );
  }
  const service = serviceConfig
    ? createService(serviceId, serviceConfig)
    : getService(serviceId);
  if (!service) {
    throw new TranslateError(
      "invalid_config",
      `Translation service ${serviceId} is not configured.`,
      { serviceId, retryable: false },
    );
  }
  return { service, config };
}

async function runAssistantRequest(
  request: AssistantRequest,
  signal = new AbortController().signal,
): Promise<string> {
  signal.throwIfAborted();
  const { service, config } = await configuredService(request.service);
  signal.throwIfAborted();
  return completeAssistantRequest(request, service, config, signal);
}

async function testService(serviceId: string, unsavedConfig?: ServiceConfig) {
  const config = await loadConfig();
  const serviceConfig = unsavedConfig ?? config.services[serviceId];
  if (!serviceConfig) {
    return {
      ok: false as const,
      latencyMs: 0,
      error: `未找到服务配置：${serviceId}`,
    };
  }
  return runServiceTest(serviceId, serviceConfig, {
    targetLanguage: config.targetLanguage,
  });
}

function runTranslation(request: TranslateMessage): void {
  void translate(request, (message) => {
    void sendToTab(request.tabId, message).catch(() => undefined);
  });
}

browser.runtime.onMessage.addListener(
  (message: unknown, sender: browser.Runtime.MessageSender) => {
    if (isPageTranslationStateMessage(message)) {
      return pageBadges.handleMessage(message, sender);
    }
    if (
      typeof message !== "object" ||
      message === null ||
      !("type" in message)
    ) {
      return undefined;
    }

    const request = message as BackgroundRequest;
    switch (request.type) {
      case "getRule":
        return configuredRule(request.url);
      case "getConfig":
        return loadConfig();
      case "setConfig":
        return saveConfig(request.patch, request.glossaryBeforeEdit);
      case "syncDriveGlossary":
        return syncDriveGlossary(request.connect);
      case "translate":
        runTranslation(request);
        return Promise.resolve({ accepted: true });
      case "cancel":
        cancel(request.tabId, request.requestId);
        return Promise.resolve({ cancelled: true });
      case "getServices":
        return serviceList();
      case "testService":
        return testService(request.serviceId, request.config);
      case "chatgptOauth.start":
        return startChatgptOauth();
      case "chatgptOauth.status":
        return getChatgptOauthStatus();
      case "chatgptOauth.models":
        return getChatgptModels();
      case "chatgptOauth.cancel":
        return cancelChatgptOauth();
      case "chatgptOauth.logout":
        return logoutChatgptOauth();
      case "chatgptOauth.importCli":
        return importCodexCliAuth(request.json);
      case "getCacheStats":
        return getTranslationCacheCount().then((count) => ({ count }));
      case "clearCache":
        return getTranslationCacheCount().then(async (cleared) => {
          await clearTranslationCache();
          return { cleared };
        });
      case "validateRule":
        return Promise.resolve(validateRule(request.rule));
      case "openOptions":
        return browser.runtime.openOptionsPage().then(() => ({ opened: true }));
      case "assistantRequest":
        return runAssistantRequest(request.request).then((text) => ({ text }));
      case "getAssistantCapabilities":
        return configuredService(request.serviceId).then(({ service }) => ({
          streaming: typeof service.onPartial === "function",
        }));
      case "openTranslationWorkspace":
        return (
          sender.tab || request.tabId === undefined
            ? Promise.resolve(sender.tab)
            : browser.tabs.get(request.tabId)
        )
          .then((tab) => openTranslationWorkspace(tab, request.selection))
          .then(() => ({ opened: true }));
      default:
        return undefined;
    }
  },
);

onTranslatePort((port) => {
  const tabId = port.sender?.tab?.id;
  if (tabId === undefined) {
    port.disconnect();
    return;
  }

  const requestIds = new Set<string>();
  let disconnected = false;
  port.onMessage((message) => {
    if (message.type === "cancel") {
      cancel(tabId, message.requestId);
      if (message.requestId) requestIds.delete(message.requestId);
      return;
    }

    const request: TranslateMessage = { ...message, tabId };
    requestIds.add(request.requestId);
    void translate(request, (response) => {
      if (response.done) requestIds.delete(request.requestId);
      if (!disconnected) port.postMessage(response);
    });
  });

  port.onDisconnect(() => {
    disconnected = true;
    for (const requestId of requestIds) cancel(tabId, requestId);
    requestIds.clear();
  });
});

browser.runtime.onConnect.addListener((port) => {
  if (port.name !== ASSISTANT_PORT_NAME) return;
  const controllers = new Map<string, AbortController>();
  let disconnected = false;
  port.onMessage.addListener((message: unknown) => {
    if (
      typeof message !== "object" ||
      message === null ||
      !("type" in message) ||
      message.type !== "assistantRequest" ||
      !("requestId" in message) ||
      typeof message.requestId !== "string" ||
      !("request" in message)
    ) {
      return;
    }
    const requestId = message.requestId;
    const request = message.request as AssistantRequest;
    const streaming = !("stream" in message) || message.stream !== false;
    const controller = new AbortController();
    controllers.set(requestId, controller);
    void configuredService(request.service)
      .then(async ({ service }) => {
        controller.signal.throwIfAborted();
        assertAssistantRequestSupported(request, service);
        const emit = (text: string): void => {
          if (!disconnected) {
            port.postMessage({
              type: "assistantPartial",
              requestId,
              text,
              done: false,
            });
          }
        };
        const text =
          streaming && service.onPartial
            ? await service.onPartial(request, emit, controller.signal)
            : await runAssistantRequest(request, controller.signal);
        if (!disconnected) {
          port.postMessage({
            type: "assistantPartial",
            requestId,
            text,
            done: true,
          });
        }
      })
      .catch((error: unknown) => {
        if (!disconnected) {
          const failure = error instanceof TranslateError ? error : undefined;
          const details = failure?.details;
          port.postMessage({
            type: "assistantPartial",
            requestId,
            done: true,
            error: error instanceof Error ? error.message : String(error),
            // Forward retry hints only, never raw service response bodies.
            retryable:
              failure &&
              (failure.retryable ||
                (failure.kind === "network" &&
                  isServiceOverloaded(failure.message))),
            retryAfter:
              details &&
              typeof details === "object" &&
              "retryAfter" in details &&
              typeof details.retryAfter === "number"
                ? details.retryAfter
                : undefined,
          });
        }
      })
      .finally(() => controllers.delete(requestId));
  });
  port.onDisconnect.addListener(() => {
    // Navigation/BFCache may close a port with a runtime.lastError attached.
    void browser.runtime.lastError;
    disconnected = true;
    for (const controller of controllers.values()) controller.abort();
    controllers.clear();
  });
});

async function dispatchPageCommand(
  command: string,
  targetTabId?: number,
): Promise<void> {
  const tabId =
    targetTabId ??
    (await browser.tabs.query({ active: true, currentWindow: true }))[0]?.id;
  if (tabId === undefined) return;
  await browser.tabs.sendMessage(
    tabId,
    { type: "pageControllerCommand", command },
    { frameId: 0 },
  );
}

browser.commands.onCommand.addListener((command) => {
  void routeExtensionCommand(command, {
    async getActiveTabId() {
      const [tab] = await browser.tabs.query({
        active: true,
        currentWindow: true,
      });
      return tab?.id;
    },
    sendControllerCommand: (tabId, command) =>
      dispatchPageCommand(command, tabId),
    async sendTabMessage(tabId, message) {
      await browser.tabs.sendMessage(tabId, message, { frameId: 0 });
    },
    async openTranslationWorkspace(tabId) {
      await openTranslationWorkspace(await browser.tabs.get(tabId));
    },
  }).catch(() => undefined);
});

browser.action.onClicked.addListener((tab) => {
  void openTranslationWorkspace(tab).catch((error: unknown) => {
    console.warn("[imt] Could not open translation workspace", error);
  });
});

browser.contextMenus.onClicked.addListener((info, tab) => {
  void routeContextMenuClick(info, tab, {
    sendControllerCommand: (tabId, command) =>
      dispatchPageCommand(command, tabId),
    async sendTabMessage(tabId, message) {
      await browser.tabs.sendMessage(tabId, message, { frameId: 0 });
    },
    async openExtensionPage(path) {
      await browser.tabs.create({ url: browser.runtime.getURL(path) });
    },
    openTranslationWorkspace: (text) => openTranslationWorkspace(tab, text),
  }).catch(() => undefined);
});

browser.runtime.onInstalled.addListener(() => {
  void (async () => {
    const config = await saveConfig({});
    await cleanupTranslationCache(config.cache.maxAgeDays);
    await createContextMenus(
      browser.contextMenus as unknown as Parameters<
        typeof createContextMenus
      >[0],
    );
  })().catch((error: unknown) => {
    console.error("[imt] Installation setup failed", error);
  });
});

onConfigChange((config) => {
  void browser.tabs
    .query({})
    .then((tabs) =>
      Promise.all(
        tabs.map((tab) =>
          tab.id === undefined
            ? Promise.resolve()
            : sendToTab(tab.id, { type: "configChanged", config }).catch(
                () => undefined,
              ),
        ),
      ),
    );
});

browser.webNavigation.onCommitted.addListener((details) => {
  if (details.frameId === 0) {
    void pageBadges.clear(details.tabId).catch(() => undefined);
  }
});

browser.tabs.onRemoved.addListener((tabId) => {
  cancelTab(tabId);
  pageBadges.forget(tabId);
});
