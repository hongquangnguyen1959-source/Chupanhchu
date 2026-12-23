import { useEffect, useRef, useState } from "react";
import {
  Copy,
  Check,
  FileDown,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Loader2,
  AlertCircle,
  Wand2,
  ScanText,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import {
  BlockType,
  ContentBlock,
  PageItem,
  blocksToPlainText,
  countWordsInPage,
  makeId,
} from "../types/document";
import {
  getTablePalacePlacement,
  lowercaseDiaChi,
  normalizeTable,
  parseHaoWithLabel,
  parseOuterHaoOrTrigram,
  parseTrigramSymbol,
  toggleHaoText,
} from "../utils/tableLayout";
import { polishBlocksTextLocally } from "../utils/streamParser";
import { HaoSymbol, TrigramSymbol } from "./HaoSymbol";

interface DocumentEditorPaneProps {
  pages: PageItem[];
  activePage: PageItem;
  editorScope: "all" | "current";
  scrollSignal: number;
  isPolishing: boolean;
  streamingTexts: Record<string, string>;
  elapsedSecondsMap: Record<string, number>;
  onEditorScopeChange: (scope: "all" | "current") => void;
  onSelectPage: (pageId: string) => void;
  onCancelTranscribe: (pageId: string) => void;
  onUpdateTitle: (pageId: string, title: string) => void;
  onUpdateBlocks: (pageId: string, blocks: ContentBlock[]) => void;
  onTranscribe: (pageId: string) => void;
  onPolish: (pageId: string, mode: "spelling" | "clean" | "formal") => void;
  onGoToPreview: () => void;
}

const BLOCK_TYPE_OPTIONS: Array<{ value: BlockType; label: string }> = [
  { value: "heading", label: "Tiêu đề lớn" },
  { value: "subheading", label: "Tiêu đề phụ" },
  { value: "paragraph", label: "Đoạn văn" },
  { value: "list_item", label: "Gạch đầu dòng" },
  { value: "quote", label: "Trích dẫn" },
  { value: "table", label: "Bảng" },
];

function AutoResizeTextarea({
  value,
  onChange,
  placeholder,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className: string;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);

  return (
    <textarea
      ref={ref}
      value={value}
      rows={1}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      className={`w-full resize-none overflow-hidden bg-transparent border-0 focus:outline-none focus:ring-0 ${className}`}
    />
  );
}

interface PageSectionProps {
  page: PageItem;
  pageNumber: number;
  isMultiPage: boolean;
  isActivePage: boolean;
  streamingText?: string;
  elapsedSeconds: number;
  activeBlockId: string | null;
  onSetActiveBlockId: (id: string | null) => void;
  onActivatePage: () => void;
  onCancelTranscribe: () => void;
  onUpdateTitle: (title: string) => void;
  onUpdateBlocks: (blocks: ContentBlock[]) => void;
  onTranscribe: () => void;
  sectionRef?: (el: HTMLDivElement | null) => void;
}

function PageEditorSection({
  page,
  pageNumber,
  isMultiPage,
  isActivePage,
  streamingText,
  elapsedSeconds,
  activeBlockId,
  onSetActiveBlockId,
  onActivatePage,
  onCancelTranscribe,
  onUpdateTitle,
  onUpdateBlocks,
  onTranscribe,
  sectionRef,
}: PageSectionProps) {
  const [showUncertain, setShowUncertain] = useState(false);

  const wordCount = countWordsInPage(page);
  const hasContent = Boolean(page.title.trim()) || page.blocks.length > 0;

  const addBlock = (type: BlockType) => {
    onActivatePage();
    const newBlock: ContentBlock =
      type === "table"
        ? {
            id: makeId("blk"),
            type: "table",
            text: "",
            rows: [
              ["Cột 1", "Cột 2"],
              ["", ""],
            ],
          }
        : {
            id: makeId("blk"),
            type,
            text: "",
          };
    onUpdateBlocks([...page.blocks, newBlock]);
  };

  const updateBlockText = (id: string, text: string) => {
    onUpdateBlocks(page.blocks.map((b) => (b.id === id ? { ...b, text } : b)));
  };

  const updateBlockType = (id: string, type: BlockType) => {
    onUpdateBlocks(
      page.blocks.map((b) => {
        if (b.id !== id) return b;
        if (type === "table" && (!b.rows || b.rows.length === 0)) {
          return { ...b, type, rows: [["Cột 1", "Cột 2"], [b.text, ""]] };
        }
        return { ...b, type };
      })
    );
  };

  const updateTableCell = (id: string, rIdx: number, cIdx: number, val: string) => {
    onUpdateBlocks(
      page.blocks.map((b) => {
        if (b.id !== id || !b.rows) return b;
        const rows = b.rows.map((row, ri) =>
          ri === rIdx ? row.map((cell, ci) => (ci === cIdx ? val : cell)) : row
        );
        return { ...b, rows };
      })
    );
  };

  const addTableRow = (id: string) => {
    onUpdateBlocks(
      page.blocks.map((b) => {
        if (b.id !== id || !b.rows) return b;
        const cols = Math.max(...b.rows.map((r) => r.length), 1);
        return { ...b, rows: [...b.rows, Array(cols).fill("")] };
      })
    );
  };

  const addTableColumn = (id: string) => {
    onUpdateBlocks(
      page.blocks.map((b) => {
        if (b.id !== id || !b.rows) return b;
        return { ...b, rows: b.rows.map((r) => [...r, ""]) };
      })
    );
  };

  const addTableColumnLeft = (id: string) => {
    onUpdateBlocks(
      page.blocks.map((b) => {
        if (b.id !== id || !b.rows) return b;
        return { ...b, rows: b.rows.map((r) => ["", ...r]) };
      })
    );
  };

  const toggleTableHeader = (id: string) => {
    onUpdateBlocks(
      page.blocks.map((b) => {
        if (b.id !== id) return b;
        const norm = normalizeTable(b.rows, b.hasHeader);
        return { ...b, hasHeader: !norm.hasHeader };
      })
    );
  };

  const cleanTable = (id: string) => {
    onUpdateBlocks(
      page.blocks.map((b) => {
        if (b.id !== id || !b.rows) return b;
        const norm = normalizeTable(b.rows);
        return norm.rows.length > 0
          ? { ...b, rows: norm.rows, hasHeader: norm.hasHeader }
          : b;
      })
    );
  };

  const moveBlock = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= page.blocks.length) return;
    const next = [...page.blocks];
    const [item] = next.splice(index, 1);
    next.splice(target, 0, item);
    onUpdateBlocks(next);
  };

  const removeBlock = (id: string) => {
    onUpdateBlocks(page.blocks.filter((b) => b.id !== id));
  };

  return (
    <article
      ref={sectionRef}
      onFocusCapture={onActivatePage}
      onClick={onActivatePage}
      className={
        isMultiPage
          ? `scroll-mt-4 pb-7 mb-7 border-b border-[#E2E8F0] last:border-b-0 last:mb-0 last:pb-2 rounded-lg transition-colors ${
              isActivePage ? "" : ""
            }`
          : ""
      }
    >
      {isMultiPage && (
        <div className="flex items-center justify-between gap-2 mb-3 pb-1.5 border-b border-[#F1F5F9]">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`text-xs font-semibold tabular-nums whitespace-nowrap ${
                isActivePage ? "text-[#1D4ED8]" : "text-[#0F172A]"
              }`}
            >
              Trang {pageNumber}
            </span>
            <span className="text-[#CBD5E1]" aria-hidden="true">·</span>
            <span className="text-xs text-[#64748B] truncate">
              {page.status === "processing"
                ? "Đang nhận diện..."
                : page.status === "error"
                  ? "Chưa đọc được"
                  : hasContent
                    ? `${wordCount} từ`
                    : "Chờ đọc"}
            </span>
          </div>
          {page.status === "done" && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onTranscribe();
              }}
              className="text-[11px] font-medium text-[#64748B] hover:text-[#1D4ED8] whitespace-nowrap shrink-0 cursor-pointer"
            >
              Đọc lại
            </button>
          )}
        </div>
      )}

      {page.status === "processing" && (
        <div className="py-4 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-medium text-[#1D4ED8] min-w-0">
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              <span className="truncate">
                {streamingText ? "Đang xuất văn bản..." : "Đang nhận diện chữ viết..."}
              </span>
              {elapsedSeconds > 0 && (
                <span className="text-xs font-mono tabular-nums text-[#64748B] shrink-0">
                  {elapsedSeconds}s
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onCancelTranscribe();
              }}
              className="px-2.5 py-1 text-xs font-medium text-[#475569] bg-[#F1F5F9] hover:bg-[#E2E8F0] hover:text-[#0F172A] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Hủy
            </button>
          </div>

          {streamingText ? (
            <div className="text-[15px] leading-[1.65] text-[#1E293B] whitespace-pre-wrap break-words">
              {streamingText}
            </div>
          ) : (
            <div className="space-y-3 animate-pulse pt-2">
              <div className="h-7 bg-[#F1F5F9] rounded w-2/3" />
              <div className="h-4 bg-[#F1F5F9] rounded w-full" />
              <div className="h-4 bg-[#F1F5F9] rounded w-11/12" />
              <div className="h-4 bg-[#F1F5F9] rounded w-4/5" />
            </div>
          )}
        </div>
      )}

      {page.status === "error" && (
        <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-4 my-2">
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-[#DC2626] shrink-0 mt-0.5" />
            <div className="space-y-2 flex-1">
              <p className="text-sm font-semibold text-[#991B1B]">
                Chưa thể chuyển đổi ảnh này
              </p>
              <p className="text-sm text-[#7F1D1D] leading-relaxed">
                {page.errorMessage || "Vui lòng kiểm tra chất lượng ảnh và thử lại."}
              </p>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onTranscribe();
                }}
                className="inline-flex items-center gap-1.5 mt-1 px-3.5 py-1.5 text-xs font-medium text-white bg-[#DC2626] hover:bg-[#B91C1C] rounded-md transition-colors cursor-pointer"
              >
                <ScanText className="w-3.5 h-3.5" />
                Thử nhận diện lại
              </button>
            </div>
          </div>
        </div>
      )}

      {page.status === "pending" && !hasContent && (
        <div className={`${isMultiPage ? "py-6" : "py-14"} text-center space-y-3`}>
          <p className="text-sm font-semibold text-[#0F172A]">
            Trang này chưa được chuyển đổi
          </p>
          {!isMultiPage && (
            <p className="text-sm text-[#64748B] max-w-md mx-auto leading-relaxed">
              Bạn có thể xoay ảnh hoặc bật Tăng nét mực bên trái nếu chữ mờ, sau đó bấm Nhận diện
              chữ để chuyển thành văn bản đánh máy.
            </p>
          )}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onTranscribe();
            }}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors cursor-pointer"
          >
            <ScanText className="w-4 h-4" />
            Nhận diện chữ viết tay
          </button>
        </div>
      )}

      {(page.status === "done" || hasContent) && page.status !== "processing" && (
        <div className="space-y-4">
          {!isMultiPage && (
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#64748B]">
              <span>{page.detectedLanguage || "Tiếng Việt"}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{wordCount} từ</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{page.blocks.length} khối nội dung</span>
            </div>
          )}

          {page.uncertainWords.length > 0 && (
            <div className="rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-2.5">
              <button
                type="button"
                onClick={() => setShowUncertain((v) => !v)}
                className="w-full flex items-center justify-between gap-2 text-xs font-medium text-[#92400E] cursor-pointer"
              >
                <span>
                  Có {page.uncertainWords.length} từ viết tay mờ nên rà soát lại
                </span>
                {showUncertain ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
              {showUncertain && (
                <ul className="mt-2 pt-2 border-t border-[#FDE68A] space-y-1 text-xs text-[#78350F]">
                  {page.uncertainWords.map((u, idx) => (
                    <li key={idx}>
                      <span className="font-semibold">{u.word}</span>
                      {u.suggestion ? ` — gợi ý: ${u.suggestion}` : ""}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* Editable Title */}
          <input
            type="text"
            value={page.title}
            onChange={(e) => onUpdateTitle(e.target.value)}
            placeholder="Tiêu đề trang (tùy chọn)"
            className="w-full text-xl sm:text-2xl font-semibold tracking-[-0.02em] text-[#0F172A] placeholder:text-[#94A3B8] bg-transparent border-0 border-b border-transparent focus:border-[#CBD5E1] pb-1.5 focus:outline-none"
          />

          {/* Blocks List */}
          <div className="space-y-2.5">
            {page.blocks.map((block, index) => {
              const isBlockActive = activeBlockId === block.id;
              const normalizedTable =
                block.type === "table" && block.rows
                  ? normalizeTable(block.rows, block.hasHeader)
                  : null;

              return (
                <div
                  key={block.id}
                  onFocusCapture={() => onSetActiveBlockId(block.id)}
                  onClick={() => onSetActiveBlockId(block.id)}
                  className={`group relative rounded-lg px-2 py-1 -mx-2 transition-colors ${
                    isBlockActive ? "bg-[#F8FAFC]" : "hover:bg-[#F8FAFC]"
                  }`}
                >
                  {/* Compact block controls */}
                  <div
                    className={`flex items-center justify-between gap-2 mb-0.5 transition-opacity ${
                      isBlockActive
                        ? "opacity-100 h-6"
                        : "opacity-0 h-0 overflow-hidden group-hover:opacity-100 group-hover:h-6 group-focus-within:opacity-100 group-focus-within:h-6"
                    }`}
                  >
                    <select
                      value={block.type}
                      aria-label="Loại khối văn bản"
                      onChange={(e) => updateBlockType(block.id, e.target.value as BlockType)}
                      className="text-[11px] font-medium text-[#64748B] bg-transparent hover:text-[#0F172A] cursor-pointer focus:outline-none"
                    >
                      {BLOCK_TYPE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>

                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        title="Lên trên"
                        disabled={index === 0}
                        onClick={() => moveBlock(index, -1)}
                        className="w-6 h-6 inline-flex items-center justify-center rounded text-[#64748B] hover:text-[#0F172A] hover:bg-[#E2E8F0] disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        title="Xuống dưới"
                        disabled={index === page.blocks.length - 1}
                        onClick={() => moveBlock(index, 1)}
                        className="w-6 h-6 inline-flex items-center justify-center rounded text-[#64748B] hover:text-[#0F172A] hover:bg-[#E2E8F0] disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowDown className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        title="Xóa khối"
                        onClick={() => removeBlock(block.id)}
                        className="w-6 h-6 inline-flex items-center justify-center rounded text-[#64748B] hover:text-[#DC2626] hover:bg-[#FEF2F2] cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>

                  {/* Block input */}
                  {block.type === "table" && block.rows ? (
                    <div className="space-y-1.5 my-1">
                      <div className="w-fit max-w-full overflow-x-auto workspace-scroll border border-[#CBD5E1] rounded-lg bg-white">
                        <table className="w-auto border-collapse text-[12.5px] leading-tight">
                          <tbody>
                            {(() => {
                              const rawColCount = Math.max(...block.rows!.map((r) => r.length), 0);
                              const haoCounts = Array.from({ length: rawColCount }, (_, ci) =>
                                block.rows!.filter((r) =>
                                  Boolean(parseHaoWithLabel(r[ci] ?? ""))
                                ).length
                              );
                              const maxHaoCount = Math.max(...haoCounts, 0);
                              const mainRawHaoCol =
                                maxHaoCount >= 2 ? haoCounts.findIndex((c) => c === maxHaoCount) : -1;
                              const placement = getTablePalacePlacement(
                                block.rows!,
                                Boolean(normalizedTable?.hasHeader),
                                mainRawHaoCol
                              );

                              return block.rows!.map((row, rIdx) => {
                                const isHeaderRow = Boolean(normalizedTable?.hasHeader && rIdx === 0);
                                const isZebra = !isHeaderRow && rIdx % 2 === 1;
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
                                      isHeaderRow
                                        ? "bg-[#F1F5F9] font-semibold text-[#0F172A]"
                                        : isZebra
                                          ? "bg-[#F8FAFC]/70 text-[#1E293B]"
                                          : "bg-white text-[#1E293B]"
                                    }
                                  >
                                    {placement?.mode === "prepend-col" && !inPalaceSpan && (
                                      isPalaceStart ? (
                                        <td
                                          rowSpan={placement.rowCount}
                                          title={`Họ quẻ: ${placement.palace.name} (${placement.palace.symbol})`}
                                          className="border-b border-r border-[#E2E8F0] px-2 py-1 align-middle bg-white"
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
                                        <td className="border-b border-r border-[#E2E8F0] px-1" />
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
                                              className="border-b border-r border-[#E2E8F0] px-2 py-1 align-middle bg-white"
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
                                            className="border-b border-r border-[#E2E8F0] px-1"
                                          />
                                        );
                                      }
                                      const isHaoCol =
                                        maxHaoCount >= 5
                                          ? haoCounts[cIdx] >= 5
                                          : haoCounts[cIdx] >= 2;
                                      const isLeftOfHao = mainRawHaoCol !== -1 && cIdx < mainRawHaoCol;
                                      const rawParsedHao =
                                        !isHeaderRow && isHaoCol ? parseHaoWithLabel(cell) : null;
                                      // Avoid showing a duplicate trigram glyph inside a hào label when col 0 already displays it
                                      const parsedHao = rawParsedHao
                                        ? (() => {
                                            const stripped = placement
                                              ? parseTrigramSymbol(rawParsedHao.label)
                                              : null;
                                            const cleanLabel = lowercaseDiaChi(
                                              stripped ? stripped.label : rawParsedHao.label
                                            );
                                            return { ...rawParsedHao, label: cleanLabel };
                                          })()
                                        : null;
                                      const rawOuterSymbol =
                                        !isHeaderRow && isLeftOfHao
                                          ? parseOuterHaoOrTrigram(cell)
                                          : null;
                                      const outerSymbol =
                                        rawOuterSymbol && placement && rawOuterSymbol.trigram
                                          ? null
                                          : rawOuterSymbol;
                                      // If a non-merged cell still contains a stray trigram glyph while placement displays it in col 0, strip it in view
                                      const rawDisplayText =
                                        placement && isLeftOfHao && parseTrigramSymbol(cell)
                                          ? parseTrigramSymbol(cell)!.label
                                          : cell;
                                      const displayText = isHeaderRow
                                        ? rawDisplayText
                                        : lowercaseDiaChi(rawDisplayText);
                                      const isShortCol =
                                        block.rows!.every((r) => (r[cIdx] ?? "").trim().length <= 10);
                                      return (
                                        <td
                                          key={cIdx}
                                          className="border-b border-r last:border-r-0 border-[#E2E8F0] p-0 align-middle whitespace-nowrap"
                                        >
                                          {parsedHao ? (
                                            <div className="flex items-center justify-end gap-1 px-1">
                                              {parsedHao.label && (
                                                <span className="text-[12px] font-semibold text-[#0F172A] whitespace-nowrap select-text">
                                                  {parsedHao.label}
                                                </span>
                                              )}
                                              <div className="shrink-0 flex items-center justify-center">
                                                <HaoSymbol
                                                  hao={parsedHao.hao}
                                                  width={30}
                                                  thickness={4.6}
                                                  onClick={() =>
                                                    updateTableCell(
                                                      block.id,
                                                      rIdx,
                                                      cIdx,
                                                      toggleHaoText(cell)
                                                    )
                                                  }
                                                />
                                              </div>
                                            </div>
                                          ) : outerSymbol ? (
                                            <div className="flex items-center justify-end gap-1 px-1.5 py-0.5">
                                              {outerSymbol.label && (
                                                <span className="text-[12px] font-semibold text-[#0F172A] whitespace-nowrap select-text">
                                                  {outerSymbol.label}
                                                </span>
                                              )}
                                              {outerSymbol.trigram ? (
                                                <TrigramSymbol
                                                  bars={outerSymbol.trigram}
                                                  width={20}
                                                  thickness={2.8}
                                                  gap={2.2}
                                                />
                                              ) : outerSymbol.hao ? (
                                                <HaoSymbol
                                                  hao={outerSymbol.hao}
                                                  width={24}
                                                  thickness={4}
                                                  onClick={() =>
                                                    updateTableCell(
                                                      block.id,
                                                      rIdx,
                                                      cIdx,
                                                      toggleHaoText(cell)
                                                    )
                                                  }
                                                />
                                              ) : null}
                                            </div>
                                          ) : (
                                            <div className="inline-grid relative min-w-[20px] w-full">
                                              <span
                                                aria-hidden="true"
                                                className="invisible whitespace-pre px-1.5 py-1 col-start-1 row-start-1"
                                              >
                                                {displayText || " "}
                                              </span>
                                              <input
                                                type="text"
                                                size={1}
                                                value={displayText}
                                                onChange={(e) =>
                                                  updateTableCell(block.id, rIdx, cIdx, e.target.value)
                                                }
                                                className={`col-start-1 row-start-1 min-w-0 w-full h-full px-1.5 py-1 bg-transparent focus:outline-none focus:bg-[#EFF6FF] ${
                                                  isShortCol ? "text-center" : "text-left"
                                                } ${isHaoCol && displayText ? "font-semibold text-[#0F172A]" : ""}`}
                                              />
                                            </div>
                                          )}
                                        </td>
                                      );
                                    })}
                                  </tr>
                                );
                              });
                            })()}
                          </tbody>
                        </table>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#64748B]">
                        <button
                          type="button"
                          onClick={() => addTableRow(block.id)}
                          className="font-medium text-[#1D4ED8] hover:text-[#1E40AF] cursor-pointer"
                        >
                          + Hàng
                        </button>
                        <button
                          type="button"
                          onClick={() => addTableColumnLeft(block.id)}
                          className="font-medium text-[#1D4ED8] hover:text-[#1E40AF] cursor-pointer"
                        >
                          + Cột trái
                        </button>
                        <button
                          type="button"
                          onClick={() => addTableColumn(block.id)}
                          className="font-medium text-[#1D4ED8] hover:text-[#1E40AF] cursor-pointer"
                        >
                          + Cột phải
                        </button>
                        <button
                          type="button"
                          onClick={() => cleanTable(block.id)}
                          className="hover:text-[#0F172A] cursor-pointer"
                        >
                          Gọn bảng
                        </button>
                        <label className="inline-flex items-center gap-1.5 cursor-pointer hover:text-[#0F172A]">
                          <input
                            type="checkbox"
                            checked={Boolean(normalizedTable?.hasHeader)}
                            onChange={() => toggleTableHeader(block.id)}
                            className="w-3 h-3 accent-[#1D4ED8]"
                          />
                          <span>Dòng đầu làm tiêu đề</span>
                        </label>
                      </div>
                    </div>
                  ) : block.type === "list_item" ? (
                    <div className="flex items-start gap-2.5 pl-1">
                      <span
                        aria-hidden="true"
                        className="text-[#475569] text-[15px] leading-[1.6] select-none"
                      >
                        •
                      </span>
                      <AutoResizeTextarea
                        value={block.text}
                        onChange={(val) => updateBlockText(block.id, val)}
                        placeholder="Nội dung mục danh sách..."
                        className="text-[15px] leading-[1.6] text-[#1E293B]"
                      />
                    </div>
                  ) : block.type === "heading" ? (
                    <AutoResizeTextarea
                      value={block.text}
                      onChange={(val) => updateBlockText(block.id, val)}
                      placeholder="Tiêu đề lớn..."
                      className="text-[16.5px] font-bold leading-[1.32] text-[#0F172A] pt-2 pb-1 border-b border-[#E2E8F0]"
                    />
                  ) : block.type === "subheading" ? (
                    <AutoResizeTextarea
                      value={block.text}
                      onChange={(val) => updateBlockText(block.id, val)}
                      placeholder="Tiêu đề phụ..."
                      className="text-[15px] font-semibold leading-[1.38] text-[#1E293B] pt-1"
                    />
                  ) : block.type === "quote" ? (
                    <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-md px-3.5 py-2.5">
                      <AutoResizeTextarea
                        value={block.text}
                        onChange={(val) => updateBlockText(block.id, val)}
                        placeholder="Đoạn trích dẫn..."
                        className="text-[14px] italic leading-[1.55] text-[#334155]"
                      />
                    </div>
                  ) : (
                    <AutoResizeTextarea
                      value={block.text}
                      onChange={(val) => updateBlockText(block.id, val)}
                      placeholder="Nhập nội dung đoạn văn..."
                      className="text-[14.5px] leading-[1.55] text-[#1E293B]"
                    />
                  )}
                </div>
              );
            })}
          </div>

          {/* Add Block Controls */}
          <div className="pt-3 mt-3 border-t border-[#F1F5F9] flex flex-wrap items-center gap-2">
            <span className="text-xs text-[#64748B] mr-1">Thêm khối:</span>
            {(
              [
                ["paragraph", "Đoạn văn"],
                ["list_item", "Danh sách"],
                ["heading", "Tiêu đề"],
                ["quote", "Trích dẫn"],
                ["table", "Bảng"],
              ] as Array<[BlockType, string]>
            ).map(([type, label]) => (
              <button
                key={type}
                type="button"
                onClick={() => addBlock(type)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#475569] bg-[#F1F5F9] hover:bg-[#E2E8F0] hover:text-[#0F172A] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                {label}
              </button>
            ))}
          </div>
        </div>
      )}
    </article>
  );
}

export function DocumentEditorPane({
  pages,
  activePage,
  editorScope,
  scrollSignal,
  isPolishing,
  streamingTexts,
  elapsedSecondsMap,
  onEditorScopeChange,
  onSelectPage,
  onCancelTranscribe,
  onUpdateTitle,
  onUpdateBlocks,
  onTranscribe,
  onPolish,
  onGoToPreview,
}: DocumentEditorPaneProps) {
  const [copied, setCopied] = useState(false);
  const [polishMenuOpen, setPolishMenuOpen] = useState(false);
  const [activeBlockId, setActiveBlockId] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const sectionRefs = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setPolishMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  // Scroll the selected page section into view when the user picks a page from the PageRail
  useEffect(() => {
    if (scrollSignal === 0 || editorScope !== "all") return;
    const el = sectionRefs.current[activePage.id];
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [scrollSignal, activePage.id, editorScope]);

  const showAllPages = pages.length > 1 && editorScope === "all";
  const visiblePages = showAllPages ? pages : [activePage];

  const totalWordCount = visiblePages.reduce((sum, p) => sum + countWordsInPage(p), 0);
  const hasAnyContent = visiblePages.some(
    (p) => Boolean(p.title.trim()) || p.blocks.length > 0
  );
  const activePageNumber = Math.max(
    1,
    pages.findIndex((p) => p.id === activePage.id) + 1
  );

  const combinedPlainText = () =>
    visiblePages
      .map((p, idx) => {
        const body = blocksToPlainText(p.title, p.blocks);
        if (!body) return "";
        if (!showAllPages) return body;
        const pageNo = pages.findIndex((item) => item.id === p.id) + 1 || idx + 1;
        return `--- Trang ${pageNo} ---\n${body}`;
      })
      .filter(Boolean)
      .join("\n\n");

  const handleCopy = async () => {
    const text = combinedPlainText();
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback ignored
    }
  };

  const handleDownloadTxt = () => {
    const text = combinedPlainText();
    if (!text) return;
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    const firstTitle =
      visiblePages.find((p) => p.title.trim())?.title.trim() ||
      activePage.fileName.replace(/\.[^.]+$/, "") ||
      "van-ban";
    const safeName = firstTitle.replace(/[<>:"/\\|?*]+/g, "-");
    a.download = `${safeName}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleLocalPolish = () => {
    if (showAllPages) {
      visiblePages.forEach((p) => {
        if (p.blocks.length > 0) {
          onUpdateBlocks(p.id, polishBlocksTextLocally(p.blocks));
        }
      });
    } else {
      onUpdateBlocks(activePage.id, polishBlocksTextLocally(activePage.blocks));
    }
  };

  return (
    <section className="flex flex-col h-full min-h-0 bg-white">
      {/* Editor Toolbar */}
      <div className="h-11 px-3 border-b border-[#E2E8F0] flex items-center justify-between gap-2 shrink-0 overflow-x-auto">
        <div className="flex items-center gap-1 shrink-0">
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              disabled={!hasAnyContent || isPolishing || activePage.status === "processing"}
              onClick={() => setPolishMenuOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md text-xs font-medium text-[#0F172A] hover:bg-[#F1F5F9] disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isPolishing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#1D4ED8]" />
              ) : (
                <Wand2 className="w-3.5 h-3.5 text-[#1D4ED8]" />
              )}
              {isPolishing ? "Đang chuẩn hóa..." : "Chuẩn hóa văn bản"}
              <ChevronDown className="w-3 h-3 text-[#64748B]" />
            </button>

            {polishMenuOpen && (
              <div className="absolute left-0 top-9 w-60 bg-white border border-[#E2E8F0] rounded-lg shadow-lg py-1 z-30">
                <button
                  type="button"
                  onClick={() => {
                    setPolishMenuOpen(false);
                    handleLocalPolish();
                  }}
                  className="w-full text-left px-3 py-2 hover:bg-[#F8FAFC] border-b border-[#F1F5F9] cursor-pointer"
                >
                  <p className="text-xs font-medium text-[#1D4ED8]">Nối dòng liền & viết hoa đầu dòng</p>
                  <p className="text-[11px] text-[#64748B] mt-0.5">
                    {showAllPages ? "Áp dụng ngay cho tất cả trang" : "Sửa ngay tức thì, giữ nguyên chữ gốc"}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPolishMenuOpen(false);
                    onPolish(activePage.id, "spelling");
                  }}
                  className="w-full text-left px-3 py-2 hover:bg-[#F8FAFC] cursor-pointer"
                >
                  <p className="text-xs font-medium text-[#0F172A]">Sửa chính tả & dấu tiếng Việt</p>
                  <p className="text-[11px] text-[#64748B] mt-0.5">Áp dụng cho trang {activePageNumber}</p>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPolishMenuOpen(false);
                    onPolish(activePage.id, "clean");
                  }}
                  className="w-full text-left px-3 py-2 hover:bg-[#F8FAFC] cursor-pointer"
                >
                  <p className="text-xs font-medium text-[#0F172A]">Làm gọn câu chữ & ngắt đoạn</p>
                  <p className="text-[11px] text-[#64748B] mt-0.5">Nối các dòng bị gãy do chụp ảnh</p>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPolishMenuOpen(false);
                    onPolish(activePage.id, "formal");
                  }}
                  className="w-full text-left px-3 py-2 hover:bg-[#F8FAFC] cursor-pointer"
                >
                  <p className="text-xs font-medium text-[#0F172A]">Biên tập văn phong trang trọng</p>
                  <p className="text-[11px] text-[#64748B] mt-0.5">Phù hợp báo cáo, tài liệu gửi đi</p>
                </button>
              </div>
            )}
          </div>

          <span className="w-px h-4 bg-[#E2E8F0] mx-1" aria-hidden="true" />

          <button
            type="button"
            onClick={handleCopy}
            disabled={!hasAnyContent}
            className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md text-xs font-medium text-[#475569] hover:text-[#0F172A] hover:bg-[#F1F5F9] disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-[#15803D]" />
                <span className="text-[#15803D]">Đã sao chép</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Sao chép</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleDownloadTxt}
            disabled={!hasAnyContent}
            title="Tải văn bản thuần (.txt)"
            className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md text-xs font-medium text-[#475569] hover:text-[#0F172A] hover:bg-[#F1F5F9] disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileDown className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">.txt</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onGoToPreview}
          disabled={!hasAnyContent}
          className="text-xs font-medium text-[#1D4ED8] hover:text-[#1E40AF] disabled:text-[#94A3B8] disabled:cursor-not-allowed whitespace-nowrap shrink-0 px-2 py-1 cursor-pointer"
        >
          Xem trước PDF
        </button>
      </div>

      {/* Multi-page view switch */}
      {pages.length > 1 && (
        <div className="px-4 sm:px-9 py-2 border-b border-[#F1F5F9] bg-[#FAFAFB] flex items-center justify-between gap-2 shrink-0">
          <div className="inline-flex items-center gap-1 p-0.5 bg-[#EEF1F5] rounded-md">
            <button
              type="button"
              onClick={() => onEditorScopeChange("all")}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                editorScope === "all"
                  ? "bg-white text-[#0F172A] shadow-sm"
                  : "text-[#64748B] hover:text-[#0F172A]"
              }`}
            >
              Tất cả ({pages.length} trang)
            </button>
            <button
              type="button"
              onClick={() => onEditorScopeChange("current")}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                editorScope === "current"
                  ? "bg-white text-[#0F172A] shadow-sm"
                  : "text-[#64748B] hover:text-[#0F172A]"
              }`}
            >
              Chỉ trang {activePageNumber}
            </button>
          </div>
          <span className="text-[11px] text-[#64748B] tabular-nums hidden sm:inline">
            {totalWordCount} từ
          </span>
        </div>
      )}

      {/* Main Editor Body */}
      <div className="flex-1 overflow-y-auto workspace-scroll px-5 sm:px-9 py-6">
        <div className="max-w-[680px] mx-auto">
          {visiblePages.map((p) => {
            const pageNum = pages.findIndex((item) => item.id === p.id) + 1;
            return (
              <PageEditorSection
                key={p.id}
                page={p}
                pageNumber={pageNum}
                isMultiPage={showAllPages}
                isActivePage={p.id === activePage.id}
                streamingText={streamingTexts[p.id]}
                elapsedSeconds={elapsedSecondsMap[p.id] ?? 0}
                activeBlockId={activeBlockId}
                onSetActiveBlockId={setActiveBlockId}
                onActivatePage={() => {
                  if (p.id !== activePage.id) {
                    onSelectPage(p.id);
                  }
                }}
                onCancelTranscribe={() => onCancelTranscribe(p.id)}
                onUpdateTitle={(title) => onUpdateTitle(p.id, title)}
                onUpdateBlocks={(blocks) => onUpdateBlocks(p.id, blocks)}
                onTranscribe={() => onTranscribe(p.id)}
                sectionRef={(el) => {
                  sectionRefs.current[p.id] = el;
                }}
              />
            );
          })}
        </div>
      </div>

      {/* Subtle status line */}
      <div className="h-8 px-4 border-t border-[#E2E8F0] flex items-center justify-between gap-3 text-xs text-[#64748B] shrink-0">
        <span className="tabular-nums">
          {showAllPages ? `${totalWordCount} từ · ${pages.length} trang` : `${totalWordCount} từ`}
        </span>
        <span>Tự động lưu trên trình duyệt</span>
      </div>
    </section>
  );
}
