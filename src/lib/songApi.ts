import type { Song } from '../types/song.ts';

const MIN_DURATION_SEC = 120;
const MAX_DURATION_SEC = 540;

export const DIRECT_AUDIUS_BASES = [
  'https://discoveryprovider.audius.co/v1',
  'https://api.audius.co/v1',
] as const;

interface AudiusTrack {
  id?: string;
  title?: string;
  duration?: number;
  user?: { name?: string };
}

const DISCOVERY_QUERIES = [
  'Shreya Ghoshal hindi song',
  'Palak Muchhal hindi',
  'Alka Yagnik romantic',
  'Tulsi Kumar unplugged',
  'Asees Kaur hindi',
  'Jasleen Royal song',
  'Lata Mangeshkar romantic',
  'Shilpa Rao hindi',
  'Neha Kakkar romantic',
  'Jonita Gandhi hindi',
  'Dhvani Bhanushali song',
  'Atif Aslam Shreya Ghoshal',
  'Arijit Singh romantic hindi',
  'Jubin Nautiyal romantic',
  'Darshan Raval romantic',
  'Armaan Malik hindi',
  'Sonu Nigam romantic',
  'KK bollywood romantic',
  'Kumar Sanu romantic',
  'Udit Narayan romantic',
  'Mohit Chauhan hindi',
  'Rahat Fateh Ali Khan hindi',
  'Vishal Mishra hindi',
  'Anuv Jain hindi',
];

const FEMALE_SOFT_KEYWORDS = [
  'female',
  'unplugged',
  'reprise',
  'acoustic',
  'shreya',
  'jasleen',
  'palak',
  'monali',
  'shilpa',
  'asees',
  'nikhita',
  'jonita',
  'tulsi',
  'shashaa',
  'neha',
  'alka',
  'lata',
  'dhvani',
  'alia',
  'sunidhi',
];

const AVOID_KEYWORDS = [
  'dj',
  'mashup',
  'ringtone',
  'podcast',
  'episode',
  'karaoke',
  'instrumental',
  '8d',
  'bhojpuri',
  'hardstyle',
  'techno',
  'trap',
  'hindia',
];

let clientDiscoverCursor = 0;
let backendAvailableCache: boolean | null = null;
let backendCheckPromise: Promise<boolean> | null = null;

export function isCapacitorNativeRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } })
    .Capacitor;
  if (cap?.isNativePlatform?.()) return true;
  const proto = window.location?.protocol || '';
  if (proto === 'capacitor:' || proto === 'file:' || proto === 'ionic:') return true;
  return false;
}

export async function isBackendApiAvailable(): Promise<boolean> {
  if (backendAvailableCache !== null) return backendAvailableCache;
  if (isCapacitorNativeRuntime()) {
    backendAvailableCache = false;
    return false;
  }
  if (backendCheckPromise) return backendCheckPromise;

  backendCheckPromise = (async () => {
    try {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 2200);
      const res = await fetch('/api/health', { signal: controller.signal });
      window.clearTimeout(timer);
      if (res.ok) {
        const ct = res.headers.get('content-type') || '';
        if (ct.includes('application/json')) {
          const data = (await res.json()) as { ok?: boolean };
          backendAvailableCache = Boolean(data?.ok);
          return backendAvailableCache;
        }
      }
    } catch {
      // Static / Android WebView build without Express backend
    }
    backendAvailableCache = false;
    return false;
  })();

  return backendCheckPromise;
}

export function markBackendUnavailable(): void {
  backendAvailableCache = false;
}

export function getStreamCandidatesSync(
  trackId: string,
  directSrc?: string,
): string[] {
  if (directSrc) return [directSrc];

  const encoded = encodeURIComponent(trackId);
  const directUrls = DIRECT_AUDIUS_BASES.map(
    (base) => `${base}/tracks/${encoded}/stream`,
  );

  if (backendAvailableCache === true && !isCapacitorNativeRuntime()) {
    return [`/api/stream/${encoded}`, ...directUrls];
  }
  // Direct Audius HTTPS streaming works immediately on Android APK, iOS, and Web
  return directUrls;
}

