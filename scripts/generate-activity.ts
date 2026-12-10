// Fetches contribution data from GitHub's GraphQL API and writes
// assets/activity-dark.svg + assets/activity-light.svg.
// Zero dependencies: Node's built-in fetch + fs. Run with Node >= 22.18
// (native TypeScript type stripping):  node scripts/generate-activity.ts

import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { renderActivitySvg } from './render-activity.ts';
import type { ActivityData, CalendarDay, ContributionLevel, ThemeName, YearTotal } from './render-activity.ts';

const API = 'https://api.github.com/graphql';
const token = process.env.GH_TOKEN ?? '';
const user = process.env.GH_USER ?? '';
const outDir = process.env.OUTPUT_DIR ?? 'assets';

// ---------- runtime narrowing helpers (no `as`) ----------

type Json = Readonly<Record<string, unknown>>;

const isRecord = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);

function field(obj: Json, key: string): unknown {
  if (!(key in obj)) throw new Error(`Missing field "${key}" in GitHub response`);
  return obj[key];
}
function rec(obj: Json, key: string): Json {
  const v = field(obj, key);
  if (!isRecord(v)) throw new Error(`Field "${key}" is not an object`);
  return v;
}
function num(obj: Json, key: string): number {
  const v = field(obj, key);
  if (typeof v !== 'number') throw new Error(`Field "${key}" is not a number`);
  return v;
}
function str(obj: Json, key: string): string {
  const v = field(obj, key);
  if (typeof v !== 'string') throw new Error(`Field "${key}" is not a string`);
  return v;
}
function list(obj: Json, key: string): ReadonlyArray<unknown> {
  const v = field(obj, key);
  if (!Array.isArray(v)) throw new Error(`Field "${key}" is not an array`);
  return v;
}
function records(obj: Json, key: string): ReadonlyArray<Json> {
  return list(obj, key).map((item, i) => {
    if (!isRecord(item)) throw new Error(`Item ${i} of "${key}" is not an object`);
    return item;
  });
}

const LEVELS: Readonly<Record<string, ContributionLevel>> = {
  NONE: 0,
  FIRST_QUARTILE: 1,
  SECOND_QUARTILE: 2,
  THIRD_QUARTILE: 3,
  FOURTH_QUARTILE: 4,
};

function toLevel(raw: string): ContributionLevel {
  const level = LEVELS[raw];
  if (level === undefined) throw new Error(`Unknown contribution level "${raw}"`);
  return level;
}

// ---------- GraphQL ----------

async function graphql(query: string, variables: Json): Promise<Json> {
  const res = await fetch(API, {
    method: 'POST',
    headers: {
      Authorization: `bearer ${token}`,
      'Content-Type': 'application/json',
      'User-Agent': 'profile-activity-card',
    },
    body: JSON.stringify({ query, variables }),
  });
  if (!res.ok) throw new Error(`GitHub API ${res.status}: ${await res.text()}`);
  const body: unknown = await res.json();
  if (!isRecord(body)) throw new Error('Unexpected GitHub response');
  if ('errors' in body) throw new Error(`GitHub GraphQL errors: ${JSON.stringify(body.errors)}`);
  return rec(body, 'data');
}

const MAIN_QUERY = `
query ($login: String!) {
  user(login: $login) {
    createdAt
    repositories(privacy: PUBLIC, ownerAffiliations: OWNER) { totalCount }
    contributionsCollection {
      contributionYears
      totalCommitContributions
      restrictedContributionsCount
      totalPullRequestContributions
      totalPullRequestReviewContributions
      contributionCalendar {
        totalContributions
        weeks { contributionDays { date contributionCount contributionLevel } }
      }
    }
  }
}`;

// One aliased query for every year: y2021: contributionsCollection(from:…, to:…) {…}
function yearsQuery(years: ReadonlyArray<number>): string {
  const parts = years.map(
    (y) => `y${y}: contributionsCollection(from: "${y}-01-01T00:00:00Z", to: "${y}-12-31T23:59:59Z") { contributionCalendar { totalContributions } }`,
  );
  return `query ($login: String!) { user(login: $login) { ${parts.join('\n')} } }`;
}

async function collect(): Promise<ActivityData> {
  const main = rec(await graphql(MAIN_QUERY, { login: user }), 'user');
  const cc = rec(main, 'contributionsCollection');
  const calendar = rec(cc, 'contributionCalendar');

  const weeks: ReadonlyArray<ReadonlyArray<CalendarDay>> = records(calendar, 'weeks').map((week) =>
    records(week, 'contributionDays').map((d) => ({
      date: str(d, 'date'),
      count: num(d, 'contributionCount'),
      level: toLevel(str(d, 'contributionLevel')),
    })),
  );

  const yearNumbers = list(cc, 'contributionYears')
    .filter((y): y is number => typeof y === 'number')
    .toSorted((a, b) => a - b);

  const yearData = rec(await graphql(yearsQuery(yearNumbers), { login: user }), 'user');
  const years: ReadonlyArray<YearTotal> = yearNumbers.map((year) => ({
    year,
    total: num(rec(rec(yearData, `y${year}`), 'contributionCalendar'), 'totalContributions'),
  }));

  return {
    lifetimeContributions: years.reduce((sum, y) => sum + y.total, 0),
    contributionsLastYear: num(calendar, 'totalContributions'),
    commitsLastYear: num(cc, 'totalCommitContributions'),
    activeDaysLastYear: weeks.flat().filter((d) => d.count > 0).length,
    pullRequestsLastYear: num(cc, 'totalPullRequestContributions'),
    reviewsLastYear: num(cc, 'totalPullRequestReviewContributions'),
    publicRepositories: num(rec(main, 'repositories'), 'totalCount'),
    memberSince: new Date(str(main, 'createdAt')).getUTCFullYear(),
    weeks,
    years,
    updatedAt: new Date(),
  };
}

export async function writeCards(data: ActivityData, dir: string): Promise<void> {
  await mkdir(dir, { recursive: true });
  const themes: ReadonlyArray<ThemeName> = ['dark', 'light'];
  await Promise.all(
    themes.map((theme) => writeFile(join(dir, `activity-${theme}.svg`), renderActivitySvg(data, theme), 'utf8')),
  );
}

if (process.argv[1]?.endsWith('generate-activity.ts')) {
  if (!token || !user) {
    console.error('Set GH_TOKEN and GH_USER.');
    process.exit(1);
  }
  const data = await collect();
  await writeCards(data, outDir);
  console.log(`Wrote activity cards for ${user}: ${data.lifetimeContributions} lifetime contributions.`);
}
