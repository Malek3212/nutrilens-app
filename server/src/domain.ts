export type Biometrics = {
  age: number;
  height: number;
  weight: number;
  gender: 'male' | 'female';
  goal: 'loss' | 'maintain' | 'muscle';
};

export function calculateTargets({ age, height, weight, gender, goal }: Biometrics) {
  const bmi = Number((weight / (height / 100) ** 2).toFixed(2));
  const bmr = Math.round(10 * weight + 6.25 * height - 5 * age + (gender === 'male' ? 5 : -161));
  const adjustment = goal === 'loss' ? -300 : goal === 'muscle' ? 300 : 0;
  const targetCalories = Math.max(1200, Math.round(bmr * 1.35 + adjustment));
  return {
    bmi, bmr, targetCalories,
    targetProtein: Math.round(targetCalories * 0.25 / 4),
    targetCarbs: Math.round(targetCalories * 0.45 / 4),
    targetFat: Math.round(targetCalories * 0.30 / 9),
  };
}

const dayMs = 24 * 60 * 60 * 1000;
const formatters = new Map<string, Intl.DateTimeFormat>();

export function dateKey(date: Date, timezone: string) {
  let formatter = formatters.get(timezone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit',
    });
    formatters.set(timezone, formatter);
  }
  const parts = Object.fromEntries(formatter.formatToParts(date).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function shiftDate(date: string, days: number) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * dayMs).toISOString().slice(0, 10);
}

export function weekWindow(now: Date, timezone: string) {
  const day = dateKey(now, timezone);
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  const end = shiftDate(day, -((weekday + 2) % 7));
  return { start: shiftDate(end, -7), end };
}

export function mealStreak(times: Date[], now: Date, timezone: string) {
  const sorted = times.filter((time) => time <= now).sort((a, b) => a.getTime() - b.getTime());
  const lastLogDate = sorted.at(-1) ?? null;
  const dates = [...new Set(sorted.map((time) => dateKey(time, timezone)))];
  let longest = 0;
  let run = 0;
  let previous: string | undefined;
  for (const date of dates) {
    run = previous && shiftDate(previous, 1) === date ? run + 1 : 1;
    longest = Math.max(longest, run);
    previous = date;
  }
  return {
    current: lastLogDate && now.getTime() - lastLogDate.getTime() < dayMs ? run : 0,
    longest,
    lastLogDate,
  };
}
