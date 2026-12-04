import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Image, ScrollView, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { useVideoPlayer, VideoView } from 'expo-video';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../supabase';
import type { AppCtx } from '../types';
import { CATEGORIES } from '../i18n';
import { ensureContributor, escapePathPart, fileTypes, inferMime, normalizeMime, uuid, validateFile, MAX_ATTACHMENT_BYTES } from '../utils';
import { isAnonUser } from '../types';
import { shared, align, rowDir, colors } from '../theme';
import { formatTime, useTrimPlayback, validTrim } from '../trim';
import { findBlockedWord } from '../safety';

type Picked = { uri: string; mimeType?: string; fileSize?: number; type?: string; fileName?: string; width?: number; height?: number; durationMs?: number | null };

type CropChoice = 'original' | '1:1' | '4:5' | '16:9';
const CROP_CHOICES: CropChoice[] = ['original', '1:1', '4:5', '16:9'];

// Small player for the video-cut section: plays only the chosen range
// (seek to start, pause at end). Also reports the real duration when the
// picker did not provide one.
function CutPreviewPlayer({ uri, start, end, previewLabel, onDuration }: {
  uri: string; start: number; end: number; previewLabel: string; onDuration?: (sec: number) => void;
}) {
  const player = useVideoPlayer(uri, (p) => { p.loop = false; });
  useTrimPlayback(player, validTrim(start, end), 'pause');
  useEffect(() => {
    if (!onDuration) return;
    let sub: { remove: () => void } | null = null;
    try {
      sub = player.addListener('sourceLoad', ({ duration }) => {
        if (duration && Number.isFinite(duration) && duration > 0) onDuration(duration);
      });
    } catch {}
    return () => { try { sub?.remove(); } catch {} };
  }, [player, onDuration]);
  const preview = () => { try { player.currentTime = start; player.play(); } catch {} };
  return (
    <View>
      <VideoView player={player} style={{ width: '100%', height: 220, borderRadius: 12, backgroundColor: '#000' }} nativeControls={false} contentFit="contain" />
      <TouchableOpacity style={[shared.btnSecondary, { marginTop: 8, alignSelf: 'flex-start' }]} onPress={preview}>
        <Text style={shared.btnSecondaryText}>{previewLabel}</Text>
      </TouchableOpacity>
    </View>
  );
}

