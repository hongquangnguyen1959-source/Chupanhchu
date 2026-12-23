export interface HaoInfo {
  kind: "yang" | "yin";
  moving?: "o" | "x";
}

export interface ParsedHaoCell {
  label: string;
  hao: HaoInfo;
}

export interface ParsedOuterCell {
  trigram?: Array<"yang" | "yin">; // 3 bars top-to-bottom
  hao?: HaoInfo;
  label: string;
}

const TRIGRAM_MAP: Record<string, Array<"yang" | "yin">> = {
  "☰": ["yang", "yang", "yang"], // Càn
  "☱": ["yin", "yang", "yang"],  // Đoài
  "☲": ["yang", "yin", "yang"],  // Ly
  "☳": ["yin", "yin", "yang"],   // Chấn
  "☴": ["yang", "yang", "yin"],  // Tốn
  "☵": ["yin", "yang", "yin"],   // Khảm
  "☶": ["yang", "yin", "yin"],   // Cấn
  "☷": ["yin", "yin", "yin"],    // Khôn
};

const DIA_CHI_REGEX =
  /(?<=^|[^\p{L}])(tý|tí|sửu|dần|mão|thìn|tỵ|tị|ngọ|mùi|thân|dậu|tuất|hợi)(?=$|[^\p{L}])/giu;

/**
 * Lowercases all 12 Vietnamese Địa Chi names (tý/tí, sửu, dần, mão, thìn, tỵ/tị,
 * ngọ, mùi, thân, dậu, tuất, hợi) while keeping surrounding codes like (K), P, H, Q intact.
 */
export function lowercaseDiaChi(text: string): string {
  if (!text) return text;
  return text.replace(DIA_CHI_REGEX, (match) => match.toLocaleLowerCase("vi-VN"));
}

/**
 * Parses a Unicode Bát Quái trigram (☰..☷) with optional adjacent label text.
 */
export function parseTrigramSymbol(raw: string): { trigram: Array<"yang" | "yin">; label: string } | null {
  let trimmed = raw.trim();
  if (trimmed.startsWith("`") && trimmed.endsWith("`") && trimmed.length >= 2) {
    trimmed = trimmed.slice(1, -1).trim();
  }
  if (!trimmed) return null;
  const match = trimmed.match(/^(.*?)([☰☱☲☳☴☵☶☷])(.*)$/);
  if (!match) return null;
  const trigram = TRIGRAM_MAP[match[2]];
  if (!trigram) return null;
  const label = `${match[1].trim()} ${match[3].trim()}`.trim();
  return { trigram, label };
}

/**
 * Parses a cell in an outer-left column (to the left of a main 6-hào column)
 * that may contain a họ quẻ trigram, a lone hào bar, or a hào bar paired with text.
 */
export function parseOuterHaoOrTrigram(raw: string): ParsedOuterCell | null {
  const trigram = parseTrigramSymbol(raw);
  if (trigram) return trigram;

  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Allow pure hào bar OR hào paired with non-numeric annotation (avoiding bullets like "- 5")
  const withLabel = parseHaoWithLabel(trimmed);
  if (!withLabel) return null;
  if (!withLabel.label) return { hao: withLabel.hao, label: "" };
  // Guard against plain bulleted sentences (short Lục Hào annotations stay concise)
  if (withLabel.label.length <= 24) {
    return { hao: withLabel.hao, label: withLabel.label };
  }
  return null;
}

export interface PalaceTrigram {
  symbol: string;
  name: string;
  /** 3 bars ordered TOP-to-BOTTOM for visual rendering */
  bars: Array<"yang" | "yin">;
}

const PALACE_DEFS: Array<{
  symbol: string;
  name: string;
  bottomToTop: [number, number, number];
}> = [
  { symbol: "☰", name: "Càn", bottomToTop: [1, 1, 1] },
  { symbol: "☱", name: "Đoài", bottomToTop: [1, 1, 0] },
  { symbol: "☲", name: "Ly", bottomToTop: [1, 0, 1] },
  { symbol: "☳", name: "Chấn", bottomToTop: [1, 0, 0] },
  { symbol: "☴", name: "Tốn", bottomToTop: [0, 1, 1] },
  { symbol: "☵", name: "Khảm", bottomToTop: [0, 1, 0] },
  { symbol: "☶", name: "Cấn", bottomToTop: [0, 0, 1] },
  { symbol: "☷", name: "Khôn", bottomToTop: [0, 0, 0] },
];

const HEXAGRAM_TO_PALACE: Map<string, PalaceTrigram> = (() => {
  const map = new Map<string, PalaceTrigram>();
  for (const p of PALACE_DEFS) {
    const trigram: PalaceTrigram = {
      symbol: p.symbol,
      name: p.name,
      bars: [
        p.bottomToTop[2] ? "yang" : "yin",
        p.bottomToTop[1] ? "yang" : "yin",
        p.bottomToTop[0] ? "yang" : "yin",
      ],
    };
    // Build the 8 hexagrams of this palace (bottom-to-top, indices 0..5)
    const seq: number[] = [...p.bottomToTop, ...p.bottomToTop];
    map.set(seq.join(""), trigram);
    // Hào 1..5 flips
    for (let i = 0; i < 5; i++) {
      seq[i] = seq[i] ^ 1;
      map.set(seq.join(""), trigram);
    }
    // Du hồn (flip hào 4 / index 3 back)
    seq[3] = seq[3] ^ 1;
    map.set(seq.join(""), trigram);
    // Quy hồn (restore lower trigram indices 0..2 to palace trigram)
    seq[0] = p.bottomToTop[0];
    seq[1] = p.bottomToTop[1];
    seq[2] = p.bottomToTop[2];
    map.set(seq.join(""), trigram);
  }
  return map;
})();

