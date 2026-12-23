import { Download, Printer, Loader2 } from "lucide-react";
import {
  ContentBlock,
  PageItem,
  PdfFontFamily,
  PdfLayoutStyle,
  PdfMarginPreset,
  PdfOptions,
  PdfPageSize,
} from "../types/document";
import { normalizeTable, parseHaoSymbol, parseOuterHaoOrTrigram } from "../utils/tableLayout";
import { HaoSymbol, TrigramSymbol } from "./HaoSymbol";

interface PdfPreviewViewProps {
  pages: PageItem[];
  activePageId: string;
  options: PdfOptions;
  exportScope: "all" | "current";
  isExporting: boolean;
  onOptionsChange: (next: PdfOptions) => void;
  onScopeChange: (scope: "all" | "current") => void;
  onExportPdf: () => void;
}

function getPreviewFontCss(family: PdfFontFamily): string {
  switch (family) {
    case "serif":
      return '"Source Serif 4", Georgia, serif';
    case "mono":
      return '"IBM Plex Mono", ui-monospace, monospace';
    default:
      return '"Be Vietnam Pro", system-ui, sans-serif';
  }
}

function getPreviewPadding(preset: PdfMarginPreset): string {
  switch (preset) {
    case "narrow":
      return "34px 36px";
    case "wide":
      return "64px 68px";
    default:
      return "50px 54px";
  }
}

