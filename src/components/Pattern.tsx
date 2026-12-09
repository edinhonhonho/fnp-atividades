/** Pattern de traços e arcos arredondados do MIV FNP (página 9), nas cores da marca. */
const Y = "#eeaf19", G = "#5b8a3c", W = "#ffffff";
const els: [string, string][] = [
  ["M40 30h50", Y], ["M130 20v40", W], ["M200 70h70", G], ["M300 26a18 18 0 0 1 36 0", Y], ["M380 50v52", W], ["M430 30h56", G],
  ["M70 110h36", W], ["M160 120a18 18 0 0 0 36 0", G], ["M250 130h60", Y], ["M350 150a18 18 0 0 1 0 36", W], ["M450 110v40", Y],
  ["M30 180v50", G], ["M100 200h56", Y], ["M210 190v36", W], ["M270 210h40", G], ["M420 200h64", W],
  ["M60 270a18 18 0 0 1 36 0", W], ["M150 280h70", G], ["M260 260v52", Y], ["M320 290h36", W], ["M400 270a18 18 0 0 0 36 0", G],
  ["M40 340h60", Y], ["M140 330v40", W], ["M200 360a18 18 0 0 1 0 36", Y], ["M290 350h56", G], ["M390 340v44", Y], ["M450 360h40", W],
];
/** scale < 1 repete o pattern em ladrilhos menores (capas largas e baixas). */
export function Pattern({ opacity = 1, scale }: { opacity?: number; scale?: number }) {
  const g = (
    <g fill="none" strokeLinecap="round" strokeWidth="11">
      {els.map(([d, c], i) => <path key={i} d={d} stroke={c} />)}
    </g>
  );
  if (scale)
    return (
      <svg aria-hidden="true" style={{ opacity }}>
        <defs>
          <pattern id="fnp-pattern" patternUnits="userSpaceOnUse" width="520" height="420" patternTransform={`scale(${scale})`}>{g}</pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#fnp-pattern)" />
      </svg>
    );
  return (
    <svg viewBox="0 0 520 420" preserveAspectRatio="xMidYMid slice" aria-hidden="true" style={{ opacity }}>
      {g}
    </svg>
  );
}
