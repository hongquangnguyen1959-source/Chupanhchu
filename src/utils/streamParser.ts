import { ContentBlock, makeId } from "../types/document";
import { lowercaseDiaChi, normalizeTable } from "./tableLayout";

function stripFence(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith("```")) {
    return trimmed
      .replace(/^```(?:markdown|md|text)?\s*/i, "")
      .replace(/\s*```$/, "")
      .trim();
  }
  return trimmed;
}

/**
 * Fixes stray uppercase Vietnamese OCR glitches inside words (e.g. "tỴ" -> "tỵ", "TỴ" -> "Tỵ")
 * while keeping real all-caps headings (e.g. "NHÀ HƯỚNG BẮC") and single-letter codes intact.
 */
export function fixStrayMidWordCaps(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return text;

  const letters = trimmed.match(/[A-Za-zÀ-ỹ]/g) ?? [];
  const upperLetters = letters.filter(
    (ch) => ch === ch.toLocaleUpperCase("vi-VN") && ch !== ch.toLocaleLowerCase("vi-VN")
  );
  const isAllCapsHeading = letters.length >= 4 && upperLetters.length / letters.length >= 0.85;
  if (isAllCapsHeading) return text;

  return text
    .replace(/([a-zà-ỹ])([A-ZÀ-Ỹ]+)/g, (_, prev: string, caps: string) =>
      `${prev}${caps.toLocaleLowerCase("vi-VN")}`
    )
    .replace(/(^|[\s([,])TỴ(?=$|[\s).,;:!?\]])/g, "$1Tỵ");
}

function cleanOcrCell(raw: string): string {
  let s = raw.trim();
  if (s.startsWith("`") && s.endsWith("`") && s.length >= 2) {
    s = s.slice(1, -1).trim();
  }
  if (s.startsWith("$") && s.endsWith("$") && s.length >= 2) {
    s = s
      .slice(1, -1)
      .replace(/\\Sigma/g, "Σ")
      .replace(/\\sum/g, "Σ")
      .replace(/\\times/g, "×")
      .replace(/\\pm/g, "±")
      .trim();
  }
  return lowercaseDiaChi(fixStrayMidWordCaps(s));
}

function parseTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return trimmed.split("|").map(cleanOcrCell);
}

function isSeparatorRow(cells: string[]): boolean {
  return cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c.trim()));
}

/**
 * Capitalizes the first Unicode letter of a line if it starts with lowercase,
 * preserving numbers, symbols, acronyms, and internal capitalization.
 */
export function capitalizeLineStart(text: string): string {
  const fixed = fixStrayMidWordCaps(text);
  const match = fixed.match(/^([^a-zA-ZÀ-ỹ]*)([a-zà-ỹ])(.*)$/s);
  if (!match) return fixed;
  const [, prefix, firstLetter, rest] = match;
  return `${prefix}${firstLetter.toLocaleUpperCase("vi-VN")}${rest}`;
}

const DANGLING_VI_END_RE =
  /(?:,|[-–—]|(?:\b(?:hoặc|và|hay|là|của|cho|với|ở|tại|trên|dưới|trong|đến|để|có|mà|thì|nên|khi|vì|do|như|cùng|còn|đã|đang|sẽ|về|vào|ra|lên|xuống|một|các|những|theo|từ|bởi|nếu|tuy|dù|nhưng|nữa|rồi|chỉ|vẫn|được|bị|phải|sao|thế|vậy)))$/i;

/**
 * Joins mid-sentence line wraps caused by paper width into continuous sentences,
 * keeping intentional new lines intact and capitalizing the first letter of each line.
 */
export function reflowParagraphLines(raw: string): string {
  const lines = raw
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean);

  if (lines.length === 0) return "";

  const joined: string[] = [];
  for (const line of lines) {
    if (joined.length === 0) {
      joined.push(line);
      continue;
    }

    const prev = joined[joined.length - 1];
    const prevEndsSentence = /[.!?:;…]$/.test(prev);
    const currStartsLower = /^[a-zà-ỹ]/.test(line);
    const prevDangling = DANGLING_VI_END_RE.test(prev);

    if (!prevEndsSentence && (currStartsLower || prevDangling || prev.length >= 26)) {
      joined[joined.length - 1] = `${prev} ${line}`.replace(/\s+/g, " ");
    } else {
      joined.push(line);
    }
  }

  return joined.map((line) => capitalizeLineStart(line)).join("\n");
}