/**
 * Given 6 hào bars ordered TOP-to-BOTTOM (row 1 = hào 6, row 6 = hào 1),
 * deterministically returns the exact Bát Cung họ quẻ 3-hào trigram.
 */
export function getHexagramPalace(barsTopToBottom: Array<"yang" | "yin">): PalaceTrigram | null {
  if (barsTopToBottom.length !== 6) return null;
  const bottomToTopKey = [...barsTopToBottom]
    .reverse()
    .map((k) => (k === "yang" ? "1" : "0"))
    .join("");
  return HEXAGRAM_TO_PALACE.get(bottomToTopKey) ?? null;
}

const CANONICAL_CHI_MAP: Record<string, string> = {
  "tí": "tý",
  "tị": "tỵ",
};

function canonicalizeChi(chi: string): string {
  const lower = chi.toLocaleLowerCase("vi-VN");
  return CANONICAL_CHI_MAP[lower] ?? lower;
}

/**
 * Exact Lục Hào Nạp Giáp Địa Chi for each Bát Thuần palace,
 * ordered TOP-to-BOTTOM (index 0 = hào 6, index 5 = hào 1).
 */
const PALACE_NAP_GIAP_TTB: Record<string, [string, string, string, string, string, string]> = {
  "☰": ["tuất", "thân", "ngọ", "thìn", "dần", "tý"],   // Càn
  "☱": ["mùi", "dậu", "hợi", "sửu", "mão", "tỵ"],     // Đoài
  "☲": ["tỵ", "mùi", "dậu", "hợi", "sửu", "mão"],     // Ly
  "☳": ["tuất", "thân", "ngọ", "thìn", "dần", "tý"],   // Chấn
  "☴": ["mão", "tỵ", "mùi", "dậu", "hợi", "sửu"],     // Tốn
  "☵": ["tý", "tuất", "thân", "ngọ", "thìn", "dần"],   // Khảm
  "☶": ["dần", "tý", "tuất", "thân", "ngọ", "thìn"],   // Cấn
  "☷": ["dậu", "hợi", "sửu", "mão", "tỵ", "mùi"],     // Khôn
};

const TRIGRAM_UPPER_TTB: Array<{ bars: ["yang" | "yin", "yang" | "yin", "yang" | "yin"]; chi: [string, string, string] }> = [
  { bars: ["yang", "yang", "yang"], chi: ["tuất", "thân", "ngọ"] }, // Càn
  { bars: ["yin", "yang", "yang"], chi: ["mùi", "dậu", "hợi"] },    // Đoài
  { bars: ["yang", "yin", "yang"], chi: ["tỵ", "mùi", "dậu"] },     // Ly
  { bars: ["yin", "yin", "yang"], chi: ["tuất", "thân", "ngọ"] },   // Chấn
  { bars: ["yang", "yang", "yin"], chi: ["mão", "tỵ", "mùi"] },     // Tốn
  { bars: ["yin", "yang", "yin"], chi: ["tý", "tuất", "thân"] },    // Khảm
  { bars: ["yang", "yin", "yin"], chi: ["dần", "tý", "tuất"] },     // Cấn
  { bars: ["yin", "yin", "yin"], chi: ["dậu", "hợi", "sửu"] },      // Khôn
];

const TRIGRAM_LOWER_TTB: Array<{ bars: ["yang" | "yin", "yang" | "yin", "yang" | "yin"]; chi: [string, string, string] }> = [
  { bars: ["yang", "yang", "yang"], chi: ["thìn", "dần", "tý"] },  // Càn
  { bars: ["yin", "yang", "yang"], chi: ["sửu", "mão", "tỵ"] },    // Đoài
  { bars: ["yang", "yin", "yang"], chi: ["hợi", "sửu", "mão"] },   // Ly
  { bars: ["yin", "yin", "yang"], chi: ["thìn", "dần", "tý"] },    // Chấn
  { bars: ["yang", "yang", "yin"], chi: ["dậu", "hợi", "sửu"] },   // Tốn
  { bars: ["yin", "yang", "yin"], chi: ["ngọ", "thìn", "dần"] },   // Khảm
  { bars: ["yang", "yin", "yin"], chi: ["thân", "ngọ", "thìn"] },  // Cấn
  { bars: ["yin", "yin", "yin"], chi: ["mão", "tỵ", "mùi"] },      // Khôn
];

/**
 * Extracts the canonical lowercase Địa Chi when a cell mentions exactly one unique branch.
 * Returns null if no Địa Chi is present or if multiple distinct branches appear (e.g. prose).
 */
export function extractSingleDiaChi(cell: string): string | null {
  if (!cell) return null;
  const matches = cell.match(DIA_CHI_REGEX);
  if (!matches || matches.length === 0) return null;
  const unique = new Set(matches.map(canonicalizeChi));
  if (unique.size !== 1) return null;
  return unique.values().next().value ?? null;
}

/**
 * Cross-checks the 6 hào bars against the adjacent right-hand Bản Quái Địa Chi column.
 * When all 6 right-column cells form a valid Nạp Giáp hexagram and differ from OCR bars
 * by 1–2 flipped strokes (e.g. hào 4 `- -` misread as `—`), returns the reconciled bars.
 */
