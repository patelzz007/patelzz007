// Fetches contribution data from GitHub's GraphQL API and writes
// assets/activity-dark.svg + assets/activity-light.svg.
// Zero dependencies: Node's built-in fetch + fs. Run with Node >= 22.18
// (native TypeScript type stripping):  node scripts/generate-activity.ts

import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { renderActivitySvg } from './render-activity.ts';
import type { ActivityData, CalendarDay, ContributionLevel, YearTotal } from './render-activity.ts';
import { renderLanguagesSvg, renderProjectSvg, renderStackSvg, renderStatusSvg } from './render-profile.ts';
import type { Language, LanguageShare, LanguagesData, RepoSummary } from './render-profile.ts';
import { renderActivityPage } from './render-page.ts';
import { THEME_NAMES } from './svg-shared.ts';
import type { ThemeName } from './svg-shared.ts';
import { FEATURED_REPOS, OPEN_TO, RECENT_REPO_COUNT, STACK } from './profile-config.ts';

const API = 'https://api.github.com/graphql';
const token = process.env.GH_TOKEN ?? '';
const user = process.env.GH_USER ?? '';
const outDir = process.env.OUTPUT_DIR ?? 'assets';
const pageDir = process.env.PAGE_DIR ?? 'docs';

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
function bool(obj: Json, key: string): boolean {
  const v = field(obj, key);
  if (typeof v !== 'boolean') throw new Error(`Field "${key}" is not a boolean`);
  return v;
}
/** A nullable string field; null becomes ''. */
function optStr(obj: Json, key: string): string {
  const v = field(obj, key);
  if (v === null) return '';
  if (typeof v !== 'string') throw new Error(`Field "${key}" is not a string`);
  return v;
}
/** A nullable object field. */
function optRec(obj: Json, key: string): Json | null {
  const v = field(obj, key);
  if (v === null) return null;
  if (!isRecord(v)) throw new Error(`Field "${key}" is not an object`);
  return v;
}

const FALLBACK_LANGUAGE_COLOR = '#8b949e';

const toLanguage = (node: Json): Language => ({
  name: str(node, 'name'),
  color: optStr(node, 'color') || FALLBACK_LANGUAGE_COLOR,
});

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

// Commit counts per day. The calendar only has contribution totals, so ask for commit
// contributions one month at a time (≤31 days each keeps every repository's list in one page).
function commitsQuery(windows: ReadonlyArray<readonly [string, string]>): string {
  const parts = windows.map(
    ([from, to], i) => `m${i}: contributionsCollection(from: "${from}T00:00:00Z", to: "${to}T23:59:59Z") {
      commitContributionsByRepository(maxRepositories: 100) { contributions(first: 100) { nodes { occurredAt commitCount } } }
    }`,
  );
  return `query ($login: String!) { user(login: $login) { ${parts.join('\n')} } }`;
}

function monthWindows(first: string, last: string): ReadonlyArray<readonly [string, string]> {
  const windows: Array<readonly [string, string]> = [];
  let cursor = new Date(`${first}T00:00:00Z`);
  const end = new Date(`${last}T00:00:00Z`);
  while (cursor <= end) {
    const monthEnd = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 0));
    const to = monthEnd < end ? monthEnd : end;
    windows.push([cursor.toISOString().slice(0, 10), to.toISOString().slice(0, 10)]);
    cursor = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 1));
  }
  return windows;
}

async function collectCommitsByDay(first: string, last: string): Promise<ReadonlyMap<string, number>> {
  const windows = monthWindows(first, last);
  const data = rec(await graphql(commitsQuery(windows), { login: user }), 'user');
  const byDay = new Map<string, number>();
  windows.forEach((_, i) => {
    for (const repo of records(rec(data, `m${i}`), 'commitContributionsByRepository')) {
      for (const node of records(rec(repo, 'contributions'), 'nodes')) {
        const day = str(node, 'occurredAt').slice(0, 10);
        byDay.set(day, (byDay.get(day) ?? 0) + num(node, 'commitCount'));
      }
    }
  });
  return byDay;
}

