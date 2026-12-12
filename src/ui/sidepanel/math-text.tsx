import { literalSpans } from "./reading";
import { renderMathText } from "../../shared/math-render";
export { hasMath, renderMathText } from "../../shared/math-render";
import { useLayoutEffect, useRef } from "preact/hooks";
import "katex/dist/katex.min.css";

export function MathText({
  text,
  class: className = "",
  id,
  label,
  live,
  tabIndex,
  termOffsets = false,
}: {
  text: string;
  class?: string;
  id?: string;
  label?: string;
  live?: "polite";
  tabIndex?: number;
  termOffsets?: boolean;
}): preact.JSX.Element {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    if (!termOffsets) {
      renderMathText(root, text);
      return;
    }
    const fragment = document.createDocumentFragment();
    let cursor = 0;
    const plain = (end: number) => {
      if (end <= cursor) return;
      const span = document.createElement("span");
      span.dataset.termOffset = String(cursor);
      span.textContent = text.slice(cursor, end);
      fragment.append(span);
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
  }, [text, termOffsets]);
  // This subtree belongs to KaTeX; Preact must not reconcile its text children.
  return (
    <div
      ref={ref}
      id={id}
      class={`side-math-text ${className}`}
      aria-label={label}
      aria-live={live}
      tabIndex={tabIndex}
    />
  );
}
