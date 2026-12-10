// Renders docs/index.html: an interactive portfolio + activity explorer for GitHub Pages.
// Self-contained (inline CSS + JS, data embedded as JSON), no dependencies.

import { THEMES, escapeXml, formatNumber, formatUtc } from './svg-shared.ts';
import type { Theme } from './svg-shared.ts';
import type { CalendarDay } from './render-activity.ts';
import type { ProfileData } from './model.ts';
import { currentStreak, lastDays, longestStreak } from './model.ts';
import { nowSentence, skylineBox, skylineScene, summarizeRhythm } from './render-extra.ts';
import type { ExperienceItem, Identity, Link, StackGroup } from './profile-config.ts';

export interface PageContent {
  readonly identity: Identity;
  readonly links: ReadonlyArray<Link>;
  readonly contactUrl: string;
  readonly openTo: ReadonlyArray<string>;
  readonly stack: ReadonlyArray<StackGroup>;
  readonly experience: ReadonlyArray<ExperienceItem>;
  readonly featuredDetails: Readonly<Record<string, ReadonlyArray<string>>>;
  readonly zoneLabel: string;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const e = escapeXml;

const prettyDate = (date: string): string => {
  const d = new Date(`${date}T00:00:00Z`);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
};
const plural = (n: number, w: string): string => `${formatNumber(n)} ${w}${n === 1 ? '' : 's'}`;

/** JSON that is safe inside <script>. */
const safeJson = (value: unknown): string => JSON.stringify(value).replace(/</g, '\\u003c');

const themeVars = (t: Theme, page: string): string => `
  --bg: ${t.background}; --border: ${t.border}; --title: ${t.title}; --value: ${t.value};
  --muted: ${t.muted}; --divider: ${t.divider}; --accent: ${t.accent}; --chip: ${t.chip};
  --chip-border: ${t.chipBorder}; --chip-text: ${t.chipText}; --online: ${t.online}; --track: ${t.track};
  --l0: ${t.levels[0]}; --l1: ${t.levels[1]}; --l2: ${t.levels[2]}; --l3: ${t.levels[3]}; --l4: ${t.levels[4]};
  --page: ${page};`;

type DayTuple = readonly [string, number, number, number];
const tuple = (d: CalendarDay): DayTuple => [d.date, d.count, d.commits, d.level];

export function renderActivityPage(data: ProfileData, c: PageContent): string {
  const a = data.activity;
  const last = lastDays(a.weeks);
  const busiest = last.reduce<CalendarDay | null>((best, d) => (!best || d.count > best.count ? d : best), null);
  const r = summarizeRhythm(data.rhythm);
  const now = nowSentence(data.now);
  const shortRepo = (repo: string): string =>
    repo.toLowerCase().startsWith(`${data.user.toLowerCase()}/`) ? repo.slice(data.user.length + 1) : repo;

  // ----- embedded data -----
  const ranges = [
    { key: 'last', label: 'Last 365 days', total: a.contributionsLastYear, restricted: data.restrictedLastYear, days: last.map(tuple) },
    ...data.years.toReversed().map((y) => ({ key: String(y.year), label: String(y.year), total: y.total, restricted: y.restricted, days: y.days.map(tuple) })),
  ];
  const log: Record<string, ReadonlyArray<readonly [string, string, string]>> = {};
  for (const [date, entries] of data.commitLog) log[date] = entries.map((x) => [shortRepo(x.repo), x.message, x.url]);
  const priv: Record<string, number> = {};
  for (const [date, repos] of data.repoDays) {
    const n = repos.filter((x) => x.isPrivate).reduce((s, x) => s + x.commits, 0);
    if (n > 0) priv[date] = n;
  }

  // ----- stats -----
  const stats: ReadonlyArray<readonly [number, string, string]> = [
    [a.lifetimeContributions, '', 'Lifetime contributions'],
    [a.contributionsLastYear, '', 'Contributions / 365 days'],
    [a.commitsLastYear, '', 'Commits / 365 days'],
    [a.activeDaysLastYear, '', 'Active days / 365 days'],
    [longestStreak(last), ' days', 'Longest streak'],
    [currentStreak(last), currentStreak(last) === 1 ? ' day' : ' days', 'Current streak'],
    [busiest?.count ?? 0, '', busiest && busiest.count > 0 ? `Busiest day · ${prettyDate(busiest.date)}` : 'Busiest day'],
    [a.pullRequestsLastYear, '', 'Pull requests / 365 days'],
  ];

  // ----- skyline (inline, themed by CSS variables) -----
  const firstWeekday = new Date(`${last[0]?.date ?? '1970-01-01'}T00:00:00Z`).getUTCDay();
  const box = skylineBox(Math.ceil((last.length + firstWeekday) / 7));
  const skyline = skylineScene(
    last,
    { 0: 'var(--l0)', 1: 'var(--l1)', 2: 'var(--l2)', 3: 'var(--l3)', 4: 'var(--l4)' },
    box.originDx + 4,
    box.originDy + 4,
    { animate: true, interactive: true },
  );

  // ----- rhythm -----
  const maxDay = Math.max(1, ...data.rhythm.byWeekday);
  const maxHour = Math.max(1, ...data.rhythm.byHour);
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const weekdayBars = data.rhythm.byWeekday
    .map((v, i) => `<div class="rb${DAYS[i] === r.bestDay ? ' hi' : ''}" data-tip="${e(`${DAYS[i] ?? ''}: ${plural(v, 'commit')}`)}" tabindex="0">` +
      `<div class="rb-bar" style="height:${Math.max(2, (v / maxDay) * 100).toFixed(1)}%"></div><span>${(DAYS[i] ?? '').slice(0, 3)}</span></div>`)
    .join('');
  const hourBars = data.rhythm.byHour
    .map((v, h) => `<div class="rb${h === r.peakHour ? ' hi' : ''}" data-tip="${e(`${String(h).padStart(2, '0')}:00–${String((h + 1) % 24).padStart(2, '0')}:00: ${plural(v, 'commit')}`)}" tabindex="0">` +
      `<div class="rb-bar" style="height:${Math.max(2, (v / maxHour) * 100).toFixed(1)}%"></div><span>${h % 6 === 0 ? String(h).padStart(2, '0') : ''}</span></div>`)
    .join('');

  // ----- languages -----
  const langTotal = data.languages.languages.reduce((s, l) => s + l.bytes, 0);
  const topLangs = data.languages.languages.slice(0, 8);
  const langBar = topLangs
    .map((l) => `<span style="width:${((l.bytes / Math.max(1, langTotal)) * 100).toFixed(2)}%;background:${e(l.color)}" data-tip="${e(`${l.name}: ${((l.bytes / Math.max(1, langTotal)) * 100).toFixed(1)}%`)}"></span>`)
    .join('');
  const langLegend = topLangs
    .map((l) => `<li><i style="background:${e(l.color)}"></i><b>${e(l.name)}</b><span>${((l.bytes / Math.max(1, langTotal)) * 100).toFixed(1)}%</span></li>`)
    .join('');

  // ----- projects -----
  const featured = data.featured
    .map((p) => `<a class="project" href="${e(p.url)}">
        <span class="kicker">Featured project</span>
        <h3>${e(p.name)}</h3>
        <p>${e(p.description)}</p>
        <div class="chips small">${p.topics.map((t) => `<span>${e(t)}</span>`).join('')}</div>
        ${(c.featuredDetails[p.name] ?? []).length ? `<ul>${(c.featuredDetails[p.name] ?? []).map((d) => `<li>${e(d)}</li>`).join('')}</ul>` : ''}
        <div class="meta">${p.language ? `<i style="background:${e(p.language.color)}"></i>${e(p.language.name)} · ` : ''}★ ${plural(p.stars, 'star')} · ${plural(p.forks, 'fork')} · Updated ${e(prettyDate(p.pushedAt.slice(0, 10)))}<b>View repository →</b></div>
      </a>`)
    .join('');
  const recent = data.languages.recent
    .map((p) => `<a class="repo" href="${e(p.url)}"><b>${e(p.name)}</b><span>${e(p.description || 'No description yet.')}</span>` +
      `<em>${p.language ? `<i style="background:${e(p.language.color)}"></i>${e(p.language.name)} · ` : ''}★ ${p.stars} · ${e(prettyDate(p.pushedAt.slice(0, 10)))}</em></a>`)
    .join('');

  const stack = c.stack
    .map((g) => `<div class="stack-row"><h4>${e(g.label)}</h4><div class="chips">${g.items.map((i) => `<span>${e(i)}</span>`).join('')}</div></div>`)
    .join('');

  const experience = c.experience
    .map((x, i) => `<details${i === 0 ? ' open' : ''}><summary><b>${e(x.title)}</b><span>${e(x.kicker)}</span></summary><ul>${x.points.map((p) => `<li>${e(p)}</li>`).join('')}</ul></details>`)
    .join('');

  const links = c.links.map((l) => `<a class="btn ghost" href="${e(l.url)}">${e(l.label)}</a>`).join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${e(c.identity.name)} · ${e(c.identity.role)}</title>
<meta name="description" content="${e(c.identity.about)}">
<meta property="og:title" content="${e(c.identity.name)} · ${e(c.identity.role)}">
<meta property="og:description" content="${e(c.identity.tagline)}">
<style>
  :root { color-scheme: light dark; ${themeVars(THEMES.light, '#f6f8fa')} }
  @media (prefers-color-scheme: dark) { :root { ${themeVars(THEMES.dark, '#0d1117')} } }
  * { box-sizing: border-box; }
  html { scroll-behavior: smooth; scroll-padding-top: 70px; }
  body { margin: 0; background: var(--page); color: var(--title);
    font: 14px/1.5 -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif; }
  a { color: var(--accent); text-decoration: none; }
  nav { position: sticky; top: 0; z-index: 20; backdrop-filter: blur(10px); background: color-mix(in srgb, var(--page) 82%, transparent);
    border-bottom: 1px solid var(--border); }
  nav .in { max-width: 1040px; margin: 0 auto; padding: 10px 16px; display: flex; gap: 18px; align-items: center; }
  nav .brand { font-weight: 700; color: var(--title); margin-right: auto; }
  nav .links { display: flex; gap: 14px; overflow-x: auto; }
  nav .links a { color: var(--muted); font-size: 13px; white-space: nowrap; }
  nav .links a:hover, nav .links a.on { color: var(--title); }
  main { max-width: 1040px; margin: 0 auto; padding: 24px 16px 60px; display: grid; gap: 18px; }
  .card { background: var(--bg); border: 1px solid var(--border); border-radius: 12px; padding: 28px; }
  .accent { width: 28px; height: 3px; border-radius: 2px; background: var(--accent); margin-bottom: 14px; }
  h2 { font-size: 22px; margin: 0 0 2px; font-weight: 600; }
  h3 { margin: 0; }
  .sub { color: var(--muted); font-size: 12.5px; margin: 0 0 20px; }
  .muted { color: var(--muted); font-size: 12px; }
  .btn { display: inline-block; padding: 8px 14px; border-radius: 8px; font-weight: 600; font-size: 13px; background: var(--accent); color: #fff; }
  .btn.ghost { background: transparent; color: var(--title); border: 1px solid var(--border); }
  .btn:hover { filter: brightness(1.1); }
  /* hero */
  .hero { position: relative; overflow: hidden; background: linear-gradient(135deg, #1d3a4c, #1a4456); color: #fff; border: 0; padding: 40px; }
  .hero::after { content: ''; position: absolute; right: -60px; top: 0; bottom: 0; width: 260px; background: linear-gradient(115deg, transparent 40%, rgba(31,181,176,.55) 40%); }
  .hero .kick { letter-spacing: 3px; font-size: 12px; font-weight: 600; color: #c9d6de; }
  .hero h1 { font-size: 46px; margin: 6px 0 4px; letter-spacing: -.5px; }
  .hero .role { font-size: 19px; color: #e6eef2; margin: 0; }
  .hero .tag { color: #b7c7d0; margin: 10px 0 18px; }
  .hero .about { max-width: 640px; color: #d5e1e7; position: relative; z-index: 1; }
  .hero .actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 20px; position: relative; z-index: 1; }
  .hero .btn.ghost { color: #fff; border-color: rgba(255,255,255,.3); }
  .open { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-top: 18px; position: relative; z-index: 1; }
  .dot { width: 10px; height: 10px; border-radius: 50%; background: #3fb950; position: relative; }
  .dot::after { content: ''; position: absolute; inset: 0; border-radius: 50%; background: #3fb950; animation: pulse 2s ease-out infinite; }
  .open span.t { font-weight: 700; }
  .open .pill { border: 1px solid rgba(255,255,255,.25); border-radius: 999px; padding: 2px 10px; font-size: 12.5px; color: #e6eef2; }
  /* now */
  .now { display: flex; gap: 14px; align-items: center; flex-wrap: wrap; padding: 16px 22px; }
  .now .tagpill { font-size: 10.5px; letter-spacing: 1.2px; font-weight: 700; padding: 3px 10px; border-radius: 999px; background: var(--chip); border: 1px solid var(--chip-border); color: var(--chip-text); }
  .now .latest { flex: 1; min-width: 240px; }
  .now .latest b { margin-right: 6px; }
  .now .latest span { color: var(--muted); }
  .now .sum { color: var(--accent); font-weight: 600; font-size: 13px; }
  .caret { display: inline-block; width: 2px; height: 15px; background: var(--accent); vertical-align: -2px; margin-left: 4px; animation: blink 1.2s steps(1) infinite; }
  /* stats */
  .stats { display: grid; grid-template-columns: repeat(4, 1fr); row-gap: 22px; }
  .stat { padding: 0 14px; border-left: 1px solid var(--divider); }
  .stat:nth-child(4n+1) { border-left: 0; padding-left: 0; }
  .stat b { display: block; font-size: 28px; color: var(--value); line-height: 1.15; font-variant-numeric: tabular-nums; }
  .stat span { font-size: 10.5px; color: var(--muted); text-transform: uppercase; letter-spacing: .3px; }
  /* tabs + calendar */
  .tabs { display: flex; gap: 6px; flex-wrap: wrap; margin: 26px 0 14px; }
  .tabs button { font: inherit; font-size: 12.5px; padding: 5px 12px; border-radius: 999px; cursor: pointer;
    border: 1px solid var(--border); background: transparent; color: var(--muted); }
  .tabs button[aria-selected="true"] { background: var(--accent); border-color: var(--accent); color: #fff; font-weight: 600; }
  .cal-wrap { overflow-x: auto; padding: 4px 6px 6px 0; }
  .cal { display: grid; gap: 3px; min-width: 720px; grid-template-rows: 16px repeat(7, auto); }
  .month { font-size: 10.5px; color: var(--muted); grid-row: 1; white-space: nowrap; }
  .weekday { font-size: 10px; color: var(--muted); grid-column: 1; align-self: center; }
  .cell { aspect-ratio: 1; width: 100%; border: 0; padding: 0; border-radius: 2px; cursor: pointer; transition: transform .1s ease;
    animation: pop .35s ease-out both; }
  .cell:hover, .cell:focus-visible, .cell.active { transform: scale(1.35); outline: 1.5px solid var(--title); z-index: 1; position: relative; }
  .l0 { background: var(--l0); } .l1 { background: var(--l1); } .l2 { background: var(--l2); } .l3 { background: var(--l3); } .l4 { background: var(--l4); }
  .legend { display: flex; justify-content: space-between; align-items: center; margin-top: 10px; gap: 12px; flex-wrap: wrap; }
  .scale { display: flex; align-items: center; gap: 3px; font-size: 11px; color: var(--muted); }
  .scale i { width: 11px; height: 11px; border-radius: 2px; display: inline-block; }
  .detail { margin-top: 14px; padding: 14px 16px; border: 1px solid var(--divider); border-radius: 10px; font-size: 13px; color: var(--muted); }
  .detail h4 { margin: 0 0 8px; font-size: 14px; color: var(--title); }
  .detail ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
  .detail li { display: flex; gap: 8px; align-items: baseline; }
  .detail li code { font-size: 11px; padding: 1px 7px; border-radius: 999px; background: var(--chip); color: var(--chip-text); border: 1px solid var(--chip-border); white-space: nowrap; }
  .detail li a { color: var(--title); }
  .detail li a:hover { color: var(--accent); }
  .detail .more { margin-top: 8px; font-size: 12px; }
  /* year bars */
  .years { display: flex; gap: 6px; align-items: flex-end; height: 170px; margin-top: 8px; }
  .year { flex: 1; display: flex; flex-direction: column; align-items: center; height: 100%; cursor: pointer; border: 0; background: none; font: inherit; color: inherit; padding: 0; }
  .year-value { font-size: 11px; font-weight: 700; margin-bottom: 4px; }
  .bar-track { flex: 1; width: 60%; max-width: 40px; display: flex; align-items: flex-end; border-bottom: 1px solid var(--divider); }
  .bar { width: 100%; background: var(--accent); border-radius: 3px 3px 0 0; transform-origin: bottom; animation: grow .9s cubic-bezier(.2,.8,.2,1) both; transition: filter .15s; }
  .year:hover .bar, .year.sel .bar { filter: brightness(1.3); }
  .year.sel .year-label { color: var(--title); font-weight: 700; }
  .year-label { font-size: 11px; color: var(--muted); margin-top: 5px; }
  /* skyline */
  .skyline svg { width: 100%; height: auto; display: block; }
  .skyline .building, .skyline .tile { cursor: pointer; }
  .skyline .building:hover polygon:last-child, .skyline .tile:hover { filter: brightness(1.45); }
  .rise { transform-box: fill-box; transform-origin: 50% 100%; animation: rise .9s cubic-bezier(.2,.9,.25,1.15) both; }
  /* rhythm */
  .rhythm-head { display: grid; grid-template-columns: repeat(3, 1fr); margin-bottom: 22px; }
  .rhythm-grid { display: grid; grid-template-columns: 1fr 2.4fr; gap: 40px; }
  .rhythm-grid h4 { margin: 0 0 8px; font-size: 12.5px; }
  .rbars { display: flex; gap: 4px; align-items: flex-end; height: 130px; border-bottom: 1px solid var(--divider); }
  .rb { flex: 1; height: 100%; display: flex; flex-direction: column; justify-content: flex-end; align-items: center; position: relative; outline: none; }
  .rb-bar { width: 100%; background: var(--accent); border-radius: 3px 3px 0 0; transform-origin: bottom; animation: grow .9s cubic-bezier(.2,.8,.2,1) both; }
  .rb.hi .rb-bar { background: var(--l4); }
  .rb:hover .rb-bar, .rb:focus-visible .rb-bar { filter: brightness(1.3); }
  .rb span { position: absolute; bottom: -20px; font-size: 10px; color: var(--muted); }
  /* projects, stack, experience, languages */
  .project { display: block; color: inherit; border: 1px solid var(--border); border-radius: 12px; padding: 22px; transition: border-color .15s, transform .15s; }
  .project:hover { border-color: var(--accent); transform: translateY(-2px); }
  .project .kicker { font-size: 10.5px; letter-spacing: 1.5px; font-weight: 700; color: var(--accent); text-transform: uppercase; }
  .project h3 { font-size: 22px; margin: 4px 0; }
  .project p { color: var(--muted); margin: 0 0 12px; }
  .project ul { margin: 14px 0 0; padding-left: 18px; color: var(--muted); }
  .project .meta { display: flex; align-items: center; gap: 6px; margin-top: 16px; padding-top: 12px; border-top: 1px solid var(--divider); color: var(--muted); font-size: 12.5px; }
  .project .meta b { margin-left: auto; color: var(--accent); }
  .meta i, .repo em i, .langs li i { width: 10px; height: 10px; border-radius: 50%; display: inline-block; margin-right: 4px; vertical-align: -1px; }
  .repos { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 10px; margin-top: 14px; }
  .repo { border: 1px solid var(--border); border-radius: 10px; padding: 12px 14px; display: grid; gap: 2px; color: inherit; }
  .repo:hover { border-color: var(--accent); }
  .repo b { color: var(--accent); }
  .repo span { color: var(--muted); font-size: 12.5px; }
  .repo em { font-style: normal; color: var(--muted); font-size: 11.5px; }
  .chips { display: flex; flex-wrap: wrap; gap: 7px; }
  .chips span { padding: 4px 12px; border-radius: 999px; background: var(--chip); border: 1px solid var(--chip-border); color: var(--chip-text); font-size: 12.5px; font-weight: 500; }
  .chips.small span { font-size: 11px; padding: 2px 10px; }
  .stack-row { display: grid; grid-template-columns: 110px 1fr; gap: 12px; align-items: center; padding: 10px 0; border-top: 1px dashed var(--divider); }
  .stack-row:first-child { border-top: 0; }
  .stack-row h4 { margin: 0; font-size: 11px; letter-spacing: .8px; text-transform: uppercase; color: var(--muted); }
  details { border: 1px solid var(--border); border-radius: 10px; padding: 0 16px; margin-bottom: 10px; }
  summary { cursor: pointer; padding: 14px 0; display: flex; gap: 10px; align-items: baseline; list-style: none; }
  summary::-webkit-details-marker { display: none; }
  summary::before { content: '+'; color: var(--accent); font-weight: 700; width: 12px; }
  details[open] summary::before { content: '–'; }
  summary span { color: var(--muted); font-size: 12.5px; }
  details ul { margin: 0 0 14px; color: var(--muted); }
  .langbar { display: flex; height: 14px; border-radius: 7px; overflow: hidden; background: var(--track); }
  .langbar span { height: 100%; animation: growx 1s cubic-bezier(.2,.8,.2,1) both; transform-origin: left; }
  .langs { list-style: none; padding: 0; margin: 14px 0 0; display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px 18px; }
  .langs li { display: flex; align-items: center; gap: 4px; font-size: 12.5px; }
  .langs li span { margin-left: auto; color: var(--muted); }
  footer { text-align: center; color: var(--muted); font-size: 12px; }
  .tip { position: fixed; pointer-events: none; background: var(--title); color: var(--bg); font-size: 12px; padding: 6px 9px; border-radius: 6px;
    white-space: nowrap; opacity: 0; transform: translate(-50%, calc(-100% - 10px)); transition: opacity .08s; z-index: 30; }
  .tip.show { opacity: 1; }
  .reveal { opacity: 0; transform: translateY(14px); transition: opacity .6s ease, transform .6s ease; }
  .reveal.in { opacity: 1; transform: none; }
  @keyframes grow { from { transform: scaleY(0); } }
  @keyframes growx { from { transform: scaleX(0); } }
  @keyframes rise { from { transform: scaleY(0); } }
  @keyframes pop { from { opacity: 0; transform: scale(.4); } }
  @keyframes pulse { from { opacity: .7; transform: scale(1); } to { opacity: 0; transform: scale(3); } }
  @keyframes blink { 50% { opacity: 0; } }
  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after { animation: none !important; transition: none !important; }
    .reveal { opacity: 1; transform: none; }
  }
  @media (max-width: 720px) {
    .stats, .rhythm-head { grid-template-columns: repeat(2, 1fr); }
    .stat:nth-child(2n+1) { border-left: 0; padding-left: 0; }
    .rhythm-grid { grid-template-columns: 1fr; }
    .langs { grid-template-columns: repeat(2, 1fr); }
    .hero h1 { font-size: 34px; }
    .card { padding: 20px; }
  }
</style>
</head>
<body>
<nav><div class="in">
  <a class="brand" href="#top">${e(c.identity.name)}</a>
  <div class="links">
    <a href="#activity">Activity</a><a href="#skyline">Skyline</a><a href="#rhythm">Rhythm</a>
    <a href="#projects">Projects</a><a href="#stack">Stack</a><a href="#experience">Experience</a><a href="#languages">Languages</a>
  </div>
  <a class="btn" href="${e(c.contactUrl)}">Get in touch</a>
</div></nav>

<main id="top">
  <section class="card hero">
    <div class="kick">SOFTWARE ENGINEERING / 11+ YEARS</div>
    <h1>${e(c.identity.name)}</h1>
    <p class="role">${e(c.identity.role)}</p>
    <p class="tag">${e(c.identity.tagline)}</p>
    <p class="about">${e(c.identity.about)}</p>
    <div class="open"><span class="dot"></span><span class="t">Open to</span>${c.openTo.map((o) => `<span class="pill">${e(o)}</span>`).join('')}</div>
    <div class="actions"><a class="btn" href="${e(c.contactUrl)}">Get in touch →</a>${links}</div>
  </section>

  <section class="card now">
    <span class="tagpill">NOW</span>
    <div class="latest"><b>Latest:</b><span>${e(now.latest)}</span><i class="caret"></i></div>
    <div class="sum">${e(now.summary)}</div>
  </section>

  <section class="card reveal" id="activity">
    <div class="accent"></div>
    <h2>Engineering activity</h2>
    <p class="sub">Public + private activity available through GitHub · pick a year, then hover or tap any day</p>
    <div class="stats">
      ${stats.map(([value, suffix, label]) => `<div class="stat"><b data-to="${value}" data-suffix="${e(suffix)}">${formatNumber(value)}${e(suffix)}</b><span>${e(label)}</span></div>`).join('\n      ')}
    </div>
    <div class="tabs" role="tablist" id="tabs"></div>
    <div class="cal-wrap"><div class="cal" id="cal"></div></div>
    <div class="legend">
      <p class="muted" id="range-summary"></p>
      <div class="scale">Less <i class="l0"></i><i class="l1"></i><i class="l2"></i><i class="l3"></i><i class="l4"></i> More</div>
    </div>
    <div class="detail" id="detail" aria-live="polite">Select a day to see what happened.</div>
    <h2 style="font-size:15px;margin-top:30px">Contributions by calendar year <span class="muted" style="font-weight:400">· click a bar to open that year</span></h2>
    <div class="years" id="years">${a.years.map(({ year, total }) => `<button class="year" data-year="${year}" data-tip="${year}: ${formatNumber(total)} contributions"><span class="year-value">${formatNumber(total)}</span><div class="bar-track"><div class="bar" style="height:${Math.max(1.5, (total / Math.max(1, ...a.years.map((y) => y.total))) * 100).toFixed(1)}%"></div></div><span class="year-label">${year}</span></button>`).join('')}</div>
  </section>

  <section class="card skyline reveal" id="skyline">
    <div class="accent"></div>
    <h2>Contribution skyline</h2>
    <p class="sub">The last 365 days in 3D · every tower is one day · hover or tap a tower</p>
    <svg viewBox="0 0 ${Math.ceil(box.width + 8)} ${Math.ceil(box.height + 8)}" role="img" aria-label="3D contribution skyline for the last 365 days">${skyline}</svg>
  </section>

  <section class="card reveal" id="rhythm">
    <div class="accent"></div>
    <h2>Coding rhythm</h2>
    <p class="sub">When I commit · ${plural(data.rhythm.total, 'commit')} in the last 12 months · ${e(c.zoneLabel)}</p>
    <div class="rhythm-head stats">
      <div class="stat"><b>${e(r.bestDay)}s</b><span>Most active day</span></div>
      <div class="stat"><b>${String(r.peakHour).padStart(2, '0')}:00</b><span>Peak hour</span></div>
      <div class="stat"><b>${e(r.persona)}</b><span>${r.personaShare}% of commits ${e(r.personaRange)}</span></div>
    </div>
    <div class="rhythm-grid">
      <div><h4>By weekday</h4><div class="rbars">${weekdayBars}</div></div>
      <div><h4>By hour of day</h4><div class="rbars">${hourBars}</div></div>
    </div>
  </section>

  <section class="card reveal" id="projects">
    <div class="accent"></div>
    <h2>Projects</h2>
    <p class="sub">Featured work and recently active public repositories</p>
    ${featured}
    <div class="repos">${recent}</div>
  </section>

  <section class="card reveal" id="stack">
    <div class="accent"></div>
    <h2>Tech stack</h2>
    <p class="sub">What I build with day to day</p>
    ${stack}
  </section>

  <section class="card reveal" id="experience">
    <div class="accent"></div>
    <h2>Experience</h2>
    <p class="sub">Domains I've built for</p>
    ${experience}
  </section>

  <section class="card reveal" id="languages">
    <div class="accent"></div>
    <h2>Languages</h2>
    <p class="sub">Code by size across ${data.languages.repoCount} owned repositories (forks excluded)</p>
    <div class="langbar">${langBar}</div>
    <ul class="langs">${langLegend}</ul>
  </section>

  <footer>
    <p>Contributions include commits, pull requests, issues and reviews; commit lists show public repositories only. Totals follow GitHub contribution rules.</p>
    <p>Generated from the GitHub API · updated ${e(formatUtc(a.updatedAt))} · <a href="https://github.com/${e(data.user)}">github.com/${e(data.user)}</a></p>
  </footer>
</main>
<div class="tip" id="tip" role="tooltip"></div>
<script id="data" type="application/json">${safeJson({ ranges, log, priv })}</script>
<script>
(() => {
  const DATA = JSON.parse(document.getElementById('data').textContent);
  const MONTHS = ${safeJson(MONTHS)};
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $ = (id) => document.getElementById(id);
  const tip = $('tip');
  const fmt = (n) => n.toLocaleString('en-US');
  const plural = (n, w) => fmt(n) + ' ' + w + (n === 1 ? '' : 's');
  const parse = (iso) => new Date(iso + 'T00:00:00Z');
  const pretty = (iso) => { const d = parse(iso); return d.getUTCDate() + ' ' + MONTHS[d.getUTCMonth()] + ' ' + d.getUTCFullYear(); };
  const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);

  // ----- tooltip -----
  function place(el, html) {
    tip.innerHTML = html;
    const r = el.getBoundingClientRect();
    tip.style.left = Math.min(window.innerWidth - 110, Math.max(110, r.left + r.width / 2)) + 'px';
    tip.style.top = r.top + 'px';
    tip.classList.add('show');
  }
  const hide = () => tip.classList.remove('show');
  window.addEventListener('scroll', hide, { passive: true });
  const dayTip = (date, count, commits) => '<b>' + plural(count, 'contribution') + '</b> · ' + plural(commits, 'commit') + ' · ' + pretty(date);

  // ----- day detail -----
  const detail = $('detail');
  function showDay(date, count, commits) {
    const list = DATA.log[date] || [];
    const priv = DATA.priv[date] || 0;
    const other = Math.max(0, count - commits);
    let html = '<h4>' + DAYS[parse(date).getUTCDay()] + ', ' + pretty(date) + ' — ' + plural(count, 'contribution') + '</h4>';
    if (!count) { detail.innerHTML = html + '<div>No activity this day.</div>'; return; }
    const parts = [plural(commits, 'commit')];
    if (other) parts.push(plural(other, 'other contribution') + ' (PRs, issues, reviews or private work GitHub doesn\\'t itemize)');
    html += '<div style="margin-bottom:8px">' + parts.join(' · ') + '</div>';
    if (list.length) {
      html += '<ul>' + list.slice(0, 12).map((c) => '<li><code>' + esc(c[0]) + '</code><a href="' + esc(c[2]) + '">' + esc(c[1]) + '</a></li>').join('') + '</ul>';
      if (list.length > 12) html += '<div class="more">+ ' + plural(list.length - 12, 'more public commit') + '</div>';
    }
    if (priv) html += '<div class="more">+ ' + plural(priv, 'commit') + ' in private repositories</div>';
    if (!list.length && !priv && commits) html += '<div class="more">Commit details aren\\'t available for this day.</div>';
    detail.innerHTML = html;
  }

  // ----- calendar -----
  const cal = $('cal');
  let current = null;
  function render(key) {
    const range = DATA.ranges.find((r) => r.key === key) || DATA.ranges[0];
    current = range;
    document.querySelectorAll('#tabs button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.key === range.key)));
    document.querySelectorAll('.year').forEach((b) => b.classList.toggle('sel', b.dataset.year === range.key));
    const days = range.days;
    const offset = days.length ? parse(days[0][0]).getUTCDay() : 0;
    const weeks = Math.ceil((days.length + offset) / 7);
    cal.style.gridTemplateColumns = '30px repeat(' + weeks + ', minmax(0, 1fr))';
    let html = ['', 'Mon', '', 'Wed', '', 'Fri', ''].map((l, i) => '<span class="weekday" style="grid-row:' + (i + 2) + '">' + l + '</span>').join('');
    let lastMonth = -1;
    days.forEach((d, i) => {
      const w = Math.floor((i + offset) / 7), wd = (i + offset) % 7;
      const m = parse(d[0]).getUTCMonth();
      if (wd === 0 || i === 0) {
        if (m !== lastMonth && w < weeks - 1) html += '<span class="month" style="grid-column:' + (w + 2) + ' / span 3">' + MONTHS[m] + '</span>';
        lastMonth = m;
      }
      const delay = reduce ? '' : ';animation-delay:' + (w * 8 + wd * 10) + 'ms';
      html += '<button class="cell l' + d[3] + '" style="grid-column:' + (w + 2) + ';grid-row:' + (wd + 2) + delay + '" data-i="' + i + '" aria-label="' +
        pretty(d[0]) + ': ' + plural(d[1], 'contribution') + ', ' + plural(d[2], 'commit') + '"></button>';
    });
    cal.innerHTML = html;
    const commits = days.reduce((s, d) => s + d[2], 0);
    const active = days.filter((d) => d[1] > 0).length;
    $('range-summary').textContent = fmt(range.total) + ' contributions' +
      (range.restricted ? ' (' + fmt(range.restricted) + ' private)' : '') +
      ' · ' + fmt(commits) + ' itemized commits · ' + fmt(active) + ' active days · ' + range.label;
    const lastActive = [...days].reverse().find((d) => d[1] > 0);
    if (lastActive) { select(days.indexOf(lastActive)); } else { detail.textContent = 'No activity in ' + range.label + '.'; }
  }
  function select(i) {
    cal.querySelectorAll('.cell.active').forEach((el) => el.classList.remove('active'));
    const el = cal.querySelector('[data-i="' + i + '"]');
    if (el) el.classList.add('active');
    const d = current.days[i];
    if (d) showDay(d[0], d[1], d[2]);
  }
  const cellDay = (el) => current.days[Number(el.dataset.i)];
  cal.addEventListener('pointerover', (ev) => { const el = ev.target.closest('.cell'); if (el) { const d = cellDay(el); place(el, dayTip(d[0], d[1], d[2])); } });
  cal.addEventListener('pointerout', hide);
  cal.addEventListener('click', (ev) => { const el = ev.target.closest('.cell'); if (el) select(Number(el.dataset.i)); });
  cal.addEventListener('focusin', (ev) => { const el = ev.target.closest('.cell'); if (el) { const d = cellDay(el); place(el, dayTip(d[0], d[1], d[2])); select(Number(el.dataset.i)); } });
  cal.addEventListener('focusout', hide);

  $('tabs').innerHTML = DATA.ranges.map((r) => '<button role="tab" data-key="' + r.key + '">' + esc(r.label) + '</button>').join('');
  $('tabs').addEventListener('click', (ev) => { const b = ev.target.closest('button'); if (b) render(b.dataset.key); });
  document.querySelectorAll('.year').forEach((b) => {
    b.addEventListener('click', () => { render(b.dataset.year); $('activity').scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' }); });
  });

  // Deep links: #2023 opens that year, #day-2026-12-08 opens a day.
  function fromHash() {
    const h = location.hash.slice(1);
    const day = /^day-(\\d{4})-\\d{2}-\\d{2}$/.exec(h);
    if (/^\\d{4}$/.test(h) && DATA.ranges.some((r) => r.key === h)) { render(h); return true; }
    if (day) {
      const date = h.slice(4);
      const key = DATA.ranges[0].days.some((d) => d[0] === date) ? 'last' : day[1];
      render(key);
      const i = current.days.findIndex((d) => d[0] === date);
      if (i >= 0) select(i);
      return true;
    }
    return false;
  }
  if (!fromHash()) render('last');
  window.addEventListener('hashchange', () => { if (fromHash()) $('activity').scrollIntoView(); });

  // ----- generic hover tips (years, rhythm, languages) -----
  document.querySelectorAll('[data-tip]').forEach((el) => {
    const show = () => place(el, esc(el.dataset.tip));
    el.addEventListener('pointerover', show);
    el.addEventListener('focus', show);
    el.addEventListener('pointerout', hide);
    el.addEventListener('blur', hide);
  });

  // ----- skyline -----
  const sky = document.querySelector('#skyline svg');
  const skyTarget = (ev) => ev.target.closest('[data-date]');
  sky.addEventListener('pointerover', (ev) => { const el = skyTarget(ev); if (el) place(el, dayTip(el.dataset.date, Number(el.dataset.count), Number(el.dataset.commits))); });
  sky.addEventListener('pointerout', hide);
  sky.addEventListener('click', (ev) => {
    const el = skyTarget(ev);
    if (!el) return;
    render('last');
    const i = current.days.findIndex((d) => d[0] === el.dataset.date);
    if (i >= 0) select(i);
    $('detail').scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' });
  });
  sky.querySelectorAll('title').forEach((t) => t.remove()); // custom tooltip replaces native titles

  // ----- count-up stats + scroll reveal -----
  function countUp(el) {
    const to = Number(el.dataset.to), suffix = el.dataset.suffix || '';
    if (reduce || !to) return;
    const start = performance.now(), dur = 1200;
    const step = (t) => {
      const p = Math.min(1, (t - start) / dur), eased = 1 - Math.pow(1 - p, 3);
      el.textContent = fmt(Math.round(to * eased)) + suffix;
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  const io = new IntersectionObserver((entries) => entries.forEach((en) => {
    if (!en.isIntersecting) return;
    en.target.classList.add('in');
    en.target.querySelectorAll('[data-to]').forEach(countUp);
    io.unobserve(en.target);
  }), { threshold: 0.12 });
  document.querySelectorAll('.reveal').forEach((el) => io.observe(el));

  // ----- nav highlight -----
  const navLinks = [...document.querySelectorAll('nav .links a')];
  const spy = new IntersectionObserver((entries) => entries.forEach((en) => {
    if (en.isIntersecting) navLinks.forEach((a) => a.classList.toggle('on', a.getAttribute('href') === '#' + en.target.id));
  }), { rootMargin: '-40% 0px -55% 0px' });
  document.querySelectorAll('main section[id]').forEach((s) => spy.observe(s));
})();
</script>
</body>
</html>
`;
}