function resolveHexagramByRightChi(
  rows: string[][],
  win: { startRow: number; bars: Array<"yang" | "yin"> },
  haoColIdx: number
): Array<"yang" | "yin"> | null {
  const chiColIdx = haoColIdx + 1;
  const colLen = rows[win.startRow]?.length ?? 0;
  if (chiColIdx >= colLen) return null;

  const rightChi: string[] = [];
  for (let i = 0; i < 6; i++) {
    const c = extractSingleDiaChi(rows[win.startRow + i]?.[chiColIdx] ?? "");
    if (!c) return null;
    rightChi.push(c);
  }

  const upperKey = rightChi.slice(0, 3).join(",");
  const lowerKey = rightChi.slice(3, 6).join(",");
  const upperMatches = TRIGRAM_UPPER_TTB.filter((t) => t.chi.join(",") === upperKey);
  const lowerMatches = TRIGRAM_LOWER_TTB.filter((t) => t.chi.join(",") === lowerKey);
  if (upperMatches.length === 0 || lowerMatches.length === 0) return null;

  let bestBars: Array<"yang" | "yin"> | null = null;
  let bestDiff = Infinity;
  for (const u of upperMatches) {
    for (const l of lowerMatches) {
      const candidate: Array<"yang" | "yin"> = [...u.bars, ...l.bars];
      let diff = 0;
      for (let i = 0; i < 6; i++) {
        if (candidate[i] !== win.bars[i]) diff++;
      }
      if (diff < bestDiff) {
        bestDiff = diff;
        bestBars = candidate;
      }
    }
  }

  if (!bestBars || bestDiff === 0 || bestDiff > 2) return null;
  return bestBars;
}

/**
 * Snaps left-margin Phục Thần Địa Chi notes inside a 6-hào window to their exact
 * Nạp Giáp hào row for the hexagram's Bát Cung palace. Never overwrites or drops cells.
 */
function snapPhucThanRows(
  rows: string[][],
  winStartRow: number,
  haoColIdx: number,
  palaceSymbol: string,
  dedicatedTrigramCol: number
): string[][] {
  const napGiap = PALACE_NAP_GIAP_TTB[palaceSymbol];
  if (!napGiap || haoColIdx <= 0) return rows;

  const out = rows.map((r) => [...r]);

  for (let c = 0; c < haoColIdx; c++) {
    if (c === dedicatedTrigramCol) continue;

    const locked: Array<string | null> = Array(6).fill(null);
    const toPlace: Array<{ origOffset: number; targetOffset: number; text: string }> = [];
    let hasMisplaced = false;

    for (let offset = 0; offset < 6; offset++) {
      const val = (out[winStartRow + offset]?.[c] ?? "").trim();
      if (!val) continue;
      const chi = extractSingleDiaChi(val);
      const targetOffset = chi ? napGiap.indexOf(chi) : -1;
      if (targetOffset !== -1) {
        if (targetOffset !== offset) hasMisplaced = true;
        toPlace.push({ origOffset: offset, targetOffset, text: val });
      } else {
        locked[offset] = val;
      }
    }

    if (!hasMisplaced) continue;

    // Pass 1: place each Địa Chi at its exact Nạp Giáp row if unoccupied
    const deferred: Array<{ origOffset: number; text: string }> = [];
    for (const item of toPlace) {
      if (locked[item.targetOffset] === null) {
        locked[item.targetOffset] = item.text;
      } else {
        deferred.push({ origOffset: item.origOffset, text: item.text });
      }
    }

    // Pass 2: if a collision occurred, keep deferred note in its original slot or nearest empty slot
    for (const item of deferred) {
      if (locked[item.origOffset] === null) {
        locked[item.origOffset] = item.text;
      } else {
        const emptyIdx = locked.findIndex((x) => x === null);
        if (emptyIdx !== -1) {
          locked[emptyIdx] = item.text;
        } else {
          locked[item.origOffset] = `${locked[item.origOffset]} ${item.text}`;
        }
      }
    }

    for (let offset = 0; offset < 6; offset++) {
      out[winStartRow + offset][c] = locked[offset] ?? "";
    }
  }

  return out;
}

export interface PalacePlacement {
  palace: PalaceTrigram;
  /** Row index where the 2-row merged trigram cell begins (always middle 2 rows of 6 hào: startRow + 2). */
  spanStartRow: number;
  /** Always 2 rows (rows 3 and 4 of the 6-hào hexagram). */
  rowCount: number;
  /** First data row index (0 when no header, 1 when header exists). */
  dataStartRow: number;
  /**
   * "merge-col": reuse an existing outer-left column that only holds the trigram cell.
   * "prepend-col": insert a new far-left column spanning rows 3 & 4.
   */
  mode: "merge-col" | "prepend-col";
  /** Column index reused when mode === "merge-col". */
  sourceColIdx?: number;
}

const TRIGRAM_NAMES: Record<string, string> = {
  "☰": "Càn",
  "☱": "Đoài",
  "☲": "Ly",
  "☳": "Chấn",
  "☴": "Tốn",
  "☵": "Khảm",
  "☶": "Cấn",
  "☷": "Khôn",
};

/**
 * Finds the first contiguous 6-row block of hào bars inside a table column.
 * Handles exact 6-row tables as well as tables with extra header or note rows.
 */
function findSixHaoWindow(
  rows: string[][],
  dataStartRow: number,
  haoColIdx: number
): { startRow: number; bars: Array<"yang" | "yin"> } | null {
  if (haoColIdx < 0 || rows.length - dataStartRow < 6) return null;
  for (let start = dataStartRow; start <= rows.length - 6; start++) {
    const bars: Array<"yang" | "yin"> = [];
    let ok = true;
    for (let r = start; r < start + 6; r++) {
      const parsed = parseHaoWithLabel(rows[r][haoColIdx] ?? "");
      if (!parsed) {
        ok = false;
        break;
      }
      bars.push(parsed.hao.kind);
    }
    if (ok && bars.length === 6) {
      return { startRow: start, bars };
    }
  }
  return null;
}

/**
 * Resolves the small outer-left họ quẻ 3-hào trigram placement for a table containing
 * a contiguous 6-hào hexagram, always on the far left (col 0) and centered across
 * the middle 2 rows (rows 3 & 4 of the 6 hào).
 */
