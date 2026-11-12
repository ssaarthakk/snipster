// Web pages the app may open in your browser (the renderer asks; the main process decides): Google
// sign-in, YouTube and YouTube Studio, source channels (Twitch, Kick), and the consoles the setup
// guide points to.
const HOSTS = new Set([
  'accounts.google.com',
  'studio.youtube.com',
  'www.youtube.com',
  'www.twitch.tv',
  'twitch.tv',
  'kick.com',
  'www.kick.com',
  'console.cloud.google.com',
  'support.google.com',
  'dev.twitch.tv',
]);

export function isAllowedExternal(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && HOSTS.has(parsed.hostname);
  } catch {
    return false; // not a URL at all
  }
}
