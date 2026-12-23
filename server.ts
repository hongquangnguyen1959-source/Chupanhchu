import "dotenv/config";
import express, { Request, Response } from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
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
    const err = new Error("Chưa cấu hình GEMINI_API_KEY trên máy chủ.");
    (err as Error & { status?: number }).status = 500;
    throw err;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } },
  });
}

function formatGeminiError(error: unknown): { status: number; message: string } {
  const raw = error as { status?: number; message?: string; error?: { message?: string; status?: string } };
  const msg = raw?.message || raw?.error?.message || "Lỗi không xác định khi xử lý ảnh.";
  const status = typeof raw?.status === "number" ? raw.status : 500;

  if (msg.includes("MISSING_GEMINI_API_KEY") || msg.includes("Chưa cấu hình GEMINI_API_KEY")) {
    return {
      status: 500,
      message: "Chưa có khóa API Gemini. Vui lòng kiểm tra mục Settings > Secrets.",
    };
  }
  if (status === 403 || msg.includes("PERMISSION_DENIED") || msg.includes("API_KEY_INVALID")) {
    return {
      status: status === 403 ? 403 : 400,
      message: "Khóa API Gemini không hợp lệ hoặc không có quyền truy cập. Vui lòng kiểm tra lại trong Settings > Secrets.",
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

function sanitizeJsonString(text: string): string {
  const trimmed = text.trim();
  if (trimmed.startsWith("```")) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/, "")
      .trim();
  }
  return trimmed;
}

async function runWithRetry<T>(fn: () => Promise<T>, retries = 1): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    const status = (err as { status?: number })?.status ?? 0;
    if (retries > 0 && (status >= 500 || status === 0)) {
      await new Promise((resolve) => setTimeout(resolve, 600));
      return runWithRetry(fn, retries - 1);
    }
    throw err;
  }
}

const TRANSCRIBE_SCHEMA = {
  type: "object",
  properties: {
    title: {
      type: "string",
      description:
        "Tiêu đề chính của trang viết tay (nếu có tiêu đề nổi bật ở đầu trang). Để chuỗi rỗng nếu không có tiêu đề rõ ràng.",
    },
    detectedLanguage: {
      type: "string",
      description: "Ngôn ngữ phát hiện được, ví dụ: Tiếng Việt, English, Tiếng Việt & English.",
    },
    blocks: {
      type: "array",
      description: "Các khối nội dung văn bản đánh máy theo đúng thứ tự từ trên xuống dưới.",
      items: {
        type: "object",
        properties: {
          type: {
            type: "string",
            enum: ["heading", "subheading", "paragraph", "list_item", "quote", "table"],
          },
          text: {
            type: "string",
            description:
              "Nội dung chữ đánh máy của khối. Với list_item, KHÔNG thêm dấu gạch đầu dòng ở đầu vì giao diện sẽ tự hiển thị bullet.",
          },
          rows: {
            type: "array",
            description: "Chỉ dùng khi type là 'table'. Mỗi phần tử là một hàng gồm các ô văn bản.",
            items: {
              type: "array",
              items: { type: "string" },
            },
          },
        },
        required: ["type", "text"],
      },
    },
    uncertainWords: {
      type: "array",
      description:
        "Danh sách ngắn các từ/cụm từ viết tay khó đọc mà người dùng nên kiểm tra lại (tối đa 10 mục).",
      items: {
        type: "object",
        properties: {
          word: { type: "string" },
          suggestion: { type: "string" },
        },
        required: ["word", "suggestion"],
      },
    },
  },
  required: ["title", "detectedLanguage", "blocks", "uncertainWords"],
};

