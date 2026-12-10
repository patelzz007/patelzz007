// Pure SVG renderers: 3D contribution skyline, "Now" strip and coding-rhythm card.

import {
  INNER, PAD, THEMES, WIDTH,
  cardClose, cardHeader, cardOpen, delay, escapeXml, formatNumber, formatUtc, text, textWidth,
} from './svg-shared.ts';
import type { ContributionLevel, Theme, ThemeName } from './svg-shared.ts';
import type { CalendarDay } from './render-activity.ts';
import type { NowSnapshot, Rhythm } from './model.ts';
import { longestStreak } from './model.ts';

// ---------- skyline ----------

export interface SkylineGeometry {
  readonly ux: number; // screen offset per week
  readonly uy: number;
  readonly vx: number; // screen offset per weekday
  readonly vy: number;
  readonly maxHeight: number;
}

export const SKYLINE: SkylineGeometry = { ux: 13.4, uy: 3, vx: -8, vy: 8, maxHeight: 96 };

const SKYLINE_CSS = `
  .rise { transform-box: fill-box; transform-origin: 50% 100%; animation: rise .9s cubic-bezier(.2,.9,.25,1.15) both; }
  @keyframes rise { from { transform: scaleY(0); } }
`;

const pt = (x: number, y: number): string => `${x.toFixed(1)},${y.toFixed(1)}`;

/**
 * The isometric scene: one prism per day, painted back to front.
 * `fills` maps level → top colour; side faces are the same colour under a dark overlay,
 * so CSS variables work too (the page passes var(--l0)… for live theming).
 */
export function skylineScene(
  days: ReadonlyArray<CalendarDay>,
  fills: Readonly<Record<number, string>>,
  originX: number,
  originY: number,
  options: { readonly animate: boolean; readonly interactive: boolean },
  g: SkylineGeometry = SKYLINE,
): string {
  if (days.length === 0) return '';
  const firstDate = Date.parse(`${days[0]?.date ?? ''}T00:00:00Z`);
  const firstWeekday = new Date(firstDate).getUTCDay();
  const max = Math.max(1, ...days.map((d) => d.count));

  const cells = days.map((day, i) => {
    const offset = i + firstWeekday;
    return { day, w: Math.floor(offset / 7), d: offset % 7 };
  });
  // Back to front: smaller screen y of the base first.
  const ordered = cells.toSorted((a, b) => a.w * g.uy + a.d * g.vy - (b.w * g.uy + b.d * g.vy) || a.w - b.w);

  return ordered
    .map(({ day, w, d }) => {
      const x0 = originX + w * g.ux + d * g.vx;
      const y0 = originY + w * g.uy + d * g.vy;
      const p0: readonly [number, number] = [x0, y0];
      const p1: readonly [number, number] = [x0 + g.ux, y0 + g.uy];
      const p2: readonly [number, number] = [x0 + g.ux + g.vx, y0 + g.uy + g.vy];
      const p3: readonly [number, number] = [x0 + g.vx, y0 + g.vy];
      const fill = fills[day.level] ?? fills[0] ?? '#888';
      const tip = `${day.date}: ${day.count} contribution${day.count === 1 ? '' : 's'}, ${day.commits} commit${day.commits === 1 ? '' : 's'}`;
      const data = options.interactive
        ? ` data-date="${day.date}" data-count="${day.count}" data-commits="${day.commits}" tabindex="-1"`
        : '';
      const titleEl = `<title>${escapeXml(tip)}</title>`;

      if (day.count === 0) {
        const tile = [p0, p1, p2, p3].map(([x, y]) => pt(x, y)).join(' ');
        return `<polygon class="tile" points="${tile}" fill="${fill}"${data}>${titleEl}</polygon>`;
      }

      const h = 4 + Math.sqrt(day.count / max) * g.maxHeight;
      const up = ([x, y]: readonly [number, number]): string => pt(x, y - h);
      const top = [p0, p1, p2, p3].map(up).join(' ');
      const front = [up(p3), up(p2), pt(p2[0], p2[1]), pt(p3[0], p3[1])].join(' ');
      const right = [up(p2), up(p1), pt(p1[0], p1[1]), pt(p2[0], p2[1])].join(' ');
      const anim = options.animate ? ` class="rise building" ${delay(250 + w * 22 + d * 12)}` : ' class="building"';
      return `<g${anim}${data}>${titleEl}` +
        `<polygon points="${front}" fill="${fill}"/><polygon points="${front}" fill="#000" fill-opacity=".28"/>` +
        `<polygon points="${right}" fill="${fill}"/><polygon points="${right}" fill="#000" fill-opacity=".48"/>` +
        `<polygon points="${top}" fill="${fill}"/>` +
        `</g>`;
    })
    .join('');
}