/**
 * Applies paragraph reflow and start-of-line capitalization across document blocks.
 */
export function polishBlocksTextLocally(blocks: ContentBlock[]): ContentBlock[] {
  return blocks.map((b) => {
    if (b.type === "table") {
      return b.rows
        ? {
            ...b,
            rows: b.rows.map((r) =>
              r.map((cell) => lowercaseDiaChi(fixStrayMidWordCaps(cell)))
            ),
          }
        : b;
    }
    if (b.type === "paragraph" || b.type === "quote") {
      return { ...b, text: reflowParagraphLines(b.text) };
    }
    return { ...b, text: capitalizeLineStart(b.text.trim()) };
  });
}

/**
 * Converts lightweight OCR-streamed Markdown text into structured editable ContentBlocks.
 */
export function parseStreamedTextToBlocks(rawText: string): {
  title: string;
  blocks: ContentBlock[];
} {
  const cleaned = stripFence(rawText).replace(/\r\n/g, "\n");
  if (!cleaned) return { title: "", blocks: [] };

  const lines = cleaned.split("\n");
  let title = "";
  const blocks: ContentBlock[] = [];
  let paragraphBuffer: string[] = [];
  let tableRowsBuffer: string[][] = [];

  const flushParagraph = () => {
    if (paragraphBuffer.length > 0) {
      const text = reflowParagraphLines(paragraphBuffer.join("\n"));
      if (text) {
        blocks.push({ id: makeId("blk"), type: "paragraph", text });
      }
      paragraphBuffer = [];
    }
  };

  const flushTable = () => {
    if (tableRowsBuffer.length > 0) {
      const normalized = normalizeTable(tableRowsBuffer);
      if (normalized.rows.length > 0) {
        blocks.push({
          id: makeId("blk"),
          type: "table",
          text: "",
          rows: normalized.rows,
          hasHeader: normalized.hasHeader,
        });
      }
      tableRowsBuffer = [];
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();

    if (!line) {
      flushParagraph();
      flushTable();
      continue;
    }

    // Table row: | a | b |
    if (line.startsWith("|") && line.endsWith("|") && line.indexOf("|", 1) !== -1) {
      flushParagraph();
      const cells = parseTableRow(line);
      if (!isSeparatorRow(cells)) {
        tableRowsBuffer.push(cells);
      }
      continue;
    }

    flushTable();

    // Main title heading (# ...)
    const h1Match = line.match(/^#\s+(.+)$/);
    if (h1Match) {
      flushParagraph();
      const text = capitalizeLineStart(h1Match[1].trim());
      if (!title && blocks.length === 0) {
        title = text;
      } else {
        blocks.push({ id: makeId("blk"), type: "heading", text });
      }
      continue;
    }

    // Subheading (## ... or ### ...)
    const h2Match = line.match(/^#{2,4}\s+(.+)$/);
    if (h2Match) {
      flushParagraph();
      blocks.push({
        id: makeId("blk"),
        type: "subheading",
        text: capitalizeLineStart(h2Match[1].trim()),
      });
      continue;
    }

    // List item (- ... or * ... or • ...)
    const listMatch = line.match(/^(?:[-*•])\s+(.+)$/);
    if (listMatch) {
      flushParagraph();
      blocks.push({
        id: makeId("blk"),
        type: "list_item",
        text: capitalizeLineStart(listMatch[1].trim()),
      });
      continue;
    }

    // Quote (> ...)
    const quoteMatch = line.match(/^>\s*(.+)$/);
    if (quoteMatch) {
      flushParagraph();
      blocks.push({
        id: makeId("blk"),
        type: "quote",
        text: reflowParagraphLines(quoteMatch[1].trim()),
      });
      continue;
    }

    paragraphBuffer.push(line);
  }

  flushParagraph();
  flushTable();

  return { title, blocks };
}
