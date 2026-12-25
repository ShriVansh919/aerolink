import qrcode from 'qrcode-generator';
import { useMemo } from 'react';
import { shortUrl, type Link } from '@/links';

/** The dark squares of a QR code, minus the three corner markers, which are drawn whole. */
function read(text: string) {
  const code = qrcode(0, 'M');
  code.addData(text);
  code.make();
  const size = code.getModuleCount();
  const inCorner = (x: number, y: number) => (x < 7 && y < 7) || (x >= size - 7 && y < 7) || (x < 7 && y >= size - 7);
  const dots: [x: number, y: number][] = [];
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) if (code.isDark(y, x) && !inCorner(x, y)) dots.push([x, y]);
  return { size, dots, corners: [[0, 0], [size - 7, 0], [0, size - 7]] };
}

const CORNER =
  'M2.2 0h2.6A2.2 2.2 0 0 1 7 2.2v2.6A2.2 2.2 0 0 1 4.8 7H2.2A2.2 2.2 0 0 1 0 4.8V2.2A2.2 2.2 0 0 1 2.2 0Zm.1 1A1.3 1.3 0 0 0 1 2.3v2.4A1.3 1.3 0 0 0 2.3 6h2.4A1.3 1.3 0 0 0 6 4.7V2.3A1.3 1.3 0 0 0 4.7 1Z';
const FADE = { transition: 'fill 500ms cubic-bezier(0.16, 1, 0.3, 1)' };

export function QrCode({
  link,
  paper,
  ink,
  className,
  ref,
}: {
  link: Link;
  paper: string;
  ink: string;
  className?: string;
  ref?: React.Ref<SVGSVGElement>;
}) {
  const { size, dots, corners } = useMemo(() => read(shortUrl(link)), [link.slug]);
  return (
    <svg
      ref={ref}
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`-2 -2 ${size + 4} ${size + 4}`}
      role="img"
      aria-label={`QR code for /${link.slug}`}
      className={className}
    >
      <rect x="-2" y="-2" width="100%" height="100%" fill={paper} style={FADE} />
      <g fill={ink} style={FADE}>
        {dots.map(([x, y]) => (
          <circle key={`${x}-${y}`} cx={x + 0.5} cy={y + 0.5} r="0.45" />
        ))}
        {corners.map(([x, y]) => (
          <g key={`${x}-${y}`} transform={`translate(${x} ${y})`}>
            <path fillRule="evenodd" d={CORNER} />
            <rect x="2" y="2" width="3" height="3" rx="1" />
          </g>
        ))}
      </g>
    </svg>
  );
}

export function saveSvg(svg: SVGSVGElement, name: string) {
  const file = new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' });
  const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: `${name}.svg` });
  link.click();
  URL.revokeObjectURL(link.href);
}
