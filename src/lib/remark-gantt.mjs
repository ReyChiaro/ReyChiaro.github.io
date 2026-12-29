import { visit } from 'unist-util-visit';

const TRACK_TONES = ['pine', 'plum', 'ochre', 'slate', 'seal'];
const DAY_MS = 24 * 60 * 60 * 1000;

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function parseDateUTC(raw) {
  const m = String(raw).trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const t = Date.UTC(y, mo - 1, d);
  return Number.isNaN(t) ? null : t;
}

function parseTimeMinutes(raw) {
  const m = String(raw).trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 24 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

function formatDateShort(ms) {
  const d = new Date(ms);
  const mo = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${mo}.${day}`;
}

function formatDateISO(ms) {
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  const mo = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${mo}-${day}`;
}

function formatTime(mins) {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Parses fenced ```gantt blocks supporting:
 * 1) Pipe syntax:
 *      [Track]
 *      Task Label | 2026-09-10 -> 2026-09-20 | 75% | milestone | Optional note
 *      Task Label | 08:30 -> 10:15 | Optional note
 * 2) Mermaid-style shorthand:
 *      section Track
 *      Task Label : 2026-09-10, 2026-09-20
 *      Task Label : milestone, 2026-10-01, 1d
 */
function parseGanttBlock(source) {
  const lines = source.split(/\r?\n/);
  let title = '';
  let explicitMode = null; // 'date' | 'time' | null
  let marker = null; // { raw, label }
  let currentTrack = 'Schedule';
  const tasks = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#') || line.startsWith('//') || line.startsWith('%%')) {
      continue;
    }

    // Header directives
    const titleMatch = line.match(/^title\s*:\s*(.+)$/i);
    if (titleMatch) {
      title = titleMatch[1].trim();
      continue;
    }
    const modeMatch = line.match(/^mode\s*:\s*(date|time)$/i);
    if (modeMatch) {
      explicitMode = modeMatch[1].toLowerCase();
      continue;
    }
    const markerMatch = line.match(/^(?:today|marker)\s*:\s*(.+)$/i);
    if (markerMatch) {
      const parts = markerMatch[1].split('|').map((s) => s.trim());
      marker = { raw: parts[0], label: parts[1] || (line.toLowerCase().startsWith('today') ? 'Today' : 'Marker') };
      continue;
    }
    if (/^dateFormat\b/i.test(line) || /^axisFormat\b/i.test(line)) {
      continue;
    }

    // Track / Section headings: [Track Name] or section Track Name
    const bracketTrack = line.match(/^\[(.+)\]$/);
    if (bracketTrack) {
      currentTrack = bracketTrack[1].trim();
      continue;
    }
    const sectionTrack = line.match(/^section\s+(.+)$/i);
    if (sectionTrack) {
      currentTrack = sectionTrack[1].trim();
      continue;
    }

    // Task line (Pipe syntax preferred)
    if (line.includes('|')) {
      const segments = line.split('|').map((s) => s.trim()).filter(Boolean);
      if (segments.length < 2) continue;

      const label = segments[0];
      const rangeStr = segments[1];
      let startRaw = '';
      let endRaw = '';

      if (rangeStr.includes('->')) {
        const [a, b] = rangeStr.split('->').map((s) => s.trim());
        startRaw = a;
        endRaw = b || a;
      } else if (rangeStr.includes('..')) {
        const [a, b] = rangeStr.split('..').map((s) => s.trim());
        startRaw = a;
        endRaw = b || a;
      } else {
        startRaw = rangeStr;
        endRaw = rangeStr;
      }

      let progress = null;
      let milestone = false;
      const notes = [];

      for (const seg of segments.slice(2)) {
        const pct = seg.match(/^(\d{1,3})%$/);
        if (pct) {
          progress = Math.max(0, Math.min(100, Number(pct[1])));
        } else if (/^milestone$/i.test(seg) || /^done$/i.test(seg)) {
          if (/^milestone$/i.test(seg)) milestone = true;
          else if (progress === null) progress = 100;
        } else {
          notes.push(seg);
        }
      }

      tasks.push({
        track: currentTrack,
        label,
        startRaw,
        endRaw,
        progress,
        milestone,
        note: notes.join(' · '),
      });
      continue;
    }

    // Fallback: Mermaid-style `Label : [flags,] start, end_or_duration`
    const colonIdx = line.indexOf(':');
    if (colonIdx > 0) {
      const label = line.slice(0, colonIdx).trim();
      const rhs = line
        .slice(colonIdx + 1)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      let milestone = false;
      let progress = null;
      const dateTokens = [];
      for (const tok of rhs) {
        if (/^milestone$/i.test(tok)) {
          milestone = true;
        } else if (/^done$/i.test(tok)) {
          progress = 100;
        } else if (/^active$/i.test(tok)) {
          progress = 50;
        } else if (/^crit$/i.test(tok)) {
          // ignore
        } else {
          dateTokens.push(tok);
        }
      }
      if (dateTokens.length >= 1) {
        const startRaw = dateTokens[0];
        let endRaw = dateTokens[1] || startRaw;
        // Handle duration like 5d or 2h
        const durDays = endRaw.match(/^(\d+)d$/i);
        if (durDays) {
          const sMs = parseDateUTC(startRaw);
          if (sMs !== null) {
            endRaw = formatDateISO(sMs + Math.max(1, Number(durDays[1])) * DAY_MS);
          }
        }
        const durHours = endRaw.match(/^(\d+(?:\.\d+)?)h$/i);
        if (durHours) {
          const sMin = parseTimeMinutes(startRaw);
          if (sMin !== null) {
            endRaw = formatTime(Math.min(24 * 60, Math.round(sMin + Number(durHours[1]) * 60)));
          }
        }
        tasks.push({
          track: currentTrack,
          label,
          startRaw,
          endRaw,
          progress,
          milestone,
          note: '',
        });
      }
    }
  }

  if (tasks.length === 0) return null;

  // Detect mode if not explicitly provided
  const mode =
    explicitMode ||
    (parseTimeMinutes(tasks[0].startRaw) !== null ? 'time' : 'date');

  const resolvedTasks = [];
  for (const t of tasks) {
    if (mode === 'time') {
      const s = parseTimeMinutes(t.startRaw);
      let e = parseTimeMinutes(t.endRaw);
      if (s === null) continue;
      if (e === null || e <= s) e = Math.min(24 * 60, s + 30);
      resolvedTasks.push({
        ...t,
        startVal: s,
        endVal: e,
        spanText: `${formatTime(s)}–${formatTime(e)}`,
      });
    } else {
      const s = parseDateUTC(t.startRaw);
      let e = parseDateUTC(t.endRaw);
      if (s === null) continue;
      if (e === null || e < s) e = s;
      // Treat date ranges inclusively (+1 day visual width) unless single-day milestone
      const visualEnd = t.milestone && e === s ? s + DAY_MS : e + DAY_MS;
      resolvedTasks.push({
        ...t,
        startVal: s,
        endVal: visualEnd,
        spanText: e === s ? formatDateShort(s) : `${formatDateShort(s)} – ${formatDateShort(e)}`,
      });
    }
  }

  if (resolvedTasks.length === 0) return null;

  return { title, mode, marker, tasks: resolvedTasks };
}

function renderGanttHtml(parsed) {
  const { title, mode, marker, tasks } = parsed;

  // Assign deterministic mineral palette tones to tracks
  const tracks = Array.from(new Set(tasks.map((t) => t.track)));
  const trackToneMap = new Map(tracks.map((tr, i) => [tr, TRACK_TONES[i % TRACK_TONES.length]]));

  let minVal = Math.min(...tasks.map((t) => t.startVal));
  let maxVal = Math.max(...tasks.map((t) => t.endVal));

  let markerVal = null;
  if (marker?.raw) {
    markerVal = mode === 'time' ? parseTimeMinutes(marker.raw) : parseDateUTC(marker.raw);
    if (markerVal !== null) {
      minVal = Math.min(minVal, markerVal);
      maxVal = Math.max(maxVal, markerVal + (mode === 'time' ? 30 : DAY_MS));
    }
  }

  // Add breathing margin on axis bounds
  if (mode === 'time') {
    minVal = Math.max(0, Math.floor(minVal / 60) * 60);
    maxVal = Math.min(24 * 60, Math.ceil(maxVal / 60) * 60);
    if (maxVal - minVal < 120) maxVal = Math.min(24 * 60, minVal + 120);
  } else {
    minVal -= DAY_MS * 2;
    maxVal += DAY_MS * 4;
  }

  const totalSpan = Math.max(1, maxVal - minVal);
  const toPctNum = (val) => ((val - minVal) / totalSpan) * 100;
  const toPct = (val) => toPctNum(val).toFixed(3);

  // Build evenly spaced axis ticks without crowding the right edge
  const ticks = [];
  if (mode === 'time') {
    const totalHours = Math.round(totalSpan / 60);
    const stepHours = totalHours <= 6 ? 1 : totalHours <= 14 ? 2 : 3;
    for (let m = minVal; m <= maxVal; m += stepHours * 60) {
      ticks.push({ pct: toPct(m), label: formatTime(m) });
    }
  } else {
    const tickCount = 5;
    for (let i = 0; i <= tickCount; i++) {
      const val = minVal + Math.round((totalSpan * i) / tickCount / DAY_MS) * DAY_MS;
      const pctNum = toPctNum(val);
      if (ticks.length > 0 && pctNum - Number(ticks[ticks.length - 1].pct) < 12) continue;
      ticks.push({ pct: pctNum.toFixed(3), label: formatDateShort(val) });
    }
  }

  const rangeSummary =
    mode === 'time'
      ? `${formatTime(minVal)} – ${formatTime(maxVal)}`
      : `${formatDateISO(minVal + DAY_MS * 2)} – ${formatDateISO(maxVal - DAY_MS * 4)}`;

  const legendHtml = tracks
    .map((tr) => {
      const tone = trackToneMap.get(tr);
      return `<span class="editorial-gantt__legend-item"><span class="editorial-gantt__dot editorial-gantt__dot--${tone}"></span>${escapeHtml(tr)}</span>`;
    })
    .join('');

  const ticksHtml = ticks
    .map(
      (tk) =>
        `<span class="editorial-gantt__tick" style="left:${tk.pct}%">${escapeHtml(tk.label)}</span>`,
    )
    .join('');

  const gridLinesHtml = ticks
    .map((tk) => `<span class="editorial-gantt__gridline" style="left:${tk.pct}%"></span>`)
    .join('');

  const markerPctNum = markerVal !== null ? toPctNum(markerVal) : null;
  const markerAlignClass =
    markerPctNum !== null
      ? markerPctNum > 82
        ? ' is-right'
        : markerPctNum < 18
          ? ' is-left'
          : ''
      : '';

  const markerHeaderHtml =
    markerVal !== null
      ? `<span class="editorial-gantt__marker-label${markerAlignClass}" style="left:${toPct(markerVal)}%">${escapeHtml(marker.label)} ↓</span>`
      : '';

  const markerLineHtml =
    markerVal !== null
      ? `<span class="editorial-gantt__marker-line" style="left:${toPct(markerVal)}%"></span>`
      : '';

  const rowsHtml = tasks
    .map((task) => {
      const tone = trackToneMap.get(task.track);
      const leftPct = ((task.startVal - minVal) / totalSpan) * 100;
      const rawWidthPct = ((task.endVal - task.startVal) / totalSpan) * 100;
      const widthPct = Math.max(2.2, Math.min(100 - leftPct, rawWidthPct));
      const detailText = [
        `${task.track} · ${task.spanText}`,
        task.progress !== null ? `${task.progress}% complete` : '',
        task.note,
      ]
        .filter(Boolean)
        .join(' — ');

      const barInner =
        task.progress !== null
          ? `<span class="editorial-gantt__progress" style="width:${task.progress}%"></span>`
          : '';
      const milestoneDot = task.milestone
        ? `<span class="editorial-gantt__diamond" aria-hidden="true"></span>`
        : '';

      return `
        <div class="editorial-gantt__row" data-gantt-row data-gantt-title="${escapeHtml(task.label)}" data-gantt-detail="${escapeHtml(detailText)}" tabindex="0" role="button" aria-label="${escapeHtml(task.label)}: ${escapeHtml(detailText)}">
          <div class="editorial-gantt__label">
            <span class="editorial-gantt__track-dot editorial-gantt__dot--${tone}" aria-hidden="true"></span>
            <span class="editorial-gantt__task-name">${escapeHtml(task.label)}</span>
          </div>
          <div class="editorial-gantt__lane">
            ${gridLinesHtml}
            ${markerLineHtml}
            <div class="editorial-gantt__bar editorial-gantt__bar--${tone}${task.milestone ? ' is-milestone' : ''}" style="left:${leftPct.toFixed(3)}%;width:${widthPct.toFixed(3)}%" title="${escapeHtml(detailText)}">
              ${barInner}
              ${milestoneDot}
            </div>
          </div>
        </div>
      `;
    })
    .join('');

  return `
<figure class="editorial-gantt" data-editorial-gantt>
  <figcaption class="editorial-gantt__header">
    <div class="editorial-gantt__title-row">
      <strong class="editorial-gantt__title">${escapeHtml(title || 'Timeline Schedule')}</strong>
      <span class="editorial-gantt__meta">${escapeHtml(rangeSummary)} · ${tasks.length} ${tasks.length === 1 ? 'item' : 'items'}</span>
    </div>
    <div class="editorial-gantt__legend">${legendHtml}</div>
  </figcaption>
  <div class="editorial-gantt__scroll">
    <div class="editorial-gantt__canvas">
      <div class="editorial-gantt__axis-row${markerVal !== null ? ' has-marker' : ''}">
        <div class="editorial-gantt__axis-corner">Task</div>
        <div class="editorial-gantt__axis-track">
          ${markerHeaderHtml}
          ${ticksHtml}
        </div>
      </div>
      <div class="editorial-gantt__body">
        ${rowsHtml}
      </div>
    </div>
  </div>
  <div class="editorial-gantt__inspector" data-gantt-inspector>
    Select any bar to inspect details and notes.
  </div>
</figure>`.trim();
}

/**
 * Remark plugin transforming fenced ```gantt code blocks into build-time
 * print-editorial interactive Gantt charts (zero heavy client runtime).
 */
export function remarkEditorialGantt() {
  return (tree) => {
    visit(tree, 'code', (node, index, parent) => {
      if (!parent || typeof index !== 'number') return;
      if (String(node.lang || '').toLowerCase() !== 'gantt') return;

      const parsed = parseGanttBlock(node.value || '');
      if (!parsed) return;

      parent.children[index] = {
        type: 'html',
        value: renderGanttHtml(parsed),
      };
    });
  };
}
