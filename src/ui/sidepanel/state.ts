import { isReadingResult, paragraphs, type ReadingResult } from "./reading";
import browser from "webextension-polyfill";
import { assertAssistantImage } from "../../shared/assistant-image";
import type { Config } from "../../shared/types";
import type { ImageAttachment } from "./images";
export type TextTool = "translate" | "explain" | "polish" | "summarize";

export interface TranslationProgress {
  settings: string;
  total: number;
  // Offsets into the existing draft. A translation can itself contain blank lines.
  ends: number[];
}

export function translationSettings(config: Config, text: string): string {
  const id = config.sidePanel.service ?? config.service;
  const service = config.services[id];
  return JSON.stringify([
    id,
    service?.model,
    service?.reasoningEffortAssistant,
    config.sourceLanguage,
    config.sidePanel.targetLanguage ?? config.targetLanguage,
    config.glossaries
      .filter((e) => e.k && text.includes(e.k))
      .map((e) => [e.k, e.v]),
  ]);
}

export interface SidePanelDraft {
  source: string;
  output: string;
  resultSource: string;
  tool: TextTool;
  reading?: ReadingResult | null;
  progress?: TranslationProgress;
  image?: ImageAttachment;
  imageOriginal?: string;
}
const DRAFT_KEY = "kSidePanelDraft";

function validProgress(draft: SidePanelDraft): boolean {
  const p = draft.progress;
  if (
    !p ||
    draft.image ||
    draft.reading ||
    draft.tool !== "translate" ||
    draft.source.trim() !== draft.resultSource ||
    typeof p.settings !== "string" ||
    !Array.isArray(p.ends) ||
    p.ends.length >= p.total ||
    p.total !== paragraphs(draft.resultSource).length
  )
    return false;
  let start = 0;
  for (const end of p.ends) {
    if (
      !Number.isSafeInteger(end) ||
      end <= start ||
      end > draft.output.length ||
      (end < draft.output.length && !draft.output.startsWith("\n\n", end))
    )
      return false;
    start = end + 2;
  }
  return true;
}

// Drafts last for this browser session; translation history is stored separately.
export async function loadDraft(): Promise<SidePanelDraft | undefined> {
  try {
    const value: unknown = (await browser.storage.session?.get(DRAFT_KEY))?.[
      DRAFT_KEY
    ];
    if (!value || typeof value !== "object") return;
    const draft = value as Partial<SidePanelDraft>;
    if (
      typeof draft.source !== "string" ||
      typeof draft.output !== "string" ||
      typeof draft.resultSource !== "string" ||
      !["translate", "explain", "polish", "summarize"].includes(
        draft.tool ?? "",
      )
    )
      return;
    if (draft.image !== undefined) {
      assertAssistantImage(draft.image);
      if (typeof draft.image.name !== "string") return;
    }
    if (
      draft.imageOriginal !== undefined &&
      typeof draft.imageOriginal !== "string"
    )
      return;
    if (!isReadingResult(draft.reading) && draft.reading != null)
      delete draft.reading;
    if (draft.progress && !validProgress(draft as SidePanelDraft))
      delete draft.progress;
    return draft as SidePanelDraft;
  } catch {
    return;
  }
}
export async function saveDraft(draft: SidePanelDraft): Promise<void> {
  try {
    await browser.storage.session?.set({ [DRAFT_KEY]: draft });
  } catch {
    /* Draft storage must not prevent translation. */
  }
}
