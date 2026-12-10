import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  Bluetooth,
  Heart,
  ImagePlus,
  KeyRound,
  Loader2,
  Lock,
  LockOpen,
  Mic,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { INITIAL_SONGS } from './data/initialSongs.ts';
import { COVER_FALLBACK_GRADIENTS, SONG_COVERS } from './data/covers.ts';
import { madhurAudio } from './lib/audioEngine.ts';
import {
  deleteLocalMediaFile,
  getLocalMediaUrl,
  readMediaDuration,
  saveLocalMediaFile,
} from './lib/localMediaStore.ts';
import {
  createBrowserSpeechRecognition,
  findBestMatchingSong,
  parseVoiceCommand,
  type BrowserSpeechRecognition,
} from './lib/voiceCommands.ts';
import {
  addSongByTitle,
  discoverMoreSongs,
  fetchServerSongsIfAvailable,
} from './lib/songApi.ts';
import { NowPlayingPanel } from './components/NowPlayingPanel.tsx';
import { NewSongModal } from './components/NewSongModal.tsx';
import { DualBluetoothModal } from './components/DualBluetoothModal.tsx';
import { PrivatePasswordModal } from './components/PrivatePasswordModal.tsx';
import { VoiceControlModal } from './components/VoiceControlModal.tsx';
import { EqualizerModal } from './components/EqualizerModal.tsx';
import type {
  AudioOutputDevice,
  DualBluetoothConfig,
  EqualizerConfig,
  GalleryItem,
  Song,
} from './types/song.ts';

type ActiveTab = 'all' | 'favorites' | 'private';

const FAVORITES_STORAGE_KEY = 'madhur_favorite_song_ids_v2';
const PRIVATE_IDS_STORAGE_KEY = 'madhur_private_song_ids_v1';
const PRIVATE_PASS_STORAGE_KEY = 'madhur_private_folder_pass_v1';
const DELETED_IDS_STORAGE_KEY = 'madhur_deleted_song_ids_v1';
const LOCAL_SONGS_STORAGE_KEY = 'madhur_local_imported_songs_v1';
const GALLERY_ITEMS_STORAGE_KEY = 'madhur_gallery_items_v1';
const EQUALIZER_STORAGE_KEY = 'madhur_equalizer_v1';
const DEFAULT_DEMO_PASSWORD = '12345';

const DEFAULT_EQUALIZER_CONFIG: EqualizerConfig = {
  enabled: false,
  presetId: 'normal',
  bands: [0, 0, 0, 0, 0],
  bassBoost: 0,
};

function cleanImportedFileName(filename: string): string {
  const withoutExt = filename.replace(/\.[^/.]+$/, '');
  const cleaned = withoutExt.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  return (cleaned || 'Imported Gaana').slice(0, 48);
}

