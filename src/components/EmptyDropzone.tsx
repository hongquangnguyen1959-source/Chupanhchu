import { useRef, useState } from "react";
import { Upload, Camera, FileImage, Loader2 } from "lucide-react";

const SAMPLE_IMAGE_URL = "/src/assets/images/sample_vietnamese_handwriting_1798018390504.jpg";

interface EmptyDropzoneProps {
  onFilesSelected: (files: FileList | File[]) => void;
  onLoadSample: () => void;
  isLoadingSample: boolean;
}

export function EmptyDropzone({
  onFilesSelected,
  onLoadSample,
  isLoadingSample,
}: EmptyDropzoneProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [sampleFailed, setSampleFailed] = useState(false);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onFilesSelected(e.dataTransfer.files);
    }
  };

  return (
    <main className="flex-1 overflow-y-auto workspace-scroll px-5 sm:px-8 lg:px-12 py-8 lg:py-12">
      <div className="max-w-[1160px] mx-auto">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
          {/* Left column: Headline & Upload Action */}
          <div className="lg:col-span-7 flex flex-col justify-between gap-8">
            <div className="space-y-4">
              <p className="text-xs font-medium text-[#1D4ED8] tracking-[0.02em]">
                Số hóa ghi chép · Xuất PDF tiếng Việt chuẩn Unicode
              </p>
              <h1
                className="text-[#0F172A] font-semibold tracking-[-0.025em] leading-[1.15]"
                style={{
                  fontSize: "clamp(2rem, 3.4vw, 3rem)",
                  textWrap: "balance",
                }}
              >
                Chuyển ảnh chữ viết tay thành văn bản đánh máy và file PDF
              </h1>
              <p className="text-[#475569] text-[15px] sm:text-base leading-relaxed max-w-[58ch]">
                Tải lên ảnh chụp trang vở, ghi chú cuộc họp hoặc tài liệu viết tay. Hệ thống tự động
                nhận diện chính xác dấu tiếng Việt, cho phép chỉnh sửa trực tiếp và tải về file PDF
                chữ sắc nét có thể sao chép, tìm kiếm.
              </p>
            </div>

            {/* Interactive Dropzone */}
            <div
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              className={`rounded-xl border border-dashed p-7 sm:p-9 transition-colors ${
                isDragging
                  ? "border-[#1D4ED8] bg-[#EFF6FF]"
                  : "border-[#CBD5E1] bg-white hover:border-[#94A3B8]"
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                multiple
                className="hidden"
                onChange={(e) => {
                  if (e.target.files && e.target.files.length > 0) {
                    onFilesSelected(e.target.files);
                    e.target.value = "";
                  }
                }}
              />
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => {
                  if (e.target.files && e.target.files.length > 0) {
                    onFilesSelected(e.target.files);
                    e.target.value = "";
                  }
                }}
              />

              <div className="flex flex-col sm:flex-row sm:items-center gap-5">
                <div className="w-12 h-12 rounded-lg bg-[#EFF6FF] text-[#1D4ED8] flex items-center justify-center shrink-0">
                  <Upload className="w-5 h-5" />
                </div>
                <div className="space-y-1 flex-1 min-w-0">
                  <p className="text-sm font-semibold text-[#0F172A]">
                    Kéo thả ảnh vào đây hoặc chọn từ máy
                  </p>
                  <p className="text-xs text-[#64748B]">
                    Hỗ trợ JPG, PNG, WebP · Tải nhiều trang cùng lúc · Dán nhanh bằng Ctrl+V
                  </p>
                </div>
              </div>

              <div className="mt-6 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <FileImage className="w-4 h-4" />
                  Chọn ảnh chữ viết
                </button>

                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-[#0F172A] bg-[#F1F5F9] hover:bg-[#E2E8F0] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer sm:hidden"
                >
                  <Camera className="w-4 h-4" />
                  Chụp ảnh
                </button>

                <button
                  type="button"
                  onClick={onLoadSample}
                  disabled={isLoadingSample}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-[#0F172A] bg-white border border-[#CBD5E1] hover:bg-[#F8FAFC] disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isLoadingSample && <Loader2 className="w-4 h-4 animate-spin" />}
                  Thử với ảnh mẫu
                </button>
              </div>
            </div>
          </div>

          {/* Right column: Real generated handwriting sample */}
          <div className="lg:col-span-5 flex flex-col">
            <div className="flex-1 bg-white border border-[#E2E8F0] rounded-xl overflow-hidden flex flex-col">
              <div className="relative flex-1 min-h-[300px] lg:min-h-[380px] bg-[#E5E7EB] overflow-hidden">
                {!sampleFailed ? (
                  <img
                    src={SAMPLE_IMAGE_URL}
                    alt="Mẫu trang vở ghi chép tiếng Việt viết tay bằng bút bi xanh"
                    referrerPolicy="no-referrer"
                    onError={() => setSampleFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-[#F8FAFC] text-[#475569]">
                    <FileImage className="w-8 h-8 text-[#94A3B8] mb-2" />
                    <p className="text-sm font-medium text-[#0F172A]">Kế hoạch học tập tháng 1</p>
                    <p className="text-xs text-[#64748B] mt-1">Ảnh mẫu ghi chú tiếng Việt</p>
                  </div>
                )}
              </div>
              <div className="px-4 py-3 border-t border-[#E2E8F0] flex items-center justify-between gap-4 text-xs text-[#64748B]">
                <span className="truncate">Mẫu: Ghi chép tiếng Việt viết tay</span>
                <button
                  type="button"
                  onClick={onLoadSample}
                  disabled={isLoadingSample}
                  className="text-[#1D4ED8] hover:text-[#1E40AF] font-medium whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Chuyển đổi thử
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Quiet 3-step hairline strip below hero split */}
        <div className="mt-10 pt-8 border-t border-[#E2E8F0] grid grid-cols-1 md:grid-cols-3 gap-6 md:gap-8">
          <div className="space-y-1.5">
            <h2 className="text-sm font-semibold text-[#0F172A]">01. Tải ảnh chữ viết</h2>
            <p className="text-sm text-[#64748B] leading-relaxed">
              Chụp hoặc chọn một hay nhiều trang giấy kẻ ngang, vở ô ly, bảng trắng. Hỗ trợ xoay
              ảnh và tăng độ nét mực trước khi đọc.
            </p>
          </div>
          <div className="space-y-1.5">
            <h2 className="text-sm font-semibold text-[#0F172A]">02. Tự chuyển sang đánh máy</h2>
            <p className="text-sm text-[#64748B] leading-relaxed">
              Nhận diện chính xác dấu tiếng Việt, giữ cấu trúc tiêu đề, danh sách gạch đầu dòng và
              bảng biểu để bạn dễ chỉnh sửa.
            </p>
          </div>
          <div className="space-y-1.5">
            <h2 className="text-sm font-semibold text-[#0F172A]">03. Xuất file PDF sắc nét</h2>
            <p className="text-sm text-[#64748B] leading-relaxed">
              Tùy chỉnh phông chữ, cỡ chữ, lề A4/Letter, đánh số trang và tùy chọn đính kèm ảnh gốc
              ngay cuối tài liệu PDF.
            </p>
          </div>
        </div>
      </div>
    </main>
  );
}
