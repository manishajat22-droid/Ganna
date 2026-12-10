import type { Song } from '../types/song.ts';

export type VoiceAction =
  | { type: 'play_song'; query: string; raw: string }
  | { type: 'pause'; raw: string }
  | { type: 'resume'; raw: string }
  | { type: 'next'; raw: string }
  | { type: 'prev'; raw: string }
  | { type: 'volume_up'; raw: string }
  | { type: 'volume_down'; raw: string }
  | { type: 'open_private'; raw: string }
  | { type: 'open_favorites'; raw: string }
  | { type: 'open_equalizer'; raw: string }
  | { type: 'unknown'; raw: string };

// Lightweight Devanagari -> Roman Hinglish transliteration so Hindi speech matches Roman titles cleanly
const DEVANAGARI_VOWELS: Record<string, string> = {
  अ: 'a',
  आ: 'aa',
  इ: 'i',
  ई: 'ee',
  उ: 'u',
  ऊ: 'oo',
  ऋ: 'ri',
  ए: 'e',
  ऐ: 'ai',
  ओ: 'o',
  औ: 'au',
  ऑ: 'o',
};

const DEVANAGARI_MATRAS: Record<string, string> = {
  'ा': 'a',
  'ि': 'i',
  'ी': 'i',
  'ु': 'u',
  'ू': 'oo',
  'ृ': 'ri',
  'े': 'e',
  'ै': 'ai',
  'ो': 'o',
  'ौ': 'au',
  'ॉ': 'o',
  'ॅ': 'e',
  'ं': 'n',
  'ँ': 'n',
  'ः': 'h',
};

const DEVANAGARI_CONSONANTS: Record<string, string> = {
  क: 'k',
  ख: 'kh',
  ग: 'g',
  घ: 'gh',
  ङ: 'n',
  च: 'ch',
  छ: 'chh',
  ज: 'j',
  झ: 'jh',
  ञ: 'n',
  ट: 't',
  ठ: 'th',
  ड: 'd',
  ढ: 'dh',
  ण: 'n',
  त: 't',
  थ: 'th',
  द: 'd',
  ध: 'dh',
  न: 'n',
  प: 'p',
  फ: 'ph',
  ब: 'b',
  भ: 'bh',
  म: 'm',
  य: 'y',
  र: 'r',
  ल: 'l',
  व: 'v',
  श: 'sh',
  ष: 'sh',
  स: 's',
  ह: 'h',
  ळ: 'l',
  क़: 'q',
  ख़: 'kh',
  ग़: 'g',
  ज़: 'z',
  ड़: 'r',
  ढ़: 'rh',
  फ़: 'f',
};

const HALANT = '्';

export function transliterateDevanagariToRoman(input: string): string {
  if (!/[\u0900-\u097F]/.test(input)) return input;

  let out = '';
  const chars = Array.from(input);
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const next = chars[i + 1];

    // Nukta combinations (e.g. ज + ़ -> z)
    if (next === '़' && DEVANAGARI_CONSONANTS[ch + next]) {
      const base = DEVANAGARI_CONSONANTS[ch + next];
      const after = chars[i + 2];
      i++;
      if (after === HALANT) {
        out += base;
        i++;
      } else if (after && DEVANAGARI_MATRAS[after]) {
        out += base + DEVANAGARI_MATRAS[after];
        i++;
      } else {
        const isWordEnd = !after || /\s|[.,!?]/.test(after);
        out += isWordEnd ? base : base + 'a';
      }
      continue;
    }

    if (DEVANAGARI_CONSONANTS[ch]) {
      const base = DEVANAGARI_CONSONANTS[ch];
      if (next === HALANT) {
        out += base;
        i++;
      } else if (next && DEVANAGARI_MATRAS[next]) {
        out += base + DEVANAGARI_MATRAS[next];
        i++;
      } else {
        const isWordEnd = !next || /\s|[.,!?]/.test(next);
        out += isWordEnd ? base : base + 'a';
      }
      continue;
    }

    if (DEVANAGARI_VOWELS[ch]) {
      out += DEVANAGARI_VOWELS[ch];
      continue;
    }

    if (DEVANAGARI_MATRAS[ch]) {
      out += DEVANAGARI_MATRAS[ch];
      continue;
    }

    if (ch === HALANT || ch === '़') continue;
    out += ch;
  }

  return out;
}

