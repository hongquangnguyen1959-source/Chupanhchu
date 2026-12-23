import { GoogleGenAI } from "@google/genai";

export const maxDuration = 60;

const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/gif",
]);

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    const err = new Error("Chưa cấu hình biến môi trường GEMINI_API_KEY trên máy chủ.");
    (err as Error & { status?: number }).status = 500;
    throw err;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } },
  });
}

function formatGeminiError(error: unknown): { status: number; message: string } {
  const raw = error as { status?: number; message?: string; error?: { message?: string } };
  const msg = raw?.message || raw?.error?.message || "Lỗi không xác định khi xử lý ảnh.";
  const status = typeof raw?.status === "number" ? raw.status : 500;

  if (msg.includes("MISSING_GEMINI_API_KEY") || msg.includes("Chưa cấu hình")) {
    return {
      status: 500,
      message: "Chưa cấu hình GEMINI_API_KEY trên Vercel (Settings > Environment Variables).",
    };
  }
  if (status === 403 || msg.includes("PERMISSION_DENIED") || msg.includes("API_KEY_INVALID")) {
    return {
      status: status === 403 ? 403 : 400,
      message: "Khóa API Gemini không hợp lệ hoặc không có quyền truy cập. Vui lòng kiểm tra lại GEMINI_API_KEY.",
    };
  }
  if (status === 429 || msg.includes("RESOURCE_EXHAUSTED")) {
    const isDaily = /per day|daily|20 requests/i.test(msg);
    return {
      status: 429,
      message: isDaily
        ? "Đã hết lượt gọi miễn phí trong ngày của khóa API hiện tại. Vui lòng thử lại sau hoặc nâng cấp gói API."
        : "Đã vượt quá giới hạn lượt gọi tạm thời. Vui lòng đợi vài giây rồi thử lại.",
    };
  }
  return {
    status: status >= 400 && status < 600 ? status : 500,
    message: msg,
  };
}

