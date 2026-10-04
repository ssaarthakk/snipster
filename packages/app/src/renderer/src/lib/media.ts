// A finished Short's video or thumbnail, served by the app's snipster-media:// protocol.
export const shortMedia = (
  clip: { readonly folder: string; readonly nn: string },
  kind: 'mp4' | 'jpg',
) => `snipster-media://jobs/${clip.folder}/shorts/${clip.nn}.${kind}`;
