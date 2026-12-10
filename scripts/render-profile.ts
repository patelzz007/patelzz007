// Pure SVG renderers for the status strip, tech stack, featured project and languages cards.

import {
  INNER, PAD, THEMES, WIDTH,
  cardClose, cardHeader, cardOpen, delay, formatDate, formatNumber, formatUtc, text, textWidth, truncate, wrap,
} from './svg-shared.ts';
import type { Theme, ThemeName } from './svg-shared.ts';
import type { StackGroup } from './profile-config.ts';

export interface Language {
  readonly name: string;
  readonly color: string;
}

export interface LanguageShare extends Language {
  readonly bytes: number;
}

export interface RepoSummary {
  readonly name: string;
  readonly description: string;
  readonly url: string;
  readonly isPrivate: boolean;
  readonly pushedAt: string;
  readonly stars: number;
  readonly forks: number;
  readonly language: Language | null;
  readonly topics: ReadonlyArray<string>;
}

export interface LanguagesData {
  /** Sorted by bytes, largest first. */
  readonly languages: ReadonlyArray<LanguageShare>;
  readonly repoCount: number;
  readonly recent: ReadonlyArray<RepoSummary>;
  readonly updatedAt: Date;
}

const LOOP_CSS = `
  .pulse { transform-box: fill-box; transform-origin: center; animation: pulse 2s ease-out infinite; }
  .nudge { animation: nudge 1.8s ease-in-out infinite; }
  @keyframes pulse { from { opacity: .7; transform: scale(1); } to { opacity: 0; transform: scale(3.2); } }
  @keyframes nudge { 50% { transform: translateX(4px); } }
`;

const chip = (x: number, y: number, label: string, t: Theme, fontSize: number, height: number, extra: string): string => {
  const w = textWidth(label, fontSize) + 22;
  return `<g class="pop" ${extra}>` +
    `<rect x="${x}" y="${y}" width="${w.toFixed(1)}" height="${height}" rx="${height / 2}" fill="${t.chip}" stroke="${t.chipBorder}"/>` +
    text(x + w / 2, y + height / 2 + fontSize * 0.36, label, { fill: t.chipText, 'font-size': fontSize, 'text-anchor': 'middle', 'font-weight': 500 }) +
    `</g>`;
};

const chipWidth = (label: string, fontSize: number): number => textWidth(label, fontSize) + 22;

// ---------- status strip ----------

export function renderStatusSvg(openTo: ReadonlyArray<string>, themeName: ThemeName): string {
  const t = THEMES[themeName];
  const height = 64;
  const cy = height / 2;
  const dotX = PAD + 6;
  const lead = 'Open to';
  const leadX = PAD + 22;
  const itemsX = leadX + textWidth(lead, 14, true) + 10;

  return [
    cardOpen(WIDTH, height, `Open to: ${openTo.join(', ')}`, t, LOOP_CSS),
    `<circle cx="${dotX}" cy="${cy}" r="5" fill="${t.online}" class="pulse"/>`,
    `<circle cx="${dotX}" cy="${cy}" r="5" fill="${t.online}"/>`,
    text(leadX, cy + 5, lead, { fill: t.title, 'font-size': 14, 'font-weight': 700 }),
    `<g class="fade" ${delay(150)}>`,
    text(itemsX, cy + 5, openTo.join('  ·  '), { fill: t.muted, 'font-size': 13.5 }),
    `</g>`,
    `<g class="nudge">`,
    text(WIDTH - PAD, cy + 5, 'Get in touch →', { fill: t.accent, 'font-size': 13.5, 'font-weight': 600, 'text-anchor': 'end' }),
    `</g>`,
    cardClose(),
  ].join('\n');
}

// ---------- tech stack ----------

