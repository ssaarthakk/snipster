import type { Piece, RenderEdl } from '@snipster/shared';
import { describe, expect, it } from 'vitest';
import { linkAudio, loudnessArgs, parseLoudness } from './audio.ts';
import { renderArgs, videoChains, zoomed } from './graph.ts';

const piece = (
  input: number,
  srcStart: number,
  srcEnd: number,
  extra: Partial<Piece> = {},
): Piece => ({
  input,
  srcStart,
  srcEnd,
  layout: 'single',
  crops: [{ x: 600, y: 0, w: 606, h: 1080 }],
  zoom: 1,
  captionY: 1340,
  hookY: 1060,
  ...extra,
});

const edl: RenderEdl = {
  source: { width: 1920, height: 1080 },
  fps: 30,
  action: false,
  inputs: [
    { srcStart: 100, srcEnd: 103 },
    { srcStart: 40, srcEnd: 60 },
  ],
  pieces: [
    piece(0, 100, 103),
    piece(1, 40, 44),
    piece(1, 44.5, 48, { zoom: 1.1 }),
    piece(1, 50, 60, { layout: 'fallback', crops: [] }),
  ],
  captions: [],
  hookText: 'Hook',
  narration: [],
  overlays: [],
  durationS: 20.5,
  thumbnailS: 2,
  meta: { title: 'T', description: '', hashtags: [] },
};

const files = {
  ass: 'shorts/01.ass',
  fontsDir: 'fonts',
  output: 'shorts/01.mp4',
  clean: 'shorts/01.clean.mp4',
  // Where each EDL input's video is: the whole source here.
  videos: [
    { file: 'source.mp4', seekS: 100 },
    { file: 'source.mp4', seekS: 40 },
  ],
};
const loudness = {
  input_i: '-20.1',
  input_tp: '-3.2',
  input_lra: '5.0',
  input_thresh: '-30.4',
  target_offset: '0.3',
};

describe('videoChains', () => {
  const chains = videoChains(edl, files);

  it('seeks once per input and trims each piece relative to its input', () => {
    expect(chains).toContain('[1:v]split=3[v1_0][v1_1][v1_2]');
    expect(chains).toContain('[v1_1]trim=start=4.500:end=8.000,setpts=PTS-STARTPTS[r2]');
  });

  it('crops a single-layout piece, zoomed in for the punch-in', () => {
    expect(chains).toContain('[r2]crop=550:980:628:50,scale=1080:1920[l2]');
  });

  it('fits a fallback piece over a blurred full-screen copy', () => {
    expect(chains.some((c) => c.includes('boxblur') && c.startsWith('[f3]'))).toBe(true);
  });

  it('sizes the stream layout’s panels from the game crop, game-first or not', () => {
    const stream = (game: Piece['crops'][number]) =>
      videoChains(
        {
          ...edl,
          inputs: [{ srcStart: 0, srcEnd: 4 }],
          pieces: [
            piece(0, 0, 4, { layout: 'stream', crops: [game, { x: 0, y: 0, w: 540, h: 288 }] }),
          ],
        },
        files,
      );
    expect(stream({ x: 454, y: 0, w: 1012, h: 1080 })).toContain(
      '[u0]crop=540:288:0:0,scale=1080:768[uu0]',
    );
    expect(stream({ x: 527, y: 0, w: 866, h: 1080 })).toContain(
      '[u0]crop=540:288:0:0,scale=1080:576[uu0]',
    );
  });

  it('moves a panned game crop along its keys in piece time, zoomed around the moving box', () => {
    const game = { x: 454, y: 0, w: 1012, h: 1080 };
    const pan = [
      { clipT: 0, x: 454 },
      { clipT: 1, x: 554 },
      { clipT: 3, x: 554 },
    ];
    const panned = (zoom: number) =>
      videoChains(
        {
          ...edl,
          inputs: [{ srcStart: 0, srcEnd: 4 }],
          pieces: [
            piece(0, 0, 4, {
              layout: 'stream',
              crops: [game, { x: 0, y: 0, w: 540, h: 288 }],
              pan,
              zoom,
            }),
          ],
        },
        files,
      );
    expect(panned(1)).toContain(
      "[t0]crop=1012:1080:'if(lt(t,1.000),454+(t-0.000)*100.000,if(lt(t,3.000),554,554))':0,scale=1080:1152[tt0]",
    );
    // Zoomed 1.1: a 918×980 box, 47 px in from the moving box's left edge.
    expect(panned(1.1)).toContain(
      "[t0]crop=918:980:'if(lt(t,1.000),501+(t-0.000)*100.000,if(lt(t,3.000),601,601))':50,scale=1080:1152[tt0]",
    );
  });

  it('does push the game panel in on its beats, scaled per frame and cut back from the middle', () => {
    const game = { x: 454, y: 0, w: 1012, h: 1080 };
    const chains = videoChains(
      {
        ...edl,
        inputs: [{ srcStart: 0, srcEnd: 4 }],
        pieces: [
          piece(0, 0, 4, {
            layout: 'stream',
            crops: [game, { x: 0, y: 0, w: 540, h: 288 }],
            punch: [-1, 1],
          }),
        ],
      },
      files,
    );
    const top = chains.find((c) => c.startsWith('[t0]'));
    const push = (rise: string, fall: string) =>
      `min(clip((${rise})/0.250,0,1)*clip((${rise})/0.250,0,1)*(3-2*clip((${rise})/0.250,0,1)),` +
      `1-clip((${fall})/0.550,0,1)*clip((${fall})/0.550,0,1)*(3-2*clip((${fall})/0.550,0,1)))`;
    const z = `1+0.120*(max(${push('t-1.000', 't-2.550')},${push('t+1.000', 't-0.550')}))`;
    const [w, h] = [`2*trunc(1012*(${z})/2)`, `2*trunc(1080*(${z})/2)`];
    expect(top).toBe(
      `[t0]crop=1012:1080:454:0,scale=w='${w}':h='${h}':eval=frame,` +
        `crop=1012:1080:'(${w}-1012)/2':'(${h}-1080)/2',scale=1080:1152[tt0]`,
    );
  });

  it('concatenates every piece and burns in the captions last, keeping a clean copy', () => {
    expect(chains.slice(-3)).toEqual([
      '[vp0][vp1][vp2][vp3]concat=n=4:v=1:a=0[vcat]',
      '[vcat]split=2[vsub][vclean]',
      '[vsub]ass=shorts/01.ass:fontsdir=fonts[vout]',
    ]);
  });
});

