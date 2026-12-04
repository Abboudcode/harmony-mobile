import { StyleSheet } from 'react-native';
export const colors = {
  primary: '#4b6fff', primaryGrad: '#4f46e5', bg: '#f5f7fb', card: '#ffffff',
  text: '#111827', muted: '#6b7280', border: '#e5e7eb', accent: '#10b981', danger: '#ef4444',
  soft: '#eef2ff', dark1: '#050817', dark2: '#0f172a',
};
export const shared = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 14 },
  card: { backgroundColor: colors.card, borderRadius: 18, borderWidth: 1, borderColor: colors.border, padding: 16 },
  h1: { fontSize: 26, fontWeight: '700', color: colors.text, lineHeight: 32 },
  h2: { fontSize: 19, fontWeight: '700', color: colors.text },
  h3: { fontSize: 16, fontWeight: '600', color: colors.text },
  body: { fontSize: 15, color: colors.text, lineHeight: 22 },
  muted: { fontSize: 14, color: colors.muted, lineHeight: 20 },
  small: { fontSize: 12, color: colors.muted },
  btnPrimary: { backgroundColor: colors.primary, borderRadius: 999, paddingVertical: 12, paddingHorizontal: 18, alignItems: 'center' },
  btnPrimaryText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  btnSecondary: { backgroundColor: colors.soft, borderRadius: 999, paddingVertical: 10, paddingHorizontal: 16, alignItems: 'center', borderWidth: 1, borderColor: '#c7d2fe' },
  btnSecondaryText: { color: colors.primaryGrad, fontWeight: '600', fontSize: 14 },
  btnDangerText: { color: colors.danger, fontWeight: '600', fontSize: 14 },
  input: { backgroundColor: '#fff', borderWidth: 1, borderColor: colors.border, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: colors.text },
  chip: { paddingVertical: 6, paddingHorizontal: 12, borderRadius: 999, backgroundColor: colors.soft, borderWidth: 1, borderColor: '#c7d2fe' },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { color: colors.primaryGrad, fontWeight: '600', fontSize: 13 },
  chipTextActive: { color: '#fff' },
  tag: { alignSelf: 'flex-start', backgroundColor: colors.soft, borderRadius: 999, paddingVertical: 3, paddingHorizontal: 9 },
  tagText: { color: colors.primaryGrad, fontSize: 12, fontWeight: '700' },
  error: { color: colors.danger, fontSize: 14 },
  ok: { color: colors.accent, fontSize: 14, fontWeight: '600' },
});
export function align(rtl: boolean) { return { textAlign: rtl ? ('right' as const) : ('left' as const), writingDirection: rtl ? ('rtl' as const) : ('ltr' as const) }; }
export function rowDir(rtl: boolean) { return { flexDirection: rtl ? ('row-reverse' as const) : ('row' as const) }; }
