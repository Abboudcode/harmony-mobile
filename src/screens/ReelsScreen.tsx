import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Text, TouchableOpacity, TouchableWithoutFeedback, View } from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';
import { Ionicons } from '@expo/vector-icons';
import type { AppCtx, Story } from '../types';
import { CATEGORIES } from '../i18n';
import { fetchStories } from './StoriesScreen';
import { supabase } from '../supabase';
import { shared, align, colors } from '../theme';
import { useTrimPlayback, validTrim } from '../trim';

// Same 6 emoji reactions as the story page: a tap toggles
// "Happened to me"; holding the button opens the emoji picker.
const REACTIONS: { kind: string; emoji: string }[] = [
  { kind: 'like', emoji: '👍' },
  { kind: 'love', emoji: '❤️' },
  { kind: 'happened_to_me', emoji: '🤝' },
  { kind: 'support', emoji: '🫂' },
  { kind: 'wow', emoji: '😮' },
  { kind: 'sad', emoji: '😢' },
];
const emojiOf = (kind: string | null) => REACTIONS.find((r) => r.kind === kind)?.emoji || '🤝';

export type ReelSocial = { total: number; byKind: Record<string, number>; mine: string | null; comments: number; views: number };
const emptySocial = (): ReelSocial => ({ total: 0, byKind: {}, mine: null, comments: 0, views: 0 });

