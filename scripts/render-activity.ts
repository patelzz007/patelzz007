// Pure SVG renderer for the "Engineering activity" card. No dependencies.

import {
  INNER, ODOMETER_CSS, PAD, THEMES, WIDTH,
  odometer, cardClose, cardHeader, cardOpen, delay, escapeXml, formatNumber, formatUtc, text,
} from './svg-shared.ts';
import type { ContributionLevel, Theme, ThemeName } from './svg-shared.ts';

export type { ContributionLevel, ThemeName } from './svg-shared.ts';

export interface CalendarDay {
  readonly date: string; // YYYY-MM-DD
  readonly count: number;
  /** Commits that day in repositories the token can see (a subset of count). */
  readonly commits: number;
  readonly level: ContributionLevel;
}

export interface YearTotal {
  readonly year: number;
  readonly total: number;
}

export interface ActivityData {
  readonly lifetimeContributions: number;
  readonly contributionsLastYear: number;
  readonly commitsLastYear: number;
  readonly activeDaysLastYear: number;
  readonly pullRequestsLastYear: number;
  readonly reviewsLastYear: number;
  readonly publicRepositories: number;
  readonly memberSince: number;
  /** Weeks (Sunday-first), each with 1–7 days, oldest first. */
  readonly weeks: ReadonlyArray<ReadonlyArray<CalendarDay>>;
  readonly years: ReadonlyArray<YearTotal>;
  readonly updatedAt: Date;
}

function renderStats(data: ActivityData, t: Theme, top: number): string {
  const cells: ReadonlyArray<readonly [string, string]> = [
    [formatNumber(data.lifetimeContributions), 'LIFETIME CONTRIBUTIONS'],
    [formatNumber(data.contributionsLastYear), 'CONTRIBUTIONS / 365 DAYS'],
    [formatNumber(data.commitsLastYear), 'COMMIT CONTRIBUTIONS / 365D'],
    [formatNumber(data.activeDaysLastYear), 'ACTIVE DAYS / 365 DAYS'],
    [formatNumber(data.pullRequestsLastYear), 'PULL REQUESTS / 365 DAYS'],
    [formatNumber(data.reviewsLastYear), 'PR REVIEWS / 365 DAYS'],
    [formatNumber(data.publicRepositories), 'PUBLIC REPOSITORIES'],
    [String(data.memberSince), 'GITHUB MEMBER SINCE'], // no thousands separator for a year
  ];
  const colWidth = INNER / 4;
  const rowHeight = 62;

  return cells
    .map(([shown, label], i) => {
      const col = i % 4;
      const row = Math.floor(i / 4);
      const x = PAD + col * colWidth + (col === 0 ? 0 : 12);
      const y = top + row * rowHeight;
      const divider = col === 0
        ? ''
        : `<line x1="${PAD + col * colWidth}" y1="${y - 26}" x2="${PAD + col * colWidth}" y2="${y + 22}" stroke="${t.divider}"/>`;
      return divider +
        odometer(`stat${i}`, x, y, shown, { fill: t.value, fontSize: 26, startMs: 150 + i * 90 }) +
        `<g class="fade" ${delay(100 + i * 70)}>` +
        text(x, y + 18, label, { fill: t.muted, 'font-size': 9.5, 'letter-spacing': 0.3 }) +
        `</g>`;
    })
    .join('');
}

function renderCalendar(data: ActivityData, t: Theme, top: number): string {
  const weeks = data.weeks.slice(-53);
  const gap = 3;
  const cell = Math.floor((INNER - gap * (weeks.length - 1)) / weeks.length);
  const step = cell + gap;
  const gridWidth = weeks.length * step - gap;
  const left = PAD + Math.floor((INNER - gridWidth) / 2);

  return weeks
    .map((week, w) =>
      week
        .map((day) => {
          const weekday = new Date(`${day.date}T00:00:00Z`).getUTCDay();
          const x = left + w * step;
          const y = top + weekday * step;
          const label = `${day.date}: ${day.count} contribution${day.count === 1 ? '' : 's'}, ` +
            `${day.commits} commit${day.commits === 1 ? '' : 's'}`;
          // Sweep left to right, with a small per-row offset for a diagonal wave.
          return `<rect x="${x}" y="${y}" width="${cell}" height="${cell}" rx="2" fill="${t.levels[day.level]}" class="pop" ${delay(600 + w * 18 + weekday * 25)}><title>${escapeXml(label)}</title></rect>`;
        })
        .join(''),
    )
    .join('');
}

function renderYearBars(data: ActivityData, t: Theme, top: number, chartHeight: number): string {
  const years = data.years;
  if (years.length === 0) return '';
  const max = Math.max(1, ...years.map((y) => y.total));
  const slot = INNER / years.length;
  const barWidth = Math.min(34, slot * 0.6);
  const baseline = top + chartHeight;
  const start = 1700;

  return years
    .map(({ year, total }, i) => {
      const height = Math.max(2, Math.round((total / max) * chartHeight));
      const cx = PAD + slot * i + slot / 2;
      const x = cx - barWidth / 2;
      return (
        `<line x1="${(cx - slot * 0.4).toFixed(1)}" y1="${baseline}" x2="${(cx + slot * 0.4).toFixed(1)}" y2="${baseline}" stroke="${t.divider}"/>` +
        `<rect x="${x.toFixed(1)}" y="${baseline - height}" width="${barWidth.toFixed(1)}" height="${height}" rx="2" fill="${t.accent}" class="grow-y" ${delay(start + i * 90)}><title>${year}: ${formatNumber(total)}</title></rect>` +
        `<g class="fade" ${delay(start + 500 + i * 90)}>` +
        text(cx, baseline - height - 6, formatNumber(total), { fill: t.title, 'font-size': 10, 'font-weight': 700, 'text-anchor': 'middle' }) +
        `</g>` +
        text(cx, baseline + 15, String(year), { fill: t.muted, 'font-size': 10, 'text-anchor': 'middle' })
      );
    })
    .join('');
}

export function renderActivitySvg(data: ActivityData, themeName: ThemeName): string {
  const t = THEMES[themeName];
  const statsTop = 128;
  const calendarLabelY = 236;
  const calendarTop = 248;
  const yearsLabelY = 382;
  const barsTop = 412;
  const barsHeight = 84;
  const footerY = barsTop + barsHeight + 50;
  const height = footerY + 34;
  const title = `Engineering activity: ${formatNumber(data.lifetimeContributions)} lifetime contributions, ` +
    `${formatNumber(data.contributionsLastYear)} in the last 365 days`;

  return [
    cardOpen(WIDTH, height, title, t, ODOMETER_CSS),
    cardHeader(t, 'Engineering activity', 'Public + private activity available through GitHub'),
    renderStats(data, t, statsTop),
    text(PAD, calendarLabelY, 'Contribution calendar / last 365 days (UTC)', { fill: t.muted, 'font-size': 11 }),
    renderCalendar(data, t, calendarTop),
    text(PAD, yearsLabelY, 'Contributions by calendar year', { fill: t.title, 'font-size': 14, 'font-weight': 600 }),
    renderYearBars(data, t, barsTop, barsHeight),
    text(PAD, footerY, 'Totals follow GitHub contribution rules; inaccessible activity may be anonymized or excluded.', { fill: t.muted, 'font-size': 10 }),
    text(PAD, footerY + 16, `Updated ${formatUtc(data.updatedAt)}`, { fill: t.muted, 'font-size': 10 }),
    cardClose(),
  ].join('\n');
}
