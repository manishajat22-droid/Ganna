import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { Readable } from 'stream';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { INITIAL_SONGS } from './src/data/initialSongs.ts';
import type { Song } from './src/types/song.ts';

const geminiAi = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    })
  : null;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MIN_DURATION_SEC = 120;
const MAX_DURATION_SEC = 540;
const AUDIUS_API_BASES = [
  'https://discoveryprovider.audius.co/v1',
  'https://api.audius.co/v1',
];

interface AudiusTrack {
  id?: string;
  title?: string;
  duration?: number;
  user?: { name?: string };
}

const songLibrary: Song[] = [...INITIAL_SONGS];
let discoverCursor = 0;

const SOFT_FEMALE_DISCOVERY_QUERIES = [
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

function cleanSongTitle(raw: string): string {
  let name = raw
    .replace(/y2mate\.com\s*-\s*/gi, '')
    .replace(/snapinsta\.io\s*-\s*/gi, '')
    .replace(/\[.*?\]/g, '')
    .replace(/\((MP3|256k|128k|320k|160k|Full\s+Song|Full\s+Video|Video|Lyrical|Official|Audio|Slowed|Reverb|Lofi|MyMp3Song|Songs\.pk|From).*?\)/gi, '')
    .replace(/_+/g, ' ')
    .replace(/\|.*$/g, '')
    .replace(/\s*-\s*(Full\s+Video|Full\s+Song|Lyrical|Official|Audio|MyMp3Song|Songs\.pk|Slowed|Reverb|Lofi|Arijit|Shreya|Palak|Alka|Tulsi|Asees|Jasleen|Atif|Jubin|Neha|Armaan|Vishal|Pritam|T-Series).*$/i, '')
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
    if (combined.includes(kw)) {
      score += 20;
    }
  }

  if (/remix|lofi|slowed/i.test(title)) score -= 12;
  // Prefer comfortable 2.5 to 5.5 minute full songs
  const dur = Number(t.duration || 0);
  if (dur >= 150 && dur <= 360) score += 10;

  return score;
}

