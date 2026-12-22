/**
 * The dashboard never plays a video inside wp-admin: a tutorial opens on
 * YouTube in a new tab. Only a YouTube address is ever linked; anything else
 * falls back to the channel page.
 */
export const YOUTUBE_CHANNEL_URL = "https://www.youtube.com/@AnimationAddons";

const YOUTUBE_HOSTS = ["youtu.be", "youtube.com", "www.youtube.com", "m.youtube.com"];

export function youtubeWatchUrl(url) {
  try {
    const parsed = new URL(url);
    if ("https:" === parsed.protocol && YOUTUBE_HOSTS.includes(parsed.hostname)) {
      return parsed.toString();
    }
  } catch {
    // Not a URL: fall through to the channel.
  }
  return YOUTUBE_CHANNEL_URL;
}