export function getTablePalacePlacement(
  rows: string[][],
  hasHeader: boolean,
  haoColIdx: number
): PalacePlacement | null {
  if (haoColIdx < 0 || rows.length === 0) return null;
  const dataStartRow = hasHeader ? 1 : 0;
  const win = findSixHaoWindow(rows, dataStartRow, haoColIdx);
  if (!win) return null;

  // 1. Check if column 0 already holds ONLY an explicit trigram symbol (☰..☷) OR 1-3 stray hào bars
  //    (when OCR mistakenly drew the small 3-hào trigram across rows 3 & 4 as bare `—` / `- -` strokes).
  //    Always prefer the deterministic Bát Cung palace derived from the 6 hào bars (reconciled
  //    with the adjacent right-hand Địa Chi column if OCR flipped 1-2 strokes).
  const effectiveBars = resolveHexagramByRightChi(rows, win, haoColIdx) ?? win.bars;
  const exactPalace = getHexagramPalace(effectiveBars);
  if (haoColIdx > 0) {
    let foundPalace: PalaceTrigram | null = null;
    let strayBarCount = 0;
    let otherNonEmpty = false;
    for (let r = dataStartRow; r < rows.length; r++) {
      const cell = (rows[r][0] ?? "").trim();
      if (!cell) continue;
      const parsed = parseTrigramSymbol(cell);
      if (parsed && !parsed.label && !foundPalace) {
        const symbol =
          Object.entries(TRIGRAM_MAP).find(
            ([, bars]) => bars.join(",") === parsed.trigram.join(",")
          )?.[0] ?? "☷";
        foundPalace = {
          symbol,
          name: TRIGRAM_NAMES[symbol] ?? "",
          bars: parsed.trigram,
        };
      } else {
        const pureHao = parsePureHao(cell);
        if (pureHao && !pureHao.moving) {
          strayBarCount++;
        } else {
          otherNonEmpty = true;
        }
      }
    }
    const isDedicatedTrigramOrStrayBars =
      (foundPalace || (strayBarCount >= 1 && strayBarCount <= 3)) && !otherNonEmpty;
    if (isDedicatedTrigramOrStrayBars && exactPalace) {
      return {
        palace: exactPalace,
        spanStartRow: win.startRow + 2,
        rowCount: 2,
        dataStartRow,
        mode: "merge-col",
        sourceColIdx: 0,
      };
    }
    if (foundPalace && !otherNonEmpty) {
      return {
        palace: foundPalace,
        spanStartRow: win.startRow + 2,
        rowCount: 2,
        dataStartRow,
        mode: "merge-col",
        sourceColIdx: 0,
      };
    }

    // 2. If another outer-left column (0 < c < haoColIdx) holds an explicit trigram,
    //    prepend a clean far-left column 0 so it never floats between notes and hào bars.
    for (let c = 0; c < haoColIdx; c++) {
      for (let r = win.startRow; r < win.startRow + 6; r++) {
        const parsed = parseTrigramSymbol((rows[r][c] ?? "").trim());
        if (parsed) {
          const symbol =
            Object.entries(TRIGRAM_MAP).find(
              ([, bars]) => bars.join(",") === parsed.trigram.join(",")
            )?.[0] ?? "☷";
          return {
            palace: exactPalace ?? {
              symbol,
              name: TRIGRAM_NAMES[symbol] ?? "",
              bars: parsed.trigram,
            },
            spanStartRow: win.startRow + 2,
            rowCount: 2,
            dataStartRow,
            mode: "prepend-col",
            sourceColIdx: c,
          };
        }
      }
    }
  }

  // 3. Otherwise deterministically derive the Bát Cung họ quẻ from the 6 hào bars
  if (!exactPalace) return null;

  return {
    palace: exactPalace,
    spanStartRow: win.startRow + 2,
    rowCount: 2,
    dataStartRow,
    mode: "prepend-col",
  };
}

export interface NormalizedTable {
  rows: string[][];
  colCount: number;
  hasHeader: boolean;
  /** Relative weight for each column (used for proportional PDF/HTML sizing). */
  weights: number[];
  /** Suggested text alignment per column. */
  alignments: Array<"left" | "center" | "right">;
  /** Column indexes that represent I Ching (Kinh Dịch) hào bars. */
  haoColumns: boolean[];
  /** Column indexes that hold left-side annotations split out from a hào column. */
  haoLabelColumns: boolean[];
  /** Optional 2-row centered placement for the small 3-hào họ quẻ trigram on the far left. */
  palacePlacement?: PalacePlacement | null;
}

/**
 * Parses a single cell that may contain a hào symbol alone OR a hào symbol
 * combined with text annotation (e.g. "– (K) Hợi", "- - Kỷ Hợi", "(K) Hợi —").
 */
