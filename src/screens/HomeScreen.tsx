import React from 'react';
import { ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { AppCtx } from '../types';
import { CATEGORIES } from '../i18n';
import { shared, align, rowDir, colors } from '../theme';

type IoniconName = React.ComponentProps<typeof Ionicons>['name'];
const TILES: Record<string, { icon: IoniconName }> = {
  Kids: { icon: 'happy-outline' },
  Teens: { icon: 'headset-outline' },
  Adult: { icon: 'leaf-outline' },
  Marriage: { icon: 'heart-outline' },
  Finance: { icon: 'wallet-outline' },
};
const INK = '#0f172a';
const SUB = '#475569';
const ACCENT = '#4338ca';

export default function HomeScreen({ ctx }: { ctx: AppCtx }) {
  const { t, rtl } = ctx; const a = align(rtl);
  return (
    <ScrollView style={shared.screen} contentContainerStyle={[shared.content, { gap: 18 }]}>
      {/* Hero — clean, restrained, professional */}
      <View style={{ paddingTop: 6 }}>
        <View style={{ flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 7, alignSelf: rtl ? 'flex-end' : 'flex-start', backgroundColor: '#fff', borderWidth: 1, borderColor: colors.border, borderRadius: 999, paddingVertical: 5, paddingHorizontal: 11 }}>
          <View style={{ width: 7, height: 7, borderRadius: 999, backgroundColor: '#10b981' }} />
          <Text style={{ color: SUB, fontSize: 12, fontWeight: '600' }}>{t('heroBadge')}</Text>
        </View>
        <Text style={[{ color: INK, fontSize: 26, fontWeight: '700', lineHeight: 33, marginTop: 14 }, a]}>{t('heroTitle')}</Text>
        <Text style={[{ color: SUB, fontSize: 15, lineHeight: 23, marginTop: 8 }, a]}>{t('heroSub')}</Text>

        <TouchableOpacity style={{ backgroundColor: ACCENT, borderRadius: 12, height: 50, alignItems: 'center', justifyContent: 'center', marginTop: 18 }} onPress={() => ctx.go('share')}>
          <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: '#fff', fontWeight: '700', fontSize: 15, paddingHorizontal: 16 }}>{t('shareMyStory')}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={{ backgroundColor: '#fff', borderWidth: 1, borderColor: '#c7d2fe', borderRadius: 12, height: 50, alignItems: 'center', justifyContent: 'center', marginTop: 10 }} onPress={() => ctx.go('stories')}>
          <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: ACCENT, fontWeight: '700', fontSize: 15, paddingHorizontal: 16 }}>{t('readStories')}</Text>
        </TouchableOpacity>

        <View style={{ marginTop: 16, gap: 8 }}>
          {[t('heroMeta1'), t('heroMeta2')].map((m) => (
            <View key={m} style={[{ alignItems: 'center', gap: 8 }, rowDir(rtl)]}>
              <Ionicons name="checkmark-circle" size={17} color={ACCENT} />
              <Text style={[{ color: SUB, fontSize: 13.5, flex: 1 }, a]}>{m}</Text>
            </View>
          ))}
        </View>
      </View>

      <View style={{ height: 1, backgroundColor: colors.border }} />

      {/* Browse by topic */}
      <View>
        <Text style={[shared.h2, a]}>{t('browseTitle')}</Text>
        <Text style={[shared.muted, a]}>{t('browseSub')}</Text>
        <View style={[{ flexWrap: 'wrap', gap: 10, marginTop: 10 }, rowDir(rtl)]}>
          {CATEGORIES.map((c) => (
            <TouchableOpacity key={c} style={{ width: '47.5%', flexGrow: 1, backgroundColor: '#fff', borderRadius: 14, borderWidth: 1, borderColor: colors.border, paddingVertical: 15, paddingHorizontal: 12, alignItems: 'center' }} onPress={() => ctx.go('stories', { category: c })}>
              <View style={{ backgroundColor: '#eef2ff', borderRadius: 999, padding: 9 }}>
                <Ionicons name={TILES[c].icon} size={21} color={ACCENT} />
              </View>
              <Text style={[shared.h3, { marginTop: 7, fontSize: 15 }]}>{t(c)}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      {/* Reels promo — plain card */}
      <TouchableOpacity style={[shared.card, { flexDirection: rtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 12, paddingVertical: 14 }]} onPress={() => ctx.go('reels')} activeOpacity={0.8}>
        <View style={{ backgroundColor: '#eef2ff', borderRadius: 999, padding: 10 }}>
          <Ionicons name="play" size={19} color={ACCENT} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[shared.h3, a, { fontSize: 15 }]}>{t('reelsPromoTitle')}</Text>
          <Text style={[shared.small, a, { marginTop: 2, fontSize: 12.5 }]}>{t('reelsPromoSub')}</Text>
        </View>
        <Ionicons name={rtl ? 'chevron-back' : 'chevron-forward'} size={19} color={SUB} />
      </TouchableOpacity>

      {/* Peek preview */}
      <View style={shared.card}>
        <Text style={[shared.h3, a]}>{t('peekTitle')}</Text>
        <Text style={[shared.muted, a]}>{t('peekSub')}</Text>
        <View style={{ backgroundColor: '#f8fafc', borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 13, marginTop: 10 }}>
          <View style={shared.tag}><Text style={shared.tagText}>{t('Kids')}</Text></View>
          <Text style={[shared.h3, a, { marginTop: 8 }]}>{t('previewTitle')}</Text>
          <Text style={[shared.muted, a]}>{t('previewBody')}</Text>
          <Text style={{ fontSize: 15, marginTop: 9 }}>👍 ❤️ 🤝 🫂</Text>
          <View style={[{ justifyContent: 'space-between', marginTop: 5 }, rowDir(rtl)]}><Text style={shared.small}>{t('previewRelated')}</Text><Text style={shared.small}>{t('previewReplies')}</Text></View>
        </View>
      </View>

      {/* How it works */}
      <View>
        <Text style={[shared.h2, a]}>{t('howTitle')}</Text>
        <Text style={[shared.muted, a]}>{t('howSub')}</Text>
      </View>
      {([1, 2, 3] as const).map((n) => (
        <View key={n} style={[shared.card, { marginTop: -6 }]}>
          <View style={[{ alignItems: 'center', gap: 11 }, rowDir(rtl)]}>
            <View style={{ width: 28, height: 28, borderRadius: 999, backgroundColor: INK, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: '#fff', fontWeight: '700', fontSize: 13 }}>{n}</Text>
            </View>
            <Text style={[shared.h3, a, { flex: 1, fontSize: 15.5 }]}>{t(n === 1 ? 'step1Title' : n === 2 ? 'step2Title' : 'step3Title')}</Text>
          </View>
          <Text style={[shared.muted, a, { marginTop: 7 }]}>{t(n === 1 ? 'step1Text' : n === 2 ? 'step2Text' : 'step3Text')}</Text>
        </View>
      ))}
      <Text style={[shared.small, { textAlign: 'center' }]}>{t('footer')}</Text>
    </ScrollView>
  );
}
