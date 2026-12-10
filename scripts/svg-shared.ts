// Shared theme + SVG helpers for every generated card. No dependencies.

export type ThemeName = 'dark' | 'light';
export type ContributionLevel = 0 | 1 | 2 | 3 | 4;

export interface Theme {
  readonly background: string;
  readonly border: string;
  readonly title: string;
  readonly value: string;
  readonly muted: string;
  readonly divider: string;
  readonly accent: string;
  readonly chip: string;
  readonly chipBorder: string;
  readonly chipText: string;
  readonly online: string;
  readonly track: string;
  readonly levels: Readonly<Record<ContributionLevel, string>>;
}

export const THEMES: Readonly<Record<ThemeName, Theme>> = {
  dark: {
    background: '#161b22',
    border: '#30363d',
    title: '#f0f6fc',
    value: '#ffffff',
    muted: '#9ba7b4',
    divider: '#30363d',
    accent: '#1fb5b0',
    chip: '#132a2e',
    chipBorder: '#1d4a4d',
    chipText: '#c8f1ee',
    online: '#3fb950',
    track: '#21262d',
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
    chip: '#eaf7f6',
    chipBorder: '#b5e0dd',
    chipText: '#0b5552',
    online: '#1a7f37',
    track: '#eff2f5',
    levels: { 0: '#eff2f5', 1: '#b5e6e3', 2: '#6fcac5', 3: '#22a39e', 4: '#0b6764' },
  },
};

export const THEME_NAMES: ReadonlyArray<ThemeName> = ['dark', 'light'];

export const FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif";
export const WIDTH = 860;
export const PAD = 28;
export const INNER = WIDTH - PAD * 2;

export const escapeXml = (value: string): string =>
  value.replace(/[<>&'"]/g, (ch) => {
    switch (ch) {
      case '<': return '&lt;';
      case '>': return '&gt;';
      case '&': return '&amp;';
      case "'": return '&apos;';
      default: return '&quot;';
    }
  });

export const formatNumber = (n: number): string => new Intl.NumberFormat('en-US').format(n);

export type Attrs = Readonly<Record<string, string | number>>;

export const attrs = (a: Attrs): string =>
  Object.entries(a)
    .map(([key, val]) => `${key}="${escapeXml(String(val))}"`)
    .join(' ');

export const text = (x: number, y: number, content: string, a: Attrs = {}): string =>
  `<text x="${x}" y="${y}" ${attrs(a)}>${escapeXml(content)}</text>`;

const pad2 = (n: number): string => String(n).padStart(2, '0');

export const formatUtc = (d: Date): string =>
  `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())} ` +
  `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())} UTC`;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "8 Dec 2026" from an ISO timestamp. */
export const formatDate = (iso: string): string => {
  const d = new Date(iso);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
};

/** Rough text width for layout (system sans-serif); good enough for chips and truncation. */
export const textWidth = (value: string, fontSize: number, bold = false): number =>
  value.length * fontSize * (bold ? 0.6 : 0.56);

export const truncate = (value: string, max: number): string =>
  value.length <= max ? value : `${value.slice(0, max - 1).trimEnd()}…`;

/** Greedy word wrap by character count. */
export function wrap(value: string, maxChars: number, maxLines: number): ReadonlyArray<string> {
  const lines: string[] = [];
  let current = '';
  for (const word of value.split(/\s+/).filter(Boolean)) {
    const next = current ? `${current} ${word}` : word;
    if (next.length > maxChars && current) {
      lines.push(current);
      current = word;
    } else {
      current = next;
    }
  }
  if (current) lines.push(current);
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  kept[maxLines - 1] = truncate(`${kept[maxLines - 1]} ${lines[maxLines]}`, maxChars);
  return kept;
}

/** Animations only run for viewers who haven't asked for reduced motion. */
export const motion = (css: string): string =>
  `<style>@media (prefers-reduced-motion: no-preference) {${css}}</style>`;

