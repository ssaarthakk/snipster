// Where a downloaded section sits in the stream (Phase 9): its sound is matched against the
// stream's own audio by cross-correlation. A section is cut at the nearest keyframe, so its real
// start can be off by a few seconds from the one asked for, and lips must stay in sync. Pure.

// Mono, 8 kHz: plenty to match speech and game sound, and the transforms stay small.
export const ALIGN_RATE = 8000;

type Complex = { readonly re: Float64Array; readonly im: Float64Array };

const swap = (v: Float64Array, i: number, j: number) => {
  const t = v[i] ?? 0;
  v[i] = v[j] ?? 0;
  v[j] = t;
};

function bitReverse({ re, im }: Complex): void {
  for (let i = 1, j = 0; i < re.length; i++) {
    let bit = re.length >> 1;
    for (; j & bit; bit >>= 1) {
      j ^= bit;
    }
    j ^= bit;
    if (i < j) {
      swap(re, i, j);
      swap(im, i, j);
    }
  }
}

// In-place iterative radix-2 FFT (power-of-two length); `invert` without scaling. The sines and
// cosines are computed once per call, and the inner loop uses plain numbers: it runs millions of
// times per section.
function fft({ re, im }: Complex, invert: boolean): void {
  const n = re.length;
  const sign = invert ? 1 : -1;
  const cos = Float64Array.from({ length: n / 2 }, (_, k) => Math.cos((2 * Math.PI * k) / n));
  const sin = Float64Array.from(
    { length: n / 2 },
    (_, k) => sign * Math.sin((2 * Math.PI * k) / n),
  );
  bitReverse({ re, im });
  for (let size = 2; size <= n; size <<= 1) {
    const half = size / 2;
    const stride = n / size;
    for (let i = 0; i < n; i += size) {
      for (let k = 0; k < half; k++) {
        const [a, b, w] = [i + k, i + k + half, k * stride];
        const [wr, wi] = [cos[w] ?? 1, sin[w] ?? 0];
        const br = re[b] ?? 0;
        const bi = im[b] ?? 0;
        const xr = br * wr - bi * wi;
        const xi = br * wi + bi * wr;
        re[b] = (re[a] ?? 0) - xr;
        im[b] = (im[a] ?? 0) - xi;
        re[a] = (re[a] ?? 0) + xr;
        im[a] = (im[a] ?? 0) + xi;
      }
    }
  }
}

// `lag`: where `piece` starts in `reference` (in samples); `score`: the normalized correlation
// there, 1 for identical sound, near 0 for unrelated sound.
export function crossCorrelate(piece: Float32Array, reference: Float32Array) {
  const n = 2 ** Math.ceil(Math.log2(piece.length + reference.length));
  const [ar, ai, br, bi] = [
    new Float64Array(n),
    new Float64Array(n),
    new Float64Array(n),
    new Float64Array(n),
  ];
  ar.set(reference);
  br.set(piece);
  fft({ re: ar, im: ai }, false);
  fft({ re: br, im: bi }, false);
  // reference × conj(piece): its inverse is the correlation at every lag.
  for (let i = 0; i < n; i++) {
    const [r1, i1, r2, i2] = [ar[i] ?? 0, ai[i] ?? 0, br[i] ?? 0, bi[i] ?? 0];
    ar[i] = r1 * r2 + i1 * i2;
    ai[i] = i1 * r2 - r1 * i2;
  }
  fft({ re: ar, im: ai }, true);
  // Energy of each reference window, from a running sum of squares.
  const squares = new Float64Array(reference.length + 1);
  reference.forEach((v, i) => {
    squares[i + 1] = (squares[i] ?? 0) + v * v;
  });
  const pieceNorm = Math.sqrt(piece.reduce((sum, v) => sum + v * v, 0));
  let best = { lag: 0, score: -1 };
  for (let lag = 0; lag + piece.length <= reference.length; lag++) {
    const energy = (squares[lag + piece.length] ?? 0) - (squares[lag] ?? 0);
    const score = (ar[lag] ?? 0) / n / (pieceNorm * Math.sqrt(energy) || 1);
    if (score > best.score) {
      best = { lag, score };
    }
  }
  return best;
}
