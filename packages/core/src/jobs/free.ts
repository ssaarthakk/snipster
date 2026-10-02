// A finished job's big files: the source video and its audio tracks (15–20 GB for a long stream).
// The Shorts, thumbnails, edit plans and analysis are small and stay.
import { rm, stat } from 'node:fs/promises';
import { join } from 'node:path';

const SOURCE_FILES = ['source.mp4', 'audio_48k.wav', 'audio.wav'];

// Returns the bytes freed.
export async function freeSourceFiles(jobDir: string): Promise<number> {
  let freed = 0;
  for (const name of SOURCE_FILES) {
    const path = join(jobDir, name);
    const size = await stat(path).then(
      (s) => s.size,
      () => 0,
    );
    await rm(path, { force: true });
    freed += size;
  }
  return freed;
}
