import type { User } from '@supabase/supabase-js';
import { supabase, SUPABASE_URL } from './supabase';

// Ported from original/site-utils.js, expanded for phone libraries:
// iPhone videos arrive as video/quicktime (.mov) and iPhone photos can
// report extra types — rejecting those silently dropped the attachment.
export const fileTypes: Record<string, string> = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif',
  'video/mp4': 'mp4', 'video/webm': 'webm', 'video/ogg': 'ogv',
  'video/quicktime': 'mov', 'video/mov': 'mov', 'video/x-m4v': 'm4v', 'video/3gpp': '3gp',
};

export const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024;

export function normalizeMime(mime: string | undefined | null): string {
  return String(mime || '').toLowerCase().split(';')[0].trim();
}

const EXT_MIME: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif',
  mp4: 'video/mp4', m4v: 'video/x-m4v', mov: 'video/quicktime', webm: 'video/webm', ogv: 'video/ogg', '3gp': 'video/3gpp',
};

export function inferMime(nameOrUri: string | undefined | null, fallback: string): string {
  const clean = String(nameOrUri || '').split('?')[0].split('#')[0];
  const ext = clean.includes('.') ? clean.split('.').pop()!.toLowerCase() : '';
  return EXT_MIME[ext] || fallback;
}

export function validateFile(mime: string | undefined | null, size: number | undefined | null): string | null {
  const m = normalizeMime(mime);
  if (!m || !fileTypes[m]) return 'fileType';
  // The picker does not always report a size (notably iOS videos). A missing
  // size is NOT an error — the real size is checked after the file is read,
  // before upload, in ShareScreen.publish.
  if (typeof size === 'number' && size > 0 && size > MAX_ATTACHMENT_BYTES) return 'fileSize';
  return null;
}

export function safeMediaURL(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const u = new URL(value);
    const base = new URL(SUPABASE_URL);
    if (u.protocol !== 'https:' || u.origin !== base.origin || u.username || u.password) return null;
    const ok = ['/storage/v1/object/public/media/', '/storage/v1/object/public/story-media/'].some((p) => u.pathname.startsWith(p));
    return ok ? u.href : null;
  } catch { return null; }
}

let guestPending: Promise<User> | null = null;
export async function ensureContributor(): Promise<User> {
  if (guestPending) return guestPending;
  guestPending = (async () => {
    const { data, error } = await supabase.auth.getSession();
    if (error) throw error;
    if (data.session?.user) return data.session.user;
    const result = await supabase.auth.signInAnonymously();
    if (result.error) throw new Error('GUEST_UNAVAILABLE');
    if (!result.data?.user) throw new Error('Could not start guest access. Try again.');
    return result.data.user;
  })();
  try { return await guestPending; } finally { guestPending = null; }
}

// Friends/search need a public profiles row: auth.users is private, so we
// mirror id + display name into public.profiles. Fails quietly when the
// social-features SQL has not been run yet (table missing).
export async function syncMyProfile(user: User | null, nameOverride?: string): Promise<void> {
  if (!user || (user as any).is_anonymous) return;
  try {
    const name = String(nameOverride || user.user_metadata?.display_name || 'Member').trim() || 'Member';
    await supabase.from('profiles').upsert(
      { id: user.id, display_name: name.slice(0, 60), updated_at: new Date().toISOString() },
      { onConflict: 'id' },
    );
  } catch { /* social features not set up yet */ }
}

export function uuid(): string {
  // RFC4122-ish without extra deps
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}
export function escapePathPart(s: string): string {
  return String(s || '').split('/').join('_').split('\\').join('_').split('..').join('_');
}