/** Width/height the scene needs, and where to put its origin so it starts at (left, top). */
export function skylineBox(weeks: number, g: SkylineGeometry = SKYLINE): { originDx: number; originDy: number; width: number; height: number } {
  const originDx = -6 * g.vx; // weekday rows go left; push the origin right
  const originDy = g.maxHeight + 6;
  const width = originDx + weeks * g.ux + g.ux;
  const height = originDy + weeks * g.uy + 7 * g.vy + g.uy;
  return { originDx, originDy, width, height };
}

export function renderSkylineSvg(days: ReadonlyArray<CalendarDay>, totalLastYear: number, updatedAt: Date, themeName: ThemeName): string {
  const t = THEMES[themeName];
  const weeks = Math.ceil((days.length + new Date(`${days[0]?.date ?? '1970-01-01'}T00:00:00Z`).getUTCDay()) / 7);
  const box = skylineBox(weeks);
  const left = PAD + Math.max(0, (INNER - box.width) / 2);
  const top = 92;
  const sceneBottom = top + box.height;
  const height = sceneBottom + 50;
  const busiest = days.reduce<CalendarDay | null>((best, d) => (!best || d.count > best.count ? d : best), null);
  const facts = [
    `${formatNumber(totalLastYear)} contributions`,
    `longest streak ${longestStreak(days)} days`,
    busiest && busiest.count > 0 ? `busiest day ${formatNumber(busiest.count)}` : '',
  ].filter(Boolean).join('  ·  ');

  const levels: ReadonlyArray<ContributionLevel> = [0, 1, 2, 3, 4];
  const legend = levels
    .map((lvl, i) => `<rect x="${WIDTH - PAD - 130 + 28 + i * 14}" y="${height - 30}" width="10" height="10" rx="2" fill="${t.levels[lvl]}"/>`)
    .join('');

  return [
    cardOpen(WIDTH, height, `Contribution skyline: ${facts}`, t, SKYLINE_CSS),
    cardHeader(t, 'Contribution skyline', 'Last 365 days in 3D · every tower is one day'),
    text(WIDTH - PAD, 56, facts, { fill: t.muted, 'font-size': 11, 'text-anchor': 'end' }),
    skylineScene(days, t.levels, left + box.originDx, top + box.originDy, { animate: true, interactive: false }),
    text(PAD, height - 21, `Updated ${formatUtc(updatedAt)}`, { fill: t.muted, 'font-size': 10 }),
    text(WIDTH - PAD - 130, height - 21, 'Less', { fill: t.muted, 'font-size': 10 }),
    legend,
    text(WIDTH - PAD, height - 21, 'More', { fill: t.muted, 'font-size': 10, 'text-anchor': 'end' }),
    cardClose(),
  ].join('\n');
}

// ---------- now strip ----------

export const relativeDay = (daysAgo: number): string =>
  daysAgo <= 0 ? 'today' : daysAgo === 1 ? 'yesterday' : `${daysAgo} days ago`;