describe('renderArgs', () => {
  const args = renderArgs(edl, files, loudness, 'h264_nvenc');

  it('reads video then audio inputs with the same seeks', () => {
    expect(args.join(' ')).toContain(
      '-ss 100.000 -t 3.000 -i source.mp4 -ss 40.000 -t 20.000 -i source.mp4 -ss 100.000 -t 3.000 -i audio_48k.wav',
    );
  });

  it('seeks into the downloaded section that holds each input (Phase 9)', () => {
    const videos = [
      { file: 'video/01.mp4', seekS: 9.98 },
      { file: 'video/01.mp4', seekS: 2 },
    ];
    expect(renderArgs(edl, { ...files, videos }, loudness, 'libx264').join(' ')).toContain(
      '-ss 9.980 -t 3.000 -i video/01.mp4 -ss 2.000 -t 20.000 -i video/01.mp4 -ss 100.000 -t 3.000 -i audio_48k.wav',
    );
  });

  it('reads a link job’s sound from its audio download, resampled and denoised (Phase 10)', () => {
    const audio = { file: 'source-audio.m4a', prep: 'aresample=48000,afftdn=nf=-40' };
    expect(linkAudio(-40)).toEqual({
      file: 'source-audio.m4a',
      prep: 'aresample=48000:async=1:first_pts=0,aformat=channel_layouts=stereo,afftdn=nf=-40',
    });
    expect(linkAudio(null).prep).not.toContain('afftdn');
    const args = renderArgs(edl, { ...files, audio }, loudness, 'libx264');
    expect(args.join(' ')).toContain('-ss 100.000 -t 3.000 -i source-audio.m4a');
    expect(args.join(' ')).not.toContain('audio_48k.wav');
    const graph = args[args.indexOf('-filter_complex') + 1] ?? '';
    expect(graph).toContain('[3:a]aresample=48000,afftdn=nf=-40,asplit=3');
    expect(loudnessArgs(edl, audio).join(' ')).toContain(
      '[0:a]aresample=48000,afftdn=nf=-40,asplit',
    );
  });

  it('fades each audio piece, then normalizes with the measured loudness', () => {
    const graph = args[args.indexOf('-filter_complex') + 1] ?? '';
    expect(graph).toContain('[3:a]asplit=3[a1_0][a1_1][a1_2]');
    expect(graph).toContain('afade=t=in:d=0.008,afade=t=out:st=3.492:d=0.008[ap2]');
    expect(graph).toContain('measured_I=-20.1');
  });

  it('encodes 30 fps H.264 with fast start', () => {
    expect(args.join(' ')).toContain('-c:v h264_nvenc');
    expect(args.join(' ')).toContain('-r 30 ');
    expect(args.slice(-3)).toEqual(['-movflags', '+faststart', 'shorts/01.clean.mp4']);
  });

  it('does write the clean copy from the uncaptioned picture and the cut stream (16e)', () => {
    const clean = args.slice(args.indexOf('shorts/01.mp4') + 1);
    expect(clean.slice(0, 4)).toEqual(['-map', '[vclean]', '-map', '[aclean]']);
    expect(args.join(' ')).toContain('concat=n=4:v=0:a=1[araw];[araw]asplit=2[acat][aclean]');
  });

  it('does encode at 60 fps when the EDL is 60 fps', () => {
    const sixty = renderArgs({ ...edl, fps: 60 }, files, loudness, 'libx264');
    const graph = sixty[sixty.indexOf('-filter_complex') + 1] ?? '';
    expect(graph).toContain('[l0]fps=60,format=yuv420p');
    expect(sixty.join(' ')).toContain('-r 60 ');
  });
});