const SYSTEM_INSTRUCTION = [
  "Bạn là công cụ OCR tốc độ cao chuyển chữ viết tay thành văn bản đánh máy GIỮ ĐÚNG BỐ CỤC NHƯ BẢN VIẾT TAY TRONG ẢNH.",
  "Quy tắc:",
  "- Trả về TRỰC TIẾP nội dung văn bản (KHÔNG giải thích, KHÔNG mở đầu, KHÔNG bọc trong ```).",
  "- Giữ chính xác tuyệt đối dấu tiếng Việt (ă, â, đ, ê, ô, ơ, ư và 5 dấu thanh).",
  "- CHỮ HOA ĐẦU DÒNG & ĐOẠN VĂN: Chữ cái đầu tiên của mỗi dòng / đoạn văn / tiêu đề mới PHẢI viết hoa. Giữ nguyên chính xác chữ hoa/thường hợp lý ở giữa câu.",
  "- CÂU VĂN VIẾT LIỀN: Trong cùng một câu/đoạn văn xuôi, nếu bản viết tay xuống dòng do hết lề giấy, PHẢI viết liền thành 1 dòng liên tục bằng dấu cách, TUYỆT ĐỐI KHÔNG tự ý xuống dòng giữa câu. Chỉ xuống dòng khi thực sự sang đoạn mới, tiêu đề mới, mục danh sách mới, hoặc khối bảng mới.",
  "- Với công thức/ký hiệu toán hoặc biểu đồ, viết ký hiệu Unicode rõ ràng (x², y₁, √, ≤, ≥, →, Σ, ∫, π, ≠, ±).",
  "- Với bảng quẻ Dịch / lục hào (mỗi quẻ LUÔN có ĐỦ 6 HÀNG từ trên xuống dưới):",
  "  * Đọc và xuất ĐỦ TẤT CẢ 6 HÀNG của mỗi quẻ, TUYỆT ĐỐI KHÔNG cắt bớt hay bỏ hàng nào.",
  "  * BẮT BUỘC giữ cột 6 vạch hào: vạch liền (Dương) viết `—`, vạch đứt (Âm) viết `- -`, hào động thêm `o` hoặc `x` (`— o`, `- - x`). Đọc đúng theo nét vẽ thật trong ảnh từng hàng 1→6, KHÔNG đảo vạch liền `—` với vạch đứt `- -`, KHÔNG bọc dấu backtick `` ` `` quanh vạch hào.",
  "  * KHÔNG tách quẻ nhỏ 3 hào bên trái thành 2-3 ô `—`/`- -` rời rạc (nếu muốn ghi thì chỉ dùng 1 ký hiệu bát quái `☰..☷`, hoặc để trống cột ngoài cùng bên trái để ứng dụng tự vẽ đúng họ quẻ).",
  "  * Quét kỹ lề trái của TỪNG HÀNG 1→6 (đặc biệt hàng 3–4 cạnh quẻ nhỏ 3 hào) để KHÔNG bỏ sót bất kỳ ghi chú phục thần nhỏ/mờ nào; gióng thẳng ngang từng ghi chú vào đúng hàng của nó (KHÔNG trôi lên/xuống 1 hàng). Phân biệt rõ ký hiệu lục thân chữ `Z` với số `2`.",
  "  * TẤT CẢ 12 chữ địa chi (`tý/tí, sửu, dần, mão, thìn, tỵ/tị, ngọ, mùi, thân, dậu, tuất, hợi`) trong bảng PHẢI VIẾT THƯỜNG hết. Giữ nguyên chữ hoa cho ký hiệu cột 1 chữ cái và tiêu đề toàn trang.",
  "  * Cấu trúc chung theo thứ tự trái → phải: `| [Ghi chú trái nếu có] | [Vạch hào — hoặc - -] | [Địa chi] | [Các cột bên phải...] |`. Giữ đủ các ô trống `| |` để các cột gióng thẳng. Viết ký hiệu Unicode thường (`Σ`, `=`, `Q`, `C`...), KHÔNG dùng LaTeX `$...$`.",
  "- Bỏ qua nét gạch xóa và vật thể xung quanh (bút, bàn, bóng).",
  "- Định dạng đơn giản:",
  "  * Tiêu đề chính (nếu nổi bật đầu trang): `# Tiêu đề`",
  "  * Tiêu đề mục / tên quẻ: `## Tiêu đề phụ`",
  "  * Danh sách gạch đầu dòng: `- Nội dung`",
  "  * Bảng hoặc các cột viết song song ngang hàng: dùng `| Ô 1 | Ô 2 | ... |`. KHÔNG tạo hàng trống đầu bảng (`| | |`). Chỉ chèn dòng `| --- | --- |` khi bản gốc có hàng tiêu đề cột.",
  "  * Đoạn văn xuôi: viết liền mạch từng câu/đoạn trên cùng một dòng, cách đoạn mới bằng một dòng trống.",
].join("\n");

