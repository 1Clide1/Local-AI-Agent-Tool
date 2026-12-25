import qrcode from 'qrcode-generator';
import { useMemo } from 'react';

/** Free space around the code. Cameras need it to find the edges. */
const MARGIN = 4;

/** A link as a QR code. Always dark on white, because many cameras cannot read the opposite. */
export function QrCode({ link, label }: { link: string; label: string }) {
  const { path, size } = useMemo(() => {
    const code = qrcode(0, 'M');
    code.addData(link);
    code.make();
    const count = code.getModuleCount();
    const cells = Array.from({ length: count * count }, (_, i) => [i % count, Math.floor(i / count)] as const).filter(([x, y]) => code.isDark(y, x));
    return { path: cells.map(([x, y]) => `M${x + MARGIN} ${y + MARGIN}h1v1h-1z`).join(''), size: count + 2 * MARGIN };
  }, [link]);
  return (
    <svg className="qr" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} shapeRendering="crispEdges">
      <rect width={size} height={size} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}
