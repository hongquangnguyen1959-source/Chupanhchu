function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Không thể đọc dữ liệu ảnh."));
    img.src = src;
  });
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error("Không thể đọc file ảnh."));
      }
    };
    reader.onerror = () => reject(new Error("Lỗi khi mở file ảnh."));
    reader.readAsDataURL(file);
  });
}

export async function urlToDataUrl(url: string): Promise<{ dataUrl: string; mimeType: string }> {
  const res = await fetch(url);
  if (!res.ok) throw new Error("Không thể tải ảnh mẫu.");
  const blob = await res.blob();
  const file = new File([blob], "sample.jpg", { type: blob.type || "image/jpeg" });
  const dataUrl = await fileToDataUrl(file);
  return { dataUrl, mimeType: blob.type || "image/jpeg" };
}

/**
 * Downscales large images to maxDimension while preserving crisp legibility for OCR.
 */
export async function optimizeImageForUpload(
  src: string,
  maxDimension = 2048,
  quality = 0.88
): Promise<{ dataUrl: string; thumbnailDataUrl: string; mimeType: string }> {
  const img = await loadImage(src);

  const scale = Math.min(1, maxDimension / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Trình duyệt không hỗ trợ xử lý ảnh Canvas.");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  const dataUrl = canvas.toDataURL("image/jpeg", quality);
  canvas.width = 0;
  canvas.height = 0;

  // Small thumbnail for rail & localStorage history
  const thumbScale = Math.min(1, 220 / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
  const tw = Math.max(1, Math.round(img.naturalWidth * thumbScale));
  const th = Math.max(1, Math.round(img.naturalHeight * thumbScale));
  const tCanvas = document.createElement("canvas");
  tCanvas.width = tw;
  tCanvas.height = th;
  const tCtx = tCanvas.getContext("2d");
  if (tCtx) {
    tCtx.fillStyle = "#ffffff";
    tCtx.fillRect(0, 0, tw, th);
    tCtx.drawImage(img, 0, 0, tw, th);
  }
  const thumbnailDataUrl = tCanvas.toDataURL("image/jpeg", 0.7);
  tCanvas.width = 0;
  tCanvas.height = 0;

  return { dataUrl, thumbnailDataUrl, mimeType: "image/jpeg" };
}

/**
 * Applies rotation and optional ink contrast enhancement before sending to OCR or embedding in PDF.
 */
export async function renderProcessedImage(
  src: string,
  rotation: number,
  highContrast: boolean,
  maxDimension = 2048,
  quality = 0.88
): Promise<{ dataUrl: string; mimeType: string }> {
  const img = await loadImage(src);
  const normRot = ((rotation % 360) + 360) % 360;
  const isSideways = normRot === 90 || normRot === 270;

  const baseW = isSideways ? img.naturalHeight : img.naturalWidth;
  const baseH = isSideways ? img.naturalWidth : img.naturalHeight;
  const scale = Math.min(1, maxDimension / Math.max(baseW || 1, baseH || 1));

  const outW = Math.max(1, Math.round(baseW * scale));
  const outH = Math.max(1, Math.round(baseH * scale));

  const canvas = document.createElement("canvas");
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Không thể khởi tạo Canvas.");

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, outW, outH);

  ctx.save();
  if (highContrast) {
    ctx.filter = "grayscale(100%) contrast(155%) brightness(106%)";
  }
  ctx.translate(outW / 2, outH / 2);
  ctx.rotate((normRot * Math.PI) / 180);
  const drawW = isSideways ? outH : outW;
  const drawH = isSideways ? outW : outH;
  ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();

  const dataUrl = canvas.toDataURL("image/jpeg", quality);
  canvas.width = 0;
  canvas.height = 0;

  return {
    dataUrl,
    mimeType: "image/jpeg",
  };
}
