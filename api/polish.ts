import { GoogleGenAI } from "@google/genai";

export const maxDuration = 60;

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
            items: { type: "array", items: { type: "string" } },
          },
        },
        required: ["type", "text"],
      },
    },
  },
  required: ["title", "blocks"],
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
  const msg = raw?.message || raw?.error?.message || "Lỗi không xác định khi chuẩn hóa văn bản.";
  const status = typeof raw?.status === "number" ? raw.status : 500;
  if (status === 403 || msg.includes("PERMISSION_DENIED") || msg.includes("API_KEY_INVALID")) {
    return { status: status === 403 ? 403 : 400, message: "Khóa API Gemini không hợp lệ hoặc không có quyền truy cập." };
  }
  if (status === 429 || msg.includes("RESOURCE_EXHAUSTED")) {
    return { status: 429, message: "Đã vượt quá giới hạn lượt gọi tạm thời. Vui lòng thử lại sau." };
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

    const { title, blocks, mode } = (await request.json()) as {
      title?: unknown;
      blocks?: unknown;
      mode?: string;
    };

    if (!Array.isArray(blocks) || blocks.length === 0) {
      return Response.json({ error: "Không có nội dung văn bản để chuẩn hóa." }, { status: 400 });
    }

    const modeInstruction =
      mode === "formal"
        ? "Chỉnh sửa văn phong trang trọng, rõ ràng, phù hợp báo cáo hoặc tài liệu gửi đi nhưng giữ trọn vẹn ý gốc và số liệu."
        : mode === "clean"
          ? "Sắp xếp lại câu văn mạch lạc, gom đoạn hợp lý, sửa lỗi ngắt dòng do nhận diện OCR, giữ nguyên nội dung gốc."
          : "Chỉ sửa lỗi chính tả, dấu thanh tiếng Việt, khoảng trắng và dấu câu. KHÔNG viết lại câu, KHÔNG thay đổi từ vựng hoặc ý nghĩa gốc.";

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { "User-Agent": "aistudio-build" } },
    });

    const interaction = await ai.interactions.create({
      model: "gemini-3.5-flash-lite",
      system_instruction: `Bạn là biên tập viên tiếng Việt chuyên nghiệp. ${modeInstruction} Giữ nguyên cấu trúc các loại khối (type) và bảng (rows) khi có thể. Trả về đúng JSON theo schema.`,
      generation_config: { thinking_level: "minimal" },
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
    });

    const outputText = interaction.output_text;
    if (!outputText) {
      return Response.json({ error: "Không nhận được phản hồi chuẩn hóa." }, { status: 502 });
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

    return Response.json({
      title: typeof parsed?.title === "string" ? parsed.title.trim() : typeof title === "string" ? title : "",
      blocks: polishedBlocks,
    });
  } catch (error) {
    const formatted = formatGeminiError(error);
    return Response.json({ error: formatted.message }, { status: formatted.status });
  }
}