export default function ShareScreen({ ctx }: { ctx: AppCtx }) {
  const { t, rtl, user } = ctx; const a = align(rtl);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [category, setCategory] = useState<string>('Kids');
  const [anon, setAnon] = useState(false);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [status, setStatus] = useState('');
  const [isError, setIsError] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const forcedAnon = isAnonUser(user);
  // Photo editing: the originally picked asset (for Reset) and the current
  // working copy's pixel size (to compute center-crop rects).
  const [origPhoto, setOrigPhoto] = useState<Picked | null>(null);
  const [photoSize, setPhotoSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [cropSel, setCropSel] = useState<CropChoice>('original');
  const [editBusy, setEditBusy] = useState(false);
  // Video cut: full duration and the chosen range, in seconds.
  const [vidDur, setVidDur] = useState(0);
  const [cutStart, setCutStart] = useState(0);
  const [cutEnd, setCutEnd] = useState(0);

  const isImagePicked = !!picked && (picked.mimeType || '').startsWith('image');
  const isVideoPicked = !!picked && ((picked.mimeType || '').startsWith('video') || picked.type === 'video');
  const hasCut = isVideoPicked && vidDur > 0 && cutEnd - cutStart >= 1 && (cutStart > 0.001 || cutEnd < vidDur - 0.001);

  const clearAttachment = () => {
    setPicked(null); setOrigPhoto(null); setPhotoSize({ w: 0, h: 0 }); setCropSel('original');
    setVidDur(0); setCutStart(0); setCutEnd(0);
  };

  const pick = async (kind: 'image' | 'video') => {
    try { await pickInner(kind); }
    catch (e: any) {
      // Never let a picker failure pass silently — it used to leave the story
      // with no attachment and no sign anything went wrong.
      clearAttachment(); setIsError(true);
      setStatus(t('fileTypeError') + ' (' + String(e?.message || e) + ')');
      Alert.alert(t('notAttachedTitle'), String(e?.message || e));
    }
  };

  const pickInner = async (kind: 'image' | 'video') => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) { setStatus(t('fileTypeError')); setIsError(true); Alert.alert(t('notAttachedTitle'), t('fileTypeError')); return; }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: kind === 'image' ? ['images'] : ['videos'],
      quality: 1,
      // iOS only: transcode the picked video to H.264 MP4 (960x540) instead of
      // passing through the original .mov/HEVC file. The original iPhone format
      // was rejected by validateFile / the storage bucket, so the attachment
      // silently never reached the story. The transcode also shrinks the file,
      // which helps it stay under the 20 MB limit.
      ...(kind === 'video' ? { videoExportPreset: ImagePicker.VideoExportPreset.H264_960x540 } : {}),
    });
    if (result.canceled || !result.assets?.length) return;
    const asset: any = result.assets[0];
    let mime: string = normalizeMime(asset.mimeType);
    if (!mime || mime === 'application/octet-stream') {
      mime = inferMime(asset.fileName || asset.uri, asset.type === 'video' || kind === 'video' ? 'video/mp4' : 'image/jpeg');
    }
    const err = validateFile(mime, asset.fileSize);
    if (err) {
      const msg = err === 'fileType' ? t('fileTypeError') : t('fileSizeError');
      setStatus(msg); setIsError(true); clearAttachment();
      // A pick failure used to show only as small text near the Publish button,
      // so the story was published text-only without the user noticing.
      // A modal alert cannot be missed.
      Alert.alert(t('notAttachedTitle'), msg);
      return;
    }
    setIsError(false); setStatus('');
    const next: Picked = {
      uri: asset.uri, mimeType: mime, fileSize: asset.fileSize, type: asset.type, fileName: asset.fileName,
      width: typeof asset.width === 'number' ? asset.width : undefined,
      height: typeof asset.height === 'number' ? asset.height : undefined,
      durationMs: typeof asset.duration === 'number' ? asset.duration : null,
    };
    setPicked(next);
    if (mime.startsWith('image/')) {
      // Fresh photo: it becomes both the working copy and the Reset target.
      setOrigPhoto(next);
      setPhotoSize({ w: next.width || 0, h: next.height || 0 });
      setCropSel('original');
      setVidDur(0); setCutStart(0); setCutEnd(0);
    } else {
      setOrigPhoto(null); setPhotoSize({ w: 0, h: 0 }); setCropSel('original');
      // Picker duration is milliseconds; the cut UI works in seconds. If the
      // picker gave none, the preview player reports it on load instead.
      const durSec = next.durationMs ? next.durationMs / 1000 : 0;
      setVidDur(durSec); setCutStart(0); setCutEnd(durSec);
    }
  };

  // ---- Photo editing (applied immediately to the working copy) ----
  const applyPhotoEdit = async (actions: ImageManipulator.Action[]) => {
    if (!picked || editBusy) return;
    setEditBusy(true);
    try {
      const res = await ImageManipulator.manipulateAsync(picked.uri, actions, { compress: 0.9, format: ImageManipulator.SaveFormat.JPEG });
      setPicked({ ...picked, uri: res.uri, mimeType: 'image/jpeg', fileName: undefined, fileSize: undefined });
      setPhotoSize({ w: res.width, h: res.height });
    } catch (e: any) {
      setStatus(t('fileTypeError') + ' (' + String(e?.message || e) + ')'); setIsError(true);
    } finally { setEditBusy(false); }
  };

  const cropTo = (choice: CropChoice) => {
    setCropSel(choice);
    if (choice === 'original') return; // full frame of the working copy: no crop
    const { w, h } = photoSize;
    if (!w || !h || editBusy) return;
    const target = choice === '1:1' ? 1 : choice === '4:5' ? 4 / 5 : 16 / 9;
    let cw = w; let ch = h;
    if (w / h > target) cw = Math.round(h * target); else ch = Math.round(w / target);
    if (cw === w && ch === h) return; // already at this ratio
    void applyPhotoEdit([{ crop: { originX: Math.round((w - cw) / 2), originY: Math.round((h - ch) / 2), width: cw, height: ch } }]);
  };

  const resetPhoto = () => {
    if (!origPhoto) return;
    setPicked(origPhoto);
    setPhotoSize({ w: origPhoto.width || 0, h: origPhoto.height || 0 });
    setCropSel('original');
  };

  // ---- Video cut steppers (±0.5s, minimum selection 1 second) ----
  const round1 = (v: number) => Math.round(v * 10) / 10;
  const bumpStart = (d: number) => setCutStart((v) => round1(Math.min(Math.max(0, v + d), Math.max(0, cutEnd - 1))));
  const bumpEnd = (d: number) => setCutEnd((v) => round1(Math.max(Math.min(vidDur, v + d), Math.min(vidDur, cutStart + 1))));
  const clearCut = () => { setCutStart(0); setCutEnd(vidDur); };

  const publish = async () => {
    if (publishing) return;
    if (!picked) {
      // Guard rail (video-fix-2): publishing with no attachment must be a
      // deliberate choice, never an accident. If the user does NOT see this
      // dialog when publishing without the green attached card, they are
      // still running an old version of the app.
      Alert.alert(t('noAttachTitle'), t('noAttachMsg'), [
        { text: t('cancel'), style: 'cancel' },
        { text: t('publishTextOnly'), style: 'destructive', onPress: () => { void doPublish(); } },
      ]);
      return;
    }
    await doPublish();
  };

  const doPublish = async () => {
    if (publishing) return;
    const trTitle = title.trim(); const trContent = content.trim();
    if (!trTitle || trTitle.length > 160 || !trContent || trContent.length > 10000) { setStatus(t('titleContentError')); setIsError(true); return; }
    // Guideline 1.2: objectionable-content filter runs before anything uploads.
    if (findBlockedWord(trTitle) || findBlockedWord(trContent)) { setStatus(t('contentBlocked')); setIsError(true); return; }
    setPublishing(true); setStatus(t('publishing')); setIsError(false);
    let media: { media_url: string | null; media_type: string | null; storage_path?: string; storage_bucket?: string } = { media_url: null, media_type: null };
    let saved = false;
    try {
      const contributor = await ensureContributor();
      if (picked) {
        const mime = normalizeMime(picked.mimeType) || inferMime(picked.fileName || picked.uri, 'video/mp4');
        const ext = fileTypes[mime];
        if (!ext) throw new Error(t('fileTypeError'));
        const path = `${escapePathPart(contributor.id)}/${Date.now()}_${uuid()}.${escapePathPart(ext)}`;
        const resp = await fetch(picked.uri);
        const blob = await resp.blob();
        // Real size check here (the picker does not always report one). If the
        // file is too big the whole publish stops loudly — it must never fall
        // through and save a text-only story the user thinks has a video.
        if (!blob.size || blob.size > MAX_ATTACHMENT_BYTES) throw new Error(t('fileSizeError'));
        const arrayBuffer = await new Promise<ArrayBuffer>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result as ArrayBuffer);
          reader.onerror = reject;
          reader.readAsArrayBuffer(blob);
        });
        let usedBucket: string | null = null; let uploadError: any = null;
        for (const bucket of ['media', 'story-media']) {
          const { error } = await supabase.storage.from(bucket).upload(path, arrayBuffer, { upsert: false, contentType: mime });
          if (!error) { usedBucket = bucket; uploadError = null; break; }
          uploadError = error;
        }
        if (!usedBucket) throw new Error('Upload failed: ' + (uploadError?.message || 'Storage error') + ' (make sure a public bucket named media or story-media exists)');
        const { data } = supabase.storage.from(usedBucket).getPublicUrl(path);
        media = { media_url: data?.publicUrl || null, media_type: mime.startsWith('image/') ? 'image' : 'video', storage_path: path, storage_bucket: usedBucket };
      }
      const baseInsert: Record<string, unknown> = {
        title: trTitle, content: trContent, category,
        is_anonymous: isAnonUser(contributor) || !!anon,
        user_id: contributor.id, media_url: media.media_url, media_type: media.media_type,
      };
      // Video cut: send trim fields only when a real selection was made.
      // Until add-story-trim.sql runs, the columns may not exist — if the
      // insert complains about trim, retry once without them and tell the
      // user the story posted but the cut was not saved yet.
      const withTrim = media.media_type === 'video' && hasCut;
      let trimNotSaved = false;
      let result: any = await supabase.from('stories')
        .insert(withTrim ? { ...baseInsert, trim_start: round1(cutStart), trim_end: round1(cutEnd) } : baseInsert)
        .select('id').single();
      if (result.error && withTrim && String(result.error.message || '').toLowerCase().includes('trim')) {
        result = await supabase.from('stories').insert(baseInsert).select('id').single();
        trimNotSaved = !result.error;
      }
      if (result.error) throw result.error;
      saved = true;
      setStatus(trimNotSaved ? t('trimNotSaved') : t('published'));
      setTitle(''); setContent(''); clearAttachment(); setAnon(false);
      ctx.go('stories');
    } catch (e: any) {
      if ((media as any)?.storage_path && !saved) {
        try { await supabase.storage.from((media as any).storage_bucket).remove([(media as any).storage_path]); } catch {}
      }
      setIsError(true);
      setStatus(e.message === 'GUEST_UNAVAILABLE' ? t('guestUnavailable') : t('publishFailed') + (e.message || String(e)));
    } finally { if (!saved) setPublishing(false); else setPublishing(false); }
  };

  return (
    <ScrollView style={shared.screen} contentContainerStyle={[shared.content, { paddingBottom: 48 }]} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
      <Text style={[shared.h1, a]}>{t('shareTitle')}</Text>
      <Text style={[shared.muted, a]}>{t('shareSub')}</Text>
      {(!user || forcedAnon) ? (
        <View style={[shared.card, { backgroundColor: '#ecfdf5', borderColor: '#a7f3d0', paddingVertical: 10, paddingHorizontal: 14 }]}>
          <Text style={[shared.body, a, { fontWeight: '600' }]}>✓ {t('guestNoteShort')}</Text>
        </View>
      ) : null}
      <View style={shared.card}>
        <Text style={[shared.h2, a]}>{t('yourStory')}</Text>
        <Text style={[shared.muted, a]}>{t('yourStoryHint')}</Text>
        <Text style={[shared.h3, a, { marginTop: 12 }]}>{t('storyTitleLabel')} ({title.length}/160)</Text>
        <TextInput style={[shared.input, a]} value={title} onChangeText={setTitle} maxLength={160} placeholder={t('titlePlaceholder')} returnKeyType="next" />
        <Text style={[shared.h3, a, { marginTop: 12 }]}>{t('storyTextLabel')} ({content.length}/10000)</Text>
        <TextInput style={[shared.input, a, { minHeight: 140, textAlignVertical: 'top' }]} value={content} onChangeText={setContent} maxLength={10000} multiline placeholder={t('contentPlaceholder')} />
        <Text style={[shared.h3, a, { marginTop: 12 }]}>{t('category')}</Text>
        <View style={[{ flexWrap: 'wrap', gap: 8, marginTop: 8 }, rowDir(rtl)]}>
          {CATEGORIES.map((c) => (
            <TouchableOpacity key={c} style={[shared.chip, { paddingVertical: 9, paddingHorizontal: 15 }, category === c && shared.chipActive]} onPress={() => setCategory(c)}>
              <Text style={[shared.chipText, { fontSize: 14 }, category === c && shared.chipTextActive]}>{t(c)}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <Text style={[shared.h3, a, { marginTop: 12 }]}>{t('attachment')}</Text>
        <View style={[{ gap: 8, marginTop: 8 }, rowDir(rtl)]}>
          <TouchableOpacity style={shared.btnSecondary} onPress={() => pick('image')}><Text style={shared.btnSecondaryText}>{t('pickImage')}</Text></TouchableOpacity>
          <TouchableOpacity style={shared.btnSecondary} onPress={() => pick('video')}><Text style={shared.btnSecondaryText}>{t('pickVideo')}</Text></TouchableOpacity>
          {picked ? <TouchableOpacity style={shared.btnSecondary} onPress={clearAttachment}><Text style={shared.btnDangerText}>{t('remove')}</Text></TouchableOpacity> : null}
        </View>
        <Text style={[shared.small, a, { marginTop: 8 }]}>{picked ? t('selected') + (picked.fileName || picked.uri.split('/').pop() || '') + (picked.fileSize ? ` (${(picked.fileSize / 1048576).toFixed(1)} MB)` : '') : t('allowedNote')}</Text>
        {picked ? (
          <View style={{ backgroundColor: '#ecfdf5', borderColor: '#a7f3d0', borderWidth: 1, borderRadius: 12, padding: 12, marginTop: 8 }}>
            <Text style={[shared.body, a, { fontWeight: '700' }]}>{picked.mimeType?.startsWith('video') ? t('videoAttached') : t('imageAttached')}</Text>
          </View>
        ) : null}
        {picked && isImagePicked ? <Image source={{ uri: picked.uri }} style={{ width: '100%', height: 200, borderRadius: 12, marginTop: 8 }} resizeMode="cover" /> : null}
        {picked && isImagePicked ? (
          <View style={{ marginTop: 12, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 12 }}>
            <Text style={[shared.h3, a]}>{t('editPhoto')}</Text>
            <View style={[{ flexWrap: 'wrap', gap: 8, marginTop: 8, alignItems: 'center' }, rowDir(rtl)]}>
              <TouchableOpacity style={[shared.btnSecondary, { opacity: editBusy ? 0.6 : 1 }]} disabled={editBusy} onPress={() => applyPhotoEdit([{ rotate: 90 }])}>
                <View style={[{ alignItems: 'center', gap: 6 }, rowDir(rtl)]}>
                  <Ionicons name="refresh-outline" size={16} color={colors.primaryGrad} />
                  <Text style={shared.btnSecondaryText}>{t('rotatePhoto')}</Text>
                </View>
              </TouchableOpacity>
              <TouchableOpacity style={[shared.btnSecondary, { opacity: editBusy ? 0.6 : 1 }]} disabled={editBusy} onPress={() => applyPhotoEdit([{ flip: ImageManipulator.FlipType.Horizontal }])}>
                <View style={[{ alignItems: 'center', gap: 6 }, rowDir(rtl)]}>
                  <Ionicons name="swap-horizontal-outline" size={16} color={colors.primaryGrad} />
                  <Text style={shared.btnSecondaryText}>{t('flipPhoto')}</Text>
                </View>
              </TouchableOpacity>
              <TouchableOpacity style={shared.btnSecondary} disabled={editBusy} onPress={resetPhoto}>
                <Text style={shared.btnSecondaryText}>{t('resetEdits')}</Text>
              </TouchableOpacity>
              {editBusy ? <ActivityIndicator color={colors.primary} /> : null}
            </View>
            <Text style={[shared.small, a, { marginTop: 10 }]}>{t('cropLabel')}</Text>
            <View style={[{ flexWrap: 'wrap', gap: 8, marginTop: 6 }, rowDir(rtl)]}>
              {CROP_CHOICES.map((c) => (
                <TouchableOpacity key={c} style={[shared.chip, { paddingVertical: 8, paddingHorizontal: 14 }, cropSel === c && shared.chipActive]} disabled={editBusy} onPress={() => cropTo(c)}>
                  <Text style={[shared.chipText, { fontSize: 13 }, cropSel === c && shared.chipTextActive]}>{c === 'original' ? t('cropOriginal') : c}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        ) : null}
        {picked && isVideoPicked ? (
          <View style={{ marginTop: 8 }}>
            <CutPreviewPlayer
              uri={picked.uri}
              start={cutStart}
              end={cutEnd}
              previewLabel={t('previewSelection')}
              onDuration={(sec) => { if (vidDur <= 0) { setVidDur(sec); setCutEnd(sec); } }}
            />
            {vidDur > 0 ? (
              <View style={{ marginTop: 12, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 12 }}>
                <Text style={[shared.h3, a]}>{t('videoCut')}</Text>
                <Text style={[shared.small, a, { marginTop: 4 }]}>{t('cutHint')}</Text>
                {([
                  { label: t('cutStart'), value: cutStart, bump: bumpStart },
                  { label: t('cutEnd'), value: cutEnd, bump: bumpEnd },
                ] as const).map((row) => (
                  <View key={row.label} style={[{ alignItems: 'center', justifyContent: 'space-between', marginTop: 10 }, rowDir(rtl)]}>
                    <Text style={[shared.body, a]}>{row.label}</Text>
                    <View style={[{ alignItems: 'center', gap: 10 }, rowDir(rtl)]}>
                      <TouchableOpacity
                        style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: colors.soft, borderWidth: 1, borderColor: '#c7d2fe', alignItems: 'center', justifyContent: 'center' }}
                        onPress={() => row.bump(-0.5)} accessibilityLabel={`${row.label} -0.5s`}
                      >
                        <Ionicons name="remove" size={18} color={colors.primaryGrad} />
                      </TouchableOpacity>
                      <Text style={{ fontWeight: '700', fontSize: 15, color: colors.text, minWidth: 54, textAlign: 'center' }}>{formatTime(row.value)}</Text>
                      <TouchableOpacity
                        style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: colors.soft, borderWidth: 1, borderColor: '#c7d2fe', alignItems: 'center', justifyContent: 'center' }}
                        onPress={() => row.bump(0.5)} accessibilityLabel={`${row.label} +0.5s`}
                      >
                        <Ionicons name="add" size={18} color={colors.primaryGrad} />
                      </TouchableOpacity>
                    </View>
                  </View>
                ))}
                {hasCut ? (
                  <TouchableOpacity style={[shared.btnSecondary, { marginTop: 12, alignSelf: 'flex-start' }]} onPress={clearCut}>
                    <Text style={shared.btnSecondaryText}>{t('clearCut')}</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            ) : null}
          </View>
        ) : null}
        <View style={[{ alignItems: 'center', justifyContent: 'space-between', marginTop: 16 }, rowDir(rtl)]}>
          <View style={{ flex: 1 }}><Text style={[shared.h3, a]}>{t('anonToggle')}</Text><Text style={[shared.small, a]}>{t('anonToggleHint')}</Text></View>
          <Switch value={forcedAnon ? true : anon} onValueChange={setAnon} disabled={forcedAnon} trackColor={{ true: colors.primary }} />
        </View>
        {status ? <Text style={[isError ? shared.error : shared.ok, a, { marginTop: 10 }]}>{status}</Text> : null}
        <TouchableOpacity style={[shared.btnPrimary, { marginTop: 14, opacity: publishing ? 0.6 : 1 }]} disabled={publishing} onPress={publish}>
          <Text style={shared.btnPrimaryText}>{publishing ? t('publishing') : t('publish')}</Text>
        </TouchableOpacity>
        {publishing ? <ActivityIndicator color={colors.primary} /> : null}
      </View>
      <View style={shared.card}>
        <Text style={[shared.h2, a]}>{t('remindersTitle')}</Text>
        <Text style={[shared.muted, a]}>{t('remindersSub')}</Text>
        {[t('reminder1'), t('reminder2'), t('reminder3'), t('reminder4')].map((r) => <Text key={r} style={[shared.body, a]}>• {r}</Text>)}
        {(!user || forcedAnon) ? <Text style={[shared.small, a, { marginTop: 10 }]}>{t('guestNote')}</Text> : null}
        <Text style={[shared.error, a, { marginTop: 10 }]}>{t('crisis')}</Text>
      </View>
      <Text style={[shared.small, { textAlign: 'center', marginTop: 4 }]}>Build 2026-10-26 • menu-fix-5</Text>
    </ScrollView>
  );
}