async function collect(): Promise<ActivityData> {
  const main = rec(await graphql(MAIN_QUERY, { login: user }), 'user');
  const cc = rec(main, 'contributionsCollection');
  const calendar = rec(cc, 'contributionCalendar');

  const rawDays = records(calendar, 'weeks').map((week) => records(week, 'contributionDays'));
  const allDates = rawDays.flat().map((d) => str(d, 'date'));
  const commits = allDates.length > 0
    ? await collectCommitsByDay(allDates[0], allDates[allDates.length - 1])
    : new Map<string, number>();

  const weeks: ReadonlyArray<ReadonlyArray<CalendarDay>> = rawDays.map((week) =>
    week.map((d) => {
      const date = str(d, 'date');
      const count = num(d, 'contributionCount');
      return {
        date,
        count,
        // Never show more commits than GitHub counted contributions for the day.
        commits: Math.min(count, commits.get(date) ?? 0),
        level: toLevel(str(d, 'contributionLevel')),
      };
    }),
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

// ---------- repositories + languages ----------

const REPOS_QUERY = `
query ($login: String!, $cursor: String) {
  user(login: $login) {
    repositories(first: 100, after: $cursor, ownerAffiliations: OWNER, isFork: false) {
      pageInfo { hasNextPage endCursor }
      nodes {
        name description url isPrivate pushedAt stargazerCount forkCount
        primaryLanguage { name color }
        repositoryTopics(first: 12) { nodes { topic { name } } }
        languages(first: 20, orderBy: { field: SIZE, direction: DESC }) { edges { size node { name color } } }
      }
    }
  }
}`;

interface RepoWithLanguages {
  readonly summary: RepoSummary;
  readonly languages: ReadonlyArray<LanguageShare>;
}

function toRepo(node: Json): RepoWithLanguages {
  const primary = optRec(node, 'primaryLanguage');
  return {
    summary: {
      name: str(node, 'name'),
      description: optStr(node, 'description'),
      url: str(node, 'url'),
      isPrivate: bool(node, 'isPrivate'),
      pushedAt: optStr(node, 'pushedAt') || new Date(0).toISOString(),
      stars: num(node, 'stargazerCount'),
      forks: num(node, 'forkCount'),
      language: primary ? toLanguage(primary) : null,
      topics: records(rec(node, 'repositoryTopics'), 'nodes').map((n) => str(rec(n, 'topic'), 'name')),
    },
    languages: records(rec(node, 'languages'), 'edges').map((edge) => ({
      ...toLanguage(rec(edge, 'node')),
      bytes: num(edge, 'size'),
    })),
  };
}

async function collectRepos(): Promise<ReadonlyArray<RepoWithLanguages>> {
  const repos: RepoWithLanguages[] = [];
  let cursor: string | null = null;
  for (;;) {
    const conn = rec(rec(await graphql(REPOS_QUERY, { login: user, cursor }), 'user'), 'repositories');
    repos.push(...records(conn, 'nodes').map(toRepo));
    const page = rec(conn, 'pageInfo');
    if (!bool(page, 'hasNextPage')) return repos;
    cursor = str(page, 'endCursor');
  }
}

function summarizeLanguages(repos: ReadonlyArray<RepoWithLanguages>): LanguagesData {
  const totals = new Map<string, LanguageShare>();
  for (const { languages } of repos) {
    for (const lang of languages) {
      const prev = totals.get(lang.name);
      totals.set(lang.name, { ...lang, bytes: (prev?.bytes ?? 0) + lang.bytes });
    }
  }
  // Only public repos are named on the card; private ones count toward the language mix only.
  const recent = repos
    .map((r) => r.summary)
    .filter((r) => !r.isPrivate && r.name.toLowerCase() !== user.toLowerCase())
    .toSorted((a, b) => b.pushedAt.localeCompare(a.pushedAt))
    .slice(0, RECENT_REPO_COUNT);
  return {
    languages: [...totals.values()].toSorted((a, b) => b.bytes - a.bytes),
    repoCount: repos.length,
    recent,
    updatedAt: new Date(),
  };
}

// ---------- output ----------

async function writeThemed(dir: string, name: string, render: (theme: ThemeName) => string): Promise<void> {
  await Promise.all(
    THEME_NAMES.map((theme) => writeFile(join(dir, `${name}-${theme}.svg`), render(theme), 'utf8')),
  );
}

export async function writeCards(data: ActivityData, dir: string): Promise<void> {
  await mkdir(dir, { recursive: true });
  await writeThemed(dir, 'activity', (theme) => renderActivitySvg(data, theme));
}

if (process.argv[1]?.endsWith('generate-activity.ts')) {
  if (!token || !user) {
    console.error('Set GH_TOKEN and GH_USER.');
    process.exit(1);
  }
  const [data, repos] = await Promise.all([collect(), collectRepos()]);
  await writeCards(data, outDir);
  await writeThemed(outDir, 'status', (theme) => renderStatusSvg(OPEN_TO, theme));
  await writeThemed(outDir, 'stack', (theme) => renderStackSvg(STACK, theme));
  await writeThemed(outDir, 'languages', (theme) => renderLanguagesSvg(summarizeLanguages(repos), theme));

  await mkdir(pageDir, { recursive: true });
  await writeFile(join(pageDir, '.nojekyll'), '', 'utf8');
  await writeFile(
    join(pageDir, 'index.html'),
    renderActivityPage(data, { user, profileUrl: `https://github.com/${user}` }),
    'utf8',
  );

  for (const name of FEATURED_REPOS) {
    const repo = repos.find((r) => r.summary.name === name);
    if (!repo) throw new Error(`Featured repository "${name}" not found among ${user}'s repositories`);
    await writeThemed(outDir, `project-${name}`, (theme) => renderProjectSvg(repo.summary, theme));
  }
  console.log(`Wrote cards for ${user}: ${data.lifetimeContributions} lifetime contributions, ${repos.length} repositories.`);
}
