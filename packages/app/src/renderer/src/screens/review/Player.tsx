// The big 9:16 player: click or Space plays and pauses, the bar below seeks.
import type { Clip } from '@snipster/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from '../../components/icons.tsx';
import { shortMedia } from '../../lib/media.ts';
import { clock } from '../../lib/review.ts';
import { typing } from '../../lib/shortcuts.ts';
import { VerdictBadge } from './verdict.tsx';

const FRAME_HEIGHT = 'clamp(380px, calc(100vh - 330px), 620px)';

// Space plays or pauses (not while typing, or while a dialog is open over this player).
function useSpaceToggle(toggle: () => void, inDialog: boolean) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === ' ' && !typing(event, inDialog ? false : undefined)) {
        event.preventDefault();
        toggle();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggle, inDialog]);
}

function SeekBar({
  time,
  durationS,
  onSeek,
}: {
  readonly time: number;
  readonly durationS: number;
  readonly onSeek: (fraction: number) => void;
}) {
  return (
    <div className="flex items-center gap-3">
      <input
        type="range"
        aria-label="Playback position"
        min={0}
        max={1}
        step={0.001}
        value={durationS ? time / durationS : 0}
        onChange={(e) => onSeek(Number(e.target.value))}
        className="h-1.5 flex-1 cursor-pointer accent-[var(--color-fg)]"
      />
      <span className="tnum w-[72px] text-right text-[12px] text-fg2">
        {clock(time)} / {clock(durationS)}
      </span>
    </div>
  );
}

const PlayButton = ({
  playing,
  onClick,
}: {
  readonly playing: boolean;
  readonly onClick: () => void;
}) => (
  <button
    type="button"
    onClick={onClick}
    aria-label={playing ? 'Pause (Space)' : 'Play (Space)'}
    className="group absolute inset-0 flex items-center justify-center"
  >
    <span
      className={`inline-flex size-14 items-center justify-center rounded-full bg-black/45 text-white transition ${playing ? 'opacity-0 group-hover:opacity-100' : ''}`}
    >
      <Icon name={playing ? 'pause' : 'play'} className="size-6" />
    </span>
  </button>
);

// The video element's state: playing or not, the time, and play/pause and seek.
function usePlayback(durationS: number, inDialog: boolean) {
  const video = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const toggle = useCallback(() => {
    const v = video.current;
    if (v) {
      if (v.paused) {
        // A missing file or a pause right after play rejects; the player just stays paused.
        v.play().catch(() => setPlaying(false));
      } else {
        v.pause();
      }
    }
  }, []);
  useSpaceToggle(toggle, inDialog);
  const seek = (fraction: number) => {
    if (video.current) {
      video.current.currentTime = fraction * durationS;
    }
  };
  return { video, playing, setPlaying, time, setTime, toggle, seek };
}

export function Player({
  clip,
  height = FRAME_HEIGHT,
  inDialog = false,
}: {
  readonly clip: Clip;
  // The frame's CSS height (the width follows at 9:16).
  readonly height?: string;
  // In a dialog (the Approved / Rejected preview), where Space still plays.
  readonly inDialog?: boolean;
}) {
  const { video, playing, setPlaying, time, setTime, toggle, seek } = usePlayback(
    clip.durationS,
    inDialog,
  );
  return (
    <div className="flex shrink-0 flex-col gap-3">
      <div
        className="relative overflow-hidden rounded-[18px] bg-black shadow-[0_30px_60px_-20px_rgb(0_0_0/.8)] ring-1 ring-line"
        style={{ height, aspectRatio: '9 / 16' }}
      >
        {/* biome-ignore lint/a11y/useMediaCaption: every Short has its captions burned into the picture */}
        <video
          ref={video}
          className="size-full object-cover"
          src={shortMedia(clip, 'mp4')}
          poster={shortMedia(clip, 'jpg')}
          preload="metadata"
          loop
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
        />
        <PlayButton playing={playing} onClick={toggle} />
        <span className="absolute top-3 left-3">
          <VerdictBadge clip={clip} onVideo />
        </span>
      </div>
      <SeekBar time={time} durationS={clip.durationS} onSeek={seek} />
    </div>
  );
}
