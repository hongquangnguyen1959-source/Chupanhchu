import { HaoInfo } from "../utils/tableLayout";

interface HaoSymbolProps {
  hao: HaoInfo;
  /** Visual width in pixels (default 42px for balanced bold hexagram bar) */
  width?: number;
  /** Bar thickness in pixels (default 5.5px) */
  thickness?: number;
  /** Optional click handler (e.g. toggle Dương <-> Âm in editor) */
  onClick?: () => void;
  title?: string;
  className?: string;
}

/**
 * Crisp, bold, symmetrical vector I Ching (Kinh Dịch) hào symbol.
 * Renders thick balanced solid bar (Dương) or two equal bars with clean center gap (Âm).
 */
export function HaoSymbol({
  hao,
  width = 44,
  thickness = 5.5,
  onClick,
  title,
  className = "",
}: HaoSymbolProps) {
  const height = Math.max(12, Math.ceil(thickness + 6));
  const y = Number(((height - thickness) / 2).toFixed(2));
  const barGap = Number((width * 0.22).toFixed(2));
  const halfWidth = Number(((width - barGap) / 2).toFixed(2));
  const radius = Number((thickness * 0.22).toFixed(2));

  const content = (
    <span className={`inline-flex items-center justify-center gap-1 select-none ${className}`}>
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        aria-label={hao.kind === "yang" ? "Hào dương" : "Hào âm"}
        className="block shrink-0"
      >
        {hao.kind === "yang" ? (
          <rect
            x={0}
            y={y}
            width={width}
            height={thickness}
            rx={radius}
            ry={radius}
            fill="#0F172A"
          />
        ) : (
          <>
            <rect
              x={0}
              y={y}
              width={halfWidth}
              height={thickness}
              rx={radius}
              ry={radius}
              fill="#0F172A"
            />
            <rect
              x={halfWidth + barGap}
              y={y}
              width={halfWidth}
              height={thickness}
              rx={radius}
              ry={radius}
              fill="#0F172A"
            />
          </>
        )}
      </svg>
      {hao.moving === "o" && (
        <span
          aria-label="Hào động dương"
          className="w-2.5 h-2.5 rounded-full border-[1.75px] border-[#0F172A] inline-block shrink-0"
        />
      )}
      {hao.moving === "x" && (
        <span
          aria-label="Hào động âm"
          className="text-[11px] font-bold leading-none text-[#0F172A] shrink-0"
        >
          ×
        </span>
      )}
    </span>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onClick();
        }}
        title={title || (hao.kind === "yang" ? "Hào dương (bấm để đổi sang hào âm)" : "Hào âm (bấm để đổi sang hào dương)")}
        className="w-full h-full px-0.5 py-1 inline-flex items-center justify-center rounded-sm hover:bg-[#EFF6FF] transition-colors cursor-pointer"
      >
        {content}
      </button>
    );
  }

  return content;
}

/**
 * Crisp stacked 3-hào Bát Quái trigram vector for outer-left họ quẻ notation.
 */
export function TrigramSymbol({
  bars,
  width = 22,
  thickness = 3.2,
  gap = 2.6,
  className = "",
}: {
  bars: Array<"yang" | "yin">;
  width?: number;
  thickness?: number;
  gap?: number;
  className?: string;
}) {
  const height = Number((bars.length * thickness + (bars.length - 1) * gap).toFixed(2));
  const barGap = Number((width * 0.22).toFixed(2));
  const halfWidth = Number(((width - barGap) / 2).toFixed(2));
  const radius = Number((thickness * 0.22).toFixed(2));

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      aria-label="Họ quẻ bát quái"
      className={`block shrink-0 ${className}`}
    >
      {bars.map((kind, idx) => {
        const y = Number((idx * (thickness + gap)).toFixed(2));
        return kind === "yang" ? (
          <rect
            key={idx}
            x={0}
            y={y}
            width={width}
            height={thickness}
            rx={radius}
            ry={radius}
            fill="#0F172A"
          />
        ) : (
          <g key={idx}>
            <rect
              x={0}
              y={y}
              width={halfWidth}
              height={thickness}
              rx={radius}
              ry={radius}
              fill="#0F172A"
            />
            <rect
              x={halfWidth + barGap}
              y={y}
              width={halfWidth}
              height={thickness}
              rx={radius}
              ry={radius}
              fill="#0F172A"
            />
          </g>
        );
      })}
    </svg>
  );
}
