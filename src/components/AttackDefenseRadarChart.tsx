interface RadarMetrics {
  label: string;
  homeScore: number;
  awayScore: number;
}

interface AttackDefenseRadarChartProps {
  homeName: string;
  awayName: string;
  metrics: RadarMetrics[];
}

export function AttackDefenseRadarChart({
  homeName,
  awayName,
  metrics,
}: AttackDefenseRadarChartProps) {
  const size = 340;
  const cx = size / 2;
  const cy = size / 2;
  const maxR = 84;
  const levels = [25, 50, 75, 100];
  const count = Math.max(3, metrics.length);

  const pointFor = (idx: number, pct: number) => {
    const angle = -Math.PI / 2 + (idx * 2 * Math.PI) / count;
    const r = (Math.max(5, Math.min(100, pct)) / 100) * maxR;
    return {
      x: cx + r * Math.cos(angle),
      y: cy + r * Math.sin(angle),
      labelX: cx + (maxR + 18) * Math.cos(angle),
      labelY: cy + (maxR + 18) * Math.sin(angle),
    };
  };

  const toPolygon = (values: number[]) =>
    values
      .map((val, idx) => {
        const p = pointFor(idx, val);
        return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
      })
      .join(' ');

  const homePoly = toPolygon(metrics.map((m) => m.homeScore));
  const awayPoly = toPolygon(metrics.map((m) => m.awayScore));

  return (
    <div className="bg-[#181818] border border-white/10 rounded-xl p-3 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#DDAA18]">
          Team Attack vs Defense Radar
        </p>
        <div className="flex items-center gap-3 text-[11px] font-bold">
          <span className="inline-flex items-center gap-1.5 text-[#43A842]">
            <span className="w-2.5 h-2.5 rounded-full bg-[#43A842]" />
            {homeName}
          </span>
          <span className="inline-flex items-center gap-1.5 text-[#DDAA18]">
            <span className="w-2.5 h-2.5 rounded-full bg-[#DDAA18]" />
            {awayName}
          </span>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row items-center gap-4">
        <svg
          viewBox={`0 0 ${size} ${size}`}
          className="w-full max-w-[300px] h-auto shrink-0"
          role="img"
          aria-label={`Attack vs Defense radar chart comparing ${homeName} and ${awayName}`}
        >
          {levels.map((lvl) => (
            <polygon
              key={lvl}
              points={toPolygon(metrics.map(() => lvl))}
              fill="none"
              stroke="rgba(255,255,255,0.14)"
              strokeWidth="1"
            />
          ))}

          {metrics.map((m, idx) => {
            const outer = pointFor(idx, 100);
            const textAnchor =
              Math.abs(outer.labelX - cx) < 10
                ? 'middle'
                : outer.labelX > cx
                  ? 'start'
                  : 'end';
            return (
              <g key={m.label}>
                <line
                  x1={cx}
                  y1={cy}
                  x2={outer.x}
                  y2={outer.y}
                  stroke="rgba(255,255,255,0.14)"
                  strokeWidth="1"
                />
                <text
                  x={outer.labelX}
                  y={outer.labelY}
                  textAnchor={textAnchor}
                  dominantBaseline="central"
                  fill="rgba(255,255,255,0.8)"
                  fontSize="9"
                  fontWeight="700"
                >
                  {m.label}
                </text>
              </g>
            );
          })}

          <polygon
            points={awayPoly}
            fill="rgba(221, 170, 24, 0.22)"
            stroke="#DDAA18"
            strokeWidth="2"
          />
          <polygon
            points={homePoly}
            fill="rgba(67, 168, 66, 0.24)"
            stroke="#43A842"
            strokeWidth="2"
          />
        </svg>

        <div className="w-full grid grid-cols-2 gap-2 text-[11px] tabular-nums">
          {metrics.map((m) => (
            <div
              key={m.label}
              className="bg-[#080808] border border-white/10 rounded-lg px-2.5 py-2"
            >
              <p className="text-white/60 font-bold uppercase text-[9px] truncate">
                {m.label}
              </p>
              <p className="font-extrabold mt-0.5">
                <span className="text-[#43A842]">{Math.round(m.homeScore)}</span>
                <span className="text-white/40 mx-1">/</span>
                <span className="text-[#DDAA18]">{Math.round(m.awayScore)}</span>
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
