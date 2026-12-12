import renderMathInElement, {
  type DelimiterSpec,
} from "katex/contrib/auto-render";
const DELIMITERS: DelimiterSpec[] = [
  { left: "$$", right: "$$", display: true },
  { left: "\\[", right: "\\]", display: true },
  { left: "\\(", right: "\\)", display: false },
  ...["equation", "align", "alignat", "gather", "CD"].flatMap((name) =>
    [name, ...(name === "CD" ? [] : [`${name}*`])].map((environment) => ({
      left: `\\begin{${environment}}`,
      right: `\\end{${environment}}`,
      display: true,
    })),
  ),
  { left: "$", right: "$", display: false },
];

// Keep code examples literal and never interpret model output as HTML.
const CODE = /```[\s\S]*?(?:```|$)|~~~[\s\S]*?(?:~~~|$)|`[^`\n]*`/g;

export function hasMath(text: string): boolean {
  const prose = text.replace(CODE, "");
  return DELIMITERS.some(({ left, right }) => {
    const start = prose.indexOf(left);
    return start !== -1 && prose.indexOf(right, start + left.length) !== -1;
  });
}

export function renderMathText(
  element: HTMLElement,
  text: string,
  native = false,
): void {
  const document = element.ownerDocument;
  const fragment = document.createDocumentFragment();
  let end = 0;
  for (const match of text.matchAll(CODE)) {
    fragment.append(document.createTextNode(text.slice(end, match.index)));
    const code = document.createElement(
      match[0].startsWith("```") || match[0].startsWith("~~~") ? "pre" : "code",
    );
    code.textContent = match[0];
    fragment.append(code);
    end = match.index + match[0].length;
  }
  fragment.append(document.createTextNode(text.slice(end)));
  element.replaceChildren(fragment);
  renderMathInElement(element, {
    delimiters: DELIMITERS,
    output: native ? "mathml" : "htmlAndMathml",
    throwOnError: false,
    trust: false,
    strict: "ignore",
    maxExpand: 1000,
    maxSize: 20,
    // Incomplete streaming formulas stay as text until their closing delimiter.
    errorCallback: () => {},
  });
}
