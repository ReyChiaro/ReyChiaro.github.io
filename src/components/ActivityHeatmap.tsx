import type { HeatmapData, HeatmapDay } from '@/lib/content';

interface Props {
  data: HeatmapData;
}

const CELL = 12;
const GAP = 3;
const STEP = CELL + GAP;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function getCellFill(day: HeatmapDay): string {
  if (day.kind === 'both') {
    const level = Math.max(day.codeLevel, day.blogLevel, 1);
    return `url(#heat-both-${Math.min(3, level)})`;
  }
  if (day.kind === 'code') {
    return `var(--heat-code-${Math.max(1, Math.min(3, day.codeLevel))})`;
  }
  if (day.kind === 'blog') {
    return `var(--heat-blog-${Math.max(1, Math.min(3, day.blogLevel))})`;
  }
  return 'var(--heat-empty)';
}

function formatTooltip(day: HeatmapDay): string {
  const parts: string[] = [day.date];
  if (day.codeCount > 0) {
    parts.push(`${day.codeCount} code ${day.codeCount === 1 ? 'commit' : 'commits'}`);
  }
  if (day.posts.length > 0) {
    parts.push(day.posts.map((p) => p.title).join(', '));
  }
  if (day.kind === 'none') {
    parts.push('No updates');
  }
  return parts.join(' · ');
}

export default function ActivityHeatmap({ data }: Props) {
  const weeks: HeatmapDay[][] = [];
  for (let i = 0; i < data.days.length; i += 7) {
    weeks.push(data.days.slice(i, i + 7));
  }

  const labelLeft = 28;
  const labelTop = 18;
  const monthLabels: Array<{ col: number; text: string }> = [];
  let lastMonth = -1;
  weeks.forEach((week, colIdx) => {
    const first = week[0];
    if (!first) return;
    const month = Number(first.date.slice(5, 7)) - 1;
    const dayOfMonth = Number(first.date.slice(8, 10));
    if (colIdx === 0 && dayOfMonth > 15) {
      lastMonth = month;
      return;
    }
    if (month !== lastMonth) {
      if (monthLabels.length === 0 || colIdx - monthLabels[monthLabels.length - 1].col >= 3) {
        monthLabels.push({ col: colIdx, text: MONTHS[month] ?? '' });
      }
      lastMonth = month;
    }
  });

  const svgWidth = labelLeft + weeks.length * STEP + 2;
  const svgHeight = labelTop + 7 * STEP + 2;

  return (
    <div>
      <p className="mb-3 text-[0.78rem] text-[var(--ink-muted)] tabular-nums">
        <strong className="text-[var(--ink-primary)]">{data.stats.totalCodeCommits}</strong> GitHub
        contributions ·{' '}
        <strong className="text-[var(--ink-primary)]">{data.stats.totalWritingUpdates}</strong>{' '}
        writing updates
      </p>

      <div className="overflow-x-auto pb-1">
        <svg
          width={svgWidth}
          height={svgHeight}
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          className="block h-auto w-full min-w-[620px] select-none"
          role="img"
          aria-label="52-week GitHub code and blog writing activity heatmap"
        >
          <defs>
            {[1, 2, 3].map((lvl) => (
              <linearGradient
                key={lvl}
                id={`heat-both-${lvl}`}
                x1="0%"
                y1="0%"
                x2="100%"
                y2="100%"
              >
                <stop offset="0%" stopColor={`var(--heat-code-${lvl})`} />
                <stop offset="46%" stopColor={`var(--heat-code-${lvl})`} />
                <stop offset="54%" stopColor={`var(--heat-blog-${lvl})`} />
                <stop offset="100%" stopColor={`var(--heat-blog-${lvl})`} />
              </linearGradient>
            ))}
          </defs>

          {monthLabels.map((m) => (
            <text
              key={`${m.col}-${m.text}`}
              x={labelLeft + m.col * STEP}
              y={11}
              fill="var(--ink-muted)"
              fontSize="10"
              fontFamily="var(--font-mono)"
            >
              {m.text}
            </text>
          ))}

          {[
            { row: 1, text: 'Mon' },
            { row: 3, text: 'Wed' },
            { row: 5, text: 'Fri' },
          ].map((w) => (
            <text
              key={w.text}
              x={0}
              y={labelTop + w.row * STEP + 9.5}
              fill="var(--ink-muted)"
              fontSize="9.5"
              fontFamily="var(--font-mono)"
            >
              {w.text}
            </text>
          ))}

          {weeks.map((week, colIdx) =>
            week.map((day, rowIdx) => {
              const x = labelLeft + colIdx * STEP;
              const y = labelTop + rowIdx * STEP;
              const tooltip = formatTooltip(day);
              return (
                <rect
                  key={day.date}
                  x={x}
                  y={y}
                  width={CELL}
                  height={CELL}
                  rx={2.2}
                  fill={getCellFill(day)}
                  stroke={
                    day.kind === 'both'
                      ? 'color-mix(in oklch, var(--ink-primary) 26%, transparent)'
                      : undefined
                  }
                  strokeWidth={day.kind === 'both' ? 0.6 : undefined}
                  className="heatmap-cell"
                  data-heat-cell=""
                  data-date={day.date}
                  data-code={day.codeCount > 0 ? String(day.codeCount) : undefined}
                  data-posts={day.posts.length > 0 ? JSON.stringify(day.posts) : undefined}
                  tabIndex={0}
                  role="button"
                  aria-pressed="false"
                  aria-label={tooltip}
                >
                  {day.kind !== 'none' && <title>{tooltip}</title>}
                </rect>
              );
            }),
          )}
        </svg>
      </div>

      {/* Inline selected-day activity list (hidden until a day is selected) */}
      <div
        id="heatmap-day-panel"
        className="mt-3 hidden items-start justify-between gap-3 rounded-[8px] border border-[var(--rule-subtle)] bg-[var(--bg-card)] px-3.5 py-2.5 text-[0.82rem]"
      >
        <div className="min-w-0 flex-1 space-y-1.5">
          <div
            id="heatmap-day-date"
            className="font-mono-code text-[0.72rem] font-semibold text-[var(--ink-primary)] tabular-nums"
          />
          <ul id="heatmap-day-list" className="space-y-1 text-[var(--ink-secondary)]" />
        </div>
        <button
          type="button"
          id="heatmap-day-close"
          aria-label="Close day activity"
          title="Close"
          className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-[4px] text-[var(--ink-muted)] transition-colors hover:bg-[var(--bg-inset)] hover:text-[var(--ink-primary)]"
        >
          <svg
            className="h-3.5 w-3.5"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.8}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M18 6 6 18" />
            <path d="m6 6 12 12" />
          </svg>
        </button>
      </div>
    </div>
  );
}
