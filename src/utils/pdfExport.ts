import pdfMake from "pdfmake/build/pdfmake";
import pdfFonts from "pdfmake/build/vfs_fonts";
import type { CanvasElement, Content, TableCell, TDocumentDefinitions } from "pdfmake/interfaces";
import { PageItem, PdfFontFamily, PdfMarginPreset, PdfOptions } from "../types/document";
import { renderProcessedImage } from "./image";
import {
  computeCompactPdfColumnWidths,
  computePdfColumnWidths,
  HaoInfo,
  normalizeTable,
  PalaceTrigram,
  ParsedOuterCell,
  parseHaoSymbol,
  parseOuterHaoOrTrigram,
} from "./tableLayout";

function buildPdfHaoCell(
  hao: HaoInfo,
  colWidthPt: number,
  fillColor?: string,
  compact = false
): TableCell {
  const horizMargin = compact ? 1.5 : 3.5;
  const innerW = Math.max(24, colWidthPt - horizMargin * 2);
  const barW = compact
    ? Math.min(28, Math.max(20, innerW - (hao.moving ? 11 : 2)))
    : Math.min(34, Math.max(24, innerW - (hao.moving ? 12 : 4)));
  const barH = compact ? 4.2 : 4.6;
  const radius = 0.8;
  const gap = barW * 0.22;
  const halfW = (barW - gap) / 2;
  const hasMoving = Boolean(hao.moving);
  const totalW = barW + (hasMoving ? 10 : 0);
  const startX = Number(Math.max(0, (innerW - totalW) / 2).toFixed(2));
  const y = 3;

  const shapes: CanvasElement[] =
    hao.kind === "yang"
      ? [
          {
            type: "rect",
            x: startX,
            y,
            w: barW,
            h: barH,
            r: radius,
            color: "#0F172A",
          },
        ]
      : [
          {
            type: "rect",
            x: startX,
            y,
            w: halfW,
            h: barH,
            r: radius,
            color: "#0F172A",
          },
          {
            type: "rect",
            x: startX + halfW + gap,
            y,
            w: halfW,
            h: barH,
            r: radius,
            color: "#0F172A",
          },
        ];

  if (hao.moving === "o") {
    shapes.push({
      type: "ellipse",
      x: startX + barW + 5.5,
      y: y + barH / 2,
      r1: 2.8,
      r2: 2.8,
      lineWidth: 1.2,
      lineColor: "#0F172A",
    });
  } else if (hao.moving === "x") {
    const cx = startX + barW + 5.5;
    const cy = y + barH / 2;
    const d = 2.4;
    shapes.push(
      { type: "line", x1: cx - d, y1: cy - d, x2: cx + d, y2: cy + d, lineWidth: 1.2, lineColor: "#0F172A" },
      { type: "line", x1: cx - d, y1: cy + d, x2: cx + d, y2: cy - d, lineWidth: 1.2, lineColor: "#0F172A" }
    );
  }

  return {
    canvas: shapes,
    margin: [horizMargin, compact ? 3.5 : 4, horizMargin, compact ? 3.5 : 4],
    ...(fillColor ? { fillColor } : {}),
  };
}