function railCount(n: number): string {
  return n >= 1000 ? (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k' : String(n);
}

function ReelItem({ story, active, height, ctx, social, onReact, onView }: {
  story: Story; active: boolean; height: number; ctx: AppCtx;
  social: ReelSocial; onReact: (kind: string | null) => void; onView: () => void;
}) {
  const { t, rtl, user } = ctx; const a = align(rtl);
  const [pausedByTap, setPausedByTap] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [note, setNote] = useState('');
  const player = useVideoPlayer(story.media_url || '', (p) => { p.loop = true; });
  // Video cut: a trimmed reel starts at trim_start and loops inside the cut.
  const trim = validTrim(story.trim_start, story.trim_end);
  useTrimPlayback(player, trim, 'loop');
  // "Real user" = signed in with a real account. Do NOT use isAnonUser
  // here: it also returns true for the Always-Anonymous DISPLAY setting,
  // which would wrongly block signed-in members (same check as the
  // story page, which works).
  const isRealUser = !!user && !(user as any).is_anonymous;

  useEffect(() => {
    if (active && !pausedByTap) {
      try {
        if (trim) {
          const ct = player.currentTime;
          if (!Number.isFinite(ct) || ct < trim.start || ct >= trim.end) player.currentTime = trim.start;
        }
        player.play();
      } catch {}
    }
    else { try { player.pause(); } catch {} }
  }, [active, pausedByTap, player]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (!active) { setPausedByTap(false); setPickerOpen(false); } }, [active]);
  useEffect(() => { if (active) onView(); }, [active, onView]);
  useEffect(() => {
    if (!note) return;
    const id = setTimeout(() => setNote(''), 2600);
    return () => clearTimeout(id);
  }, [note]);

  const paused = !active || pausedByTap;
  const topKinds = Object.entries(social.byKind).filter(([, n]) => n > 0).sort((x, y) => y[1] - x[1]).slice(0, 3);

  const reactPress = () => {
    if (!isRealUser) { setNote(t('signInToReact')); return; }
    onReact(social.mine ? null : 'happened_to_me');
  };
  const reactLongPress = () => {
    if (!isRealUser) { setNote(t('signInToReact')); return; }
    setPickerOpen((v) => !v);
  };
  const pick = (kind: string) => { setPickerOpen(false); onReact(social.mine === kind ? null : kind); };

  const circle = { width: 46, height: 46, borderRadius: 999, backgroundColor: 'rgba(0,0,0,0.45)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.28)', alignItems: 'center', justifyContent: 'center' } as const;
  const countStyle = { color: '#fff', fontSize: 12, fontWeight: '700', marginTop: 4, textAlign: 'center' } as const;

  return (
    <View style={{ height, backgroundColor: '#000' }}>
      <TouchableWithoutFeedback onPress={() => setPausedByTap((v) => !v)}>
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
          <VideoView player={player} style={{ width: '100%', height: '100%' }} nativeControls={false} contentFit="cover" />
        </View>
      </TouchableWithoutFeedback>
      {paused && active ? (
        <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ backgroundColor: 'rgba(0,0,0,0.45)', borderRadius: 999, padding: 18 }}>
            <Ionicons name="play" size={38} color="#fff" />
          </View>
        </View>
      ) : null}

      {/* Right-side action rail: reactions, comments, views — on the video. */}
      <View style={{ position: 'absolute', bottom: 168, alignItems: 'center', ...(rtl ? { left: 10 } : { right: 10 }) }}>
        <View style={{ alignItems: 'center' }}>
          {pickerOpen ? (
            <View style={{ position: 'absolute', top: 2, ...(rtl ? { left: 56 } : { right: 56 }), flexDirection: 'row', backgroundColor: 'rgba(17,24,39,0.92)', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 6, borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)' }}>
              {REACTIONS.map((r) => (
                <TouchableOpacity key={r.kind} onPress={() => pick(r.kind)} style={{ paddingHorizontal: 5, ...(social.mine === r.kind ? { backgroundColor: 'rgba(255,255,255,0.18)', borderRadius: 999 } : {}) }}>
                  <Text allowFontScaling={false} style={{ fontSize: 22 }}>{r.emoji}</Text>
                </TouchableOpacity>
              ))}
            </View>
          ) : null}
          <TouchableOpacity style={circle} onPress={reactPress} onLongPress={reactLongPress} delayLongPress={220}>
            {social.mine
              ? <Text allowFontScaling={false} style={{ fontSize: 21 }}>{emojiOf(social.mine)}</Text>
              : <Ionicons name="happy-outline" size={23} color="#fff" />}
          </TouchableOpacity>
          <Text allowFontScaling={false} style={countStyle}>{railCount(social.total)}</Text>
        </View>
        <View style={{ alignItems: 'center', marginTop: 14 }}>
          <TouchableOpacity style={circle} onPress={() => ctx.openStory(story)}>
            <Ionicons name="chatbubble-outline" size={22} color="#fff" />
          </TouchableOpacity>
          <Text allowFontScaling={false} style={countStyle}>{railCount(social.comments)}</Text>
        </View>
        <View style={{ alignItems: 'center', marginTop: 14 }}>
          <View style={circle} pointerEvents="none">
            <Ionicons name="eye-outline" size={22} color="#fff" />
          </View>
          <Text allowFontScaling={false} style={countStyle}>{railCount(social.views)}</Text>
        </View>
      </View>

      {note ? (
        <View pointerEvents="none" style={{ position: 'absolute', left: 24, right: 24, bottom: 150, alignItems: 'center' }}>
          <View style={{ backgroundColor: 'rgba(17,24,39,0.92)', borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 }}>
            <Text allowFontScaling={false} style={{ color: '#fff', fontSize: 13, fontWeight: '600' }}>{note}</Text>
          </View>
        </View>
      ) : null}

      <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: 16, paddingBottom: 22, backgroundColor: 'rgba(0,0,0,0.35)' }}>
        <View style={[shared.tag, { backgroundColor: colors.primary }]}>
          <Text style={[shared.tagText, { color: '#fff' }]}>{CATEGORIES.includes(story.category as any) ? t(story.category as any) : story.category}</Text>
        </View>
        <Text style={[{ color: '#fff', fontSize: 19, fontWeight: '700', marginTop: 8 }, a]} numberOfLines={2}>{story.title}</Text>
        <Text style={[{ color: '#e5e7eb', fontSize: 14, marginTop: 4 }, a]} numberOfLines={3}>{story.content}</Text>
        {topKinds.length ? (
          <Text allowFontScaling={false} style={{ color: '#e5e7eb', fontSize: 13, marginTop: 6 }}>
            {topKinds.map(([kind, n]) => `${emojiOf(kind)} ${n}`).join('  ·  ')}
          </Text>
        ) : null}
        <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10 }}>
          <Text style={{ color: '#cbd5f5', fontSize: 12 }}>{story.is_anonymous ? t('anonymous') : t('member')} · {new Date(story.created_at).toLocaleDateString()}</Text>
          <TouchableOpacity style={{ backgroundColor: colors.primary, borderRadius: 999, paddingVertical: 8, paddingHorizontal: 14 }} onPress={() => ctx.openStory(story)}>
            <Text style={{ color: '#fff', fontWeight: '700', fontSize: 13 }}>{t('openStory')}</Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}