export function renderStackSvg(groups: ReadonlyArray<StackGroup>, themeName: ThemeName): string {
  const t = THEMES[themeName];
  const labelWidth = 104;
  const chipH = 26;
  const gap = 8;
  const font = 12;
  const right = WIDTH - PAD;
  let y = 100;
  let n = 0;
  const parts: string[] = [];

  groups.forEach((group, g) => {
    const rowTop = y;
    let x = PAD + labelWidth;
    for (const item of group.items) {
      const w = chipWidth(item, font);
      if (x + w > right) {
        x = PAD + labelWidth;
        y += chipH + gap;
      }
      parts.push(chip(x, y, item, t, font, chipH, delay(150 + n * 35)));
      x += w + gap;
      n += 1;
    }
    parts.push(
      `<g class="fade" ${delay(100 + g * 80)}>` +
      text(PAD, rowTop + chipH / 2 + 4, group.label.toUpperCase(), { fill: t.muted, 'font-size': 10.5, 'font-weight': 600, 'letter-spacing': 0.8 }) +
      `</g>`,
    );
    y += chipH + 14;
    if (g < groups.length - 1) {
      parts.push(`<line x1="${PAD}" y1="${y - 7}" x2="${right}" y2="${y - 7}" stroke="${t.divider}" stroke-dasharray="2 4"/>`);
    }
  });

  const height = y + 14;
  return [
    cardOpen(WIDTH, height, `Tech stack: ${groups.map((g) => `${g.label}: ${g.items.join(', ')}`).join('; ')}`, t),
    cardHeader(t, 'Tech stack', 'What I build with day to day'),
    ...parts,
    cardClose(),
  ].join('\n');
}

// ---------- featured project ----------

export function renderProjectSvg(repo: RepoSummary, themeName: ThemeName): string {
  const t = THEMES[themeName];
  const lines = wrap(repo.description || 'No description yet.', 108, 2);
  const descTop = 108;
  const chipsTop = descTop + lines.length * 20 + 8;
  const footerY = chipsTop + 24 + 34;
  const height = footerY + 26;

  let x = PAD;
  const chips = repo.topics
    .filter((topic) => {
      const w = chipWidth(topic, 11);
      if (x + w > WIDTH - PAD) return false;
      x += w + 6;
      return true;
    })
    .map((topic, i, shown) => {
      const before = shown.slice(0, i).reduce((sum, s) => sum + chipWidth(s, 11) + 6, 0);
      return chip(PAD + before, chipsTop, topic, t, 11, 24, delay(300 + i * 50));
    });

  const meta: string[] = [];
  let mx = PAD;
  if (repo.language) {
    meta.push(`<circle cx="${mx + 5}" cy="${footerY - 4}" r="5" fill="${repo.language.color}"/>`);
    meta.push(text(mx + 16, footerY, repo.language.name, { fill: t.muted, 'font-size': 12 }));
    mx += 16 + textWidth(repo.language.name, 12) + 18;
  }
  const plural = (n: number, word: string): string => `${formatNumber(n)} ${word}${n === 1 ? '' : 's'}`;
  const rest = `★ ${plural(repo.stars, 'star')}  ·  ${plural(repo.forks, 'fork')}  ·  Updated ${formatDate(repo.pushedAt)}`;
  meta.push(text(mx, footerY, rest, { fill: t.muted, 'font-size': 12 }));

  return [
    cardOpen(WIDTH, height, `Featured project: ${repo.name}. ${repo.description}`, t, LOOP_CSS),
    `<rect x="${PAD}" y="26" width="28" height="3" rx="1.5" fill="${t.accent}" class="grow-x"/>`,
    text(PAD, 52, 'FEATURED PROJECT', { fill: t.accent, 'font-size': 10.5, 'font-weight': 700, 'letter-spacing': 1.5 }),
    `<g class="fade" ${delay(80)}>`,
    text(PAD, 84, repo.name, { fill: t.title, 'font-size': 24, 'font-weight': 700 }),
    `</g>`,
    `<g class="fade" ${delay(180)}>`,
    ...lines.map((line, i) => text(PAD, descTop + i * 20, line, { fill: t.muted, 'font-size': 14 })),
    `</g>`,
    ...chips,
    `<line x1="${PAD}" y1="${footerY - 24}" x2="${WIDTH - PAD}" y2="${footerY - 24}" stroke="${t.divider}"/>`,
    ...meta,
    `<g class="nudge">`,
    text(WIDTH - PAD, footerY, 'View repository →', { fill: t.accent, 'font-size': 13, 'font-weight': 600, 'text-anchor': 'end' }),
    `</g>`,
    cardClose(),
  ].join('\n');
}

// ---------- languages + recent repos ----------

const TOP_LANGUAGES = 7;