export async function POST(request: Request): Promise<Response> {
  let body: { imageBase64?: unknown; mimeType?: unknown };
  try {
    body = (await request.json()) as { imageBase64?: unknown; mimeType?: unknown };
  } catch {
    return Response.json({ error: "Dữ liệu yêu cầu không hợp lệ." }, { status: 400 });
  }

  const { imageBase64, mimeType } = body ?? {};
  if (typeof imageBase64 !== "string" || !imageBase64.trim()) {
    return Response.json({ error: "Thiếu dữ liệu ảnh đầu vào." }, { status: 400 });
  }

  const rawMime = typeof mimeType === "string" ? mimeType.toLowerCase().trim() : "image/jpeg";
  const normalizedMime = rawMime === "image/jpg" ? "image/jpeg" : rawMime;
  if (!ALLOWED_MIME_TYPES.has(rawMime)) {
    return Response.json(
      { error: "Định dạng ảnh chưa được hỗ trợ. Vui lòng dùng JPG, PNG hoặc WebP." },
      { status: 400 }
    );
  }

  const cleanBase64 = imageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, "").trim();
  if (!cleanBase64 || cleanBase64.length > 22_000_000) {
    return Response.json(
      { error: "Kích thước ảnh vượt quá giới hạn cho phép." },
      { status: 400 }
    );
  }

  const encoder = new TextEncoder();

  const readable = new ReadableStream({
    async start(controller) {
      let closed = false;
      const safeEnqueue = (payload: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(payload));
        } catch {
          closed = true;
        }
      };

      const sendEvent = (event: string, data: unknown) => {
        safeEnqueue(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      };

      const keepAlive = setInterval(() => {
        safeEnqueue(": ping\n\n");
      }, 10_000);

      const runStreamAttempt = async (attempt: number): Promise<string> => {
        const ai = getAiClient();
        let emittedText = "";
        let timedOut = false;

        const streamPromise = ai.interactions.create({
          model: "gemini-3.5-flash-lite",
          system_instruction: SYSTEM_INSTRUCTION,
          generation_config: {
            thinking_level: "medium",
          },
          input: [
            {
              type: "image",
              mime_type: normalizedMime,
              data: cleanBase64,
            },
            {
              type: "text",
              text: "Chuyển toàn bộ chữ viết tay trong ảnh này sang văn bản đánh máy ngay.",
            },
          ],
          stream: true,
          store: false,
        });

        const timeoutTimer = setTimeout(() => {
          timedOut = true;
        }, 45_000);

        try {
          const stream = await streamPromise;
          let lastChunkAt = Date.now();
          let lastChunkText = "";
          let repeatCount = 0;

          for await (const event of stream) {
            if (closed || timedOut) break;
            if (Date.now() - lastChunkAt > 25_000) {
              timedOut = true;
              break;
            }
            if (event.event_type === "step.delta" && event.delta.type === "text" && event.delta.text) {
              lastChunkAt = Date.now();
              const chunk = event.delta.text;

              if (chunk.length >= 6 && chunk === lastChunkText) {
                repeatCount++;
                if (repeatCount >= 6) break;
              } else {
                lastChunkText = chunk;
                repeatCount = 0;
              }
              if (emittedText.length > 14_000) break;

              emittedText += chunk;
              sendEvent("delta", { text: chunk });
            }
          }

          if (timedOut && emittedText.trim().length === 0) {
            const timeoutErr = new Error("Hết thời gian chờ phản hồi từ máy chủ nhận diện.");
            (timeoutErr as Error & { status?: number }).status = 504;
            throw timeoutErr;
          }
          if (emittedText.trim().length === 0 && !closed) {
            const emptyErr = new Error("Không nhận được nội dung chữ từ ảnh này.");
            (emptyErr as Error & { status?: number }).status = 502;
            throw emptyErr;
          }
          return emittedText;
        } catch (err) {
          const raw = err as { status?: number; message?: string };
          const status = typeof raw?.status === "number" ? raw.status : 0;
          const msg = raw?.message || "";
          const isDailyQuota = /per day|daily|20 requests/i.test(msg);
          const isTransient =
            !isDailyQuota &&
            (status === 429 ||
              status >= 500 ||
              status === 0 ||
              /UNAVAILABLE|INTERNAL|timeout|fetch failed|ECONNRESET/i.test(msg));

          if (attempt < 1 && isTransient && emittedText.length === 0 && !closed) {
            const backoffMs = status === 429 ? 2500 : 700;
            await new Promise((resolve) => setTimeout(resolve, backoffMs));
            return runStreamAttempt(attempt + 1);
          }
          throw err;
        } finally {
          clearTimeout(timeoutTimer);
        }
      };

      try {
        await runStreamAttempt(0);
        sendEvent("done", { ok: true });
      } catch (error) {
        const formatted = formatGeminiError(error);
        sendEvent("error", { error: formatted.message });
      } finally {
        clearInterval(keepAlive);
        if (!closed) {
          closed = true;
          try {
            controller.close();
          } catch {
            // Already closed
          }
        }
      }
    },
    cancel() {
      // Client aborted stream
    },
  });

  return new Response(readable, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
