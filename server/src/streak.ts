import { dateKey, shiftDate } from './domain.ts';

export const STREAK_WINDOW_MS = 24 * 60 * 60 * 1000;

export type StreakState = {
  current: number;
  longest: number;
  lastLogDate: Date | null;
};

export type StreakSummary = {
  current: number;
  longest: number;
};

function isValidDate(value: Date | null | undefined): value is Date {
  return value instanceof Date && Number.isFinite(value.getTime());
}

/**
 * Checks whether a streak is still active relative to `now` under the 24-hour rule (FR-12, BR-05).
 */
export function isStreakActive(lastLogDate: Date | null | undefined, now: Date): boolean {
  if (!isValidDate(lastLogDate) || !isValidDate(now)) return false;
  const elapsed = now.getTime() - lastLogDate.getTime();
  return elapsed >= 0 && elapsed < STREAK_WINDOW_MS;
}

/**
 * Returns the effective current and peak streak counts without mutating stored history.
 */
export function resolveCurrentStreak(
  streak: Partial<StreakState> | null | undefined,
  now: Date,
): StreakSummary {
  const longest = Number.isFinite(streak?.longest) ? Math.max(0, streak!.longest!) : 0;
  const current = Number.isFinite(streak?.current) ? Math.max(0, streak!.current!) : 0;
  return {
    current: isStreakActive(streak?.lastLogDate, now) ? current : 0,
    longest,
  };
}

/**
 * Calculates consecutive logging days from meal timestamps in the user's local timezone.
 *
 * Accuracy guarantees:
 * - Ignores invalid (`NaN`) and future timestamps.
 * - Deduplicates multiple meals logged on the same local calendar date.
 * - Sorts unique local date keys strictly ascending (safe across DST transitions).
 * - Resets `current` to 0 when 24 hours or more have elapsed since the latest meal.
 * - Retains `previousLongest` as the peak streak when requested.
 */
export function calculateStreak(
  times: readonly Date[],
  now: Date,
  timezone: string,
  previousLongest = 0,
): StreakState {
  const safeNow = isValidDate(now) ? now : new Date();
  const safePreviousLongest = Number.isFinite(previousLongest) ? Math.max(0, previousLongest) : 0;

  const validTimes = times
    .filter((time) => isValidDate(time) && time.getTime() <= safeNow.getTime())
    .sort((a, b) => a.getTime() - b.getTime());

  const lastLogDate = validTimes.at(-1) ?? null;
  if (!lastLogDate) {
    return { current: 0, longest: safePreviousLongest, lastLogDate: null };
  }

  const dates = [...new Set(validTimes.map((time) => dateKey(time, timezone)))].sort((a, b) =>
    a.localeCompare(b),
  );

  let longest = safePreviousLongest;
  let run = 0;
  let previousDate: string | undefined;

  for (const date of dates) {
    run = previousDate && shiftDate(previousDate, 1) === date ? run + 1 : 1;
    if (run > longest) longest = run;
    previousDate = date;
  }

  return {
    current: isStreakActive(lastLogDate, safeNow) ? run : 0,
    longest,
    lastLogDate,
  };
}

export const mealStreak = calculateStreak;