export function renderLanguagesSvg(data: LanguagesData, themeName: ThemeName): string {
  const t = THEMES[themeName];
  const total = data.languages.reduce((sum, l) => sum + l.bytes, 0);
  const top = data.languages.slice(0, TOP_LANGUAGES);
  const otherBytes = data.languages.slice(TOP_LANGUAGES).reduce((sum, l) => sum + l.bytes, 0);
  const shares: ReadonlyArray<LanguageShare> = otherBytes > 0
    ? [...top, { name: 'Other', color: t.muted, bytes: otherBytes }]
    : top;

  // Stacked bar.
  const barY = 98;
  const barH = 14;
  let bx = PAD;
  const segments = shares.map((l, i) => {
    const w = total > 0 ? (l.bytes / total) * INNER : 0;
    const seg = `<rect x="${bx.toFixed(2)}" y="${barY}" width="${Math.max(0, w).toFixed(2)}" height="${barH}" fill="${l.color}" class="grow-x" ${delay(200 + i * 120)}/>`;
    bx += w;
    return seg;
  });

  // Legend: 4 columns.
  const colW = INNER / 4;
  const legend = shares.map((l, i) => {
    const x = PAD + (i % 4) * colW;
    const y = barY + barH + 30 + Math.floor(i / 4) * 22;
    const pct = total > 0 ? (l.bytes / total) * 100 : 0;
    return `<g class="fade" ${delay(300 + i * 60)}>` +
      `<circle cx="${x + 5}" cy="${y - 4}" r="5" fill="${l.color}"/>` +
      text(x + 16, y, l.name, { fill: t.title, 'font-size': 12, 'font-weight': 600 }) +
      text(x + colW - 28, y, `${pct < 0.1 ? '<0.1' : pct.toFixed(1)}%`, { fill: t.muted, 'font-size': 12, 'text-anchor': 'end' }) +
      `</g>`;
  });
  const legendRows = Math.ceil(shares.length / 4);
  const sectionY = barY + barH + 30 + (legendRows - 1) * 22 + 46;

  // Recent public repos.
  const rowTop = sectionY + 18;
  const rowH = 48;
  const rows = data.recent.map((repo, i) => {
    const y = rowTop + i * rowH;
    const right = WIDTH - PAD;
    const langLabel = repo.language?.name ?? '';
    const langX = right - textWidth(langLabel, 11);
    return `<g class="fade" ${delay(900 + i * 110)}>` +
      `<line x1="${PAD}" y1="${y}" x2="${right}" y2="${y}" stroke="${t.divider}"/>` +
      text(PAD, y + 20, repo.name, { fill: t.accent, 'font-size': 13, 'font-weight': 600 }) +
      (repo.description ? text(PAD, y + 37, truncate(repo.description, 92), { fill: t.muted, 'font-size': 11 }) : '') +
      text(right, y + 20, `★ ${formatNumber(repo.stars)}   ·   ${formatDate(repo.pushedAt)}`, { fill: t.muted, 'font-size': 11, 'text-anchor': 'end' }) +
      (repo.language
        ? `<circle cx="${langX - 9}" cy="${y + 33}" r="4" fill="${repo.language.color}"/>` +
          text(right, y + 37, langLabel, { fill: t.muted, 'font-size': 11, 'text-anchor': 'end' })
        : '') +
      `</g>`;
  });

  const footerY = rowTop + data.recent.length * rowH + 28;
  const height = footerY + 20;

  return [
    cardOpen(WIDTH, height, `Languages: ${shares.map((l) => l.name).join(', ')}. Recently active repositories: ${data.recent.map((r) => r.name).join(', ')}`, t),
    cardHeader(t, 'Languages & repositories', `Code by size across ${data.repoCount} owned repositories (forks excluded)`),
    `<clipPath id="bar"><rect x="${PAD}" y="${barY}" width="${INNER}" height="${barH}" rx="${barH / 2}"/></clipPath>`,
    `<rect x="${PAD}" y="${barY}" width="${INNER}" height="${barH}" rx="${barH / 2}" fill="${t.track}"/>`,
    `<g clip-path="url(#bar)">${segments.join('')}</g>`,
    ...legend,
    text(PAD, sectionY, 'Recently active public repositories', { fill: t.title, 'font-size': 14, 'font-weight': 600 }),
    ...rows,
    text(PAD, footerY, `Updated ${formatUtc(data.updatedAt)}`, { fill: t.muted, 'font-size': 10 }),
    cardClose(),
  ].join('\n');
}
