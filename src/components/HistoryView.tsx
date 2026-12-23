import { useState } from "react";
import { Search, Trash2, FolderOpen, FileText } from "lucide-react";
import { SavedDocument } from "../types/document";

interface HistoryViewProps {
  items: SavedDocument[];
  onOpenDocument: (doc: SavedDocument) => void;
  onDeleteDocument: (id: string) => void;
  onStartNew: () => void;
}

function formatDateVi(iso: string): string {
  try {
    return new Intl.DateTimeFormat("vi-VN", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function HistoryView({
  items,
  onOpenDocument,
  onDeleteDocument,
  onStartNew,
}: HistoryViewProps) {
  const [query, setQuery] = useState("");

  const filtered = items.filter((item) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      item.name.toLowerCase().includes(q) ||
      item.previewText.toLowerCase().includes(q)
    );
  });

  return (
    <main className="flex-1 overflow-y-auto workspace-scroll px-5 sm:px-8 lg:px-12 py-8">
      <div className="max-w-[1000px] mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-[-0.02em] text-[#0F172A]">
              Lịch sử chuyển đổi
            </h1>
            <p className="text-sm text-[#64748B] mt-1">
              Các tài liệu đã xử lý được lưu trực tiếp trên trình duyệt của bạn.
            </p>
          </div>

          {items.length > 0 && (
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Tìm theo tiêu đề hoặc nội dung..."
                className="w-full h-9 pl-9 pr-3 text-sm bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>
          )}
        </div>

        {items.length === 0 ? (
          <div className="bg-white border border-[#E2E8F0] rounded-xl py-16 px-6 text-center space-y-3">
            <FileText className="w-8 h-8 text-[#94A3B8] mx-auto" />
            <p className="text-base font-semibold text-[#0F172A]">Chưa có tài liệu nào được lưu</p>
            <p className="text-sm text-[#64748B] max-w-sm mx-auto">
              Sau khi chuyển đổi ảnh chữ viết tay sang văn bản đánh máy, tài liệu sẽ tự động xuất
              hiện tại đây để bạn mở lại hoặc xuất PDF bất cứ lúc nào.
            </p>
            <div className="pt-2">
              <button
                type="button"
                onClick={onStartNew}
                className="inline-flex items-center px-4 py-2 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors cursor-pointer"
              >
                Tạo tài liệu mới
              </button>
            </div>
          </div>
        ) : filtered.length === 0 ? (
          <div className="bg-white border border-[#E2E8F0] rounded-xl py-12 text-center text-sm text-[#64748B]">
            Không tìm thấy tài liệu phù hợp với từ khóa "{query}".
          </div>
        ) : (
          <div className="bg-white border border-[#E2E8F0] rounded-xl divide-y divide-[#E2E8F0] overflow-hidden">
            {filtered.map((doc) => (
              <div
                key={doc.id}
                className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center gap-4 hover:bg-[#F8FAFC] transition-colors"
              >
                <div className="w-12 h-16 bg-[#F1F5F9] rounded border border-[#E2E8F0] overflow-hidden flex items-center justify-center shrink-0">
                  {doc.thumbnailDataUrl ? (
                    <img
                      src={doc.thumbnailDataUrl}
                      alt={doc.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <FileText className="w-5 h-5 text-[#94A3B8]" />
                  )}
                </div>

                <div className="flex-1 min-w-0 space-y-1">
                  <button
                    type="button"
                    onClick={() => onOpenDocument(doc)}
                    className="text-sm font-semibold text-[#0F172A] hover:text-[#1D4ED8] transition-colors text-left truncate max-w-full cursor-pointer"
                  >
                    {doc.name}
                  </button>
                  <p className="text-xs text-[#64748B] truncate">
                    {doc.previewText || "Không có nội dung xem trước."}
                  </p>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#64748B] tabular-nums">
                    <span>{doc.pageCount} trang</span>
                    <span aria-hidden="true">·</span>
                    <span>{doc.wordCount} từ</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatDateVi(doc.updatedAt)}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onOpenDocument(doc)}
                    className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium text-[#0F172A] bg-white border border-[#CBD5E1] hover:bg-[#F1F5F9] rounded-md transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    Mở lại
                  </button>
                  <button
                    type="button"
                    title="Xóa khỏi lịch sử"
                    onClick={() => onDeleteDocument(doc.id)}
                    className="w-8 h-8 inline-flex items-center justify-center rounded-md text-[#64748B] hover:text-[#DC2626] hover:bg-[#FEF2F2] transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
