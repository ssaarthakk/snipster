// The only surface the renderer gets. Keep it typed and small.
export type Api = {
  readonly ping: () => Promise<string>;
};
