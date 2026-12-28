export type Language = 'en' | 'ar';
export type Gender = 'female' | 'male';
export type Goal = 'loss' | 'maintain' | 'muscle';

export interface User {
  id: string;
  email: string;
  name: string;
  role: 'USER' | 'ADMIN';
  suspended: boolean;
}

export interface Session {
  token: string;
  user: User;
}

export interface Nutrition {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}

export interface MealInput extends Nutrition {
  name: string;
  loggedAt?: string;
}

export interface Meal extends MealInput {
  id: string;
  loggedAt: string;
}

export interface AnalysisItem extends Nutrition {
  name: string;
  grams: number;
}

export type AnalysisInput =
  | { type: 'text'; text: string; language: Language }
  | { type: 'image' | 'audio'; data: string; mimeType: string; language: Language };

export interface ProfileInput {
  name: string;
  age: number;
  height: number;
  weight: number;
  gender: Gender;
  goal: Goal;
}

export interface Profile {
  name: string;
  age: number | null;
  height: number | null;
  weight: number | null;
  gender: Gender | null;
  goal: Goal | null;
  bmi: number | null;
  bmr: number | null;
  targetCalories: number | null;
  targetProtein: number | null;
  targetCarbs: number | null;
  targetFat: number | null;
}

export interface Analytics {
  totalMeals: number;
  week: { start: string; end: string };
  days: Array<Nutrition & { date: string; meals?: number }>;
  statistics?: { loggedDays: number; daysOnTarget: number | null; average: Nutrition };
  streak: { current: number; longest: number };
  trophies: Array<{ code: string; title: string; unlockedAt: string }>;
  targets: { [K in keyof Nutrition]: number | null };
}

export interface Summary {
  summary: string;
  createdAt: string;
}
