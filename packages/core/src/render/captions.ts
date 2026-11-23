// Burned-in text as an ASS script (product-plan §6 S9), in the look of Reels clip channels: no
// boxes; the hook in natural case, yellow with the design's white words, over the whole Short; the
// subtitles as bold white phrase lines with a hard black shadow. A ranking's title is white with one
// red word, and its list has big numbers, gold, silver and bronze for the top three. Pure; ffmpeg's
// `ass` filter renders it with the bundled fonts.
import { type CaptionWord, type Overlay, pieceS, type RenderEdl } from '@snipster/shared';

// Hook, subtitles, ranking title, list and streamer names.
export const CAPTION_FONT = 'Montserrat ExtraBold';
// The reaction box: TikTok Sans at its 12pt optical size.
export const TEXT_FONT = 'TikTok Sans 12pt SemiBold';
const MAX_WORDS = 6;
const MAX_CHARS = 32;
// On screen through a guess's freeze (16d), in the hook's place.
const GUESS_TEXT = 'What happens next?';
const HOLD_S = 0.15;
// ASS colours are &HAABBGGRR.
const WHITE = '&HFFFFFF&';
const RED = '&H002020E0&';
// Gold, silver, bronze for ranks 1–3.
const RANK_COLOURS = ['&H004CC9F2&', '&H00BCB0A8&', '&H002C61E8&'];
const RANK_SIZE = 72;
const SLOT_SIZE = 44;

const HEADER = `[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Caption,${CAPTION_FONT},66,&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,3,5,5,60,60,0,1
Style: Hook,${CAPTION_FONT},100,&H001FD2FF,&H00FFFFFF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,6,5,5,40,40,0,1
Style: Title,${CAPTION_FONT},76,&H00FFFFFF,&H00FFFFFF,&H00000000,&H80000000,0,0,0,0,100,100,0,0,1,4,3,8,80,80,0,1
Style: Slot,${CAPTION_FONT},${SLOT_SIZE},&H00FFFFFF,&H00FFFFFF,&H00000000,&H80000000,0,0,0,0,100,100,0,0,1,4,3,7,40,40,0,1
Style: Box,${TEXT_FONT},52,&H00000000,&H00FFFFFF,&H00FFFFFF,&H00FFFFFF,0,0,0,0,100,100,0,0,3,14,0,5,120,120,0,1
Style: Name,${CAPTION_FONT},44,&H0000D4FF,&H00FFFFFF,&H00000000,&H80000000,0,0,0,0,100,100,0,0,1,4,1,8,60,60,0,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text`;

export function assTime(seconds: number): string {
  const cs = Math.max(0, Math.round(seconds * 100));
  const pad = (n: number) => String(n).padStart(2, '0');
  const [h, m, s] = [
    Math.floor(cs / 360000),
    Math.floor(cs / 6000) % 60,
    Math.floor(cs / 100) % 60,
  ];
  return `${h}:${pad(m)}:${pad(s)}.${pad(cs % 100)}`;
}

// Braces and backslashes would be read as ASS override tags; a line break would end the event.
const clean = (text: string) => text.replace(/[{}\\]/g, '').replace(/\s*[\r\n]+\s*/g, ' ');

export function captionLines(words: readonly CaptionWord[]): CaptionWord[][] {
  const lines: CaptionWord[][] = [];
  for (const word of words) {
    const line = lines.at(-1);
    const chars = (line ?? []).reduce((n, w) => n + w.text.length + 1, word.text.length);
    if (!line || word.lineStart || line.length >= MAX_WORDS || chars > MAX_CHARS) {
      lines.push([word]);
    } else {
      line.push(word);
    }
  }
  return lines;
}

const dialogue = (start: number, end: number, style: string, text: string) =>
  `Dialogue: 0,${assTime(start)},${assTime(end)},${style},,0,0,0,,${text}`;

// Each piece with its output times.
function spans(edl: RenderEdl) {
  let offset = 0;
  return edl.pieces.map((piece) => {
    const start = offset;
    offset += pieceS(piece);
    return { piece, start, end: offset };
  });
}