export default function App() {
  const [localImportedSongs, setLocalImportedSongs] = useState<Song[]>(() => {
    try {
      const raw = localStorage.getItem(LOCAL_SONGS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore
    }
    return [];
  });

  const [serverSongs, setServerSongs] = useState<Song[]>(INITIAL_SONGS);

  const [deletedIds, setDeletedIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(DELETED_IDS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore
    }
    return [];
  });

  const [galleryItems, setGalleryItems] = useState<GalleryItem[]>(() => {
    try {
      const raw = localStorage.getItem(GALLERY_ITEMS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore
    }
    return [];
  });
  const [galleryUrls, setGalleryUrls] = useState<Record<string, string>>({});
  const [lightboxItem, setLightboxItem] = useState<GalleryItem | null>(null);
  const [isImportingGallery, setIsImportingGallery] = useState(false);

  const [activeTab, setActiveTab] = useState<ActiveTab>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [favoriteIds, setFavoriteIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(FAVORITES_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore
    }
    return [INITIAL_SONGS[0].id, INITIAL_SONGS[1].id];
  });

  // Private Folder state (password-protected, default demo password 12345)
  const [privateIds, setPrivateIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(PRIVATE_IDS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore
    }
    return [];
  });
  const [privatePassword, setPrivatePassword] = useState<string>(() => {
    try {
      return localStorage.getItem(PRIVATE_PASS_STORAGE_KEY) || DEFAULT_DEMO_PASSWORD;
    } catch {
      return DEFAULT_DEMO_PASSWORD;
    }
  });
  const [isPrivateUnlocked, setIsPrivateUnlocked] = useState(false);
  const [privateModalMode, setPrivateModalMode] = useState<'unlock' | 'change' | null>(null);
  const [isPickingForPrivate, setIsPickingForPrivate] = useState(false);

  // Combined songs list (imported first, then server songs, excluding deleted)
  const songs = useMemo(() => {
    const deletedSet = new Set(deletedIds);
    const seen = new Set<string>();
    const merged: Song[] = [];
    for (const s of [...localImportedSongs, ...serverSongs]) {
      if (deletedSet.has(s.id) || seen.has(s.id)) continue;
      seen.add(s.id);
      merged.push(s);
    }
    return merged;
  }, [localImportedSongs, serverSongs, deletedIds]);

  const [currentSongId, setCurrentSongId] = useState<string>(INITIAL_SONGS[0].id);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoadingAudio, setIsLoadingAudio] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(INITIAL_SONGS[0].durationSec);
  const [volume, setVolume] = useState(0.85);
  const [isLooping, setIsLooping] = useState(false);
  const [waveform, setWaveform] = useState<number[]>(() =>
    Array.from({ length: 24 }, () => 0.12),
  );

  const [isNewModalOpen, setIsNewModalOpen] = useState(false);
  const [isCreatingSong, setIsCreatingSong] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [isDiscovering, setIsDiscovering] = useState(false);
  const [discoverError, setDiscoverError] = useState<string | null>(null);
  const [isMobilePlayerOpen, setIsMobilePlayerOpen] = useState(false);

  // Undo toast for deleted songs
  const [lastDeletedSong, setLastDeletedSong] = useState<{
    song: Song;
    wasPrivate: boolean;
  } | null>(null);
  const undoTimerRef = useRef<number | null>(null);
  const pendingDeleteLocalIdRef = useRef<string | null>(null);

  // Dual Bluetooth state
  const [isDualModalOpen, setIsDualModalOpen] = useState(false);
  const [audioDevices, setAudioDevices] = useState<AudioOutputDevice[]>([]);
  const [isScanningDevices, setIsScanningDevices] = useState(false);
  const [dualConfig, setDualConfig] = useState<DualBluetoothConfig>({
    enabled: false,
    device1Id: 'default',
    device2Id: '',
    volume1: 1,
    volume2: 1,
    syncOffsetMs: 0,
  });

  // Equalizer state (real-time 5-band Web Audio API DSP)
  const [isEqualizerOpen, setIsEqualizerOpen] = useState(false);
  const [eqConfig, setEqConfig] = useState<EqualizerConfig>(() => {
    try {
      const raw = localStorage.getItem(EQUALIZER_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<EqualizerConfig>;
        if (Array.isArray(parsed.bands) && parsed.bands.length === 5) {
          return {
            enabled: Boolean(parsed.enabled),
            presetId: parsed.presetId || 'custom',
            bands: parsed.bands.map((v) => Number(v) || 0) as [
              number,
              number,
              number,
              number,
              number,
            ],
            bassBoost: Number(parsed.bassBoost) || 0,
          };
        }
      }
    } catch {
      // Ignore
    }
    return DEFAULT_EQUALIZER_CONFIG;
  });

  // Hey Voice state
  const [isVoiceModalOpen, setIsVoiceModalOpen] = useState(false);
  const [isVoiceListening, setIsVoiceListening] = useState(false);
  const [isVoiceAlwaysOn, setIsVoiceAlwaysOn] = useState(false);
  const [isVoiceTranscribing, setIsVoiceTranscribing] = useState(false);
  const [voiceInterim, setVoiceInterim] = useState('');
  const [voiceLastTranscript, setVoiceLastTranscript] = useState('');
  const [voiceFeedback, setVoiceFeedback] = useState('');
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [voiceToast, setVoiceToast] = useState<string | null>(null);
  const speechSupported = useMemo(() => {
    if (typeof window === 'undefined') return false;
    const w = window as unknown as {
      SpeechRecognition?: unknown;
      webkitSpeechRecognition?: unknown;
    };
    return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
  }, []);

  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recordStopTimerRef = useRef<number | null>(null);
  const voiceToastTimerRef = useRef<number | null>(null);
  const isVoiceAlwaysOnRef = useRef(false);
  const voiceRestartTimerRef = useRef<number | null>(null);
  const lastVoiceExecRef = useRef<{ text: string; at: number }>({ text: '', at: 0 });
  const preListenVolumeRef = useRef<number | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const importTargetPrivateRef = useRef(false);

  const loadTokenRef = useRef(0);
  const isLoopingRef = useRef(isLooping);
  isLoopingRef.current = isLooping;

  const songsRef = useRef(songs);
  songsRef.current = songs;

  const currentSongIdRef = useRef(currentSongId);
  currentSongIdRef.current = currentSongId;

  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;

  const privateIdsRef = useRef(privateIds);
  privateIdsRef.current = privateIds;

  const isPrivateUnlockedRef = useRef(isPrivateUnlocked);
  isPrivateUnlockedRef.current = isPrivateUnlocked;

  const volumeRef = useRef(volume);
  volumeRef.current = volume;

  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;

  const isDualBluetoothActive =
    dualConfig.enabled &&
    Boolean(dualConfig.device2Id) &&
    dualConfig.device2Id !== dualConfig.device1Id;

  // Sync song list from Express server when running on Web (skips cleanly in Android APK)
  useEffect(() => {
    let active = true;
    void fetchServerSongsIfAvailable().then((remoteSongs) => {
      if (active && remoteSongs && remoteSongs.length > 0) {
        setServerSongs(remoteSongs);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Hydrate IndexedDB object URLs for imported Gallery photos
  useEffect(() => {
    let active = true;
    async function hydrate() {
      const next: Record<string, string> = {};
      for (const item of galleryItems) {
        const url = await getLocalMediaUrl(item.id);
        if (url) next[item.id] = url;
      }
      if (active) setGalleryUrls(next);
    }
    if (galleryItems.length > 0) {
      void hydrate();
    } else {
      setGalleryUrls({});
    }
    return () => {
      active = false;
    };
  }, [galleryItems]);

  // Listen for Bluetooth hardware changes
  useEffect(() => {
    const md = navigator.mediaDevices;
    if (!md?.addEventListener) return;
    const handleDeviceChange = () => {
      void madhurAudio.enumerateOutputDevices(false).then((list) => {
        setAudioDevices(list);
      });
    };
    md.addEventListener('devicechange', handleDeviceChange);
    return () => {
      md.removeEventListener('devicechange', handleDeviceChange);
    };
  }, []);

  // Persist user data cleanly in localStorage
  useEffect(() => {
    try {
      localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(favoriteIds));
    } catch {
      // Ignore
    }
  }, [favoriteIds]);

  useEffect(() => {
    try {
      localStorage.setItem(PRIVATE_IDS_STORAGE_KEY, JSON.stringify(privateIds));
    } catch {
      // Ignore
    }
  }, [privateIds]);

  useEffect(() => {
    try {
      localStorage.setItem(PRIVATE_PASS_STORAGE_KEY, privatePassword);
    } catch {
      // Ignore
    }
  }, [privatePassword]);

  useEffect(() => {
    try {
      localStorage.setItem(DELETED_IDS_STORAGE_KEY, JSON.stringify(deletedIds));
    } catch {
      // Ignore
    }
  }, [deletedIds]);

  useEffect(() => {
    try {
      localStorage.setItem(LOCAL_SONGS_STORAGE_KEY, JSON.stringify(localImportedSongs));
    } catch {
      // Ignore
    }
  }, [localImportedSongs]);

  useEffect(() => {
    try {
      localStorage.setItem(GALLERY_ITEMS_STORAGE_KEY, JSON.stringify(galleryItems));
    } catch {
      // Ignore
    }
  }, [galleryItems]);

  useEffect(() => {
    madhurAudio.updateEqualizerConfig(eqConfig);
    try {
      localStorage.setItem(EQUALIZER_STORAGE_KEY, JSON.stringify(eqConfig));
    } catch {
      // Ignore
    }
  }, [eqConfig]);

  const currentSong = useMemo(
    () => songs.find((s) => s.id === currentSongId) ?? songs[0] ?? INITIAL_SONGS[0],
    [songs, currentSongId],
  );

  const visibleSongs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return songs.filter((song) => {
      const inPrivate = privateIds.includes(song.id);
      if (activeTab === 'private') {
        if (!isPrivateUnlocked || !inPrivate) return false;
      } else if (activeTab === 'favorites') {
        if (inPrivate || !favoriteIds.includes(song.id)) return false;
      } else {
        if (inPrivate) return false;
      }
      if (q && !song.title.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [songs, activeTab, favoriteIds, privateIds, isPrivateUnlocked, searchQuery]);

  const visibleGalleryItems = useMemo(() => {
    if (activeTab === 'private') {
      return isPrivateUnlocked ? galleryItems.filter((g) => g.isPrivate) : [];
    }
    if (activeTab === 'all') {
      return galleryItems.filter((g) => !g.isPrivate);
    }
    return [];
  }, [galleryItems, activeTab, isPrivateUnlocked]);

  const publicSongsForPicker = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return songs
      .filter((song) => !privateIds.includes(song.id))
      .filter((song) => (!q ? true : song.title.toLowerCase().includes(q)))
      .slice(0, 18);
  }, [songs, privateIds, searchQuery]);

  const playSong = useCallback(async (song: Song) => {
    const token = ++loadTokenRef.current;
    setCurrentSongId(song.id);
    setAudioError(null);
    setIsLoadingAudio(true);
    setCurrentTime(0);
    setDuration(song.durationSec);

    try {
      let directSrc: string | undefined;
      if (song.isLocalImport && song.localMediaId) {
        const localUrl = await getLocalMediaUrl(song.localMediaId);
        if (!localUrl) {
          throw new Error('Imported file nahi mili. Dobara import karein.');
        }
        directSrc = localUrl;
      }

      await madhurAudio.playTrack(song.trackId, directSrc);
      if (token !== loadTokenRef.current) return;
      setIsLoadingAudio(false);
      setIsPlaying(true);
      const d = madhurAudio.getDuration();
      if (d > 0) setDuration(d);
    } catch (err: unknown) {
      if (token !== loadTokenRef.current) return;
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setIsLoadingAudio(false);
      setIsPlaying(false);
      setAudioError(
        err instanceof Error ? err.message : 'Gaana chalane mein samasya aayi.',
      );
    }
  }, []);

  const getPlaybackQueue = useCallback((): Song[] => {
    const all = songsRef.current;
    const priv = privateIdsRef.current;
    if (activeTabRef.current === 'private') {
      return all.filter((s) => priv.includes(s.id));
    }
    return all.filter((s) => !priv.includes(s.id));
  }, []);

  const handleNext = useCallback(() => {
    const list = getPlaybackQueue();
    if (list.length === 0) return;
    const idx = list.findIndex((s) => s.id === currentSongIdRef.current);
    const nextSong = list[(idx + 1) % list.length];
    if (nextSong) {
      void playSong(nextSong);
    }
  }, [getPlaybackQueue, playSong]);

  const handlePrev = useCallback(() => {
    const list = getPlaybackQueue();
    if (list.length === 0) return;
    const idx = list.findIndex((s) => s.id === currentSongIdRef.current);
    const prevSong = list[(idx - 1 + list.length) % list.length];
    if (prevSong) {
      void playSong(prevSong);
    }
  }, [getPlaybackQueue, playSong]);

  useEffect(() => {
    madhurAudio.setCallbacks({
      onDuration: (d) => setDuration(d),
      onPlaying: () => {
        setIsLoadingAudio(false);
        setIsPlaying(true);
      },
      onWaiting: () => {
        setIsLoadingAudio(true);
      },
      onError: (msg) => {
        setIsLoadingAudio(false);
        setIsPlaying(false);
        setAudioError(msg);
      },
      onEnded: () => {
        if (isLoopingRef.current) {
          madhurAudio.seek(0);
          void madhurAudio.resume();
          setIsPlaying(true);
          setCurrentTime(0);
        } else {
          setIsPlaying(false);
          handleNext();
        }
      },
    });
    return () => {
      madhurAudio.setCallbacks({});
    };
  }, [handleNext]);

  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;

    const tick = () => {
      setCurrentTime(madhurAudio.getCurrentTime());
      const d = madhurAudio.getDuration();
      if (d > 0) setDuration(d);
      setWaveform(madhurAudio.getWaveformLevels(24));
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    return () => cancelAnimationFrame(rafId);
  }, [isPlaying]);

  useEffect(() => {
    return () => {
      madhurAudio.stop();
      if (undoTimerRef.current !== null) clearTimeout(undoTimerRef.current);
      if (voiceToastTimerRef.current !== null) clearTimeout(voiceToastTimerRef.current);
      if (voiceRestartTimerRef.current !== null) clearTimeout(voiceRestartTimerRef.current);
      if (recordStopTimerRef.current !== null) clearTimeout(recordStopTimerRef.current);
      try {
        recognitionRef.current?.abort();
      } catch {
        // Ignore
      }
      mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const handleTogglePlay = useCallback(() => {
    if (isLoadingAudio) return;
    if (isPlaying) {
      madhurAudio.pause();
      setIsPlaying(false);
      return;
    }
    if (madhurAudio.getCurrentTrackId() === currentSong.trackId && duration > 0) {
      void madhurAudio
        .resume()
        .then(() => {
          setAudioError(null);
          setIsPlaying(true);
        })
        .catch((err: unknown) => {
          if (err instanceof DOMException && err.name === 'AbortError') return;
          setIsPlaying(false);
          setAudioError('Gaana chalu karne mein samasya aayi. Dobara tap karein.');
        });
    } else {
      void playSong(currentSong);
    }
  }, [isLoadingAudio, isPlaying, duration, currentSong, playSong]);

  const handleSelectRow = useCallback(
    (song: Song) => {
      if (song.id === currentSongId && !isLoadingAudio && !audioError) {
        handleTogglePlay();
      } else {
        void playSong(song);
      }
    },
    [currentSongId, isLoadingAudio, audioError, handleTogglePlay, playSong],
  );

  // Sync Android / Bluetooth MediaSession controls & lockscreen metadata
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: currentSong.title,
        artist: 'Madhur',
        album: 'Madhur',
      });
      navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
      navigator.mediaSession.setActionHandler('play', () => {
        if (!isPlayingRef.current) handleTogglePlay();
      });
      navigator.mediaSession.setActionHandler('pause', () => {
        if (isPlayingRef.current) handleTogglePlay();
      });
      navigator.mediaSession.setActionHandler('nexttrack', handleNext);
      navigator.mediaSession.setActionHandler('previoustrack', handlePrev);
    } catch {
      // Ignore unsupported MediaSession handlers
    }
  }, [currentSong.title, isPlaying, handleTogglePlay, handleNext, handlePrev]);

  const handleSeek = useCallback((time: number) => {
    madhurAudio.seek(time);
    setCurrentTime(time);
  }, []);

  const handleVolumeChange = useCallback((vol: number) => {
    setVolume(vol);
    madhurAudio.setVolume(vol);
  }, []);

  const toggleFavorite = useCallback((songId: string) => {
    setFavoriteIds((prev) =>
      prev.includes(songId) ? prev.filter((id) => id !== songId) : [...prev, songId],
    );
  }, []);

  const togglePrivateSong = useCallback(
    (songId: string) => {
      setPrivateIds((prev) => {
        const isAlreadyPrivate = prev.includes(songId);
        const next = isAlreadyPrivate
          ? prev.filter((id) => id !== songId)
          : [songId, ...prev];
        if (!isAlreadyPrivate && !isPrivateUnlocked && songId === currentSongIdRef.current) {
          madhurAudio.pause();
          setIsPlaying(false);
          const fallbackPublic = songsRef.current.find((s) => !next.includes(s.id));
          if (fallbackPublic) {
            setCurrentSongId(fallbackPublic.id);
            setDuration(fallbackPublic.durationSec);
            setCurrentTime(0);
          }
        }
        return next;
      });
    },
    [isPrivateUnlocked],
  );

  const handleDeleteSong = useCallback((song: Song) => {
    const wasPrivate = privateIdsRef.current.includes(song.id);

    if (song.id === currentSongIdRef.current) {
      madhurAudio.stop();
      setIsPlaying(false);
      setCurrentTime(0);
      const nextAvailable = songsRef.current.find((s) => s.id !== song.id);
      if (nextAvailable) {
        setCurrentSongId(nextAvailable.id);
        setDuration(nextAvailable.durationSec);
      }
    }

    if (song.isLocalImport) {
      setLocalImportedSongs((prev) => prev.filter((s) => s.id !== song.id));
    } else {
      setDeletedIds((prev) => (prev.includes(song.id) ? prev : [...prev, song.id]));
    }
    setPrivateIds((prev) => prev.filter((id) => id !== song.id));
    setFavoriteIds((prev) => prev.filter((id) => id !== song.id));

    if (undoTimerRef.current !== null) {
      clearTimeout(undoTimerRef.current);
      if (pendingDeleteLocalIdRef.current) {
        void deleteLocalMediaFile(pendingDeleteLocalIdRef.current);
        pendingDeleteLocalIdRef.current = null;
      }
    }
    pendingDeleteLocalIdRef.current =
      song.isLocalImport && song.localMediaId ? song.localMediaId : null;
    setLastDeletedSong({ song, wasPrivate });
    undoTimerRef.current = window.setTimeout(() => {
      if (pendingDeleteLocalIdRef.current) {
        void deleteLocalMediaFile(pendingDeleteLocalIdRef.current);
        pendingDeleteLocalIdRef.current = null;
      }
      setLastDeletedSong(null);
      undoTimerRef.current = null;
    }, 5500);
  }, []);

  const handleUndoDelete = useCallback(() => {
    if (!lastDeletedSong) return;
    if (undoTimerRef.current !== null) {
      clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
    pendingDeleteLocalIdRef.current = null;
    const { song, wasPrivate } = lastDeletedSong;
    if (song.isLocalImport) {
      setLocalImportedSongs((prev) => [song, ...prev]);
    } else {
      setDeletedIds((prev) => prev.filter((id) => id !== song.id));
    }
    if (wasPrivate) {
      setPrivateIds((prev) => (prev.includes(song.id) ? prev : [song.id, ...prev]));
    }
    setLastDeletedSong(null);
  }, [lastDeletedSong]);

  const triggerGalleryImport = useCallback((forPrivate: boolean) => {
    importTargetPrivateRef.current = forPrivate;
    fileInputRef.current?.click();
  }, []);

  const handleGalleryFileChange = useCallback(
    async (e: ChangeEvent<HTMLInputElement>) => {
      const files = e.target.files ? Array.from(e.target.files) : [];
      e.target.value = '';
      if (files.length === 0) return;

      const targetPrivate = importTargetPrivateRef.current;
      setIsImportingGallery(true);
      let firstPlayableSong: Song | null = null;

      try {
        for (const file of files) {
          const id = `local-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
          const blobUrl = await saveLocalMediaFile(id, file);
          const cleanName = cleanImportedFileName(file.name);

          if (file.type.startsWith('image/')) {
            const photoItem: GalleryItem = {
              id,
              title: cleanName,
              mimeType: file.type,
              isPrivate: targetPrivate,
              createdAt: Date.now(),
            };
            setGalleryItems((prev) => [photoItem, ...prev]);
            setGalleryUrls((prev) => ({ ...prev, [id]: blobUrl }));
          } else {
            // Audio or video imported from Gallery plays directly as a song
            const dur = await readMediaDuration(blobUrl);
            const importedSong: Song = {
              id,
              trackId: id,
              title: cleanName,
              durationSec: dur,
              coverIndex: (Math.floor(Math.random() * 4)) as 0 | 1 | 2 | 3,
              isCustom: true,
              isLocalImport: true,
              localMediaId: id,
            };
            setLocalImportedSongs((prev) => [importedSong, ...prev]);
            if (targetPrivate) {
              setPrivateIds((prev) => [id, ...prev]);
            }
            if (!firstPlayableSong) {
              firstPlayableSong = importedSong;
            }
          }
        }

        if (firstPlayableSong) {
          if (targetPrivate && isPrivateUnlocked) {
            setActiveTab('private');
          } else {
            setActiveTab('all');
          }
          void playSong(firstPlayableSong);
        }
      } catch {
        setDiscoverError('Gallery file import nahi ho saki. Kripya dobara koshish karein.');
      } finally {
        setIsImportingGallery(false);
      }
    },
    [isPrivateUnlocked, playSong],
  );

  const handleDeleteGalleryItem = useCallback(async (item: GalleryItem) => {
    setGalleryItems((prev) => prev.filter((g) => g.id !== item.id));
    setLightboxItem((curr) => (curr?.id === item.id ? null : curr));
    await deleteLocalMediaFile(item.id);
  }, []);

  const handleToggleGalleryItemPrivate = useCallback((item: GalleryItem) => {
    setGalleryItems((prev) =>
      prev.map((g) => (g.id === item.id ? { ...g, isPrivate: !g.isPrivate } : g)),
    );
    setLightboxItem((curr) =>
      curr?.id === item.id ? { ...curr, isPrivate: !curr.isPrivate } : curr,
    );
  }, []);

  const handleOpenPrivateTab = useCallback(() => {
    if (isPrivateUnlocked) {
      setActiveTab('private');
      setSearchQuery('');
    } else {
      setPrivateModalMode('unlock');
    }
  }, [isPrivateUnlocked]);

  const handleUnlockPrivate = useCallback(
    (entered: string): boolean => {
      if (entered !== privatePassword) return false;
      setIsPrivateUnlocked(true);
      setPrivateModalMode(null);
      setActiveTab('private');
      setSearchQuery('');
      return true;
    },
    [privatePassword],
  );

  const handleLockPrivate = useCallback(() => {
    setIsPrivateUnlocked(false);
    setIsPickingForPrivate(false);
    setLightboxItem(null);
    setActiveTab('all');
    setSearchQuery('');
    if (privateIdsRef.current.includes(currentSongIdRef.current)) {
      madhurAudio.stop();
      setIsPlaying(false);
      setCurrentTime(0);
      const firstPublic = songsRef.current.find(
        (s) => !privateIdsRef.current.includes(s.id),
      );
      if (firstPublic) {
        setCurrentSongId(firstPublic.id);
        setDuration(firstPublic.durationSec);
      }
    }
  }, []);

  const handleChangePrivatePassword = useCallback(
    (currentPass: string, nextPass: string): string | null => {
      if (currentPass !== privatePassword) {
        return 'Purana password galat hai.';
      }
      if (nextPass.length < 4) {
        return 'Naya password kam se kam 4 digits ka hona chahiye.';
      }
      setPrivatePassword(nextPass);
      return null;
    },
    [privatePassword],
  );

  const handleScanBluetoothDevices = useCallback(
    async (requestPermission = true) => {
      setIsScanningDevices(true);
      try {
        const list = await madhurAudio.enumerateOutputDevices(requestPermission);
        setAudioDevices(list);
        if (list.length > 0 && !list.some((d) => d.deviceId === dualConfig.device1Id)) {
          const next = { ...dualConfig, device1Id: list[0].deviceId };
          setDualConfig(next);
          await madhurAudio.updateDualBluetoothConfig(next);
        }
      } finally {
        setIsScanningDevices(false);
      }
    },
    [dualConfig],
  );

  const handlePickNativeBluetoothDevice = useCallback(
    async (slot: 1 | 2) => {
      const picked = await madhurAudio.pickAudioOutputNative();
      if (!picked) return;
      setAudioDevices((prev) =>
        prev.some((d) => d.deviceId === picked.deviceId) ? prev : [...prev, picked],
      );
      const next: DualBluetoothConfig =
        slot === 1
          ? { ...dualConfig, device1Id: picked.deviceId }
          : { ...dualConfig, device2Id: picked.deviceId, enabled: true };
      setDualConfig(next);
      await madhurAudio.updateDualBluetoothConfig(next);
    },
    [dualConfig],
  );

  const handleChangeDualConfig = useCallback(async (next: DualBluetoothConfig) => {
    setDualConfig(next);
    await madhurAudio.updateDualBluetoothConfig(next);
  }, []);

  const handleAddSong = useCallback(
    async (requestedTitle: string) => {
      setIsCreatingSong(true);
      setCreateError(null);
      try {
        const added = await addSongByTitle(requestedTitle, songsRef.current);
        setDeletedIds((prev) => prev.filter((id) => id !== added.id));
        setServerSongs((prev) => {
          const exists = prev.some((s) => s.id === added.id);
          return exists ? prev : [added, ...prev];
        });
        if (activeTab === 'private' && isPrivateUnlocked) {
          setPrivateIds((prev) => (prev.includes(added.id) ? prev : [added.id, ...prev]));
        } else {
          setActiveTab('all');
        }
        setSearchQuery('');
        setIsNewModalOpen(false);
        void playSong(added);
      } catch (err: unknown) {
        setCreateError(
          err instanceof Error ? err.message : 'Gaana khojne mein samasya aayi.',
        );
      } finally {
        setIsCreatingSong(false);
      }
    },
    [activeTab, isPrivateUnlocked, playSong],
  );

  const handleDiscoverFreshSongs = useCallback(async () => {
    if (isDiscovering) return;
    setIsDiscovering(true);
    setDiscoverError(null);
    try {
      const freshSongs = await discoverMoreSongs(songsRef.current);
      if (freshSongs.length > 0) {
        setServerSongs((prev) => {
          const seen = new Set(prev.map((s) => s.trackId));
          const unique = freshSongs.filter((s) => !seen.has(s.trackId));
          return [...unique, ...prev];
        });
        setActiveTab('all');
        setSearchQuery('');
      } else {
        setDiscoverError('Abhi aur naye gaane nahi mile. Thodi der baad try karein.');
      }
    } catch (err: unknown) {
      setDiscoverError(
        err instanceof Error ? err.message : 'Naye gaane laane mein samasya aayi.',
      );
    } finally {
      setIsDiscovering(false);
    }
  }, [isDiscovering]);

  const showVoiceToast = useCallback((message: string) => {
    setVoiceToast(message);
    if (voiceToastTimerRef.current !== null) clearTimeout(voiceToastTimerRef.current);
    voiceToastTimerRef.current = window.setTimeout(() => {
      setVoiceToast(null);
      voiceToastTimerRef.current = null;
    }, 4000);
  }, []);

  const restoreVolumeAfterListen = useCallback(() => {
    if (preListenVolumeRef.current !== null) {
      madhurAudio.setVolume(preListenVolumeRef.current);
      preListenVolumeRef.current = null;
    }
  }, []);

  const executeVoiceCommand = useCallback(
    async (rawText: string, requireWakeWord: boolean): Promise<boolean> => {
      const action = parseVoiceCommand(rawText, requireWakeWord);
      if (!action) return false;

      // Prevent duplicate firing of the exact same utterance within 2.2s
      const now = Date.now();
      const key = `${action.type}:${action.type === 'play_song' ? action.query : ''}`;
      if (
        lastVoiceExecRef.current.text === key &&
        now - lastVoiceExecRef.current.at < 2200
      ) {
        return true;
      }
      lastVoiceExecRef.current = { text: key, at: now };

      setVoiceLastTranscript(rawText.trim());
      setVoiceError(null);

      switch (action.type) {
        case 'pause': {
          madhurAudio.pause();
          setIsPlaying(false);
          const msg = 'Gaana rok diya gaya';
          setVoiceFeedback(msg);
          showVoiceToast(msg);
          return true;
        }
        case 'resume': {
          if (!isPlayingRef.current) {
            handleTogglePlay();
          }
          const msg = 'Gaana chalu kar diya';
          setVoiceFeedback(msg);
          showVoiceToast(msg);
          return true;
        }
        case 'next': {
          handleNext();
          const msg = 'Agla gaana chal raha hai';
          setVoiceFeedback(msg);
          showVoiceToast(msg);
          return true;
        }
        case 'prev': {
          handlePrev();
          const msg = 'Pichla gaana chal raha hai';
          setVoiceFeedback(msg);
          showVoiceToast(msg);
          return true;
        }
        case 'volume_up': {
          const nextVol = Math.min(1, Number((volumeRef.current + 0.2).toFixed(2)));
          setVolume(nextVol);
          madhurAudio.setVolume(nextVol);
          preListenVolumeRef.current = null;
          const msg = `Awaaz ${Math.round(nextVol * 100)}% kar di`;
          setVoiceFeedback(msg);
          showVoiceToast(msg);
          return true;
        }
        case 'volume_down': {
          const nextVol = Math.max(0.1, Number((volumeRef.current - 0.2).toFixed(2)));
          setVolume(nextVol);
          madhurAudio.setVolume(nextVol);
          preListenVolumeRef.current = null;
          const msg = `Awaaz ${Math.round(nextVol * 100)}% kar di`;
          setVoiceFeedback(msg);
          showVoiceToast(msg);
          return true;
        }
        case 'open_private': {
          setIsVoiceModalOpen(false);
          handleOpenPrivateTab();
          const msg = 'Private Folder khol rahe hain';
          setVoiceFeedback(msg);
          showVoiceToast(msg);
          return true;
        }
        case 'open_favorites': {
          setActiveTab('favorites');
          setIsVoiceModalOpen(false);
          const msg = 'Pasandida gaane khol diye';
          setVoiceFeedback(msg);
          showVoiceToast(msg);
          return true;
        }
        case 'open_equalizer': {
          setIsVoiceModalOpen(false);
          setIsEqualizerOpen(true);
          const msg = 'Equalizer khol diya';
          setVoiceFeedback(msg);
          showVoiceToast(msg);
          return true;
        }
        case 'play_song': {
          const searchable = isPrivateUnlockedRef.current
            ? songsRef.current
            : songsRef.current.filter((s) => !privateIdsRef.current.includes(s.id));

          const matched = findBestMatchingSong(action.query, searchable);
          if (matched) {
            setSearchQuery('');
            if (!privateIdsRef.current.includes(matched.id) && activeTabRef.current === 'private') {
              setActiveTab('all');
            }
            const msg = `Chal raha hai: ${matched.title}`;
            setVoiceFeedback(msg);
            showVoiceToast(msg);
            restoreVolumeAfterListen();
            void playSong(matched);
            window.setTimeout(() => setIsVoiceModalOpen(false), 650);
            return true;
          }

          // Not in local catalog yet — fetch real 2+ minute song online (works on Web & Android APK!)
          setVoiceFeedback(`"${action.query}" khoj rahe hain...`);
          showVoiceToast(`"${action.query}" khoj rahe hain...`);
          try {
            const added = await addSongByTitle(action.query, songsRef.current);
            setDeletedIds((prev) => prev.filter((id) => id !== added.id));
            setServerSongs((prev) =>
              prev.some((s) => s.id === added.id) ? prev : [added, ...prev],
            );
            setActiveTab('all');
            setSearchQuery('');
            const msg = `Chal raha hai: ${added.title}`;
            setVoiceFeedback(msg);
            showVoiceToast(msg);
            restoreVolumeAfterListen();
            void playSong(added);
            window.setTimeout(() => setIsVoiceModalOpen(false), 650);
            return true;
          } catch (err: unknown) {
            const notFoundMsg =
              err instanceof Error
                ? err.message
                : `"${action.query}" nahi mila. Koi aur naam bolein.`;
            setVoiceError(notFoundMsg);
            showVoiceToast(notFoundMsg);
            return false;
          }
        }
        default: {
          if (!requireWakeWord) {
            setVoiceFeedback('Samajh nahi aaya. Bolein: "Hey voice Pal Pal gaana chalao"');
          }
          return false;
        }
      }
    },
    [
      handleNext,
      handleOpenPrivateTab,
      handlePrev,
      handleTogglePlay,
      playSong,
      restoreVolumeAfterListen,
      showVoiceToast,
    ],
  );

  const stopVoiceListening = useCallback(() => {
    isVoiceAlwaysOnRef.current = false;
    setIsVoiceAlwaysOn(false);
    if (voiceRestartTimerRef.current !== null) {
      clearTimeout(voiceRestartTimerRef.current);
      voiceRestartTimerRef.current = null;
    }
    if (recordStopTimerRef.current !== null) {
      clearTimeout(recordStopTimerRef.current);
      recordStopTimerRef.current = null;
    }
    try {
      recognitionRef.current?.stop();
    } catch {
      // Ignore
    }
    recognitionRef.current = null;

    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // Ignore
      }
    }
    mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
    mediaStreamRef.current = null;
    setIsVoiceListening(false);
    setVoiceInterim('');
    restoreVolumeAfterListen();
  }, [restoreVolumeAfterListen]);

  // Universal MediaRecorder + Server Gemini 3.5 Transcribe fallback
  const startRecordedVoiceFallback = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setVoiceError('Microphone is browser mein uplabdh nahi hai. Neeche command likh sakte hain.');
      return;
    }

    setVoiceError(null);
    setVoiceInterim('');
    setVoiceFeedback('Bolein (4 second)...');

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      if (isPlayingRef.current) {
        preListenVolumeRef.current = volumeRef.current;
        madhurAudio.setVolume(Math.min(volumeRef.current, 0.15));
      }

      const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : MediaRecorder.isTypeSupported('audio/mp4')
            ? 'audio/mp4'
            : '';

      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      const chunks: Blob[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
        setIsVoiceListening(false);
        restoreVolumeAfterListen();

        const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size < 256) {
          setVoiceError('Koi awaaz record nahi hui. Mic ke paas bolein.');
          return;
        }

        setIsVoiceTranscribing(true);
        try {
          const base64 = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => {
              const result = typeof reader.result === 'string' ? reader.result : '';
              resolve(result.split(',')[1] || '');
            };
            reader.onerror = () => reject(new Error('Read failed'));
            reader.readAsDataURL(blob);
          });

          const res = await fetch('/api/voice/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              audioBase64: base64,
              mimeType: blob.type || 'audio/webm',
            }),
          });
          const data = await res.json();
          if (!res.ok || !data?.transcript) {
            throw new Error(data?.error || 'Awaaz samajh nahi aayi.');
          }
          await executeVoiceCommand(data.transcript, false);
        } catch (err: unknown) {
          setVoiceError(
            err instanceof Error ? err.message : 'Awaaz samajhne mein samasya aayi.',
          );
        } finally {
          setIsVoiceTranscribing(false);
        }
      };

      setIsVoiceListening(true);
      recorder.start();
      recordStopTimerRef.current = window.setTimeout(() => {
        if (recorder.state !== 'inactive') {
          recorder.stop();
        }
      }, 4500);
    } catch {
      setIsVoiceListening(false);
      restoreVolumeAfterListen();
      setVoiceError('Microphone ki anumati (Allow) dein, ya neeche command likh kar chalayein.');
    }
  }, [executeVoiceCommand, restoreVolumeAfterListen]);

  const startVoiceRecognition = useCallback(
    (continuousWakeMode: boolean) => {
      setVoiceError(null);
      setVoiceInterim('');

      if (voiceRestartTimerRef.current !== null) {
        clearTimeout(voiceRestartTimerRef.current);
        voiceRestartTimerRef.current = null;
      }

      try {
        recognitionRef.current?.abort();
      } catch {
        // Ignore
      }
      recognitionRef.current = null;

      const rec = createBrowserSpeechRecognition();
      if (!rec) {
        if (continuousWakeMode) {
          setVoiceError('Is browser mein Hands-Free wake word uplabdh nahi hai. Mic dabakar bolein.');
          return;
        }
        void startRecordedVoiceFallback();
        return;
      }

      rec.lang = 'en-IN';
      rec.continuous = continuousWakeMode;
      rec.interimResults = true;
      rec.maxAlternatives = 3;

      let handledFinal = false;
      let latestInterim = '';

      rec.onstart = () => {
        setIsVoiceListening(true);
        if (!continuousWakeMode && isPlayingRef.current) {
          preListenVolumeRef.current = volumeRef.current;
          madhurAudio.setVolume(Math.min(volumeRef.current, 0.15));
        }
      };

      rec.onresult = (event) => {
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const res = event.results[i];
          const transcript = res[0]?.transcript?.trim() || '';
          if (!transcript) continue;

          if (res.isFinal) {
            latestInterim = '';
            setVoiceInterim('');
            if (continuousWakeMode) {
              void executeVoiceCommand(transcript, true);
            } else {
              handledFinal = true;
              void executeVoiceCommand(transcript, false);
              try {
                rec.stop();
              } catch {
                // Ignore
              }
            }
          } else {
            interim += `${transcript} `;
          }
        }
        if (interim.trim()) {
          latestInterim = interim.trim();
          setVoiceInterim(latestInterim);
        }
      };

      rec.onerror = (event) => {
        const errCode = event.error;
        if (errCode === 'not-allowed' || errCode === 'permission-denied') {
          isVoiceAlwaysOnRef.current = false;
          setIsVoiceAlwaysOn(false);
          setIsVoiceListening(false);
          restoreVolumeAfterListen();
          setVoiceError('Microphone ki anumati band hai. Browser mein Mic Allow karein.');
          return;
        }
        if (errCode === 'no-speech') {
          if (!continuousWakeMode) {
            setVoiceFeedback('Koi awaaz nahi sunai di. Dobara mic dabakar bolein.');
          }
          return;
        }
        if (errCode === 'aborted') return;

        // If browser speech service fails (e.g. network/iframe), fall back to Gemini transcription for one-shot
        if (!continuousWakeMode) {
          try {
            rec.abort();
          } catch {
            // Ignore
          }
          void startRecordedVoiceFallback();
        }
      };

      rec.onend = () => {
        setIsVoiceListening(false);
        setVoiceInterim('');
        restoreVolumeAfterListen();

        if (continuousWakeMode && isVoiceAlwaysOnRef.current) {
          voiceRestartTimerRef.current = window.setTimeout(() => {
            if (isVoiceAlwaysOnRef.current) {
              startVoiceRecognition(true);
            }
          }, 400);
        } else if (!continuousWakeMode && !handledFinal && latestInterim) {
          void executeVoiceCommand(latestInterim, false);
        }
      };

      recognitionRef.current = rec;
      try {
        rec.start();
      } catch {
        if (!continuousWakeMode) {
          void startRecordedVoiceFallback();
        }
      }
    },
    [executeVoiceCommand, restoreVolumeAfterListen, startRecordedVoiceFallback],
  );

  const handleToggleVoiceAlwaysOn = useCallback(() => {
    if (isVoiceAlwaysOnRef.current) {
      stopVoiceListening();
      setVoiceFeedback('"Hey Voice" Hands-Free band kar diya.');
    } else {
      isVoiceAlwaysOnRef.current = true;
      setIsVoiceAlwaysOn(true);
      setVoiceFeedback('Ab kabhi bhi bolein: "Hey voice Pal Pal gaana chalao"');
      startVoiceRecognition(true);
    }
  }, [startVoiceRecognition, stopVoiceListening]);

  const handleOpenVoiceModal = useCallback(() => {
    setVoiceError(null);
    setIsVoiceModalOpen(true);
    if (!isVoiceListening && !isVoiceAlwaysOnRef.current) {
      startVoiceRecognition(false);
    }
  }, [isVoiceListening, startVoiceRecognition]);

  const activeCoverUrl = SONG_COVERS[currentSong.coverIndex] ?? SONG_COVERS[0];
  const activeFallback =
    COVER_FALLBACK_GRADIENTS[currentSong.coverIndex] ?? COVER_FALLBACK_GRADIENTS[0];

  return (
    <div className="min-h-screen bg-[#0B0C10] text-[#F4F2EE] flex flex-col">
      {/* Hidden Gallery / Device File Input (Audio, Video, Photos) */}
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*,video/*,image/*"
        multiple
        onChange={handleGalleryFileChange}
        className="hidden"
        aria-hidden="true"
      />

      {/* 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 bg-[#0B0C10]/90 backdrop-blur-md border-b border-white/[0.06]">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 h-14 sm:h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-element Brand Wordmark */}
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('all');
              setSearchQuery('');
            }}
            className="font-serif text-2xl sm:text-[26px] tracking-tight text-[#F4F2EE] whitespace-nowrap shrink-0"
          >
            Madhur
          </a>

          {/* Zone 2: 5 concise single-line navigation links */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-6 text-sm"
          >
            <button
              type="button"
              onClick={() => setActiveTab('all')}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b ${
                activeTab === 'all'
                  ? 'text-[#F4F2EE] border-[#E2A2A8]'
                  : 'text-[#8E92A4] border-transparent hover:text-[#F4F2EE]'
              }`}
            >
              Sabhi Gaane
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('favorites')}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b ${
                activeTab === 'favorites'
                  ? 'text-[#F4F2EE] border-[#E2A2A8]'
                  : 'text-[#8E92A4] border-transparent hover:text-[#F4F2EE]'
              }`}
            >
              Pasandida
            </button>
            <button
              type="button"
              onClick={handleOpenPrivateTab}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b ${
                activeTab === 'private'
                  ? 'text-[#F4F2EE] border-[#E2A2A8]'
                  : 'text-[#8E92A4] border-transparent hover:text-[#F4F2EE]'
              }`}
            >
              Private
            </button>
            <button
              type="button"
              onClick={() => setIsDualModalOpen(true)}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b ${
                isDualBluetoothActive
                  ? 'text-[#E2A2A8] border-[#E2A2A8]'
                  : 'text-[#8E92A4] border-transparent hover:text-[#F4F2EE]'
              }`}
            >
              Dual Bluetooth
            </button>
            <button
              type="button"
              onClick={handleDiscoverFreshSongs}
              disabled={isDiscovering}
              className="py-1 text-[#8E92A4] hover:text-[#F4F2EE] transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              {isDiscovering ? 'Naye Gaane...' : 'Naye Gaane'}
            </button>
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={() => {
                setCreateError(null);
                setIsNewModalOpen(true);
              }}
              className="px-4 py-2 min-h-[40px] rounded-lg bg-[#E2A2A8] text-[#0B0C10] hover:bg-[#EEB9BE] text-sm font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E2A2A8]"
            >
              <Plus className="w-4 h-4" />
              <span>Naya Gaana</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Workspace */}
      <main
        id="top"
        className="flex-1 max-w-6xl w-full mx-auto px-5 sm:px-8 pt-6 sm:pt-10 pb-24 lg:pb-16"
      >
        {/* Mobile Tab Switcher */}
        <div className="flex md:hidden items-center gap-5 mb-5 text-sm border-b border-white/[0.06] pb-3 overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab('all')}
            className={`whitespace-nowrap shrink-0 transition-colors ${
              activeTab === 'all' ? 'text-[#E2A2A8] font-medium' : 'text-[#8E92A4]'
            }`}
          >
            Sabhi Gaane
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('favorites')}
            className={`whitespace-nowrap shrink-0 transition-colors ${
              activeTab === 'favorites' ? 'text-[#E2A2A8] font-medium' : 'text-[#8E92A4]'
            }`}
          >
            Pasandida
          </button>
          <button
            type="button"
            onClick={handleOpenPrivateTab}
            className={`whitespace-nowrap shrink-0 transition-colors ${
              activeTab === 'private' ? 'text-[#E2A2A8] font-medium' : 'text-[#8E92A4]'
            }`}
          >
            Private
          </button>
          <button
            type="button"
            onClick={() => setIsDualModalOpen(true)}
            className={`whitespace-nowrap shrink-0 transition-colors ${
              isDualBluetoothActive ? 'text-[#E2A2A8] font-medium' : 'text-[#8E92A4]'
            }`}
          >
            Dual Bluetooth
          </button>
          <button
            type="button"
            onClick={handleDiscoverFreshSongs}
            disabled={isDiscovering}
            className="whitespace-nowrap shrink-0 text-[#8E92A4] hover:text-[#F4F2EE] disabled:opacity-50"
          >
            {isDiscovering ? 'La rahe hain...' : 'Naye Gaane'}
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
          {/* Left Column: Ultra-Clean Name-Only Song List + Gallery Import + Delete */}
          <section
            aria-label="Gaano ki soochi"
            className="lg:col-span-7 flex flex-col"
          >
            {/* Private Folder Controls Bar */}
            {activeTab === 'private' && isPrivateUnlocked && (
              <div className="mb-5 pb-4 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <LockOpen className="w-4 h-4 text-[#E2A2A8]" />
                  <h1 className="font-serif text-xl text-[#F4F2EE]">Private Folder</h1>
                </div>
                <div className="flex flex-wrap items-center gap-4 text-xs sm:text-sm">
                  <button
                    type="button"
                    onClick={() => triggerGalleryImport(true)}
                    disabled={isImportingGallery}
                    className="text-[#E2A2A8] hover:underline underline-offset-4 inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <ImagePlus className="w-3.5 h-3.5" />
                    <span>{isImportingGallery ? 'Import...' : 'Gallery Import'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsPickingForPrivate((v) => !v)}
                    className="text-[#8E92A4] hover:text-[#F4F2EE] transition-colors whitespace-nowrap"
                  >
                    {isPickingForPrivate ? 'Done' : '+ Gaana Jodein'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPrivateModalMode('change')}
                    className="text-[#8E92A4] hover:text-[#F4F2EE] inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>Password</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleLockPrivate}
                    className="text-[#8E92A4] hover:text-[#F4F2EE] inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>Lock</span>
                  </button>
                </div>
              </div>
            )}

            {/* Whisper-Quiet Search + Quick Gallery Import Strip */}
            <div className="flex items-center gap-4 mb-4 border-b border-white/[0.08]">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#8E92A4] absolute left-0 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={
                    activeTab === 'private' && isPickingForPrivate
                      ? 'Private mein jodne ke liye naam khojein...'
                      : 'Gaane ka naam khojein...'
                  }
                  aria-label="Gaane ka naam khojein"
                  className="w-full h-11 pl-7 pr-3 bg-transparent text-sm sm:text-[15px] text-[#F4F2EE] placeholder:text-[#8E92A4]/70 focus:outline-none"
                />
              </div>
              <button
                type="button"
                onClick={() => setIsEqualizerOpen(true)}
                aria-label="Equalizer kholein"
                className={`min-h-[40px] px-2 text-xs sm:text-sm inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                  eqConfig.enabled
                    ? 'text-[#E2A2A8]'
                    : 'text-[#8E92A4] hover:text-[#E2A2A8]'
                }`}
              >
                <SlidersHorizontal className="w-4 h-4" />
                <span>EQ</span>
              </button>
              <button
                type="button"
                onClick={handleOpenVoiceModal}
                aria-label="Hey Voice se gaana chalayein"
                className={`min-h-[40px] px-2 text-xs sm:text-sm inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                  isVoiceListening || isVoiceAlwaysOn
                    ? 'text-[#E2A2A8]'
                    : 'text-[#8E92A4] hover:text-[#E2A2A8]'
                }`}
              >
                <Mic className="w-4 h-4" />
                <span>Hey Voice</span>
              </button>
              {activeTab !== 'private' && (
                <button
                  type="button"
                  onClick={() => triggerGalleryImport(false)}
                  disabled={isImportingGallery}
                  className="min-h-[40px] px-2 text-xs sm:text-sm text-[#8E92A4] hover:text-[#E2A2A8] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                >
                  {isImportingGallery ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <ImagePlus className="w-4 h-4" />
                  )}
                  <span>Import Gallery</span>
                </button>
              )}
            </div>

            {discoverError && (
              <p className="text-sm text-rose-300 mb-3">{discoverError}</p>
            )}

            {/* Imported Gallery Photos Grid (shown cleanly only when user has imported photos) */}
            {visibleGalleryItems.length > 0 && (
              <div className="mb-6 pb-6 border-b border-white/[0.07]">
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-3">
                  {visibleGalleryItems.map((item) => {
                    const url = galleryUrls[item.id];
                    return (
                      <div
                        key={item.id}
                        className="group relative aspect-square rounded-xl overflow-hidden bg-[#13151C] border border-white/[0.07]"
                      >
                        {url ? (
                          <button
                            type="button"
                            onClick={() => setLightboxItem(item)}
                            className="w-full h-full block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E2A2A8]"
                          >
                            <img
                              src={url}
                              alt={item.title}
                              className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                            />
                          </button>
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-xs text-[#8E92A4] p-2 text-center">
                            {item.title}
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleDeleteGalleryItem(item)}
                          aria-label={`${item.title} delete karein`}
                          className="absolute top-1.5 right-1.5 w-8 h-8 rounded-full bg-black/65 text-[#F4F2EE] hover:text-rose-300 flex items-center justify-center opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Quick Picker inside Private Folder to move songs into Private */}
            {activeTab === 'private' && isPrivateUnlocked && isPickingForPrivate && (
              <div className="mb-6 rounded-2xl bg-[#13151C] border border-white/[0.08] p-4">
                <p className="text-xs text-[#8E92A4] mb-3">
                  Kisi bhi naam par tap karke Private Folder mein chhupayein
                </p>
                <ul className="divide-y divide-white/[0.06] max-h-72 overflow-y-auto">
                  {publicSongsForPicker.map((song) => (
                    <li
                      key={song.id}
                      className="flex items-center justify-between gap-3 py-2.5"
                    >
                      <span className="font-serif text-lg text-[#F4F2EE]/90 truncate">
                        {song.title}
                      </span>
                      <button
                        type="button"
                        onClick={() => togglePrivateSong(song.id)}
                        className="min-h-[36px] px-3 rounded-lg bg-[#0B0C10] border border-white/[0.1] hover:border-[#E2A2A8] text-xs text-[#E2A2A8] whitespace-nowrap shrink-0 transition-colors"
                      >
                        + Jodein
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Pure Name-Only Song Rows */}
            {visibleSongs.length === 0 ? (
              <div className="py-14 text-center space-y-5">
                {activeTab === 'private' ? (
                  <>
                    <p className="font-serif text-xl text-[#8E92A4]">
                      Private Folder abhi khali hai
                    </p>
                    <p className="text-sm text-[#8E92A4]/80 max-w-sm mx-auto">
                      Gallery se gaane ya photos import karein, ya list se gaane yahan jodein.
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-3">
                      <button
                        type="button"
                        onClick={() => triggerGalleryImport(true)}
                        className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#E2A2A8] text-[#0B0C10] hover:bg-[#EEB9BE] text-sm font-medium inline-flex items-center gap-2 transition-colors"
                      >
                        <ImagePlus className="w-4 h-4" />
                        <span>Gallery se Import Karein</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsPickingForPrivate(true)}
                        className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#13151C] border border-white/[0.1] text-[#F4F2EE] hover:border-[#E2A2A8]/60 text-sm inline-flex items-center gap-2 transition-colors"
                      >
                        <Plus className="w-4 h-4" />
                        <span>Gaane Jodein</span>
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <p className="font-serif text-xl text-[#8E92A4]">
                      Koi gaana nahi mila
                    </p>
                    {searchQuery.trim() ? (
                      <button
                        type="button"
                        disabled={isCreatingSong}
                        onClick={() => void handleAddSong(searchQuery.trim())}
                        className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#E2A2A8] text-[#0B0C10] hover:bg-[#EEB9BE] text-sm font-medium inline-flex items-center gap-2 transition-colors disabled:opacity-60"
                      >
                        {isCreatingSong && <Loader2 className="w-4 h-4 animate-spin" />}
                        <span>&ldquo;{searchQuery.trim()}&rdquo; chalayein</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('all');
                          setSearchQuery('');
                        }}
                        className="text-sm text-[#E2A2A8] hover:underline underline-offset-4"
                      >
                        Sabhi gaane dekhein
                      </button>
                    )}
                  </>
                )}
              </div>
            ) : (
              <ul className="divide-y divide-white/[0.06]">
                {visibleSongs.map((song, idx) => {
                  const isActive = song.id === currentSong.id;
                  const isRowPlaying = isActive && isPlaying;
                  const isRowLoading = isActive && isLoadingAudio;
                  const isFav = favoriteIds.includes(song.id);
                  const isPriv = privateIds.includes(song.id);

                  return (
                    <li
                      key={song.id}
                      className="group flex items-center justify-between gap-2"
                    >
                      <button
                        type="button"
                        onClick={() => handleSelectRow(song)}
                        className="flex-1 min-w-0 min-h-[60px] py-3.5 flex items-center gap-5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E2A2A8]/60 rounded-lg transition-colors"
                      >
                        <span className="w-8 shrink-0 flex items-center justify-center text-xs tabular-nums text-[#8E92A4]">
                          {isRowLoading ? (
                            <Loader2 className="w-4 h-4 text-[#E2A2A8] animate-spin" />
                          ) : isRowPlaying ? (
                            <span
                              className="inline-flex items-end gap-[3px] h-3.5"
                              aria-label="Chal raha hai"
                            >
                              <span className="w-[2px] h-full bg-[#E2A2A8] rounded-full animate-wave-1" />
                              <span className="w-[2px] h-full bg-[#E2A2A8] rounded-full animate-wave-2" />
                              <span className="w-[2px] h-full bg-[#E2A2A8] rounded-full animate-wave-3" />
                            </span>
                          ) : (
                            <span
                              className={
                                isActive
                                  ? 'text-[#E2A2A8]'
                                  : 'group-hover:text-[#F4F2EE] transition-colors'
                              }
                            >
                              {String(idx + 1).padStart(2, '0')}
                            </span>
                          )}
                        </span>

                        {/* ONLY SONG NAME */}
                        <span
                          className={`font-serif text-[21px] sm:text-2xl leading-snug tracking-tight transition-colors truncate ${
                            isActive
                              ? 'text-[#E2A2A8]'
                              : 'text-[#F4F2EE]/90 group-hover:text-[#F4F2EE]'
                          }`}
                        >
                          {song.title}
                        </span>
                      </button>

                      {/* Quiet Private Move, Favorite & Delete Actions */}
                      <div className="flex items-center shrink-0">
                        <button
                          type="button"
                          onClick={() => togglePrivateSong(song.id)}
                          title={
                            isPriv
                              ? 'Private Folder se bahar nikalein'
                              : 'Private Folder mein rakhein'
                          }
                          aria-label={
                            isPriv
                              ? `${song.title} ko Private se hatayein`
                              : `${song.title} ko Private Folder mein bhejein`
                          }
                          className={`min-w-[38px] min-h-[44px] flex items-center justify-center rounded-full transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E2A2A8]/60 ${
                            isPriv
                              ? 'text-[#E2A2A8] opacity-100'
                              : 'text-[#8E92A4] opacity-0 group-hover:opacity-100 focus-visible:opacity-100 hover:text-[#F4F2EE]'
                          }`}
                        >
                          {isPriv ? (
                            <LockOpen className="w-4 h-4" />
                          ) : (
                            <Lock className="w-4 h-4" />
                          )}
                        </button>

                        {activeTab !== 'private' && (
                          <button
                            type="button"
                            onClick={() => toggleFavorite(song.id)}
                            aria-label={
                              isFav
                                ? `${song.title} ko pasandida se hatayein`
                                : `${song.title} ko pasandida mein jodein`
                            }
                            className={`min-w-[38px] min-h-[44px] flex items-center justify-center rounded-full transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E2A2A8]/60 ${
                              isFav
                                ? 'text-[#E2A2A8] opacity-100'
                                : 'text-[#8E92A4] opacity-0 group-hover:opacity-100 focus-visible:opacity-100 hover:text-[#F4F2EE]'
                            }`}
                          >
                            <Heart
                              className={`w-4 h-4 ${isFav ? 'fill-current' : ''}`}
                            />
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => handleDeleteSong(song)}
                          title="Delete karein"
                          aria-label={`${song.title} delete karein`}
                          className="min-w-[38px] min-h-[44px] flex items-center justify-center rounded-full text-[#8E92A4] opacity-70 sm:opacity-0 group-hover:opacity-100 focus-visible:opacity-100 hover:text-rose-300 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E2A2A8]/60"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

            {/* Quiet Bottom Actions: Load More Fresh Songs + Gallery Import */}
            {activeTab !== 'private' && (
              <div className="pt-8 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleDiscoverFreshSongs}
                  disabled={isDiscovering}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#13151C] border border-white/[0.08] hover:border-[#E2A2A8]/50 text-sm text-[#F4F2EE]/90 hover:text-[#E2A2A8] inline-flex items-center gap-2 transition-colors disabled:opacity-60 whitespace-nowrap"
                >
                  {isDiscovering && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>
                    {isDiscovering
                      ? 'Naye gaane la rahe hain...'
                      : 'Aur naye gaane layein'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => triggerGalleryImport(false)}
                  disabled={isImportingGallery}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#13151C] border border-white/[0.08] hover:border-[#E2A2A8]/50 text-sm text-[#F4F2EE]/90 hover:text-[#E2A2A8] inline-flex items-center gap-2 transition-colors disabled:opacity-60 whitespace-nowrap"
                >
                  <ImagePlus className="w-4 h-4" />
                  <span>Gallery se Import Karein</span>
                </button>
              </div>
            )}
          </section>

          {/* Right Column: Serene Desktop Now Playing Sanctuary */}
          <aside className="hidden lg:block lg:col-span-5 lg:sticky lg:top-24">
            <NowPlayingPanel
              song={currentSong}
              isPlaying={isPlaying}
              isLoadingAudio={isLoadingAudio}
              audioError={audioError}
              currentTime={currentTime}
              duration={duration}
              volume={volume}
              isLooping={isLooping}
              isFavorite={favoriteIds.includes(currentSong.id)}
              isDualBluetoothActive={isDualBluetoothActive}
              isEqualizerActive={eqConfig.enabled}
              waveform={waveform}
              onTogglePlay={handleTogglePlay}
              onNext={handleNext}
              onPrev={handlePrev}
              onSeek={handleSeek}
              onVolumeChange={handleVolumeChange}
              onToggleLoop={() => setIsLooping((v) => !v)}
              onToggleFavorite={() => toggleFavorite(currentSong.id)}
              onOpenDualBluetooth={() => setIsDualModalOpen(true)}
              onOpenEqualizer={() => setIsEqualizerOpen(true)}
              onRetry={() => void playSong(currentSong)}
            />
          </aside>
        </div>
      </main>

      {/* Non-blocking Voice Feedback Toast */}
      {voiceToast && !lastDeletedSong && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-16 lg:bottom-6 left-1/2 -translate-x-1/2 z-50 px-5 py-3 rounded-xl bg-[#1C1F2A] border border-[#E2A2A8]/30 shadow-lg flex items-center gap-2.5 text-sm text-[#F4F2EE] max-w-[90vw]"
        >
          <Mic className="w-4 h-4 text-[#E2A2A8] shrink-0" />
          <span className="truncate">{voiceToast}</span>
        </div>
      )}

      {/* Non-blocking Undo Delete Toast */}
      {lastDeletedSong && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-16 lg:bottom-6 left-1/2 -translate-x-1/2 z-50 px-5 py-3 rounded-xl bg-[#1C1F2A] border border-white/[0.12] shadow-lg flex items-center gap-4 text-sm"
        >
          <span className="text-[#F4F2EE] truncate max-w-[200px]">
            {lastDeletedSong.song.title} delete ho gaya
          </span>
          <button
            type="button"
            onClick={handleUndoDelete}
            className="text-[#E2A2A8] hover:text-[#F4F2EE] font-medium inline-flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Wapas Layein</span>
          </button>
        </div>
      )}

      {/* Gallery Photo Lightbox Modal */}
      {lightboxItem && galleryUrls[lightboxItem.id] && (
        <div
          className="fixed inset-0 z-50 bg-black/90 backdrop-blur-sm p-4 sm:p-8 flex flex-col items-center justify-center"
          role="dialog"
          aria-modal="true"
          aria-label={lightboxItem.title}
        >
          <div className="w-full max-w-3xl flex items-center justify-between mb-4">
            <span className="font-serif text-xl text-[#F4F2EE] truncate">
              {lightboxItem.title}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleToggleGalleryItemPrivate(lightboxItem)}
                aria-label={
                  lightboxItem.isPrivate
                    ? 'Private se hatayein'
                    : 'Private Folder mein bhejein'
                }
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-[#E2A2A8] hover:bg-white/[0.08] transition-colors"
              >
                {lightboxItem.isPrivate ? (
                  <LockOpen className="w-5 h-5" />
                ) : (
                  <Lock className="w-5 h-5" />
                )}
              </button>
              <button
                type="button"
                onClick={() => void handleDeleteGalleryItem(lightboxItem)}
                aria-label="Delete karein"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-rose-300 hover:bg-white/[0.08] transition-colors"
              >
                <Trash2 className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={() => setLightboxItem(null)}
                aria-label="Band karein"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-[#F4F2EE] hover:bg-white/[0.08] transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>
          <img
            src={galleryUrls[lightboxItem.id]}
            alt={lightboxItem.title}
            className="max-h-[78vh] max-w-full rounded-xl object-contain"
          />
        </div>
      )}

      {/* Mobile Compact Sticky Mini-Player */}
      <div className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#13151C]/95 backdrop-blur-md border-t border-white/[0.08]">
        <div className="h-14 px-4 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setIsMobilePlayerOpen(true)}
            className="flex-1 min-w-0 flex items-center gap-3 text-left min-h-[44px]"
          >
            <div
              className="w-9 h-9 rounded-lg overflow-hidden shrink-0"
              style={{ background: activeFallback }}
            >
              <img
                src={activeCoverUrl}
                alt={currentSong.title}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
            <span className="font-serif text-lg text-[#F4F2EE] truncate">
              {currentSong.title}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setIsEqualizerOpen(true)}
            aria-label="Equalizer"
            className={`w-9 h-10 rounded-full flex items-center justify-center shrink-0 transition-colors ${
              eqConfig.enabled ? 'text-[#E2A2A8]' : 'text-[#8E92A4]'
            }`}
          >
            <SlidersHorizontal className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={handleOpenVoiceModal}
            aria-label="Hey Voice"
            className={`w-9 h-10 rounded-full flex items-center justify-center shrink-0 transition-colors ${
              isVoiceListening || isVoiceAlwaysOn ? 'text-[#E2A2A8]' : 'text-[#8E92A4]'
            }`}
          >
            <Mic className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setIsDualModalOpen(true)}
            aria-label="Dual Bluetooth"
            className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 transition-colors ${
              isDualBluetoothActive ? 'text-[#E2A2A8]' : 'text-[#8E92A4]'
            }`}
          >
            <Bluetooth className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={handleTogglePlay}
            disabled={isLoadingAudio}
            aria-label={isPlaying ? 'Rokein' : 'Chalayein'}
            className="w-10 h-10 rounded-full bg-[#E2A2A8] text-[#0B0C10] flex items-center justify-center shrink-0 disabled:opacity-60"
          >
            {isLoadingAudio ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : isPlaying ? (
              <Pause className="w-4 h-4 fill-current" />
            ) : (
              <Play className="w-4 h-4 fill-current ml-0.5" />
            )}
          </button>
        </div>
      </div>

      {/* Mobile Full Player Sheet */}
      {isMobilePlayerOpen && (
        <div className="lg:hidden fixed inset-0 z-50 bg-[#0B0C10]/95 backdrop-blur-md p-4 flex items-center justify-center overflow-y-auto">
          <div className="w-full max-w-md my-auto">
            <NowPlayingPanel
              song={currentSong}
              isPlaying={isPlaying}
              isLoadingAudio={isLoadingAudio}
              audioError={audioError}
              currentTime={currentTime}
              duration={duration}
              volume={volume}
              isLooping={isLooping}
              isFavorite={favoriteIds.includes(currentSong.id)}
              isDualBluetoothActive={isDualBluetoothActive}
              isEqualizerActive={eqConfig.enabled}
              waveform={waveform}
              onTogglePlay={handleTogglePlay}
              onNext={handleNext}
              onPrev={handlePrev}
              onSeek={handleSeek}
              onVolumeChange={handleVolumeChange}
              onToggleLoop={() => setIsLooping((v) => !v)}
              onToggleFavorite={() => toggleFavorite(currentSong.id)}
              onOpenDualBluetooth={() => setIsDualModalOpen(true)}
              onOpenEqualizer={() => setIsEqualizerOpen(true)}
              onRetry={() => void playSong(currentSong)}
              onCloseSheet={() => setIsMobilePlayerOpen(false)}
            />
          </div>
        </div>
      )}

      {/* Dual Bluetooth Output Modal */}
      <DualBluetoothModal
        isOpen={isDualModalOpen}
        supportsDualSink={madhurAudio.supportsDualSink()}
        supportsNativePicker={madhurAudio.supportsNativePicker()}
        devices={audioDevices}
        config={dualConfig}
        isScanning={isScanningDevices}
        onClose={() => setIsDualModalOpen(false)}
        onScanDevices={handleScanBluetoothDevices}
        onPickNativeDevice={handlePickNativeBluetoothDevice}
        onChangeConfig={handleChangeDualConfig}
      />

      {/* Password-Protected Private Folder Modal (Demo PIN: 12345) */}
      <PrivatePasswordModal
        mode={privateModalMode}
        isDefaultPassword={privatePassword === DEFAULT_DEMO_PASSWORD}
        onClose={() => setPrivateModalMode(null)}
        onUnlock={handleUnlockPrivate}
        onChangePassword={handleChangePrivatePassword}
      />

      {/* Clean 1-Field Add Real Song + Import Gallery Modal */}
      <NewSongModal
        isOpen={isNewModalOpen}
        isCreating={isCreatingSong}
        error={createError}
        onClose={() => setIsNewModalOpen(false)}
        onCreate={handleAddSong}
        onImportFromGallery={() =>
          triggerGalleryImport(activeTab === 'private' && isPrivateUnlocked)
        }
      />

      {/* Hey Voice Command Modal */}
      <VoiceControlModal
        isOpen={isVoiceModalOpen}
        isListening={isVoiceListening}
        isAlwaysOn={isVoiceAlwaysOn}
        isTranscribing={isVoiceTranscribing}
        interimTranscript={voiceInterim}
        lastTranscript={voiceLastTranscript}
        feedbackText={voiceFeedback}
        errorText={voiceError}
        speechSupported={speechSupported}
        onClose={() => {
          setIsVoiceModalOpen(false);
          if (!isVoiceAlwaysOnRef.current) {
            stopVoiceListening();
          }
        }}
        onStartOnce={() => startVoiceRecognition(false)}
        onStopListening={stopVoiceListening}
        onToggleAlwaysOn={handleToggleVoiceAlwaysOn}
        onRunCommandText={(text) => void executeVoiceCommand(text, false)}
      />

      {/* 5-Band Real-Time Web Audio Equalizer Modal */}
      <EqualizerModal
        isOpen={isEqualizerOpen}
        config={eqConfig}
        isDualBluetoothActive={isDualBluetoothActive}
        onClose={() => setIsEqualizerOpen(false)}
        onChange={setEqConfig}
      />
    </div>
  );
}