describe('loudness', () => {
  it('measures loudness from the audio cuts alone', () => {
    expect(loudnessArgs(edl).join(' ')).not.toContain('source.mp4');
  });

  it('reads the JSON that loudnorm prints last', () => {
    const stderr = `[Parsed_loudnorm_0 @ 0x1]\n{\n "input_i" : "-20.1", "input_tp" : "-3.2", "input_lra" : "5.0", "input_thresh" : "-30.4", "output_i": "-14", "target_offset" : "0.3"\n}\n`;
    expect(parseLoudness(stderr)).toEqual(loudness);
  });
});

describe('narration', () => {
  const narrated: RenderEdl = {
    ...edl,
    narration: [
      { file: 'narration/a.flac', start: 0, durationS: 2 },
      { file: 'narration/b.flac', start: 10.5, durationS: 1.5 },
    ],
  };

  it('adds each clip as an input after the audio cuts', () => {
    const args = renderArgs(narrated, files, loudness, 'libx264').join(' ');
    expect(args).toContain(
      '-i audio_48k.wav -i narration/a.flac -i narration/b.flac -filter_complex',
    );
  });

  it('ducks the stream 12 dB under each line and lays the cleaned clips over it', () => {
    const args = renderArgs(narrated, files, loudness, 'libx264');
    const graph = args[args.indexOf('-filter_complex') + 1] ?? '';
    // Two video inputs, then two audio cuts: the clips are inputs 4 and 5.
    expect(graph).toContain('[araw]asplit=2[astream][aclean]');
    expect(graph).toContain('[5:a]aresample=48000:async=1:first_pts=0');
    expect(graph).toContain('deesser=i=0.4:m=0.5:f=0.5,acompressor=threshold=-20dB:ratio=2');
    expect(graph).toContain('adelay=10500:all=1[nv1]');
    expect(graph).toContain('[nv0][nv1]amix=inputs=2:normalize=0[narr]');
    expect(graph).toContain(
      "[astream]volume='1-0.749*(max(min(clip((t-10.440)/0.06,0,1),clip((12.400-t)/0.4,0,1)),min(clip((t-0.000)/0.06,0,1),clip((2.400-t)/0.4,0,1))))':eval=frame[aduck]",
    );
    expect(graph).toContain('[aduck][narr]amix=inputs=2:normalize=0:duration=first[acat]');
  });

  it('measures loudness on the same mix', () => {
    const graph = loudnessArgs(narrated).join(' ');
    expect(graph).toContain('-i narration/b.flac');
    // Two audio cuts: the clips are inputs 2 and 3.
    expect(graph).toContain('[3:a]aresample');
    expect(graph).toContain('[acat]loudnorm=');
  });
});

describe('music', () => {
  const music = { file: 'music/lofi.wav', offsetS: 3, lufs: -18 };

  it('does loop the track as the last input and feed the bed to the loudness pass', () => {
    const args = renderArgs(edl, { ...files, music }, loudness, 'libx264');
    expect(args.join(' ')).toContain(
      '-i audio_48k.wav -stream_loop -1 -i music/lofi.wav -filter_complex',
    );
    const graph = args[args.indexOf('-filter_complex') + 1] ?? '';
    // Two video inputs and two audio cuts: the track is input 4.
    expect(graph).toContain('[4:a]atrim=start=3.000');
    expect(graph).toContain('[acat][amus]amix=inputs=2:normalize=0:duration=first[abed]');
    expect(graph).toContain('[abed]afade=t=out');
  });
});

describe('reveal and guess (16d)', () => {
  const formatted = {
    ...edl,
    pieces: [piece(0, 100, 103, { blur: true }), piece(1, 40, 44, { freezeS: 1.5 })],
  };

  it('does blur the tease and hold the frozen frame, silent', () => {
    const graph = renderArgs(formatted, files, loudness, 'libx264').join(' ');
    expect(graph).toContain('[l0]boxblur=20:2,fps=30');
    expect(graph).toContain('setsar=1,tpad=stop_mode=clone:stop_duration=1.500[vp1]');
    expect(graph).toContain(',apad=pad_dur=1.500[ap1]');
    expect(graph).not.toContain('[l1]boxblur');
  });
});

describe('zoomed', () => {
  it('shrinks the crop around its center to even sizes', () => {
    expect(zoomed({ x: 600, y: 0, w: 606, h: 1080 }, 1.1)).toEqual({
      x: 628,
      y: 50,
      w: 550,
      h: 980,
    });
  });
});

describe('ending', () => {
  it('fades the audio out over the last quarter second, with no tone mixed in', () => {
    const graph = renderArgs(edl, files, loudness, 'libx264');
    const complex = graph[graph.indexOf('-filter_complex') + 1] ?? '';
    expect(complex).toContain('[acat]afade=t=out:st=20.250:d=0.25,loudnorm=');
    expect(complex).not.toContain('sine=');
  });
});
