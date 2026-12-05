import { Platform } from 'react-native';
import { useAppStore } from './session';
import type {
  AnalysisInput, AnalysisItem, Analytics, Language, Meal, MealInput, Profile, ProfileInput,
  Session, Summary, User,
} from './types';

const defaultHost = Platform.OS === 'android' ? '10.0.2.2' : 'localhost';
const apiUrl = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '') || `http://${defaultHost}:4000/api/v1`;

export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
    this.name = 'ApiError';
  }
}

async function request<T>(path: string, method = 'GET', body?: object, authenticated = true): Promise<T> {
  const token = authenticated ? useAppStore.getState().session?.token : undefined;
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (body) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 90_000);
  try {
    const response = await fetch(apiUrl + path, {
      method, headers, body: body ? JSON.stringify(body) : undefined, signal: controller.signal,
    });
    if (!response.ok) {
      const content = await response.json().catch(() => ({})) as { error?: unknown; message?: unknown };
      const reason = content.error ?? content.message;
      if (response.status === 401 && token && token === useAppStore.getState().session?.token) {
        void useAppStore.getState().signOut().catch(() => {});
      }
      throw new ApiError(response.status, typeof reason === 'string' ? reason : `Request failed (${response.status})`);
    }
    if (response.status === 204) return undefined as T;
    return await response.json() as T;
  } finally {
    clearTimeout(timer);
  }
}

type AccountInput = { name: string; email: string; password: string };
const mealPath = (id: string) => `/meals/${encodeURIComponent(id)}`;
const userPath = (id: string) => `/admin/users/${encodeURIComponent(id)}`;

export const api = {
  signIn: (email: string, password: string) => request<Session>('/auth/login', 'POST', { email, password }, false),
  register: (input: AccountInput) => request<Session>('/auth/register', 'POST', input, false),
  profile: () => request<Profile>('/user/profile'),
  saveProfile: (input: ProfileInput) => request<Profile>('/user/profile', 'PUT', input),
  meals: (date?: string) => request<Meal[]>(date ? `/meals?date=${encodeURIComponent(date)}` : '/meals'),
  createMeal: (meal: MealInput) => request<Meal>('/meals', 'POST', meal),
  updateMeal: (id: string, meal: MealInput) => request<Meal>(mealPath(id), 'PATCH', meal),
  deleteMeal: (id: string) => request<void>(mealPath(id), 'DELETE'),
  analyze: (input: AnalysisInput) => request<{ items: AnalysisItem[] }>('/ai/analyze-meal', 'POST', input),
  analytics: () => request<Analytics>('/analytics/trends?days=7'),
  weekly: (language: Language) => request<Summary>(`/ai/weekly-summary?language=${language}`),
  users: () => request<User[]>('/admin/users'),
  createUser: (input: AccountInput) => request<User>('/admin/users', 'POST', input),
  updateUser: (id: string, input: Pick<AccountInput, 'name' | 'email'>) => request<User>(userPath(id), 'PATCH', input),
  changeUserStatus: (id: string, suspended: boolean) => request<User>(`${userPath(id)}/status`, 'PATCH', { suspended }),
  deleteUser: (id: string) => request<void>(userPath(id), 'DELETE'),
};
