// Small text helpers the screens share.

// "streamers" → "Streamers".
export const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// "12.3 GB", "224 MB".
export const formatBytes = (bytes: number) =>
  bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${Math.round(bytes / 1e6)} MB`;
