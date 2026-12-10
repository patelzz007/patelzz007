// Renders docs/index.html: an interactive version of the activity card for GitHub Pages.
// Self-contained (inline CSS + JS, data embedded as JSON), no dependencies.

import { THEMES, escapeXml, formatNumber, formatUtc } from './svg-shared.ts';
import type { ActivityData, CalendarDay } from './render-activity.ts';

export interface PageOptions {
  readonly user: string;
  readonly profileUrl: string;
}

interface Streaks {
  readonly longest: number;
  readonly current: number;
  readonly busiest: CalendarDay | null;
}

function streaks(days: ReadonlyArray<CalendarDay>): Streaks {
  let longest = 0;
  let run = 0;
  let busiest: CalendarDay | null = null;
  for (const day of days) {
    run = day.count > 0 ? run + 1 : 0;
    longest = Math.max(longest, run);
    if (!busiest || day.count > busiest.count) busiest = day;
  }
  // Current streak: count back from today; an empty today doesn't break it yet.
  let current = 0;
  for (let i = days.length - 1; i >= 0; i -= 1) {
    const day = days[i];
    if (day === undefined) break;
    if (day.count > 0) current += 1;
    else if (i !== days.length - 1) break;
  }
  return { longest, current, busiest: busiest && busiest.count > 0 ? busiest : null };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const prettyDate = (date: string): string => {
  const d = new Date(`${date}T00:00:00Z`);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
};

const daysLabel = (n: number): string => `${formatNumber(n)} day${n === 1 ? '' : 's'}`;

/** JSON that is safe inside <script>. */
const safeJson = (value: unknown): string => JSON.stringify(value).replace(/</g, '\\u003c');

export function renderActivityPage(data: ActivityData, options: PageOptions): string {
  const dark = THEMES.dark;
  const light = THEMES.light;
  const weeks = data.weeks.slice(-53);
  const days = weeks.flat();
  const s = streaks(days);
  const commitsInCalendar = days.reduce((sum, d) => sum + d.commits, 0);

  const stats: ReadonlyArray<readonly [string, string]> = [
    [formatNumber(data.lifetimeContributions), 'Lifetime contributions'],
    [formatNumber(data.contributionsLastYear), 'Contributions / 365 days'],
    [formatNumber(data.commitsLastYear), 'Commits / 365 days'],
    [formatNumber(data.activeDaysLastYear), 'Active days / 365 days'],
    [daysLabel(s.longest), 'Longest streak'],
    [daysLabel(s.current), 'Current streak'],
    [s.busiest ? formatNumber(s.busiest.count) : '0', s.busiest ? `Busiest day · ${prettyDate(s.busiest.date)}` : 'Busiest day'],
    [formatNumber(data.pullRequestsLastYear), 'Pull requests / 365 days'],
  ];

  // Month labels: put one above the first week that starts in a new month.
  const monthLabels = weeks.map((week, i) => {
    const first = week[0];
    if (!first) return '';
    const month = new Date(`${first.date}T00:00:00Z`).getUTCMonth();
    const prev = i > 0 ? weeks[i - 1]?.[0] : undefined;
    const prevMonth = prev ? new Date(`${prev.date}T00:00:00Z`).getUTCMonth() : -1;
    return month !== prevMonth && i < weeks.length - 1 ? MONTHS[month] ?? '' : '';
  });

  const maxYear = Math.max(1, ...data.years.map((y) => y.total));

  const cells = weeks
    .map((week, w) =>
      week
        .map((day) => {
          const weekday = new Date(`${day.date}T00:00:00Z`).getUTCDay();
          return `<button class="cell l${day.level}" style="grid-column:${w + 2};grid-row:${weekday + 2}" ` +
            `data-date="${day.date}" data-count="${day.count}" data-commits="${day.commits}" ` +
            `aria-label="${escapeXml(`${prettyDate(day.date)}: ${day.count} contributions, ${day.commits} commits`)}"></button>`;
        })
        .join(''),
    )
    .join('');

  const months = monthLabels
    .map((label, w) => (label ? `<span class="month" style="grid-column:${w + 2} / span 3">${label}</span>` : ''))
    .join('');

  const weekdays = ['', 'Mon', '', 'Wed', '', 'Fri', '']
    .map((label, i) => `<span class="weekday" style="grid-row:${i + 2}">${label}</span>`)
    .join('');

  const bars = data.years
    .map(({ year, total }) => {
      const pct = Math.max(1.5, (total / maxYear) * 100);
      return `<div class="year" tabindex="0" data-tip="${year}: ${formatNumber(total)} contributions">` +
        `<span class="year-value">${formatNumber(total)}</span>` +
        `<div class="bar-track"><div class="bar" style="height:${pct.toFixed(1)}%"></div></div>` +
        `<span class="year-label">${year}</span></div>`;
    })
    .join('');

  const themeVars = (t: typeof dark): string => `
    --bg: ${t.background}; --border: ${t.border}; --title: ${t.title}; --value: ${t.value};
    --muted: ${t.muted}; --divider: ${t.divider}; --accent: ${t.accent};
    --l0: ${t.levels[0]}; --l1: ${t.levels[1]}; --l2: ${t.levels[2]}; --l3: ${t.levels[3]}; --l4: ${t.levels[4]};
    --page: ${t === dark ? '#0d1117' : '#f6f8fa'};`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeXml(options.user)} · Engineering activity</title>
<meta name="description" content="Interactive GitHub contribution calendar for ${escapeXml(options.user)}">
<style>
  :root { color-scheme: light dark; ${themeVars(light)} }
  @media (prefers-color-scheme: dark) { :root { ${themeVars(dark)} } }
  * { box-sizing: border-box; }
  body { margin: 0; background: var(--page); color: var(--title);
    font: 14px/1.4 -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif; }
  main { max-width: 980px; margin: 32px auto; padding: 0 16px; }
  .card { background: var(--bg); border: 1px solid var(--border); border-radius: 10px; padding: 28px; }
  .accent { width: 28px; height: 3px; border-radius: 2px; background: var(--accent); }
  h1 { font-size: 24px; margin: 14px 0 4px; font-weight: 600; }
  h2 { font-size: 15px; margin: 32px 0 12px; font-weight: 600; }
  .sub, .muted { color: var(--muted); font-size: 12px; margin: 0; }
  a { color: var(--accent); text-decoration: none; font-weight: 600; }
  a:hover { text-decoration: underline; }
  .top { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; flex-wrap: wrap; }
  .stats { display: grid; grid-template-columns: repeat(4, 1fr); margin-top: 28px; row-gap: 22px; }
  .stat { padding: 0 14px; border-left: 1px solid var(--divider); }
  .stat:nth-child(4n+1) { border-left: 0; padding-left: 0; }
  .stat b { display: block; font-size: 26px; color: var(--value); line-height: 1.15; }
  .stat span { font-size: 10.5px; color: var(--muted); text-transform: uppercase; letter-spacing: .3px; }
  .cal-wrap { overflow-x: auto; padding: 4px 6px 6px 0; }
  .cal { display: grid; grid-template-columns: 30px repeat(${weeks.length}, minmax(0, 1fr)); grid-template-rows: 16px repeat(7, auto);
    gap: 3px; min-width: 720px; }
  .month { font-size: 10.5px; color: var(--muted); grid-row: 1; white-space: nowrap; }
  .weekday { font-size: 10px; color: var(--muted); grid-column: 1; align-self: center; }
  .cell { aspect-ratio: 1; width: 100%; border: 0; padding: 0; border-radius: 2px; cursor: pointer;
    outline-offset: 1px; transition: transform .1s ease; }
  .cell:hover, .cell:focus-visible, .cell.active { transform: scale(1.35); outline: 1.5px solid var(--title); z-index: 1; position: relative; }
  .l0 { background: var(--l0); } .l1 { background: var(--l1); } .l2 { background: var(--l2); }
  .l3 { background: var(--l3); } .l4 { background: var(--l4); }
  .legend { display: flex; justify-content: space-between; align-items: center; margin-top: 10px; gap: 12px; flex-wrap: wrap; }
  .scale { display: flex; align-items: center; gap: 3px; font-size: 11px; color: var(--muted); }
  .scale i { width: 11px; height: 11px; border-radius: 2px; display: inline-block; }
  .detail { margin-top: 14px; padding: 12px 14px; border: 1px solid var(--divider); border-radius: 8px; min-height: 46px;
    font-size: 13px; color: var(--muted); }
  .detail b { color: var(--title); }
  .tip { position: fixed; pointer-events: none; background: var(--title); color: var(--bg); font-size: 12px;
    padding: 6px 9px; border-radius: 6px; white-space: nowrap; opacity: 0; transform: translate(-50%, calc(-100% - 10px));
    transition: opacity .08s; z-index: 10; }
  .tip.show { opacity: 1; }
  .tip b { font-weight: 700; }
  .years { display: flex; gap: 6px; align-items: flex-end; height: 170px; }
  .year { flex: 1; display: flex; flex-direction: column; align-items: center; height: 100%; outline: none; cursor: default; }
  .year-value { font-size: 11px; font-weight: 700; margin-bottom: 4px; }
  .bar-track { flex: 1; width: 60%; max-width: 40px; display: flex; align-items: flex-end; border-bottom: 1px solid var(--divider); }
  .bar { width: 100%; background: var(--accent); border-radius: 3px 3px 0 0; transform-origin: bottom;
    animation: grow .9s cubic-bezier(.2,.8,.2,1) both; transition: filter .15s; }
  .year:hover .bar, .year:focus-visible .bar { filter: brightness(1.25); }
  .year-label { font-size: 11px; color: var(--muted); margin-top: 5px; }
  footer { margin-top: 28px; }
  @keyframes grow { from { transform: scaleY(0); } }
  @media (prefers-reduced-motion: reduce) { .bar { animation: none; } .cell { transition: none; } }
  @media (max-width: 640px) { .stats { grid-template-columns: repeat(2, 1fr); } .stat:nth-child(2n+1) { border-left: 0; padding-left: 0; } }
</style>
</head>
<body>
<main>
  <div class="card">
    <div class="top">
      <div>
        <div class="accent"></div>
        <h1>Engineering activity</h1>
        <p class="sub">Public + private activity available through GitHub · ${escapeXml(options.user)}</p>
      </div>
      <a href="${escapeXml(options.profileUrl)}">← Back to profile</a>
    </div>

    <div class="stats">
      ${stats.map(([value, label]) => `<div class="stat"><b>${escapeXml(value)}</b><span>${escapeXml(label)}</span></div>`).join('\n      ')}
    </div>

    <h2>Contribution calendar <span class="muted" style="font-weight:400">· last 365 days (UTC) · hover or tap a day</span></h2>
    <div class="cal-wrap">
      <div class="cal" id="cal">${months}${weekdays}${cells}</div>
    </div>
    <div class="legend">
      <p class="muted">${formatNumber(data.contributionsLastYear)} contributions and ${formatNumber(commitsInCalendar)} commits in the last year</p>
      <div class="scale">Less <i class="l0"></i><i class="l1"></i><i class="l2"></i><i class="l3"></i><i class="l4"></i> More</div>
    </div>
    <div class="detail" id="detail" aria-live="polite">Select a day to see its contributions and commits.</div>

    <h2>Contributions by calendar year</h2>
    <div class="years">${bars}</div>

    <footer>
      <p class="muted">Contributions include commits, pull requests, issues and reviews; commits count only repositories the update token can see. Totals follow GitHub contribution rules; inaccessible activity may be anonymized or excluded.</p>
      <p class="muted">Updated ${formatUtc(data.updatedAt)}</p>
    </footer>
  </div>
</main>
<div class="tip" id="tip" role="tooltip"></div>
<script id="meta" type="application/json">${safeJson({ months: MONTHS })}</script>
<script>
(() => {
  const MONTHS = JSON.parse(document.getElementById('meta').textContent).months;
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const tip = document.getElementById('tip');
  const detail = document.getElementById('detail');
  const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
  const pretty = (iso) => { const d = new Date(iso + 'T00:00:00Z'); return d.getUTCDate() + ' ' + MONTHS[d.getUTCMonth()] + ' ' + d.getUTCFullYear(); };
  const weekday = (iso) => DAYS[new Date(iso + 'T00:00:00Z').getUTCDay()];

  function place(el) {
    const r = el.getBoundingClientRect();
    tip.style.left = Math.min(window.innerWidth - 90, Math.max(90, r.left + r.width / 2)) + 'px';
    tip.style.top = r.top + 'px';
    tip.classList.add('show');
  }
  function showCell(cell) {
    const { date, count, commits } = cell.dataset;
    const c = Number(count), k = Number(commits);
    tip.innerHTML = '<b>' + plural(c, 'contribution') + '</b> · ' + plural(k, 'commit') + ' · ' + pretty(date);
    place(cell);
  }
  function select(cell) {
    document.querySelectorAll('.cell.active').forEach((el) => el.classList.remove('active'));
    cell.classList.add('active');
    const { date, count, commits } = cell.dataset;
    const c = Number(count), k = Number(commits);
    const other = Math.max(0, c - k);
    detail.innerHTML = '<b>' + weekday(date) + ', ' + pretty(date) + '</b> — ' + plural(c, 'contribution') +
      (c ? ': ' + plural(k, 'commit') + (other ? ' and ' + plural(other, 'other contribution') + ' (PRs, issues, reviews)' : '') : '') + '.';
  }
  const hide = () => tip.classList.remove('show');

  const cal = document.getElementById('cal');
  cal.addEventListener('pointerover', (e) => { if (e.target.classList.contains('cell')) showCell(e.target); });
  cal.addEventListener('pointerout', hide);
  cal.addEventListener('focusin', (e) => { if (e.target.classList.contains('cell')) { showCell(e.target); select(e.target); } });
  cal.addEventListener('focusout', hide);
  cal.addEventListener('click', (e) => { if (e.target.classList.contains('cell')) { select(e.target); showCell(e.target); } });

  document.querySelectorAll('.year').forEach((el) => {
    const show = () => { tip.textContent = el.dataset.tip; place(el.querySelector('.bar')); };
    el.addEventListener('pointerover', show);
    el.addEventListener('focus', show);
    el.addEventListener('pointerout', hide);
    el.addEventListener('blur', hide);
  });
  window.addEventListener('scroll', hide, { passive: true });

  // Start with the latest active day selected.
  const active = [...document.querySelectorAll('.cell')].filter((c) => Number(c.dataset.count) > 0);
  if (active.length) select(active[active.length - 1]);
})();
</script>
</body>
</html>
`;
}
