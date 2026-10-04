// Draw the cam (or VTuber avatar) box on a real frame of the channel's stream: load a frame from a
// VOD (only seconds of it are downloaded), then drag a rectangle over the camera.
import type { CamBox } from '@snipster/shared';
import { type MouseEvent, useRef, useState } from 'react';
import { Toggle } from '../../components/controls.tsx';
import { Button, ErrorText } from '../../components/ui.tsx';
import { dragBox } from '../../lib/box.ts';
import { errorText } from '../../lib/use-load.ts';

type Point = { x: number; y: number };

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
    <div className="space-y-1.5">
      <div className="flex items-center gap-2">
        <input
          className="field flex-1"
          placeholder="A VOD of this channel"
          aria-label="A VOD of this channel"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
        />
        <input
          className="field !w-20"
          type="number"
          min={0}
          aria-label="At minute"
          title="At minute"
          value={minute}
          onChange={(e) => setMinute(Number(e.target.value))}
        />
        <Button small icon="refresh" disabled={!url.trim() || busy} onClick={() => void load()}>
          {busy ? 'Loading…' : 'Load frame'}
        </Button>
      </div>
      <ErrorText message={error} />
    </div>
  );
}

const pct = (n: number) => `${n * 100}%`;

// Mouse drags over the frame, as a box in fractions of it (the one being drawn, and each drawn one).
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
  return { frame, handlers, drawing: start && end ? dragBox(start, end, size()) : null };
}

function Frame({
  image,
  box,
  label,
  onBox,
}: {
  readonly image: string | null;
  readonly box: CamBox | null;
  readonly label: string;
  readonly onBox: (box: CamBox) => void;
}) {
  const { frame, handlers, drawing } = useDragBox(onBox);
  const shown = drawing ?? box;
  return (
    <div
      ref={frame}
      className="relative aspect-video w-full cursor-crosshair select-none overflow-hidden rounded-lg bg-raised ring-1 ring-line"
      {...handlers}
    >
      {image ? (
        <img
          src={image}
          alt="A frame of the stream"
          className="size-full object-cover"
          draggable={false}
        />
      ) : (
        <div className="flex size-full items-center justify-center px-6 text-center text-[12.5px] text-fg3">
          Load a frame from one of this channel's VODs, then drag over the camera.
        </div>
      )}
      {shown && (
        <div
          className="pointer-events-none absolute rounded-sm border-2 border-accent bg-accent/15"
          style={{
            left: pct(shown.x),
            top: pct(shown.y),
            width: pct(shown.w),
            height: pct(shown.h),
          }}
        >
          <span className="absolute -top-6 left-0 whitespace-nowrap rounded bg-accent px-1.5 py-0.5 font-medium text-[11px] text-on-accent">
            {label}
          </span>
        </div>
      )}
    </div>
  );
}

export function CamBoxPicker({
  value,
  vtuber,
  onChange,
}: {
  readonly value: CamBox | null;
  readonly vtuber: boolean;
  readonly onChange: (box: CamBox | null) => void;
}) {
  const [image, setImage] = useState<string | null>(null);
  const avatar = value?.avatar === true;
  const setAvatar = (on: boolean) => {
    if (value) {
      const { avatar: _, ...box } = value;
      onChange(on ? { ...box, avatar: true } : box);
    }
  };
  const read = value
    ? `x ${Math.round(value.x * 100)}%, y ${Math.round(value.y * 100)}%, ${Math.round(value.w * 100)} × ${Math.round(value.h * 100)}%`
    : 'No box yet.';
  return (
    <div className="mt-2">
      <div className="mb-1.5 flex items-center justify-between">
        <span className="font-medium text-[13px]">{vtuber ? 'Avatar box' : 'Cam box'}</span>
        <Button variant="ghost" small disabled={!value} onClick={() => onChange(null)}>
          Clear
        </Button>
      </div>
      <p className="mb-3 text-[12.5px] text-fg3">
        {vtuber
          ? 'Drag on the frame to mark the VTuber avatar. Needed: Snipster keeps it in every Short.'
          : 'Optional: Snipster finds the facecam in each scene, and uses this box when the cam is in it.'}
      </p>
      <FrameLoader onFrame={setImage} />
      <div className="mt-3">
        <Frame
          image={image}
          box={value}
          label={vtuber ? 'Avatar' : 'Facecam'}
          onBox={(box) => onChange({ ...box, ...(avatar || vtuber ? { avatar: true } : {}) })}
        />
      </div>
      <p className="tnum mt-2 text-[12px] text-fg3">{read}</p>
      <div className="mt-2 flex items-center gap-3 text-[13px] text-fg2">
        <Toggle on={avatar} label="VTuber avatar" disabled={!value} onChange={setAvatar} />
        VTuber avatar (always keep the stream layout around it)
      </div>
    </div>
  );
}
