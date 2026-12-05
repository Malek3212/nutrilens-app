import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { create } from 'zustand';
import type { Language, Session } from './types';

const sessionKey = 'nutrilens.session';
const languageKey = 'nutrilens.language';

interface AppState {
  session: Session | null;
  language: Language;
  ready: boolean;
  restore(): Promise<void>;
  signIn(session: Session): Promise<void>;
  signOut(): Promise<void>;
  toggleLanguage(): void;
}

export const useAppStore = create<AppState>((set, get) => ({
  session: null,
  language: 'en',
  ready: false,
  async restore() {
    if (Platform.OS === 'web') {
      set({ ready: true });
      return;
    }
    try {
      const [saved, language] = await Promise.all([
        SecureStore.getItemAsync(sessionKey),
        SecureStore.getItemAsync(languageKey),
      ]);
      set({
        session: saved ? (JSON.parse(saved) as Session) : null,
        language: language === 'ar' ? 'ar' : 'en',
      });
    } finally {
      set({ ready: true });
    }
  },
  async signIn(session) {
    if (Platform.OS !== 'web') await SecureStore.setItemAsync(sessionKey, JSON.stringify(session));
    set({ session });
  },
  async signOut() {
    set({ session: null });
    if (Platform.OS !== 'web') await SecureStore.deleteItemAsync(sessionKey);
  },
  toggleLanguage() {
    const language = get().language === 'en' ? 'ar' : 'en';
    set({ language });
    if (Platform.OS !== 'web') void SecureStore.setItemAsync(languageKey, language).catch(() => {});
  },
}));