function buildPdfOuterSymbolCell(
  outer: ParsedOuterCell,
  fontSize: number,
  fillColor?: string,
  compact = false
): TableCell {
  const shapes: CanvasElement[] = [];
  if (outer.trigram) {
    const barW = 16;
    const barH = 2.2;
    const rowGap = 1.8;
    const gap = barW * 0.22;
    const halfW = (barW - gap) / 2;
    outer.trigram.forEach((kind, idx) => {
      const y = idx * (barH + rowGap);
      if (kind === "yang") {
        shapes.push({ type: "rect", x: 0, y, w: barW, h: barH, r: 0.4, color: "#0F172A" });
      } else {
        shapes.push(
          { type: "rect", x: 0, y, w: halfW, h: barH, r: 0.4, color: "#0F172A" },
          { type: "rect", x: halfW + gap, y, w: halfW, h: barH, r: 0.4, color: "#0F172A" }
        );
      }
    });
  } else if (outer.hao) {
    const barW = 18;
    const barH = 3.4;
    const gap = barW * 0.22;
    const halfW = (barW - gap) / 2;
    const y = 3.2;
    if (outer.hao.kind === "yang") {
      shapes.push({ type: "rect", x: 0, y, w: barW, h: barH, r: 0.6, color: "#0F172A" });
    } else {
      shapes.push(
        { type: "rect", x: 0, y, w: halfW, h: barH, r: 0.6, color: "#0F172A" },
        { type: "rect", x: halfW + gap, y, w: halfW, h: barH, r: 0.6, color: "#0F172A" }
      );
    }
    if (outer.hao.moving === "o") {
      shapes.push({
        type: "ellipse",
        x: barW + 4.5,
        y: y + barH / 2,
        r1: 2.2,
        r2: 2.2,
        lineWidth: 1,
        lineColor: "#0F172A",
      });
    } else if (outer.hao.moving === "x") {
      const cx = barW + 4.5;
      const cy = y + barH / 2;
      const d = 2;
      shapes.push(
        { type: "line", x1: cx - d, y1: cy - d, x2: cx + d, y2: cy + d, lineWidth: 1, lineColor: "#0F172A" },
        { type: "line", x1: cx - d, y1: cy + d, x2: cx + d, y2: cy - d, lineWidth: 1, lineColor: "#0F172A" }
      );
    }
  }

  const symColW = outer.trigram ? 17 : outer.hao?.moving ? 26 : 19;
  const horizPad = compact ? 2 : 3.5;

  if (!outer.label) {
    return {
      canvas: shapes,
      alignment: "right",
      margin: [horizPad, compact ? 3 : 3.5, horizPad, compact ? 3 : 3.5],
      ...(fillColor ? { fillColor } : {}),
    };
  }

  return {
    columns: [
      {
        text: outer.label,
        bold: true,
        color: "#0F172A",
        fontSize,
        alignment: "right",
        width: "*",
      },
      {
        canvas: shapes,
        width: symColW,
        margin: [2, 0, 0, 0],
      },
    ],
    columnGap: 2,
    margin: [horizPad, compact ? 3 : 3.5, horizPad, compact ? 3 : 3.5],
    ...(fillColor ? { fillColor } : {}),
  };
}

function buildPdfPalaceSpanCell(
  palace: PalaceTrigram,
  rowCount: number,
  colWidthPt: number,
  tableFontSize: number,
  compact = false
): TableCell {
  const barW = 16;
  const barH = 2.4;
  const rowGap = 2.6;
  const gap = barW * 0.22;
  const halfW = (barW - gap) / 2;
  const horizMargin = compact ? 1.5 : 3;
  const innerW = Math.max(barW, colWidthPt - horizMargin * 2);
  const startX = Number(Math.max(0, (innerW - barW) / 2).toFixed(2));
  const shapes: CanvasElement[] = [];

  palace.bars.forEach((kind, idx) => {
    const y = Number((idx * (barH + rowGap)).toFixed(2));
    if (kind === "yang") {
      shapes.push({ type: "rect", x: startX, y, w: barW, h: barH, r: 0.45, color: "#0F172A" });
    } else {
      shapes.push(
        { type: "rect", x: startX, y, w: halfW, h: barH, r: 0.45, color: "#0F172A" },
        { type: "rect", x: startX + halfW + gap, y, w: halfW, h: barH, r: 0.45, color: "#0F172A" }
      );
    }
  });

  const trigramH = palace.bars.length * barH + (palace.bars.length - 1) * rowGap;
  const singleRowH = Math.max(15, tableFontSize * 1.24 + 7);
  const approxTotalRowH = rowCount * singleRowH;
  const topOffset = Math.max(3, Math.round((approxTotalRowH - trigramH) / 2));

  return {
    rowSpan: rowCount,
    canvas: shapes,
    margin: [horizMargin, topOffset, compact ? 3 : horizMargin, 0],
  };
}

let fontsInitialized = false;
let extraFontsLoaded = false;