export function normalizeHinglish(raw: string): string {
  return transliterateDevanagariToRoman(raw)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const WAKE_WORD_REGEX =
  /^(?:(?:hey|he|hay|hi|ok|okay|hello|o)\s+)?(?:voice|vois|voic|boys|bois|madhur|madur|music|player)\b[\s,]*/i;

export function hasWakeWord(raw: string): boolean {
  const norm = normalizeHinglish(raw);
  return /\b(?:hey|he|hay|hi|ok|okay|hello)\s+(?:voice|vois|voic|boys|bois|madhur|madur)\b/i.test(
    norm,
  ) || /^(?:voice|vois|madhur)\b/i.test(norm);
}

export function stripWakeWord(raw: string): string {
  const norm = normalizeHinglish(raw);
  // If wake word appears mid-sentence (e.g. "haan hey voice pal pal chalao"), take everything after it
  const midMatch = norm.match(
    /\b(?:hey|he|hay|hi|ok|okay|hello)\s+(?:voice|vois|voic|boys|bois|madhur|madur)\b(.*)$/i,
  );
  if (midMatch && midMatch[1]) {
    return midMatch[1].trim();
  }
  return norm.replace(WAKE_WORD_REGEX, '').trim();
}

export function parseVoiceCommand(
  rawTranscript: string,
  requireWakeWord = false,
): VoiceAction | null {
  const trimmed = rawTranscript.trim();
  if (!trimmed) return null;

  const normFull = normalizeHinglish(trimmed);
  if (!normFull) return null;

  if (requireWakeWord && !hasWakeWord(trimmed)) {
    return null;
  }

  const body = stripWakeWord(trimmed);
  if (!body) {
    // User only said "Hey voice" — ignore until they speak a command
    return null;
  }

  // Playback control commands
  if (
    /^(?:pause|stop|roko|rok\s*do|band\s*karo|band|chup|thamo|pause\s*karo|gana\s*roko|gaana\s*roko|gana\s*band|gaana\s*band)$/i.test(
      body,
    )
  ) {
    return { type: 'pause', raw: trimmed };
  }

  if (
    /^(?:play|resume|chalu|chalu\s*karo|chalao|chlao|start|phir\s*se\s*chalao|gana\s*chalao|gaana\s*chalao|song\s*play)$/i.test(
      body,
    )
  ) {
    return { type: 'resume', raw: trimmed };
  }

  if (
    /\b(?:next|agla|aage|doosra|dusra|badlo|change\s*song|skip)\b/i.test(body) &&
    body.split(' ').length <= 4
  ) {
    return { type: 'next', raw: trimmed };
  }

  if (
    /\b(?:previous|prev|pichla|pichhla|peeche|piche|back|wapas)\b/i.test(body) &&
    body.split(' ').length <= 4
  ) {
    return { type: 'prev', raw: trimmed };
  }

  if (
    /\b(?:volume\s*up|awaz\s*badhao|aawaz\s*badhao|avaz\s*badhao|sound\s*badhao|tez\s*karo|louder|zyada\s*awaz|badhao)\b/i.test(
      body,
    )
  ) {
    return { type: 'volume_up', raw: trimmed };
  }

  if (
    /\b(?:volume\s*down|awaz\s*kam|aawaz\s*kam|avaz\s*kam|sound\s*kam|dheere\s*karo|dhire\s*karo|quieter|kam\s*karo)\b/i.test(
      body,
    )
  ) {
    return { type: 'volume_down', raw: trimmed };
  }

  if (/\b(?:private|private\s*folder|gupt)\b/i.test(body)) {
    return { type: 'open_private', raw: trimmed };
  }

  if (/\b(?:pasandida|favorite|favourite|favorites|favourites)\b/i.test(body)) {
    return { type: 'open_favorites', raw: trimmed };
  }

  if (/\b(?:equalizer|equaliser|eq|bass\s*boost)\b/i.test(body)) {
    return { type: 'open_equalizer', raw: trimmed };
  }

  // Extract song title by stripping action/filler words in Hindi, Hinglish, and English
  const songQuery = body
    .replace(
      /\b(?:please|plz|ji|zara|jara|mujhe|mere\s*liye|mera|koi|wala|wali)\b/gi,
      ' ',
    )
    .replace(
      /\b(?:play|start|chalao|chlao|chala\s*do|chala|chalana|chalaiye|bajaao|bajao|baja\s*do|lagao|laga\s*do|sunao|sunaao|sunna\s*hai|sun\s*na\s*hai|chahiye|chaiye|karo|kar\s*do|kardo|on\s*karo)\b/gi,
      ' ',
    )
    .replace(/\b(?:gaana|gana|gaane|gane|ganna|song|songs|music|track)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (songQuery.length >= 2) {
    return { type: 'play_song', query: songQuery, raw: trimmed };
  }

  return { type: 'unknown', raw: trimmed };
}

function phoneticNormalize(str: string): string {
  return str
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/aa+/g, 'a')
    .replace(/ee+/g, 'i')
    .replace(/oo+/g, 'u')
    .replace(/ph/g, 'f')
    .replace(/bh/g, 'b')
    .replace(/kh/g, 'k')
    .replace(/gh/g, 'g')
    .replace(/th/g, 't')
    .replace(/dh/g, 'd')
    .replace(/sh/g, 's')
    .replace(/w/g, 'v')
    .replace(/z/g, 'j')
    .replace(/\s+/g, ' ')
    .trim();
}

export function findBestMatchingSong(query: string, songs: Song[]): Song | null {
  const qNorm = normalizeHinglish(query);
  if (!qNorm) return null;
  const qPhon = phoneticNormalize(qNorm);
  const qTokens = qNorm.split(' ').filter(Boolean);
  const qPhonTokens = qPhon.split(' ').filter(Boolean);

  let bestSong: Song | null = null;
  let bestScore = 0;

  for (const song of songs) {
    const tNorm = normalizeHinglish(song.title);
    const tPhon = phoneticNormalize(tNorm);

    let score = 0;

    if (tNorm === qNorm) {
      score = 100;
    } else if (tPhon === qPhon) {
      score = 95;
    } else if (tNorm.startsWith(qNorm)) {
      score = 88 - Math.min(10, (tNorm.length - qNorm.length) * 0.2);
    } else if (tPhon.startsWith(qPhon)) {
      score = 82 - Math.min(10, (tPhon.length - qPhon.length) * 0.2);
    } else if (tNorm.includes(qNorm)) {
      score = 74;
    } else if (tPhon.includes(qPhon)) {
      score = 68;
    } else if (qNorm.includes(tNorm) && tNorm.length >= 4) {
      score = 62;
    } else {
      // Token-level overlap
      const tTokens = tNorm.split(' ').filter(Boolean);
      const tPhonTokens = tPhon.split(' ').filter(Boolean);
      let matched = 0;
      for (let i = 0; i < qTokens.length; i++) {
        const qt = qTokens[i];
        const qpt = qPhonTokens[i];
        if (
          tTokens.some((tt) => tt === qt || (qt.length >= 3 && tt.startsWith(qt))) ||
          tPhonTokens.some((tt) => tt === qpt || (qpt.length >= 3 && tt.startsWith(qpt)))
        ) {
          matched++;
        }
      }
      if (qTokens.length > 0 && matched > 0) {
        const ratio = matched / qTokens.length;
        if (ratio >= 0.75) {
          score = Math.round(58 * ratio);
        }
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestSong = song;
    }
  }

  return bestScore >= 52 ? bestSong : null;
}

// Type-safe Web Speech API accessor
export interface BrowserSpeechRecognitionEvent {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      [altIndex: number]: {
        transcript: string;
        confidence: number;
      };
    };
  };
}

export interface BrowserSpeechRecognitionErrorEvent {
  error: string;
  message?: string;
}

export interface BrowserSpeechRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onresult: ((event: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: ((event: BrowserSpeechRecognitionErrorEvent) => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

export function createBrowserSpeechRecognition(): BrowserSpeechRecognition | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => BrowserSpeechRecognition;
    webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
  };
  const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  if (!Ctor) return null;
  try {
    return new Ctor();
  } catch {
    return null;
  }
}
