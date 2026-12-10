// Fetches GitHub data and writes every profile card (assets/*.svg) plus the interactive page (docs/index.html).
// Zero dependencies: Node's built-in fetch + fs. Run with Node >= 22.18
// (native TypeScript type stripping):  GH_TOKEN=… GH_USER=… node scripts/generate-activity.ts

import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { collectProfile } from './collect.ts';
import { createClient } from './github.ts';
import { lastDays } from './model.ts';
import { renderActivitySvg } from './render-activity.ts';
import { renderNowSvg, renderRhythmSvg, renderSkylineSvg } from './render-extra.ts';
import { renderActivityPage } from './render-page.ts';
import { renderLanguagesSvg, renderProjectSvg, renderStackSvg, renderStatusSvg } from './render-profile.ts';
import { THEME_NAMES } from './svg-shared.ts';
import type { ThemeName } from './svg-shared.ts';
import {
  CONTACT_URL, EXPERIENCE, FEATURED_DETAILS, IDENTITY, LINKS, OPEN_TO, STACK, TIME_ZONE_LABEL,
} from './profile-config.ts';

const token = process.env.GH_TOKEN ?? '';
const user = process.env.GH_USER ?? '';
const outDir = process.env.OUTPUT_DIR ?? 'assets';
const pageDir = process.env.PAGE_DIR ?? 'docs';

async function writeThemed(dir: string, name: string, render: (theme: ThemeName) => string): Promise<void> {
  await Promise.all(
    THEME_NAMES.map((theme) => writeFile(join(dir, `${name}-${theme}.svg`), render(theme), 'utf8')),
  );
}

if (!token || !user) {
  console.error('Set GH_TOKEN and GH_USER.');
  process.exit(1);
}

const data = await collectProfile(createClient(token), user);
const a = data.activity;
const last = lastDays(a.weeks);

await mkdir(outDir, { recursive: true });
await writeThemed(outDir, 'activity', (theme) => renderActivitySvg(a, theme));
await writeThemed(outDir, 'status', (theme) => renderStatusSvg(OPEN_TO, theme));
await writeThemed(outDir, 'now', (theme) => renderNowSvg(data.now, theme));
await writeThemed(outDir, 'stack', (theme) => renderStackSvg(STACK, theme));
await writeThemed(outDir, 'languages', (theme) => renderLanguagesSvg(data.languages, theme));
await writeThemed(outDir, 'skyline', (theme) => renderSkylineSvg(last, a.contributionsLastYear, a.updatedAt, theme));
await writeThemed(outDir, 'rhythm', (theme) => renderRhythmSvg(data.rhythm, TIME_ZONE_LABEL, theme));
for (const repo of data.featured) {
  await writeThemed(outDir, `project-${repo.name}`, (theme) => renderProjectSvg(repo, theme));
}

await mkdir(pageDir, { recursive: true });
await writeFile(join(pageDir, '.nojekyll'), '', 'utf8');
await writeFile(
  join(pageDir, 'index.html'),
  renderActivityPage(data, {
    identity: IDENTITY,
    links: LINKS,
    contactUrl: CONTACT_URL,
    openTo: OPEN_TO,
    stack: STACK,
    experience: EXPERIENCE,
    featuredDetails: FEATURED_DETAILS,
    zoneLabel: TIME_ZONE_LABEL,
  }),
  'utf8',
);

const publicCommits = [...data.commitLog.values()].reduce((s, l) => s + l.length, 0);
console.log(
  `Wrote cards for ${user}: ${a.lifetimeContributions} lifetime contributions, ` +
  `${data.languages.repoCount} repositories, ${data.rhythm.total} commits in rhythm, ${publicCommits} public commits logged.`,
);
