/**
 * Brand marks: magenta "blades" with an orange keyline, after the festival poster's meteor swarm.
 * The logo is two parallel blades (an equals sign: old program = new program) trailed by a spark.
 */

// Hand-drawn mark: two brush strokes of unequal weight (old = new) and a pigment dot.
const STROKE_A = "M4.4 12.6C8.6 9.9 16.2 8.3 27.2 7.1c1.3-.1 1.6 1.5.5 1.9C19.4 11 11.6 12.9 5.9 14.9c-1.5.5-2.6-1.4-1.5-2.3Z";
const STROKE_B = "M5.6 21.4c5.4-2.8 12.6-4.4 20.6-4.9 1.4-.1 1.7 1.6.5 2-7.1 1.7-14.1 3.5-19.4 5.2-1.6.5-2.9-1.4-1.7-2.3Z";

export function LogoMark({ size = 28, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden className={className}>
      <path d={STROKE_A} fill="var(--logo-a, #b23a6e)" />
      <path d={STROKE_B} fill="var(--logo-b, #b4553a)" />
      <circle cx="25.4" cy="25.6" r="2.7" fill="var(--logo-c, #c98a2e)" />
    </svg>
  );
}

export function Wordmark({ name, short }: { name: string; short: string }) {
  return (
    <span className="flex items-center gap-2.5">
      <LogoMark size={26} />
      <span className="font-bold tracking-tight text-fg">
        <span className="hidden sm:inline">{name}</span>
        <span className="sm:hidden">{short}</span>
      </span>
    </span>
  );
}

/** mulberry32: tiny seeded PRNG so the swarm renders identically on server and client. */
function rng(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Pt = [number, number];
const bez = (p: Pt[], t: number): Pt => {
  const u = 1 - t;
  return [
    u * u * u * p[0][0] + 3 * u * u * t * p[1][0] + 3 * u * t * t * p[2][0] + t * t * t * p[3][0],
    u * u * u * p[0][1] + 3 * u * u * t * p[1][1] + 3 * u * t * t * p[2][1] + t * t * t * p[3][1],
  ];
};

/**
 * A swarm of blades flowing along a cubic curve. Coordinates are in a 1000×600 box and the
 * SVG stretches to its container, so it can bleed across panels like the poster.
 */
export function MeteorField({
  seed = 7,
  count = 150,
  path = [[-40, 60], [380, 0], [520, 420], [1040, 560]],
  spread = 120,
  angle = -18,
  className = "",
}: { seed?: number; count?: number; path?: Pt[]; spread?: number; angle?: number; className?: string }) {
  const r = rng(seed);
  const blades = Array.from({ length: count }, (_, i) => {
    const t = i / count + r() * 0.012;
    const [x, y] = bez(path, Math.min(t, 1));
    // thicker in the middle of the stroke, thinner at the tails (a brush pass)
    const body = Math.sin(Math.PI * Math.min(t, 1));
    const off = (r() - 0.5) * spread * (0.35 + body);
    const rx = 22 + r() * 52 * (0.4 + body);
    const ry = 4 + r() * 5.5;
    const rot = angle + (r() - 0.5) * 16;
    return { x: x + (r() - 0.5) * 30, y: y + off, rx, ry, rot };
  });
  return (
    <svg viewBox="0 0 1000 600" preserveAspectRatio="none" aria-hidden className={className}>
      <g fill="var(--brand)" stroke="var(--keyline)" strokeWidth="1">
        {blades.map((b, i) => (
          <ellipse key={i} vectorEffect="non-scaling-stroke"cx={b.x.toFixed(1)} cy={b.y.toFixed(1)} rx={b.rx.toFixed(1)} ry={b.ry.toFixed(1)} transform={`rotate(${b.rot.toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)})`} />
        ))}
      </g>
    </svg>
  );
}

/** Watercolor disc with a bleeding edge (the whisky-campaign circles). */
export function WashCircle({ color, size, className = "", id }: { color: string; size: number; className?: string; id: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden className={className}>
      <defs>
        <filter id={`wash-${id}`} x="-20%" y="-20%" width="140%" height="140%">
          <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="4" seed={id.length * 7} />
          <feDisplacementMap in="SourceGraphic" scale="9" />
        </filter>
        <radialGradient id={`g-${id}`} cx="40%" cy="35%" r="70%">
          <stop offset="0%" stopColor={color} stopOpacity="0.3" />
          <stop offset="70%" stopColor={color} stopOpacity="0.7" />
          <stop offset="100%" stopColor={color} stopOpacity="1" />
        </radialGradient>
      </defs>
      <circle cx="50" cy="50" r="44" fill={`url(#g-${id})`} filter={`url(#wash-${id})`} />
    </svg>
  );
}
