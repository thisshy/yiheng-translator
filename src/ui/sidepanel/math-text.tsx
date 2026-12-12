import type { GlossaryEntry } from "../../shared/types";
import { t } from "../shared/i18n";
import { literalSpans } from "./reading";
import { renderMathText } from "../../shared/math-render";
export { hasMath, renderMathText } from "../../shared/math-render";
import { useLayoutEffect, useRef } from "preact/hooks";
import "katex/dist/katex.min.css";

// Separate term spans preserve the exact text offsets used by selection alignment.
function appendProse(
  root: DocumentFragment,
  text: string,
  offset: number,
  terms: GlossaryEntry[],
  side: "k" | "v",
) {
  const matches: { index: number; start: number; end: number }[] = [];
  terms.forEach((entry, index) => {
    const value = entry[side];
    if (!value) return;
    for (
      let start = text.indexOf(value);
      start !== -1;
      start = text.indexOf(value, start + value.length)
    ) {
      const end = start + value.length;
      if (
        (/^[a-z0-9]/i.test(value) && /[a-z0-9]/i.test(text[start - 1] ?? "")) ||
        (/[a-z0-9]$/i.test(value) && /[a-z0-9]/i.test(text[end] ?? ""))
      )
        continue;
      matches.push({ index, start, end });
    }
  });
  let cursor = 0;
  function emit(end: number, index?: number) {
    if (end <= cursor) return;
    const span = document.createElement("span");
    span.dataset.termOffset = String(offset + cursor);
    span.textContent = text.slice(cursor, end);
    if (index !== undefined) {
      span.dataset.termIndex = String(index);
      if (end - cursor <= 18) span.className = "brief-term";
      span.tabIndex = 0;
      span.setAttribute("role", "button");
      span.title = t("read.definition");
    }
    root.append(span);
    cursor = end;
  }
  for (const match of matches.sort(
    (a, b) => a.start - b.start || b.end - a.end,
  )) {
    if (match.start < cursor) continue;
    emit(match.start);
    emit(match.end, match.index);
  }
  emit(text.length);
}

export function MathText({
  text,
  class: className = "",
  id,
  label,
  live,
  tabIndex,
  termOffsets = false,
  terms,
  side = "k",
  onTerm,
  onFormula,
}: {
  text: string;
  class?: string;
  id?: string;
  label?: string;
  live?: "polite";
  tabIndex?: number;
  termOffsets?: boolean;
  terms?: GlossaryEntry[];
  side?: "k" | "v";
  onTerm?: (entry: GlossaryEntry, anchor: HTMLElement) => void;
  onFormula?: (formula: string) => void;
}): preact.JSX.Element {
  const ref = useRef<HTMLDivElement>(null);
  const copyable = !!onFormula;
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    if (!termOffsets) {
      renderMathText(root, text);
    } else {
      const fragment = document.createDocumentFragment();
      let cursor = 0;
      const plain = (end: number) => {
        if (end <= cursor) return;
        appendProse(
          fragment,
          text.slice(cursor, end),
          cursor,
          terms ?? [],
          side,
        );
      };
      for (const part of literalSpans(text)) {
        plain(part.start);
        const span = document.createElement("span");
        span.dataset.literalOffset = String(part.start);
        span.dataset.literalLength = String(part.value.length);
        renderMathText(span, part.value);
        fragment.append(span);
        cursor = part.start + part.value.length;
      }
      plain(text.length);
      root.replaceChildren(fragment);
    }
    if (copyable)
      for (const display of root.querySelectorAll(".katex-display")) {
        const annotation = display.querySelector("annotation")?.textContent;
        if (!annotation) continue;
        const wrap = document.createElement("span");
        wrap.className = "side-formula";
        display.replaceWith(wrap);
        const button = document.createElement("button");
        button.type = "button";
        button.className = "side-copy-formula";
        button.title = t("side.copyLatex");
        button.setAttribute("aria-label", button.title);
        wrap.append(display, button);
      }
  }, [text, termOffsets, terms, side, copyable]);
  function activate(target: HTMLElement, event: Event) {
    if (target.matches(".side-copy-formula")) {
      event.stopPropagation();
      const latex =
        target.parentElement?.querySelector("annotation")?.textContent;
      if (latex) onFormula?.(latex);
    } else if (target.dataset.termIndex !== undefined) {
      event.stopPropagation();
      const entry = terms?.[Number(target.dataset.termIndex)];
      if (entry && window.getSelection()?.isCollapsed !== false)
        onTerm?.(entry, target);
    }
  }
  // This subtree belongs to KaTeX; Preact must not reconcile its text children.
  return (
    <div
      ref={ref}
      onClick={(e) => activate(e.target as HTMLElement, e)}
      onKeyDown={(e) => {
        const el = e.target as HTMLElement;
        if (el.matches(".side-copy-formula")) e.stopPropagation();
        if (
          el.dataset.termIndex !== undefined &&
          (e.key === "Enter" || e.key === " ")
        ) {
          e.preventDefault();
          activate(el, e);
        }
      }}
      id={id}
      class={`side-math-text ${className}`}
      aria-label={label}
      aria-live={live}
      tabIndex={tabIndex}
    />
  );
}