async function searchAudiusTracks(query: string, limit = 15): Promise<AudiusTrack[]> {
  for (const base of AUDIUS_API_BASES) {
    try {
      const url = `${base}/tracks/search?query=${encodeURIComponent(query)}&limit=${limit}`;
      const res = await fetch(url, {
        headers: { 'User-Agent': 'MadhurMusicApp/1.0' },
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) continue;
      const data = (await res.json()) as { data?: AudiusTrack[] };
      if (Array.isArray(data.data)) return data.data;
    } catch {
      // Try next Audius discovery host
    }
  }
  return [];
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '6mb' }));

  // GET all 100+ full-length songs (>= 2 minutes each)
  app.get('/api/songs', (_req, res) => {
    res.json({ songs: songLibrary });
  });

  // GET stream full-length MP3 audio for a verified Audius trackId with Range seeking support
  app.get('/api/stream/:trackId', async (req, res) => {
    try {
      const { trackId } = req.params;
      if (!/^[a-zA-Z0-9_-]{3,24}$/.test(trackId)) {
        res.status(400).json({ error: 'Invalid track ID.' });
        return;
      }

      const upstreamHeaders: Record<string, string> = {
        'User-Agent': 'MadhurMusicApp/1.0',
      };
      if (req.headers.range) {
        upstreamHeaders.Range = req.headers.range;
      }

      let upstream: Response | null = null;
      for (const base of AUDIUS_API_BASES) {
        try {
          const upstreamUrl = `${base}/tracks/${encodeURIComponent(trackId)}/stream`;
          const candidate = await fetch(upstreamUrl, {
            headers: upstreamHeaders,
            redirect: 'follow',
            signal: AbortSignal.timeout(15000),
          });
          if (candidate.ok || candidate.status === 206) {
            upstream = candidate;
            break;
          }
        } catch {
          // Try fallback discovery host
        }
      }

      if (!upstream) {
        res.status(502).json({ error: 'Gaana stream load nahi ho saka.' });
        return;
      }

      res.status(upstream.status);
      const contentType = upstream.headers.get('content-type') || 'audio/mpeg';
      const contentLength = upstream.headers.get('content-length');
      const contentRange = upstream.headers.get('content-range');
      const acceptRanges = upstream.headers.get('accept-ranges') || 'bytes';

      res.setHeader('Content-Type', contentType);
      res.setHeader('Accept-Ranges', acceptRanges);
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      if (contentLength) res.setHeader('Content-Length', contentLength);
      if (contentRange) res.setHeader('Content-Range', contentRange);

      if (upstream.body) {
        const nodeStream = Readable.fromWeb(
          upstream.body as unknown as import('stream/web').ReadableStream,
        );
        res.on('close', () => {
          nodeStream.destroy();
        });
        nodeStream.on('error', () => {
          if (!res.writableEnded) res.end();
        });
        nodeStream.pipe(res);
      } else {
        const buf = Buffer.from(await upstream.arrayBuffer());
        res.end(buf);
      }
    } catch (err) {
      console.error('Error streaming full song:', err);
      if (!res.headersSent) {
        res.status(500).json({ error: 'Gaana chalane mein dikkat aayi.' });
      }
    }
  });

  // POST search & add a real full-length (>= 2 min) Hindi song by name
  app.post('/api/songs/add', async (req, res) => {
    try {
      const rawTitle =
        typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 80) : '';

      if (!rawTitle) {
        res.status(400).json({ error: 'Kripya gaane ka naam likhein.' });
        return;
      }

      const [femaleResults, directResults] = await Promise.all([
        searchAudiusTracks(`${rawTitle} female`, 10),
        searchAudiusTracks(rawTitle, 12),
      ]);

      const merged = new Map<string, AudiusTrack>();
      for (const item of [...femaleResults, ...directResults]) {
        if (item.id && isCleanHindiTrack(item) && !merged.has(item.id)) {
          merged.set(item.id, item);
        }
      }

      const candidates = Array.from(merged.values());
      if (candidates.length === 0) {
        res.status(404).json({
          error: `"${rawTitle}" (2+ min) gaana nahi mila. Koi aur naam try karein.`,
        });
        return;
      }

      candidates.sort((a, b) => scoreTrack(b, rawTitle) - scoreTrack(a, rawTitle));
      const best = candidates[0];
      const trackId = best.id!;

      const existing = songLibrary.find((s) => s.trackId === trackId);
      if (existing) {
        res.json({ song: existing, alreadyExists: true });
        return;
      }

      const newSong: Song = {
        id: `track-${trackId}`,
        trackId,
        title: cleanSongTitle(best.title || rawTitle),
        durationSec: Math.round(best.duration || 180),
        coverIndex: (songLibrary.length % 4) as 0 | 1 | 2 | 3,
        isCustom: true,
      };

      songLibrary.unshift(newSong);
      res.json({ song: newSong });
    } catch (err) {
      console.error('Error in /api/songs/add:', err);
      res.status(500).json({ error: 'Naya gaana khojne mein samasya aayi.' });
    }
  });

  // POST discover 5 fresh full-length (>= 2 min) soft Hindi songs
  app.post('/api/songs/discover', async (_req, res) => {
    try {
      const existingTrackIds = new Set(songLibrary.map((s) => s.trackId));
      const existingTitles = new Set(songLibrary.map((s) => s.title.toLowerCase()));
      const picked: Song[] = [];

      for (let attempt = 0; attempt < 10 && picked.length < 10; attempt++) {
        const query =
          SOFT_FEMALE_DISCOVERY_QUERIES[
            discoverCursor % SOFT_FEMALE_DISCOVERY_QUERIES.length
          ];
        discoverCursor++;

        const results = await searchAudiusTracks(query, 30);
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
            coverIndex: ((songLibrary.length + picked.length) % 4) as 0 | 1 | 2 | 3,
            isCustom: true,
          });
        }
      }

      if (picked.length > 0) {
        songLibrary.unshift(...picked);
      }

      res.json({ songs: picked });
    } catch (err) {
      console.error('Error in /api/songs/discover:', err);
      res.status(500).json({ error: 'Naye gaane load nahi ho sake.' });
    }
  });

  // POST transcribe recorded Hindi/Hinglish/English voice command via gemini-3.5-transcribe
  app.post('/api/voice/transcribe', async (req, res) => {
    try {
      const audioBase64 =
        typeof req.body?.audioBase64 === 'string' ? req.body.audioBase64.trim() : '';
      const rawMime =
        typeof req.body?.mimeType === 'string' ? req.body.mimeType.trim() : 'audio/webm';
      const mimeType = rawMime.split(';')[0] || 'audio/webm';

      if (!audioBase64 || audioBase64.length < 32) {
        res.status(400).json({ error: 'Awaaz record nahi ho saki. Dobara bolein.' });
        return;
      }

      if (!geminiAi) {
        res.status(503).json({
          error: 'Server transcription abhi uplabdh nahi hai. Browser mic ya text command use karein.',
        });
        return;
      }

      const response = await geminiAi.models.generateContent({
        model: 'gemini-3.5-transcribe',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: audioBase64,
              },
            },
            {
              text: 'Transcribe this short Hindi, Hinglish, or English music voice command verbatim in Latin/Roman script (for example: "Hey voice Pal Pal gana chalao"). Return only the spoken words with no extra explanation.',
            },
          ],
        },
      });

      const transcript = (response.text ?? '').trim();
      res.json({ transcript });
    } catch (err) {
      console.error('Error in /api/voice/transcribe:', err);
      res.status(502).json({
        error: 'Awaaz samajhne mein samasya aayi. Kripya dobara bolein.',
      });
    }
  });

  app.get('/api/health', (_req, res) => {
    res.status(200).json({ ok: true });
  });

  const distDir = path.resolve(__dirname, 'dist');
  const distIndex = path.join(distDir, 'index.html');
  const isDev = process.env.NODE_ENV === 'development';
  const shouldServeDist = !isDev && fs.existsSync(distIndex);

  if (shouldServeDist) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(distIndex);
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Madhur server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
