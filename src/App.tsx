import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { TopBar } from "./components/TopBar";
import { EmptyDropzone } from "./components/EmptyDropzone";
import { PageRail } from "./components/PageRail";
import { ImageViewerPane } from "./components/ImageViewerPane";
import { DocumentEditorPane } from "./components/DocumentEditorPane";
import { PdfPreviewView } from "./components/PdfPreviewView";
import { HistoryView } from "./components/HistoryView";
import {
  ContentBlock,
  PageItem,
  PdfOptions,
  SavedDocument,
  WorkspaceTab,
  blocksToPlainText,
  countWordsInPage,
  makeId,
} from "./types/document";
import {
  fileToDataUrl,
  optimizeImageForUpload,
  renderProcessedImage,
  urlToDataUrl,
} from "./utils/image";
import { buildAndDownloadPdf } from "./utils/pdfExport";
import { deleteHistoryItem, loadHistory, upsertHistoryItem } from "./utils/storage";
import { parseStreamedTextToBlocks } from "./utils/streamParser";
import { normalizeTable } from "./utils/tableLayout";

const SAMPLE_IMAGE_URL = "/src/assets/images/sample_vietnamese_handwriting_1798018390504.jpg";

interface ToastMessage {
  id: string;
  kind: "error" | "success" | "info";
  text: string;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("convert");
  const [docId, setDocId] = useState<string>(() => makeId("doc"));
  const [pages, setPages] = useState<PageItem[]>([]);
  const [activePageId, setActivePageId] = useState<string>("");
  const [mobilePane, setMobilePane] = useState<"image" | "editor">("editor");

