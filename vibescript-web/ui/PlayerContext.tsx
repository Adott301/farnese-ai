'use client';

import {
    createContext, useContext, useRef,
    useState, useEffect, useCallback,
    type ReactNode,
} from 'react';

/* ──────────────────────────────────────────────
   Types
────────────────────────────────────────────── */
export interface Track {
    title: string;
    audioUrl: string;
}

interface PlayerState {
    currentTrack: Track | null;
    isPlaying:    boolean;
    currentTime:  number;   // seconds
    duration:     number;   // seconds
    volume:       number;   // 0-100
    isMuted:      boolean;
}

interface PlayerActions {
    loadTrack:   (track: Track) => void;
    togglePlay:  () => void;
    seek:        (seconds: number) => void;
    setVolume:   (value: number) => void;
    toggleMute:  () => void;
    restart:     () => void;
}

type PlayerContextValue = PlayerState & PlayerActions;

/* ──────────────────────────────────────────────
   Context
────────────────────────────────────────────── */
const PlayerContext = createContext<PlayerContextValue | null>(null);

/* ──────────────────────────────────────────────
   Provider
────────────────────────────────────────────── */
export function PlayerProvider({ children }: { children: ReactNode }) {
    const audioRef = useRef<HTMLAudioElement | null>(null);

    const [currentTrack, setCurrentTrack] = useState<Track | null>(null);
    const [isPlaying,    setIsPlaying]    = useState(false);
    const [currentTime,  setCurrentTime]  = useState(0);
    const [duration,     setDuration]     = useState(0);
    const [volume,       setVolVol]       = useState(75);
    const [isMuted,      setIsMuted]      = useState(false);

    /* ── Sync volume/mute vào audio element ── */
    useEffect(() => {
        const audio = audioRef.current;
        if (!audio) return;
        audio.volume = isMuted ? 0 : volume / 100;
    }, [volume, isMuted]);

    /* ── Actions ──────────────────────────── */

    // Ref để đọc currentTrack mới nhất trong loadTrack mà không gây stale closure
    const currentTrackRef = useRef<Track | null>(null);
    useEffect(() => { currentTrackRef.current = currentTrack; }, [currentTrack]);

    const loadTrack = useCallback((track: Track) => {
        const audio = audioRef.current;
        if (!audio) return;

        // Revoke old blob URL trước khi load track mới — tránh memory leak
        const prevTrack = currentTrackRef.current;
        if (prevTrack?.audioUrl?.startsWith('blob:') && prevTrack.audioUrl !== track.audioUrl) {
            URL.revokeObjectURL(prevTrack.audioUrl);
        }

        // Nếu đang load cùng URL thì chỉ play lại từ đầu
        if (audio.src !== track.audioUrl) {
            audio.src = track.audioUrl;
            audio.load();
        }
        setCurrentTrack(track);
        setCurrentTime(0);
        setDuration(0);

        // Delay nhỏ để browser load src xong
        audio.play()
            .then(() => setIsPlaying(true))
            .catch(() => setIsPlaying(false));
    }, []);

    const togglePlay = useCallback(() => {
        const audio = audioRef.current;
        if (!audio || !currentTrack) return;

        if (audio.paused) {
            audio.play()
                .then(() => setIsPlaying(true))
                .catch(() => setIsPlaying(false));
        } else {
            audio.pause();
            setIsPlaying(false);
        }
    }, [currentTrack]);

    const seek = useCallback((seconds: number) => {
        const audio = audioRef.current;
        if (!audio) return;
        audio.currentTime = Math.max(0, Math.min(seconds, audio.duration || 0));
    }, []);

    const setVolume = useCallback((value: number) => {
        setVolVol(value);
        setIsMuted(false);
        if (audioRef.current) audioRef.current.volume = value / 100;
    }, []);

    const toggleMute = useCallback(() => {
        setIsMuted(m => {
            const next = !m;
            if (audioRef.current) audioRef.current.volume = next ? 0 : volume / 100;
            return next;
        });
    }, [volume]);

    const restart = useCallback(() => {
        const audio = audioRef.current;
        if (!audio) return;
        audio.currentTime = 0;
        audio.play()
            .then(() => setIsPlaying(true))
            .catch(() => {});
    }, []);

    /* ── Giá trị context ─────────────────── */
    const value: PlayerContextValue = {
        currentTrack, isPlaying, currentTime, duration, volume, isMuted,
        loadTrack, togglePlay, seek, setVolume, toggleMute, restart,
    };

    return (
        <PlayerContext.Provider value={value}>
            {children}

            {/*
             * Hidden <audio> element — single source of truth.
             * Được điều khiển bằng ref, không bao giờ render controls.
             */}
            <audio
                ref={audioRef}
                className="hidden"
                preload="auto"
                onTimeUpdate={() => {
                    const a = audioRef.current;
                    if (a) setCurrentTime(a.currentTime);
                }}
                onLoadedMetadata={() => {
                    const a = audioRef.current;
                    if (a) setDuration(a.duration);
                }}
                onEnded={() => {
                    setIsPlaying(false);
                    setCurrentTime(0);
                }}
                onPlay={()  => setIsPlaying(true)}
                onPause={() => setIsPlaying(false)}
            />
        </PlayerContext.Provider>
    );
}

/* ──────────────────────────────────────────────
   Hook
────────────────────────────────────────────── */
export function usePlayer(): PlayerContextValue {
    const ctx = useContext(PlayerContext);
    if (!ctx) throw new Error('usePlayer must be used inside <PlayerProvider>');
    return ctx;
}
