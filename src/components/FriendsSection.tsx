import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { supabase } from '../supabase';
import type { AppCtx, FriendRequest, Profile, Story, StoryShare } from '../types';
import { syncMyProfile } from '../utils';
import { shared, align, rowDir, colors } from '../theme';

// Friends UI for the Profile page: search people, send/accept/decline
// requests, my friends, and stories shared with me. Every query fails
// quietly (section shows a "being set up" note) until the owner runs
// add-social-features.sql in Supabase.
export default function FriendsSection({ ctx }: { ctx: AppCtx }) {
  const { t, rtl, user } = ctx; const a = align(rtl);
  const [available, setAvailable] = useState<boolean | null>(null);
  const [status, setStatus] = useState(''); const [statusErr, setStatusErr] = useState(false);
  const [requests, setRequests] = useState<FriendRequest[]>([]);
  const [profiles, setProfiles] = useState<Record<string, Profile>>({});
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Profile[] | null>(null);
  const [shares, setShares] = useState<StoryShare[]>([]);
  const [shareStories, setShareStories] = useState<Record<string, Story>>({});
  const [busy, setBusy] = useState(false);

  const say = (m: string, err = false) => { setStatus(m); setStatusErr(err); };

  const loadProfiles = useCallback(async (ids: string[]) => {
    const missing = [...new Set(ids)].filter((id) => id && !profiles[id]);
    if (!missing.length) return;
    const { data } = await supabase.from('profiles').select('id, display_name, created_at').in('id', missing);
    if (Array.isArray(data) && data.length) {
      setProfiles((prev) => { const next = { ...prev }; (data as Profile[]).forEach((p) => { next[p.id] = p; }); return next; });
    }
  }, [profiles]);

  const load = useCallback(async () => {
    if (!user) return;
    await syncMyProfile(user);
    const { data, error } = await supabase.from('friend_requests').select('*')
      .or(`requester_id.eq.${user.id},addressee_id.eq.${user.id}`)
      .order('created_at', { ascending: false }).limit(100);
    if (error) { setAvailable(false); return; }
    setAvailable(true);
    const rows = (Array.isArray(data) ? data : []) as FriendRequest[];
    setRequests(rows);
    await loadProfiles(rows.map((r) => (r.requester_id === user.id ? r.addressee_id : r.requester_id)));

    const sh = await supabase.from('story_shares').select('*')
      .eq('to_user_id', user.id).order('created_at', { ascending: false }).limit(30);
    if (!sh.error && Array.isArray(sh.data)) {
      const srows = sh.data as StoryShare[];
      setShares(srows);
      await loadProfiles(srows.map((s) => s.from_user_id));
      const sids = [...new Set(srows.map((s) => String(s.story_id)))];
      if (sids.length) {
        const st = await supabase.from('stories')
          .select('id, title, content, category, is_anonymous, created_at, user_id, media_url, media_type')
          .in('id', sids);
        if (Array.isArray(st.data)) {
          const map: Record<string, Story> = {};
          (st.data as Story[]).forEach((s) => { map[String(s.id)] = s; });
          setShareStories(map);
        }
      }
    }
  }, [user, loadProfiles]);

  useEffect(() => { load(); /* eslint-disable-next-line */ }, [user]);

  if (!user || (user as any).is_anonymous) return null;

  const relFor = (otherId: string): { kind: 'friend' | 'sent' | 'incoming' | 'none'; row?: FriendRequest } => {
    const row = requests.find((r) =>
      (r.requester_id === user.id && r.addressee_id === otherId) ||
      (r.requester_id === otherId && r.addressee_id === user.id));
    if (!row || row.status === 'declined') return { kind: 'none' };
    if (row.status === 'accepted') return { kind: 'friend', row };
    return row.requester_id === user.id ? { kind: 'sent', row } : { kind: 'incoming', row };
  };

  const act = async (fn: () => any, okMsg: string) => {
    if (busy) return; setBusy(true);
    try { const { error } = await fn(); if (error) throw error; say(okMsg); await load(); }
    catch (e: any) { say(String(e?.message || e), true); }
    finally { setBusy(false); }
  };

  const sendRequest = (otherId: string) => act(
    () => supabase.from('friend_requests').insert({ requester_id: user.id, addressee_id: otherId, status: 'pending' }),
    t('friendRequestSentOk'));
  const acceptReq = (row: FriendRequest) => act(
    () => supabase.from('friend_requests').update({ status: 'accepted', responded_at: new Date().toISOString() }).eq('id', row.id).eq('addressee_id', user.id),
    t('friendAddedOk'));
  const deleteRow = (row: FriendRequest, okMsg: string) => act(
    () => supabase.from('friend_requests').delete().eq('id', row.id),
    okMsg);

  const doSearch = async () => {
    const q = query.trim();
    if (q.length < 2) { setResults([]); return; }
    const { data, error } = await supabase.from('profiles').select('id, display_name, created_at')
      .ilike('display_name', `%${q}%`).neq('id', user.id).order('display_name').limit(20);
    if (error) { setAvailable(false); return; }
    const rows = (Array.isArray(data) ? data : []) as Profile[];
    setResults(rows);
    setProfiles((prev) => { const next = { ...prev }; rows.forEach((p) => { next[p.id] = p; }); return next; });
  };

  const personRow = (p: Profile, extra?: React.ReactNode) => (
    <View key={p.id} style={[{ alignItems: 'center', gap: 10, paddingTop: 12, marginTop: 12, borderTopWidth: 1, borderTopColor: colors.border }, rowDir(rtl)]}>
      <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: colors.soft, borderWidth: 1, borderColor: '#c7d2fe', alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: colors.primaryGrad, fontWeight: '700', fontSize: 15 }}>{(p.display_name || '?').trim().charAt(0).toUpperCase() || '?'}</Text>
      </View>
      <Text style={{ flex: 1, fontWeight: '600', fontSize: 15, color: colors.text }} numberOfLines={1}>{p.display_name}</Text>
      {extra}
    </View>
  );

  const actionFor = (otherId: string) => {
    const rel = relFor(otherId);
    if (rel.kind === 'friend') return <Text style={{ color: colors.accent, fontWeight: '700', fontSize: 13 }}>{t('friendLabel')}</Text>;
    if (rel.kind === 'sent') return (
      <TouchableOpacity disabled={busy} onPress={() => rel.row && deleteRow(rel.row, t('requestCancelledOk'))}>
        <Text style={{ color: colors.muted, fontWeight: '600', fontSize: 13 }}>{t('requestSentLabel')} · {t('cancelRequest')}</Text>
      </TouchableOpacity>);
    if (rel.kind === 'incoming') return (
      <View style={[{ gap: 14 }, rowDir(rtl)]}>
        <TouchableOpacity disabled={busy} onPress={() => rel.row && acceptReq(rel.row)}><Text style={{ color: colors.primary, fontWeight: '700', fontSize: 13 }}>{t('accept')}</Text></TouchableOpacity>
        <TouchableOpacity disabled={busy} onPress={() => rel.row && deleteRow(rel.row, t('requestDeclinedOk'))}><Text style={{ color: colors.danger, fontWeight: '600', fontSize: 13 }}>{t('decline')}</Text></TouchableOpacity>
      </View>);
    return (
      <TouchableOpacity disabled={busy} style={shared.chip} onPress={() => sendRequest(otherId)}>
        <Text style={shared.chipText}>{t('addFriend')}</Text>
      </TouchableOpacity>);
  };

  const friends = requests.filter((r) => r.status === 'accepted');
  const incoming = requests.filter((r) => r.status === 'pending' && r.addressee_id === user.id);
  const outgoing = requests.filter((r) => r.status === 'pending' && r.requester_id === user.id);
  const otherOf = (r: FriendRequest) => (r.requester_id === user.id ? r.addressee_id : r.requester_id);
  const nameOf = (id: string) => profiles[id]?.display_name || t('member');

  return (
    <View style={shared.card}>
      <Text style={[shared.h2, a]}>{t('friendsTitle')}</Text>
      <Text style={[shared.small, a, { marginTop: 2 }]}>{t('friendsSub')}</Text>
      {status ? <Text style={[statusErr ? shared.error : shared.ok, a, { marginTop: 6, fontSize: 13 }]}>{status}</Text> : null}
      {available === false ? (
        <Text style={[shared.muted, a, { marginTop: 10 }]}>{t('socialUnavailable')}</Text>
      ) : (
        <View>
          <Text style={[shared.h3, a, { marginTop: 14 }]}>{t('findPeople')}</Text>
          <View style={[{ gap: 8, marginTop: 8, alignItems: 'center' }, rowDir(rtl)]}>
            <TextInput style={[shared.input, a, { flex: 1 }]} value={query} onChangeText={setQuery} placeholder={t('searchByName')} maxLength={60} returnKeyType="search" onSubmitEditing={doSearch} />
            <TouchableOpacity style={{ backgroundColor: colors.primary, borderRadius: 999, paddingVertical: 9, paddingHorizontal: 16, alignItems: 'center' }} onPress={doSearch}><Text allowFontScaling={false} style={{ color: '#fff', fontWeight: '700', fontSize: 13 }}>{t('search')}</Text></TouchableOpacity>
          </View>
          {results !== null && (results.length === 0
            ? <Text style={[shared.muted, a, { marginTop: 10 }]}>{t('noPeopleFound')}</Text>
            : results.map((p) => personRow(p, actionFor(p.id))))}

          <Text style={[shared.h3, a, { marginTop: 18 }]}>{t('friendRequestsTitle')}{incoming.length ? ` (${incoming.length})` : ''}</Text>
          {incoming.length === 0
            ? <Text style={[shared.muted, a, { marginTop: 6 }]}>{t('noRequests')}</Text>
            : incoming.map((r) => personRow(profiles[r.requester_id] || { id: r.requester_id, display_name: nameOf(r.requester_id) },
              <View style={[{ gap: 14 }, rowDir(rtl)]}>
                <TouchableOpacity disabled={busy} onPress={() => acceptReq(r)}><Text style={{ color: colors.primary, fontWeight: '700', fontSize: 13 }}>{t('accept')}</Text></TouchableOpacity>
                <TouchableOpacity disabled={busy} onPress={() => deleteRow(r, t('requestDeclinedOk'))}><Text style={{ color: colors.danger, fontWeight: '600', fontSize: 13 }}>{t('decline')}</Text></TouchableOpacity>
              </View>))}

          {outgoing.length > 0 && (
            <View>
              <Text style={[shared.h3, a, { marginTop: 18 }]}>{t('requestsSentTitle')}</Text>
              {outgoing.map((r) => personRow(profiles[r.addressee_id] || { id: r.addressee_id, display_name: nameOf(r.addressee_id) },
                <TouchableOpacity disabled={busy} onPress={() => deleteRow(r, t('requestCancelledOk'))}>
                  <Text style={{ color: colors.muted, fontWeight: '600', fontSize: 13 }}>{t('cancelRequest')}</Text>
                </TouchableOpacity>))}
            </View>
          )}

          <Text style={[shared.h3, a, { marginTop: 18 }]}>{t('myFriends')}{friends.length ? ` (${friends.length})` : ''}</Text>
          {friends.length === 0
            ? <Text style={[shared.muted, a, { marginTop: 6 }]}>{t('noFriendsYet')}</Text>
            : friends.map((r) => { const oid = otherOf(r); return personRow(profiles[oid] || { id: oid, display_name: nameOf(oid) },
              <TouchableOpacity disabled={busy} onPress={() => Alert.alert(t('removeFriend'), t('confirmRemoveFriend'), [
                { text: t('cancel'), style: 'cancel' },
                { text: t('removeFriend'), style: 'destructive', onPress: () => deleteRow(r, t('friendRemovedOk')) },
              ])}><Text style={{ color: colors.danger, fontWeight: '600', fontSize: 13 }}>{t('removeFriend')}</Text></TouchableOpacity>); })}

          <Text style={[shared.h3, a, { marginTop: 18 }]}>{t('sharedWithMe')}{shares.length ? ` (${shares.length})` : ''}</Text>
          {shares.length === 0
            ? <Text style={[shared.muted, a, { marginTop: 6 }]}>{t('noSharedStories')}</Text>
            : shares.map((s) => {
              const story = shareStories[String(s.story_id)];
              if (!story) return null;
              return (
                <TouchableOpacity key={String(s.id)} style={{ paddingTop: 12, marginTop: 12, borderTopWidth: 1, borderTopColor: colors.border }} onPress={async () => {
                  if (!s.seen_at) { try { await supabase.from('story_shares').update({ seen_at: new Date().toISOString() }).eq('id', s.id).eq('to_user_id', user.id); } catch { /* ignore */ } }
                  ctx.openStory(story);
                }}>
                  <View style={[{ alignItems: 'center', justifyContent: 'space-between', gap: 8 }, rowDir(rtl)]}>
                    <Text style={[shared.h3, { flex: 1 }]} numberOfLines={1}>{story.title}</Text>
                    <View style={shared.tag}><Text style={shared.tagText}>{story.category}</Text></View>
                  </View>
                  <Text style={[shared.small, a, { marginTop: 2 }]}>{t('sharedBy')}{nameOf(s.from_user_id)} · {new Date(s.created_at).toLocaleDateString()}</Text>
                  {s.message ? <Text style={[shared.body, a, { fontSize: 14, marginTop: 4 }]}>{s.message}</Text> : null}
                </TouchableOpacity>
              );
            })}
        </View>
      )}
    </View>
  );
}
