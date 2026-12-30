interface ProgressBarProps {
  percent: number;
  label?: string;
  sublabel?: string;
  compact?: boolean;
}

export function ProgressBar({ percent, label, sublabel, compact = false }: ProgressBarProps) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));

  return (
    <div className={compact ? 'min-w-[120px]' : 'w-full'}>
      {(label || sublabel) && (
        <div className="flex items-center justify-between gap-2 mb-1.5 text-xs">
          <span className="font-medium text-zinc-100 truncate">{label}</span>
          <span className="font-mono tabular-nums text-zinc-400 whitespace-nowrap shrink-0">
            {sublabel}
          </span>
        </div>
      )}
      <div
        className="w-full h-1.5 bg-zinc-800 rounded-full overflow-hidden"
        role="progressbar"
        aria-valuenow={clamped}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className={`h-full rounded-full transition-all duration-300 ${
            clamped >= 90 ? 'bg-zinc-400' : 'bg-white'
          }`}
          style={{ width: `${clamped}%` }}
        />
      </div>
    </div>
  );
}
