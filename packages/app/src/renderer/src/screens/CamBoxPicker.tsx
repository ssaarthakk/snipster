import type { CamBox } from '@snipster/shared';
import { type MouseEvent, useRef, useState } from 'react';
import { Button, ErrorText, Field, inputClass } from '../components/ui.tsx';
import { dragBox } from '../lib/box.ts';
import { errorText } from '../lib/use-load.ts';

type Point = { x: number; y: number };

// Loads one frame of a VOD at a chosen minute (only seconds of it are downloaded).
function FrameLoader({ onFrame }: { readonly onFrame: (image: string) => void }) {
  const [url, setUrl] = useState('');
  const [minute, setMinute] = useState(10);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = async () => {
    setBusy(true);
    setError(null);
    try {
      onFrame(await window.api.frame(url, minute * 60));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-wrap items-end gap-2">
      <div className="min-w-64 flex-1">
        <Field label="A VOD of this channel">
          <input className={inputClass} value={url} onChange={(e) => setUrl(e.target.value)} />
        </Field>
      </div>
      <div className="w-28">
        <Field label="At minute">
          <input
            className={inputClass}
            type="number"
            min={0}
            value={minute}
            onChange={(e) => setMinute(Number(e.target.value))}
          />
        </Field>
      </div>
      <Button disabled={!url.trim() || busy} onClick={() => void load()}>
        {busy ? 'Loading frame…' : 'Load frame'}
      </Button>
      <ErrorText message={error} />
    </div>
  );
}

const pct = (n: number) => `${n * 100}%`;

// Mouse drags over an element, as a box in fractions of it (the box being drawn, and each drawn box).
function useDragBox(onBox: (box: CamBox) => void) {
  const frame = useRef<HTMLDivElement>(null);
  const [start, setStart] = useState<Point | null>(null);
  const [end, setEnd] = useState<Point | null>(null);
  const point = (e: MouseEvent): Point => {
    const rect = frame.current?.getBoundingClientRect();
    return { x: e.clientX - (rect?.left ?? 0), y: e.clientY - (rect?.top ?? 0) };
  };
  const size = () => ({
    width: frame.current?.clientWidth ?? 1,
    height: frame.current?.clientHeight ?? 1,
  });
  const handlers = {
    onMouseDown: (e: MouseEvent) => setStart(point(e)),
    onMouseMove: (e: MouseEvent) => start && setEnd(point(e)),
    onMouseUp: (e: MouseEvent) => {
      const drawn = start ? dragBox(start, point(e), size()) : null;
      if (drawn) {
        onBox(drawn);
      }
      setStart(null);
      setEnd(null);
    },
  };
  const drawing = start && end ? dragBox(start, end, size()) : null;
  return { frame, handlers, drawing };
}

// The frame with the box drawn on it; drag on the frame to draw a new box.
function FrameWithBox({
  image,
  box,
  onBox,
}: {
  readonly image: string;
  readonly box: CamBox | null;
  readonly onBox: (box: CamBox) => void;
}) {
  const { frame, handlers, drawing } = useDragBox(onBox);
  const shown = drawing ?? box;
  return (
    <div ref={frame} className="relative cursor-crosshair select-none" {...handlers}>
      <img src={image} alt="A frame of the stream" className="w-full" draggable={false} />
      {shown && (
        <div
          className="pointer-events-none absolute border-2 border-sky-400 bg-sky-400/20"
          style={{
            left: pct(shown.x),
            top: pct(shown.y),
            width: pct(shown.w),
            height: pct(shown.h),
          }}
        />
      )}
    </div>
  );
}

export function CamBoxPicker({
  value,
  onChange,
}: {
  readonly value: CamBox | null;
  readonly onChange: (box: CamBox | null) => void;
}) {
  const [image, setImage] = useState<string | null>(null);
  const avatar = value?.avatar === true;
  return (
    <div className="space-y-3 rounded-lg border border-neutral-800 p-3">
      <p className="text-neutral-400 text-sm">
        VTuber avatar box (needed), or a streamer's facecam (optional: Snipster finds the cam in
        each scene, and uses this box when the cam is in it). Load a frame, then drag a rectangle
        over the camera.
        {value ? ` Set: x ${value.x}, y ${value.y}, w ${value.w}, h ${value.h}.` : ' Not set.'}
      </p>
      <FrameLoader onFrame={setImage} />
      {image && (
        <FrameWithBox
          image={image}
          box={value}
          onBox={(box) => onChange({ ...box, ...(avatar ? { avatar } : {}) })}
        />
      )}
      <div className="flex items-center gap-4">
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={avatar}
            disabled={!value}
            onChange={(e) => {
              if (value) {
                const { avatar: _, ...box } = value;
                onChange(e.target.checked ? { ...box, avatar: true } : box);
              }
            }}
          />
          VTuber avatar (always use the stream layout)
        </label>
        {value && <Button onClick={() => onChange(null)}>Clear box</Button>}
      </div>
    </div>
  );
}
