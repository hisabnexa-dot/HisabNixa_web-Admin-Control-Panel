import {
  Headphones,
  Laptop,
  Monitor,
  Smartphone,
  Tablet,
  Tv,
  type LucideIcon,
} from 'lucide-react';

interface OrbitNode {
  label: string;
  angleDeg: number;
  icon: LucideIcon;
}

// Matches the 6-device orbit layout from the uploaded graphic,
// converted entirely to sleek DSLR bokeh black & monochrome white.
const ORBIT_NODES: OrbitNode[] = [
  { label: 'মোবাইল', angleDeg: -90, icon: Smartphone },
  { label: 'ল্যাপটপ', angleDeg: -30, icon: Laptop },
  { label: 'কম্পিউটার', angleDeg: 30, icon: Monitor },
  { label: 'টিভি', angleDeg: 90, icon: Tv },
  { label: 'ট্যাবলেট', angleDeg: 150, icon: Tablet },
  { label: 'হেডফোন', angleDeg: 210, icon: Headphones },
];

export function DeviceOrbitShowcase() {
  // Orbit radius percentage relative to square container (50% = outer edge)
  const radiusPercent = 39;

  return (
    <div className="relative w-full max-w-[460px] aspect-square mx-auto select-none flex items-center justify-center">
      {/* Subtle DSLR bokeh black rings behind the orbit */}
      <div
        aria-hidden="true"
        className="absolute inset-6 rounded-full bg-gradient-to-br from-zinc-700/20 via-zinc-900/10 to-transparent blur-2xl pointer-events-none"
      />
      <div
        aria-hidden="true"
        className="absolute -top-6 -left-6 w-36 h-36 rounded-full bg-white/[0.04] blur-3xl pointer-events-none"
      />
      <div
        aria-hidden="true"
        className="absolute -bottom-8 -right-4 w-44 h-44 rounded-full bg-zinc-500/[0.06] blur-3xl pointer-events-none"
      />

      {/* Dashed circular orbit path with crisp directional arrowheads */}
      <svg
        viewBox="0 0 400 400"
        className="absolute inset-0 w-full h-full pointer-events-none"
        aria-hidden="true"
      >
        <defs>
          <marker
            id="orbit-arrow-white"
            viewBox="0 0 10 10"
            refX="7"
            refY="5"
            markerWidth="5.5"
            markerHeight="5.5"
            orient="auto-start-reverse"
          >
            <path d="M 0 1 L 10 5 L 0 9 z" fill="rgba(255,255,255,0.72)" />
          </marker>
        </defs>

        {/* Faint outer depth halo */}
        <circle
          cx="200"
          cy="200"
          r="156"
          fill="none"
          stroke="rgba(255,255,255,0.06)"
          strokeWidth="1.5"
        />

        {/* 6 clockwise dashed arc segments between the nodes */}
        {ORBIT_NODES.map((node, i) => {
          const startDeg = node.angleDeg + 15;
          const endDeg = node.angleDeg + 45;
          const r = 156;
          const rad = (deg: number) => (deg * Math.PI) / 180;
          const x1 = 200 + r * Math.cos(rad(startDeg));
          const y1 = 200 + r * Math.sin(rad(startDeg));
          const x2 = 200 + r * Math.cos(rad(endDeg));
          const y2 = 200 + r * Math.sin(rad(endDeg));
          return (
            <path
              key={i}
              d={`M ${x1.toFixed(1)} ${y1.toFixed(1)} A ${r} ${r} 0 0 1 ${x2.toFixed(1)} ${y2.toFixed(1)}`}
              fill="none"
              stroke="rgba(255,255,255,0.52)"
              strokeWidth="2"
              strokeDasharray="6 6"
              strokeLinecap="round"
              markerEnd="url(#orbit-arrow-white)"
            />
          );
        })}
      </svg>

      {/* Center white emblem circle */}
      <div className="relative z-10 w-[44%] h-[44%] rounded-full bg-white shadow-[0_0_65px_rgba(255,255,255,0.12)] ring-8 ring-white/10 flex flex-col items-center justify-center px-4 text-center">
        <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl overflow-hidden bg-[#09090c] shadow-lg mb-2.5 flex items-center justify-center">
          <img
            src="/logo-black.png"
            alt="Hisabnexa"
            className="w-full h-full object-contain"
          />
        </div>
        <p className="text-lg sm:text-xl font-bold text-black leading-tight font-sans">
          হিসাব নিকাশ
        </p>
        <p className="text-xs sm:text-sm font-medium text-zinc-700 tracking-wide mt-0.5 font-display">
          HisabNexa
        </p>
      </div>

      {/* Surrounding 6 device nodes */}
      {ORBIT_NODES.map((node) => {
        const Icon = node.icon;
        const rad = (node.angleDeg * Math.PI) / 180;
        const left = 50 + radiusPercent * Math.cos(rad);
        const top = 50 + radiusPercent * Math.sin(rad);

        return (
          <div
            key={node.label}
            style={{ left: `${left}%`, top: `${top}%` }}
            className="absolute -translate-x-1/2 -translate-y-1/2 z-10 flex flex-col items-center gap-1.5"
          >
            <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-white text-black shadow-[0_8px_28px_rgba(0,0,0,0.75)] ring-4 ring-white/15 flex items-center justify-center transition-transform duration-200 hover:scale-105">
              <Icon className="w-5 h-5 sm:w-6 sm:h-6" strokeWidth={1.85} />
            </div>
            <span className="text-[11px] sm:text-xs font-semibold text-zinc-100 drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)] whitespace-nowrap">
              {node.label}
            </span>
          </div>
        );
      })}
    </div>
  );
}
