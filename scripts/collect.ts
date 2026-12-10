// Collects everything the cards and the page need, in one pass over the GitHub GraphQL API.

import { bool, list, mapLimit, num, optRec, optStr, rec, records, str } from './github.ts';
import type { GraphQL, Json } from './github.ts';
import type { ActivityData, CalendarDay, ContributionLevel } from './render-activity.ts';
import type { Language, LanguageShare, LanguagesData, RepoSummary } from './render-profile.ts';
import type { CommitEntry, NowSnapshot, ProfileData, RepoDay, Rhythm, YearCalendar } from './model.ts';
import { currentStreak, lastDays } from './model.ts';
import { FEATURED_REPOS, RECENT_REPO_COUNT, TIME_ZONE } from './profile-config.ts';

const DAY_MS = 86_400_000;
const FALLBACK_LANGUAGE_COLOR = '#8b949e';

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

const toLanguage = (node: Json): Language => ({
  name: str(node, 'name'),
  color: optStr(node, 'color') || FALLBACK_LANGUAGE_COLOR,
});

const utcDate = (d: Date): string => d.toISOString().slice(0, 10);

// ---------- queries ----------

const MAIN_QUERY = `
query ($login: String!) {
  user(login: $login) {
    id
    createdAt
    repositories(privacy: PUBLIC, ownerAffiliations: OWNER) { totalCount }
    contributionsCollection {
      contributionYears
      totalCommitContributions
      totalPullRequestContributions
      totalPullRequestReviewContributions
      restrictedContributionsCount
      contributionCalendar {
        totalContributions
        weeks { contributionDays { date contributionCount contributionLevel } }
      }
    }
  }
}`;

const DAYS_FIELDS = 'restrictedContributionsCount contributionCalendar { totalContributions weeks { contributionDays { date contributionCount contributionLevel } } }';

function yearsQuery(years: ReadonlyArray<number>): string {
  const parts = years.map(
    (y) => `y${y}: contributionsCollection(from: "${y}-01-01T00:00:00Z", to: "${y}-12-31T23:59:59Z") { ${DAYS_FIELDS} }`,
  );
  return `query ($login: String!) { user(login: $login) { ${parts.join('\n')} } }`;
}

// Commit contributions per repository per day, one month per alias (≤31 nodes per repository).
function commitsQuery(windows: ReadonlyArray<readonly [string, string]>): string {
  const parts = windows.map(
    ([from, to], i) => `m${i}: contributionsCollection(from: "${from}T00:00:00Z", to: "${to}T23:59:59Z") {
      commitContributionsByRepository(maxRepositories: 100) {
        repository { nameWithOwner isPrivate }
        contributions(first: 31) { nodes { occurredAt commitCount } }
      }
    }`,
  );
  return `query ($login: String!) { user(login: $login) { ${parts.join('\n')} } }`;
}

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

const HISTORY_QUERY = `
query ($owner: String!, $name: String!, $author: ID!, $since: GitTimestamp!, $cursor: String) {
  repository(owner: $owner, name: $name) {
    defaultBranchRef {
      target {
        ... on Commit {
          history(first: 100, after: $cursor, author: { id: $author }, since: $since) {
            pageInfo { hasNextPage endCursor }
            nodes { authoredDate messageHeadline url }
          }
        }
      }
    }
  }
}`;

// ---------- helpers ----------

function parseDays(calendar: Json): ReadonlyArray<ReadonlyArray<Json>> {
  return records(calendar, 'weeks').map((week) => records(week, 'contributionDays'));
}

function monthWindows(first: string, last: string): ReadonlyArray<readonly [string, string]> {
  const windows: Array<readonly [string, string]> = [];
  let cursor = new Date(`${first}T00:00:00Z`);
  const end = new Date(`${last}T00:00:00Z`);
  while (cursor <= end) {
    const monthEnd = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 0));
    const to = monthEnd < end ? monthEnd : end;
    windows.push([utcDate(cursor), utcDate(to)]);
    cursor = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 1));
  }
  return windows;
}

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

interface HistoryCommit {
  readonly repo: string;
  readonly isPrivate: boolean;
  readonly authoredAt: string;
  readonly message: string;
  readonly url: string;
}

// ---------- collector ----------

