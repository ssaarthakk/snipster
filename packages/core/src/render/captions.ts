// Burned-in captions as an ASS script (product-plan §6 S9). The user chose a clean style: 2–3
// words per line in natural case, white with a thin outline, only the spoken word in yellow, no
// bounce; title text on top for the first seconds only when the design gave one. Action Shorts
// (edl.action) pop instead: uppercase, and the spoken word grows from 90% to 108% in 110 ms
// (Phase 13k, from openshorts). Pure; ffmpeg's `ass` filter renders it with the bundled font.
import { type CaptionWord, pieceS, type RenderEdl } from '@snipster/shared';

export const CAPTION_FONT = 'Montserrat ExtraBold';
const MAX_WORDS = 3;
const MAX_CHARS = 18;
const HOOK_S = 3;
// On screen through a guess's freeze (16d), in the hook's box.
const GUESS_TEXT = 'WHAT HAPPENS NEXT?';
const HOLD_S = 0.15;
// ASS colours are &HAABBGGRR.
const SPOKEN = '&H0000D4FF&';
// \t times count from the event's start, and each spoken word is its own event, so every word pops.
const POP = '\\fscx90\\fscy90\\t(0,110,\\fscx108\\fscy108)';

const HEADER = `[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Caption,${CAPTION_FONT},56,&H00FFFFFF,&H00FFFFFF,&H00000000,&H80000000,0,0,0,0,100,100,0,0,1,3,1,5,80,80,0,1
Style: Hook,${CAPTION_FONT},60,&H00000000,&H00FFFFFF,&H00FFFFFF,&H00FFFFFF,0,0,0,0,100,100,0,0,3,14,0,8,90,90,0,1
Style: Title,${CAPTION_FONT},58,&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,3,18,0,8,60,60,0,1
Style: Slot,${CAPTION_FONT},50,&H00FFFFFF,&H00FFFFFF,&H00000000,&H80000000,0,0,0,0,100,100,0,0,1,4,1,7,40,40,0,1
Style: Box,${CAPTION_FONT},52,&H00000000,&H00FFFFFF,&H00FFFFFF,&H00FFFFFF,0,0,0,0,100,100,0,0,3,14,0,5,90,90,0,1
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

function lineText(line: readonly CaptionWord[], spoken: number, action: boolean): string {
  const tag = `\\c${SPOKEN}${action ? POP : ''}`;
  return line
    .map((w, i) => {
      const text = action ? clean(w.text).toUpperCase() : clean(w.text);
      return i === spoken ? `{${tag}}${text}{\\r}` : text;
    })
    .join(' ');
}

const dialogue = (start: number, end: number, style: string, text: string) =>
  `Dialogue: 0,${assTime(start)},${assTime(end)},${style},,0,0,0,,${text}`;

// Caption height follows the layout of the piece on screen at that output time.
function captionYAt(edl: RenderEdl): (t: number) => number {
  let offset = 0;
  const spans = edl.pieces.map((p) => {
    const start = offset;
    offset += pieceS(p);
    return { start, end: offset, y: p.captionY };
  });
  return (t) => (spans.find((s) => t >= s.start && t < s.end) ?? spans.at(-1))?.y ?? 1340;
}

function hookEvent(edl: RenderEdl): string[] {
  if (!edl.hookText) {
    return [];
  }
  // The reframer places the hook off the faces of the opening shot.
  const text = `{\\an8\\pos(540,${edl.pieces[0]?.hookY ?? 150})}${clean(edl.hookText).toUpperCase()}`;
  return [dialogue(0, Math.min(HOOK_S, edl.durationS), 'Hook', text)];
}

// A guess's question over each frozen frame (the end of its piece), off that piece's faces.
function guessEvents(edl: RenderEdl): string[] {
  let offset = 0;
  return edl.pieces.flatMap((p) => {
    offset += pieceS(p);
    const text = `{\\an8\\pos(540,${p.hookY})}${GUESS_TEXT}`;
    return p.freezeS ? [dialogue(offset - p.freezeS, offset, 'Hook', text)] : [];
  });
}

// A compilation's title band, ranking slots, reaction box and streamer names (16e).
const overlayEvents = (edl: RenderEdl) =>
  edl.overlays.map((o) =>
    dialogue(o.start, o.end, o.style, `{\\pos(${o.x},${o.y})}${clean(o.text).toUpperCase()}`),
  );

export function buildAss(edl: RenderEdl): string {
  const yAt = captionYAt(edl);
  const lines = captionLines(edl.captions);
  const events = lines.flatMap((line, l) =>
    line.map((word, i) => {
      // A line holds briefly after its last word, but never overlaps the next line.
      const next = line[i + 1]?.start ?? lines[l + 1]?.[0]?.start ?? Number.POSITIVE_INFINITY;
      const end = Math.min(next, line[i + 1] ? next : word.end + HOLD_S);
      const text = `{\\an5\\pos(540,${yAt(word.start)})}${lineText(line, i, edl.action)}`;
      return dialogue(word.start, end, 'Caption', text);
    }),
  );
  return `${HEADER}\n${[...hookEvent(edl), ...guessEvents(edl), ...overlayEvents(edl), ...events].join('\n')}\n`;
}
