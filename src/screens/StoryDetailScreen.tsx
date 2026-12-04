import React, { useCallback, useEffect, useState } from 'react';
import { ActionSheetIOS, ActivityIndicator, Alert, Image, Platform, ScrollView, Share, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../supabase';
import type { AppCtx, FriendRequest, Profile, Story, StoryComment } from '../types';
import { ensureContributor, safeMediaURL, syncMyProfile } from '../utils';
import { isAnonUser } from '../types';
import { shared, align, rowDir, colors } from '../theme';
import type { DictKey } from '../i18n';
import StoryVideo from '../components/StoryVideo';
import { blockUser, findBlockedWord, hideStory, isBlockedUser, loadSafety } from '../safety';

// Facebook-style emoji reactions. "Happened to me" is the default:
// a tap on the reaction button toggles it; holding the button opens
// the emoji picker. One reaction per person per story.
const REACTIONS: { kind: string; emoji: string; label: DictKey }[] = [
  { kind: 'like', emoji: '👍', label: 'like' },
  { kind: 'love', emoji: '❤️', label: 'reactLove' },
  { kind: 'happened_to_me', emoji: '🤝', label: 'happenedShort' },
  { kind: 'support', emoji: '🫂', label: 'support' },
  { kind: 'wow', emoji: '😮', label: 'reactWow' },
  { kind: 'sad', emoji: '😢', label: 'reactSad' },
];

export default function StoryDetailScreen({ ctx, story: initial }: { ctx: AppCtx; story: Story }) {
  const { t, rtl, user } = ctx; const a = align(rtl);
  const [story, setStory] = useState<Story>(initial);
  const [comments, setComments] = useState<StoryComment[]>([]);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [status, setStatus] = useState('');
  const [statusErr, setStatusErr] = useState(false);
  const [busy, setBusy] = useState(false);
  const [editingStory, setEditingStory] = useState(false);
  const [editTitle, setEditTitle] = useState(story.title);
  const [editBody, setEditBody] = useState(story.content);
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editCommentText, setEditCommentText] = useState('');
  // Social features (friends / sharing / "Happened to me") — all fail
  // quietly until add-social-features.sql has been run in Supabase.
  const [socialOk, setSocialOk] = useState(false);
  const [reactionCounts, setReactionCounts] = useState<Record<string, number>>({});
  const [myKind, setMyKind] = useState<string | null>(null);
  const [reactionBusy, setReactionBusy] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const reactionTotal = Object.values(reactionCounts).reduce((s, n) => s + n, 0);
  const [author, setAuthor] = useState<Profile | null>(null);
  const [authorRel, setAuthorRel] = useState<FriendRequest | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [myFriends, setMyFriends] = useState<Profile[]>([]);
  const [shareTarget, setShareTarget] = useState<string | null>(null);
  const [shareNote, setShareNote] = useState('');
  const [shareStatus, setShareStatus] = useState(''); const [shareErr, setShareErr] = useState(false);
  const [commentsExpanded, setCommentsExpanded] = useState(false);
  const storyUrl = `https://abboudcode.github.io/-harmonycommunity/story.html?id=${story.id}`;
  const isRealUser = !!user && !(user as any).is_anonymous;

  const loadSocial = useCallback(async () => {
    const rc = await supabase.from('story_reactions').select('kind, user_id')
      .eq('story_id', story.id);
    if (rc.error) { setSocialOk(false); return; }
    setSocialOk(true);
    const rrows = Array.isArray(rc.data) ? rc.data : [];
    const counts: Record<string, number> = {};
    rrows.forEach((r: any) => { counts[r.kind] = (counts[r.kind] || 0) + 1; });
    setReactionCounts(counts);
    if (user) {
      const mine = rrows.find((r: any) => r.user_id === user.id);
      setMyKind(mine ? String(mine.kind) : null);
    }
    if (story.user_id && !story.is_anonymous && story.user_id !== user?.id) {
      const prof = await supabase.from('profiles').select('id, display_name, created_at').eq('id', story.user_id).limit(1);
      if (Array.isArray(prof.data) && prof.data.length) setAuthor(prof.data[0] as Profile);
      if (user) {
        const rel = await supabase.from('friend_requests').select('*')
          .or(`and(requester_id.eq.${user.id},addressee_id.eq.${story.user_id}),and(requester_id.eq.${story.user_id},addressee_id.eq.${user.id})`)
          .limit(1);
        if (Array.isArray(rel.data) && rel.data.length) setAuthorRel(rel.data[0] as FriendRequest);
      }
    }
  }, [story.id, story.user_id, story.is_anonymous, user]);

  useEffect(() => { loadSocial(); /* eslint-disable-next-line */ }, [story.id]);

  // Video cut: fetch trim_start / trim_end for this story on its own.
  // Fails quietly until add-story-trim.sql has been run, and covers entry
  // points (My stories, Shared with me) whose list queries don't carry
  // the trim columns yet.
  useEffect(() => {
    (async () => {
      try {
        const { data, error } = await supabase.from('stories')
          .select('trim_start, trim_end').eq('id', story.id).limit(1);
        if (!error && Array.isArray(data) && data.length) {
          const tr: any = data[0];
          setStory((prev) => (String(prev.id) === String(story.id)
            ? { ...prev, trim_start: tr.trim_start ?? null, trim_end: tr.trim_end ?? null }
            : prev));
        }
      } catch {}
    })();
  }, [story.id]);

  const setReaction = async (kind: string) => {
    if (!isRealUser) { setStatus(t('signInToReact')); setStatusErr(true); return; }
    if (!user || reactionBusy) return;
    setReactionBusy(true); setPickerOpen(false);
    try {
      if (myKind === kind) {
        const { error } = await supabase.from('story_reactions').delete()
          .eq('story_id', story.id).eq('user_id', user.id);
        if (error) throw error;
        setMyKind(null);
        setReactionCounts((prev) => ({ ...prev, [kind]: Math.max(0, (prev[kind] || 1) - 1) }));
      } else if (myKind) {
        const old = myKind;
        const { error } = await supabase.from('story_reactions').update({ kind })
          .eq('story_id', story.id).eq('user_id', user.id);
        if (error) throw error;
        setMyKind(kind);
        setReactionCounts((prev) => ({ ...prev, [old]: Math.max(0, (prev[old] || 1) - 1), [kind]: (prev[kind] || 0) + 1 }));
      } else {
        const { error } = await supabase.from('story_reactions').insert(
          { story_id: story.id, user_id: user.id, kind });
        if (error) throw error;
        setMyKind(kind);
        setReactionCounts((prev) => ({ ...prev, [kind]: (prev[kind] || 0) + 1 }));
      }
    } catch (e: any) { setStatus(t('reactFailed')); setStatusErr(true); }
    finally { setReactionBusy(false); }
  };

  // Tap: remove my reaction if I have one, otherwise set the default.
  const onReactionButton = () => { if (myKind) setReaction(myKind); else setReaction('happened_to_me'); };

  const shareOutside = async () => {
    try { await Share.share({ title: story.title, message: `${story.title}\n${storyUrl}`, url: storyUrl }); } catch { /* user closed the sheet */ }
  };

  // The Share action opens a small menu: share outside Harmony, or send
  // the story to a friend inside Harmony (the friend panel below).
  const openShareMenu = () => {
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        { options: [t('cancel'), t('shareOutsideOpt'), t('shareWithFriend')], cancelButtonIndex: 0 },
        (idx) => {
          if (idx === 1) shareOutside();
          else if (idx === 2) openSharePanel();
        },
      );
    } else {
      Alert.alert(story.title, undefined, [
        { text: t('shareOutsideOpt'), onPress: shareOutside },
        { text: t('shareWithFriend'), onPress: () => { openSharePanel(); } },
        { text: t('cancel'), style: 'cancel' },
      ]);
    }
  };

  const openSharePanel = async () => {
    if (!isRealUser || !user) { setShareStatus(t('signInToShareFriend')); setShareErr(true); setShareOpen(true); return; }
    setShareOpen(!shareOpen); setShareStatus(''); setShareErr(false);
    if (!shareOpen) {
      const { data } = await supabase.from('friend_requests').select('*')
        .eq('status', 'accepted').or(`requester_id.eq.${user.id},addressee_id.eq.${user.id}`);
      const rows = (Array.isArray(data) ? data : []) as FriendRequest[];
      const ids = rows.map((r) => (r.requester_id === user.id ? r.addressee_id : r.requester_id));
      if (ids.length) {
        const profs = await supabase.from('profiles').select('id, display_name, created_at').in('id', ids);
        if (Array.isArray(profs.data)) setMyFriends(profs.data as Profile[]);
      } else setMyFriends([]);
    }
  };

  const sendToFriend = async () => {
    if (!user) return;
    if (!shareTarget) { setShareStatus(t('pickFriend')); setShareErr(true); return; }
    const { error } = await supabase.from('story_shares').insert({
      story_id: story.id, from_user_id: user.id, to_user_id: shareTarget,
      message: shareNote.trim() ? shareNote.trim().slice(0, 300) : null,
    });
    if (error) { setShareStatus(String(error.message || error)); setShareErr(true); return; }
    setShareStatus(t('storySentOk')); setShareErr(false); setShareNote(''); setShareTarget(null);
  };

  // Report a story or a comment (store requirement for user content).
  // Rows land in content_reports (add-reports-and-account-deletion.sql);
  // the owner reviews them in the Supabase dashboard. Until that SQL runs,
  // this fails with a friendly message.
  const reportContent = async (target: { storyId?: string | number; commentId?: string | number }) => {
    if (!isRealUser || !user) { setStatus(t('signInToReport')); setStatusErr(true); return; }
    try {
      const { error } = await supabase.from('content_reports').insert({
        reporter_id: user.id,
        story_id: target.storyId != null ? Number(target.storyId) : null,
        comment_id: target.commentId != null ? Number(target.commentId) : null,
        reason: 'Reported in Harmony app',
      });
      if (error) throw error;
      setStatus(t('reportSent')); setStatusErr(false);
    } catch { setStatus(t('reportFailed')); setStatusErr(true); }
  };

  const confirmReport = (target: { storyId?: string | number; commentId?: string | number }) => {
    Alert.alert(t('report'), t('reportConfirmMsg'), [
      { text: t('cancel'), style: 'cancel' },
      { text: t('report'), style: 'destructive', onPress: () => { void reportContent(target); } },
    ]);
  };

  // Guideline 1.2: hide a post (it leaves this member's feed immediately
  // and stays hidden) and block a member (all of their stories and
  // comments disappear for this member). Both work on-device right away
  // and sync to Supabase when signed in.
  const [safetyTick, setSafetyTick] = useState(0);
  useEffect(() => { loadSafety(user?.id ?? null).then(() => setSafetyTick((v) => v + 1)).catch(() => {}); }, [user]);

  const doHideStory = async () => {
    await hideStory(user?.id ?? null, story.id);
    setStatus(t('postHiddenOk')); setStatusErr(false);
    ctx.clearStory(); ctx.go('stories');
  };

  const doBlockUser = async (targetId: string) => {
    if (!isRealUser || !user) { setStatus(t('signInToReport')); setStatusErr(true); return; }
    await blockUser(user.id, targetId);
    setStatus(t('userBlockedOk')); setStatusErr(false);
    setSafetyTick((v) => v + 1);
    ctx.clearStory(); ctx.go('stories');
  };

  const confirmBlock = (targetId: string) => {
    Alert.alert(t('blockUser'), t('blockConfirmMsg'), [
      { text: t('cancel'), style: 'cancel' },
      { text: t('blockUser'), style: 'destructive', onPress: () => { void doBlockUser(targetId); } },
    ]);
  };

  // Non-owner story menu: Report / Hide this post / Block this member.
  const openViewerMenu = () => {
    const authorId = story.user_id && story.user_id !== user?.id ? String(story.user_id) : null;
    if (Platform.OS === 'ios') {
      const options = [t('cancel'), t('report'), t('hidePost')];
      if (authorId) options.push(t('blockUser'));
      ActionSheetIOS.showActionSheetWithOptions(
        { options, destructiveButtonIndex: 1, cancelButtonIndex: 0 },
        (idx) => {
          if (idx === 1) confirmReport({ storyId: story.id });
          else if (idx === 2) { void doHideStory(); }
          else if (idx === 3 && authorId) confirmBlock(authorId);
        },
      );
    } else {
      const buttons: any[] = [
        { text: t('report'), onPress: () => confirmReport({ storyId: story.id }) },
        { text: t('hidePost'), onPress: () => { void doHideStory(); } },
      ];
      if (authorId) buttons.push({ text: t('blockUser'), style: 'destructive', onPress: () => confirmBlock(authorId) });
      buttons.push({ text: t('cancel'), style: 'cancel' });
      Alert.alert(story.title, undefined, buttons);
    }
  };

  const addAuthorAsFriend = async () => {
    if (!user || !author) return;
    await syncMyProfile(user);
    const { data, error } = await supabase.from('friend_requests')
      .insert({ requester_id: user.id, addressee_id: author.id, status: 'pending' }).select().single();
    if (error) { setStatus(String(error.message || error)); setStatusErr(true); return; }
    setAuthorRel(data as FriendRequest); setStatus(t('friendRequestSentOk')); setStatusErr(false);
  };

  const loadComments = useCallback(async (reset: boolean) => {
    const offset = reset ? 0 : page * 30;
    const { data, error } = await supabase.from('story_comments').select('*')
      .eq('story_id', story.id).order('created_at', { ascending: false }).order('id', { ascending: false })
      .range(offset, offset + 29);
    if (error) { setStatus(t('commentsUnavailable')); setStatusErr(true); return; }
    const rows: StoryComment[] = Array.isArray(data) ? data : [];
    setComments((prev) => {
      const map = new Map((reset ? [] : prev).map((r) => [String(r.id), r]));
      rows.forEach((r) => map.set(String(r.id), r));
      return [...map.values()];
    });
    setPage(reset ? 1 : page + 1);
    setHasMore(rows.length === 30);
  }, [page, story.id, t]);

  useEffect(() => { loadComments(true); /* eslint-disable-next-line */ }, [story.id]);

  const postComment = async () => {
    const body = commentText.trim();
    if (!body) { setStatus(t('writeComment')); setStatusErr(true); return; }
    if (findBlockedWord(body)) { setStatus(t('contentBlocked')); setStatusErr(true); return; }
    if (busy) return; setBusy(true);
    try {
      const contributor = await ensureContributor();
      const { error } = await supabase.from('story_comments').insert({
        story_id: story.id, body, user_id: contributor.id,
        is_anonymous: isAnonUser(contributor),
        author_name: (contributor as any).is_anonymous ? 'Anonymous' : (contributor.user_metadata?.display_name || 'Member'),
      }).select().single();
      if (error) throw error;
      setCommentText(''); setStatus(t('commentPosted')); setStatusErr(false);
      setPage(0); await loadComments(true);
    } catch (e: any) { setStatus(e.message === 'GUEST_UNAVAILABLE' ? t('guestUnavailable') : String(e.message || e)); setStatusErr(true); }
    finally { setBusy(false); }
  };

  const saveStoryEdit = async () => {
    if (!user) return;
    if (findBlockedWord(editTitle) || findBlockedWord(editBody)) { setStatus(t('contentBlocked')); setStatusErr(true); return; }
    try {
      const { data, error } = await supabase.from('stories').update({ title: editTitle.trim(), content: editBody.trim() }).eq('id', story.id).eq('user_id', user.id).select().single();
      if (error) throw error;
      setStory(data as Story); setEditingStory(false); setStatus(t('storySaved')); setStatusErr(false);
    } catch (e: any) { setStatus(String(e.message || e)); setStatusErr(true); }
  };

  const deleteStory = () => {
    if (!user) return;
    Alert.alert(t('deleteMyStory'), t('confirmDeleteStory'), [
      { text: t('cancel'), style: 'cancel' },
      { text: t('delete'), style: 'destructive', onPress: async () => {
        const { data, error } = await supabase.from('stories').delete().eq('id', story.id).eq('user_id', user.id).select('id');
        if (error || !data?.length) { setStatus(String(error?.message || 'Error')); return; }
        ctx.clearStory(); ctx.go('stories');
      } },
    ]);
  };

  const startEditStory = () => { setEditTitle(story.title); setEditBody(story.content); setEditingStory(true); };

  const openStoryMenu = () => {
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        {
          options: [t('cancel'), t('editMyStory'), t('deleteMyStory')],
          destructiveButtonIndex: 2,
          cancelButtonIndex: 0,
        },
        (idx) => {
          if (idx === 1) startEditStory();
          else if (idx === 2) deleteStory();
        },
      );
    } else {
      Alert.alert(story.title, undefined, [
        { text: t('editMyStory'), onPress: startEditStory },
        { text: t('deleteMyStory'), style: 'destructive', onPress: deleteStory },
        { text: t('cancel'), style: 'cancel' },
      ]);
    }
  };

  const mediaUrl = safeMediaURL(story.media_url);
  const isOwner = !!user && !!story.user_id && user.id === story.user_id;
  // Comments from blocked members are not shown (safetyTick re-renders
  // this screen right after a block lands).
  const visibleComments = comments.filter((c) => !isBlockedUser(c.user_id));
  void safetyTick;

  return (
    <ScrollView style={shared.screen} contentContainerStyle={shared.content}>
      <TouchableOpacity onPress={() => { ctx.clearStory(); ctx.go('stories'); }}><Text style={{ color: colors.primary, fontWeight: '600' }}>{t('backToStories')}</Text></TouchableOpacity>
      <View style={shared.card}>
        <View style={[{ alignItems: 'center', justifyContent: 'space-between', gap: 8 }, rowDir(rtl)]}>
          <View style={shared.tag}><Text style={shared.tagText}>{story.category}</Text></View>
          {isOwner ? (
            <TouchableOpacity
              onPress={openStoryMenu}
              hitSlop={8}
              accessibilityLabel={t('editMyStory')}
              style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: colors.soft, borderWidth: 1, borderColor: '#c7d2fe', alignItems: 'center', justifyContent: 'center' }}
            >
              <Ionicons name="ellipsis-horizontal" size={19} color={colors.text} />
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              onPress={openViewerMenu}
              hitSlop={8}
              accessibilityLabel={t('report')}
              style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: colors.soft, borderWidth: 1, borderColor: '#c7d2fe', alignItems: 'center', justifyContent: 'center' }}
            >
              <Ionicons name="ellipsis-horizontal" size={19} color={colors.text} />
            </TouchableOpacity>
          )}
        </View>
        <Text style={[shared.h1, a, { marginTop: 8, fontSize: 22 }]}>{story.title}</Text>
        <Text style={[shared.small, a]}>{new Date(story.created_at).toLocaleString()} • {story.is_anonymous ? t('anonymous') : t('member')}</Text>
        {mediaUrl && (story.media_type || '').startsWith('image') ? <Image source={{ uri: mediaUrl }} style={{ width: '100%', height: 260, borderRadius: 12, marginTop: 12 }} resizeMode="cover" /> : null}
        {mediaUrl && (story.media_type || '').startsWith('video') ? <View style={{ marginTop: 12 }}><StoryVideo uri={mediaUrl} trimStart={story.trim_start} trimEnd={story.trim_end} /></View> : null}
        <Text style={[shared.body, a, { marginTop: 12 }]}>{story.content}</Text>
        {isOwner && editingStory ? (
          <View style={{ gap: 10, marginTop: 14, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 14 }}>
            <TextInput style={[shared.input, a]} value={editTitle} onChangeText={setEditTitle} maxLength={160} accessibilityLabel={t('storyTitleLabel')} />
            <TextInput style={[shared.input, a, { minHeight: 120 }]} value={editBody} onChangeText={setEditBody} maxLength={10000} multiline accessibilityLabel={t('storyTextLabel')} />
            <TouchableOpacity style={shared.btnPrimary} onPress={saveStoryEdit}><Text style={shared.btnPrimaryText}>{t('saveStory')}</Text></TouchableOpacity>
            <TouchableOpacity style={shared.btnSecondary} onPress={() => setEditingStory(false)}><Text style={shared.btnSecondaryText}>{t('cancel')}</Text></TouchableOpacity>
          </View>
        ) : null}
        {socialOk ? (
          <View style={{ marginTop: 14, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 6 }}>
          {author ? (
            <View style={[{ alignItems: 'center', gap: 8, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: colors.border }, rowDir(rtl)]}>
              <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: colors.soft, borderWidth: 1, borderColor: '#c7d2fe', alignItems: 'center', justifyContent: 'center' }}>
                <Text allowFontScaling={false} style={{ color: colors.primaryGrad, fontWeight: '700', fontSize: 13 }}>{(author.display_name || '?').trim().charAt(0).toUpperCase() || '?'}</Text>
              </View>
              <Text allowFontScaling={false} style={{ flex: 1, fontWeight: '600', fontSize: 13, color: colors.text }} numberOfLines={1}>{t('byAuthor')}{author.display_name}</Text>
              {isRealUser ? (
                authorRel?.status === 'accepted' ? <Text allowFontScaling={false} style={{ color: colors.accent, fontWeight: '700', fontSize: 12 }}>{t('friendLabel')}</Text>
                : authorRel?.status === 'pending' ? <Text allowFontScaling={false} style={{ color: colors.muted, fontWeight: '600', fontSize: 12 }}>{t('requestSentLabel')}</Text>
                : <TouchableOpacity style={{ paddingVertical: 5, paddingHorizontal: 10, borderRadius: 999, backgroundColor: colors.soft, borderWidth: 1, borderColor: '#c7d2fe' }} onPress={addAuthorAsFriend}><Text allowFontScaling={false} style={{ color: colors.primaryGrad, fontWeight: '600', fontSize: 12 }}>{t('addFriend')}</Text></TouchableOpacity>
              ) : null}
            </View>
          ) : null}

          {reactionTotal > 0 ? (
            <View style={[{ alignItems: 'center', gap: 5, paddingTop: 4 }, rowDir(rtl)]}>
              <Text allowFontScaling={false} style={{ fontSize: 13 }}>
                {REACTIONS.filter((r) => (reactionCounts[r.kind] || 0) > 0)
                  .sort((x, y) => (reactionCounts[y.kind] || 0) - (reactionCounts[x.kind] || 0))
                  .slice(0, 3).map((r) => r.emoji).join('')}
              </Text>
              <Text allowFontScaling={false} style={{ fontSize: 12, fontWeight: '600', color: colors.muted }}>{reactionTotal}</Text>
            </View>
          ) : null}

          {pickerOpen ? (
            <View style={[{ alignSelf: rtl ? 'flex-end' : 'flex-start', alignItems: 'center', gap: 2, backgroundColor: '#fff', borderWidth: 1, borderColor: colors.border, borderRadius: 999, paddingVertical: 6, paddingHorizontal: 8, marginTop: 6, shadowColor: '#0f172a', shadowOpacity: 0.18, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 4 }, rowDir(rtl)]}>
              {REACTIONS.map((r) => (
                <TouchableOpacity key={r.kind} onPress={() => setReaction(r.kind)} accessibilityLabel={t(r.label)}
                  style={{ padding: 5, borderRadius: 999, backgroundColor: myKind === r.kind ? colors.soft : 'transparent' }}>
                  <Text allowFontScaling={false} style={{ fontSize: 25 }}>{r.emoji}</Text>
                </TouchableOpacity>
              ))}
            </View>
          ) : null}

          {/* Facebook-style action row: plain gray outline icon BESIDE
              its label, all on one line, no boxes or dividers. Only the
              active reaction turns indigo. Fixed label size so the
              phone's text-size setting cannot inflate it. */}
          <View style={[{ justifyContent: 'space-around' }, rowDir(rtl)]}>
            <TouchableOpacity disabled={reactionBusy} onPress={onReactionButton}
              onLongPress={() => { if (isRealUser) setPickerOpen(!pickerOpen); else { setStatus(t('signInToReact')); setStatusErr(true); } }}
              delayLongPress={300}
              style={[{ flex: 1.35, alignItems: 'center', justifyContent: 'center', gap: 5, paddingVertical: 8 }, rowDir(rtl)]} accessibilityLabel={t('happenedToMe')}>
              {myKind
                ? <Text allowFontScaling={false} style={{ fontSize: 16 }}>{REACTIONS.find((r) => r.kind === myKind)?.emoji || '🤝'}</Text>
                : <Ionicons name="thumbs-up-outline" size={19} color={colors.muted} />}
              <Text allowFontScaling={false} adjustsFontSizeToFit minimumFontScale={0.75} numberOfLines={1} style={{ fontSize: 12.5, fontWeight: '600', color: myKind ? colors.primaryGrad : colors.muted }}>
                {myKind ? t((REACTIONS.find((r) => r.kind === myKind)?.label || 'happenedShort') as DictKey) : t('happenedShort')}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setCommentsExpanded((v) => !v)} style={[{ flex: 1.05, alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 8 }, rowDir(rtl)]} accessibilityLabel={t('commentAction')}>
              <Ionicons name="chatbubble-outline" size={19} color={colors.muted} />
              <Text allowFontScaling={false} adjustsFontSizeToFit minimumFontScale={0.8} numberOfLines={1} style={{ fontSize: 13, fontWeight: '600', color: colors.muted }}>{t('commentAction')}{visibleComments.length > 0 ? ` ${visibleComments.length}` : ''}</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={openShareMenu} style={[{ flex: 0.85, alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 8 }, rowDir(rtl)]} accessibilityLabel={t('shareStoryBtn')}>
              <Ionicons name="arrow-redo-outline" size={20} color={colors.muted} />
              <Text allowFontScaling={false} adjustsFontSizeToFit minimumFontScale={0.8} numberOfLines={1} style={{ fontSize: 13, fontWeight: '600', color: colors.muted }}>{t('shareShort')}</Text>
            </TouchableOpacity>
          </View>

          {shareOpen ? (
            <View style={{ marginTop: 4, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 12 }}>
              {!isRealUser ? (
                <Text style={[shared.muted, a]}>{t('signInToShareFriend')}</Text>
              ) : myFriends.length === 0 ? (
                <Text style={[shared.muted, a]}>{t('noFriendsToShare')}</Text>
              ) : (
                <View>
                  {myFriends.map((f) => (
                    <TouchableOpacity key={f.id} onPress={() => setShareTarget(f.id)}
                      style={[{ alignItems: 'center', gap: 10, paddingVertical: 8 }, rowDir(rtl)]}>
                      <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: colors.primary, alignItems: 'center', justifyContent: 'center' }}>
                        {shareTarget === f.id ? <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: colors.primary }} /> : null}
                      </View>
                      <Text style={{ flex: 1, fontSize: 15, color: colors.text }} numberOfLines={1}>{f.display_name}</Text>
                    </TouchableOpacity>
                  ))}
                  <TextInput style={[shared.input, a, { marginTop: 8 }]} value={shareNote} onChangeText={setShareNote} placeholder={t('sendToFriendNote')} maxLength={300} />
                  <TouchableOpacity style={{ backgroundColor: colors.primary, borderRadius: 999, paddingVertical: 9, paddingHorizontal: 18, alignItems: 'center', marginTop: 10, opacity: shareTarget ? 1 : 0.5 }} onPress={sendToFriend}>
                    <Text allowFontScaling={false} style={{ color: '#fff', fontWeight: '700', fontSize: 13 }}>{t('send')}</Text>
                  </TouchableOpacity>
                </View>
              )}
              {shareStatus ? <Text style={[shareErr ? shared.error : shared.ok, a, { marginTop: 8, fontSize: 13 }]}>{shareStatus}</Text> : null}
            </View>
          ) : null}
          </View>
        ) : null}
      </View>

      <View style={[shared.card, { paddingVertical: 12 }]}>
        <View style={[{ alignItems: 'center', justifyContent: 'space-between', gap: 8 }, rowDir(rtl)]}>
          <Text allowFontScaling={false} style={{ fontSize: 14, fontWeight: '700', color: colors.text, flex: 1 }}>{t('comments')}{visibleComments.length ? ` (${visibleComments.length})` : ''}</Text>
          {commentsExpanded ? (
            <View style={[{ gap: 16, alignItems: 'center' }, rowDir(rtl)]}>
              <TouchableOpacity onPress={() => loadComments(true)} hitSlop={8}>
                <Text allowFontScaling={false} style={{ color: colors.primary, fontWeight: '600', fontSize: 12 }}>{t('refreshShort')}</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setCommentsExpanded(false)} hitSlop={8}>
                <Text allowFontScaling={false} style={{ color: colors.muted, fontWeight: '600', fontSize: 12 }}>{t('showLess')}</Text>
              </TouchableOpacity>
            </View>
          ) : null}
        </View>
        {status ? <Text style={[statusErr ? shared.error : shared.ok, a, { marginTop: 6, fontSize: 13 }]}>{status}</Text> : null}

        {commentsExpanded ? (
          <View>
            <Text style={[shared.small, a, { marginTop: 2 }]}>{t('commentsHint')}</Text>
            <View style={[{ gap: 8, marginTop: 12, alignItems: 'flex-end' }, rowDir(rtl)]}>
              <TextInput
                style={[shared.input, a, { flex: 1, minHeight: 44, maxHeight: 110, borderRadius: 22, paddingHorizontal: 14 }]}
                value={commentText} onChangeText={setCommentText} maxLength={4000} multiline placeholder={t('yourComment')}
              />
              <TouchableOpacity
                style={{ backgroundColor: colors.primary, borderRadius: 999, paddingVertical: 10, paddingHorizontal: 18, opacity: busy || !commentText.trim() ? 0.5 : 1 }}
                disabled={busy || !commentText.trim()} onPress={postComment}
              >
                <Text allowFontScaling={false} style={{ color: '#fff', fontWeight: '700', fontSize: 13 }}>{t('postShort')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : null}

        {visibleComments.length === 0 ? (
          <Text style={[shared.muted, a, { marginTop: 10 }]}>{t('noComments')}</Text>
        ) : (commentsExpanded ? visibleComments : visibleComments.slice(0, 1)).map((c, idx) => {
          const name = c.is_anonymous ? t('anonymous') : (c.author_name || t('member'));
          const d = new Date(c.created_at);
          const when = `${d.toLocaleDateString()} · ${d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
          const own = !!user && user.id === c.user_id;
          return (
            <View key={String(c.id)} style={[{ gap: 10, paddingTop: 14, marginTop: 14, borderTopWidth: 1, borderTopColor: colors.border }, rowDir(rtl)]}>
              <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: colors.soft, borderWidth: 1, borderColor: '#c7d2fe', alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: colors.primaryGrad, fontWeight: '700', fontSize: 15 }}>{name.trim().charAt(0).toUpperCase() || '?'}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <View style={[{ alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }, rowDir(rtl)]}>
                  <Text style={{ fontWeight: '700', fontSize: 14, color: colors.text }}>{name}</Text>
                  <Text style={shared.small}>{when}</Text>
                </View>
                <Text style={[shared.body, a, { fontSize: 14, lineHeight: 20, marginTop: 2 }]}>{c.body}</Text>
                {!own ? (
                  <View style={[{ marginTop: 6, gap: 16 }, rowDir(rtl)]}>
                    <TouchableOpacity onPress={() => confirmReport({ commentId: c.id, storyId: story.id })}><Text style={{ color: colors.muted, fontWeight: '600', fontSize: 13 }}>{t('report')}</Text></TouchableOpacity>
                    {c.user_id ? (
                      <TouchableOpacity onPress={() => confirmBlock(String(c.user_id))}><Text style={{ color: colors.muted, fontWeight: '600', fontSize: 13 }}>{t('blockUser')}</Text></TouchableOpacity>
                    ) : null}
                  </View>
                ) : null}
                {own ? (
                  editingCommentId === String(c.id) ? (
                    <View style={{ gap: 8, marginTop: 8 }}>
                      <TextInput style={[shared.input, a, { minHeight: 60 }]} value={editCommentText} onChangeText={setEditCommentText} maxLength={4000} multiline />
                      <View style={[{ gap: 16 }, rowDir(rtl)]}>
                        <TouchableOpacity onPress={async () => {
                          const { data, error } = await supabase.from('story_comments').update({ body: editCommentText.trim() }).eq('id', c.id).eq('user_id', user.id).select().single();
                          if (!error && data) { setComments((prev) => prev.map((x) => (String(x.id) === String(c.id) ? (data as StoryComment) : x))); setEditingCommentId(null); setStatus(t('commentSaved')); setStatusErr(false); }
                        }}><Text style={{ color: colors.primary, fontWeight: '700', fontSize: 13 }}>{t('save')}</Text></TouchableOpacity>
                        <TouchableOpacity onPress={() => setEditingCommentId(null)}><Text style={{ color: colors.muted, fontWeight: '600', fontSize: 13 }}>{t('cancel')}</Text></TouchableOpacity>
                      </View>
                    </View>
                  ) : (
                    <View style={[{ gap: 16, marginTop: 6 }, rowDir(rtl)]}>
                      <TouchableOpacity onPress={() => { setEditingCommentId(String(c.id)); setEditCommentText(c.body); }}><Text style={{ color: colors.primary, fontWeight: '600', fontSize: 13 }}>{t('edit')}</Text></TouchableOpacity>
                      <TouchableOpacity onPress={() => Alert.alert(t('delete'), t('confirmDeleteComment'), [
                        { text: t('cancel'), style: 'cancel' },
                        { text: t('delete'), style: 'destructive', onPress: async () => {
                          const { data, error } = await supabase.from('story_comments').delete().eq('id', c.id).eq('user_id', user.id).select('id');
                          if (!error && data?.length) { setComments((prev) => prev.filter((x) => String(x.id) !== String(c.id))); setStatus(t('commentDeleted')); setStatusErr(false); }
                        } },
                      ])}><Text style={{ color: colors.danger, fontWeight: '600', fontSize: 13 }}>{t('delete')}</Text></TouchableOpacity>
                    </View>
                  )
                ) : null}
              </View>
            </View>
          );
        })}
        {!commentsExpanded && (visibleComments.length > 1 || hasMore) ? (
          <TouchableOpacity style={{ marginTop: 12 }} onPress={() => setCommentsExpanded(true)}>
            <Text allowFontScaling={false} style={{ color: colors.primary, fontWeight: '600', fontSize: 12 }}>{t('viewAllComments')}{visibleComments.length ? ` (${visibleComments.length})` : ''}</Text>
          </TouchableOpacity>
        ) : null}
        {hasMore && commentsExpanded ? (
          <TouchableOpacity style={{ marginTop: 14, alignItems: 'center' }} onPress={() => loadComments(false)}>
            <Text style={{ color: colors.primary, fontWeight: '600', fontSize: 13 }}>{t('loadMore')}</Text>
          </TouchableOpacity>
        ) : null}
        {busy ? <ActivityIndicator color={colors.primary} style={{ marginTop: 8 }} /> : null}
      </View>
    </ScrollView>
  );
}
