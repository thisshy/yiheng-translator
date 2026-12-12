import type { FeatureContext } from "./context";
import {
  action,
  copyText,
  matchPaper,
  withinViewport,
  icon,
} from "./reading-ui";
import readingCss from "./reading-ui.css?raw";
import { supportsAssistant, speakText } from "./selection-translate";
import { t } from "../../ui/shared/i18n";

/** One toolbar per frame. Never insert controls into a paragraph or its clipboard content. */
export function init(
  ctx: FeatureContext,
  explain: (text: string, rect: DOMRect) => void,
): () => void {
  if (!ctx.reading) return () => {};
  const host = document.createElement("div");
  host.dataset.imt = "paragraph-tools";
  host.style.cssText =
    "position:fixed;z-index:2147483645;display:none;width:max-content";
  const shadow = host.attachShadow({ mode: "open" });
  shadow.innerHTML = `<style>${readingCss}
   .toolbar {display:flex;align-items:center;gap:1px;padding:3px;border-radius:11px;color:var(--muted)}
   button {min-width:28px;min-height:28px;padding:5px}
   button:hover:after,button:focus-visible:after {position:absolute;top:calc(100% + 5px);background:var(--ink);color:var(--paper);border-radius:6px;padding:3px 7px;content:attr(aria-label);font-size:12px;pointer-events:none}
  </style><div class="toolbar" role="toolbar">
  ${action("copy", "copy", "common.copy")}${action("read", "sound", "selection.read")}
  ${supportsAssistant(ctx) ? action("explain", "explain", "reading.explain") : ""}
  ${action("redo", "retry", "reading.redo")}</div>`;
  let current: Element | undefined;
  let timer: number | undefined;
  let feedback: number | undefined;
  let pending: Element | undefined;
  const observer = new MutationObserver(() => {
    if (!current?.hasAttribute("data-imt-id")) hide();
  });
  const hide = () => {
    window.clearTimeout(timer);
    observer.disconnect();
    current?.removeAttribute("data-imt-focus");
    current = pending = undefined;
    host.style.display = "none";
  };
  const show = (container: Element) => {
    if (
      !container.isConnected ||
      !container.querySelector(':scope > [data-imt="target"]')
    )
      return;
    if (!host.isConnected) {
      document.documentElement.append(host);
      matchPaper(host);
    }
    current = container;
    observer.observe(container, {
      attributes: true,
      attributeFilter: ["data-imt-id"],
    });
    container.setAttribute("data-imt-focus", "");
    const rect = container.getBoundingClientRect();
    host.style.display = "block";
    const right = rect.right + host.offsetWidth + 8 < innerWidth;
    const y = right
      ? rect.top
      : rect.top >= host.offsetHeight + 7
        ? rect.top - host.offsetHeight - 3
        : rect.bottom + 3;
    const pos = withinViewport(
      right ? rect.right + 5 : rect.right - host.offsetWidth,
      y,
      host.offsetWidth,
      host.offsetHeight,
    );
    host.style.left = pos.left + "px";
    host.style.top = pos.top + "px";
  };
  const enter = (e: MouseEvent) => {
    if (e.buttons) return;
    if (e.composedPath().includes(host)) {
      window.clearTimeout(timer);
      pending = undefined;
      return;
    }
    const item =
      e.target instanceof Element ? e.target.closest("[data-imt-id]") : null;
    if (item === current) {
      window.clearTimeout(timer);
      pending = undefined;
      return;
    }
    if (item === pending) return;
    window.clearTimeout(timer);
    if (!item || item.closest("a,button,nav,header,[data-imt-editing]")) {
      pending = undefined;
      if (current) timer = window.setTimeout(hide, 210);
      return;
    }
    pending = item;
    timer = window.setTimeout(() => {
      hide();
      if (!window.getSelection()?.toString()) show(item);
    }, 280);
  };
  const leave = (e: MouseEvent) => {
    if (e.relatedTarget === null) hide();
    else if (e.composedPath().includes(host)) {
      window.clearTimeout(timer);
      timer = window.setTimeout(hide, 200);
    }
  };
  const key = (e: KeyboardEvent) => {
    if (e.key === "Escape") hide();
  };
  const press = (e: Event) => {
    if (!e.composedPath().includes(host)) hide();
  };
  shadow.addEventListener("click", (e) => {
    const button =
      e.target instanceof Element ? e.target.closest("button") : null;
    const target = current?.querySelector(':scope > [data-imt="target"]');
    if (!button || !current || !target) {
      hide();
      return;
    }
    const text = target.textContent?.trim() ?? "";
    const paragraph = current;
    switch (button.dataset.action) {
      case "copy":
        void copyText(text)
          .then(() => {
            button.innerHTML = icon("check");
            button.setAttribute("aria-label", t("reading.copied"));
          })
          .catch(() =>
            button.setAttribute("aria-label", t("reading.copyFailed")),
          )
          .finally(() => {
            window.clearTimeout(feedback);
            feedback = window.setTimeout(() => {
              button.innerHTML = icon("copy");
              button.setAttribute("aria-label", t("common.copy"));
            }, 1250);
          });
        break;
      case "read":
        speakText(
          text,
          ctx.config.targetLanguage,
          ctx.config.selection.voiceByLanguage,
          globalThis.speechSynthesis,
        );
        break;
      case "explain":
        hide();
        explain(
          ctx.reading!.original(paragraph) || text,
          paragraph.getBoundingClientRect(),
        );
        break;
      case "redo":
        hide();
        ctx.reading!.retranslate(paragraph);
        break;
    }
  });
  document.addEventListener("mouseover", enter);
  document.addEventListener("mouseout", leave);
  document.addEventListener("pointerdown", press, true);
  document.addEventListener("keydown", key);
  window.addEventListener("scroll", hide, true);
  window.addEventListener("resize", hide);
  window.addEventListener("blur", hide);
  return () => {
    hide();
    window.clearTimeout(feedback);
    document.removeEventListener("mouseover", enter);
    document.removeEventListener("mouseout", leave);
    document.removeEventListener("pointerdown", press, true);
    document.removeEventListener("keydown", key);
    window.removeEventListener("scroll", hide, true);
    window.removeEventListener("resize", hide);
    window.removeEventListener("blur", hide);
    host.remove();
  };
}