  const [isLoadingSample, setIsLoadingSample] = useState(false);
  const [isBatchRunning, setIsBatchRunning] = useState(false);
  const [isPolishing, setIsPolishing] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportScope, setExportScope] = useState<"all" | "current">("all");
  const [editorScope, setEditorScope] = useState<"all" | "current">("all");
  const [editorScrollSignal, setEditorScrollSignal] = useState(0);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [streamingTexts, setStreamingTexts] = useState<Record<string, string>>({});
  const [elapsedSeconds, setElapsedSeconds] = useState<Record<string, number>>({});

  const [history, setHistory] = useState<SavedDocument[]>(() => loadHistory());

  const [pdfOptions, setPdfOptions] = useState<PdfOptions>({
    fileName: "van-ban-chuyen-doi",
    layoutStyle: "original",
    fontFamily: "sans",
    fontSize: 11,
    pageSize: "A4",
    margins: "normal",
    lineHeight: 1.4,
    showPageNumbers: true,
    showHeaderTitle: false,
    includeOriginalImages: false,
  });

  const pagesRef = useRef<PageItem[]>(pages);
  pagesRef.current = pages;
  const abortControllersRef = useRef<Record<string, AbortController>>({});

  const showToast = useCallback((kind: ToastMessage["kind"], text: string) => {
    const id = makeId("toast");
    setToast({ id, kind, text });
    window.setTimeout(() => {
      setToast((curr) => (curr?.id === id ? null : curr));
    }, 4500);
  }, []);

  const activePage = useMemo(
    () => pages.find((p) => p.id === activePageId) ?? pages[0] ?? null,
    [pages, activePageId]
  );

  const hasAnyText = useMemo(
    () => pages.some((p) => p.title.trim().length > 0 || p.blocks.length > 0),
    [pages]
  );

  // Sync default PDF filename from first recognized page title if user hasn't customized it
  useEffect(() => {
    const firstTitled = pages.find((p) => p.title.trim().length > 0);
    if (firstTitled && pdfOptions.fileName === "van-ban-chuyen-doi") {
      setPdfOptions((prev) => ({
        ...prev,
        fileName: firstTitled.title.trim().slice(0, 60),
      }));
    }
  }, [pages, pdfOptions.fileName]);

  // Persist current session to localStorage history whenever at least one page has text
  useEffect(() => {
    if (!hasAnyText || pages.length === 0) return;
    const timer = window.setTimeout(() => {
      const totalWords = pages.reduce((sum, p) => sum + countWordsInPage(p), 0);
      const firstTitle =
        pages.find((p) => p.title.trim())?.title.trim() ||
        pdfOptions.fileName.replace(/\.pdf$/i, "").trim() ||
        "Tài liệu viết tay";
      const firstPreviewSource = pages.find((p) => p.blocks.length > 0 || p.title.trim());
      const previewText = firstPreviewSource
        ? blocksToPlainText("", firstPreviewSource.blocks).replace(/\s+/g, " ").slice(0, 140)
        : "";

      const snapshot: SavedDocument = {
        id: docId,
        name: firstTitle,
        updatedAt: new Date().toISOString(),
        pageCount: pages.length,
        wordCount: totalWords,
        previewText,
        thumbnailDataUrl: pages[0]?.thumbnailDataUrl,
        pages: pages.map((p) => ({
          id: p.id,
          fileName: p.fileName,
          title: p.title,
          detectedLanguage: p.detectedLanguage,
          blocks: p.blocks,
          uncertainWords: p.uncertainWords,
          thumbnailDataUrl: p.thumbnailDataUrl,
        })),
      };
      setHistory(upsertHistoryItem(snapshot));
    }, 900);

    return () => window.clearTimeout(timer);
  }, [pages, hasAnyText, docId, pdfOptions.fileName]);

  const cancelTranscribe = useCallback((pageId: string) => {
    const controller = abortControllersRef.current[pageId];
    if (controller) {
      controller.abort();
      delete abortControllersRef.current[pageId];
    }
    setStreamingTexts((prev) => {
      const next = { ...prev };
      delete next[pageId];
      return next;
    });
    setPages((prev) =>
      prev.map((p) =>
        p.id === pageId && p.status === "processing"
          ? {
              ...p,
              status: p.blocks.length > 0 || p.title.trim() ? "done" : "pending",
            }
          : p
      )
    );
  }, []);

  const transcribePage = useCallback(
    async (pageId: string, overridePage?: PageItem) => {
      const target = overridePage ?? pagesRef.current.find((p) => p.id === pageId);
      if (!target || !target.originalDataUrl) return;

      // Cancel any prior in-flight request for this page
      abortControllersRef.current[pageId]?.abort();
      const userController = new AbortController();
      abortControllersRef.current[pageId] = userController;

      const startedAt = Date.now();
      setStreamingTexts((prev) => ({ ...prev, [pageId]: "" }));
      setElapsedSeconds((prev) => ({ ...prev, [pageId]: 0 }));
      setPages((prev) =>
        prev.map((p) =>
          p.id === pageId ? { ...p, status: "processing", errorMessage: undefined } : p
        )
      );

      const timer = window.setInterval(() => {
        const secs = Math.floor((Date.now() - startedAt) / 1000);
        setElapsedSeconds((prev) => ({ ...prev, [pageId]: secs }));
      }, 1000);

      try {
        // 1600px JPEG @ 0.85 keeps small margin notes (like Kỷ Hợi / trigrams) crisp without slowing OCR
        const canReuseOriginal =
          target.rotation % 360 === 0 &&
          !target.highContrast &&
          target.originalDataUrl.length < 520_000;
        const processed = canReuseOriginal
          ? { dataUrl: target.originalDataUrl, mimeType: target.mimeType || "image/jpeg" }
          : await renderProcessedImage(
              target.originalDataUrl,
              target.rotation,
              target.highContrast,
              1600,
              0.85
            );

        const attemptController = new AbortController();
        const onUserAbort = () => attemptController.abort();
        userController.signal.addEventListener("abort", onUserAbort, { once: true });

        let idleTimer: number | undefined;
        const resetIdleTimer = () => {
          if (idleTimer !== undefined) window.clearTimeout(idleTimer);
          idleTimer = window.setTimeout(() => attemptController.abort(), 35_000);
        };

        let finalFullText = "";
        try {
          resetIdleTimer();
          const res = await fetch("/api/transcribe-stream", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: attemptController.signal,
            body: JSON.stringify({
              imageBase64: processed.dataUrl,
              mimeType: processed.mimeType,
            }),
          });

          if (!res.ok) {
            let errMsg = "";
            try {
              const errJson = await res.json();
              if (errJson?.error) errMsg = errJson.error;
            } catch {
              // Non-JSON response (e.g. HTML 404/413/504 from hosting layer)
            }
            if (!errMsg) {
              if (res.status === 404) {
                errMsg =
                  "Không tìm thấy máy chủ nhận diện (/api). Hãy đảm bảo đã đồng bộ thư mục api/ và cấu hình GEMINI_API_KEY trên Vercel.";
              } else if (res.status === 413) {
                errMsg = "Dung lượng ảnh gửi lên quá lớn. Hãy thử chọn ảnh có kích thước nhỏ hơn.";
              } else if (res.status === 504) {
                errMsg = "Quá thời gian chờ phản hồi từ máy chủ nhận diện. Vui lòng thử lại.";
              } else {
                errMsg = `Không thể nhận diện chữ viết tay (mã lỗi ${res.status}).`;
              }
            }
            throw new Error(errMsg);
          }

          const reader = res.body?.getReader();
          if (!reader) {
            throw new Error("Trình duyệt không hỗ trợ đọc luồng dữ liệu.");
          }

          const decoder = new TextDecoder();
          let buffer = "";

          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            resetIdleTimer();
            buffer += decoder.decode(value, { stream: true });

            const events = buffer.split("\n\n");
            buffer = events.pop() ?? "";

            for (const rawEvent of events) {
              const lines = rawEvent.split("\n");
              let eventName = "message";
              let dataLine = "";
              for (const line of lines) {
                if (line.startsWith("event:")) {
                  eventName = line.slice(6).trim();
                } else if (line.startsWith("data:")) {
                  dataLine += line.slice(5).trim();
                }
              }
              if (!dataLine) continue;
              try {
                const payload = JSON.parse(dataLine);
                if (eventName === "delta" && typeof payload?.text === "string") {
                  finalFullText += payload.text;
                  setStreamingTexts((prev) => ({ ...prev, [pageId]: finalFullText }));
                } else if (eventName === "error" && typeof payload?.error === "string") {
                  throw new Error(payload.error);
                }
              } catch (innerErr) {
                if (innerErr instanceof Error && eventName === "error") {
                  throw innerErr;
                }
              }
            }
          }
        } catch (attemptErr) {
          if (userController.signal.aborted) return;
          if (attemptController.signal.aborted) {
            throw new Error("Quá thời gian chờ phản hồi khi đọc ảnh này.");
          }
          throw attemptErr;
        } finally {
          if (idleTimer !== undefined) window.clearTimeout(idleTimer);
          userController.signal.removeEventListener("abort", onUserAbort);
        }

        if (!finalFullText.trim()) {
          throw new Error("Chưa nhận được văn bản từ ảnh này, vui lòng thử lại.");
        }

        const parsed = parseStreamedTextToBlocks(finalFullText);
        if (parsed.blocks.length === 0 && !parsed.title.trim()) {
          throw new Error("Chưa trích xuất được nội dung từ ảnh này, hãy bấm thử lại.");
        }

        setPages((prev) =>
          prev.map((p) =>
            p.id === pageId
              ? {
                  ...p,
                  status: "done",
                  title: parsed.title,
                  detectedLanguage: "Tiếng Việt",
                  blocks: parsed.blocks,
                  uncertainWords: [],
                  errorMessage: undefined,
                }
              : p
          )
        );
      } catch (err) {
        if (userController.signal.aborted) {
          return;
        }
        const message =
          err instanceof Error ? err.message : "Đã xảy ra lỗi khi chuyển đổi ảnh.";
        setPages((prev) =>
          prev.map((p) =>
            p.id === pageId ? { ...p, status: "error", errorMessage: message } : p
          )
        );
        showToast("error", message);
      } finally {
        window.clearInterval(timer);
        if (abortControllersRef.current[pageId] === userController) {
          delete abortControllersRef.current[pageId];
        }
        setStreamingTexts((prev) => {
          const next = { ...prev };
          delete next[pageId];
          return next;
        });
      }
    },
    [showToast]
  );

  const runBatchTranscribe = useCallback(
    async (targets: PageItem[], concurrency = 2) => {
      if (targets.length === 0) return;
      setIsBatchRunning(true);
      let cursor = 0;
      const worker = async () => {
        while (cursor < targets.length) {
          const idx = cursor++;
          const page = targets[idx];
          if (page) {
            await transcribePage(page.id, page);
          }
        }
      };
      const workerCount = Math.min(concurrency, targets.length);
      await Promise.all(Array.from({ length: workerCount }, () => worker()));
      setIsBatchRunning(false);
    },
    [transcribePage]
  );

  const handleFilesSelected = useCallback(
    async (fileList: FileList | File[]) => {
      const files = Array.from(fileList).filter((f) => f.type.startsWith("image/"));
      if (files.length === 0) {
        showToast("error", "Vui lòng chọn file ảnh hợp lệ (JPG, PNG, WebP).");
        return;
      }

      const newPages: PageItem[] = [];
      for (const file of files) {
        try {
          const rawUrl = await fileToDataUrl(file);
          const optimized = await optimizeImageForUpload(rawUrl, 1800, 0.86);
          newPages.push({
            id: makeId("page"),
            fileName: file.name || `anh-${newPages.length + 1}.jpg`,
            originalDataUrl: optimized.dataUrl,
            thumbnailDataUrl: optimized.thumbnailDataUrl,
            mimeType: optimized.mimeType,
            rotation: 0,
            highContrast: false,
            status: "pending",
            title: "",
            detectedLanguage: "Tiếng Việt",
            blocks: [],
            uncertainWords: [],
          });
        } catch (err) {
          showToast(
            "error",
            err instanceof Error ? err.message : `Không đọc được ảnh ${file.name}.`
          );
        }
      }

      if (newPages.length === 0) return;

      const isFirstUpload = pagesRef.current.length === 0;
      if (isFirstUpload) {
        setDocId(makeId("doc"));
      }

      setPages((prev) => [...prev, ...newPages]);
      setActivePageId(newPages[0].id);
      if (newPages.length > 1 || pagesRef.current.length > 0) {
        setEditorScope("all");
      }
      setActiveTab("convert");
      setMobilePane("editor");

      // Run sequentially so each fast ~1.8s OCR call finishes cleanly without hitting RPM limits
      await runBatchTranscribe(newPages, 1);
    },
    [showToast, runBatchTranscribe]
  );

  // Support pasting images directly via Ctrl+V / Cmd+V
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      const imageFiles: File[] = [];
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (file) imageFiles.push(file);
        }
      }
      if (imageFiles.length > 0) {
        e.preventDefault();
        handleFilesSelected(imageFiles);
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [handleFilesSelected]);

  const handleLoadSample = async () => {
    setIsLoadingSample(true);
    try {
      const { dataUrl } = await urlToDataUrl(SAMPLE_IMAGE_URL);
      const optimized = await optimizeImageForUpload(dataUrl, 2048, 0.9);
      const samplePage: PageItem = {
        id: makeId("page"),
        fileName: "mau-ke-hoach-hoc-tap.jpg",
        originalDataUrl: optimized.dataUrl,
        thumbnailDataUrl: optimized.thumbnailDataUrl,
        mimeType: optimized.mimeType,
        rotation: 0,
        highContrast: false,
        status: "pending",
        title: "",
        detectedLanguage: "Tiếng Việt",
        blocks: [],
        uncertainWords: [],
      };
      setDocId(makeId("doc"));
      setPages([samplePage]);
      setActivePageId(samplePage.id);
      setActiveTab("convert");
      setMobilePane("editor");
      await transcribePage(samplePage.id, samplePage);
    } catch (err) {
      showToast(
        "error",
        err instanceof Error ? err.message : "Không thể tải ảnh mẫu."
      );
    } finally {
      setIsLoadingSample(false);
    }
  };

  const handleConvertAllPending = async () => {
    const targets = pagesRef.current.filter(
      (p) =>
        p.status === "pending" ||
        p.status === "error" ||
        (p.status === "done" && countWordsInPage(p) === 0)
    );
    await runBatchTranscribe(targets, 1);
  };

  const handleMovePage = (id: string, direction: -1 | 1) => {
    setPages((prev) => {
      const idx = prev.findIndex((p) => p.id === id);
      const nextIdx = idx + direction;
      if (idx < 0 || nextIdx < 0 || nextIdx >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(nextIdx, 0, item);
      return copy;
    });
  };

  const handleDeletePage = (id: string) => {
    setPages((prev) => {
      const next = prev.filter((p) => p.id !== id);
      if (activePageId === id) {
        setActivePageId(next[0]?.id ?? "");
      }
      return next;
    });
  };

  const handleRotatePage = (id: string, delta: number) => {
    setPages((prev) =>
      prev.map((p) =>
        p.id === id ? { ...p, rotation: (p.rotation + delta + 360) % 360 } : p
      )
    );
  };

  const handleToggleContrast = (id: string) => {
    setPages((prev) =>
      prev.map((p) => (p.id === id ? { ...p, highContrast: !p.highContrast } : p))
    );
  };

  const handlePolishPage = async (pageId: string, mode: "spelling" | "clean" | "formal") => {
    const targetPage = pagesRef.current.find((p) => p.id === pageId);
    if (!targetPage || targetPage.blocks.length === 0) return;
    setIsPolishing(true);
    try {
      const res = await fetch("/api/polish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: targetPage.title,
          blocks: targetPage.blocks,
          mode,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || "Không thể chuẩn hóa văn bản.");
      }

      const nextBlocks: ContentBlock[] = Array.isArray(data?.blocks)
        ? data.blocks.map((b: Omit<ContentBlock, "id">) => ({
            id: makeId("blk"),
            type: b.type,
            text: b.text || "",
            ...(b.rows ? { rows: b.rows } : {}),
          }))
        : targetPage.blocks;

      setPages((prev) =>
        prev.map((p) =>
          p.id === targetPage.id
            ? {
                ...p,
                title: typeof data?.title === "string" ? data.title : p.title,
                blocks: nextBlocks,
              }
            : p
        )
      );
      showToast("success", "Đã chuẩn hóa văn bản.");
    } catch (err) {
      showToast(
        "error",
        err instanceof Error ? err.message : "Đã xảy ra lỗi khi chuẩn hóa."
      );
    } finally {
      setIsPolishing(false);
    }
  };

  const handleExportPdf = async () => {
    const targetPages =
      activeTab === "preview" && exportScope === "current" && activePage
        ? [activePage]
        : pages;

    if (targetPages.length === 0) return;
    setIsExporting(true);
    try {
      await buildAndDownloadPdf(targetPages, pdfOptions);
      showToast("success", "Đã xuất file PDF thành công.");
    } catch (err) {
      showToast(
        "error",
        err instanceof Error ? err.message : "Không thể tạo file PDF."
      );
    } finally {
      setIsExporting(false);
    }
  };

  const handleOpenHistoryDoc = (doc: SavedDocument) => {
    const restored: PageItem[] = doc.pages.map((p) => ({
      id: p.id,
      fileName: p.fileName,
      originalDataUrl: p.thumbnailDataUrl || "",
      thumbnailDataUrl: p.thumbnailDataUrl || "",
      mimeType: "image/jpeg",
      rotation: 0,
      highContrast: false,
      status: "done",
      title: p.title,
      detectedLanguage: p.detectedLanguage,
      blocks: p.blocks.map((b) => {
        if (b.type === "table" && b.rows && b.rows.length > 0) {
          const norm = normalizeTable(b.rows, b.hasHeader);
          return norm.rows.length > 0
            ? { ...b, rows: norm.rows, hasHeader: norm.hasHeader }
            : b;
        }
        return b;
      }),
      uncertainWords: p.uncertainWords || [],
    }));
    setDocId(doc.id);
    setPages(restored);
    setActivePageId(restored[0]?.id ?? "");
    setPdfOptions((prev) => ({
      ...prev,
      fileName: doc.name,
      includeOriginalImages: false,
    }));
    setActiveTab("preview");
  };

  const handleDeleteHistoryDoc = (id: string) => {
    setHistory(deleteHistoryItem(id));
  };

  return (
    <div className="h-screen flex flex-col bg-[#F5F6F8] text-[#0F172A] overflow-hidden">
      <TopBar
        activeTab={activeTab}
        onTabChange={setActiveTab}
        hasPages={pages.length > 0}
        hasAnyText={hasAnyText}
        isExporting={isExporting}
        onExportPdf={handleExportPdf}
      />

      {activeTab === "history" && (
        <HistoryView
          items={history}
          onOpenDocument={handleOpenHistoryDoc}
          onDeleteDocument={handleDeleteHistoryDoc}
          onStartNew={() => {
            setPages([]);
            setActivePageId("");
            setDocId(makeId("doc"));
            setPdfOptions((prev) => ({ ...prev, fileName: "van-ban-chuyen-doi" }));
            setActiveTab("convert");
          }}
        />
      )}

      {activeTab === "convert" && pages.length === 0 && (
        <EmptyDropzone
          onFilesSelected={handleFilesSelected}
          onLoadSample={handleLoadSample}
          isLoadingSample={isLoadingSample}
        />
      )}

      {activeTab === "convert" && pages.length > 0 && activePage && (
        <main className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
          <PageRail
            pages={pages}
            activePageId={activePage.id}
            isBatchRunning={isBatchRunning}
            onSelectPage={(id) => {
              setActivePageId(id);
              setMobilePane("editor");
              setEditorScrollSignal((n) => n + 1);
            }}
            onAddFiles={handleFilesSelected}
            onMovePage={handleMovePage}
            onDeletePage={handleDeletePage}
            onConvertAll={handleConvertAllPending}
          />

          {/* Mobile pane switch */}
          <div className="lg:hidden flex items-center gap-1 p-1.5 bg-[#EEF1F5] border-b border-[#E2E8F0] shrink-0">
            <button
              type="button"
              onClick={() => setMobilePane("image")}
              className={`flex-1 h-8 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                mobilePane === "image"
                  ? "bg-white text-[#0F172A] shadow-sm"
                  : "text-[#64748B]"
              }`}
            >
              Ảnh viết tay gốc
            </button>
            <button
              type="button"
              onClick={() => setMobilePane("editor")}
              className={`flex-1 h-8 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                mobilePane === "editor"
                  ? "bg-white text-[#0F172A] shadow-sm"
                  : "text-[#64748B]"
              }`}
            >
              Văn bản đánh máy
            </button>
          </div>

          {/* 50/50 split workspace */}
          <div className="flex-1 grid grid-cols-1 lg:grid-cols-2 min-h-0 overflow-hidden">
            <div
              className={`${
                mobilePane === "image" ? "flex" : "hidden"
              } lg:flex flex-col min-h-0 overflow-hidden`}
            >
              {activePage.originalDataUrl ? (
                <ImageViewerPane
                  page={activePage}
                  onRotate={(delta) => handleRotatePage(activePage.id, delta)}
                  onToggleContrast={() => handleToggleContrast(activePage.id)}
                  onTranscribe={() => transcribePage(activePage.id)}
                />
              ) : (
                <div className="flex-1 flex items-center justify-center bg-[#EEF1F5] border-r border-[#E2E8F0] text-sm text-[#64748B] p-6 text-center">
                  Tài liệu mở lại từ lịch sử không lưu kèm ảnh gốc độ phân giải cao.
                </div>
              )}
            </div>

            <div
              className={`${
                mobilePane === "editor" ? "flex" : "hidden"
              } lg:flex flex-col min-h-0 overflow-hidden`}
            >
              <DocumentEditorPane
                pages={pages}
                activePage={activePage}
                editorScope={editorScope}
                scrollSignal={editorScrollSignal}
                isPolishing={isPolishing}
                streamingTexts={streamingTexts}
                elapsedSecondsMap={elapsedSeconds}
                onEditorScopeChange={setEditorScope}
                onSelectPage={setActivePageId}
                onCancelTranscribe={cancelTranscribe}
                onUpdateTitle={(pageId, title) =>
                  setPages((prev) =>
                    prev.map((p) => (p.id === pageId ? { ...p, title } : p))
                  )
                }
                onUpdateBlocks={(pageId, blocks) =>
                  setPages((prev) =>
                    prev.map((p) => (p.id === pageId ? { ...p, blocks } : p))
                  )
                }
                onTranscribe={(pageId) => transcribePage(pageId)}
                onPolish={handlePolishPage}
                onGoToPreview={() => setActiveTab("preview")}
              />
            </div>
          </div>
        </main>
      )}

      {activeTab === "preview" && (
        pages.length > 0 ? (
          <PdfPreviewView
            pages={pages}
            activePageId={activePageId}
            options={pdfOptions}
            exportScope={exportScope}
            isExporting={isExporting}
            onOptionsChange={setPdfOptions}
            onScopeChange={setExportScope}
            onExportPdf={handleExportPdf}
          />
        ) : (
          <EmptyDropzone
            onFilesSelected={handleFilesSelected}
            onLoadSample={handleLoadSample}
            isLoadingSample={isLoadingSample}
          />
        )
      )}

      {/* Non-blocking subtle toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`no-print fixed bottom-5 right-5 z-50 max-w-sm px-4 py-2.5 rounded-lg border text-sm shadow-lg transition-opacity ${
            toast.kind === "error"
              ? "bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]"
              : toast.kind === "success"
                ? "bg-[#F0FDF4] border-[#BBF7D0] text-[#166534]"
                : "bg-white border-[#CBD5E1] text-[#0F172A]"
          }`}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}
