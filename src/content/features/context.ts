import type { Config, Rule, TranslationMode } from "../../shared/types";

export const readingThemes = ["immersive", "academic", "minimal"] as const;
export interface SiteReading {
  mode?: TranslationMode;
  theme?: (typeof readingThemes)[number];
}
export interface ReadingControls {
  state(): { mode: TranslationMode; theme: string; saved: boolean };
  choose(value: SiteReading | undefined): Promise<void>;
  retranslate(container: Element): void;
  original(container: Element): string;
}

/** Dependencies shared by page interaction features. */
export interface FeatureContext {
  config: Config;
  reading?: ReadingControls;
  rule: Rule;
  translateText(text: string, from: string, to: string): Promise<string>;
  translateParagraph(container: Element): Promise<void>;
  toggleTranslate(): void;
  isTranslated(): boolean;
}