export async function collectProfile(gql: GraphQL, user: string): Promise<ProfileData> {
  const now = new Date();
  const today = utcDate(now);

  // 1. Profile + last-365-days calendar.
  const main = rec(await gql(MAIN_QUERY, { login: user }), 'user');
  const userId = str(main, 'id');
  const cc = rec(main, 'contributionsCollection');
  const calendar = rec(cc, 'contributionCalendar');
  const yearNumbers = list(cc, 'contributionYears')
    .filter((y): y is number => typeof y === 'number')
    .toSorted((a, b) => a - b);

  // 2. Every year's calendar.
  const yearData = rec(await gql(yearsQuery(yearNumbers), { login: user }), 'user');

  // 3. Commits per repository per day, a year per request.
  const repoDays = new Map<string, RepoDay[]>();
  await mapLimit(yearNumbers, 3, async (year) => {
    const last = year === now.getUTCFullYear() ? today : `${year}-12-31`;
    const windows = monthWindows(`${year}-01-01`, last);
    const data = rec(await gql(commitsQuery(windows), { login: user }), 'user');
    windows.forEach((_, i) => {
      for (const entry of records(rec(data, `m${i}`), 'commitContributionsByRepository')) {
        const repository = rec(entry, 'repository');
        const repo = str(repository, 'nameWithOwner');
        const isPrivate = bool(repository, 'isPrivate');
        for (const node of records(rec(entry, 'contributions'), 'nodes')) {
          const date = str(node, 'occurredAt').slice(0, 10);
          const day = repoDays.get(date) ?? [];
          const existing = day.findIndex((d) => d.repo === repo);
          const commits = num(node, 'commitCount') + (existing >= 0 ? (day[existing]?.commits ?? 0) : 0);
          const next: RepoDay = { repo, isPrivate, commits };
          if (existing >= 0) day[existing] = next;
          else day.push(next);
          repoDays.set(date, day);
        }
      }
    });
  });
  const commitsOn = (date: string): number => (repoDays.get(date) ?? []).reduce((sum, d) => sum + d.commits, 0);

  const toDay = (d: Json): CalendarDay => {
    const date = str(d, 'date');
    const count = num(d, 'contributionCount');
    // Never show more commits than GitHub counted contributions for the day.
    return { date, count, commits: Math.min(count, commitsOn(date)), level: toLevel(str(d, 'contributionLevel')) };
  };

  const weeks = parseDays(calendar).map((week) => week.map(toDay));
  const years: ReadonlyArray<YearCalendar> = yearNumbers.map((year) => {
    const collection = rec(yearData, `y${year}`);
    const cal = rec(collection, 'contributionCalendar');
    return {
      year,
      total: num(cal, 'totalContributions'),
      restricted: num(collection, 'restrictedContributionsCount'),
      days: parseDays(cal).flat().map(toDay),
    };
  });

  const activity: ActivityData = {
    lifetimeContributions: years.reduce((sum, y) => sum + y.total, 0),
    contributionsLastYear: num(calendar, 'totalContributions'),
    commitsLastYear: num(cc, 'totalCommitContributions'),
    activeDaysLastYear: weeks.flat().filter((d) => d.count > 0).length,
    pullRequestsLastYear: num(cc, 'totalPullRequestContributions'),
    reviewsLastYear: num(cc, 'totalPullRequestReviewContributions'),
    publicRepositories: num(rec(main, 'repositories'), 'totalCount'),
    memberSince: new Date(str(main, 'createdAt')).getUTCFullYear(),
    weeks,
    years: years.map(({ year, total }) => ({ year, total })),
    updatedAt: now,
  };

  // 4. Owned repositories (languages, featured, recent).
  const repos: RepoWithLanguages[] = [];
  let cursor: string | null = null;
  for (;;) {
    const conn = rec(rec(await gql(REPOS_QUERY, { login: user, cursor }), 'user'), 'repositories');
    repos.push(...records(conn, 'nodes').map(toRepo));
    const page = rec(conn, 'pageInfo');
    if (!bool(page, 'hasNextPage')) break;
    cursor = str(page, 'endCursor');
  }

  // 5. Commit history: public repos for the day drill-down (all years), every repo for rhythm (last year).
  const yearAgo = new Date(now.getTime() - 365 * DAY_MS);
  const firstYear = yearNumbers[0] ?? now.getUTCFullYear();
  const repoPrivacy = new Map<string, boolean>();
  for (const day of repoDays.values()) for (const d of day) repoPrivacy.set(d.repo, d.isPrivate);

  const history = (
    await mapLimit([...repoPrivacy.entries()], 4, async ([repo, isPrivate]): Promise<HistoryCommit[]> => {
      const [owner, name] = repo.split('/');
      if (!owner || !name) return [];
      const since = isPrivate ? yearAgo.toISOString() : `${firstYear}-01-01T00:00:00Z`;
      const out: HistoryCommit[] = [];
      let after: string | null = null;
      try {
        for (;;) {
          const repository = optRec(await gql(HISTORY_QUERY, { owner, name, author: userId, since, cursor: after }), 'repository');
          const ref = repository ? optRec(repository, 'defaultBranchRef') : null;
          if (!ref) break;
          const target = rec(ref, 'target');
          if (!('history' in target)) break;
          const hist = rec(target, 'history');
          for (const node of records(hist, 'nodes')) {
            out.push({
              repo,
              isPrivate,
              authoredAt: str(node, 'authoredDate'),
              message: str(node, 'messageHeadline'),
              url: str(node, 'url'),
            });
          }
          const page = rec(hist, 'pageInfo');
          if (!bool(page, 'hasNextPage')) break;
          after = str(page, 'endCursor');
        }
      } catch (error) {
        console.warn(`Skipping history for ${repo}: ${error instanceof Error ? error.message : String(error)}`);
      }
      return out;
    })
  ).flat();

  const commitLog = new Map<string, CommitEntry[]>();
  for (const c of history) {
    if (c.isPrivate) continue;
    const date = utcDate(new Date(c.authoredAt));
    const entries = commitLog.get(date) ?? [];
    entries.push({ repo: c.repo, message: c.message.length > 120 ? `${c.message.slice(0, 119)}…` : c.message, url: c.url });
    commitLog.set(date, entries);
  }

  return {
    user,
    activity,
    restrictedLastYear: num(cc, 'restrictedContributionsCount'),
    years,
    repoDays,
    commitLog,
    rhythm: buildRhythm(history.filter((c) => new Date(c.authoredAt) >= yearAgo)),
    now: buildNow(repoDays, repos, weeks, user, now),
    languages: summarizeLanguages(repos, user, now),
    featured: FEATURED_REPOS.map((name) => {
      const repo = repos.find((r) => r.summary.name === name);
      if (!repo) throw new Error(`Featured repository "${name}" not found among ${user}'s repositories`);
      return repo.summary;
    }),
  };
}

