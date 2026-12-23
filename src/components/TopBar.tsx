import { Download, Loader2 } from "lucide-react";
import { WorkspaceTab } from "../types/document";

interface TopBarProps {
  activeTab: WorkspaceTab;
  onTabChange: (tab: WorkspaceTab) => void;
  hasPages: boolean;
  hasAnyText: boolean;
  isExporting: boolean;
  onExportPdf: () => void;
}

export function TopBar({
  activeTab,
  onTabChange,
  hasPages,
  hasAnyText,
  isExporting,
  onExportPdf,
}: TopBarProps) {
  const navItems: Array<{ id: WorkspaceTab; label: string; shortLabel: string }> = [
    { id: "convert", label: "Chuyển đổi", shortLabel: "Chuyển đổi" },
    { id: "preview", label: "Xem trước PDF", shortLabel: "Xem PDF" },
    { id: "history", label: "Lịch sử", shortLabel: "Lịch sử" },
  ];

  return (
    <header className="no-print h-14 w-full bg-white border-b border-[#E2E8F0] px-3.5 sm:px-6 flex items-center justify-between gap-3 sm:gap-8 shrink-0 z-20">
      {/* Zone 1: Single text element wordmark */}
      <button
        type="button"
        onClick={() => onTabChange("convert")}
        className="text-base sm:text-lg font-bold tracking-[-0.02em] text-[#0F172A] whitespace-nowrap shrink-0 cursor-pointer"
      >
        Bút Số
      </button>

      {/* Zone 2: Clean single-line nav links */}
      <nav className="flex items-center gap-3.5 sm:gap-8 h-full min-w-0">
        {navItems.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onTabChange(item.id)}
              className={`relative h-full flex items-center text-[13px] sm:text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                isActive
                  ? "text-[#0F172A]"
                  : "text-[#64748B] hover:text-[#0F172A]"
              }`}
            >
              <span className="hidden sm:inline">{item.label}</span>
              <span className="sm:hidden">{item.shortLabel}</span>
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#1D4ED8]"
                />
              )}
            </button>
          );
        })}
      </nav>

      {/* Zone 3: Single primary action */}
      <div className="flex items-center shrink-0">
        <button
          type="button"
          onClick={onExportPdf}
          disabled={!hasPages || !hasAnyText || isExporting}
          className="inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-1.5 sm:py-2 text-xs sm:text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:bg-[#CBD5E1] disabled:text-[#64748B] disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {isExporting ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Download className="w-4 h-4" />
          )}
          <span className="hidden sm:inline">{isExporting ? "Đang xuất..." : "Xuất PDF"}</span>
          <span className="sm:hidden">PDF</span>
        </button>
      </div>
    </header>
  );
}