const POLISH_SCHEMA = {
  type: "object",
  properties: {
    title: { type: "string" },
    blocks: {
      type: "array",
      items: {
        type: "object",
        properties: {
          type: {
            type: "string",
            enum: ["heading", "subheading", "paragraph", "list_item", "quote", "table"],
          },
          text: { type: "string" },
          rows: {
            type: "array",
            items: {
              type: "array",
              items: { type: "string" },
            },
          },
        },
        required: ["type", "text"],
      },
    },
  },
  required: ["title", "blocks"],
};

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "25mb" }));

  app.get("/api/health", (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.post("/api/transcribe", async (req: Request, res: Response) => {
    try {
      const { imageBase64, mimeType, languageHint, enhanceGrammar } = req.body ?? {};

      if (typeof imageBase64 !== "string" || !imageBase64.trim()) {
        res.status(400).json({ error: "Thiếu dữ liệu ảnh đầu vào." });
        return;
      }

      const rawMime = typeof mimeType === "string" ? mimeType.toLowerCase().trim() : "image/jpeg";
      const normalizedMime = rawMime === "image/jpg" ? "image/jpeg" : rawMime;
      if (!ALLOWED_MIME_TYPES.has(rawMime)) {
        res.status(400).json({ error: "Định dạng ảnh chưa được hỗ trợ. Vui lòng dùng JPG, PNG hoặc WebP." });
        return;
      }

      const cleanBase64 = imageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, "").trim();
      if (!cleanBase64 || cleanBase64.length > 22_000_000) {
        res.status(400).json({ error: "Kích thước ảnh vượt quá giới hạn cho phép (tối đa khoảng 15MB)." });
        return;
      }

      const langNote =
        languageHint && languageHint !== "auto"
          ? `Ưu tiên nhận diện ngôn ngữ: ${languageHint}.`
          : "Tự động phát hiện ngôn ngữ (ưu tiên chính xác dấu tiếng Việt khi là tiếng Việt).";

      const grammarNote = enhanceGrammar
        ? "Đồng thời chuẩn hóa nhẹ các lỗi chính tả, dấu thanh tiếng Việt và dấu câu hiển nhiên nhưng TUYỆT ĐỐI không thay đổi ý nghĩa hay thêm thông tin mới."
        : "Chép trung thực nhất có thể đúng theo nguyên bản chữ viết tay, chỉ sửa dấu câu rõ ràng để câu văn liền mạch.";

      const systemInstruction = [
        "Bạn là chuyên gia OCR số hóa tài liệu chữ viết tay sang văn bản đánh máy sạch sẽ để xuất PDF.",
        "Nhiệm vụ:",
        "1. Đọc toàn bộ chữ viết tay trong ảnh (chữ rời, chữ nghiêng, chữ thảo, ghi chú vở ô ly, giấy kẻ ngang, bảng trắng, hóa đơn/biểu mẫu).",
        "2. Giữ chuẩn tuyệt đối dấu tiếng Việt (ă, â, đ, ê, ô, ơ, ư và 5 dấu thanh).",
        "3. Bỏ qua các từ/dòng bị gạch xóa rõ ràng và các vật thể trang trí xung quanh (bút, bàn, bóng đổ).",
        "4. Tách cấu trúc tự nhiên thành các khối: tiêu đề (heading), tiêu đề phụ (subheading), đoạn văn (paragraph), mục danh sách (list_item - KHÔNG kèm dấu gạch đầu dòng ở đầu chuỗi text), trích dẫn (quote), hoặc bảng (table với rows).",
        "5. Các câu văn xuôi bị xuống dòng giữa chừng do hết chiều ngang trang giấy (như sau dấu phẩy, 'hoặc', 'và', 'trên'...) PHẢI nối liền thành câu liên tục bằng dấu cách. Chữ cái đầu tiên của mỗi dòng / đoạn văn / tiêu đề mới phải VIẾT HOA.",
        "6. Với bảng quẻ Dịch / lục hào: BẮT BUỘC đọc ĐỦ CẢ 6 HÀNG (từ hào 6 trên cùng đến hào 1 dưới cùng) và giữ ĐẦY ĐỦ cột 6 vạch hào (`—` hào liền/dương, `- -` hào đứt/âm; thêm `o`/`x` nếu động) đúng theo ảnh gốc — KHÔNG bỏ sót hàng, KHÔNG đảo hào liền với hào đứt, KHÔNG tách quẻ nhỏ 3 hào bên trái thành các ô `—`/`- -` rời rạc. Quét kỹ lề trái của TỪNG HÀNG 1→6 (kể cả hàng 3–4 sát quẻ nhỏ 3 hào) để KHÔNG bỏ sót bất kỳ chữ địa chi phục thần nhỏ/mờ nào; gióng đúng hàng ngang của từng ghi chú và phân biệt rõ mã lục thân chữ `Z` với số `2`. TẤT CẢ 12 chữ địa chi (`tý/tí, sửu, dần, mão, thìn, tỵ/tị, ngọ, mùi, thân, dậu, tuất, hợi`) trong bảng PHẢI viết thường hết.",
        "7. Nếu tiêu đề đầu trang đã được đưa vào trường 'title', KHÔNG lặp lại nó thành một block 'heading' đầu tiên trong mảng 'blocks' để tránh trùng lặp khi xuất PDF.",
        "8. Liệt kê ngắn gọn tối đa 10 từ/cụm từ thực sự khó đọc hoặc nét chữ mờ trong 'uncertainWords' (để mảng rỗng nếu chữ rõ ràng).",
        langNote,
        grammarNote,
      ].join("\n");

      const ai = getAiClient();
      const interaction = await runWithRetry(() =>
        ai.interactions.create({
          model: "gemini-3.5-flash-lite",
          system_instruction: systemInstruction,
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
              text: "Hãy đọc và chuyển toàn bộ chữ viết tay trong ảnh này thành cấu trúc văn bản đánh máy chuẩn xác theo schema JSON.",
            },
          ],
          response_format: {
            type: "text",
            mime_type: "application/json",
            schema: TRANSCRIBE_SCHEMA,
          },
          store: false,
        })
      );

      const outputText = interaction.output_text;
      if (!outputText) {
        res.status(502).json({ error: "Không nhận được kết quả nhận diện từ hệ thống AI." });
        return;
      }

      const parsed = JSON.parse(sanitizeJsonString(outputText));
      const title = typeof parsed?.title === "string" ? parsed.title.trim() : "";
      const detectedLanguage =
        typeof parsed?.detectedLanguage === "string" && parsed.detectedLanguage.trim()
          ? parsed.detectedLanguage.trim()
          : "Tiếng Việt";
      const validTypes = new Set(["heading", "subheading", "paragraph", "list_item", "quote", "table"]);
      const blocks = Array.isArray(parsed?.blocks)
        ? parsed.blocks
            .map((b: Record<string, unknown>) => {
              const type = typeof b?.type === "string" && validTypes.has(b.type) ? b.type : "paragraph";
              const text = typeof b?.text === "string" ? b.text.trim() : "";
              const rows = Array.isArray(b?.rows)
                ? b.rows
                    .filter((r): r is unknown[] => Array.isArray(r))
                    .map((r) => r.map((cell) => String(cell ?? "").trim()))
                : undefined;
              return rows && rows.length > 0 ? { type, text, rows } : { type, text };
            })
            .filter((b: { type: string; text: string; rows?: string[][] }) => b.text.length > 0 || (b.rows && b.rows.length > 0))
        : [];
      const uncertainWords = Array.isArray(parsed?.uncertainWords)
        ? parsed.uncertainWords
            .slice(0, 10)
            .filter((item: unknown): item is { word: string; suggestion: string } => {
              const obj = item as Record<string, unknown>;
              return typeof obj?.word === "string" && obj.word.trim().length > 0;
            })
            .map((item: { word: string; suggestion?: string }) => ({
              word: item.word.trim(),
              suggestion: typeof item.suggestion === "string" ? item.suggestion.trim() : "",
            }))
        : [];

      res.json({ title, detectedLanguage, blocks, uncertainWords });
    } catch (error) {
      const formatted = formatGeminiError(error);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post("/api/transcribe-stream", async (req: Request, res: Response) => {
    const { imageBase64, mimeType } = req.body ?? {};

    if (typeof imageBase64 !== "string" || !imageBase64.trim()) {
      res.status(400).json({ error: "Thiếu dữ liệu ảnh đầu vào." });
      return;
    }

    const rawMime = typeof mimeType === "string" ? mimeType.toLowerCase().trim() : "image/jpeg";
    const normalizedMime = rawMime === "image/jpg" ? "image/jpeg" : rawMime;
    if (!ALLOWED_MIME_TYPES.has(rawMime)) {
      res.status(400).json({ error: "Định dạng ảnh chưa được hỗ trợ. Vui lòng dùng JPG, PNG hoặc WebP." });
      return;
    }

    const cleanBase64 = imageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, "").trim();
    if (!cleanBase64 || cleanBase64.length > 22_000_000) {
      res.status(400).json({ error: "Kích thước ảnh vượt quá giới hạn cho phép (tối đa khoảng 15MB)." });
      return;
    }

    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders?.();

    let clientClosed = false;
    res.on("close", () => {
      if (!res.writableEnded) {
        clientClosed = true;
      }
    });

    const sendEvent = (event: string, data: unknown) => {
      if (clientClosed || res.writableEnded) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    const systemInstruction = [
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

    const keepAlive = setInterval(() => {
      if (!clientClosed && !res.writableEnded) {
        res.write(": ping\n\n");
      }
    }, 10_000);

    const runStreamAttempt = async (attempt: number): Promise<string> => {
      const ai = getAiClient();
      let emittedText = "";
      let timedOut = false;

      const streamPromise = ai.interactions.create({
        model: "gemini-3.5-flash-lite",
        system_instruction: systemInstruction,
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
          if (clientClosed || timedOut) break;
          if (Date.now() - lastChunkAt > 25_000) {
            timedOut = true;
            break;
          }
          if (event.event_type === "step.delta" && event.delta.type === "text" && event.delta.text) {
            lastChunkAt = Date.now();
            const chunk = event.delta.text;

            // Stop runaway repetition loops on dense handwritten tables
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
        if (emittedText.trim().length === 0 && !clientClosed) {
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

        // Only auto-retry once before any text was streamed (never retry daily quota exhaustion)
        if (attempt < 1 && isTransient && emittedText.length === 0 && !clientClosed) {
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
      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  app.post("/api/polish", async (req: Request, res: Response) => {
    try {
      const { title, blocks, mode } = req.body ?? {};
      if (!Array.isArray(blocks) || blocks.length === 0) {
        res.status(400).json({ error: "Không có nội dung văn bản để chuẩn hóa." });
        return;
      }

      const modeInstruction =
        mode === "formal"
          ? "Chỉnh sửa văn phong trang trọng, rõ ràng, phù hợp báo cáo hoặc tài liệu gửi đi nhưng giữ trọn vẹn ý gốc và số liệu."
          : mode === "clean"
            ? "Sắp xếp lại câu văn mạch lạc, gom đoạn hợp lý, sửa lỗi ngắt dòng do nhận diện OCR, giữ nguyên nội dung gốc."
            : "Chỉ sửa lỗi chính tả, dấu thanh tiếng Việt, khoảng trắng và dấu câu. KHÔNG viết lại câu, KHÔNG thay đổi từ vựng hoặc ý nghĩa gốc.";

      const ai = getAiClient();
      const interaction = await runWithRetry(() =>
        ai.interactions.create({
          model: "gemini-3.5-flash-lite",
          system_instruction: `Bạn là biên tập viên tiếng Việt chuyên nghiệp. ${modeInstruction} Giữ nguyên cấu trúc các loại khối (type) và bảng (rows) khi có thể. Trả về đúng JSON theo schema.`,
          generation_config: {
            thinking_level: "minimal",
          },
          input: JSON.stringify({
            title: typeof title === "string" ? title : "",
            blocks: blocks.map((b: Record<string, unknown>) => ({
              type: b?.type || "paragraph",
              text: typeof b?.text === "string" ? b.text : "",
              ...(Array.isArray(b?.rows) ? { rows: b.rows } : {}),
            })),
          }),
          response_format: {
            type: "text",
            mime_type: "application/json",
            schema: POLISH_SCHEMA,
          },
          store: false,
        })
      );

      const outputText = interaction.output_text;
      if (!outputText) {
        res.status(502).json({ error: "Không nhận được phản hồi chuẩn hóa." });
        return;
      }

      const parsed = JSON.parse(sanitizeJsonString(outputText));
      const validTypes = new Set(["heading", "subheading", "paragraph", "list_item", "quote", "table"]);
      const polishedBlocks = Array.isArray(parsed?.blocks)
        ? parsed.blocks
            .map((b: Record<string, unknown>) => {
              const type = typeof b?.type === "string" && validTypes.has(b.type) ? b.type : "paragraph";
              const text = typeof b?.text === "string" ? b.text.trim() : "";
              const rows = Array.isArray(b?.rows)
                ? b.rows
                    .filter((r): r is unknown[] => Array.isArray(r))
                    .map((r) => r.map((cell) => String(cell ?? "").trim()))
                : undefined;
              return rows && rows.length > 0 ? { type, text, rows } : { type, text };
            })
            .filter((b: { type: string; text: string; rows?: string[][] }) => b.text.length > 0 || (b.rows && b.rows.length > 0))
        : blocks;

      res.json({
        title: typeof parsed?.title === "string" ? parsed.title.trim() : typeof title === "string" ? title : "",
        blocks: polishedBlocks,
      });
    } catch (error) {
      const formatted = formatGeminiError(error);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get("*", (_req: Request, res: Response) => {
        res.sendFile(path.join(distPath, "index.html"));
      });
    }
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
