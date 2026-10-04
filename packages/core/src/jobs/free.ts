// A finished job's big files: the source video (or a link's audio download and video sections,
// Phase 9) and its audio tracks. The Shorts, thumbnails, edit plans and analysis are small and stay.
import { readdir, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';

const SOURCE_FILES = ['source.mp4', 'source-audio.m4a', 'audio_48k.wav', 'audio.wav'];
const SECTIONS_DIR = 'video';

// The downloaded video sections, or none (a full-mode job, or already freed).
async function sectionFiles(jobDir: string): Promise<string[]> {
  try {
    return (await readdir(join(jobDir, SECTIONS_DIR))).map((name) => join(SECTIONS_DIR, name));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return [];
    }
    throw error;
  }
}

// Returns the bytes freed.
export async function freeSourceFiles(jobDir: string): Promise<number> {
  let freed = 0;
  for (const name of [...SOURCE_FILES, ...(await sectionFiles(jobDir))]) {
    const path = join(jobDir, name);
    const size = await stat(path).then(
      (s) => s.size,
      () => 0,
    );
    await rm(path, { force: true });
    freed += size;
  }
  await rm(join(jobDir, SECTIONS_DIR), { recursive: true, force: true });
  return freed;
}
