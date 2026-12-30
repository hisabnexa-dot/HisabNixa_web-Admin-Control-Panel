interface HisabnexaLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showSubtitle?: boolean;
}

export function HisabnexaLogo({ size = 'md', showSubtitle = true }: HisabnexaLogoProps) {
  const boxSize = size === 'lg' ? 'w-12 h-12' : size === 'sm' ? 'w-8 h-8' : 'w-10 h-10';
  const titleSize = size === 'lg' ? 'text-xl' : size === 'sm' ? 'text-sm' : 'text-base';

  return (
    <div className="inline-flex items-center gap-3 shrink-0">
      <div
        className={`${boxSize} rounded-xl overflow-hidden bg-[#09090c] ring-1 ring-white/15 flex items-center justify-center shrink-0 shadow-md shadow-black/60`}
        aria-hidden="true"
      >
        <img
          src="/logo-black.png"
          alt="Hisabnexa"
          className="w-full h-full object-contain"
        />
      </div>
      <div className="min-w-0 leading-tight">
        <div className={`font-display font-bold tracking-tight text-white truncate ${titleSize}`}>
          Hisabnexa
        </div>
        {showSubtitle && (
          <div className="text-[11px] text-zinc-400 font-sans tracking-wide truncate mt-0.5">
            হিসাব নিকাশ · Admin Panel
          </div>
        )}
      </div>
    </div>
  );
}
