import { useEffect, useRef } from 'react';
import type { VideoPlayer } from 'expo-video';

// Shared video-cut ("trim") support. The stories table gains optional
// trim_start / trim_end columns (seconds, float; NULL = uncut). A trim is
// valid only when both are set and trim_end > trim_start. Everywhere a
// story video plays, a valid trim means: start at trim_start, and either
// loop back to trim_start at trim_end (feeds) or pause at trim_end
// (story page). No trim = no behavior change.

export type TrimRange = { start: number; end: number };

export function validTrim(start: number | null | undefined, end: number | null | undefined): TrimRange | null {
  if (typeof start !== 'number' || typeof end !== 'number') return null;
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
  if (start < 0 || end <= start) return null;
  return { start, end };
}

// "0:05", "1:05", "0:05.5" — m:ss with a tenths digit when the value is
// not a whole second (cut steppers move in 0.5s steps).
export function formatTime(sec: number): string {
  const s = Math.max(0, sec);
  const m = Math.floor(s / 60);
  const rem = s - m * 60;
  const whole = Math.floor(rem);
  const tenths = Math.round((rem - whole) * 10);
  const base = `${m}:${whole < 10 ? '0' : ''}${whole}`;
  return tenths > 0 ? `${base}.${tenths}` : base;
}

// Keeps a player's playback inside the trim range.
// mode 'loop': reaching trim_end seeks back to trim_start and keeps playing.
// mode 'pause': reaching trim_end pauses exactly at trim_end.
export function useTrimPlayback(player: VideoPlayer, trim: TrimRange | null, mode: 'loop' | 'pause') {
  const trimRef = useRef<TrimRange | null>(trim);
  trimRef.current = trim;
  const modeRef = useRef(mode);
  modeRef.current = mode;

  useEffect(() => {
    if (!trim) return;
    let disposed = false;
    try { player.timeUpdateEventInterval = 0.2; } catch {}

    const seekToStart = () => {
      const tr = trimRef.current;
      if (!tr || disposed) return;
      try {
        const ct = player.currentTime;
        if (!Number.isFinite(ct) || ct < tr.start - 0.05 || ct >= tr.end) player.currentTime = tr.start;
      } catch {}
    };

    // Seek as soon as the source is ready, and immediately in case it
    // already was by the time this effect ran.
    let loadSub: { remove: () => void } | null = null;
    let timeSub: { remove: () => void } | null = null;
    let endSub: { remove: () => void } | null = null;
    try { loadSub = player.addListener('sourceLoad', () => seekToStart()); } catch {}
    try {
      timeSub = player.addListener('timeUpdate', ({ currentTime }) => {
        const tr = trimRef.current;
        if (!tr || disposed) return;
        try {
          if (currentTime < tr.start - 0.35) {
            // Native looping (or a user seek) landed before the cut: jump in.
            player.currentTime = tr.start;
          } else if (currentTime >= tr.end - 0.04) {
            if (modeRef.current === 'loop') {
              player.currentTime = tr.start;
              if (!player.playing) player.play();
            } else {
              player.currentTime = tr.end;
              player.pause();
            }
          }
        } catch {}
      });
    } catch {}
    try {
      endSub = player.addListener('playToEnd', () => {
        const tr = trimRef.current;
        if (!tr || disposed) return;
        // Only reachable when trim_end >= the file's real end.
        try {
          if (modeRef.current === 'loop') { player.currentTime = tr.start; player.play(); }
          else player.pause();
        } catch {}
      });
    } catch {}
    seekToStart();

    return () => {
      disposed = true;
      try { loadSub?.remove(); } catch {}
      try { timeSub?.remove(); } catch {}
      try { endSub?.remove(); } catch {}
      try { player.timeUpdateEventInterval = 0; } catch {}
    };
  }, [player, trim?.start, trim?.end]); // eslint-disable-line react-hooks/exhaustive-deps
}
