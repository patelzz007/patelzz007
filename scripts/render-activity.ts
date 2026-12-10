// Pure SVG renderer for the "Engineering activity" card. No dependencies.

export type ContributionLevel = 0 | 1 | 2 | 3 | 4;

export interface CalendarDay {
  readonly date: string; // YYYY-MM-DD
  readonly count: number;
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

export type ThemeName = 'dark' | 'light';

interface Theme {
  readonly background: string;
  readonly border: string;
  readonly title: string;
  readonly value: string;
  readonly muted: string;
  readonly divider: string;
  readonly accent: string;
  readonly levels: Readonly<Record<ContributionLevel, string>>;
}

const THEMES: Readonly<Record<ThemeName, Theme>> = {
  dark: {
    background: '#161b22',
    border: '#30363d',
    title: '#f0f6fc',
    value: '#ffffff',
    muted: '#9ba7b4',
    divider: '#30363d',
    accent: '#1fb5b0',
    levels: { 0: '#21262d', 1: '#0f4a4f', 2: '#137a79', 3: '#1aa5a1', 4: '#7fe3df' },
  },
  light: {
    background: '#ffffff',
    border: '#d0d7de',
    title: '#1f2328',
    value: '#1f2328',
    muted: '#59636e',
    divider: '#d8dee4',
    accent: '#138f8b',
    levels: { 0: '#eff2f5', 1: '#b5e6e3', 2: '#6fcac5', 3: '#22a39e', 4: '#0b6764' },
  },
};

const FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif";
const WIDTH = 860;
const PAD = 28;
const INNER = WIDTH - PAD * 2;

const escapeXml = (text: string): string =>
  text.replace(/[<>&'"]/g, (ch) => {
    switch (ch) {
      case '<': return '&lt;';
      case '>': return '&gt;';
      case '&': return '&amp;';
      case "'": return '&apos;';
      default: return '&quot;';
    }
  });

const formatNumber = (n: number): string => new Intl.NumberFormat('en-US').format(n);

const text = (
  x: number,
  y: number,
  content: string,
  attrs: Readonly<Record<string, string | number>> = {},
): string => {
  const attrString = Object.entries(attrs)
    .map(([key, val]) => `${key}="${escapeXml(String(val))}"`)
    .join(' ');
  return `<text x="${x}" y="${y}" ${attrString}>${escapeXml(content)}</text>`;
};

const formatUtc = (d: Date): string => {
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ` +
    `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} UTC`;
};

function renderStats(data: ActivityData, t: Theme, top: number): string {
  const cells: ReadonlyArray<readonly [number, string]> = [
    [data.lifetimeContributions, 'LIFETIME CONTRIBUTIONS'],
    [data.contributionsLastYear, 'CONTRIBUTIONS / 365 DAYS'],
    [data.commitsLastYear, 'COMMIT CONTRIBUTIONS / 365D'],
    [data.activeDaysLastYear, 'ACTIVE DAYS / 365 DAYS'],
    [data.pullRequestsLastYear, 'PULL REQUESTS / 365 DAYS'],
    [data.reviewsLastYear, 'PR REVIEWS / 365 DAYS'],
    [data.publicRepositories, 'PUBLIC REPOSITORIES'],
    [data.memberSince, 'GITHUB MEMBER SINCE'],
  ];
  const colWidth = INNER / 4;
  const rowHeight = 62;

  return cells
    .map(([value, label], i) => {
      const col = i % 4;
      const row = Math.floor(i / 4);
      const x = PAD + col * colWidth + (col === 0 ? 0 : 12);
      const y = top + row * rowHeight;
      // Years shouldn't get a thousands separator.
      const shown = label === 'GITHUB MEMBER SINCE' ? String(value) : formatNumber(value);
      const divider = col === 0
        ? ''
        : `<line x1="${PAD + col * colWidth}" y1="${y - 26}" x2="${PAD + col * colWidth}" y2="${y + 22}" stroke="${t.divider}"/>`;
      return divider +
        text(x, y, shown, { fill: t.value, 'font-size': 26, 'font-weight': 700 }) +
        text(x, y + 18, label, { fill: t.muted, 'font-size': 9.5, 'letter-spacing': 0.3 });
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
          const label = `${day.date}: ${day.count} contribution${day.count === 1 ? '' : 's'}`;
          return `<rect x="${x}" y="${y}" width="${cell}" height="${cell}" rx="2" fill="${t.levels[day.level]}"><title>${escapeXml(label)}</title></rect>`;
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

  return years
    .map(({ year, total }, i) => {
      const height = Math.max(2, Math.round((total / max) * chartHeight));
      const cx = PAD + slot * i + slot / 2;
      const x = cx - barWidth / 2;
      return (
        `<rect x="${x.toFixed(1)}" y="${baseline - height}" width="${barWidth.toFixed(1)}" height="${height}" rx="2" fill="${t.accent}"><title>${year}: ${formatNumber(total)}</title></rect>` +
        `<line x1="${(cx - slot * 0.4).toFixed(1)}" y1="${baseline}" x2="${(cx + slot * 0.4).toFixed(1)}" y2="${baseline}" stroke="${t.divider}"/>` +
        text(cx, baseline - height - 6, formatNumber(total), { fill: t.title, 'font-size': 10, 'font-weight': 700, 'text-anchor': 'middle' }) +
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

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${height}" viewBox="0 0 ${WIDTH} ${height}" role="img" aria-labelledby="title">`,
    `<title id="title">Engineering activity: ${formatNumber(data.lifetimeContributions)} lifetime contributions, ${formatNumber(data.contributionsLastYear)} in the last 365 days</title>`,
    `<rect x="0.5" y="0.5" width="${WIDTH - 1}" height="${height - 1}" rx="8" fill="${t.background}" stroke="${t.border}"/>`,
    `<g font-family="${FONT}">`,
    `<rect x="${PAD}" y="26" width="28" height="3" rx="1.5" fill="${t.accent}"/>`,
    text(PAD, 56, 'Engineering activity', { fill: t.title, 'font-size': 22, 'font-weight': 600 }),
    text(PAD, 74, 'Public + private activity available through GitHub', { fill: t.muted, 'font-size': 11 }),
    renderStats(data, t, statsTop),
    text(PAD, calendarLabelY, 'Contribution calendar / last 365 days (UTC)', { fill: t.muted, 'font-size': 11 }),
    renderCalendar(data, t, calendarTop),
    text(PAD, yearsLabelY, 'Contributions by calendar year', { fill: t.title, 'font-size': 14, 'font-weight': 600 }),
    renderYearBars(data, t, barsTop, barsHeight),
    text(PAD, footerY, 'Totals follow GitHub contribution rules; inaccessible activity may be anonymized or excluded.', { fill: t.muted, 'font-size': 10 }),
    text(PAD, footerY + 16, `Updated ${formatUtc(data.updatedAt)}`, { fill: t.muted, 'font-size': 10 }),
    `</g>`,
    `</svg>`,
  ].join('\n');
}
