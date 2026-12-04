import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';

// ============================================================
// Guideline 1.2 safety tools: objectionable-content filter,
// user blocking, and per-user hidden posts.
//
// Blocks and hides are enforced on this device immediately
// (AsyncStorage + in-memory sets) and synced to Supabase
// (user_blocks / hidden_posts, see add-safety-blocks.sql) when
// signed in. Every Supabase call fails quietly until that SQL
// has been run, exactly like the social features.
// ============================================================

// ---------- Objectionable-content filter ----------
// Word-boundary matching on normalized text, so ordinary words
// that merely contain these letters are not caught.
const BLOCKED_EN = [
  'fuck', 'fucking', 'fucked', 'fucker', 'motherfucker', 'shit', 'bullshit',
  'bitch', 'bastard', 'asshole', 'whore', 'slut', 'dick', 'cock', 'pussy',
  'porn', 'porno', 'pornography', 'nigger', 'nigga', 'faggot', 'retard',
  'cunt', 'penis', 'vagina', 'blowjob', 'handjob', 'masturbate', 'orgasm',
  'pedophile', 'paedophile', 'molest', 'incest', 'bestiality',
];
const BLOCKED_AR = [
  'كس', 'طيز', 'زب', 'نيك', 'شرموطة', 'شرموط', 'قحبة', 'عرص', 'خول',
  'منيوك', 'كسمك', 'كسختك', 'يلعن', 'ابن الكلب', 'وسخ', 'زبالة',
  'جنس', 'اباحي', 'إباحي', 'عاهرة', 'قواد', 'لوطي', 'سحاقية', 'اغتصاب',
];

function normalizeText(s: string): string {
  return ' ' + String(s || '')
    .toLowerCase()
    // Arabic: drop diacritics + tatweel, unify letter forms
    .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
    .replace(/[إأآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[^a-z0-9\u0600-\u06FF]+/g, ' ')
    .trim() + ' ';
}

const BLOCKED_SET = new Set([...BLOCKED_EN, ...BLOCKED_AR].map((w) => normalizeText(w).trim()));

// Returns the blocked word found, or null when the text is clean.
export function findBlockedWord(text: string): string | null {
  const norm = normalizeText(text);
  for (const w of BLOCKED_SET) {
    if (w && norm.includes(' ' + w + ' ')) return w;
  }
  return null;
}

// ---------- Blocks & hidden posts ----------
let blockedSet = new Set<string>();
let hiddenSet = new Set<string>();
let loadedFor: string | null = null;
let loading: Promise<void> | null = null;

const lsKey = (kind: string, uid: string | null) => `harmony_${kind}_${uid || 'guest'}`;

async function readLocal(kind: string, uid: string | null): Promise<Set<string>> {
  try {
    const raw = await AsyncStorage.getItem(lsKey(kind, uid));
    const arr = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(arr) ? arr.map(String) : []);
  } catch { return new Set(); }
}

async function writeLocal(kind: string, uid: string | null, set: Set<string>): Promise<void> {
  try { await AsyncStorage.setItem(lsKey(kind, uid), JSON.stringify([...set])); } catch { /* ignore */ }
}

// Load this user's blocks + hides (local first, then merge server rows).
// Safe to call often: it only hits the network once per user per session.
export async function loadSafety(uid: string | null): Promise<void> {
  if (loadedFor === (uid || 'guest') && !loading) return;
  if (loading) return loading;
  loading = (async () => {
    const key = uid || 'guest';
    const [lb, lh] = await Promise.all([readLocal('blocked', uid), readLocal('hidden', uid)]);
    blockedSet = lb; hiddenSet = lh; loadedFor = key;
    if (uid) {
      try {
        const b = await supabase.from('user_blocks').select('blocked_id').eq('blocker_id', uid);
        if (!b.error && Array.isArray(b.data)) {
          b.data.forEach((r: any) => blockedSet.add(String(r.blocked_id)));
          await writeLocal('blocked', uid, blockedSet);
        }
      } catch { /* table not created yet */ }
      try {
        const h = await supabase.from('hidden_posts').select('story_id').eq('user_id', uid);
        if (!h.error && Array.isArray(h.data)) {
          h.data.forEach((r: any) => hiddenSet.add(String(r.story_id)));
          await writeLocal('hidden', uid, hiddenSet);
        }
      } catch { /* table not created yet */ }
    }
  })();
  try { await loading; } finally { loading = null; }
}

export function isBlockedUser(id: string | null | undefined): boolean {
  return !!id && blockedSet.has(String(id));
}

export function isHiddenStory(id: string | number | null | undefined): boolean {
  return id != null && hiddenSet.has(String(id));
}

export function getBlockedIds(): string[] { return [...blockedSet]; }

export async function blockUser(uid: string | null, blockedId: string): Promise<void> {
  if (!blockedId || blockedId === uid) return;
  blockedSet.add(String(blockedId));
  await writeLocal('blocked', uid, blockedSet);
  if (uid) {
    try { await supabase.from('user_blocks').upsert({ blocker_id: uid, blocked_id: blockedId }, { onConflict: 'blocker_id,blocked_id' }); } catch { /* syncs later */ }
  }
}

export async function unblockUser(uid: string | null, blockedId: string): Promise<void> {
  blockedSet.delete(String(blockedId));
  await writeLocal('blocked', uid, blockedSet);
  if (uid) {
    try { await supabase.from('user_blocks').delete().eq('blocker_id', uid).eq('blocked_id', blockedId); } catch { /* ignore */ }
  }
}

export async function hideStory(uid: string | null, storyId: string | number): Promise<void> {
  hiddenSet.add(String(storyId));
  await writeLocal('hidden', uid, hiddenSet);
  if (uid) {
    try { await supabase.from('hidden_posts').upsert({ user_id: uid, story_id: Number(storyId) }, { onConflict: 'user_id,story_id' }); } catch { /* syncs later */ }
  }
}
