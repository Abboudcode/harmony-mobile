import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';

// Same live Supabase project as the Harmony website.
// Copied exactly from ../original/site-config.js
export const SUPABASE_URL = 'https://ndqhfftzumulkydznwgf.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_GaGYEneIKdnCJCTcslESkg_1fL6EP-K';

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});