/** Shared keyframes + classes: .fade (fade/rise in), .pop (scale in), .grow-x, .grow-y. */
export const BASE_MOTION = `
  .fade { animation: fade .6s ease-out both; }
  .pop { transform-box: fill-box; transform-origin: center; animation: pop .45s ease-out both; }
  .grow-x { transform-box: fill-box; transform-origin: 0 50%; animation: grow-x 1s cubic-bezier(.2,.8,.2,1) both; }
  .grow-y { transform-box: fill-box; transform-origin: 50% 100%; animation: grow-y 1s cubic-bezier(.2,.8,.2,1) both; }
  @keyframes fade { from { opacity: 0; transform: translateY(6px); } }
  @keyframes pop { from { opacity: 0; transform: scale(.3); } }
  @keyframes grow-x { from { transform: scaleX(0); } }
  @keyframes grow-y { from { transform: scaleY(0); } }
`;

export const delay = (ms: number): string => `style="animation-delay:${Math.round(ms)}ms"`;

/** CSS for odometer(): digits roll up from 0 to their resting position. */
export const ODOMETER_CSS = `
  .roll { animation: roll 1.4s cubic-bezier(.15,.85,.25,1) both; }
  @keyframes roll { from { transform: translateY(0); } }
`;

/**
 * A number whose digits roll up like an odometer. Each digit is a clipped column of 0–9 whose
 * resting transform shows the real digit, so with reduced motion it simply shows the value.
 */
export function odometer(
  id: string,
  x: number,
  y: number,
  value: string,
  a: { readonly fill: string; readonly fontSize: number; readonly startMs: number },
): string {
  const digitW = a.fontSize * 0.6;
  const narrowW = a.fontSize * 0.24;
  const lineH = Math.round(a.fontSize * 1.25);
  const chars = [...value];
  const width = chars.reduce((w, ch) => w + (/\d/.test(ch) ? digitW : narrowW), 0);
  const style = `fill="${a.fill}" font-size="${a.fontSize}" font-weight="700" style="font-variant-numeric:tabular-nums"`;
  let cx = x;
  const parts = chars.map((ch, i) => {
    const at = cx;
    const isDigit = /\d/.test(ch);
    cx += isDigit ? digitW : narrowW;
    if (!isDigit) return `<text x="${at.toFixed(1)}" y="${y}" ${style}>${escapeXml(ch)}</text>`;
    const d = Number(ch);
    const column = Array.from({ length: 10 }, (_, n) => `<text x="${at.toFixed(1)}" y="${y + n * lineH}" ${style}>${n}</text>`).join('');
    const ms = a.startMs + (chars.length - i) * 60;
    return `<g class="roll" style="transform:translateY(-${d * lineH}px);animation-delay:${ms}ms">${column}</g>`;
  });
  const top = y - a.fontSize * 0.95;
  return `<clipPath id="${id}"><rect x="${x - 2}" y="${top.toFixed(1)}" width="${(width + 6).toFixed(1)}" height="${(a.fontSize * 1.22).toFixed(1)}"/></clipPath>` +
    `<g clip-path="url(#${id})">${parts.join('')}</g>`;
}

/** Opening <svg>, accessible title, card background and default font group. Close with cardClose(). */
export function cardOpen(width: number, height: number, title: string, t: Theme, extraCss = ''): string {
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="title">`,
    `<title id="title">${escapeXml(title)}</title>`,
    motion(BASE_MOTION + extraCss),
    `<rect x="0.5" y="0.5" width="${width - 1}" height="${height - 1}" rx="8" fill="${t.background}" stroke="${t.border}"/>`,
    `<g font-family="${FONT}">`,
  ].join('\n');
}

export const cardClose = (): string => '</g>\n</svg>';

/** Accent bar + heading + optional subtitle, as used by every card. */
export function cardHeader(t: Theme, heading: string, subtitle?: string): string {
  return (
    `<rect x="${PAD}" y="26" width="28" height="3" rx="1.5" fill="${t.accent}" class="grow-x"/>` +
    text(PAD, 56, heading, { fill: t.title, 'font-size': 22, 'font-weight': 600 }) +
    (subtitle ? text(PAD, 74, subtitle, { fill: t.muted, 'font-size': 11 }) : '')
  );
}
