import React, { useEffect, useState } from 'react';
import { Alert, Linking, ScrollView, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { supabase } from '../supabase';
import type { AppCtx, Story } from '../types';
import { shared, align, rowDir, colors } from '../theme';
import FriendsSection from '../components/FriendsSection';
import { syncMyProfile } from '../utils';
import { getBlockedIds, loadSafety, unblockUser } from '../safety';

export default function AccountScreen({ ctx }: { ctx: AppCtx }) {
  const { t, rtl, user } = ctx; const a = align(rtl);
  const [email, setEmail] = useState(''); const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState(''); const [displayName, setDisplayName] = useState('');
  const [alwaysAnon, setAlwaysAnon] = useState(false);
  const [loginEmail, setLoginEmail] = useState(''); const [loginPassword, setLoginPassword] = useState('');
  const [authMode, setAuthMode] = useState<'signin' | 'create'>('signin');
  const [termsOk, setTermsOk] = useState(false);
  const [termsOpen, setTermsOpen] = useState(false);
  const [blockedList, setBlockedList] = useState<{ id: string; name: string }[]>([]);
  const [status, setStatus] = useState(''); const [isError, setIsError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [newPass, setNewPass] = useState(''); const [newConfirm, setNewConfirm] = useState('');
  const [myStories, setMyStories] = useState<Story[]>([]);
  const [commentsCount, setCommentsCount] = useState<number | null>(null);
  const [showPw, setShowPw] = useState(false);
  const [anon, setAnon] = useState(!!user?.user_metadata?.always_anonymous);
  const [nameEdit, setNameEdit] = useState('');
  const [savedName, setSavedName] = useState('');

  useEffect(() => { setAnon(!!user?.user_metadata?.always_anonymous); }, [user]);
  // Blocked members list (Guideline 1.2): names come from public profiles;
  // anyone whose profile is gone still shows as "Member" and can be unblocked.
  useEffect(() => {
    if (!user) { setBlockedList([]); return; }
    let live = true;
    (async () => {
      await loadSafety(user.id);
      const ids = getBlockedIds();
      if (!live) return;
      if (!ids.length) { setBlockedList([]); return; }
      const { data } = await supabase.from('profiles').select('id, display_name').in('id', ids);
      const names = new Map((Array.isArray(data) ? data : []).map((p: any) => [String(p.id), String(p.display_name || '')]));
      if (live) setBlockedList(ids.map((id) => ({ id, name: names.get(id) || t('member') })));
    })();
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);
  useEffect(() => { setNameEdit(String(user?.user_metadata?.display_name || '')); }, [user]);
  useEffect(() => {
    if (!user) return;
    let live = true;
    (async () => {
      const { data } = await supabase.from('stories')
        .select('id, title, content, category, is_anonymous, created_at, user_id, media_url, media_type')
        .eq('user_id', user.id).order('created_at', { ascending: false }).limit(30);
      if (live && Array.isArray(data)) setMyStories(data as Story[]);
      try {
        const { count, error } = await supabase.from('story_comments')
          .select('id', { count: 'exact', head: true }).eq('user_id', user.id);
        if (live) setCommentsCount(error ? null : (count ?? 0));
      } catch { if (live) setCommentsCount(null); }
    })();
    return () => { live = false; };
  }, [user]);

  const say = (msg: string, err = false) => { setStatus(msg); setIsError(err); };
  const guard = async (fn: () => Promise<void>) => { if (busy) return; setBusy(true); try { await fn(); } finally { setBusy(false); } };

  const passwordOk = (p: string) => p.length >= 8 && p.length <= 128 && /[A-Z]/.test(p) && /[a-z]/.test(p) && /[0-9]/.test(p);

  // Delete account (store requirement): confirm first, remove the member's
  // uploaded files (they live under <user id>/ in both buckets), then call
  // the delete_own_account() database function, which deletes their stories,
  // comments, reactions, profile and the account itself. Until that function
  // exists (add-reports-and-account-deletion.sql), this fails with a friendly
  // message and deletes nothing.
  const deleteAccount = () => {
    if (!user) return;
    Alert.alert(t('deleteAccountTitle'), t('deleteAccountMsg'), [
      { text: t('cancel'), style: 'cancel' },
      { text: t('deleteForever'), style: 'destructive', onPress: () => { void guard(async () => {
        for (const bucket of ['media', 'story-media']) {
          try {
            const { data: files } = await supabase.storage.from(bucket).list(user.id);
            if (files && files.length) await supabase.storage.from(bucket).remove(files.map((f) => user.id + '/' + f.name));
          } catch { /* best effort only */ }
        }
        const { error } = await supabase.rpc('delete_own_account');
        if (error) { say(t('deleteFailed'), true); return; }
        try { await supabase.auth.signOut(); } catch { /* account is already gone */ }
        say(t('accountDeleted'));
      }); } },
    ]);
  };

  const doRecovery = () => guard(async () => {
    if (!passwordOk(newPass)) { say(t('passwordWeak'), true); return; }
    if (newPass !== newConfirm) { say(t('passwordsMismatch'), true); return; }
    const { error } = await supabase.auth.updateUser({ password: newPass });
    if (error) { say(error.message, true); return; }
    say(t('passwordUpdated')); setNewPass(''); setNewConfirm(''); ctx.clearRecovery();
  });

  if (ctx.recovery) {
    return (
      <ScrollView style={shared.screen} contentContainerStyle={shared.content}>
        <View style={shared.card}>
          <Text style={[shared.h2, a]}>{t('recoveryTitle')}</Text>
          <Text style={[shared.muted, a]}>{t('passwordRule')}</Text>
          <Text style={[shared.h3, a, { marginTop: 10 }]}>{t('newPassword')}</Text>
          <TextInput style={[shared.input, a]} value={newPass} onChangeText={setNewPass} secureTextEntry maxLength={128} />
          <Text style={[shared.h3, a, { marginTop: 10 }]}>{t('confirmNewPassword')}</Text>
          <TextInput style={[shared.input, a]} value={newConfirm} onChangeText={setNewConfirm} secureTextEntry maxLength={128} />
          {status ? <Text style={[isError ? shared.error : shared.ok, a]}>{status}</Text> : null}
          <TouchableOpacity style={[shared.btnPrimary, { marginTop: 12 }]} onPress={doRecovery}><Text style={shared.btnPrimaryText}>{t('updatePassword')}</Text></TouchableOpacity>
        </View>
      </ScrollView>
    );
  }

  // Signed in: a Profile page like other apps — avatar, stats, my stories, settings.
  if (user) {
    const meta: any = user.user_metadata || {};
    const isGuest = !!(user as any).is_anonymous;
    const effectiveName = savedName || meta.display_name || '';
    const shownName = anon ? t('anonymous') : (effectiveName || t('member'));
    const initial = (String(effectiveName || user.email || 'H').trim()[0] || 'H').toUpperCase();
    return (
      <ScrollView style={shared.screen} contentContainerStyle={shared.content}>
        {status ? <Text style={[isError ? shared.error : shared.ok, a]}>{status}</Text> : null}

        <View style={shared.card}>
          <View style={[{ alignItems: 'center', gap: 14 }, rowDir(rtl)]}>
            <View style={pStyles.avatar}><Text style={pStyles.avatarText}>{initial}</Text></View>
            <View style={{ flex: 1 }}>
              <Text style={[shared.h2, a]} numberOfLines={1}>{isGuest ? t('guest') : shownName}</Text>
              {user.email ? <Text style={[shared.small, a, { marginTop: 2 }]} numberOfLines={1}>{user.email}</Text> : null}
              <Text style={[shared.small, a]}>{isGuest ? t('statusGuest') : t('emailPrivate')}</Text>
            </View>
          </View>
          <View style={[{ marginTop: 16, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 12 }, rowDir(rtl)]}>
            <View style={{ flex: 1, alignItems: 'center' }}>
              <Text style={pStyles.statNum}>{myStories.length}</Text>
              <Text style={shared.small}>{t('stories')}</Text>
            </View>
            <View style={{ flex: 1, alignItems: 'center' }}>
              <Text style={pStyles.statNum}>{commentsCount === null ? '–' : commentsCount}</Text>
              <Text style={shared.small}>{t('commentsLabel')}</Text>
            </View>
          </View>
        </View>

        <View style={shared.card}>
          <Text style={[shared.h2, a]}>{t('myStories')}</Text>
          {myStories.length === 0 ? (
            <View style={{ marginTop: 8 }}>
              <Text style={[shared.muted, a]}>{t('noMyStories')}</Text>
              <TouchableOpacity style={[shared.btnPrimary, { marginTop: 10 }]} onPress={() => ctx.go('share')}>
                <Text style={shared.btnPrimaryText}>{t('shareFirstStory')}</Text>
              </TouchableOpacity>
            </View>
          ) : myStories.map((s) => (
            <TouchableOpacity key={s.id} style={pStyles.storyRow} onPress={() => ctx.openStory(s)}>
              <View style={[{ alignItems: 'center', justifyContent: 'space-between', gap: 8 }, rowDir(rtl)]}>
                <Text style={[shared.h3, { flex: 1 }]} numberOfLines={1}>{s.title}</Text>
                <View style={shared.tag}><Text style={shared.tagText}>{s.category}</Text></View>
              </View>
              <Text style={[shared.small, a, { marginTop: 2 }]}>{new Date(s.created_at).toLocaleDateString()}{s.is_anonymous ? ' · ' + t('anonymous') : ''}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {!isGuest ? <FriendsSection ctx={ctx} /> : null}

        {!isGuest && blockedList.length > 0 ? (
          <View style={shared.card}>
            <Text style={[shared.h2, a]}>{t('blockedMembers')}</Text>
            {blockedList.map((b) => (
              <View key={b.id} style={[{ alignItems: 'center', justifyContent: 'space-between', marginTop: 10 }, rowDir(rtl)]}>
                <Text style={[shared.body, { flex: 1 }]} numberOfLines={1}>{b.name}</Text>
                <TouchableOpacity style={shared.btnSecondary} onPress={() => guard(async () => {
                  await unblockUser(user.id, b.id);
                  setBlockedList((prev) => prev.filter((x) => x.id !== b.id));
                })}><Text style={shared.btnSecondaryText}>{t('unblock')}</Text></TouchableOpacity>
              </View>
            ))}
          </View>
        ) : null}

        <View style={shared.card}>
          <Text style={[shared.h2, a]}>{t('settingsTitle')}</Text>
          <Text style={[shared.h3, a, { marginTop: 10 }]}>{t('nicknameLabel')}</Text>
          <View style={[{ alignItems: 'center', gap: 8, marginTop: 6 }, rowDir(rtl)]}>
            <TextInput style={[shared.input, a, { flex: 1 }]} value={nameEdit} onChangeText={setNameEdit} placeholder={t('nicknameLabel')} maxLength={40} />
            <TouchableOpacity style={shared.btnPrimary} onPress={() => guard(async () => {
              const v = nameEdit.trim();
              if (!v) { say(t('fillAll'), true); return; }
              const { error } = await supabase.auth.updateUser({ data: { display_name: v } });
              if (error) say(error.message, true); else { setSavedName(v); await syncMyProfile(user, v); say(t('nameSaved')); }
            })}><Text style={shared.btnPrimaryText}>{t('saveName')}</Text></TouchableOpacity>
          </View>
          <View style={[{ alignItems: 'center', justifyContent: 'space-between', marginTop: 14, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 12 }, rowDir(rtl)]}>
            <View style={{ flex: 1 }}>
              <Text style={[shared.h3, a]}>{t('alwaysAnon')}</Text>
              <Text style={[shared.small, a]}>{t('alwaysAnonHint')}</Text>
            </View>
            <Switch value={anon} onValueChange={(v) => guard(async () => {
              const { error } = await supabase.auth.updateUser({ data: { always_anonymous: v } });
              if (error) say(error.message, true); else setAnon(v);
            })} trackColor={{ true: colors.primary }} />
          </View>
          <TouchableOpacity style={[{ alignItems: 'center', justifyContent: 'space-between', marginTop: 14, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 12 }, rowDir(rtl)]} onPress={() => setShowPw(!showPw)}>
            <Text style={[shared.h3, a]}>{t('changePassword')}</Text>
            <Text style={{ color: colors.muted, fontSize: 18 }}>{showPw ? '▾' : (rtl ? '◂' : '▸')}</Text>
          </TouchableOpacity>
          {showPw ? (
            <View>
              <Text style={[shared.small, a, { marginTop: 8 }]}>{t('passwordRule')}</Text>
              <TextInput style={[shared.input, a, { marginTop: 8 }]} value={newPass} onChangeText={setNewPass} secureTextEntry placeholder={t('newPassword')} maxLength={128} />
              <TextInput style={[shared.input, a, { marginTop: 8 }]} value={newConfirm} onChangeText={setNewConfirm} secureTextEntry placeholder={t('confirmNewPassword')} maxLength={128} />
              <TouchableOpacity style={[shared.btnSecondary, { marginTop: 8 }]} onPress={doRecovery}><Text style={shared.btnSecondaryText}>{t('updatePassword')}</Text></TouchableOpacity>
            </View>
          ) : null}
        </View>

        <TouchableOpacity style={[shared.btnSecondary, { borderColor: '#fecaca' }]} onPress={() => guard(async () => { const { error } = await supabase.auth.signOut(); if (error) say(error.message, true); else say(t('signedOutOk')); })}>
          <Text style={shared.btnDangerText}>{t('signOut')}</Text>
        </TouchableOpacity>

        <TouchableOpacity style={{ marginTop: 14, alignItems: 'center' }} onPress={() => { void Linking.openURL('https://abboudcode.github.io/-harmonycommunity/privacy.html'); }}>
          <Text style={{ color: colors.primary, fontWeight: '600', fontSize: 13 }}>{t('privacyPolicy')}</Text>
        </TouchableOpacity>

        {!isGuest ? (
          <TouchableOpacity style={[shared.btnSecondary, { borderColor: '#fca5a5', marginTop: 10 }]} onPress={deleteAccount}>
            <Text style={shared.btnDangerText}>{t('deleteAccount')}</Text>
          </TouchableOpacity>
        ) : null}
      </ScrollView>
    );
  }

  // Signed out: this is the sign-in / login page. Login first, create account second.
  // No reset-password form here — "Forgot password?" inside the login card sends the reset email,
  // and the reset form itself only appears from that email link (recovery screen above).
  return (
    <ScrollView style={shared.screen} contentContainerStyle={shared.content}>
      <Text style={[shared.h1, a]}>{t('accountTitle')}</Text>
      <Text style={[shared.muted, a]}>{t('accountSub')}</Text>
      {status ? <Text style={[isError ? shared.error : shared.ok, a]}>{status}</Text> : null}

      <View style={[{ backgroundColor: '#e5e7eb', borderRadius: 999, padding: 4, marginTop: 14 }, rowDir(rtl)]}>
        <TouchableOpacity style={{ flex: 1, borderRadius: 999, paddingVertical: 10, alignItems: 'center', backgroundColor: authMode === 'signin' ? colors.primary : 'transparent' }} onPress={() => setAuthMode('signin')}>
          <Text style={{ fontWeight: '700', color: authMode === 'signin' ? '#fff' : colors.text }}>{t('signInBtn')}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={{ flex: 1, borderRadius: 999, paddingVertical: 10, alignItems: 'center', backgroundColor: authMode === 'create' ? colors.primary : 'transparent' }} onPress={() => setAuthMode('create')}>
          <Text style={{ fontWeight: '700', color: authMode === 'create' ? '#fff' : colors.text }}>{t('createAccount')}</Text>
        </TouchableOpacity>
      </View>

      {authMode === 'signin' ? (
      <View style={shared.card}>
        <Text style={[shared.h2, a]}>{t('signInTitle')}</Text>
        <Text style={[shared.muted, a]}>{t('signInSub')}</Text>
        <Text style={[shared.h3, a, { marginTop: 10 }]}>{t('email')}</Text>
        <TextInput style={[shared.input, a]} value={loginEmail} onChangeText={setLoginEmail} autoCapitalize="none" keyboardType="email-address" placeholder={t('email')} />
        <Text style={[shared.h3, a, { marginTop: 10 }]}>{t('password')}</Text>
        <TextInput style={[shared.input, a]} value={loginPassword} onChangeText={setLoginPassword} secureTextEntry placeholder={t('password')} />
        <TouchableOpacity style={[shared.btnPrimary, { marginTop: 12, opacity: busy ? 0.6 : 1 }]} disabled={busy} onPress={() => guard(async () => {
          if (!loginEmail.trim() || !loginPassword) { say(t('fillAll'), true); return; }
          const { error } = await supabase.auth.signInWithPassword({ email: loginEmail.trim(), password: loginPassword });
          if (error) say(error.message, true); else say(t('signedInOk'));
        })}><Text style={shared.btnPrimaryText}>{t('signInBtn')}</Text></TouchableOpacity>
        <TouchableOpacity style={{ marginTop: 12 }} onPress={() => guard(async () => {
          if (!loginEmail.trim()) { say(t('fillAll'), true); return; }
          const { error } = await supabase.auth.resetPasswordForEmail(loginEmail.trim());
          if (error) say(error.message, true); else say(t('resetSent'));
        })}><Text style={{ color: colors.primary, fontWeight: '600' }}>{t('forgot')}</Text></TouchableOpacity>
      </View>
      ) : null}

      {authMode === 'create' ? (
      <View style={shared.card}>
        <Text style={[shared.h2, a]}>{t('createTitle')}</Text>
        <Text style={[shared.muted, a]}>{t('createSub')}</Text>
        <Text style={[shared.h3, a, { marginTop: 10 }]}>{t('email')}</Text>
        <TextInput style={[shared.input, a]} value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" />
        <Text style={[shared.small, a, { marginTop: 6 }]}>{t('checkEmailSpelling')}</Text>
        <Text style={[shared.h3, a, { marginTop: 10 }]}>{t('password')}</Text>
        <TextInput style={[shared.input, a]} value={password} onChangeText={setPassword} secureTextEntry />
        <Text style={[shared.small, a, { marginTop: 6 }]}>{t('passwordRule')}</Text>
        <Text style={[shared.h3, a, { marginTop: 10 }]}>{t('confirmPassword')}</Text>
        <TextInput style={[shared.input, a]} value={confirm} onChangeText={setConfirm} secureTextEntry />
        <Text style={[shared.h3, a, { marginTop: 10 }]}>{t('displayName')}</Text>
        <TextInput style={[shared.input, a]} value={displayName} onChangeText={setDisplayName} />
        <View style={[{ alignItems: 'center', justifyContent: 'space-between', marginTop: 12 }, rowDir(rtl)]}>
          <View style={{ flex: 1 }}><Text style={[shared.h3, a]}>{t('alwaysAnon')}</Text><Text style={[shared.small, a]}>{t('alwaysAnonHint')}</Text></View>
          <Switch value={alwaysAnon} onValueChange={setAlwaysAnon} trackColor={{ true: colors.primary }} />
        </View>
        <TouchableOpacity style={[{ alignItems: 'center', gap: 10, marginTop: 14 }, rowDir(rtl)]} onPress={() => setTermsOk(!termsOk)} accessibilityLabel={t('termsAgree')}>
          <View style={{ width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: colors.primary, backgroundColor: termsOk ? colors.primary : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
            {termsOk ? <Text style={{ color: '#fff', fontWeight: '800', fontSize: 14 }}>✓</Text> : null}
          </View>
          <Text style={[shared.body, a, { flex: 1, fontWeight: '600' }]}>{t('termsAgree')}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={{ marginTop: 6 }} onPress={() => setTermsOpen(!termsOpen)}>
          <Text style={{ color: colors.primary, fontWeight: '600', fontSize: 13 }}>{t('termsRead')}</Text>
        </TouchableOpacity>
        {termsOpen ? (
          <View style={{ marginTop: 8, backgroundColor: colors.soft, borderRadius: 10, padding: 12 }}>
            <Text style={[shared.h3, a]}>{t('termsTitle')}</Text>
            {[t('termsP1'), t('termsP2'), t('termsP3'), t('termsP4')].map((p, i) => (
              <Text key={i} style={[shared.small, a, { marginTop: 6, lineHeight: 18 }]}>{p}</Text>
            ))}
          </View>
        ) : null}
        <TouchableOpacity style={[shared.btnPrimary, { marginTop: 12, opacity: busy ? 0.6 : 1 }]} disabled={busy} onPress={() => guard(async () => {
          if (!email.trim() || !password) { say(t('fillAll'), true); return; }
          if (!termsOk) { say(t('termsRequired'), true); setTermsOpen(true); return; }
          if (password !== confirm) { say(t('passwordsMismatch'), true); return; }
          if (!passwordOk(password)) { say(t('passwordWeak'), true); return; }
          const { error } = await supabase.auth.signUp({ email: email.trim(), password, options: { data: { display_name: displayName.trim(), always_anonymous: alwaysAnon, terms_accepted_at: new Date().toISOString() } } });
          if (error) say(error.message, true); else { setLoginEmail(email.trim()); say(t('accountCreated') + ' ' + email.trim()); }
        })}><Text style={shared.btnPrimaryText}>{t('createAccount')}</Text></TouchableOpacity>
        <Text style={[shared.small, a, { marginTop: 8 }]}>{t('confirmNote')}</Text>
        <TouchableOpacity style={[shared.btnSecondary, { marginTop: 10 }]} onPress={() => guard(async () => {
          if (!email.trim()) { say(t('fillAll'), true); return; }
          const { error } = await supabase.auth.resend({ type: 'signup', email: email.trim() });
          if (error) say(error.message, true); else say(t('resendSent'));
        })}><Text style={shared.btnSecondaryText}>{t('resend')}</Text></TouchableOpacity>
      </View>
      ) : null}
    </ScrollView>
  );
}

const pStyles = StyleSheet.create({
  avatar: { width: 64, height: 64, borderRadius: 32, backgroundColor: '#4f46e5', alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#fff', fontSize: 26, fontWeight: '800' },
  statNum: { fontSize: 20, fontWeight: '800', color: colors.text },
  storyRow: { marginTop: 10, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 10 },
});
