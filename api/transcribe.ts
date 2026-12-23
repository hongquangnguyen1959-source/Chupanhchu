import { GoogleGenAI } from "@google/genai";

export const maxDuration = 60;

const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/gif",
]);

const TRANSCRIBE_SCHEMA = {
  type: "object",
  properties: {
    title: { type: "string" },
    detectedLanguage: { type: "string" },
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
            items: { type: "array", items: { type: "string" } },
          },
        },
        required: ["type", "text"],
      },
    },
    uncertainWords: {
      type: "array",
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

function formatGeminiError(error: unknown): { status: number; message: string } {
  const raw = error as { status?: number; message?: string; error?: { message?: string } };
  const msg = raw?.message || raw?.error?.message || "Lỗi không xác định khi xử lý ảnh.";
  const status = typeof raw?.status === "number" ? raw.status : 500;
  if (msg.includes("Chưa cấu hình")) {
    return { status: 500, message: "Chưa cấu hình GEMINI_API_KEY trên Vercel (Settings > Environment Variables)." };
  }
  if (status === 403 || msg.includes("PERMISSION_DENIED") || msg.includes("API_KEY_INVALID")) {
    return { status: status === 403 ? 403 : 400, message: "Khóa API Gemini không hợp lệ hoặc không có quyền truy cập." };
  }
  if (status === 429 || msg.includes("RESOURCE_EXHAUSTED")) {
    const isDaily = /per day|daily|20 requests/i.test(msg);
    return {
      status: 429,
      message: isDaily
        ? "Đã hết lượt gọi miễn phí trong ngày của khóa API hiện tại."
        : "Đã vượt quá giới hạn lượt gọi tạm thời. Vui lòng đợi vài giây rồi thử lại.",
    };
  }
  return { status: status >= 400 && status < 600 ? status : 500, message: msg };
}

export async function POST(request: Request): Promise<Response> {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return Response.json(
        { error: "Chưa cấu hình GEMINI_API_KEY trên Vercel (Settings > Environment Variables)." },
        { status: 500 }
      );
    }

    const { imageBase64, mimeType, languageHint, enhanceGrammar } = (await request.json()) as {
      imageBase64?: unknown;
      mimeType?: unknown;
      languageHint?: string;
      enhanceGrammar?: boolean;
    };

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
      return Response.json({ error: "Kích thước ảnh vượt quá giới hạn cho phép." }, { status: 400 });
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

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { "User-Agent": "aistudio-build" } },
    });

    const interaction = await ai.interactions.create({
      model: "gemini-3.5-flash-lite",
      system_instruction: systemInstruction,
      generation_config: { thinking_level: "medium" },
      input: [
        { type: "image", mime_type: normalizedMime, data: cleanBase64 },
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
    });

    const outputText = interaction.output_text;
    if (!outputText) {
      return Response.json({ error: "Không nhận được kết quả nhận diện từ hệ thống AI." }, { status: 502 });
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

    return Response.json({ title, detectedLanguage, blocks, uncertainWords });
  } catch (error) {
    const formatted = formatGeminiError(error);
    return Response.json({ error: formatted.message }, { status: formatted.status });
  }
}
