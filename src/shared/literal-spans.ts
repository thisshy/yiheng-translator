// Keep math and code opaque to paragraph splitting, cleanup and term selection.
export const literal =
  /\x60{3}[\s\S]*?(?:\x60{3}|$)|~~~[\s\S]*?(?:~~~|$)|\x60[^\x60\n]*\x60|\\begin\{([\w*]+)\}[\s\S]*?\\end\{\1\}|\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|(?<!\\)\$(?!\s)(?:\\.|[^$])*?(?<!\\)\$/g;

export function literalSpans(text: string) {
  return Array.from(text.matchAll(literal), (match) => ({
    start: match.index!,
    value: match[0],
  }));
}
