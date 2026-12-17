export async function readFrameTimes(file: Blob): Promise<number[]> {
  const { ALL_FORMATS, BlobSource, EncodedPacketSink, Input } = await import('mediabunny');
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) throw new Error('В файле не найдена видеодорожка');
    const sink = new EncodedPacketSink(track);
    const times: number[] = [];
    for await (const packet of sink.packets(undefined, undefined, { metadataOnly: true })) {
      if (Number.isFinite(packet.timestamp) && packet.timestamp >= 0) times.push(packet.timestamp);
      if (times.length > 200000) throw new Error('Видео слишком длинное для покадровой навигации');
    }
    times.sort((a, b) => a - b);
    const unique = times.filter((value, index) => index === 0 || value > times[index - 1]);
    if (!unique.length) throw new Error('Не удалось прочитать метки кадров');
    return unique;
  } finally { input.dispose(); }
}

export function nextFrameTime(times: number[], time: number, direction: -1 | 1): number {
  if (!times.length) return time;
  let nearest = 0;
  for (let i = 1; i < times.length; i++) {
    if (Math.abs(times[i] - time) < Math.abs(times[nearest] - time)) nearest = i;
  }
  return times[Math.max(0, Math.min(times.length - 1, nearest + direction))];
}