// ---------- derived views ----------

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function buildRhythm(commits: ReadonlyArray<HistoryCommit>): Rhythm {
  const fmt = new Intl.DateTimeFormat('en-US', { timeZone: TIME_ZONE, weekday: 'short', hour: 'numeric', hourCycle: 'h23' });
  const byWeekday = Array.from({ length: 7 }, () => 0);
  const byHour = Array.from({ length: 24 }, () => 0);
  for (const c of commits) {
    const parts = fmt.formatToParts(new Date(c.authoredAt));
    const weekday = WEEKDAYS.indexOf(parts.find((p) => p.type === 'weekday')?.value ?? '');
    const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? NaN);
    if (weekday >= 0) byWeekday[weekday] = (byWeekday[weekday] ?? 0) + 1;
    if (hour >= 0 && hour < 24) byHour[hour] = (byHour[hour] ?? 0) + 1;
  }
  return { timeZone: TIME_ZONE, total: commits.length, byWeekday, byHour };
}

function buildNow(
  repoDays: ReadonlyMap<string, ReadonlyArray<RepoDay>>,
  repos: ReadonlyArray<RepoWithLanguages>,
  weeks: ReadonlyArray<ReadonlyArray<CalendarDay>>,
  user: string,
  now: Date,
): NowSnapshot {
  // The profile repo itself (user/user) only holds README updates; don't headline it.
  const profileRepo = `${user}/${user}`.toLowerCase();
  const real = (day: ReadonlyArray<RepoDay>): ReadonlyArray<RepoDay> =>
    day.filter((r) => r.commits > 0 && r.repo.toLowerCase() !== profileRepo);
  const dates = [...repoDays.keys()].filter((d) => real(repoDays.get(d) ?? []).length > 0).toSorted();
  const latestDate = dates[dates.length - 1] ?? null;
  const latest = latestDate
    ? real(repoDays.get(latestDate) ?? []).toSorted((a, b) => b.commits - a.commits)[0]
    : undefined;
  const short = (repo: string): string => (repo.toLowerCase().startsWith(`${user.toLowerCase()}/`) ? repo.slice(user.length + 1) : repo);

  const cutoff = utcDate(new Date(now.getTime() - 30 * DAY_MS));
  const languageOf = new Map(repos.map((r) => [`${user}/${r.summary.name}`.toLowerCase(), r.summary.language?.name ?? null]));
  const langCommits = new Map<string, number>();
  let commitsLast30 = 0;
  for (const [date, day] of repoDays) {
    if (date < cutoff) continue;
    for (const d of day) {
      commitsLast30 += d.commits;
      const lang = languageOf.get(d.repo.toLowerCase());
      if (lang) langCommits.set(lang, (langCommits.get(lang) ?? 0) + d.commits);
    }
  }
  const topLanguage = [...langCommits.entries()].toSorted((a, b) => b[1] - a[1])[0]?.[0] ?? null;

  return {
    latestDate,
    latestRepo: latest && !latest.isPrivate ? short(latest.repo) : null,
    latestCommits: latest?.commits ?? 0,
    daysAgo: latestDate ? Math.round((Date.parse(utcDate(now)) - Date.parse(latestDate)) / DAY_MS) : 0,
    commitsLast30,
    topLanguageLast30: topLanguage,
    currentStreak: currentStreak(lastDays(weeks)),
  };
}

function summarizeLanguages(repos: ReadonlyArray<RepoWithLanguages>, user: string, now: Date): LanguagesData {
  const totals = new Map<string, LanguageShare>();
  for (const { languages } of repos) {
    for (const lang of languages) {
      const prev = totals.get(lang.name);
      totals.set(lang.name, { ...lang, bytes: (prev?.bytes ?? 0) + lang.bytes });
    }
  }
  // Only public repos are named; private ones count toward the language mix only.
  const recent = repos
    .map((r) => r.summary)
    .filter((r) => !r.isPrivate && r.name.toLowerCase() !== user.toLowerCase())
    .toSorted((a, b) => b.pushedAt.localeCompare(a.pushedAt))
    .slice(0, RECENT_REPO_COUNT);
  return {
    languages: [...totals.values()].toSorted((a, b) => b.bytes - a.bytes),
    repoCount: repos.length,
    recent,
    updatedAt: now,
  };
}
