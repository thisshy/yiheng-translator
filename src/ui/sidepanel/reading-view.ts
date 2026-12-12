import type { RefObject } from "preact";
import { useLayoutEffect } from "preact/hooks";
import type { GlossaryEntry } from "../../shared/types";
import type { ReadingResult } from "./reading";

const mass = String.raw`$$\mathcal{M}=\frac{(m_1m_2)^{3/5}}{(m_1+m_2)^{1/5}}$$`;
export const sampleTerm = { k: "chirp mass", v: "啁啾质量" };
export const sampleReading: ReadingResult = {
  from: "en",
  to: "zh-CN",
  pairs: [
    {
      source: "Gravitational waves from binary neutron stars",
      translation: "双中子星系统的引力波",
    },
    {
      source:
        "As two neutron stars spiral toward each other, gravitational waves carry away orbital energy. The stars orbit faster, and the waves grow stronger and rise in frequency.",
      translation:
        "两颗中子星在旋近过程中不断通过引力波损失轨道能量。随着两颗星绕转得越来越快，引力波的振幅和频率也随之升高。",
    },
    {
      source:
        "During the early inspiral, the frequency evolution depends mainly on the chirp mass, a combination of the component masses $m_1$ and $m_2$ given by",
      translation:
        "在旋近早期，引力波频率的演化主要由啁啾质量决定。设两颗中子星的质量分别为 $m_1$ 和 $m_2$，其定义为",
    },
    { source: mass, translation: mass },
    {
      source:
        "Near merger, tidal forces deform the stars and shift the phase of the waveform. Measuring this shift helps constrain the equation of state of dense matter.",
      translation:
        "临近并合时，潮汐力使中子星发生形变，进而引起引力波相位偏移。通过测量这一偏移，我们可以约束致密物质的状态方程。",
    },
  ],
};

export const reverseSample: ReadingResult = {
  from: sampleReading.to,
  to: sampleReading.from,
  pairs: sampleReading.pairs.map(({ source, translation }) => ({
    source: translation,
    translation: source,
  })),
};
const reverseTerm = { k: sampleTerm.v, v: sampleTerm.k };
export function isSample(reading: ReadingResult | null) {
  return reading === sampleReading || reading === reverseSample;
}

export function readingTerms(
  reading: ReadingResult | null,
  entries: GlossaryEntry[],
) {
  if (!reading) return [];
  const candidates =
    reading === sampleReading
      ? [sampleTerm]
      : reading === reverseSample
        ? [reverseTerm]
        : entries.filter((e) => !e.domain && e.k.trim() && e.v.trim());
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