export default function ReelsScreen({ ctx }: { ctx: AppCtx }) {
  const { t, rtl, user } = ctx; const a = align(rtl);
  const [reels, setReels] = useState<Story[]>([]);
  const [social, setSocial] = useState<Record<string, ReelSocial>>({});
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [pageH, setPageH] = useState(0);
  const [activeIdx, setActiveIdx] = useState(0);
  const viewedRef = useRef<Set<string>>(new Set());

  const load = useCallback(async () => {
    setErr('');
    try {
      const all = await fetchStories();
      const vids = all.filter((s) => !!s.media_url && (s.media_type || '').startsWith('video'));
      setReels(vids);
      // Social counts for the feed (reactions, comments, views) — each
      // query fails quietly so the feed still works before its SQL exists.
      const ids = vids.map((s) => s.id);
      if (ids.length) {
        const map: Record<string, ReelSocial> = {};
        ids.forEach((id) => { map[id] = emptySocial(); });
        try {
          const { data } = await supabase.from('story_reactions').select('story_id, user_id, kind').in('story_id', ids);
          (data || []).forEach((r: any) => {
            const m = map[String(r.story_id)]; if (!m) return;
            m.total += 1; m.byKind[r.kind] = (m.byKind[r.kind] || 0) + 1;
            if (user && r.user_id === user.id) m.mine = r.kind;
          });
        } catch {}
        try {
          const { data } = await supabase.from('story_comments').select('story_id').in('story_id', ids);
          (data || []).forEach((c: any) => { const m = map[String(c.story_id)]; if (m) m.comments += 1; });
        } catch {}
        try {
          const { data } = await supabase.from('story_views').select('story_id').in('story_id', ids);
          (data || []).forEach((v: any) => { const m = map[String(v.story_id)]; if (m) m.views += 1; });
        } catch {}
        setSocial(map);
      }
    } catch { setErr(t('loadError')); }
    finally { setLoading(false); }
  }, [t, user]);
  useEffect(() => { load(); }, [load]);

  const recordView = useCallback((story: Story) => {
    if (viewedRef.current.has(story.id)) return;
    viewedRef.current.add(story.id);
    setSocial((prev) => {
      const cur = prev[story.id] || emptySocial();
      return { ...prev, [story.id]: { ...cur, views: cur.views + 1 } };
    });
    (async () => { try { await supabase.from('story_views').insert({ story_id: story.id, viewer_id: user?.id ?? null }); } catch {} })();
  }, [user]);

  const applyReaction = useCallback(async (story: Story, kind: string | null) => {
    if (!user) return;
    const prev = social[story.id] || emptySocial();
    const adjust = (m: ReelSocial, from: string | null, to: string | null): ReelSocial => {
      const byKind = { ...m.byKind };
      let total = m.total;
      if (from) { byKind[from] = Math.max(0, (byKind[from] || 0) - 1); total -= 1; }
      if (to) { byKind[to] = (byKind[to] || 0) + 1; total += 1; }
      return { ...m, byKind, total, mine: to };
    };
    setSocial((p) => ({ ...p, [story.id]: adjust(p[story.id] || emptySocial(), prev.mine, kind) }));
    try {
      if (kind === null) {
        const { error } = await supabase.from('story_reactions').delete().eq('story_id', story.id).eq('user_id', user.id);
        if (error) throw error;
      } else if (prev.mine) {
        const { error } = await supabase.from('story_reactions').update({ kind }).eq('story_id', story.id).eq('user_id', user.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('story_reactions').insert({ story_id: story.id, user_id: user.id, kind });
        if (error) throw error;
      }
    } catch {
      setSocial((p) => ({ ...p, [story.id]: prev }));
    }
  }, [social, user]);

  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 60 }).current;
  const onViewableItemsChanged = useRef(({ viewableItems }: any) => {
    if (viewableItems && viewableItems.length) setActiveIdx(viewableItems[0].index ?? 0);
  }).current;

  if (loading) {
    return (<View style={[shared.screen, { alignItems: 'center', justifyContent: 'center' }]}><ActivityIndicator color={colors.primary} /></View>);
  }

  if (err || reels.length === 0) {
    return (
      <View style={[shared.screen, { padding: 16 }]}>
        <Text style={[shared.h1, a]}>{t('reelsTitle')}</Text>
        <Text style={[shared.muted, a]}>{t('reelsSub')}</Text>
        <View style={[shared.card, { marginTop: 16, alignItems: 'center', paddingVertical: 28 }]}>
          <Text style={{ fontSize: 40 }}>🎬</Text>
          <Text style={[shared.muted, a, { textAlign: 'center', marginTop: 10 }]}>{err || t('noReels')}</Text>
          <TouchableOpacity style={[shared.btnPrimary, { marginTop: 16 }]} onPress={() => ctx.go('share')}>
            <Text style={shared.btnPrimaryText}>{t('shareVideo')}</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: '#000' }} onLayout={(e) => setPageH(e.nativeEvent.layout.height)}>
      {pageH > 0 ? (
        <FlatList
          data={reels}
          keyExtractor={(s) => String(s.id)}
          pagingEnabled={false}
          snapToInterval={pageH}
          snapToAlignment="start"
          decelerationRate="fast"
          showsVerticalScrollIndicator={false}
          getItemLayout={(_, index) => ({ length: pageH, offset: pageH * index, index })}
          viewabilityConfig={viewabilityConfig}
          onViewableItemsChanged={onViewableItemsChanged}
          renderItem={({ item, index }) => (
            <ReelItem
              story={item}
              active={index === activeIdx}
              height={pageH}
              ctx={ctx}
              social={social[item.id] || emptySocial()}
              onReact={(kind) => applyReaction(item, kind)}
              onView={() => recordView(item)}
            />
          )}
        />
      ) : null}
    </View>
  );
}