export function parseHaoWithLabel(raw: string): ParsedHaoCell | null {
  let trimmed = raw.trim();
  if (trimmed.startsWith("`") && trimmed.endsWith("`") && trimmed.length >= 2) {
    trimmed = trimmed.slice(1, -1).trim();
  }
  if (!trimmed) return null;

  // 1. First try pure hào (with optional moving-line marker o / ○ / x / ×)
  const pure = parsePureHao(trimmed);
  if (pure) return { label: "", hao: pure };

  // 2. Leading hào followed by annotation text: e.g. "– (K) Hợi", "- - Kỷ Hợi", "— o (K)"
  const leadingMatch = trimmed.match(
    /^(⚊|⚋|━|▬|╍|┄|[-–—_]{1,4}\s+[-–—_]{1,4}|--|---|–-|–—|—-|—–|––|——|—|–|-|__|___|____)(?:\s+([oO○◯]|x|X|×)(?=\s|$))?\s+(.+)$/
  );
  if (leadingMatch) {
    const haoPart = leadingMatch[1] + (leadingMatch[2] ? ` ${leadingMatch[2]}` : "");
    const hao = parsePureHao(haoPart);
    const label = leadingMatch[3].trim();
    if (hao && label) {
      return { label, hao };
    }
  }

  // 3. Annotation text followed by trailing hào: e.g. "(K) Hợi —", "Kỷ Hợi - -", "Thế –"
  const trailingMatch = trimmed.match(
    /^(.+?)\s+(⚊|⚋|━|▬|╍|┄|[-–—_]{1,4}\s+[-–—_]{1,4}|--|---|–-|–—|—-|—–|––|——|—|–|-|__|___|____)(?:\s+([oO○◯]|x|X|×))?$/
  );
  if (trailingMatch) {
    const label = trailingMatch[1].trim();
    const haoPart = trailingMatch[2] + (trailingMatch[3] ? ` ${trailingMatch[3]}` : "");
    const hao = parsePureHao(haoPart);
    if (hao && label) {
      return { label, hao };
    }
  }

  return null;
}

function parsePureHao(trimmed: string): HaoInfo | null {
  if (!trimmed) return null;

  let core = trimmed;
  let moving: "o" | "x" | undefined;

  const movingMatch = trimmed.match(/^(.+?)\s*([oO○◯]|x|X|×)$/);
  if (movingMatch) {
    const candidate = movingMatch[1].trim();
    const mark = movingMatch[2];
    if (candidate) {
      core = candidate;
      moving = /[oO○◯]/.test(mark) ? "o" : "x";
    }
  }

  if (core === "⚊" || core === "━" || core === "▬") {
    return moving ? { kind: "yang", moving } : { kind: "yang" };
  }
  if (core === "⚋" || core === "╍" || core === "┄") {
    return moving ? { kind: "yin", moving } : { kind: "yin" };
  }

  if (/^[-–—_]{1,4}\s+[-–—_]{1,4}$/.test(core)) {
    return moving ? { kind: "yin", moving } : { kind: "yin" };
  }
  if (/^(?:--|---|–-|–—|—-|—–|––|——)$/.test(core)) {
    return moving ? { kind: "yin", moving } : { kind: "yin" };
  }

  if (/^(?:—|–|-|__|___|____|———|–––)$/.test(core)) {
    return moving ? { kind: "yang", moving } : { kind: "yang" };
  }

  return null;
}

/**
 * Parses a pure hào symbol (returns null if text annotation is still mixed in).
 */
export function parseHaoSymbol(raw: string): HaoInfo | null {
  return parsePureHao(raw.trim());
}

/**
 * Returns the canonical text representation when toggling a hào cell (preserving any label).
 */
export function toggleHaoText(raw: string): string {
  const withLabel = parseHaoWithLabel(raw);
  if (!withLabel) return "—";
  const suffix =
    withLabel.hao.moving === "o" ? " o" : withLabel.hao.moving === "x" ? " x" : "";
  const flipped = withLabel.hao.kind === "yang" ? `- -${suffix}` : `—${suffix}`;
  return withLabel.label ? `${withLabel.label} ${flipped}` : flipped;
}