export function nowSentence(now: NowSnapshot): { latest: string; summary: string } {
  const plural = (n: number, w: string): string => `${formatNumber(n)} ${w}${n === 1 ? '' : 's'}`;
  const latest = now.latestDate
    ? `${plural(now.latestCommits, 'commit')} to ${now.latestRepo ?? 'a private repository'} · ${relativeDay(now.daysAgo)}`
    : 'No commits in the last year';
  const summary = [
    `${plural(now.commitsLast30, 'commit')} in 30 days`,
    now.topLanguageLast30 ? `mostly ${now.topLanguageLast30}` : '',
    `${plural(now.currentStreak, 'day')} streak`,
  ].filter(Boolean).join('  ·  ');
  return { latest, summary };
}

const NOW_CSS = `
  .blink { animation: blink 1.2s steps(1) infinite; }
  @keyframes blink { 50% { fill-opacity: 0; } }
`;

export function renderNowSvg(now: NowSnapshot, themeName: ThemeName): string {
  const t = THEMES[themeName];
  const height = 78;
  const { latest, summary } = nowSentence(now);
  const pillW = 46;
  const textX = PAD + pillW + 16;
  const line1 = 34;
  const line2 = 56;

  return [
    cardOpen(WIDTH, height, `Now: ${latest}. ${summary}.`, t, NOW_CSS),
    `<rect x="${PAD}" y="${height / 2 - 11}" width="${pillW}" height="22" rx="11" fill="${t.chip}" stroke="${t.chipBorder}"/>`,
    text(PAD + pillW / 2, height / 2 + 4, 'NOW', { fill: t.chipText, 'font-size': 10.5, 'font-weight': 700, 'letter-spacing': 1.2, 'text-anchor': 'middle' }),
    `<g class="fade" ${delay(100)}>`,
    // One text element so the caret follows the real text width.
    `<text x="${textX}" y="${line1}" fill="${t.title}" font-size="14" xml:space="preserve">` +
      `<tspan font-weight="700">Latest: </tspan>${escapeXml(latest)}<tspan class="blink" fill="${t.accent}"> ▍</tspan></text>`,
    `</g>`,
    `<g class="fade" ${delay(300)}>`,
    text(textX, line2, summary, { fill: t.accent, 'font-size': 12.5, 'font-weight': 600 }),
    `</g>`,
    cardClose(),
  ].join('\n');
}

// ---------- coding rhythm ----------

const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export interface RhythmSummary {
  readonly bestDay: string;
  readonly peakHour: number;
  readonly persona: string;
  readonly personaShare: number;
  readonly personaRange: string;
}

export function summarizeRhythm(r: Rhythm): RhythmSummary {
  const argmax = (xs: ReadonlyArray<number>): number => xs.reduce((best, v, i, arr) => (v > (arr[best] ?? -1) ? i : best), 0);
  const sum = (from: number, to: number): number => r.byHour.slice(from, to).reduce((a, b) => a + b, 0);
  const buckets: ReadonlyArray<readonly [string, number, string]> = [
    ['Night owl', sum(0, 5), '00:00–05:00'],
    ['Early bird', sum(5, 12), '05:00–12:00'],
    ['Daytime coder', sum(12, 18), '12:00–18:00'],
    ['Evening coder', sum(18, 24), '18:00–24:00'],
  ];
  const top = buckets.toSorted((a, b) => b[1] - a[1])[0] ?? buckets[0];
  return {
    bestDay: WEEKDAY_NAMES[argmax(r.byWeekday)] ?? 'Monday',
    peakHour: argmax(r.byHour),
    persona: top?.[0] ?? '',
    personaShare: r.total > 0 ? Math.round(((top?.[1] ?? 0) / r.total) * 100) : 0,
    personaRange: top?.[2] ?? '',
  };
}

const hh = (h: number): string => `${String(h).padStart(2, '0')}:00`;

