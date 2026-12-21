import { useMemo } from "react";
import QRCode from "qrcode";

export function TicketQrSvg({
  value,
  className = "w-36 h-36 sm:w-44 sm:h-44 text-zinc-950",
}: {
  value: string;
  className?: string;
}) {
  const { size, modules } = useMemo(() => {
    const cleanValue = String(value || "ONFOCUS-PASS").trim();
    const qr = QRCode.create(cleanValue, { errorCorrectionLevel: "M" });
    const count = qr.modules.size;
    const grid: boolean[][] = [];
    for (let r = 0; r < count; r++) {
      const row: boolean[] = [];
      for (let c = 0; c < count; c++) {
        row.push(Boolean(qr.modules.get(r, c)));
      }
      grid.push(row);
    }
    return { size: count, modules: grid };
  }, [value]);

  const quietZone = 2;
  const totalSize = size + quietZone * 2;

  return (
    <svg
      viewBox={`0 0 ${totalSize} ${totalSize}`}
      className={className}
      shapeRendering="crispEdges"
      role="img"
      aria-label={`Scannable QR code for ${value}`}
    >
      <rect width={totalSize} height={totalSize} fill="#ffffff" />
      {modules.map((row, r) =>
        row.map((filled, c) =>
          filled ? (
            <rect
              key={`${r}-${c}`}
              x={c + quietZone}
              y={r + quietZone}
              width={1}
              height={1}
              fill="currentColor"
            />
          ) : null
        )
      )}
    </svg>
  );
}
