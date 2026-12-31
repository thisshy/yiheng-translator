import type { RefObject } from "preact";
import { useLayoutEffect } from "preact/hooks";
import type { GlossaryEntry } from "../../shared/types";
import type { ReadingResult } from "./reading";

export function readingTerms(
  reading: ReadingResult | null,
  entries: GlossaryEntry[],
) {
  if (!reading) return [];
  const candidates = entries.filter(
    (e) => !e.domain && e.k.trim() && e.v.trim(),
  );
  return reading.pairs.map((p) =>
    candidates.filter(
      (e) => p.source.includes(e.k) && p.translation.includes(e.v),
    ),
  );
}

export function hasPaperTitle(reading: ReadingResult | null) {
  if (!reading || reading.pairs.length < 3) return false;
  const { source, translation } = reading.pairs[0];
  return (
    [source, translation].every(
      (s) => s.length <= 95 && !/[\r\n$]|[.。？?!！；;，,：:]$/.test(s.trim()),
    ) && reading.pairs[1].source.length > source.length * 1.5
  );
}

// Observe the natural content, never the padded row, so reducing the font also
// shrinks both columns. Both panes keep native scrolling and text selection.
export function useParallelLayout(
  left: RefObject<HTMLDivElement>,
  right: RefObject<HTMLDivElement>,
  reading: ReadingResult | null,
) {
  useLayoutEffect(() => {
    const source = left.current,
      target = right.current;
    if (!reading || !source || !target) return;
    const a = [...source.querySelectorAll<HTMLElement>(".read-paragraph")];
    const b = [...target.querySelectorAll<HTMLElement>(".read-paragraph")];
    if (!a.length || a.length !== b.length) return;
    const narrow = window.matchMedia?.("(max-width: 800px)");
    const resize = () => {
      const heights = a.map((el, i) =>
        narrow?.matches
          ? ""
          : Math.ceil(
              Math.max(
                el.firstElementChild!.getBoundingClientRect().height,
                b[i].firstElementChild!.getBoundingClientRect().height,
              ),
            ) + "px",
      );
      heights.forEach((h, i) => {
        a[i].style.minHeight = b[i].style.minHeight = h;
      });
    };
    const observer =
      typeof ResizeObserver === "function"
        ? new ResizeObserver(resize)
        : undefined;
    for (const el of [...a, ...b]) observer?.observe(el.firstElementChild!);
    resize();
    narrow?.addEventListener("change", resize);
    function pairScroll(event: Event) {
      if (narrow?.matches || !source || !target) return;
      const [from, to] =
        event.currentTarget === source ? [source, target] : [target, source];
      if (Math.abs(to.scrollTop - from.scrollTop) > 1)
        to.scrollTop = from.scrollTop;
    }
    source.addEventListener("scroll", pairScroll);
    target.addEventListener("scroll", pairScroll);
    source.scrollTop = target.scrollTop = 0;
    return () => {
      observer?.disconnect();
      narrow?.removeEventListener("change", resize);
      source.removeEventListener("scroll", pairScroll);
      target.removeEventListener("scroll", pairScroll);
      for (const el of [...a, ...b]) el.style.removeProperty("min-height");
    };
  }, [left, right, reading]);
}