function bars(
  values: ReadonlyArray<number>,
  labels: ReadonlyArray<string>,
  x: number,
  y: number,
  width: number,
  height: number,
  t: Theme,
  highlight: number,
  startMs: number,
): string {
  const max = Math.max(1, ...values);
  const slot = width / values.length;
  const barW = Math.max(4, slot * 0.66);
  const baseline = y + height;
  return values
    .map((v, i) => {
      const h = v > 0 ? Math.max(3, (v / max) * height) : 2;
      const cx = x + slot * i + slot / 2;
      const fill = i === highlight ? t.levels[4] : t.accent;
      const opacity = v > 0 ? 1 : 0.35;
      return `<rect x="${(cx - barW / 2).toFixed(1)}" y="${(baseline - h).toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" rx="2" fill="${fill}" fill-opacity="${opacity}" class="grow-y" ${delay(startMs + i * 35)}><title>${escapeXml(`${labels[i] ?? ''}: ${v} commits`)}</title></rect>`;
    })
    .join('') + `<line x1="${x}" y1="${baseline}" x2="${x + width}" y2="${baseline}" stroke="${t.divider}"/>`;
}

export function renderRhythmSvg(r: Rhythm, zoneLabel: string, themeName: ThemeName): string {
  const t = THEMES[themeName];
  const s = summarizeRhythm(r);
  const headY = 122;
  const chartTop = 186;
  const chartH = 92;
  const height = chartTop + chartH + 62;
  const leftW = 250;
  const gap = 44;
  const rightX = PAD + leftW + gap;
  const rightW = INNER - leftW - gap;

  const highlights: ReadonlyArray<readonly [string, string]> = [
    [`${s.bestDay}s`, 'MOST ACTIVE DAY'],
    [hh(s.peakHour), 'PEAK HOUR'],
    [s.persona, `${s.personaShare}% OF COMMITS ${s.personaRange}`],
  ];
  const colW = INNER / 3;
  const head = highlights
    .map(([value, label], i) => {
      const x = PAD + i * colW + (i === 0 ? 0 : 14);
      return (i > 0 ? `<line x1="${PAD + i * colW}" y1="${headY - 26}" x2="${PAD + i * colW}" y2="${headY + 20}" stroke="${t.divider}"/>` : '') +
        `<g class="fade" ${delay(120 + i * 120)}>` +
        text(x, headY, value, { fill: t.value, 'font-size': 24, 'font-weight': 700 }) +
        text(x, headY + 18, label, { fill: t.muted, 'font-size': 9.5, 'letter-spacing': 0.3 }) +
        `</g>`;
    })
    .join('');

  const dayLabels = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
  const daySlot = leftW / 7;
  const weekday = bars(r.byWeekday, WEEKDAY_NAMES, PAD, chartTop, leftW, chartH, t, WEEKDAY_NAMES.indexOf(s.bestDay), 500) +
    dayLabels.map((l, i) => text(PAD + daySlot * i + daySlot / 2, chartTop + chartH + 16, l, { fill: t.muted, 'font-size': 10, 'text-anchor': 'middle' })).join('');

  const hourLabels = Array.from({ length: 24 }, (_, h) => hh(h));
  const hourSlot = rightW / 24;
  const hours = bars(r.byHour, hourLabels, rightX, chartTop, rightW, chartH, t, s.peakHour, 700) +
    [0, 6, 12, 18, 23].map((h) => text(rightX + hourSlot * h + hourSlot / 2, chartTop + chartH + 16, hh(h), { fill: t.muted, 'font-size': 10, 'text-anchor': 'middle' })).join('');

  return [
    cardOpen(WIDTH, height, `Coding rhythm: most active on ${s.bestDay}s, peak hour ${hh(s.peakHour)}, ${s.persona} (${s.personaShare}% of commits).`, t),
    cardHeader(t, 'Coding rhythm', `When I commit · ${formatNumber(r.total)} commits in the last 12 months · ${zoneLabel}`),
    head,
    text(PAD, chartTop - 14, 'By weekday', { fill: t.title, 'font-size': 12, 'font-weight': 600 }),
    text(rightX, chartTop - 14, 'By hour of day', { fill: t.title, 'font-size': 12, 'font-weight': 600 }),
    weekday,
    hours,
    text(PAD, height - 18, 'Commits on default branches of repositories the update token can see.', { fill: t.muted, 'font-size': 10 }),
    cardClose(),
  ].join('\n');
}
