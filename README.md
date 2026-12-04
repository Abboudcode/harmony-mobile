# Harmony Community — Mobile App (Android + iOS)

A complete Expo / React Native (TypeScript) mobile version of the **Harmony Community** website. One codebase runs on both Android and iOS, and it uses the **same live Supabase project** as the website — so stories, comments and accounts are shared between web and mobile.

## What it is

- **Home** — hero ("You're not alone with family problems"), category chips (Kids / Teens / Adult / Marriage / Finance) that jump to filtered Stories, and the website's 3 "How Harmony will work" steps.
- **Stories** — latest 60 stories from Supabase, pull-to-refresh, filter pills, cards with category, title, snippet, date and Anonymous/name.
- **Story detail** — full story, image / video (expo-video, native controls), device-local reactions (👍 ❤️ 🤝 🫂, AsyncStorage key `harmony_reactions_story_<id>`), comments (30 at a time, Load more), owner edit/delete for own stories and comments.
- **Share** — title (≤160), story (≤10,000), category picker, "Post as Anonymous" switch, optional image/video attachment (validated: JPG/PNG/WebP/GIF/MP4/WebM/Ogg, ≤20 MB; uploads to the `media` bucket, falling back to `story-media`), gentle reminders + crisis note.
- **Account** — create account, resend confirmation, sign in, forgot password, sign out, and a "Set new password" recovery form (also opened automatically on a `PASSWORD_RECOVERY` auth event).
- **Info** — About, FAQ and Contact with the website's actual text. The contact form is honestly labelled a demo (it does not send; draft stays visible) with a `mailto: hello@harmony.community` link.
- **Language** — full English / Arabic dictionary for all UI strings, persisted in AsyncStorage (`harmony_lang`, same key as the website), RTL-aware layout when Arabic is active. Default: English.
- **Theme** — primary `#4b6fff`, dark header `#050817 → #0f172a`, background `#f5f7fb`, white cards (radius 18), accent `#10b981`.

Guest posting works exactly like the website: browsing never creates an identity — a Supabase anonymous session is created **only** when a story or comment is submitted (`ensureContributor`).

## Run it (development)

```bash
cd ~/workspace/harmony/mobile
npm install
npx expo start
```

Then open it in **Expo Go** (scan the QR code with the Expo Go app on Android or iOS), or press `a` / `i` for an emulator/simulator, or `w` for web.

## Build for Android

Uses [EAS Build](https://docs.expo.dev/build/introduction/) (no local Android Studio needed):

```bash
npm install -g eas-cli   # or use: npx eas-cli@latest
eas login
eas build -p android --profile preview    # installable APK (internal testing)
eas build -p android --profile production # AAB for Google Play
```

## Build for iOS

```bash
eas build -p ios --profile preview    # internal / TestFlight-style build
eas build -p ios --profile production # App Store build
```

> iOS builds and App Store submission require a paid **Apple Developer account** ($99/year). EAS will walk you through signing credentials on the first iOS build.

Build profiles live in `eas.json`: `development` (dev client), `preview` (APK on Android), `production` (AAB on Android, auto-incremented version).

## One Supabase step for guest posting

So guests can post stories/comments without an account (same as the website):

1. In the Supabase dashboard for the project → **Authentication → Providers / Sign In Methods**, enable **Anonymous Sign-Ins**.
2. Run `../original/supabase_guest_access.sql` in the Supabase SQL editor (if not already applied for the website).

No other backend setup is needed — the app points at the website's existing project (`https://ndqhfftzumulkydznwgf.supabase.co`, publishable key in `src/supabase.ts`, copied from `../original/site-config.js`), tables `stories` / `story_comments`, and storage buckets `media` / `story-media`.

## Verify

```bash
npx tsc --noEmit        # typecheck
npx expo export --platform web   # bundle check
npx expo config         # resolved app config
```
