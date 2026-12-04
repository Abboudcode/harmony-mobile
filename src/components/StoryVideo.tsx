import React from 'react';
import { StyleSheet } from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useTrimPlayback, validTrim } from '../trim';

export default function StoryVideo({ uri, trimStart, trimEnd }: {
  uri: string;
  trimStart?: number | null;
  trimEnd?: number | null;
}) {
  const player = useVideoPlayer(uri, (p) => { p.loop = false; });
  // Story page behavior: play only the cut, pause at trim_end.
  useTrimPlayback(player, validTrim(trimStart, trimEnd), 'pause');
  return <VideoView player={player} style={styles.video} nativeControls contentFit="contain" fullscreenOptions={{ enable: true }} />;
}
const styles = StyleSheet.create({ video: { width: '100%', height: 260, borderRadius: 12, backgroundColor: '#000' } });
