// Pixel marks drawn on a coarse grid. Each cell is one square, rendered with crisp edges.

type Run = [x: number, y: number, w: number, h?: number];

/** Turns a list of cell runs into one SVG path. */
export const cells = (runs: Run[]): string => runs.map(([x, y, w, h = 1]) => `M${x} ${y}h${w}v${h}h${-w}z`).join('');

const HAT = cells([
  [5, 0, 2],
  [9, 0, 2],
  [4, 1, 8, 2],
  [0, 3, 2],
  [14, 3, 2],
  [0, 4, 16],
  [1, 5, 14],
  [3, 9, 10],
]);
const BAND = cells([[4, 3, 8]]);
const SHADE = cells([
  [2, 6, 12],
  [3, 7, 3],
  [4, 8, 2],
]);
const EYE = cells([[9, 7, 1]]);

/** The logo mark: the gunslinger's hat and one white eye, on a 16 by 10 grid. */
export function BrandMark({ px = 2 }: { px?: number }) {
  return (
    <svg className="brand-mark" width={16 * px} height={10 * px} viewBox="0 0 16 10" shapeRendering="crispEdges" aria-hidden="true" focusable="false">
      <path className="bm-hat" d={HAT} />
      <path className="bm-band" d={BAND} />
      <path className="bm-shade" d={SHADE} />
      <path className="bm-eye" d={EYE} />
    </svg>
  );
}
