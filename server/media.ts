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

export async function downloadToBuffer(
  url: string,
  timeoutMs = 25_000,
  extraHeaders: Record<string, string> = {}
): Promise<Buffer | null> {
  try {
    const cleanUrl = url.replace(/&amp;/g, '&').replace(/\\u0026/g, '&');
    const res = await fetch(cleanUrl, {
      signal: AbortSignal.timeout(timeoutMs),
      headers: { 'User-Agent': UA, Accept: '*/*', ...extraHeaders },
    });
    if (!res.ok) return null;
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (ct.includes('text/html')) return null;
    const contentLen = parseInt(res.headers.get('content-length') || '0', 10);
    if (contentLen > MAX_BUFFER_BYTES) return null;
    const arrayBuf = await res.arrayBuffer();
    if (arrayBuf.byteLength === 0 || arrayBuf.byteLength > MAX_BUFFER_BYTES) return null;
    return Buffer.from(arrayBuf);
  } catch {
    return null;
  }
}

async function convertBufferToMp3(input: Buffer, ext = 'm4a'): Promise<Buffer | null> {
  const id = crypto.randomBytes(6).toString('hex');
  const inPath = path.join(os.tmpdir(), `xero_in_${id}.${ext}`);
  const outPath = path.join(os.tmpdir(), `xero_out_${id}.mp3`);
  try {
    await fs.promises.writeFile(inPath, input);
    await execFileAsync(
      'ffmpeg',
      ['-y', '-i', inPath, '-vn', '-acodec', 'libmp3lame', '-b:a', '128k', outPath],
      { timeout: 25_000 }
    );
    const out = await fs.promises.readFile(outPath);
    return out.length > 0 ? out : null;
  } catch {
    return null;
  } finally {
    await fs.promises.unlink(inPath).catch(() => {});
    await fs.promises.unlink(outPath).catch(() => {});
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
    return [
      {
        videoId: directId,
        url: `https://www.youtube.com/watch?v=${directId}`,
        title: trimmed,
        thumbnail: `https://i.ytimg.com/vi/${directId}/hqdefault.jpg`,
      },
    ];
  }

  // 1) Direct YouTube search HTML scrape (most reliable, no third-party instance downtime)
  try {
    const res = await fetch(
      `https://www.youtube.com/results?search_query=${encodeURIComponent(trimmed)}`,
      {
        signal: AbortSignal.timeout(8000),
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
      const regex = /"videoRenderer":\{"videoId":"([A-Za-z0-9_-]{11})".*?"title":\{"runs":\[\{"text":"([^"]+)"\}/g;
      let match: RegExpExecArray | null;
      while ((match = regex.exec(html)) !== null && results.length < limit) {
        const videoId = match[1];
        if (seen.has(videoId)) continue;
        seen.add(videoId);
        const title = match[2]
          .replace(/\\u0026/g, '&')
          .replace(/\\"/g, '"');
        results.push({
          videoId,
          url: `https://www.youtube.com/watch?v=${videoId}`,
          title,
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
      }>(`${host}/search?q=${encodeURIComponent(trimmed)}&filter=videos`, {}, 7000);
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
      7000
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

async function fetchClipto(targetUrl: string): Promise<CliptoResponse | null> {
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
      12_000
    );
    if (data?.success && Array.isArray(data.medias) && data.medias.length > 0) {
      return data;
    }
  } catch {
    // ignore
  }
  return null;
}

async function tryNotubeYouTube(
  ytUrl: string,
  mode: 'audio' | 'video'
): Promise<{ url: string; title?: string; buffer: Buffer } | null> {
  try {
    const pageHtml = await fetch('https://notube.net/en/youtube-app-482', {
      signal: AbortSignal.timeout(7000),
      headers: { 'User-Agent': UA },
    })
      .then((r) => (r.ok ? r.text() : ''))
      .catch(() => '');
    const serverNum =
      pageHtml.match(/https:\/\/s(\d+)\.notube/)?.[1] ||
      pageHtml.match(/var\s+s\s*=\s*["']?(\d+)/)?.[1] ||
      '64';
    const format = mode === 'audio' ? 'mp3' : 'mp4';

    const rwRes = await fetch(`https://s${serverNum}.notube.net/recover_weight.php`, {
      method: 'POST',
      signal: AbortSignal.timeout(10_000),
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
    if (!rwRes.ok) return null;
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
      signal: AbortSignal.timeout(25_000),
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
    if (!rfRes.ok) return null;
    const rf = (await rfRes.json()) as { retour?: string; token?: string };
    if (rf.retour !== 'OK') return null;

    const dlToken = rf.token || rw.token;
    const dlPage = await fetch(
      `https://notube.net/en/download?token=${encodeURIComponent(dlToken)}`,
      {
        signal: AbortSignal.timeout(8000),
        headers: { 'User-Agent': UA },
      }
    ).then((r) => (r.ok ? r.text() : ''));
    const match =
      dlPage.match(/id="downloadButton"[^>]*href="([^"]+)"/i) ||
      dlPage.match(/href="([^"]+)"[^>]*id="downloadButton"/i) ||
      dlPage.match(/href="(https:\/\/s\d+\.notube\.net\/download\.php\?[^"]+)"/i);
    if (!match?.[1]) return null;

    const dlUrl = match[1].replace(/&amp;/g, '&');
    const buffer = await downloadToBuffer(dlUrl, 30_000, { Referer: 'https://notube.net/' });
    if (!buffer) return null;

    const cleanTitle = rw.titre_mp4 ? decodeURIComponent(rw.titre_mp4.replace(/\+/g, ' ')) : undefined;
    return { url: dlUrl, title: cleanTitle, buffer };
  } catch {
    return null;
  }
}

async function tryCobalt(
  targetUrl: string,
  downloadMode: 'audio' | 'auto'
): Promise<string | null> {
  const endpoints = [
    'https://api.cobalt.tools/',
    'https://cobalt-api.hyper.lol/',
  ];
  for (const endpoint of endpoints) {
    try {
      const data = await fetchJson<{
        status?: string;
        url?: string;
        picker?: Array<{ url?: string }>;
      }>(
        endpoint,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            url: targetUrl,
            downloadMode,
            audioFormat: 'mp3',
            videoQuality: '480',
          }),
        },
        12_000
      );
      if (data.url) return data.url;
      if (data.picker?.[0]?.url) return data.picker[0].url;
    } catch {
      // try next endpoint
    }
  }
  return null;
}

export async function downloadYouTube(
  queryOrUrl: string,
  mode: 'audio' | 'video'
): Promise<MediaDownloadResult | { error: string; fallbackUrl?: string; title?: string }> {
  const results = await searchYouTube(queryOrUrl, 1);
  if (results.length === 0) {
    return {
      error: `Could not find "${queryOrUrl}" on YouTube.`,
      fallbackUrl: `https://www.youtube.com/results?search_query=${encodeURIComponent(queryOrUrl)}`,
    };
  }
  const track = results[0];
  const ytUrl = track.url;
  const videoId = track.videoId;

  // Provider 1: Clipto (verify buffer downloads cleanly!)
  const clipto = await fetchClipto(ytUrl);
  if (clipto?.medias?.length) {
    if (mode === 'audio') {
      const audioCandidates = clipto.medias
        .filter((m) => m.url && m.type === 'audio')
        .sort((a, b) => {
          const aM4a = (a.ext || a.extension) === 'm4a' ? 1 : 0;
          const bM4a = (b.ext || b.extension) === 'm4a' ? 1 : 0;
          if (aM4a !== bM4a) return bM4a - aM4a;
          return (b.bitrate || 0) - (a.bitrate || 0);
        });
      for (const aud of audioCandidates) {
        const rawBuf = await downloadToBuffer(aud.url!, 25_000);
        if (!rawBuf) continue;
        const ext = (aud.ext || aud.extension || 'm4a').toLowerCase();
        if (ext === 'mp3') {
          return {
            title: clipto.title || track.title,
            mediaType: 'audio',
            url: aud.url!,
            buffer: rawBuf,
            mimetype: 'audio/mpeg',
            sourceUrl: ytUrl,
            thumbnail: clipto.thumbnail || track.thumbnail,
          };
        }
        const mp3Buf = await convertBufferToMp3(rawBuf, ext === 'opus' ? 'webm' : ext);
        return {
          title: clipto.title || track.title,
          mediaType: 'audio',
          url: aud.url!,
          buffer: mp3Buf || rawBuf,
          mimetype: mp3Buf ? 'audio/mpeg' : 'audio/mp4',
          sourceUrl: ytUrl,
          thumbnail: clipto.thumbnail || track.thumbnail,
        };
      }
    } else {
      // Prefer progressive muxed streams (has audioQuality on video entry) before raw mp4s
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
      for (const vid of videoCandidates) {
        const vidBuf = await downloadToBuffer(vid.url!, 25_000);
        if (vidBuf) {
          return {
            title: clipto.title || track.title,
            mediaType: 'video',
            url: vid.url!,
            buffer: vidBuf,
            mimetype: 'video/mp4',
            sourceUrl: ytUrl,
            thumbnail: clipto.thumbnail || track.thumbnail,
          };
        }
      }
    }
  }

  // Provider 2: noTube (dedicated converter CDN, works great for non-VevoUSA tracks)
  const notubeRes = await tryNotubeYouTube(ytUrl, mode);
  if (notubeRes) {
    return {
      title: notubeRes.title || track.title,
      mediaType: mode,
      url: notubeRes.url,
      buffer: notubeRes.buffer,
      mimetype: mode === 'audio' ? 'audio/mpeg' : 'video/mp4',
      sourceUrl: ytUrl,
      thumbnail: track.thumbnail,
    };
  }

  // Provider 3+: Backup REST APIs (check buffer actually downloads!)
  const candidateUrls: Array<{ url: string; title?: string; isMp4AudioSource?: boolean }> = [];

  // DavidCyril (capped guest limit - only used after Clipto & noTube)
  try {
    const ep = mode === 'audio' ? 'ytmp3' : 'ytmp4';
    const d = await fetchJson<{
      success?: boolean;
      result?: { download_url?: string; url?: string; title?: string };
    }>(`https://apis.davidcyriltech.my.id/download/${ep}?url=${encodeURIComponent(ytUrl)}`, {}, 10_000);
    const u = d.result?.download_url || d.result?.url;
    if (d.success && u) candidateUrls.push({ url: u, title: d.result?.title });
  } catch {
    // continue
  }

  if (mode === 'audio' && candidateUrls.length === 0) {
    try {
      const d = await fetchJson<{
        success?: boolean;
        result?: { download_url?: string; url?: string; title?: string };
      }>(`https://apis.davidcyriltech.my.id/download/ytmp4?url=${encodeURIComponent(ytUrl)}`, {}, 10_000);
      const u = d.result?.download_url || d.result?.url;
      if (d.success && u) candidateUrls.push({ url: u, title: d.result?.title, isMp4AudioSource: true });
    } catch {
      // continue
    }
  }

  // vreden / siputzx / giftedtech / agatz / cobalt / piped / invidious fallbacks
  if (candidateUrls.length === 0) {
    try {
      const ep = mode === 'audio' ? 'ytmp3' : 'ytmp4';
      const d = await fetchJson<{
        result?: { download?: { url?: string }; title?: string; metadata?: { title?: string } };
        data?: { download?: { url?: string }; url?: string; title?: string };
      }>(`https://api.vreden.my.id/api/${ep}?url=${encodeURIComponent(ytUrl)}`, {}, 8_000);
      const u = d.result?.download?.url || d.data?.download?.url || d.data?.url;
      if (u) candidateUrls.push({ url: u, title: d.result?.metadata?.title || d.result?.title || d.data?.title });
    } catch {
      // continue
    }
  }

  if (candidateUrls.length === 0) {
    const cUrl = await tryCobalt(ytUrl, mode === 'audio' ? 'audio' : 'auto');
    if (cUrl) candidateUrls.push({ url: cUrl });
  }

  if (candidateUrls.length === 0) {
    for (const host of ['https://pipedapi.kavin.rocks', 'https://pipedapi.adminforge.de']) {
      try {
        const streamData = await fetchJson<{
          title?: string;
          audioStreams?: Array<{ url?: string; mimeType?: string; bitrate?: number }>;
          videoStreams?: Array<{ url?: string; mimeType?: string; videoOnly?: boolean }>;
        }>(`${host}/streams/${videoId}`, {}, 8_000);
        if (mode === 'audio') {
          const best = (streamData.audioStreams || []).find((s) => s.url);
          if (best?.url) {
            candidateUrls.push({ url: best.url, title: streamData.title });
            break;
          }
        } else {
          const best = (streamData.videoStreams || []).find(
            (s) => s.url && !s.videoOnly && /mp4/i.test(s.mimeType || '')
          );
          if (best?.url) {
            candidateUrls.push({ url: best.url, title: streamData.title });
            break;
          }
        }
      } catch {
        // next host
      }
    }
  }

  for (const cand of candidateUrls) {
    const buffer = await downloadToBuffer(cand.url, 25_000);
    if (!buffer) continue;
    if (mode === 'audio' && cand.isMp4AudioSource) {
      const mp3Buf = await convertBufferToMp3(buffer, 'mp4');
      return {
        title: cand.title || track.title,
        mediaType: 'audio',
        url: cand.url,
        buffer: mp3Buf || buffer,
        mimetype: mp3Buf ? 'audio/mpeg' : 'audio/mp4',
        sourceUrl: ytUrl,
        thumbnail: track.thumbnail,
      };
    }
    return {
      title: cand.title || track.title,
      mediaType: mode,
      url: cand.url,
      buffer,
      mimetype: mode === 'audio' ? 'audio/mpeg' : 'video/mp4',
      sourceUrl: ytUrl,
      thumbnail: track.thumbnail,
    };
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
