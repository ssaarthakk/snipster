// Is a YouTube channel live now (15c)? Its /live page is the live stream's watch page while it
// streams. Read from the page, not the Data API: a live search costs 100 quota units a call.
import { YouTubeError } from '../errors.ts';
import type { Http } from '../http.ts';

// "https://www.youtube.com/@name/videos" → "https://www.youtube.com/@name".
const channelRoot = (url: string) =>
  /^(https?:\/\/[^/]+\/(?:@[^/?#]+|(?:channel|c|user)\/[^/?#]+))/.exec(url)?.[1] ?? null;

const unescapeHtml = (text: string) =>
  text
    .replaceAll('&amp;', '&')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>');

export async function youtubeLive(http: Http, channelUrl: string) {
  const root = channelRoot(channelUrl);
  if (!root) {
    return null;
  }
  const response = await http(`${root}/live`, { headers: { 'accept-language': 'en' } });
  if (!response.ok) {
    throw new YouTubeError(`YouTube ${root}/live answered HTTP ${response.status}`);
  }
  const page = await response.text();
  const videoId =
    /<link rel="canonical" href="https:\/\/www\.youtube\.com\/watch\?v=([\w-]{11})"/.exec(
      page,
    )?.[1];
  if (!videoId || !/"isLiveNow":true/.test(page)) {
    return null;
  }
  const title = /<meta name="title" content="([^"]*)"/.exec(page)?.[1] ?? '';
  // "263,925 watching now" (the page is asked for in English).
  const watching = /"text":"([\d,]+)"\},\{"text":" watching now"/.exec(page)?.[1] ?? '0';
  return {
    url: `https://www.youtube.com/watch?v=${videoId}`,
    title: unescapeHtml(title),
    viewers: Number(watching.replaceAll(',', '')),
  };
}