interface PdfMakeRuntime {
  addVirtualFileSystem?: (vfs: Record<string, string>) => void;
  addFonts?: (fonts: Record<string, Record<string, string>>) => void;
  createPdf: (docDefinition: TDocumentDefinitions) => {
    download: (fileName?: string) => Promise<void> | void;
    getBlob: () => Promise<Blob>;
  };
}

function getPdfMake(): PdfMakeRuntime {
  return pdfMake as unknown as PdfMakeRuntime;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...sub);
  }
  return btoa(binary);
}

async function fetchFontBase64(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Không thể tải phông chữ PDF (${url}).`);
  const buf = await res.arrayBuffer();
  return arrayBufferToBase64(buf);
}

function ensureBaseFonts() {
  if (fontsInitialized) return;
  const instance = getPdfMake();
  const vfs = (pdfFonts as unknown as { pdfMake?: { vfs: Record<string, string> } }).pdfMake?.vfs ??
    (pdfFonts as unknown as Record<string, string>);
  if (instance.addVirtualFileSystem) {
    instance.addVirtualFileSystem(vfs);
  }
  if (instance.addFonts) {
    instance.addFonts({
      Roboto: {
        normal: "Roboto-Regular.ttf",
        bold: "Roboto-Medium.ttf",
        italics: "Roboto-Italic.ttf",
        bolditalics: "Roboto-MediumItalic.ttf",
      },
    });
  }
  fontsInitialized = true;
}

async function ensureFontLoaded(family: PdfFontFamily): Promise<string> {
  ensureBaseFonts();
  if (family === "sans") return "Roboto";

  if (extraFontsLoaded) {
    return family === "serif" ? "DejaVuSerif" : "JetBrainsMono";
  }

  const instance = getPdfMake();
  try {
    const [serifReg, serifBold, monoReg, monoBold, monoItalic, monoBoldItalic] = await Promise.all([
      fetchFontBase64("/fonts/DejaVuSerif.ttf"),
      fetchFontBase64("/fonts/DejaVuSerif-Bold.ttf"),
      fetchFontBase64("/fonts/JetBrainsMono-Regular.ttf"),
      fetchFontBase64("/fonts/JetBrainsMono-Bold.ttf"),
      fetchFontBase64("/fonts/JetBrainsMono-Italic.ttf"),
      fetchFontBase64("/fonts/JetBrainsMono-BoldItalic.ttf"),
    ]);

    instance.addVirtualFileSystem?.({
      "DejaVuSerif.ttf": serifReg,
      "DejaVuSerif-Bold.ttf": serifBold,
      "JetBrainsMono-Regular.ttf": monoReg,
      "JetBrainsMono-Bold.ttf": monoBold,
      "JetBrainsMono-Italic.ttf": monoItalic,
      "JetBrainsMono-BoldItalic.ttf": monoBoldItalic,
    });

    instance.addFonts?.({
      DejaVuSerif: {
        normal: "DejaVuSerif.ttf",
        bold: "DejaVuSerif-Bold.ttf",
        italics: "DejaVuSerif.ttf",
        bolditalics: "DejaVuSerif-Bold.ttf",
      },
      JetBrainsMono: {
        normal: "JetBrainsMono-Regular.ttf",
        bold: "JetBrainsMono-Bold.ttf",
        italics: "JetBrainsMono-Italic.ttf",
        bolditalics: "JetBrainsMono-BoldItalic.ttf",
      },
    });
    extraFontsLoaded = true;
    return family === "serif" ? "DejaVuSerif" : "JetBrainsMono";
  } catch {
    // Gracefully fall back to built-in Vietnamese-complete Roboto
    return "Roboto";
  }
}

function getMargins(preset: PdfMarginPreset): [number, number, number, number] {
  switch (preset) {
    case "narrow":
      return [34, 40, 34, 40];
    case "wide":
      return [70, 68, 70, 64];
    default:
      return [52, 54, 52, 52];
  }
}

function sanitizeFileName(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[<>:"/\\|?*]+/g, "-")
    .replace(/\s+/g, " ");
  if (!cleaned) return "van-ban-chuyen-doi.pdf";
  return cleaned.toLowerCase().endsWith(".pdf") ? cleaned : `${cleaned}.pdf`;
}

export async function buildAndDownloadPdf(
  pages: PageItem[],
  options: PdfOptions
): Promise<void> {
  if (pages.length === 0) {
    throw new Error("Chưa có trang nào để xuất PDF.");
  }

  const fontName = await ensureFontLoaded(options.fontFamily);
  const content: Content[] = [];
  const docTitle = options.fileName.replace(/\.pdf$/i, "").trim() || "Tài liệu chuyển đổi";
  const marginTuple = getMargins(options.margins);
  const pageWidthPt = options.pageSize === "A4" ? 595.28 : 612;
  const usableWidthPt = pageWidthPt - marginTuple[0] - marginTuple[2];

  const isOriginal = options.layoutStyle === "original";

  pages.forEach((page, pageIdx) => {
    if (pageIdx > 0) {
      content.push({ text: "", pageBreak: "before" });
    }

    if (page.title.trim()) {
      content.push({
        text: page.title.trim(),
        fontSize: options.fontSize + (isOriginal ? 4 : 5.5),
        bold: true,
        color: "#0F172A",
        lineHeight: 1.22,
        margin: [0, 0, 0, isOriginal ? 8 : 6],
      });
      if (!isOriginal) {
        content.push({
          canvas: [
            {
              type: "line",
              x1: 0,
              y1: 0,
              x2: usableWidthPt,
              y2: 0,
              lineWidth: 0.8,
              lineColor: "#CBD5E1",
            },
          ],
          margin: [0, 0, 0, 12],
        });
      }
    }

    let bulletBatch: Content[] = [];
    const flushBullets = () => {
      if (bulletBatch.length > 0) {
        content.push({
          ul: bulletBatch,
          margin: [4, 2, 0, 8],
        });
        bulletBatch = [];
      }
    };

    for (const block of page.blocks) {
      if (block.type === "list_item") {
        if (block.text.trim()) {
          bulletBatch.push({
            text: block.text.trim(),
            fontSize: options.fontSize,
            lineHeight: options.lineHeight,
            color: "#1E293B",
            margin: [0, 0, 0, 3],
          });
        }
        continue;
      }

      flushBullets();

      if (block.type === "heading") {
        content.push({
          text: block.text.trim(),
          fontSize: options.fontSize + (isOriginal ? 1.5 : 2),
          bold: true,
          color: "#0F172A",
          lineHeight: 1.28,
          margin: [0, isOriginal ? 12 : 16, 0, isOriginal ? 4 : 4],
        });
        if (!isOriginal) {
          content.push({
            canvas: [
              {
                type: "line",
                x1: 0,
                y1: 0,
                x2: usableWidthPt,
                y2: 0,
                lineWidth: 0.5,
                lineColor: "#E2E8F0",
              },
            ],
            margin: [0, 0, 0, 7],
          });
        }
      } else if (block.type === "subheading") {
        content.push({
          text: block.text.trim(),
          fontSize: options.fontSize + 0.5,
          bold: true,
          color: "#0F172A",
          lineHeight: 1.32,
          margin: [0, isOriginal ? 7 : 10, 0, 4],
        });
      } else if (block.type === "quote") {
        content.push({
          table: {
            widths: ["*"],
            body: [
              [
                {
                  text: block.text.trim(),
                  italics: true,
                  color: "#334155",
                  fontSize: options.fontSize,
                  lineHeight: options.lineHeight,
                  margin: [10, 6, 8, 6],
                  fillColor: "#F8FAFC",
                },
              ],
            ],
          },
          layout: {
            hLineWidth: () => 0.5,
            vLineWidth: (i) => (i === 0 ? 1.5 : 0.5),
            hLineColor: () => "#E2E8F0",
            vLineColor: (i) => (i === 0 ? "#64748B" : "#E2E8F0"),
          },
          margin: [0, 4, 0, 10],
        });
      } else if (block.type === "table" && block.rows && block.rows.length > 0) {
        const normalized = normalizeTable(block.rows, block.hasHeader);
        if (normalized.rows.length === 0) continue;

        const tableFontSize = Math.max(8.5, Math.min(options.fontSize - 1, 10));
        const placement = normalized.palacePlacement ?? null;
        const shouldPrependPalace = placement?.mode === "prepend-col";
        const palaceColW = shouldPrependPalace ? (isOriginal ? 22 : 26) : 0;
        const innerUsableW = Math.max(120, usableWidthPt - palaceColW);
        const colWidths = isOriginal
          ? computeCompactPdfColumnWidths(normalized, tableFontSize, innerUsableW, options.fontFamily)
          : computePdfColumnWidths(normalized.weights, innerUsableW);
        const finalWidths = shouldPrependPalace ? [palaceColW, ...colWidths] : colWidths;
        const totalTableW = finalWidths.reduce((s, w) => s + w, 0);
        const leftOffset = isOriginal ? 0 : Math.max(0, (usableWidthPt - totalTableW) / 2);
        const hasAnyHao = normalized.haoColumns.some(Boolean);

        const firstHaoIdx = normalized.haoColumns.findIndex(Boolean);

        const pdfRows: TableCell[][] = normalized.rows.map((row, rIdx) => {
          const isHeader = normalized.hasHeader && rIdx === 0;
          const isZebra = !isOriginal && !isHeader && rIdx % 2 === 1;
          const inPalaceSpan =
            placement !== null &&
            rIdx > placement.spanStartRow &&
            rIdx < placement.spanStartRow + placement.rowCount;
          const isPalaceStart =
            placement !== null && rIdx === placement.spanStartRow;

          const dataCells: TableCell[] = row.map((cell, cIdx): TableCell => {
            if (placement?.mode === "merge-col" && cIdx === placement.sourceColIdx) {
              if (inPalaceSpan) return {};
              if (isPalaceStart) {
                return buildPdfPalaceSpanCell(
                  placement.palace,
                  placement.rowCount,
                  colWidths[cIdx],
                  tableFontSize,
                  isOriginal
                );
              }
              return { text: "" };
            }

            const isHaoCol = normalized.haoColumns[cIdx];
            const isHaoLabelCol = normalized.haoLabelColumns[cIdx];
            const isLeftOfHao = firstHaoIdx !== -1 && cIdx < firstHaoIdx;
            const hao = !isHeader && isHaoCol ? parseHaoSymbol(cell) : null;
            const rawOuterSymbol =
              !isHeader && !isHaoCol && isLeftOfHao
                ? parseOuterHaoOrTrigram(cell)
                : null;
            const outerSymbol =
              rawOuterSymbol && placement && rawOuterSymbol.trigram
                ? null
                : rawOuterSymbol;
            const fillColor =
              !isOriginal && isHeader
                ? "#F1F5F9"
                : isZebra
                  ? "#F8FAFC"
                  : undefined;

            if (hao) {
              return buildPdfHaoCell(hao, colWidths[cIdx], fillColor, isOriginal);
            }
            if (outerSymbol) {
              return buildPdfOuterSymbolCell(outerSymbol, tableFontSize, fillColor, isOriginal);
            }

            return {
              text: cell,
              bold: isHeader || isHaoLabelCol || (isHaoCol && cell.length > 0),
              alignment: normalized.alignments[cIdx] ?? "left",
              color: isHeader || isHaoLabelCol || isHaoCol ? "#0F172A" : "#1E293B",
              ...(fillColor ? { fillColor } : {}),
              fontSize: tableFontSize,
              lineHeight: 1.24,
              margin: [
                isHaoCol && cIdx > 0 && normalized.haoLabelColumns[cIdx - 1]
                  ? 1
                  : isOriginal
                    ? 2.5
                    : 4,
                hasAnyHao ? 3.5 : 3,
                isHaoLabelCol ? 1.5 : isOriginal ? 2.5 : 4,
                hasAnyHao ? 3.5 : 3,
              ],
            };
          });

          if (!shouldPrependPalace || !placement) return dataCells;
          if (inPalaceSpan) {
            return [{}, ...dataCells];
          }
          if (isPalaceStart) {
            return [
              buildPdfPalaceSpanCell(
                placement.palace,
                placement.rowCount,
                palaceColW,
                tableFontSize,
                isOriginal
              ),
              ...dataCells,
            ];
          }
          return [{ text: "" }, ...dataCells];
        });

        const colShift = shouldPrependPalace ? 1 : 0;
        content.push({
          table: {
            headerRows: normalized.hasHeader ? 1 : 0,
            widths: finalWidths,
            body: pdfRows,
          },
          layout: {
            hLineWidth: (rowIdx) => {
              if (isOriginal) {
                return normalized.hasHeader && rowIdx === 1 ? 0.6 : 0;
              }
              return 0.5;
            },
            vLineWidth: (colIdx) => {
              if (isOriginal) return 0;
              const shifted = colIdx - colShift;
              if (
                shifted > 0 &&
                normalized.haoLabelColumns[shifted - 1] &&
                normalized.haoColumns[shifted]
              ) {
                return 0;
              }
              return 0.5;
            },
            hLineColor: () => "#CBD5E1",
            vLineColor: () => "#E2E8F0",
          },
          margin: [leftOffset, isOriginal ? 4 : 8, 0, isOriginal ? 8 : 12],
        });
      } else if (block.text.trim()) {
        const shouldJustify = !isOriginal && block.text.trim().length > 90;
        content.push({
          text: block.text.trim(),
          fontSize: options.fontSize,
          lineHeight: options.lineHeight,
          alignment: shouldJustify ? "justify" : "left",
          color: "#1E293B",
          margin: [0, 0, 0, 7],
        });
      }
    }

    flushBullets();

    if (!page.title.trim() && page.blocks.length === 0) {
      content.push({
        text: "(Trang chưa có văn bản đánh máy.)",
        italics: true,
        color: "#64748B",
        fontSize: options.fontSize,
      });
    }
  });

  // Optionally append original handwritten scans at the end of the PDF
  if (options.includeOriginalImages) {
    const pageWidth = options.pageSize === "A4" ? 595.28 : 612;
    const pageHeight = options.pageSize === "A4" ? 841.89 : 792;
    const usableW = pageWidth - marginTuple[0] - marginTuple[2];
    const usableH = pageHeight - marginTuple[1] - marginTuple[3] - 48;

    for (let i = 0; i < pages.length; i++) {
      const p = pages[i];
      if (!p.originalDataUrl) continue;
      const processed = await renderProcessedImage(
        p.originalDataUrl,
        p.rotation,
        p.highContrast,
        1600,
        0.82
      );
      content.push({ text: "", pageBreak: "before" });
      content.push({
        text: `Bản chụp gốc — Trang ${i + 1}${p.fileName ? ` (${p.fileName})` : ""}`,
        fontSize: 10,
        color: "#64748B",
        margin: [0, 0, 0, 12],
      });
      content.push({
        image: processed.dataUrl,
        fit: [usableW, usableH],
        alignment: "center",
      });
    }
  }

  const docDef: TDocumentDefinitions = {
    info: {
      title: docTitle,
      creator: "Bút Số",
      producer: "Bút Số",
    },
    pageSize: options.pageSize,
    pageMargins: marginTuple,
    defaultStyle: {
      font: fontName,
      fontSize: options.fontSize,
      color: "#1E293B",
    },
    header: options.showHeaderTitle
      ? (currentPage: number) =>
          currentPage > 1
            ? {
                text: docTitle,
                alignment: "right",
                fontSize: 8.5,
                color: "#94A3B8",
                margin: [marginTuple[0], 20, marginTuple[2], 0],
              }
            : { text: "" }
      : undefined,
    footer: options.showPageNumbers
      ? (currentPage: number, pageCount: number) => ({
          text: `${currentPage} / ${pageCount}`,
          alignment: "center",
          fontSize: 9,
          color: "#64748B",
          margin: [0, 10, 0, 0],
        })
      : undefined,
    content,
  };

  await Promise.resolve(getPdfMake().createPdf(docDef).download(sanitizeFileName(options.fileName)));
}
