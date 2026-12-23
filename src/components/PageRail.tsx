import { useRef } from "react";
import { Plus, ArrowUp, ArrowDown, Trash2, Loader2, Play } from "lucide-react";
import { PageItem, countWordsInPage } from "../types/document";

interface PageRailProps {
  pages: PageItem[];
  activePageId: string;
  isBatchRunning: boolean;
  onSelectPage: (id: string) => void;
  onAddFiles: (files: FileList | File[]) => void;
  onMovePage: (id: string, direction: -1 | 1) => void;
  onDeletePage: (id: string) => void;
  onConvertAll: () => void;
}

function statusLabel(status: PageItem["status"]): string {
  switch (status) {
    case "processing":
      return "Đang đọc...";
    case "done":
      return "Đã xong";
    case "error":
      return "Lỗi";
    default:
      return "Chờ đọc";
  }
}

export function PageRail({
  pages,
  activePageId,
  isBatchRunning,
  onSelectPage,
  onAddFiles,
  onMovePage,
  onDeletePage,
  onConvertAll,
}: PageRailProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const pendingCount = pages.filter(
    (p) =>
      p.status === "pending" ||
      p.status === "error" ||
      (p.status === "done" && countWordsInPage(p) === 0)
  ).length;
  const doneCount = pages.filter((p) => p.status === "done" && countWordsInPage(p) > 0).length;

  return (
    <aside className="no-print w-full lg:w-[228px] bg-[#FAFAFB] border-b lg:border-b-0 lg:border-r border-[#E2E8F0] flex lg:flex-col shrink-0 min-h-0">
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            onAddFiles(e.target.files);
            e.target.value = "";
          }
        }}
      />

      {/* Header actions */}
      <div className="p-3 border-r lg:border-r-0 lg:border-b border-[#E2E8F0] flex lg:flex-col gap-2 shrink-0 items-center lg:items-stretch justify-between">
        <div className="hidden lg:flex items-center justify-between text-xs text-[#64748B]">
          <span className="font-medium text-[#0F172A]">Danh sách trang</span>
          <span className="tabular-nums">
            {doneCount > 0 ? `${doneCount}/${pages.length} xong` : `${pages.length} trang`}
          </span>
        </div>

        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium text-[#0F172A] bg-white border border-[#CBD5E1] hover:bg-[#F1F5F9] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Thêm ảnh
        </button>

        {pendingCount > 0 && (
          <button
            type="button"
            onClick={onConvertAll}
            disabled={isBatchRunning}
            className="inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isBatchRunning ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Play className="w-3.5 h-3.5" />
            )}
            Đọc tất cả ({pendingCount})
          </button>
        )}
      </div>

      {/* Thumbnails list */}
      <div className="flex-1 flex lg:flex-col gap-2 p-2.5 overflow-x-auto lg:overflow-x-hidden lg:overflow-y-auto workspace-scroll">
        {pages.map((page, index) => {
          const isActive = page.id === activePageId;
          return (
            <div
              key={page.id}
              onClick={() => onSelectPage(page.id)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onSelectPage(page.id);
                }
              }}
              className={`group relative flex lg:flex-col gap-2.5 lg:gap-2 p-2 rounded-lg border transition-colors shrink-0 min-w-[164px] max-w-[200px] lg:min-w-0 lg:max-w-none lg:w-full overflow-hidden cursor-pointer ${
                isActive
                  ? "bg-white border-[#1D4ED8]"
                  : "bg-white border-[#E2E8F0] hover:border-[#94A3B8]"
              }`}
            >
              <div className="w-12 h-16 lg:w-full lg:h-28 bg-[#F1F5F9] rounded overflow-hidden flex items-center justify-center shrink-0">
                <img
                  src={page.thumbnailDataUrl || page.originalDataUrl}
                  alt={`Trang ${index + 1}`}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                  style={{
                    transform: `rotate(${page.rotation}deg)`,
                    filter: page.highContrast
                      ? "grayscale(100%) contrast(155%) brightness(106%)"
                      : "none",
                  }}
                />
              </div>

              <div className="flex-1 min-w-0 flex flex-col justify-between gap-1">
                <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-0.5 lg:gap-1 min-w-0">
                  <span className="text-xs font-medium text-[#0F172A] tabular-nums whitespace-nowrap">
                    Trang {index + 1}
                  </span>
                  <span
                    className={`text-[11px] whitespace-nowrap truncate ${
                      page.status === "error"
                        ? "text-[#DC2626]"
                        : page.status === "done"
                          ? "text-[#15803D]"
                          : page.status === "processing"
                            ? "text-[#1D4ED8]"
                            : "text-[#64748B]"
                    }`}
                  >
                    {statusLabel(page.status)}
                  </span>
                </div>

                {/* Reorder / delete row */}
                <div
                  className="flex items-center justify-end gap-0.5 lg:opacity-0 lg:group-hover:opacity-100 lg:focus-within:opacity-100 transition-opacity"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    title="Chuyển lên"
                    disabled={index === 0}
                    onClick={() => onMovePage(page.id, -1)}
                    className="w-6 h-6 inline-flex items-center justify-center rounded text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowUp className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    title="Chuyển xuống"
                    disabled={index === pages.length - 1}
                    onClick={() => onMovePage(page.id, 1)}
                    className="w-6 h-6 inline-flex items-center justify-center rounded text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowDown className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    title="Xóa trang"
                    onClick={() => onDeletePage(page.id)}
                    className="w-6 h-6 inline-flex items-center justify-center rounded text-[#64748B] hover:text-[#DC2626] hover:bg-[#FEF2F2] cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </aside>
  );
}
