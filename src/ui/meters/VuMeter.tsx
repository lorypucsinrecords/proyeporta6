import React from 'react';

interface VuMeterProps {
  label: string;
  level: number; // 0..1.4+ (1.0 = 0 VU nominal)
  peak: boolean;
  compact?: boolean;
}

const VU_TICKS = [
  { a: -42, label: '20', red: false },
  { a: -24, label: '10', red: false },
  { a: -8, label: '5', red: false },
  { a: 6, label: '3', red: false },
  { a: 18, label: '0', red: true },
  { a: 36, label: '+3', red: true },
].map((t) => {
  const rad = ((t.a - 90) * Math.PI) / 180;
  const cx = 60;
  const cy = 74;
  return {
    label: t.label,
    red: t.red,
    x1: cx + Math.cos(rad) * 46,
    y1: cy + Math.sin(rad) * 46,
    x2: cx + Math.cos(rad) * 52,
    y2: cy + Math.sin(rad) * 52,
    tx: cx + Math.cos(rad) * 39,
    ty: cy + Math.sin(rad) * 39,
  };
});

export const VuMeter: React.FC<VuMeterProps> = React.memo(({ label, level, peak, compact = false }) => {
  const clamped = Math.max(0, Math.min(1.45, level));
  const curved = Math.pow(clamped / 1.15, 0.72);
  const angle = -44 + Math.min(1, curved) * 88;

  return (
    <div className="flex flex-col items-center select-none">
      <div
        style={{
          backgroundColor: 'var(--case-vu-frame)',
          borderColor: 'var(--case-border)',
        }}
        className={`relative rounded-[4px] p-[2px] border-[1.5px] ${
          compact ? 'w-[86px] h-[54px]' : 'w-[114px] h-[74px]'
        }`}
      >
        <div className="relative w-full h-full rounded-[2px] vu-glass overflow-hidden">
          <svg viewBox="0 0 120 76" className="w-full h-full">
            <path
              d="M 18 54 A 56 56 0 0 1 78 24"
              fill="none"
              stroke="var(--case-vu-ink)"
              strokeWidth="2"
              strokeLinecap="round"
            />
            <path
              d="M 78 24 A 56 56 0 0 1 102 36"
              fill="none"
              stroke="var(--case-vu-red)"
              strokeWidth="3"
              strokeLinecap="round"
            />

            {VU_TICKS.map((t) => (
              <g key={t.label}>
                <line
                  x1={t.x1}
                  y1={t.y1}
                  x2={t.x2}
                  y2={t.y2}
                  stroke={t.red ? 'var(--case-vu-red)' : 'var(--case-vu-ink)'}
                  strokeWidth={t.red ? '1.6' : '1.2'}
                />
                <text
                  x={t.tx}
                  y={t.ty}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fontSize="7"
                  fontWeight="700"
                  fontFamily="JetBrains Mono, monospace"
                  fill={t.red ? 'var(--case-vu-red)' : 'var(--case-vu-ink)'}
                >
                  {t.label}
                </text>
              </g>
            ))}

            <text
              x="60"
              y="52"
              textAnchor="middle"
              fontSize="10"
              fontWeight="700"
              fontFamily="Chakra Petch, sans-serif"
              fill="var(--case-vu-ink)"
              opacity="0.85"
            >
              VU
            </text>

            <g transform={`rotate(${angle}, 60, 74)`}>
              <line
                x1="60"
                y1="74"
                x2="60"
                y2="16"
                stroke="var(--case-vu-ink)"
                strokeWidth="1.6"
                strokeLinecap="round"
              />
            </g>

            <circle cx="60" cy="74" r="8.5" fill="var(--case-vu-frame)" stroke="var(--case-border)" strokeWidth="1" />
            <circle cx="60" cy="74" r="3.5" fill="var(--case-vu-bg)" />
          </svg>

          <div className="absolute top-1.5 right-1.5 flex items-center gap-1">
            <span
              style={{ color: 'var(--case-vu-red)' }}
              className="text-[7px] font-mono font-bold tracking-tighter"
            >
              PEAK
            </span>
            <span
              style={{
                backgroundColor: peak ? 'var(--case-vu-red)' : 'transparent',
                borderColor: 'var(--case-vu-red)',
              }}
              className="w-2 h-2 rounded-full border-[1.5px] transition-colors duration-75"
            />
          </div>
        </div>
      </div>

      <span
        style={{ color: 'var(--case-ink)' }}
        className="mt-0.5 text-[9.5px] font-display font-bold tracking-[0.08em] uppercase whitespace-nowrap leading-none"
      >
        {label}
      </span>
    </div>
  );
});