export async function getStreamCandidates(
  trackId: string,
  directSrc?: string,
): Promise<string[]> {
  if (directSrc) return [directSrc];
  await isBackendApiAvailable();
  return getStreamCandidatesSync(trackId, directSrc);
}

function cleanSongTitle(raw: string): string {
  let name = raw
    .replace(/y2mate\.com\s*-\s*/gi, '')
    .replace(/snapinsta\.io\s*-\s*/gi, '')
    .replace(/\[.*?\]/g, '')
    .replace(
      /\((MP3|256k|128k|320k|160k|Full\s+Song|Full\s+Video|Video|Lyrical|Official|Audio|Slowed|Reverb|Lofi|MyMp3Song|Songs\.pk|From).*?\)/gi,
      '',
    )
    .replace(/_+/g, ' ')
    .replace(/\|.*$/g, '')
    .replace(
      /\s*-\s*(Full\s+Video|Full\s+Song|Lyrical|Official|Audio|MyMp3Song|Songs\.pk|Slowed|Reverb|Lofi|Arijit|Shreya|Palak|Alka|Tulsi|Asees|Jasleen|Atif|Jubin|Neha|Armaan|Vishal|Pritam|T-Series).*$/i,
      '',
    )
    .replace(/^\d+[\.\-\s]+/, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!name || name.length < 2) {
    name = raw.replace(/_+/g, ' ').trim();
  }
  return name.slice(0, 48);
}

function isCleanHindiTrack(t: AudiusTrack): boolean {
  const dur = Number(t.duration || 0);
  const title = String(t.title || '').trim();
  const low = title.toLowerCase();
  if (!t.id || dur < MIN_DURATION_SEC || dur > MAX_DURATION_SEC) return false;
  if (!/[a-zA-Z]/.test(title)) return false;
  for (const bad of AVOID_KEYWORDS) {
    if (new RegExp(`\\b${bad}\\b`, 'i').test(low)) return false;
  }
  return true;
}

function scoreTrack(t: AudiusTrack, query?: string): number {
  const title = String(t.title || '').toLowerCase();
  const user = String(t.user?.name || '').toLowerCase();
  const combined = `${title} ${user}`;
  let score = 0;

  if (query) {
    const q = query.toLowerCase().trim();
    const cleaned = cleanSongTitle(t.title || '').toLowerCase();
    if (cleaned === q) score += 70;
    else if (cleaned.startsWith(q)) score += 45;
    else if (title.includes(q)) score += 30;
  }

  for (const kw of FEMALE_SOFT_KEYWORDS) {
    if (combined.includes(kw)) score += 20;
  }

  if (/remix|lofi|slowed/i.test(title)) score -= 12;
  const dur = Number(t.duration || 0);
  if (dur >= 150 && dur <= 360) score += 10;

  return score;
}

async function searchAudiusDirect(query: string, limit = 15): Promise<AudiusTrack[]> {
  for (const base of DIRECT_AUDIUS_BASES) {
    try {
      const url = `${base}/tracks/search?query=${encodeURIComponent(query)}&limit=${limit}`;
      const res = await fetch(url);
      if (!res.ok) continue;
      const data = (await res.json()) as { data?: AudiusTrack[] };
      if (Array.isArray(data.data)) return data.data;
    } catch {
      // Try next Audius discovery host
    }
  }
  return [];
}

export async function fetchServerSongsIfAvailable(): Promise<Song[] | null> {
  const hasBackend = await isBackendApiAvailable();
  if (!hasBackend) return null;
  try {
    const res = await fetch('/api/songs');
    if (!res.ok) return null;
    const data = (await res.json()) as { songs?: Song[] };
    return Array.isArray(data.songs) && data.songs.length > 0 ? data.songs : null;
  } catch {
    return null;
  }
}

