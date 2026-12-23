export type BlockType =
  | "heading"
  | "subheading"
  | "paragraph"
  | "list_item"
  | "quote"
  | "table";

export interface ContentBlock {
  id: string;
  type: BlockType;
  text: string;
  rows?: string[][];
  hasHeader?: boolean;
}

export interface UncertainWord {
  word: string;
  suggestion: string;
}

export type PageStatus = "pending" | "processing" | "done" | "error";

export interface PageItem {
  id: string;
  fileName: string;
  originalDataUrl: string;
  thumbnailDataUrl: string;
  mimeType: string;
  rotation: number; // 0, 90, 180, 270
  highContrast: boolean;
  status: PageStatus;
  errorMessage?: string;
  title: string;
  detectedLanguage: string;
  blocks: ContentBlock[];
  uncertainWords: UncertainWord[];
}

export type PdfFontFamily = "sans" | "serif" | "mono";
export type PdfPageSize = "A4" | "LETTER";
export type PdfMarginPreset = "narrow" | "normal" | "wide";
export type PdfLayoutStyle = "original" | "word";

export interface PdfOptions {
  fileName: string;
  layoutStyle: PdfLayoutStyle;
  fontFamily: PdfFontFamily;
  fontSize: 10 | 11 | 12 | 14;
  pageSize: PdfPageSize;
  margins: PdfMarginPreset;
  lineHeight: 1.4 | 1.55 | 1.75;
  showPageNumbers: boolean;
  showHeaderTitle: boolean;
  includeOriginalImages: boolean;
}

export interface SavedDocument {
  id: string;
  name: string;
  updatedAt: string;
  pageCount: number;
  wordCount: number;
  previewText: string;
  thumbnailDataUrl?: string;
  pages: Array<{
    id: string;
    fileName: string;
    title: string;
    detectedLanguage: string;
    blocks: ContentBlock[];
    uncertainWords: UncertainWord[];
    thumbnailDataUrl: string;
  }>;
}

export type WorkspaceTab = "convert" | "preview" | "history";

export function makeId(prefix = "id"): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}_${Date.now().toString(36)}`;
}

export function countWordsInPage(page: Pick<PageItem, "title" | "blocks">): number {
  const parts: string[] = [];
  if (page.title.trim()) parts.push(page.title.trim());
  for (const b of page.blocks) {
    if (b.text.trim()) parts.push(b.text.trim());
    if (b.rows) {
      for (const row of b.rows) {
        parts.push(...row.filter((c) => c.trim().length > 0));
      }
    }
  }
  const joined = parts.join(" ").trim();
  return joined ? joined.split(/\s+/).length : 0;
}

export function blocksToPlainText(title: string, blocks: ContentBlock[]): string {
  const lines: string[] = [];
  if (title.trim()) {
    lines.push(title.trim());
    lines.push("");
  }
  for (const b of blocks) {
    if (b.type === "table" && b.rows && b.rows.length > 0) {
      for (const row of b.rows) {
        lines.push(row.join(" | "));
      }
      lines.push("");
    } else if (b.type === "list_item") {
      lines.push(`• ${b.text}`);
    } else if (b.type === "quote") {
      lines.push(`"${b.text}"`);
    } else {
      lines.push(b.text);
      if (b.type === "heading" || b.type === "subheading" || b.type === "paragraph") {
        lines.push("");
      }
    }
  }
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}
