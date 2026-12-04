import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { I18nManager, Image, Platform, Pressable, SafeAreaView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { User } from '@supabase/supabase-js';
import { supabase } from './src/supabase';
import { dict, LANG_KEY, type DictKey, type Lang } from './src/i18n';
import type { AppCtx, Story, Tab } from './src/types';
import { authLabel } from './src/types';
import HomeScreen from './src/screens/HomeScreen';
import StoriesScreen from './src/screens/StoriesScreen';
import ReelsScreen from './src/screens/ReelsScreen';
import StoryDetailScreen from './src/screens/StoryDetailScreen';
import ShareScreen from './src/screens/ShareScreen';
import AccountScreen from './src/screens/AccountScreen';
import InfoScreen from './src/screens/InfoScreen';

export default function App() {
  const [lang, setLangState] = useState<Lang>('en');
  const [user, setUser] = useState<User | null>(null);
  const [tab, setTab] = useState<Tab>('home');
  const [initialCategory, setInitialCategory] = useState('all');
  const [selectedStory, setSelectedStory] = useState<Story | null>(null);
  const [recovery, setRecovery] = useState(false);
  const [langOpen, setLangOpen] = useState(false);
  const rtl = lang === 'ar';
  const t = useCallback((k: DictKey) => dict[lang][k] || dict.en[k] || k, [lang]);

  useEffect(() => {
    AsyncStorage.getItem(LANG_KEY).then((v) => { if (v === 'ar' || v === 'en') setLangState(v); }).catch(() => {});
    supabase.auth.getSession().then(({ data }) => setUser(data.session?.user ?? null)).catch(() => {});
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      setUser(session?.user ?? null);
      if (event === 'PASSWORD_RECOVERY') { setRecovery(true); setTab('account'); }
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    AsyncStorage.setItem(LANG_KEY, l).catch(() => {});
    try { I18nManager.forceRTL(l === 'ar'); } catch {}
  }, []);

  const go = useCallback((next: Tab, opts?: { category?: string; story?: Story }) => {
    if (opts?.category) setInitialCategory(opts.category);
    if (opts?.story) setSelectedStory(opts.story);
    if (next !== 'stories') { /* keep story only on stories flow */ }
    setTab(next);
  }, []);

  const ctx: AppCtx = useMemo(() => ({
    lang, rtl, t, user, setLang, go,
    openStory: (s: Story) => setSelectedStory(s),
    initialCategory, selectedStory,
    clearStory: () => setSelectedStory(null),
    recovery, clearRecovery: () => setRecovery(false),
  }), [lang, rtl, t, user, setLang, go, initialCategory, selectedStory, recovery]);

  type IoniconName = React.ComponentProps<typeof Ionicons>['name'];
  const tabs: { key: Tab; label: DictKey; icon: IoniconName; iconInactive: IoniconName }[] = [
    { key: 'home', label: 'home', icon: 'home', iconInactive: 'home-outline' },
    { key: 'stories', label: 'stories', icon: 'book', iconInactive: 'book-outline' },
    { key: 'reels', label: 'reels', icon: 'play-circle', iconInactive: 'play-circle-outline' },
    { key: 'share', label: 'shareTab', icon: 'create', iconInactive: 'create-outline' },
    { key: 'account', label: 'account', icon: 'person', iconInactive: 'person-outline' },
    { key: 'info', label: 'info', icon: 'information-circle', iconInactive: 'information-circle-outline' },
  ];

  return (
    <SafeAreaView style={styles.root}>
      <StatusBar style="light" />
      {/* Dark gradient-look header (#050817 → #0f172a) */}
      <View style={[styles.header, { flexDirection: rtl ? 'row-reverse' : 'row' }]}>
        <View style={{ flex: 1, minWidth: 0, paddingEnd: 8 }}>
          <Image source={require('./assets/logo.png')} style={[styles.logoImg, { alignSelf: rtl ? 'flex-end' : 'flex-start' }]} resizeMode="contain" accessibilityLabel="Harmony" />
          <TouchableOpacity onPress={() => { setSelectedStory(null); setTab('account'); }} hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}>
            <Text allowFontScaling={false} style={[styles.authLabel, { textAlign: rtl ? 'right' : 'left' }, !user && { textDecorationLine: 'underline' }]} numberOfLines={1}>{authLabel(user, t)}</Text>
          </TouchableOpacity>
        </View>
        <View style={{ position: 'relative' }}>
          <TouchableOpacity style={styles.langBtn} onPress={() => setLangOpen(!langOpen)} accessibilityLabel="Language">
            <Ionicons name="globe-outline" size={14} color="#e5e7eb" />
            <Text style={styles.langText} allowFontScaling={false} numberOfLines={1}>{lang === 'en' ? 'English' : 'العربية'}</Text>
            <Ionicons name={langOpen ? 'chevron-up' : 'chevron-down'} size={12} color="#e5e7eb" />
          </TouchableOpacity>
          {langOpen && (
            <View style={[styles.langMenu, rtl ? { left: 0 } : { right: 0 }]}>
              <TouchableOpacity style={styles.langMenuRow} onPress={() => { setLang('en'); setLangOpen(false); }}>
                <Text style={[styles.langMenuText, lang === 'en' && styles.langMenuTextActive]} allowFontScaling={false}>English</Text>
                {lang === 'en' && <Ionicons name="checkmark" size={16} color="#4f46e5" />}
              </TouchableOpacity>
              <TouchableOpacity style={[styles.langMenuRow, { borderTopWidth: 1, borderTopColor: '#e5e7eb' }]} onPress={() => { setLang('ar'); setLangOpen(false); }}>
                <Text style={[styles.langMenuText, lang === 'ar' && styles.langMenuTextActive]} allowFontScaling={false}>العربية</Text>
                {lang === 'ar' && <Ionicons name="checkmark" size={16} color="#4f46e5" />}
              </TouchableOpacity>
            </View>
          )}
        </View>
      </View>

      {langOpen && <Pressable style={styles.langBackdrop} onPress={() => setLangOpen(false)} />}

      <View style={{ flex: 1 }}>
        {selectedStory ? <StoryDetailScreen ctx={ctx} story={selectedStory} /> : (
          tab === 'home' ? <HomeScreen ctx={ctx} /> :
          tab === 'stories' ? <StoriesScreen ctx={ctx} /> :
          tab === 'reels' ? <ReelsScreen ctx={ctx} /> :
          tab === 'share' ? <ShareScreen ctx={ctx} /> :
          tab === 'account' ? <AccountScreen ctx={ctx} /> :
          <InfoScreen ctx={ctx} />
        )}
      </View>

      {/* Android edge-to-edge draws the system navigation buttons (back/home/recents)
          over the app, and RN's SafeAreaView adds no bottom inset on Android.
          Lift the tab bar clear of them with extra bottom padding on Android
          (standard 3-button nav bar height); iOS keeps the compact padding. */}
      <View style={[styles.tabBar, { flexDirection: rtl ? 'row-reverse' : 'row', paddingBottom: Platform.OS === 'android' ? 48 : 10 }]}>
        {tabs.map((tb) => {
          const activeTab = !selectedStory && tab === tb.key;
          return (
            <TouchableOpacity key={tb.key} style={styles.tabItem} onPress={() => { setSelectedStory(null); setTab(tb.key); }}>
              <Ionicons name={activeTab ? tb.icon : tb.iconInactive} size={22} color={activeTab ? '#ffffff' : '#94a3b8'} />
              <Text allowFontScaling={false} numberOfLines={1} style={[styles.tabText, activeTab && styles.tabTextActive]}>{t(tb.label)}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#f5f7fb' },
  header: { backgroundColor: '#0f172a', borderBottomWidth: 1, borderBottomColor: 'rgba(148,163,184,0.35)', paddingHorizontal: 16, paddingVertical: 10, alignItems: 'center', justifyContent: 'space-between', zIndex: 100, elevation: 10 },
  logoImg: { width: 128, height: 29 },
  authLabel: { color: '#cbd5f5', fontSize: 12 },
  langBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: 1, borderColor: 'rgba(148,163,184,0.6)', borderRadius: 999, paddingVertical: 4, paddingHorizontal: 10, backgroundColor: 'rgba(129,140,248,0.35)', flexShrink: 0 },
  langText: { color: '#e5e7eb', fontSize: 12, fontWeight: '600' },
  langBackdrop: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, zIndex: 90 },
  langMenu: { position: 'absolute', top: 38, width: 172, backgroundColor: '#ffffff', borderRadius: 12, borderWidth: 1, borderColor: '#e5e7eb', shadowColor: '#0f172a', shadowOpacity: 0.25, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 12, zIndex: 101 },
  langMenuRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 11, paddingHorizontal: 14 },
  langMenuText: { color: '#111827', fontSize: 14, fontWeight: '500' },
  langMenuTextActive: { color: '#4f46e5', fontWeight: '700' },
  tabBar: { backgroundColor: '#050817', paddingTop: 8, paddingBottom: 10, paddingHorizontal: 6, justifyContent: 'space-around' },
  tabItem: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3, paddingVertical: 2 },
  tabText: { color: '#94a3b8', fontSize: 11, fontWeight: '600', textAlign: 'center' },
  tabTextActive: { color: '#fff' },
});
