// A "heavy tripod" camera over the action centres (13i, ported from openshorts' SmoothedCameraman).
// Pure. The crop starts on the action, holds still while it stays near the centre, pans at a capped
// speed when it leaves, and ignores a one-off jump. Each call is one stretch without a cut.
import type { PanKey } from '@snipster/shared';

// Source pixels: the crop's width and the frame's.
type PanView = { readonly cropW: number; readonly frameW: number };

export const SAMPLE_S = 0.1;
const DEADZONE = 0.25;
// Pan speeds in frame widths per second. ponytail: openshorts' 3 and 15 px per frame on a 1080p
// source; tune on the first GTA Shorts.
const SLOW = 0.05;
const FAST = 0.25;
// A target this far away (in crop widths) is panned to fast.
const FAR = 0.5;
// A jump must show up in this many samples in a row before the crop follows.
const CONFIRM = 3;

type State = { current: number; target: number; pending: number | null; count: number };

// A new target outside the deadzone counts only once it repeats CONFIRM times in a row.
function retarget(state: State, next: number, deadzone: number): void {
  if (Math.abs(next - state.target) <= deadzone) {
    state.pending = null;
    state.count = 0;
    return;
  }
  const same = state.pending !== null && Math.abs(next - state.pending) <= deadzone;
  state.pending = same ? state.pending : next;
  state.count = same ? state.count + 1 : 1;
  if (state.count >= CONFIRM) {
    state.target = next;
    state.pending = null;
    state.count = 0;
  }
}

function move(state: State, { cropW, frameW }: PanView, deadzone: number): void {
  const diff = state.target - state.current;
  if (Math.abs(diff) <= deadzone) {
    return;
  }
  const speed = (Math.abs(diff) > FAR * cropW ? FAST : SLOW) * frameW * SAMPLE_S;
  // Never past the target.
  state.current += Math.sign(diff) * Math.min(speed, Math.abs(diff));
}

// The crop's centre at each sample's target (source px), kept inside the frame.
export function tripod(targets: readonly number[], view: PanView): number[] {
  const deadzone = DEADZONE * view.cropW;
  const half = view.cropW / 2;
  const inside = (x: number) => Math.min(Math.max(x, half), view.frameW - half);
  const first = inside(targets[0] ?? view.frameW / 2);
  const state: State = { current: first, target: first, pending: null, count: 0 };
  return targets.map((target) => {
    retarget(state, inside(target), deadzone);
    move(state, view, deadzone);
    return state.current;
  });
}

// Crop x keys at piece-local times (one per sample), keeping only where the pan changes speed
// (within 1 px). The centres are already inside the frame.
export function panKeys(centres: readonly number[], cropW: number): PanKey[] {
  const keys = centres.map((c, i) => ({
    clipT: Math.round(i * SAMPLE_S * 1000) / 1000,
    x: Math.round(c - cropW / 2),
  }));
  return keys.filter((key, i) => {
    const before = keys[i - 1];
    const after = keys[i + 1];
    if (!before || !after) {
      return true;
    }
    const along = (key.clipT - before.clipT) / (after.clipT - before.clipT);
    return Math.abs(before.x + along * (after.x - before.x) - key.x) > 1;
  });
}
