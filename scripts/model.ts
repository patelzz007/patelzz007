// Data shapes shared by the collector and every renderer.

import type { ActivityData, CalendarDay } from './render-activity.ts';
import type { LanguagesData, RepoSummary } from './render-profile.ts';

export interface YearCalendar {
  readonly year: number;
  readonly total: number;
  /** Private contributions GitHub counts but doesn't itemize. */
  readonly restricted: number;
  readonly days: ReadonlyArray<CalendarDay>;
}

/** Commits one repository contributed on one UTC day. */
export interface RepoDay {
  readonly repo: string; // owner/name
  readonly isPrivate: boolean;
  readonly commits: number;
}

/** One public commit, for the day drill-down. */
export interface CommitEntry {
  readonly repo: string; // owner/name
  readonly message: string;
  readonly url: string;
}

export interface Rhythm {
  readonly timeZone: string;
  readonly total: number;
  /** Sunday-first, 7 entries. */
  readonly byWeekday: ReadonlyArray<number>;
  /** 24 entries, local hour in timeZone. */
  readonly byHour: ReadonlyArray<number>;
}

export interface NowSnapshot {
  /** Latest UTC day with commits, or null if none in the last year. */
  readonly latestDate: string | null;
  readonly latestRepo: string | null; // public repo name, or null if private
  readonly latestCommits: number;
  readonly daysAgo: number;
  readonly commitsLast30: number;
  readonly topLanguageLast30: string | null;
  readonly currentStreak: number;
}

export interface ProfileData {
  readonly user: string;
  readonly activity: ActivityData;
  /** Private contributions in the last 365 days that GitHub doesn't itemize. */
  readonly restrictedLastYear: number;
  readonly years: ReadonlyArray<YearCalendar>;
  /** UTC date → repositories with commits that day (all years the token can see). */
  readonly repoDays: ReadonlyMap<string, ReadonlyArray<RepoDay>>;
  /** UTC date → public commits that day (default branches). */
  readonly commitLog: ReadonlyMap<string, ReadonlyArray<CommitEntry>>;
  readonly rhythm: Rhythm;
  readonly now: NowSnapshot;
  readonly languages: LanguagesData;
  readonly featured: ReadonlyArray<RepoSummary>;
}

export const lastDays = (weeks: ReadonlyArray<ReadonlyArray<CalendarDay>>): ReadonlyArray<CalendarDay> =>
  weeks.slice(-53).flat();

/** Current run of active days, counting back from the newest day (an empty today doesn't break it). */
export function currentStreak(days: ReadonlyArray<CalendarDay>): number {
  let streak = 0;
  for (let i = days.length - 1; i >= 0; i -= 1) {
    const day = days[i];
    if (day === undefined) break;
    if (day.count > 0) streak += 1;
    else if (i !== days.length - 1) break;
  }
  return streak;
}

export function longestStreak(days: ReadonlyArray<CalendarDay>): number {
  let longest = 0;
  let run = 0;
  for (const day of days) {
    run = day.count > 0 ? run + 1 : 0;
    longest = Math.max(longest, run);
  }
  return longest;
}
