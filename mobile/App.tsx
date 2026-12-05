import { StatusBar } from 'expo-status-bar';
import { useEffect, useState, type ReactNode } from 'react';
import {
  KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View, type ScrollViewProps,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { AdminScreen } from './src/AdminScreen';
import { AuthScreen } from './src/AuthScreen';
import { Dashboard } from './src/Dashboard';
import { MealsScreen } from './src/MealsScreen';
import { ProfileScreen } from './src/ProfileScreen';
import { useAppStore } from './src/session';
import { useCopy } from './src/strings';
import type { User } from './src/types';
import { Action, color, Copy, Loading, styles as common } from './src/ui';

type Screen = 'today' | 'meals' | 'profile' | 'accounts';

export default function App() {
  const session = useAppStore((state) => state.session);
  const ready = useAppStore((state) => state.ready);
  const restore = useAppStore((state) => state.restore);
  useEffect(() => { void restore().catch(() => {}); }, [restore]);
  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.safe}>
        <StatusBar style="light" />
        {ready && session ? <Workspace key={session.user.id} user={session.user} /> : (
          <>
            <Brand />
            <Body contentContainerStyle={styles.authBody}>
              {ready ? <AuthScreen /> : <Loading />}
            </Body>
          </>
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

function Brand({ signedIn = false }: { signedIn?: boolean }) {
  const { rtl, t } = useCopy();
  const toggleLanguage = useAppStore((state) => state.toggleLanguage);
  const signOut = useAppStore((state) => state.signOut);
  return (
    <View style={styles.header}>
      <View style={[styles.headerContent, rtl && common.reverse]}>
        <View style={[styles.brand, rtl && common.reverse]}>
          <View style={styles.mark} accessible={false}>
            <View style={styles.markShort} />
            <View style={styles.markTall} />
          </View>
          <Copy style={styles.brandName}>NutriLens</Copy>
        </View>
        <View style={[common.row, rtl && common.reverse]}>
          <Action label={rtl ? 'English' : 'العربية'} onPress={toggleLanguage} variant="secondary" />
          {signedIn && <Action label={t('signOut')} onPress={() => void signOut().catch(() => {})} variant="secondary" />}
        </View>
      </View>
    </View>
  );
}

function Body({ children, contentContainerStyle }: { children: ReactNode } & Pick<ScrollViewProps, 'contentContainerStyle'>) {
  return (
    <KeyboardAvoidingView style={styles.body} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        keyboardShouldPersistTaps="handled" style={styles.body}
        contentContainerStyle={[styles.scroll, contentContainerStyle]}
      >
        <View style={styles.page}>{children}</View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Workspace({ user }: { user: User }) {
  const { t, rtl } = useCopy();
  const [screen, setScreen] = useState<Screen>(user.role === 'ADMIN' ? 'accounts' : 'today');
  const tabs: Screen[] = ['today', 'meals', 'profile'];
  if (user.role === 'ADMIN') tabs.push('accounts');

  return (
    <>
      <Brand signedIn />
      <Body key={screen}>
        {screen === 'today' && <Dashboard onLogMeal={() => setScreen('meals')} onProfile={() => setScreen('profile')} />}
        {screen === 'meals' && <MealsScreen />}
        {screen === 'profile' && <ProfileScreen />}
        {screen === 'accounts' && user.role === 'ADMIN' && <AdminScreen />}
      </Body>
      <View accessibilityRole="tablist" style={styles.tabBar}>
        <View style={[styles.tabs, rtl && common.reverse]}>
          {tabs.map((tab) => {
            const active = screen === tab;
            return (
              <Pressable
                key={tab} accessibilityRole="tab" accessibilityState={{ selected: active }}
                onPress={() => setScreen(tab)} style={[styles.tab, active && styles.tabActive]}
              >
                <Copy style={[styles.tabLabel, active && styles.tabLabelActive]}>{t(tab)}</Copy>
              </Pressable>
            );
          })}
        </View>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: color.canvas },
  header: { borderBottomColor: color.border, borderBottomWidth: 1 },
  headerContent: {
    width: '100%', maxWidth: 620, alignSelf: 'center', flexDirection: 'row', flexWrap: 'wrap',
    gap: 8, alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 10,
  },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  mark: {
    backgroundColor: color.lime, width: 28, height: 28, borderRadius: 9, alignItems: 'flex-end',
    justifyContent: 'center', flexDirection: 'row', gap: 3, paddingBottom: 7,
  },
  markShort: { backgroundColor: color.limeInk, width: 4, height: 7, borderRadius: 3 },
  markTall: { backgroundColor: color.limeInk, width: 4, height: 13, borderRadius: 3 },
  brandName: { color: color.lime, fontWeight: '700', letterSpacing: -0.5, fontSize: 20 },
  body: { flex: 1 },
  scroll: { flexGrow: 1, paddingHorizontal: 16, paddingVertical: 22 },
  authBody: { justifyContent: 'center' },
  page: { width: '100%', maxWidth: 588, alignSelf: 'center', gap: 16 },
  tabBar: { borderTopColor: color.border, borderTopWidth: 1, backgroundColor: color.surface },
  tabs: { width: '100%', maxWidth: 620, alignSelf: 'center', flexDirection: 'row', padding: 8, gap: 5 },
  tab: { flex: 1, minHeight: 46, alignItems: 'center', justifyContent: 'center', borderRadius: 9, paddingHorizontal: 2 },
  tabActive: { backgroundColor: color.elevated },
  tabLabel: { color: color.muted, textAlign: 'center', fontSize: 13, fontWeight: '600', lineHeight: 17 },
  tabLabelActive: { color: color.lime },
});
