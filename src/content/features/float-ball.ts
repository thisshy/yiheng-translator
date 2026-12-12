import browser from "webextension-polyfill";

import { sendToBackground } from "../../shared/messages";
import { readingThemes, type FeatureContext } from "./context";
import { action, matchPaper, withinViewport } from "./reading-ui";
import readingCss from "./reading-ui.css?raw";
import floatCss from "./float-ball.css?raw";
import { t, setUiLocaleOverride } from "../../ui/shared/i18n";

export const FLOAT_BALL_POSITION_KEY = "floatBallPos";

interface FloatBallPosition {
  x: number;
  y: number;
}

function isPosition(value: unknown): value is FloatBallPosition {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Partial<FloatBallPosition>;
  return Number.isFinite(candidate.x) && Number.isFinite(candidate.y);
}

function clampPosition(position: FloatBallPosition): FloatBallPosition {
  return {
    x: Math.max(0, Math.min(window.innerWidth - 36, position.x)),
    y: Math.max(0, Math.min(window.innerHeight - 36, position.y)),
  };
}

/** Mount the draggable page translation control. */
export function init(ctx: FeatureContext): () => void {
  if (!ctx.config.floatBall.enabled) return () => undefined;

  setUiLocaleOverride(ctx.config.uiLanguage);
  const host = document.createElement("div");
  host.dataset.docked = "";
  host.dataset.imt = "float-ball";
  host.style.cssText = [
    "position:fixed",
    "top:50%",
    ctx.config.floatBall.position === "left" ? "left:1px" : "right:1px",
    "transform:translateY(-50%)",
    "z-index:2147483647",
  ].join(";");

  const shadow = host.attachShadow({ mode: "open" });
  shadow.innerHTML = `
    <style>${readingCss}\n${floatCss}</style>
    <button class="ball" type="button" title="${t("reading.page")}" aria-label="${t("reading.page")}" aria-controls="reading-menu" aria-expanded="false"></button>
    <div class="menu" id="reading-menu" role="group" aria-label="${t("reading.options")}" hidden>
      <div class="head"><strong>${t("reading.page")}</strong>${action("settings", "settings", "reading.settings")}</div>
      <div class="modes">
       <button type="button" data-action="original">${t("reading.original")}</button>
       <button type="button" data-action="dual">${t("mode.dual")}</button>
       <button type="button" data-action="translation">${t("mode.translation")}</button>
      </div>
      <small>${t("reading.site")}</small>
      <div class="themes">
      ${readingThemes.map((name) => `<button type="button" data-action="${name}"><i aria-hidden="true" class="sample ${name}"></i>${t(`reading.${name}`)}</button>`).join("")}
      </div>
      <div class="foot">
       <button type="button" data-action="reset">${t("reading.reset")}</button>
       <button type="button" data-action="never-site">${t("reading.never")}</button>
      </div>
      <small role="status" hidden></small>
    </div>
  `;
  matchPaper(host);

  const button = shadow.querySelector<HTMLButtonElement>(".ball")!;
  const menu = shadow.querySelector<HTMLElement>(".menu")!;
  button.textContent = "译";
  button.setAttribute("aria-pressed", String(ctx.isTranslated()));
  host.dataset.side = ctx.config.floatBall.position;
  document.documentElement.append(host);

  let disposed = false;
  let positionTouched = false;
  let drag:
    | {
        pointerId: number;
        startX: number;
        startY: number;
        left: number;
        top: number;
        moved: boolean;
      }
    | undefined;
  let suppressClick = false;

  const setPosition = (position: FloatBallPosition): void => {
    const clamped = clampPosition(position);
    delete host.dataset.docked;
    host.style.left = `${clamped.x}px`;
    host.style.top = `${clamped.y}px`;
    host.style.right = "auto";
    host.style.transform = "none";
    host.dataset.side = clamped.x < window.innerWidth / 2 ? "left" : "right";
  };

  void browser.storage.local
    .get(FLOAT_BALL_POSITION_KEY)
    .then((stored) => {
      const position = stored[FLOAT_BALL_POSITION_KEY];
      if (!disposed && !positionTouched && isPosition(position)) {
        setPosition(position);
      }
    })
    .catch(() => undefined);

  let timer: number | undefined;
  const sync = () => {
    const state = ctx.reading?.state();
    const active = ctx.isTranslated();
    button.setAttribute("aria-pressed", String(active));
    for (const item of menu.querySelectorAll<HTMLButtonElement>(
      ".themes button,.modes button",
    )) {
      const name = item.dataset.action;
      item.setAttribute(
        "aria-pressed",
        String(
          name === state?.theme || name === (active ? state?.mode : "original"),
        ),
      );
    }
    menu.querySelector<HTMLButtonElement>('[data-action="reset"]')!.disabled =
      !state?.saved;
  };
  const closeMenu = (): void => {
    window.clearTimeout(timer);
    menu.hidden = true;
    button.setAttribute("aria-expanded", "false");
  };
  const showMenu = () => {
    window.clearTimeout(timer);
    if (drag || disposed) return;
    sync();
    menu.hidden = false;
    button.setAttribute("aria-expanded", "true");
    const rect = host.getBoundingClientRect();
    const pos = withinViewport(
      host.dataset.side === "left"
        ? rect.right + 7
        : rect.left - menu.offsetWidth - 7,
      rect.top - menu.offsetHeight / 2 + 18,
      menu.offsetWidth,
      menu.offsetHeight,
    );
    menu.style.left = pos.left - rect.left + "px";
    menu.style.top = pos.top - rect.top + "px";
  };
  host.addEventListener("pointerenter", (e) => {
    window.clearTimeout(timer);
    if (e.pointerType !== "touch" && menu.hidden)
      timer = window.setTimeout(showMenu, 260);
  });
  host.addEventListener("pointerleave", () => {
    window.clearTimeout(timer);
    if (!menu.hidden) timer = window.setTimeout(closeMenu, 280);
  });
  button.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      showMenu();
      menu.querySelector<HTMLButtonElement>(".modes button")?.focus();
    }
  });
  const onResize = () => {
    if (!host.hasAttribute("data-docked")) {
      const rect = host.getBoundingClientRect();
      setPosition({ x: rect.left, y: rect.top });
    }
    if (!menu.hidden) showMenu();
  };
  window.addEventListener("resize", onResize);
  const onCancel = () => {
    drag = undefined;
    suppressClick = false;
  };
  button.addEventListener("pointercancel", onCancel);

  const onPointerDown = (event: PointerEvent): void => {
    if (event.button !== 0) return;
    closeMenu();
    suppressClick = false;
    positionTouched = true;
    const rect = button.getBoundingClientRect();
    drag = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      left: rect.left,
      top: rect.top,
      moved: false,
    };
    button.setPointerCapture?.(event.pointerId);
  };

  const onPointerMove = (event: PointerEvent): void => {
    if (!drag || drag.pointerId !== event.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (Math.abs(dx) + Math.abs(dy) >= 4) drag.moved = true;
    if (drag.moved) setPosition({ x: drag.left + dx, y: drag.top + dy });
  };

  const onPointerUp = (event: PointerEvent): void => {
    if (!drag || drag.pointerId !== event.pointerId) return;
    const completedDrag = drag;
    drag = undefined;
    button.releasePointerCapture?.(event.pointerId);
    if (!completedDrag.moved) return;

    suppressClick = true;
    const left = completedDrag.left + event.clientX - completedDrag.startX;
    const top = completedDrag.top + event.clientY - completedDrag.startY;
    const position = clampPosition({ x: left, y: top });
    setPosition(position);
    void browser.storage.local
      .set({ [FLOAT_BALL_POSITION_KEY]: position })
      .catch(() => undefined);
  };

  const onClick = (): void => {
    if (suppressClick) {
      suppressClick = false;
      return;
    }
    closeMenu();
    ctx.toggleTranslate();
    button.setAttribute("aria-pressed", String(ctx.isTranslated()));
  };

  const onContextMenu = (event: MouseEvent): void => {
    event.preventDefault();
    if (menu.hidden) showMenu();
    else closeMenu();
  };

  const onMenuClick = (event: Event): void => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const name = target.closest("button")?.dataset.action;
    if (!name) return;
    if (name === "settings") {
      closeMenu();
      void sendToBackground({ type: "openOptions" }).catch(() => undefined);
      return;
    }
    if (name === "original") {
      if (ctx.isTranslated()) ctx.toggleTranslate();
      sync();
      return;
    }
    if (name !== "never-site") {
      const theme = readingThemes.find((value) => value === name);
      const value = theme
        ? { theme }
        : name === "dual" || name === "translation"
          ? { mode: name as "dual" | "translation" }
          : undefined;
      const error = menu.querySelector<HTMLElement>('[role="status"]')!;
      error.hidden = true;
      void ctx.reading
        ?.choose(value)
        .then(sync)
        .catch(() => {
          error.hidden = false;
          error.textContent = t("reading.error");
        });
      return;
    }
    closeMenu();
    if (name === "never-site") {
      const hostname = window.location.hostname;
      const neverTranslateSites = Array.from(
        new Set([...ctx.config.neverTranslateSites, hostname]),
      );
      void sendToBackground({
        type: "setConfig",
        patch: { neverTranslateSites },
      }).catch(() => undefined);
      if (ctx.isTranslated()) ctx.toggleTranslate();
      button.setAttribute("aria-pressed", "false");
    }
  };

  const onDocumentPointerDown = (event: PointerEvent): void => {
    if (!event.composedPath().includes(host)) closeMenu();
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === "Escape") closeMenu();
  };

  button.addEventListener("pointerdown", onPointerDown);
  button.addEventListener("click", onClick);
  button.addEventListener("contextmenu", onContextMenu);
  menu.addEventListener("click", onMenuClick);
  window.addEventListener("pointermove", onPointerMove);
  window.addEventListener("pointerup", onPointerUp);
  document.addEventListener("pointerdown", onDocumentPointerDown);
  document.addEventListener("keydown", onKeyDown);

  return () => {
    disposed = true;
    closeMenu();
    window.removeEventListener("resize", onResize);
    button.removeEventListener("pointerdown", onPointerDown);
    button.removeEventListener("click", onClick);
    button.removeEventListener("contextmenu", onContextMenu);
    menu.removeEventListener("click", onMenuClick);
    window.removeEventListener("pointermove", onPointerMove);
    window.removeEventListener("pointerup", onPointerUp);
    document.removeEventListener("pointerdown", onDocumentPointerDown);
    document.removeEventListener("keydown", onKeyDown);
    host.remove();
  };
}
