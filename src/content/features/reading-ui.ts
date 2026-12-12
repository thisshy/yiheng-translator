import { t, type I18nKey } from "../../ui/shared/i18n";

// Line icons shared by the selection popover and the in-page reading controls.
const paths = {
  close: "M6 6l12 12M6 18L18 6",
  pin: "M9 4h10l-2 2v5l3 3H8l3-3V6zM14 14v7",
  sound:
    "M3 9h4l5-4v14l-5-4H3z M15.5 8.5a5 5 0 0 1 0 7 M18.5 5.5a9 9 0 0 1 0 13",
  copy: "M8 10a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2zM15 5V4a1 1 0 0 0-1-1H5a2 2 0 0 0-2 2v9a1 1 0 0 0 1 1h1",
  book: "M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14M17 8v6m-3-3h6",
  open: "M13 4h7v7M20 4L10 14M9 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4",
  retry: "M4 5v5h5M4 10a8 8 0 1 1 1 7",
  explain:
    "M6 17H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-7l-6 4zM8 9h8m-8 4h5",
  variants: "M4 7h15l-4-4M20 17H5l4 4",
  check: "M4 12l5 5L20 6",
  page: "M4 3h16v18H4zM8 8h8m-8 4h8m-8 4h5",
  settings:
    "M3 7h9m4 0h5M3 17h4m4 0h10M16 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0M11 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0",
};
export type ReadingIcon = keyof typeof paths;
export function icon(name: ReadingIcon): string {
  return `<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
}
export function action(
  name: string,
  symbol: ReadingIcon,
  key: I18nKey,
  withLabel = false,
): string {
  const label = t(key);
  return `<button type="button" data-action="${name}" title="${label}" aria-label="${label}">${icon(symbol)}${withLabel ? `<span>${label}</span>` : ""}</button>`;
}

// Keep the original string, including TeX, when copying rich content.
export async function copyText(text: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      /* Some embedded readers disallow the Clipboard API. */
    }
  }
  const selection = window.getSelection();
  const range = selection?.rangeCount
    ? selection.getRangeAt(0).cloneRange()
    : null;
  const previous = document.activeElement;
  const field = document.createElement("textarea");
  field.dataset.imt = "selection-copy";
  field.value = text;
  field.style.cssText = "position:fixed;left:-10000px;top:0";
  document.body.append(field);
  field.select();
  try {
    if (!document.execCommand("copy")) throw new Error("Copy failed");
  } finally {
    field.remove();
    if (previous instanceof HTMLElement)
      previous.focus({ preventScroll: true });
    if (range) {
      selection?.removeAllRanges();
      selection?.addRange(range);
    }
  }
}

export function withinViewport(
  x: number,
  y: number,
  width: number,
  height: number,
) {
  return {
    left: Math.max(8, Math.min(innerWidth - width - 8, x)),
    top: Math.max(8, Math.min(innerHeight - height - 8, y)),
  };
}

/** Match the actual page even when its color scheme differs from the system. */
export function matchPaper(host: HTMLElement) {
  for (const el of [document.body, document.documentElement]) {
    if (!el) continue;
    const color = getComputedStyle(el)
      .backgroundColor.match(/[\d.]+/g)
      ?.map(Number);
    if (!color || color.length < 3 || (color[3] ?? 1) < 0.6) continue;
    const [r, g, b] = color;
    host.setAttribute(
      0.2126 * r! + 0.7152 * g! + 0.0722 * b! < 125
        ? "data-dark"
        : "data-light",
      "",
    );
    break;
  }
}
