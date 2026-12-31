import { useMemo } from "react";
import { qrMatrix } from "./qr";

/**
 * The pairing code as inline SVG, drawn by our own encoder: dark modules on
 * a paper plate so any phone camera can read it, rounded corners for the
 * hand-drawn look the rest of the app uses.
 */
export function QrSvg({ text, size = 168 }: { text: string; size?: number }) {
  const modules = useMemo(() => qrMatrix(text), [text]);
  const count = modules.length;
  const cells: string[] = [];
  for (let y = 0; y < count; y += 1) {
    for (let x = 0; x < count; x += 1) {
      if (modules[y]![x]) cells.push(`M${x} ${y}h1v1h-1z`);
    }
  }
  return (
    <svg
      viewBox={`-0.5 -0.5 ${count + 1} ${count + 1}`}
      width={size}
      height={size}
      role="img"
      aria-label={`Pairing code for ${text}`}
      shapeRendering="crispEdges"
    >
      <rect x={-0.5} y={-0.5} width={count + 1} height={count + 1} fill="#f3efe6" rx={2} ry={2} />
      <path d={cells.join("")} fill="#16181d" />
    </svg>
  );
}