function isSymbolOrCode(val: string): boolean {
  const s = val.trim();
  if (!s) return true;
  if (parseHaoWithLabel(s)) return true;
  if (/^[-–—_=+()[\]Σ∑0-9.,:/*\s]+$/.test(s)) return true;
  if (s.length <= 2) return true;
  return false;
}

function detectHeaderRow(rows: string[][]): boolean {
  if (rows.length < 2) return false;
  const first = rows[0];
  const nonEmpty = first.filter((c) => c.trim().length > 0);
  if (nonEmpty.length === 0) return false;

  if (nonEmpty.some((c) => Boolean(parseHaoWithLabel(c)) || c.includes("="))) {
    return false;
  }

  const symbolCount = nonEmpty.filter((c) => isSymbolOrCode(c)).length;
  if (symbolCount / nonEmpty.length >= 0.4) return false;

  return nonEmpty.length >= Math.max(2, Math.ceil(first.length * 0.6));
}

/**
 * Cleans empty rows/columns, automatically moves any inline annotation text
 * inside a hào column (e.g. "– (K) Hợi") into a dedicated LEFT label column
 * so all 6 bold hào bars stay unbroken and aligned, determines header presence,
 * and calculates balanced Word-style proportional column weights & alignments.
 */
export function normalizeTable(
  rawRows: string[][] | undefined,
  explicitHasHeader?: boolean
): NormalizedTable {
  if (!rawRows || rawRows.length === 0) {
    return {
      rows: [],
      colCount: 0,
      hasHeader: false,
      weights: [],
      alignments: [],
      haoColumns: [],
      haoLabelColumns: [],
    };
  }

  // 1. Trim cells and drop completely empty rows
  const nonEmptyRows = rawRows
    .map((row) => row.map((cell) => String(cell ?? "").trim()))
    .filter((row) => row.some((cell) => cell.length > 0));

  if (nonEmptyRows.length === 0) {
    return {
      rows: [],
      colCount: 0,
      hasHeader: false,
      weights: [],
      alignments: [],
      haoColumns: [],
      haoLabelColumns: [],
    };
  }

  // 2. Pad rows to max column count
  const maxCols = Math.max(...nonEmptyRows.map((r) => r.length), 1);
  const padded = nonEmptyRows.map((r) =>
    Array.from({ length: maxCols }, (_, i) => r[i] ?? "")
  );

  // 3. Remove columns that are completely empty across every row
  const activeColIndices: number[] = [];
  for (let c = 0; c < maxCols; c++) {
    if (padded.some((r) => r[c].length > 0)) {
      activeColIndices.push(c);
    }
  }

  let workingRows = padded.map((r) => activeColIndices.map((c) => r[c]));
  let colCount = activeColIndices.length;

  // 4. Determine whether row 0 is an actual header
  const hasHeader =
    typeof explicitHasHeader === "boolean"
      ? explicitHasHeader && workingRows.length > 0
      : detectHeaderRow(workingRows);

  const startRow = hasHeader ? 1 : 0;

  // 4b. Re-align any row where OCR missed a leading empty `| |` cell and shifted a hào+label
  //     cell (e.g. `Kỷ Hợi - -` or `- - (K) Hợi`) one column left of the main hào column.
  if (workingRows.length - startRow >= 6 && colCount >= 2) {
    let dominantHaoCol = -1;
    let dominantCount = 0;
    for (let c = 1; c < colCount; c++) {
      let count = 0;
      for (let r = startRow; r < workingRows.length; r++) {
        if (parseHaoWithLabel(workingRows[r][c])) count++;
      }
      if (count > dominantCount) {
        dominantCount = count;
        dominantHaoCol = c;
      }
    }
    if (dominantHaoCol > 0 && dominantCount >= 4 && dominantCount < 6) {
      let grewCols = false;
      workingRows = workingRows.map((row, rIdx) => {
        if (rIdx < startRow) return row;
        if (parseHaoWithLabel(row[dominantHaoCol])) return row;
        const leftCell = row[dominantHaoCol - 1] ?? "";
        const leftParsed = parseHaoWithLabel(leftCell);
        if (leftParsed && leftParsed.label) {
          if (row[colCount - 1] === "") {
            const shifted = [...row];
            for (let k = colCount - 1; k > dominantHaoCol - 1; k--) {
              shifted[k] = shifted[k - 1];
            }
            shifted[dominantHaoCol - 1] = "";
            return shifted;
          }
          grewCols = true;
          return [
            ...row.slice(0, dominantHaoCol - 1),
            "",
            ...row.slice(dominantHaoCol - 1),
          ];
        }
        return row;
      });
      if (grewCols) {
        const newMaxCols = Math.max(...workingRows.map((r) => r.length), colCount);
        workingRows = workingRows.map((r) =>
          Array.from({ length: newMaxCols }, (_, i) => r[i] ?? "")
        );
        colCount = newMaxCols;
      }
    }
  }

  // 5. Detect hào columns and automatically split any mixed label (e.g. "– (K) Hợi") to the LEFT column!
  const haoColumns: boolean[] = [];
  const haoLabelColumns: boolean[] = [];

  // Pre-compute expanded columns
  const expandedMeta: Array<{
    isHao: boolean;
    isHaoLabel: boolean;
    extractFrom: number;
    mode: "whole" | "label" | "hao";
  }> = [];

  for (let c = 0; c < colCount; c++) {
    let haoMatches = 0;
    let hasInlineLabel = false;
    for (let r = startRow; r < workingRows.length; r++) {
      const parsed = parseHaoWithLabel(workingRows[r][c]);
      if (parsed) {
        haoMatches++;
        if (parsed.label) hasInlineLabel = true;
      }
    }

    if (haoMatches >= 2 && hasInlineLabel) {
      // Insert dedicated LEFT label column right before the unbroken hào column
      expandedMeta.push({ isHao: false, isHaoLabel: true, extractFrom: c, mode: "label" });
      expandedMeta.push({ isHao: true, isHaoLabel: false, extractFrom: c, mode: "hao" });
    } else if (haoMatches >= 2) {
      expandedMeta.push({ isHao: true, isHaoLabel: false, extractFrom: c, mode: "whole" });
    } else {
      expandedMeta.push({ isHao: false, isHaoLabel: false, extractFrom: c, mode: "whole" });
    }
  }

  workingRows = workingRows.map((row, rIdx) => {
    const outRow: string[] = [];
    for (const meta of expandedMeta) {
      const rawCell = row[meta.extractFrom] ?? "";
      if (rIdx < startRow || meta.mode === "whole") {
        outRow.push(rawCell);
      } else if (meta.mode === "label") {
        const parsed = parseHaoWithLabel(rawCell);
        outRow.push(parsed ? parsed.label : "");
      } else {
        const parsed = parseHaoWithLabel(rawCell);
        if (parsed) {
          const suffix =
            parsed.hao.moving === "o" ? " o" : parsed.hao.moving === "x" ? " x" : "";
          outRow.push(parsed.hao.kind === "yang" ? `—${suffix}` : `- -${suffix}`);
        } else {
          outRow.push(rawCell);
        }
      }
    }
    return outRow;
  });

  for (const meta of expandedMeta) {
    haoColumns.push(meta.isHao);
    haoLabelColumns.push(meta.isHaoLabel);
  }
  colCount = workingRows[0]?.length ?? 0;

  // 5b. Identify the true main 6-hào column (most hào matches, preferring >= 4 matches)
  //     so stray 1-3 bar trigram strokes in column 0 are NEVER misidentified as a 6-hào column.
  let mainHaoCol = -1;
  let maxHaoCount = 0;
  for (let c = 0; c < haoColumns.length; c++) {
    if (!haoColumns[c]) continue;
    let count = 0;
    for (let r = startRow; r < workingRows.length; r++) {
      if (parseHaoWithLabel(workingRows[r][c] ?? "")) count++;
    }
    if (count > maxHaoCount) {
      maxHaoCount = count;
      mainHaoCol = c;
    }
  }
  if (mainHaoCol >= 0 && maxHaoCount >= 5) {
    for (let c = 0; c < mainHaoCol; c++) {
      if (haoColumns[c] && !haoLabelColumns[c]) {
        const nonEmptyInCol = workingRows.slice(startRow).filter((r) => (r[c] ?? "").trim().length > 0);
        const allBareHao =
          nonEmptyInCol.length > 0 &&
          nonEmptyInCol.length <= 3 &&
          nonEmptyInCol.every((r) => {
            const p = parsePureHao((r[c] ?? "").trim());
            return Boolean(p && !p.moving);
          });
        if (allBareHao) {
          haoColumns[c] = false;
        }
      }
    }
  }

  // 5c. Relocate any explicit trigram symbol (☰..☷) left of the 6-hào column into a dedicated far-left col 0
  //     so it never shares a cell with notes like "(K) Hợi" or floats between columns.
  let firstNormalizedHaoCol = haoColumns.findIndex(Boolean);
  if (firstNormalizedHaoCol > 0) {
    const win = findSixHaoWindow(workingRows, startRow, firstNormalizedHaoCol);
    if (win) {
      let extractedSymbol: string | null = null;
      let sourceCol = -1;
      let sourceColHasOtherText = false;

      for (let c = 0; c < firstNormalizedHaoCol; c++) {
        let colTrigramRow = -1;
        let colTrigramSymbol: string | null = null;
        let colHasOther = false;
        for (let r = startRow; r < workingRows.length; r++) {
          const val = (workingRows[r][c] ?? "").trim();
          if (!val) continue;
          const parsed = parseTrigramSymbol(val);
          if (parsed && !colTrigramSymbol) {
            const sym =
              Object.entries(TRIGRAM_MAP).find(
                ([, bars]) => bars.join(",") === parsed.trigram.join(",")
              )?.[0] ?? "☷";
            colTrigramSymbol = sym;
            colTrigramRow = r;
            if (parsed.label) colHasOther = true;
          } else {
            colHasOther = true;
          }
        }
        if (colTrigramSymbol && colTrigramRow !== -1) {
          extractedSymbol = colTrigramSymbol;
          sourceCol = c;
          sourceColHasOtherText = colHasOther;
          break;
        }
      }

      if (extractedSymbol && sourceCol >= 0) {
        const targetRow = win.startRow + 2;
        if (!sourceColHasOtherText) {
          // Dedicated trigram-only column: snap symbol to middle row & move col to index 0
          workingRows = workingRows.map((row, rIdx) => {
            const rest = row.filter((_, ci) => ci !== sourceCol);
            const trigramCell = rIdx === targetRow ? extractedSymbol! : "";
            return [trigramCell, ...rest];
          });
          const [haoFlag] = haoColumns.splice(sourceCol, 1);
          haoColumns.unshift(haoFlag);
          const [labelFlag] = haoLabelColumns.splice(sourceCol, 1);
          haoLabelColumns.unshift(labelFlag);
        } else {
          // Shared cell/column (e.g. "(K) Hợi" + "☷" in same col, or "☷ Khôn"):
          // strip only the trigram glyph in place and prepend a clean dedicated far-left col 0
          workingRows = workingRows.map((row, rIdx) => {
            const cleanedRow = row.map((cell, ci) => {
              if (ci !== sourceCol || rIdx < startRow) return cell;
              const parsed = parseTrigramSymbol(cell);
              return parsed ? parsed.label : cell;
            });
            const trigramCell = rIdx === targetRow ? extractedSymbol! : "";
            return [trigramCell, ...cleanedRow];
          });
          haoColumns.unshift(false);
          haoLabelColumns.unshift(false);
        }
        colCount = workingRows[0]?.length ?? 0;
        firstNormalizedHaoCol = haoColumns.findIndex(Boolean);
      }
    }
  }

  // 6. Compute balanced Word-style proportional column weights & alignments
  const weights: number[] = [];
  const alignments: Array<"left" | "center" | "right"> = [];

  for (let c = 0; c < colCount; c++) {
    if (haoColumns[c]) {
      weights.push(5.8);
      alignments.push("center");
      continue;
    }

    const colValues = workingRows.map((r) => r[c]);
    const maxLen = Math.max(...colValues.map((v) => v.length), 2);
    const nonEmptyVals = colValues.filter((v) => v.length > 0);
    const avgLen =
      nonEmptyVals.length > 0
        ? nonEmptyVals.reduce((sum, v) => sum + v.length, 0) / nonEmptyVals.length
        : 2;

    if (haoLabelColumns[c]) {
      // Compact right-aligned label sitting neatly on the left of the 6 hào bars
      weights.push(Number(Math.max(4.4, Math.min(11, maxLen * 0.9 + 1.2)).toFixed(2)));
      alignments.push("right");
      continue;
    }

    const weight = Math.max(3.1, Math.min(28, maxLen * 0.85 + avgLen * 0.3 + 1.4));
    weights.push(Number(weight.toFixed(2)));

    const shortRatio =
      nonEmptyVals.length > 0
        ? nonEmptyVals.filter((v) => v.length <= 7).length / nonEmptyVals.length
        : 1;
    alignments.push(shortRatio >= 0.75 && maxLen <= 10 ? "center" : "left");
  }

  // 6b. Reconcile 1-2 flipped OCR hào bars using the adjacent right-hand Địa Chi column
  //     (when all 6 rows form a valid Bản Quái Nạp Giáp sequence), then snap left-margin
  //     Phục Thần Địa Chi notes to their exact palace hào row.
  if (firstNormalizedHaoCol >= 0) {
    const win = findSixHaoWindow(workingRows, startRow, firstNormalizedHaoCol);
    if (win) {
      const reconciledBars = resolveHexagramByRightChi(workingRows, win, firstNormalizedHaoCol);
      if (reconciledBars) {
        workingRows = workingRows.map((row, rIdx) => {
          const offset = rIdx - win.startRow;
          if (offset < 0 || offset >= 6) return row;
          const parsed = parseHaoWithLabel(row[firstNormalizedHaoCol] ?? "");
          if (!parsed || parsed.hao.kind === reconciledBars[offset]) return row;
          const suffix =
            parsed.hao.moving === "o" ? " o" : parsed.hao.moving === "x" ? " x" : "";
          const nextBar = reconciledBars[offset] === "yang" ? `—${suffix}` : `- -${suffix}`;
          const nextRow = [...row];
          nextRow[firstNormalizedHaoCol] = parsed.label ? `${parsed.label} ${nextBar}` : nextBar;
          return nextRow;
        });
      }
    }
  }

  const palacePlacement =
    firstNormalizedHaoCol >= 0
      ? getTablePalacePlacement(workingRows, hasHeader, firstNormalizedHaoCol)
      : null;

  if (firstNormalizedHaoCol > 0 && palacePlacement) {
    const win = findSixHaoWindow(workingRows, startRow, firstNormalizedHaoCol);
    if (win) {
      const trigramCol =
        palacePlacement.mode === "merge-col" ? (palacePlacement.sourceColIdx ?? 0) : -1;
      workingRows = snapPhucThanRows(
        workingRows,
        win.startRow,
        firstNormalizedHaoCol,
        palacePlacement.palace.symbol,
        trigramCol
      );
    }
  }

  // 7. Keep all 12 Vietnamese Địa Chi names lowercase in data rows (leaving codes like (K), P, H, Q intact)
  workingRows = workingRows.map((row, rIdx) =>
    rIdx < startRow ? row : row.map((cell) => lowercaseDiaChi(cell))
  );

  return {
    rows: workingRows,
    colCount,
    hasHeader,
    weights,
    alignments,
    haoColumns,
    haoLabelColumns,
    palacePlacement,
  };
}

/**
 * Estimates the rendered width of a text string in PDF points for compact column sizing.
 */
function estimateTextWidthPt(
  text: string,
  fontSize: number,
  fontFamily: "sans" | "serif" | "mono" = "sans"
): number {
  if (!text) return 0;
  if (fontFamily === "mono") {
    return text.length * fontSize * 0.64;
  }
  let width = 0;
  for (const ch of text) {
    if ("MWQĐÔƠƯÂĂÊmw%∑Σ@".includes(ch)) {
      width += fontSize * 0.72;
    } else if ("ABCDEFGHKNOPRSTUVXYZ".includes(ch)) {
      width += fontSize * 0.62;
    } else if ("iltfjI1.,:;()[]|-–—'\"! ".includes(ch)) {
      width += fontSize * 0.36;
    } else {
      width += fontSize * 0.54;
    }
  }
  return fontFamily === "serif" ? width * 1.04 : width;
}

/**
 * Computes the tightest possible PDF column widths so every cell stays compact
 * without stretching across the page, scaling down only if total exceeds usableWidth.
 */
export function computeCompactPdfColumnWidths(
  table: NormalizedTable,
  fontSize: number,
  usableWidth: number,
  fontFamily: "sans" | "serif" | "mono" = "sans"
): number[] {
  const { rows, colCount, haoColumns, haoLabelColumns, hasHeader } = table;
  if (colCount === 0) return [];

  const firstHaoCol = haoColumns.findIndex(Boolean);
  const rawWidths: number[] = [];
  for (let c = 0; c < colCount; c++) {
    if (haoColumns[c]) {
      const hasMoving = rows.some(
        (r, ri) => (!hasHeader || ri > 0) && Boolean(parseHaoSymbol(r[c])?.moving)
      );
      rawWidths.push(hasMoving ? 44 : 33);
      continue;
    }

    const isLeftOfHao = firstHaoCol !== -1 && c < firstHaoCol;
    let maxPt = 0;
    for (let ri = 0; ri < rows.length; ri++) {
      const cell = rows[ri][c] ?? "";
      if (!cell) continue;
      if (isLeftOfHao && (!hasHeader || ri > 0)) {
        const outer = parseOuterHaoOrTrigram(cell);
        if (outer) {
          const symbolPt = outer.trigram ? 22 : outer.hao?.moving ? 30 : 22;
          const labelPt = outer.label ? estimateTextWidthPt(outer.label, fontSize, fontFamily) + 4 : 0;
          const totalOuter = symbolPt + labelPt;
          if (totalOuter > maxPt) maxPt = totalOuter;
          continue;
        }
      }
      const lines = cell.split("\n");
      for (const line of lines) {
        const w = estimateTextWidthPt(line, fontSize, fontFamily);
        if (w > maxPt) maxPt = w;
      }
    }

    // Small safety padding matching cell horizontal margins
    const padPt = haoLabelColumns[c] ? 6 : 9;
    const minPt = maxPt > 0 ? Math.max(14, maxPt + padPt) : 12;
    rawWidths.push(Number(minPt.toFixed(2)));
  }

  const total = rawWidths.reduce((s, w) => s + w, 0) || 1;
  if (total <= usableWidth) {
    return rawWidths;
  }
  const scale = usableWidth / total;
  return rawWidths.map((w) => Number((w * scale).toFixed(2)));
}

/**
 * Scales proportional weights into exact PDF point widths that fit neatly within usableWidth.
 */
export function computePdfColumnWidths(
  weights: number[],
  usableWidth: number
): number[] {
  if (weights.length === 0) return [];
  const totalWeight = weights.reduce((s, w) => s + w, 0) || 1;
  const idealWidth = Math.min(usableWidth, Math.max(usableWidth * 0.42, totalWeight * 8.6));
  return weights.map((w) => Number(((w / totalWeight) * idealWidth).toFixed(2)));
}