function renderGroupedBlocks(
  blocks: ContentBlock[],
  fontSize: number,
  lineHeight: number,
  layoutStyle: PdfLayoutStyle
) {
  const isOriginal = layoutStyle === "original";
  const elements: React.ReactNode[] = [];
  let listBatch: ContentBlock[] = [];

  const flushList = (keySuffix: string) => {
    if (listBatch.length > 0) {
      elements.push(
        <ul
          key={`list_${keySuffix}`}
          className="list-disc pl-6 my-2 space-y-1.5 text-[#1E293B]"
          style={{ fontSize: `${fontSize}px`, lineHeight }}
        >
          {listBatch.map((li) => (
            <li key={li.id}>{li.text}</li>
          ))}
        </ul>
      );
      listBatch = [];
    }
  };

  blocks.forEach((b, idx) => {
    if (b.type === "list_item") {
      if (b.text.trim()) listBatch.push(b);
      return;
    }
    flushList(`${idx}`);

    if (b.type === "heading") {
      elements.push(
        <h2
          key={b.id}
          className={`font-bold text-[#0F172A] tracking-[-0.01em] ${
            isOriginal ? "mt-5 mb-1.5" : "mt-6 mb-2 pb-1 border-b border-[#E2E8F0]"
          }`}
          style={{ fontSize: `${Math.round(fontSize + (isOriginal ? 1.5 : 2.5))}px`, lineHeight: 1.32 }}
        >
          {b.text}
        </h2>
      );
    } else if (b.type === "subheading") {
      elements.push(
        <h3
          key={b.id}
          className={`font-semibold text-[#0F172A] ${isOriginal ? "mt-2.5 mb-1.5" : "mt-3.5 mb-2"}`}
          style={{ fontSize: `${Math.round(fontSize + 0.5)}px`, lineHeight: 1.38 }}
        >
          {b.text}
        </h3>
      );
    } else if (b.type === "quote") {
      elements.push(
        <blockquote
          key={b.id}
          className={`my-2.5 italic text-[#334155] ${
            isOriginal
              ? "pl-3"
              : "px-4 py-2 bg-[#F8FAFC] border border-[#E2E8F0] rounded"
          }`}
          style={{ fontSize: `${Math.max(11, fontSize - 0.5)}px`, lineHeight }}
        >
          {b.text}
        </blockquote>
      );
    } else if (b.type === "table" && b.rows && b.rows.length > 0) {
      const normalized = normalizeTable(b.rows, b.hasHeader);
      if (normalized.rows.length === 0) return;
      const totalWeight = normalized.weights.reduce((s, w) => s + w, 0) || 1;
      const compactTableFont = Math.max(10.5, Math.min(fontSize - 1, 13.5));
      elements.push(
        <div key={b.id} className={isOriginal ? "my-3 overflow-x-auto workspace-scroll" : "my-4 overflow-x-auto workspace-scroll"}>
          <table
            className={`border-collapse text-left ${
              isOriginal
                ? "w-auto max-w-full"
                : "w-auto max-w-full mx-auto border border-[#CBD5E1]"
            }`}
          >
            {!isOriginal && !normalized.palacePlacement && (
              <colgroup>
                {normalized.weights.map((w, cIdx) => (
                  <col key={cIdx} style={{ width: `${((w / totalWeight) * 100).toFixed(2)}%` }} />
                ))}
              </colgroup>
            )}
            <tbody>
              {normalized.rows.map((row, rIdx) => {
                const isHeader = normalized.hasHeader && rIdx === 0;
                const isZebra = !isOriginal && !isHeader && rIdx % 2 === 1;
                const placement = normalized.palacePlacement ?? null;
                const inPalaceSpan =
                  placement !== null &&
                  rIdx > placement.spanStartRow &&
                  rIdx < placement.spanStartRow + placement.rowCount;
                const isPalaceStart =
                  placement !== null && rIdx === placement.spanStartRow;

                return (
                  <tr
                    key={rIdx}
                    className={
                      isHeader
                        ? isOriginal
                          ? "font-semibold text-[#0F172A] border-b border-[#CBD5E1]"
                          : "bg-[#F1F5F9] font-semibold text-[#0F172A]"
                        : isZebra
                          ? "bg-[#F8FAFC] text-[#1E293B]"
                          : "bg-white text-[#1E293B]"
                    }
                  >
                    {placement?.mode === "prepend-col" && !inPalaceSpan && (
                      isPalaceStart ? (
                        <td
                          rowSpan={placement.rowCount}
                          title={`Họ quẻ: ${placement.palace.name} (${placement.palace.symbol})`}
                          className={
                            isOriginal
                              ? "border-0 pr-2.5 pl-0 align-middle"
                              : "border border-[#CBD5E1] px-2 py-1 align-middle bg-white"
                          }
                        >
                          <div className="flex items-center justify-center">
                            <TrigramSymbol
                              bars={placement.palace.bars}
                              width={20}
                              thickness={3}
                              gap={2.8}
                            />
                          </div>
                        </td>
                      ) : (
                        <td
                          className={isOriginal ? "border-0 pr-2" : "border border-[#CBD5E1] px-1"}
                        />
                      )
                    )}
                    {row.map((cell, cIdx) => {
                      if (
                        placement?.mode === "merge-col" &&
                        cIdx === placement.sourceColIdx
                      ) {
                        if (inPalaceSpan) return null;
                        if (isPalaceStart) {
                          return (
                            <td
                              key={cIdx}
                              rowSpan={placement.rowCount}
                              title={`Họ quẻ: ${placement.palace.name} (${placement.palace.symbol})`}
                              className={
                                isOriginal
                                  ? "border-0 pr-2.5 pl-0 align-middle"
                                  : "border border-[#CBD5E1] px-2 py-1 align-middle bg-white"
                              }
                            >
                              <div className="flex items-center justify-center">
                                <TrigramSymbol
                                  bars={placement.palace.bars}
                                  width={20}
                                  thickness={3}
                                  gap={2.8}
                                />
                              </div>
                            </td>
                          );
                        }
                        return (
                          <td
                            key={cIdx}
                            className={isOriginal ? "border-0 pr-2" : "border border-[#CBD5E1] px-1"}
                          />
                        );
                      }
                      const align = normalized.alignments[cIdx] ?? "left";
                      const isShort = cell.length <= 14;
                      const isHaoCol = normalized.haoColumns[cIdx];
                      const isHaoLabelCol = normalized.haoLabelColumns[cIdx];
                      const firstHaoIdx = normalized.haoColumns.findIndex(Boolean);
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
                      const alignClass =
                        align === "right"
                          ? "text-right"
                          : align === "center"
                            ? "text-center"
                            : "text-left";
                      return (
                        <td
                          key={cIdx}
                          className={`align-middle ${
                            isOriginal
                              ? "border-0"
                              : "border border-[#CBD5E1]"
                          } ${
                            isHaoLabelCol
                              ? isOriginal
                                ? "pr-1 pl-0.5 py-1"
                                : "border-r-0 pr-1 pl-1.5 py-1.5"
                              : isHaoCol && cIdx > 0 && normalized.haoLabelColumns[cIdx - 1]
                                ? isOriginal
                                  ? "pl-0.5 pr-1.5 py-1"
                                  : "border-l-0 pl-0.5 pr-2 py-2"
                                : hao
                                  ? isOriginal
                                    ? "px-1.5 py-1"
                                    : "px-2 py-2"
                                  : isOriginal
                                    ? "px-1.5 py-1"
                                    : "px-2 py-1.5"
                          } ${alignClass} ${isShort ? "whitespace-nowrap" : "break-words"}`}
                          style={{ fontSize: `${compactTableFont}px`, lineHeight: 1.28 }}
                        >
                          {hao ? (
                            <HaoSymbol
                              hao={hao}
                              width={isOriginal ? 32 : 38}
                              thickness={isOriginal ? 4.6 : 5.2}
                            />
                          ) : outerSymbol ? (
                            <span className="inline-flex items-center justify-end gap-1">
                              {outerSymbol.label && (
                                <span className="font-semibold text-[#0F172A] whitespace-nowrap">
                                  {outerSymbol.label}
                                </span>
                              )}
                              {outerSymbol.trigram ? (
                                <TrigramSymbol
                                  bars={outerSymbol.trigram}
                                  width={isOriginal ? 20 : 22}
                                  thickness={2.8}
                                  gap={2.2}
                                />
                              ) : outerSymbol.hao ? (
                                <HaoSymbol
                                  hao={outerSymbol.hao}
                                  width={isOriginal ? 24 : 28}
                                  thickness={4}
                                />
                              ) : null}
                            </span>
                          ) : (
                            <span
                              className={
                                isHaoLabelCol || (isHaoCol && cell)
                                  ? "font-semibold text-[#0F172A]"
                                  : ""
                              }
                            >
                              {cell}
                            </span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      );
    } else if (b.text.trim()) {
      const shouldJustify = !isOriginal && b.text.trim().length > 90;
      elements.push(
        <p
          key={b.id}
          className={`text-[#1E293B] my-2 whitespace-pre-wrap ${
            shouldJustify ? "text-justify" : "text-left"
          }`}
          style={{ fontSize: `${fontSize}px`, lineHeight }}
        >
          {b.text}
        </p>
      );
    }
  });

  flushList("end");
  return elements;
}

export function PdfPreviewView({
  pages,
  activePageId,
  options,
  exportScope,
  isExporting,
  onOptionsChange,
  onScopeChange,
  onExportPdf,
}: PdfPreviewViewProps) {
  const targetPages =
    exportScope === "current"
      ? pages.filter((p) => p.id === activePageId)
      : pages;

  const fontCss = getPreviewFontCss(options.fontFamily);
  const padCss = getPreviewPadding(options.margins);
  const docTitle = options.fileName.replace(/\.pdf$/i, "").trim() || "Tài liệu chuyển đổi";
  const previewFontPx = Math.round(options.fontSize * 1.28);

  const totalSheetCount = options.includeOriginalImages
    ? targetPages.length * 2
    : targetPages.length;

  return (
    <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
      {/* Left Customization Sidebar */}
      <aside className="no-print w-full lg:w-[300px] bg-white border-b lg:border-b-0 lg:border-r border-[#E2E8F0] p-5 overflow-y-auto workspace-scroll shrink-0 space-y-5">
        <div>
          <h2 className="text-sm font-semibold text-[#0F172A]">Thiết lập file PDF</h2>
          <p className="text-xs text-[#64748B] mt-1">
            Chữ trong file PDF là văn bản Unicode tiếng Việt, sao chép và tìm kiếm được.
          </p>
        </div>

        {/* File name */}
        <div className="space-y-1.5">
          <label htmlFor="pdf-filename" className="text-xs font-medium text-[#334155] block">
            Tên file
          </label>
          <input
            id="pdf-filename"
            type="text"
            value={options.fileName}
            onChange={(e) => onOptionsChange({ ...options, fileName: e.target.value })}
            placeholder="tai-lieu-chuyen-doi"
            className="w-full h-9 px-3 text-sm bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#1D4ED8]"
          />
        </div>

        {/* Layout style */}
        <div className="space-y-1.5">
          <span className="text-xs font-medium text-[#334155] block">Kiểu bố cục</span>
          <div className="grid grid-cols-2 gap-1 p-1 bg-[#F1F5F9] rounded-lg">
            {(
              [
                ["original", "Giống bản gốc"],
                ["word", "Văn bản Word"],
              ] as Array<[PdfLayoutStyle, string]>
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => onOptionsChange({ ...options, layoutStyle: val })}
                className={`h-8 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  options.layoutStyle === val
                    ? "bg-white text-[#0F172A] shadow-sm"
                    : "text-[#64748B] hover:text-[#0F172A]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Scope */}
        {pages.length > 1 && (
          <div className="space-y-1.5">
            <span className="text-xs font-medium text-[#334155] block">Phạm vi xuất</span>
            <div className="grid grid-cols-2 gap-1 p-1 bg-[#F1F5F9] rounded-lg">
              <button
                type="button"
                onClick={() => onScopeChange("all")}
                className={`h-8 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  exportScope === "all"
                    ? "bg-white text-[#0F172A] shadow-sm"
                    : "text-[#64748B] hover:text-[#0F172A]"
                }`}
              >
                Tất cả ({pages.length})
              </button>
              <button
                type="button"
                onClick={() => onScopeChange("current")}
                className={`h-8 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  exportScope === "current"
                    ? "bg-white text-[#0F172A] shadow-sm"
                    : "text-[#64748B] hover:text-[#0F172A]"
                }`}
              >
                Trang đang chọn
              </button>
            </div>
          </div>
        )}

        {/* Paper Size */}
        <div className="space-y-1.5">
          <span className="text-xs font-medium text-[#334155] block">Khổ giấy</span>
          <div className="grid grid-cols-2 gap-1 p-1 bg-[#F1F5F9] rounded-lg">
            {(["A4", "LETTER"] as PdfPageSize[]).map((size) => (
              <button
                key={size}
                type="button"
                onClick={() => onOptionsChange({ ...options, pageSize: size })}
                className={`h-8 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  options.pageSize === size
                    ? "bg-white text-[#0F172A] shadow-sm"
                    : "text-[#64748B] hover:text-[#0F172A]"
                }`}
              >
                {size === "A4" ? "A4 (210×297)" : "Letter"}
              </button>
            ))}
          </div>
        </div>

        {/* Font family */}
        <div className="space-y-1.5">
          <span className="text-xs font-medium text-[#334155] block">Phông chữ</span>
          <div className="grid grid-cols-3 gap-1 p-1 bg-[#F1F5F9] rounded-lg">
            {(
              [
                ["sans", "Sans"],
                ["serif", "Serif"],
                ["mono", "Mono"],
              ] as Array<[PdfFontFamily, string]>
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => onOptionsChange({ ...options, fontFamily: val })}
                className={`h-8 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  options.fontFamily === val
                    ? "bg-white text-[#0F172A] shadow-sm"
                    : "text-[#64748B] hover:text-[#0F172A]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Font size & line height */}
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label htmlFor="pdf-fontsize" className="text-xs font-medium text-[#334155] block">
              Cỡ chữ
            </label>
            <select
              id="pdf-fontsize"
              value={options.fontSize}
              onChange={(e) =>
                onOptionsChange({
                  ...options,
                  fontSize: Number(e.target.value) as PdfOptions["fontSize"],
                })
              }
              className="w-full h-9 px-2.5 text-xs bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#1D4ED8] tabular-nums"
            >
              <option value={10}>10 pt</option>
              <option value={11}>11 pt</option>
              <option value={12}>12 pt</option>
              <option value={14}>14 pt</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="pdf-lineheight" className="text-xs font-medium text-[#334155] block">
              Giãn dòng
            </label>
            <select
              id="pdf-lineheight"
              value={options.lineHeight}
              onChange={(e) =>
                onOptionsChange({
                  ...options,
                  lineHeight: Number(e.target.value) as PdfOptions["lineHeight"],
                })
              }
              className="w-full h-9 px-2.5 text-xs bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#1D4ED8] tabular-nums"
            >
              <option value={1.4}>1.4×</option>
              <option value={1.55}>1.55×</option>
              <option value={1.75}>1.75×</option>
            </select>
          </div>
        </div>

        {/* Margins */}
        <div className="space-y-1.5">
          <span className="text-xs font-medium text-[#334155] block">Lề trang</span>
          <div className="grid grid-cols-3 gap-1 p-1 bg-[#F1F5F9] rounded-lg">
            {(
              [
                ["narrow", "Hẹp"],
                ["normal", "Vừa"],
                ["wide", "Rộng"],
              ] as Array<[PdfMarginPreset, string]>
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => onOptionsChange({ ...options, margins: val })}
                className={`h-8 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  options.margins === val
                    ? "bg-white text-[#0F172A] shadow-sm"
                    : "text-[#64748B] hover:text-[#0F172A]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Checkboxes */}
        <div className="space-y-2.5 pt-2 border-t border-[#E2E8F0]">
          <label className="flex items-center gap-2.5 text-xs text-[#334155] cursor-pointer">
            <input
              type="checkbox"
              checked={options.showPageNumbers}
              onChange={(e) =>
                onOptionsChange({ ...options, showPageNumbers: e.target.checked })
              }
              className="w-4 h-4 rounded border-[#CBD5E1] accent-[#1D4ED8]"
            />
            Đánh số trang ở cuối
          </label>
          <label className="flex items-center gap-2.5 text-xs text-[#334155] cursor-pointer">
            <input
              type="checkbox"
              checked={options.showHeaderTitle}
              onChange={(e) =>
                onOptionsChange({ ...options, showHeaderTitle: e.target.checked })
              }
              className="w-4 h-4 rounded border-[#CBD5E1] accent-[#1D4ED8]"
            />
            Hiện tiêu đề tài liệu từ trang 2
          </label>
          <label className="flex items-start gap-2.5 text-xs text-[#334155] cursor-pointer">
            <input
              type="checkbox"
              checked={options.includeOriginalImages}
              onChange={(e) =>
                onOptionsChange({
                  ...options,
                  includeOriginalImages: e.target.checked,
                })
              }
              className="w-4 h-4 rounded border-[#CBD5E1] accent-[#1D4ED8] mt-0.5"
            />
            <span>Đính kèm ảnh chữ viết tay gốc ở cuối file PDF</span>
          </label>
        </div>

        {/* Actions */}
        <div className="pt-3 border-t border-[#E2E8F0] space-y-2">
          <button
            type="button"
            onClick={onExportPdf}
            disabled={targetPages.length === 0 || isExporting}
            className="w-full h-10 inline-flex items-center justify-center gap-2 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:bg-[#CBD5E1] disabled:cursor-not-allowed rounded-lg transition-colors cursor-pointer"
          >
            {isExporting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Download className="w-4 h-4" />
            )}
            {isExporting ? "Đang tạo PDF..." : "Tải file PDF"}
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            disabled={targetPages.length === 0}
            className="w-full h-9 inline-flex items-center justify-center gap-2 text-xs font-medium text-[#0F172A] bg-white border border-[#CBD5E1] hover:bg-[#F8FAFC] disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            In / Lưu bằng trình duyệt
          </button>
        </div>
      </aside>

      {/* Live Paper Sheet Preview Canvas */}
      <div className="print-only-container flex-1 overflow-y-auto workspace-scroll bg-[#EEF1F5] p-3 sm:p-8 lg:p-10">
        <div className="flex flex-col items-center gap-6 sm:gap-8">
          {targetPages.map((page, idx) => {
            const pageNum = idx + 1;
            return (
              <article
                key={page.id}
                className={`print-page-sheet bg-white border border-[#E2E8F0] shadow-sm flex flex-col justify-between w-full rounded-sm ${
                  options.pageSize === "A4"
                    ? "max-w-[740px] min-h-[520px] sm:min-h-[1046px]"
                    : "max-w-[760px] min-h-[520px] sm:min-h-[984px]"
                }`}
                style={{
                  fontFamily: fontCss,
                  padding: padCss,
                }}
              >
                <div>
                  {options.showHeaderTitle && pageNum > 1 && (
                    <div className="text-right text-[11px] text-[#94A3B8] mb-5">
                      {docTitle}
                    </div>
                  )}

                  {page.title.trim() && (
                    <h1
                      className={`font-bold text-[#0F172A] tracking-[-0.015em] ${
                        options.layoutStyle === "original"
                          ? "mb-3"
                          : "mb-4 pb-2.5 border-b border-[#CBD5E1]"
                      }`}
                      style={{
                        fontSize: `${Math.round(
                          previewFontPx + (options.layoutStyle === "original" ? 4.5 : 6)
                        )}px`,
                        lineHeight: 1.25,
                      }}
                    >
                      {page.title.trim()}
                    </h1>
                  )}

                  {page.blocks.length > 0 ? (
                    renderGroupedBlocks(
                      page.blocks,
                      previewFontPx,
                      options.lineHeight,
                      options.layoutStyle
                    )
                  ) : !page.title.trim() ? (
                    <p className="italic text-[#64748B] text-sm">
                      (Trang này chưa có văn bản đánh máy.)
                    </p>
                  ) : null}
                </div>

                {options.showPageNumbers && (
                  <div className="pt-8 text-center text-xs text-[#64748B] tabular-nums">
                    {pageNum} / {totalSheetCount}
                  </div>
                )}
              </article>
            );
          })}

          {options.includeOriginalImages &&
            targetPages.map((page, idx) => {
              const pageNum = targetPages.length + idx + 1;
              return (
                <article
                  key={`orig_${page.id}`}
                  className={`print-page-sheet bg-white border border-[#E2E8F0] shadow-sm flex flex-col justify-between w-full ${
                    options.pageSize === "A4" ? "max-w-[740px] min-h-[1046px]" : "max-w-[760px] min-h-[984px]"
                  }`}
                  style={{
                    fontFamily: fontCss,
                    padding: padCss,
                  }}
                >
                  <div className="flex flex-col flex-1">
                    <p className="text-xs text-[#64748B] mb-4">
                      Bản chụp gốc · Trang {idx + 1} ({page.fileName})
                    </p>
                    <div className="flex-1 flex items-center justify-center">
                      <img
                        src={page.originalDataUrl}
                        alt={`Bản chụp gốc trang ${idx + 1}`}
                        referrerPolicy="no-referrer"
                        className="max-w-full max-h-[820px] object-contain"
                        style={{
                          transform: `rotate(${page.rotation}deg)`,
                          filter: page.highContrast
                            ? "grayscale(100%) contrast(155%) brightness(106%)"
                            : "none",
                        }}
                      />
                    </div>
                  </div>
                  {options.showPageNumbers && (
                    <div className="pt-6 text-center text-xs text-[#64748B] tabular-nums">
                      {pageNum} / {totalSheetCount}
                    </div>
                  )}
                </article>
              );
            })}
        </div>
      </div>
    </div>
  );
}
