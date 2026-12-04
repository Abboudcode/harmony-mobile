import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Image, RefreshControl, Text, TouchableOpacity, View } from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';
import { supabase } from '../supabase';
import type { AppCtx, Story } from '../types';
import { CATEGORIES } from '../i18n';
import { shared, align, rowDir, colors } from '../theme';
import { useTrimPlayback, validTrim } from '../trim';
import { isBlockedUser, isHiddenStory, loadSafety } from '../safety';

export async function fetchStories(): Promise<Story[]> {
  let res: any = await supabase.from('stories')
    .select('id, title, content, category, is_anonymous, created_at, media_url, media_type, trim_start, trim_end')
    .order('created_at', { ascending: false }).limit(60);
  if (res.error) {
    // trim_start / trim_end may not exist yet (add-story-trim.sql not run):
    // retry without them so the feed keeps working exactly as before.
    const fb: any = await supabase.from('stories')
      .select('id, title, content, category, is_anonymous, created_at, media_url, media_type')
      .order('created_at', { ascending: false }).limit(60);
    res = fb;
  }
  if (res.error) {
    const fb: any = await supabase.from('stories')
      .select('id, title, content, category, is_anonymous, created_at')
      .order('created_at', { ascending: false }).limit(60);
    res = fb;
  }
  if (res.error) throw res.error;
  // user_id is needed for owner controls on detail; fetch separately tolerant
  let rows: Story[] = Array.isArray(res.data) ? res.data : [];
  try {
    const ids = rows.map((r) => r.id);
    if (ids.length) {
      const extra: any = await supabase.from('stories').select('id, user_id').in('id', ids);
      if (!extra.error && Array.isArray(extra.data)) {
        const m = new Map(extra.data.map((e: any) => [String(e.id), e.user_id]));
        rows.forEach((r) => { (r as any).user_id = m.get(String(r.id)); });
      }
    }
  } catch {}
  // Guideline 1.2: posts the member hid and everything from members they
  // blocked never reach their feed (Stories and Reels both use this fetch).
  try {
    const { data: sess } = await supabase.auth.getSession();
    await loadSafety(sess?.session?.user?.id ?? null);
    rows = rows.filter((r) => !isHiddenStory(r.id) && !isBlockedUser((r as any).user_id));
  } catch { /* safety lists unavailable — show the feed unfiltered */ }
  return rows;
}

// Inline feed preview: the video itself, playing on loop, muted.
// Taps pass through to the card, which opens the full story (with sound).
// A story with a video cut loops inside the cut range only.
function InlineVideo({ url, trimStart, trimEnd }: { url: string; trimStart?: number | null; trimEnd?: number | null }) {
  const player = useVideoPlayer(url, (p) => { p.loop = true; p.muted = true; p.play(); });
  useTrimPlayback(player, validTrim(trimStart, trimEnd), 'loop');
  return (
    <View pointerEvents="none" style={{ marginTop: 8, borderRadius: 10, overflow: 'hidden', backgroundColor: '#000' }}>
      <VideoView player={player} style={{ width: '100%', aspectRatio: 4 / 5, maxHeight: 340 }} nativeControls={false} contentFit="cover" />
    </View>
  );
}

export default function StoriesScreen({ ctx }: { ctx: AppCtx }) {
  const { t, rtl } = ctx; const a = align(rtl);
  const [stories, setStories] = useState<Story[]>([]);
  const [filter, setFilter] = useState<string>(ctx.initialCategory || 'all');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => { if (ctx.initialCategory) setFilter(ctx.initialCategory); }, [ctx.initialCategory]);

  const load = useCallback(async () => {
    setErr('');
    try { setStories(await fetchStories()); }
    catch { setErr(t('loadError')); }
    finally { setLoading(false); setRefreshing(false); }
  }, [t]);
  useEffect(() => { load(); }, [load]);

  const shown = filter === 'all' ? stories : stories.filter((s) => s.category === filter);
  const filters = ['all', ...CATEGORIES] as string[];

  return (
    <View style={shared.screen}>
      <View style={{ padding: 16, paddingBottom: 4 }}>
        <Text style={[shared.h1, a]}>{t('storiesTitle')}</Text>
        <Text style={[shared.muted, a]}>{t('storiesSub')}</Text>
      </View>
      <View style={[{ flexWrap: 'wrap', gap: 8, paddingHorizontal: 16, paddingVertical: 8 }, rowDir(rtl)]}>
        {filters.map((f) => {
          const active = filter === f;
          return (
            <TouchableOpacity key={f} style={[shared.chip, active && shared.chipActive]} onPress={() => setFilter(f)}>
              <Text style={[shared.chipText, active && shared.chipTextActive]}>{f === 'all' ? t('all') : t(f as any)}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
      {err ? <Text style={[shared.error, a, { paddingHorizontal: 16 }]}>{err}</Text> : null}
      {loading ? <ActivityIndicator color={colors.primary} style={{ marginTop: 30 }} /> : (
        <FlatList
          data={shown}
          keyExtractor={(s) => String(s.id)}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} />}
          contentContainerStyle={{ padding: 16, gap: 12 }}
          ListFooterComponent={<Text style={[shared.small, { textAlign: 'center', marginTop: 8 }]}>Build 2026-10-26 • menu-fix-5</Text>}
          ListEmptyComponent={<Text style={[shared.muted, a]}>{t('noStories')}</Text>}
          renderItem={({ item }) => (
            <TouchableOpacity style={shared.card} onPress={() => ctx.openStory(item)}>
              <View style={[{ justifyContent: 'space-between' }, rowDir(rtl)]}>
                <View style={shared.tag}><Text style={shared.tagText}>{CATEGORIES.includes(item.category as any) ? t(item.category as any) : item.category}</Text></View>
                <Text style={shared.small}>{new Date(item.created_at).toLocaleDateString()}</Text>
              </View>
              <Text style={[shared.h3, a, { marginTop: 8 }]}>{item.title}</Text>
              {item.media_url && (item.media_type || '').startsWith('video') ? (
                <InlineVideo url={item.media_url} trimStart={item.trim_start} trimEnd={item.trim_end} />
              ) : item.media_url && (item.media_type || '').startsWith('image') ? (
                <Image source={{ uri: item.media_url }} style={{ width: '100%', aspectRatio: 4 / 5, maxHeight: 340, borderRadius: 10, marginTop: 8, backgroundColor: '#e2e8f0' }} resizeMode="cover" />
              ) : null}
              <Text style={[shared.muted, a]}>{item.content.length > 140 ? item.content.slice(0, 140) + '…' : item.content}</Text>
              <Text style={[shared.small, a, { marginTop: 6 }]}>{item.is_anonymous ? t('anonymous') : t('member')}</Text>
            </TouchableOpacity>
          )}
        />
      )}
    </View>
  );
}
