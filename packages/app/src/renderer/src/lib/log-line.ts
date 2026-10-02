// Job logs are written with UTC timestamps; the Queue shows them as your local time of day.
const STAMP = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z) /;

export function localTime(line: string): string {
  const stamp = STAMP.exec(line)?.[1];
  return stamp ? `${new Date(stamp).toLocaleTimeString()} ${line.slice(stamp.length + 1)}` : line;
}
