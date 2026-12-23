import { useState } from "react";
import {
  ZoomIn,
  ZoomOut,
  RotateCcw,
  RotateCw,
  Contrast,
  ScanText,
  Loader2,
  Maximize2,
} from "lucide-react";
import { PageItem } from "../types/document";

interface ImageViewerPaneProps {
  page: PageItem;
  onRotate: (delta: number) => void;
  onToggleContrast: () => void;
  onTranscribe: () => void;
}

export function ImageViewerPane({
  page,
  onRotate,
  onToggleContrast,
  onTranscribe,
}: ImageViewerPaneProps) {
  const [zoom, setZoom] = useState(1);

  const handleZoomOut = () => setZoom((z) => Math.max(0.5, Number((z - 0.2).toFixed(2))));
  const handleZoomIn = () => setZoom((z) => Math.min(2.6, Number((z + 0.2).toFixed(2))));
  const handleResetZoom = () => setZoom(1);

  const isProcessing = page.status === "processing";

  return (
    <section className="flex flex-col h-full min-h-0 bg-[#EEF1F5] border-r border-[#E2E8F0]">
      {/* Compact toolbar */}
      <div className="h-11 px-3 bg-white border-b border-[#E2E8F0] flex items-center justify-between gap-2 shrink-0 overflow-x-auto">
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={handleZoomOut}
            title="Thu nhỏ"
            className="w-8 h-8 inline-flex items-center justify-center rounded-md text-[#475569] hover:text-[#0F172A] hover:bg-[#F1F5F9] transition-colors cursor-pointer"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <span className="text-xs font-mono tabular-nums text-[#334155] w-11 text-center select-none">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={handleZoomIn}
            title="Phóng to"
            className="w-8 h-8 inline-flex items-center justify-center rounded-md text-[#475569] hover:text-[#0F172A] hover:bg-[#F1F5F9] transition-colors cursor-pointer"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleResetZoom}
            title="Vừa khung"
            className="w-8 h-8 inline-flex items-center justify-center rounded-md text-[#475569] hover:text-[#0F172A] hover:bg-[#F1F5F9] transition-colors cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>

          <span className="w-px h-4 bg-[#E2E8F0] mx-1" aria-hidden="true" />

          <button
            type="button"
            onClick={() => onRotate(-90)}
            title="Xoay trái 90°"
            className="w-8 h-8 inline-flex items-center justify-center rounded-md text-[#475569] hover:text-[#0F172A] hover:bg-[#F1F5F9] transition-colors cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onRotate(90)}
            title="Xoay phải 90°"
            className="w-8 h-8 inline-flex items-center justify-center rounded-md text-[#475569] hover:text-[#0F172A] hover:bg-[#F1F5F9] transition-colors cursor-pointer"
          >
            <RotateCw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onToggleContrast}
            title="Tăng tương phản nét mực trước khi nhận diện"
            className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              page.highContrast
                ? "bg-[#EFF6FF] text-[#1D4ED8]"
                : "text-[#475569] hover:text-[#0F172A] hover:bg-[#F1F5F9]"
            }`}
          >
            <Contrast className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">Tăng nét mực</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onTranscribe}
          disabled={isProcessing}
          className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium bg-[#0F172A] text-white hover:bg-[#1E293B] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {isProcessing ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <ScanText className="w-3.5 h-3.5" />
          )}
          {isProcessing
            ? "Đang đọc..."
            : page.status === "done"
              ? "Nhận diện lại"
              : "Nhận diện chữ"}
        </button>
      </div>

      {/* Scrollable image canvas */}
      <div className="flex-1 overflow-auto workspace-scroll p-4 sm:p-6 flex items-center justify-center">
        <div
          className="relative flex items-center justify-center transition-transform duration-150"
          style={{
            transform: `scale(${zoom})`,
            transformOrigin: "center center",
          }}
        >
          <img
            src={page.originalDataUrl}
            alt={`Ảnh viết tay: ${page.fileName}`}
            referrerPolicy="no-referrer"
            className="max-w-full max-h-[calc(100vh-12rem)] object-contain rounded-sm shadow-sm bg-white transition-transform duration-200"
            style={{
              transform: `rotate(${page.rotation}deg)`,
              filter: page.highContrast
                ? "grayscale(100%) contrast(155%) brightness(106%)"
                : "none",
            }}
          />
        </div>
      </div>

      {/* Quiet bottom filename info */}
      <div className="h-8 px-3 bg-white border-t border-[#E2E8F0] flex items-center justify-between gap-3 text-xs text-[#64748B] shrink-0">
        <span className="truncate">{page.fileName}</span>
        <span className="whitespace-nowrap shrink-0 tabular-nums">
          {page.rotation}°{page.highContrast ? " · Tăng nét" : ""}
        </span>
      </div>
    </section>
  );
}