export async function addSongByTitle(
  requestedTitle: string,
  existingSongs: Song[],
): Promise<Song> {
  const cleanReq = requestedTitle.trim().slice(0, 80);
  if (!cleanReq) {
    throw new Error('Kripya gaane ka naam likhein.');
  }

  // Try Express server first on Web
  if (await isBackendApiAvailable()) {
    try {
      const res = await fetch('/api/songs/add', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: cleanReq }),
      });
      const ct = res.headers.get('content-type') || '';
      if (ct.includes('application/json')) {
        const data = (await res.json()) as { song?: Song; error?: string };
        if (res.ok && data?.song) return data.song;
        if (res.status === 404 && data?.error) throw new Error(data.error);
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes('nahi mila')) {
        throw err;
      }
      // Fall through to direct Audius search
    }
  }

  // Direct client-side Audius search (works in Android APK & static builds!)
  const [femaleResults, directResults] = await Promise.all([
    searchAudiusDirect(`${cleanReq} female`, 10),
    searchAudiusDirect(cleanReq, 12),
  ]);

  const merged = new Map<string, AudiusTrack>();
  for (const item of [...femaleResults, ...directResults]) {
    if (item.id && isCleanHindiTrack(item) && !merged.has(item.id)) {
      merged.set(item.id, item);
    }
  }

  const candidates = Array.from(merged.values());
  if (candidates.length === 0) {
    throw new Error(`"${cleanReq}" (2+ min) gaana nahi mila. Koi aur naam try karein.`);
  }

  candidates.sort((a, b) => scoreTrack(b, cleanReq) - scoreTrack(a, cleanReq));
  const best = candidates[0];
  const trackId = best.id!;

  const existing = existingSongs.find((s) => s.trackId === trackId);
  if (existing) return existing;

  return {
    id: `track-${trackId}`,
    trackId,
    title: cleanSongTitle(best.title || cleanReq),
    durationSec: Math.round(best.duration || 180),
    coverIndex: (existingSongs.length % 4) as 0 | 1 | 2 | 3,
    isCustom: true,
  };
}

export async function discoverMoreSongs(existingSongs: Song[]): Promise<Song[]> {
  // Try Express server first on Web
  if (await isBackendApiAvailable()) {
    try {
      const res = await fetch('/api/songs/discover', { method: 'POST' });
      const ct = res.headers.get('content-type') || '';
      if (res.ok && ct.includes('application/json')) {
        const data = (await res.json()) as { songs?: Song[] };
        if (Array.isArray(data.songs)) return data.songs;
      }
    } catch {
      // Fall through to direct Audius discovery
    }
  }

  // Direct client-side Audius discovery (works inside Android APK!)
  const existingTrackIds = new Set(existingSongs.map((s) => s.trackId));
  const existingTitles = new Set(existingSongs.map((s) => s.title.toLowerCase()));
  const picked: Song[] = [];

  for (let attempt = 0; attempt < 8 && picked.length < 10; attempt++) {
    const query = DISCOVERY_QUERIES[clientDiscoverCursor % DISCOVERY_QUERIES.length];
    clientDiscoverCursor++;

    const results = await searchAudiusDirect(query, 25);
    const valid = results
      .filter(isCleanHindiTrack)
      .sort((a, b) => scoreTrack(b) - scoreTrack(a));

    for (const item of valid) {
      if (picked.length >= 10) break;
      const trackId = item.id!;
      const title = cleanSongTitle(item.title || '');
      const low = title.toLowerCase();

      if (!title || existingTrackIds.has(trackId) || existingTitles.has(low)) {
        continue;
      }

      existingTrackIds.add(trackId);
      existingTitles.add(low);

      picked.push({
        id: `track-${trackId}`,
        trackId,
        title,
        durationSec: Math.round(item.duration || 180),
        coverIndex: ((existingSongs.length + picked.length) % 4) as 0 | 1 | 2 | 3,
        isCustom: true,
      });
    }
  }

  return picked;
}
