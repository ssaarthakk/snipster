// The one HTTP boundary for web APIs (Google, YouTube, Twitch, RSS). Production passes `fetch`;
// tests pass fake-http.ts, which answers from fixtures.
export type Http = (url: string, init?: RequestInit) => Promise<Response>;
