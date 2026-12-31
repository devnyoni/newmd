import { execFile } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const MOBILE_SAFARI_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const MAX_BUFFER_BYTES = 45 * 1024 * 1024; // 45 MB safe ceiling for WhatsApp & Heroku RAM

export interface YouTubeSearchResult {
  videoId: string;
  url: string;
  title: string;
  duration?: string;
  author?: string;
  thumbnail?: string;
}

export interface MediaDownloadResult {
  title: string;
  mediaType: 'audio' | 'video' | 'image';
  url: string;
  buffer?: Buffer;
  mimetype: string;
  sourceUrl?: string;
  thumbnail?: string;
}

async function fetchJson<T>(
  url: string,
  init: RequestInit = {},
  timeoutMs = 10_000
): Promise<T> {
  const res = await fetch(url, {
    ...init,
    signal: AbortSignal.timeout(timeoutMs),
    headers: {
      'User-Agent': UA,
      Accept: 'application/json',
      ...(init.headers || {}),
    },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as T;
}

const NOTUBE_HOST_TTL_MS = 60 * 60 * 1000;
let cachedNotubeServer: { num: string; expiresAt: number } | null = null;

const SOUNDCLOUD_CLIENT_TTL_MS = 6 * 60 * 60 * 1000;
let cachedSoundCloudClient: { id: string; expiresAt: number } | null = null;

export function isValidMediaBuffer(buf: Buffer, expected: 'audio' | 'video' | 'any' = 'any'): boolean {
  if (!buf || buf.length < 4096) return false;
  const asciiHead = buf.subarray(0, 64).toString('latin1').trimStart().toLowerCase();
  if (
    asciiHead.startsWith('<!doctype') ||
    asciiHead.startsWith('<html') ||
    asciiHead.startsWith('{') ||
    asciiHead.startsWith('not found')
  ) {
    return false;
  }
  const hasFtyp = buf.subarray(4, 8).toString('latin1') === 'ftyp';
  const isId3 = buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33; // ID3
  const isMpegSync = buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0; // MP3/AAC ADTS frame sync
  const isOgg = buf.subarray(0, 4).toString('latin1') === 'OggS';
  const isRiff = buf.subarray(0, 4).toString('latin1') === 'RIFF';
  const isFlac = buf.subarray(0, 4).toString('latin1') === 'fLaC';
  const isEbml = buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3; // WebM/MKV
  if (expected === 'audio') {
    return hasFtyp || isId3 || isMpegSync || isOgg || isRiff || isFlac || isEbml;
  }
  if (expected === 'video') {
    return hasFtyp || isEbml || isRiff;
  }
  return hasFtyp || isId3 || isMpegSync || isOgg || isRiff || isFlac || isEbml;
}

export function detectAudioMimetype(buf: Buffer, fallbackExt = 'm4a'): string {
  if (buf.subarray(4, 8).toString('latin1') === 'ftyp') return 'audio/mp4';
  if ((buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33) || (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0)) {
    return 'audio/mpeg';
  }
  if (buf.subarray(0, 4).toString('latin1') === 'OggS') return 'audio/ogg; codecs=opus';
  return fallbackExt === 'mp3' ? 'audio/mpeg' : 'audio/mp4';
}

export async function downloadToBuffer(
  url: string,
  timeoutMs = 15_000,
  extraHeaders: Record<string, string> = {},
  expectedMedia: 'audio' | 'video' | 'any' = 'any'
): Promise<Buffer | null> {
  try {
    const cleanUrl = url.replace(/&amp;/g, '&').replace(/\\u0026/g, '&');
    const res = await fetch(cleanUrl, {
      signal: AbortSignal.timeout(timeoutMs),
      headers: { 'User-Agent': UA, Accept: '*/*', ...extraHeaders },
    });
    if (!res.ok) return null;
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (ct.includes('text/html') || ct.includes('application/json') || ct.includes('text/plain')) return null;
    const contentLen = parseInt(res.headers.get('content-length') || '0', 10);
    if (contentLen > MAX_BUFFER_BYTES) return null;
    const arrayBuf = await res.arrayBuffer();
    if (arrayBuf.byteLength === 0 || arrayBuf.byteLength > MAX_BUFFER_BYTES) return null;
    const buf = Buffer.from(arrayBuf);
    if (expectedMedia !== 'any' && !isValidMediaBuffer(buf, expectedMedia)) {
      return null;
    }
    return buf;
  } catch {
    return null;
  }
}

export function extractYouTubeVideoId(input: string): string | null {
  const match = input.match(
    /(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|v\/))([A-Za-z0-9_-]{11})/
  );
  return match ? match[1] : null;
}

export async function searchYouTube(query: string, limit = 5): Promise<YouTubeSearchResult[]> {
  const trimmed = query.trim();
  const directId = extractYouTubeVideoId(trimmed);
  if (directId) {
    let title = trimmed;
    let author: string | undefined;
    try {
      const oembed = await fetchJson<{ title?: string; author_name?: string }>(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${directId}`)}&format=json`,
        {},
        3500
      );
      if (oembed.title) title = oembed.title;
      if (oembed.author_name) author = oembed.author_name;
    } catch {
      // keep raw URL as title fallback
    }
    return [
      {
        videoId: directId,
        url: `https://www.youtube.com/watch?v=${directId}`,
        title,
        author,
        thumbnail: `https://i.ytimg.com/vi/${directId}/hqdefault.jpg`,
      },
    ];
  }

  // 1) Direct YouTube search HTML scrape (fast ~500ms, no third-party downtime)
  try {
    const res = await fetch(
      `https://www.youtube.com/results?search_query=${encodeURIComponent(trimmed)}`,
      {
        signal: AbortSignal.timeout(6000),
        headers: {
          'User-Agent': UA,
          'Accept-Language': 'en-US,en;q=0.9',
        },
      }
    );
    if (res.ok) {
      const html = await res.text();
      const results: YouTubeSearchResult[] = [];
      const seen = new Set<string>();
      const marker = '"videoRenderer":{"videoId":"';
      let cursor = 0;
      while (results.length < limit) {
        const idx = html.indexOf(marker, cursor);
        if (idx === -1) break;
        const idStart = idx + marker.length;
        const videoId = html.slice(idStart, idStart + 11);
        cursor = idStart + 11;
        if (!/^[A-Za-z0-9_-]{11}$/.test(videoId) || seen.has(videoId)) continue;
        seen.add(videoId);

        const chunk = html.slice(idx, idx + 3200);
        const titleMatch = chunk.match(/"title":\{"runs":\[\{"text":"([^"]+)"/);
        const authorMatch =
          chunk.match(/"ownerText":\{"runs":\[\{"text":"([^"]+)"/) ||
          chunk.match(/"longBylineText":\{"runs":\[\{"text":"([^"]+)"/);
        const title = (titleMatch?.[1] || trimmed)
          .replace(/\\u0026/g, '&')
          .replace(/\\"/g, '"');
        const author = authorMatch?.[1]
          ?.replace(/\\u0026/g, '&')
          .replace(/\\"/g, '"');
        results.push({
          videoId,
          url: `https://www.youtube.com/watch?v=${videoId}`,
          title,
          author,
          thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        });
      }
      if (results.length > 0) return results;
    }
  } catch {
    // try Piped/Invidious fallbacks
  }

  // 2) Piped instances
  for (const host of ['https://pipedapi.kavin.rocks', 'https://pipedapi.adminforge.de']) {
    try {
      const data = await fetchJson<{
        items?: Array<{
          url?: string;
          title?: string;
          uploaderName?: string;
          thumbnail?: string;
          duration?: number;
        }>;
      }>(`${host}/search?q=${encodeURIComponent(trimmed)}&filter=videos`, {}, 5000);
      const items = (data.items || [])
        .map((it) => {
          const id = it.url?.split('v=')[1]?.slice(0, 11) || '';
          if (!id) return null;
          return {
            videoId: id,
            url: `https://www.youtube.com/watch?v=${id}`,
            title: it.title || trimmed,
            author: it.uploaderName,
            thumbnail: it.thumbnail || `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
          } as YouTubeSearchResult;
        })
        .filter((x): x is YouTubeSearchResult => Boolean(x))
        .slice(0, limit);
      if (items.length > 0) return items;
    } catch {
      // next host
    }
  }

  // 3) Invidious fallback
  try {
    const items = await fetchJson<
      Array<{ videoId?: string; title?: string; author?: string }>
    >(
      `https://inv.nadeko.net/api/v1/search?q=${encodeURIComponent(trimmed)}&type=video`,
      {},
      5000
    );
    return items
      .filter((it) => it.videoId)
      .slice(0, limit)
      .map((it) => ({
        videoId: it.videoId!,
        url: `https://www.youtube.com/watch?v=${it.videoId}`,
        title: it.title || trimmed,
        author: it.author,
        thumbnail: `https://i.ytimg.com/vi/${it.videoId}/hqdefault.jpg`,
      }));
  } catch {
    return [];
  }
}

interface CliptoMedia {
  url?: string;
  type?: string;
  ext?: string;
  extension?: string;
  quality?: string;
  audioQuality?: string;
  mimeType?: string;
  bitrate?: number;
}

interface CliptoResponse {
  success?: boolean;
  title?: string;
  thumbnail?: string;
  medias?: CliptoMedia[];
}

async function fetchClipto(targetUrl: string, timeoutMs = 6000): Promise<CliptoResponse | null> {
  try {
    const data = await fetchJson<CliptoResponse>(
      'https://www.clipto.com/api/youtube',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Origin: 'https://www.clipto.com',
          Referer: 'https://www.clipto.com/',
        },
        body: JSON.stringify({ url: targetUrl }),
      },
      timeoutMs
    );
    if (data?.success && Array.isArray(data.medias) && data.medias.length > 0) {
      return data;
    }
  } catch {
    // ignore
  }
  return null;
}

async function resolveNotubeServer(forceRefresh = false): Promise<string> {
  if (!forceRefresh && cachedNotubeServer && cachedNotubeServer.expiresAt > Date.now()) {
    return cachedNotubeServer.num;
  }
  try {
    const pageHtml = await fetch('https://notube.net/en/youtube-app-482', {
      signal: AbortSignal.timeout(5000),
      headers: { 'User-Agent': UA },
    })
      .then((r) => (r.ok ? r.text() : ''))
      .catch(() => '');
    const num =
      pageHtml.match(/https:\/\/s(\d+)\.notube/)?.[1] ||
      pageHtml.match(/var\s+s\s*=\s*["']?(\d+)/)?.[1] ||
      '64';
    cachedNotubeServer = { num, expiresAt: Date.now() + NOTUBE_HOST_TTL_MS };
    return num;
  } catch {
    return '64';
  }
}

async function tryNotubeYouTube(
  ytUrl: string,
  mode: 'audio' | 'video',
  audioFormat: 'm4a' | 'mp3' = 'm4a'
): Promise<{ url: string; title?: string; buffer: Buffer; mimetype: string } | null> {
  const format = mode === 'audio' ? audioFormat : 'mp4';
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const serverNum = await resolveNotubeServer(attempt > 0);
      const rwRes = await fetch(`https://s${serverNum}.notube.net/recover_weight.php`, {
        method: 'POST',
        signal: AbortSignal.timeout(7000),
        headers: {
          'User-Agent': UA,
          'Content-Type': 'application/x-www-form-urlencoded',
          Origin: 'https://notube.net',
          Referer: 'https://notube.net/',
        },
        body: new URLSearchParams({
          url: ytUrl,
          format,
          lang: 'en',
          subscribed: 'false',
        }).toString(),
      });
      if (!rwRes.ok) continue;
      const rw = (await rwRes.json()) as {
        token?: string;
        name_mp4?: string;
        titre_mp4?: string;
        VevoUSA?: string;
        VideoDuration?: string;
      };
      if (!rw.token || rw.VevoUSA === '1' || rw.VideoDuration === '1') return null;

      const rfRes = await fetch(`https://s${serverNum}.notube.net/recover_file.php`, {
        method: 'POST',
        signal: AbortSignal.timeout(18_000),
        headers: {
          'User-Agent': UA,
          'Content-Type': 'application/x-www-form-urlencoded',
          Origin: 'https://notube.net',
          Referer: 'https://notube.net/',
        },
        body: new URLSearchParams({
          url: ytUrl,
          format,
          name_mp4: rw.name_mp4 || 'video.mp4',
          lang: 'en',
          token: rw.token,
          subscribed: 'false',
          playlist: 'false',
          adblock: 'false',
        }).toString(),
      });
      if (!rfRes.ok) continue;
      const rf = (await rfRes.json()) as { retour?: string; token?: string };
      if (rf.retour !== 'OK') return null;

      const dlToken = rf.token || rw.token;
      const dlPage = await fetch(
        `https://notube.net/en/download?token=${encodeURIComponent(dlToken)}`,
        {
          signal: AbortSignal.timeout(6000),
          headers: { 'User-Agent': UA },
        }
      ).then((r) => (r.ok ? r.text() : ''));
      const match =
        dlPage.match(/id="downloadButton"[^>]*href="([^"]+)"/i) ||
        dlPage.match(/href="([^"]+)"[^>]*id="downloadButton"/i) ||
        dlPage.match(/href="(https:\/\/s\d+\.notube\.net\/download\.php\?[^"]+)"/i);
      if (!match?.[1]) return null;

      const dlUrl = match[1].replace(/&amp;/g, '&');
      const buffer = await downloadToBuffer(
        dlUrl,
        20_000,
        { Referer: 'https://notube.net/' },
        mode === 'audio' ? 'audio' : 'video'
      );
      if (!buffer) return null;

      const cleanTitle = rw.titre_mp4 ? decodeURIComponent(rw.titre_mp4.replace(/\+/g, ' ')) : undefined;
      const mimetype =
        mode === 'audio' ? detectAudioMimetype(buffer, audioFormat) : 'video/mp4';
      return { url: dlUrl, title: cleanTitle, buffer, mimetype };
    } catch {
      // retry once with refreshed server host
    }
  }
  return null;
}

async function resolveSoundCloudClientId(forceRefresh = false): Promise<string | null> {
  if (!forceRefresh && cachedSoundCloudClient && cachedSoundCloudClient.expiresAt > Date.now()) {
    return cachedSoundCloudClient.id;
  }
  try {
    const html = await fetch('https://soundcloud.com/', {
      signal: AbortSignal.timeout(5000),
      headers: { 'User-Agent': UA },
    }).then((r) => (r.ok ? r.text() : ''));
    const scriptUrls = [...html.matchAll(/src="(https:\/\/a-v2\.sndcdn\.com\/assets\/[^"]+\.js)"/g)]
      .map((m) => m[1])
      .slice(-5);
    for (const sUrl of scriptUrls.reverse()) {
      const js = await fetch(sUrl, { signal: AbortSignal.timeout(5000) })
        .then((r) => (r.ok ? r.text() : ''))
        .catch(() => '');
      const m = js.match(/client_id\s*:\s*"([A-Za-z0-9]{20,40})"/);
      if (m?.[1]) {
        cachedSoundCloudClient = { id: m[1], expiresAt: Date.now() + SOUNDCLOUD_CLIENT_TTL_MS };
        return m[1];
      }
    }
  } catch {
    // ignore
  }
  return null;
}

async function remuxHlsAudioToBuffer(m3u8Url: string, isMp3: boolean): Promise<Buffer | null> {
  const id = crypto.randomBytes(6).toString('hex');
  const ext = isMp3 ? 'mp3' : 'm4a';
  const outPath = path.join(os.tmpdir(), `xero_sc_${id}.${ext}`);
  try {
    const args = isMp3
      ? ['-y', '-i', m3u8Url, '-vn', '-c:a', 'copy', '-f', 'mp3', outPath]
      : ['-y', '-i', m3u8Url, '-vn', '-c:a', 'copy', outPath];
    await execFileAsync('ffmpeg', args, { timeout: 14_000 });
    const out = await fs.promises.readFile(outPath);
    if (isValidMediaBuffer(out, 'audio')) return out;
    return null;
  } catch {
    return null;
  } finally {
    await fs.promises.unlink(outPath).catch(() => {});
  }
}

async function trySoundCloudAudio(
  query: string
): Promise<{ url: string; title: string; buffer: Buffer; mimetype: string; thumbnail?: string } | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const clientId = await resolveSoundCloudClientId(attempt > 0);
      if (!clientId) return null;

      const searchRes = await fetchJson<{
        collection?: Array<{
          title?: string;
          duration?: number;
          artwork_url?: string;
          permalink_url?: string;
          media?: {
            transcodings?: Array<{
              url?: string;
              format?: { protocol?: string; mime_type?: string };
            }>;
          };
        }>;
      }>(
        `https://api-v2.soundcloud.com/search/tracks?q=${encodeURIComponent(query)}&client_id=${clientId}&limit=8`,
        {},
        5000
      );

      for (const tr of searchRes.collection || []) {
        if ((tr.duration || 0) < 40_000 || !tr.media?.transcodings?.length) continue;
        const prog = tr.media.transcodings.find((x) => x.url && x.format?.protocol === 'progressive');
        const hls = tr.media.transcodings.find((x) => x.url && x.format?.protocol === 'hls');
        const picked = prog || hls;
        if (!picked?.url) continue;

        const streamMeta = await fetchJson<{ url?: string }>(
          `${picked.url}?client_id=${clientId}`,
          {},
          5000
        );
        if (!streamMeta.url) continue;

        const isMp3 = /mpeg/i.test(picked.format?.mime_type || '');
        if (picked.format?.protocol === 'progressive') {
          const buf = await downloadToBuffer(streamMeta.url, 15_000, {}, 'audio');
          if (buf) {
            return {
              url: tr.permalink_url || streamMeta.url,
              title: tr.title || query,
              buffer: buf,
              mimetype: detectAudioMimetype(buf, isMp3 ? 'mp3' : 'm4a'),
              thumbnail: tr.artwork_url || undefined,
            };
          }
        } else {
          const buf = await remuxHlsAudioToBuffer(streamMeta.url, isMp3);
          if (buf) {
            return {
              url: tr.permalink_url || streamMeta.url,
              title: tr.title || query,
              buffer: buf,
              mimetype: detectAudioMimetype(buf, isMp3 ? 'mp3' : 'm4a'),
              thumbnail: tr.artwork_url || undefined,
            };
          }
        }
      }
      return null;
    } catch {
      // retry once with refreshed client_id
    }
  }
  return null;
}

async function tryCliptoFastAudio(
  ytUrl: string
): Promise<{ url: string; title?: string; buffer: Buffer; mimetype: string; thumbnail?: string } | null> {
  const clipto = await fetchClipto(ytUrl, 5000);
  if (!clipto?.medias?.length) return null;
  const audioCandidates = clipto.medias
    .filter((m) => m.url && m.type === 'audio')
    .sort((a, b) => {
      const aM4a = (a.ext || a.extension) === 'm4a' ? 1 : 0;
      const bM4a = (b.ext || b.extension) === 'm4a' ? 1 : 0;
      if (aM4a !== bM4a) return bM4a - aM4a;
      return (b.bitrate || 0) - (a.bitrate || 0);
    });
  const top = audioCandidates[0];
  if (!top?.url) return null;
  const rawBuf = await downloadToBuffer(top.url, 10_000, {}, 'audio');
  if (!rawBuf) return null;
  const ext = (top.ext || top.extension || 'm4a').toLowerCase();
  return {
    url: top.url,
    title: clipto.title,
    buffer: rawBuf,
    mimetype: detectAudioMimetype(rawBuf, ext === 'mp3' ? 'mp3' : 'm4a'),
    thumbnail: clipto.thumbnail,
  };
}

export async function downloadYouTube(
  queryOrUrl: string,
  mode: 'audio' | 'video',
  prefetchedTrack?: YouTubeSearchResult
): Promise<MediaDownloadResult | { error: string; fallbackUrl?: string; title?: string }> {
  const track = prefetchedTrack || (await searchYouTube(queryOrUrl, 1))[0];
  if (!track) {
    return {
      error: `Could not find "${queryOrUrl}" on YouTube.`,
      fallbackUrl: `https://www.youtube.com/results?search_query=${encodeURIComponent(queryOrUrl)}`,
    };
  }
  const ytUrl = track.url;
  const videoId = track.videoId;

  if (mode === 'audio') {
    const scQuery =
      track.author && !track.title.toLowerCase().includes(track.author.toLowerCase())
        ? `${track.author} ${track.title}`
        : track.title || queryOrUrl;

    // Race fast direct YouTube extractors first (Notube M4A + Clipto fast M4A)
    const fastWinner = await Promise.any([
      tryNotubeYouTube(ytUrl, 'audio', 'm4a').then((r) => (r ? { ...r, source: 'notube' } : Promise.reject(new Error('notube')))),
      tryCliptoFastAudio(ytUrl).then((r) => (r ? { ...r, source: 'clipto' } : Promise.reject(new Error('clipto')))),
    ]).catch(() => null);

    if (fastWinner) {
      return {
        title: fastWinner.title || track.title,
        mediaType: 'audio',
        url: fastWinner.url,
        buffer: fastWinner.buffer,
        mimetype: fastWinner.mimetype,
        sourceUrl: ytUrl,
        thumbnail: ('thumbnail' in fastWinner && fastWinner.thumbnail) || track.thumbnail,
      };
    }

    // Immediate SoundCloud fallback (works even for VevoUSA tracks blocked by YouTube converters!)
    const scRes = await trySoundCloudAudio(scQuery);
    if (scRes) {
      return {
        title: scRes.title || track.title,
        mediaType: 'audio',
        url: scRes.url,
        buffer: scRes.buffer,
        mimetype: scRes.mimetype,
        sourceUrl: ytUrl,
        thumbnail: scRes.thumbnail || track.thumbnail,
      };
    }
  } else {
    // Video mode: Clipto muxed MP4 -> NoTube MP4
    const clipto = await fetchClipto(ytUrl, 7000);
    if (clipto?.medias?.length) {
      const videoCandidates = clipto.medias
        .filter((m) => m.url && m.type === 'video' && (m.audioQuality || /mp4/i.test(m.ext || m.extension || '')))
        .sort((a, b) => {
          const aMux = a.audioQuality ? 1 : 0;
          const bMux = b.audioQuality ? 1 : 0;
          if (aMux !== bMux) return bMux - aMux;
          const a360 = a.quality === '360p' ? 2 : a.quality === '720p' ? 1 : 0;
          const b360 = b.quality === '360p' ? 2 : b.quality === '720p' ? 1 : 0;
          return b360 - a360;
        });
      const vid = videoCandidates[0];
      if (vid?.url) {
        const vidBuf = await downloadToBuffer(vid.url, 20_000, {}, 'video');
        if (vidBuf) {
          return {
            title: clipto.title || track.title,
            mediaType: 'video',
            url: vid.url,
            buffer: vidBuf,
            mimetype: 'video/mp4',
            sourceUrl: ytUrl,
            thumbnail: clipto.thumbnail || track.thumbnail,
          };
        }
      }
    }

    const notubeVid = await tryNotubeYouTube(ytUrl, 'video');
    if (notubeVid) {
      return {
        title: notubeVid.title || track.title,
        mediaType: 'video',
        url: notubeVid.url,
        buffer: notubeVid.buffer,
        mimetype: 'video/mp4',
        sourceUrl: ytUrl,
        thumbnail: track.thumbnail,
      };
    }
  }

  // Piped stream fallback (fast timeout)
  for (const host of ['https://pipedapi.kavin.rocks', 'https://pipedapi.adminforge.de']) {
    try {
      const streamData = await fetchJson<{
        title?: string;
        audioStreams?: Array<{ url?: string; mimeType?: string; bitrate?: number }>;
        videoStreams?: Array<{ url?: string; mimeType?: string; videoOnly?: boolean }>;
      }>(`${host}/streams/${videoId}`, {}, 5_000);
      const bestUrl =
        mode === 'audio'
          ? (streamData.audioStreams || []).find((s) => s.url && /mp4|m4a/i.test(s.mimeType || ''))?.url ||
            (streamData.audioStreams || []).find((s) => s.url)?.url
          : (streamData.videoStreams || []).find((s) => s.url && !s.videoOnly && /mp4/i.test(s.mimeType || ''))?.url;
      if (bestUrl) {
        const buf = await downloadToBuffer(bestUrl, 15_000, {}, mode);
        if (buf) {
          return {
            title: streamData.title || track.title,
            mediaType: mode,
            url: bestUrl,
            buffer: buf,
            mimetype: mode === 'audio' ? detectAudioMimetype(buf, 'm4a') : 'video/mp4',
            sourceUrl: ytUrl,
            thumbnail: track.thumbnail,
          };
        }
      }
    } catch {
      // next host
    }
  }

  return {
    error: `Download servers are temporarily busy for "${track.title}".`,
    fallbackUrl: ytUrl,
    title: track.title,
  };
}

export async function downloadInstagram(
  url: string
): Promise<MediaDownloadResult | { error: string }> {
  const candidates: Array<{ url: string; isImage?: boolean; title?: string }> = [];

  // 1) Nayan Instagram API (verified reliable for IG posts & reels)
  try {
    const d = await fetchJson<{
      status?: boolean;
      data?: {
        media_type?: string;
        video?: string[] | string;
        url?: string[] | string;
        thumb?: string[] | string;
      };
    }>(`https://nayan-video-downloader.vercel.app/instagram?url=${encodeURIComponent(url)}`, {}, 12_000);
    if (d.status && d.data) {
      const pickFirst = (v?: string[] | string) => (Array.isArray(v) ? v[0] : v);
      const vidUrl = pickFirst(d.data.video);
      const dlUrl = pickFirst(d.data.url);
      const thumbUrl = pickFirst(d.data.thumb);
      const mediaUrl = vidUrl || dlUrl || thumbUrl;
      if (mediaUrl) {
        const isImg =
          !vidUrl &&
          (/image|photo/i.test(d.data.media_type || '') ||
            /\.(jpg|jpeg|png|webp)(\?|$)/i.test(mediaUrl));
        candidates.push({ url: mediaUrl, isImage: isImg });
      }
    }
  } catch {
    // continue
  }

  // 2) Clipto universal extractor (supports IG reels & carousels)
  if (candidates.length === 0) {
    const clipto = await fetchClipto(url);
    if (clipto?.medias?.length) {
      const best =
        clipto.medias.find((m) => m.url && m.type === 'video') ||
        clipto.medias.find((m) => m.url);
      if (best?.url) {
        candidates.push({
          url: best.url,
          isImage: best.type === 'image',
          title: clipto.title,
        });
      }
    }
  }

  // 3) Direct mobile Safari HTML / embed scrape fallback
  if (candidates.length === 0) {
    const cleanIg = url.split('?')[0].replace(/\/$/, '');
    for (const target of [`${cleanIg}/`, `${cleanIg}/embed/captioned/`]) {
      try {
        const html = await fetch(target, {
          signal: AbortSignal.timeout(10_000),
          headers: {
            'User-Agent': MOBILE_SAFARI_UA,
            'Accept-Language': 'en-US,en;q=0.9',
            Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          },
        }).then((r) => (r.ok ? r.text() : ''));
        if (!html) continue;

        const vidMatch =
          html.match(/<meta[^>]+property=["']og:video["'][^>]+content=["']([^"']+)["']/i) ||
          html.match(/"video_url"\s*:\s*"([^"]+)"/i) ||
          html.match(/"playback_url"\s*:\s*"([^"]+)"/i) ||
          html.match(/(https:\/\/scontent[^"'\s<>]+\.mp4[^"'\s<>]*)/i);
        if (vidMatch?.[1]) {
          candidates.push({ url: vidMatch[1].replace(/\\u0026/g, '&').replace(/&amp;/g, '&'), isImage: false });
          break;
        }
        const imgMatch =
          html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) ||
          html.match(/(https:\/\/scontent[^"'\s<>]+\.jpg[^"'\s<>]*)/i);
        if (imgMatch?.[1] && !/static\.cdninstagram\.com/i.test(imgMatch[1])) {
          candidates.push({ url: imgMatch[1].replace(/\\u0026/g, '&').replace(/&amp;/g, '&'), isImage: true });
          break;
        }
      } catch {
        // try next
      }
    }
  }

  // 4) DavidCyril fallback
  if (candidates.length === 0) {
    try {
      const d = await fetchJson<{
        success?: boolean;
        result?: Array<{ downloadUrl?: string; url?: string; type?: string }>;
      }>(`https://apis.davidcyriltech.my.id/instagram?url=${encodeURIComponent(url)}`, {}, 10_000);
      const first = d.result?.[0];
      const u = first?.downloadUrl || first?.url;
      if (d.success && u) {
        candidates.push({ url: u, isImage: /image/i.test(first?.type || '') });
      }
    } catch {
      // continue
    }
  }

  for (const cand of candidates) {
    const cleanUrl = cand.url.replace(/&amp;/g, '&').replace(/\\u0026/g, '&');
    const isImage = Boolean(cand.isImage || /\.(jpg|jpeg|png|webp)(\?|$)/i.test(cleanUrl));
    const buffer = await downloadToBuffer(cleanUrl, 25_000);
    if (!buffer) continue;
    return {
      title: cand.title || 'Instagram Media',
      mediaType: isImage ? 'image' : 'video',
      url: cleanUrl,
      buffer,
      mimetype: isImage ? 'image/jpeg' : 'video/mp4',
      sourceUrl: url,
    };
  }

  return { error: `Could not download from that Instagram link right now. Make sure the post/reel is public.` };
}

export async function downloadFacebook(
  url: string
): Promise<MediaDownloadResult | { error: string }> {
  const candidates: Array<{ url: string; title?: string }> = [];

  // 1) Clipto Facebook extractor (verified HD/SD fbcdn.net 200)
  const clipto = await fetchClipto(url);
  if (clipto?.medias?.length) {
    const sorted = [...clipto.medias]
      .filter((m) => m.url)
      .sort((a, b) => (/hd/i.test(b.quality || '') ? 1 : 0) - (/hd/i.test(a.quality || '') ? 1 : 0));
    for (const m of sorted) {
      candidates.push({ url: m.url!, title: clipto.title });
    }
  }

  // 2) Nayan Facebook API (verified HD/SD 200)
  try {
    const d = await fetchJson<{
      status?: boolean;
      data?: Array<{ url?: string; resolution?: string }>;
    }>(`https://nayan-video-downloader.vercel.app/ndown?url=${encodeURIComponent(url)}`, {}, 12_000);
    if (d.status && Array.isArray(d.data)) {
      for (const item of d.data) {
        if (item.url) candidates.push({ url: item.url });
      }
    }
  } catch {
    // continue
  }

  // 3) Direct Facebook watch/share HTML scrape fallback
  if (candidates.length === 0) {
    try {
      const html = await fetch(url, {
        signal: AbortSignal.timeout(10_000),
        headers: {
          'User-Agent': UA,
          Accept: 'text/html,application/xhtml+xml',
          'Accept-Language': 'en-US,en;q=0.9',
        },
      }).then((r) => (r.ok ? r.text() : ''));
      for (const key of [
        'playable_url_quality_hd',
        'browser_native_hd_url',
        'playable_url',
        'browser_native_sd_url',
        'hd_src',
        'sd_src',
      ]) {
        const m = html.match(new RegExp(`"${key}"\\s*:\\s*"([^"]+)"`, 'i'));
        if (m?.[1]) {
          candidates.push({
            url: m[1].replace(/\\u0025/g, '%').replace(/\\\//g, '/').replace(/\\u0026/g, '&'),
          });
        }
      }
    } catch {
      // continue
    }
  }

  // 4) DavidCyril fallback
  if (candidates.length === 0) {
    try {
      const d = await fetchJson<{
        success?: boolean;
        result?: { title?: string; downloads?: { hd?: { url?: string }; sd?: { url?: string } } };
      }>(`https://apis.davidcyriltech.my.id/facebook?url=${encodeURIComponent(url)}`, {}, 10_000);
      const u = d.result?.downloads?.hd?.url || d.result?.downloads?.sd?.url;
      if (d.success && u) candidates.push({ url: u, title: d.result?.title });
    } catch {
      // continue
    }
  }

  for (const cand of candidates) {
    const cleanUrl = cand.url.replace(/&amp;/g, '&').replace(/\\u0026/g, '&');
    const buffer = await downloadToBuffer(cleanUrl, 25_000);
    if (!buffer) continue;
    return {
      title: cand.title || 'Facebook Video',
      mediaType: 'video',
      url: cleanUrl,
      buffer,
      mimetype: 'video/mp4',
      sourceUrl: url,
    };
  }

  return { error: `Could not extract Facebook video. Make sure the link is public.` };
}

export async function downloadTikTok(
  url: string,
  audioOnly = false
): Promise<MediaDownloadResult | { error: string }> {
  // 1) tikwm
  try {
    const d = await fetchJson<{
      code?: number;
      data?: { title?: string; play?: string; music?: string };
    }>(`https://www.tikwm.com/api/?url=${encodeURIComponent(url)}`, {}, 10_000);
    if (d.code === 0 && d.data) {
      const target = audioOnly ? d.data.music : d.data.play;
      if (target) {
        const buffer = await downloadToBuffer(target, 20_000);
        if (buffer) {
          return {
            title: d.data.title || (audioOnly ? 'TikTok Audio' : 'TikTok Video'),
            mediaType: audioOnly ? 'audio' : 'video',
            url: target,
            buffer,
            mimetype: audioOnly ? 'audio/mpeg' : 'video/mp4',
            sourceUrl: url,
          };
        }
      }
    }
  } catch {
    // fallback
  }

  // 2) clipto fallback
  const clipto = await fetchClipto(url);
  if (clipto?.medias?.length) {
    const target = audioOnly
      ? clipto.medias.find((m) => m.url && m.type === 'audio')
      : clipto.medias.find((m) => m.url && m.type === 'video');
    if (target?.url) {
      const buffer = await downloadToBuffer(target.url, 20_000);
      if (buffer) {
        return {
          title: clipto.title || (audioOnly ? 'TikTok Audio' : 'TikTok Video'),
          mediaType: audioOnly ? 'audio' : 'video',
          url: target.url,
          buffer,
          mimetype: audioOnly ? 'audio/mpeg' : 'video/mp4',
          sourceUrl: url,
        };
      }
    }
  }

  return { error: `Could not extract media from that TikTok link.` };
}

export async function downloadPinterest(
  url: string
): Promise<MediaDownloadResult | { error: string }> {
  try {
    const d = await fetchJson<{
      data?: { url?: string; image?: string; video?: string; title?: string };
    }>(`https://api.siputzx.my.id/api/d/pinterest?url=${encodeURIComponent(url)}`, {}, 10_000);
    const mediaUrl = d.data?.video || d.data?.url || d.data?.image;
    if (mediaUrl) {
      const isVideo = Boolean(d.data?.video || /\.mp4(\?|$)/i.test(mediaUrl));
      const buffer = await downloadToBuffer(mediaUrl, 18_000);
      if (buffer) {
        return {
          title: d.data?.title || 'Pinterest Media',
          mediaType: isVideo ? 'video' : 'image',
          url: mediaUrl,
          buffer,
          mimetype: isVideo ? 'video/mp4' : 'image/jpeg',
          sourceUrl: url,
        };
      }
    }
  } catch {
    // fallback
  }
  return { error: `Could not download from that Pinterest link.` };
}