// Caption height follows the layout of the piece on screen at that output time.
function captionYAt(edl: RenderEdl): (t: number) => number {
  const all = spans(edl);
  return (t) => (all.find((s) => t >= s.start && t < s.end) ?? all.at(-1))?.piece.captionY ?? 1340;
}

// A word as the design names it: case and punctuation aside ("AM!" is "am").
const bare = (word: string) => word.toLowerCase().replace(/[^\p{L}\p{N}']/gu, '');

// The hook is yellow (its style); the design's white words are white.
function hookLine(text: string, white: readonly string[]): string {
  const plain = new Set(white.map(bare));
  return clean(text)
    .split(' ')
    .map((w) => (plain.has(bare(w)) ? `{\\c${WHITE}}${w}{\\r}` : w))
    .join(' ');
}

// The hook stays up the whole Short, off each piece's faces; a guess's question takes its place
// over the frozen frame at the end of its piece.
function hookEvents(edl: RenderEdl): string[] {
  const hook = edl.hookText ? hookLine(edl.hookText, edl.hookWhite ?? []) : null;
  return spans(edl).flatMap(({ piece, start, end }) => {
    const at = `{\\an5\\pos(540,${piece.hookY})}`;
    const frozen = end - (piece.freezeS ?? 0);
    return [
      ...(hook && frozen > start ? [dialogue(start, frozen, 'Hook', at + hook)] : []),
      ...(piece.freezeS ? [dialogue(frozen, end, 'Hook', at + GUESS_TEXT)] : []),
    ];
  });
}

function captionEvents(edl: RenderEdl): string[] {
  const yAt = captionYAt(edl);
  const lines = captionLines(edl.captions);
  return lines.flatMap((line, l) => {
    const [first, last] = [line[0], line.at(-1)];
    if (!first || !last) {
      return [];
    }
    // A line holds briefly after its last word, but never overlaps the next line.
    const end = Math.min(lines[l + 1]?.[0]?.start ?? Number.POSITIVE_INFINITY, last.end + HOLD_S);
    const text = line.map((w) => clean(w.text)).join(' ');
    return [dialogue(first.start, end, 'Caption', `{\\an5\\pos(540,${yAt(first.start)})}${text}`)];
  });
}

// The accent word (Claude's pick, a word of the title) in red.
function accented(text: string, accent: string | null | undefined): string {
  const word = accent ? clean(accent) : '';
  const i = word ? text.toLowerCase().indexOf(word.toLowerCase()) : -1;
  if (i < 0) {
    return text;
  }
  const after = i + word.length;
  return `${text.slice(0, i)}{\\c${RED}}${text.slice(i, after)}{\\c${WHITE}}${text.slice(after)}`;
}

// A big "N." in its rank's colour, then the label (empty until its clip plays).
function slotText(o: Overlay): string {
  const label = clean(o.text);
  if (o.rank === undefined) {
    return label;
  }
  const colour = RANK_COLOURS[o.rank - 1] ?? WHITE;
  return `{\\c${colour}\\fs${RANK_SIZE}}${o.rank}.{\\fs${SLOT_SIZE}}${label ? ` ${label}` : ''}`;
}

function overlayText(o: Overlay): string {
  switch (o.style) {
    case 'Slot':
      return slotText(o);
    case 'Title':
      return accented(clean(o.text), o.accent);
    default:
      return clean(o.text).toUpperCase();
  }
}

// A compilation's title, ranking slots, reaction box and streamer names (16e).
const overlayEvents = (edl: RenderEdl) =>
  edl.overlays.map((o) =>
    dialogue(o.start, o.end, o.style, `{\\pos(${o.x},${o.y})}${overlayText(o)}`),
  );

export function buildAss(edl: RenderEdl): string {
  const events = [...hookEvents(edl), ...overlayEvents(edl), ...captionEvents(edl)];
  return `${HEADER}\n${events.join('\n')}\n`;
}
