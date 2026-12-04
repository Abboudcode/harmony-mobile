import type { User } from '@supabase/supabase-js';
import type { DictKey, Lang } from './i18n';

export type Story = {
  id: string;
  title: string;
  content: string;
  category: string;
  is_anonymous: boolean;
  created_at: string;
  user_id?: string;
  media_url?: string | null;
  media_type?: string | null;
  // Optional video cut, in seconds (add-story-trim.sql). Both set and
  // trim_end > trim_start = play only that range. Absent/NULL = uncut.
  trim_start?: number | null;
  trim_end?: number | null;
};

export type StoryComment = {
  id: string;
  story_id: string;
  user_id: string;
  body: string;
  is_anonymous: boolean;
  author_name?: string | null;
  created_at: string;
};

export type Profile = {
  id: string;
  display_name: string;
  created_at?: string;
};

export type FriendRequest = {
  id: string;
  requester_id: string;
  addressee_id: string;
  status: 'pending' | 'accepted' | 'declined';
  created_at: string;
};

export type StoryShare = {
  id: string;
  story_id: string;
  from_user_id: string;
  to_user_id: string;
  message?: string | null;
  created_at: string;
  seen_at?: string | null;
};

export type Tab = 'home' | 'stories' | 'reels' | 'share' | 'account' | 'info';

export type AppCtx = {
  lang: Lang;
  rtl: boolean;
  t: (k: DictKey) => string;
  user: User | null;
  setLang: (l: Lang) => void;
  go: (tab: Tab, opts?: { category?: string; story?: Story }) => void;
  openStory: (s: Story) => void;
  initialCategory: string;
  selectedStory: Story | null;
  clearStory: () => void;
  recovery: boolean;
  clearRecovery: () => void;
};

export function authLabel(user: User | null, t: (k: DictKey) => string): string {
  if (!user) return t('notSignedIn');
  if ((user as any).is_anonymous) return t('guest');
  const meta: any = user.user_metadata || {};
  if (meta.always_anonymous) return t('signedInAs') + t('nameHidden');
  return t('signedInAs') + (meta.display_name || t('member'));
}
export function isAnonUser(user: User | null): boolean {
  if (!user) return false;
  return !!(user as any).is_anonymous || !!user.user_metadata?.always_anonymous;
}
