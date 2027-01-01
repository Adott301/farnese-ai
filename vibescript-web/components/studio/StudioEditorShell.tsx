'use client';

import React, { Suspense, useEffect, useState, useCallback, useRef } from 'react';
import Link from 'next/link';
import { useParams, usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { Undo2, Redo2, Download, Sparkles, SlidersHorizontal, Pencil } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { handleUnauthorized401 } from '@/lib/handleUnauthorized';
import { AppLogo } from '@/components/ui/app-logo';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { ToolSidebar } from './ToolSidebar';
import { PreviewPlayer } from './PreviewPlayer';
import { Timeline } from './Timeline';
import { PropertiesPanel } from './PropertiesPanel';
import { AIMagicForm, type AIMagicInput } from './AIMagicForm';
import {
  duplicateClipInTrack,
  INITIAL_PRO_CLIPS,
  MIN_CLIP_DURATION,
  reorderClipInTrack,
  snapToGrid,
  TIMELINE_MAX_HISTORY,
  TIMELINE_SNAP_SEC,
  parseStudioProjectContent,
  serializeStudioProjectContent,
  type EditorMode,
  type StudioAssetItem,
  type TimelineClip,
  type ToolTabId,
} from './types';

type SaveStatus = 'idle' | 'saving' | 'saved' | 'saveError' | 'loadError';

export function StudioEditorShell() {
  return (
    <Suspense fallback={null}>
      <StudioEditorShellInner />
    </Suspense>
  );
}

function StudioEditorShellInner() {
  const params = useParams();
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { data: session, status: sessionStatus } = useSession();
  const accessToken = session?.accessToken;
  const userId = session?.user?.id;
  const locale = (params?.locale as string) || 'vi';
  const t = useTranslations('StudioEditor.topBar');

  const [mode, setMode] = useState<EditorMode>(pathname?.includes('/generator/radio') ? 'ai' : 'pro');
  const [projectName, setProjectName] = useState(t('untitledProject'));
  const [projectId, setProjectId] = useState<string | null>(null);
  const projectIdRef = useRef<string | null>(null);
  const skipLoadForLocalProjectIdRef = useRef<string | null>(null);
  const [isProjectLoaded, setIsProjectLoaded] = useState(false);
  const [editRevision, setEditRevision] = useState(0);
  const [savedRevision, setSavedRevision] = useState(0);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle');
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const [isEditingName, setIsEditingName] = useState(false);
  const nameInputRef = useRef<HTMLInputElement>(null);

  const [activeToolTab, setActiveToolTab] = useState<ToolTabId>('media');
  const [isDrawerCollapsed, setIsDrawerCollapsed] = useState(false);

  const [history, setHistory] = useState<{
    past: TimelineClip[][];
    present: TimelineClip[];
    future: TimelineClip[][];
  }>({
    past: [],
    present: INITIAL_PRO_CLIPS,
    future: [],
  });
  const clips = history.present;
  const historyPast = history.past;
  const historyFuture = history.future;

  const [selectedClipId, setSelectedClipId] = useState<string | null>(INITIAL_PRO_CLIPS[0].id);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTimeSec, setCurrentTimeSec] = useState(4);
  const [generatedAudioUrl, setGeneratedAudioUrl] = useState<string | null>(null);
  const [generatedVideoUrl, setGeneratedVideoUrl] = useState<string | null>(null);
  const [projectNotice, setProjectNotice] = useState('');

  const markDirty = useCallback(() => {
    setEditRevision((revision) => revision + 1);
  }, []);

  useEffect(() => {
    if (sessionStatus === 'loading' || isProjectLoaded) return;
    let cancelled = false;
    const requestedId = searchParams.get('projectId');
    if (requestedId && skipLoadForLocalProjectIdRef.current === requestedId) {
      skipLoadForLocalProjectIdRef.current = null;
      setIsProjectLoaded(true);
      return;
    }
    projectIdRef.current = requestedId;
    setProjectId(requestedId);

    const localKey = `farnese_studio_${userId || 'guest'}_${requestedId || 'draft'}`;
    const applyContent = (content: string, title: string) => {
      const saved = parseStudioProjectContent(content);
      setProjectName(saved?.projectName || title || t('untitledProject'));
      const loadedClips = saved ? saved.clips : INITIAL_PRO_CLIPS;
      setHistory({ past: [], present: loadedClips, future: [] });
      setSelectedClipId(loadedClips[0]?.id ?? null);
      setCurrentTimeSec(0);
      setIsPlaying(false);
    };

    const loadLocalDraft = () => {
      try {
        const local = window.localStorage.getItem(localKey);
        if (local) applyContent(local, t('untitledProject'));
      } catch {
        // Continue with the initial clips when browser storage is unavailable.
      }
    };

    const loadProject = async () => {
      if (requestedId && accessToken) {
        try {
          const response = await fetch(`${(process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:5167').replace(/\/$/, '')}/api/projects/${requestedId}`, {
            headers: { Authorization: `Bearer ${accessToken}` },
          });
          if (handleUnauthorized401(response.status)) return;
          if (response.ok) {
            const project = await response.json() as { title?: string; content?: string };
            if (!cancelled) {
              applyContent(project.content ?? '', project.title ?? t('untitledProject'));
              setSaveStatus('idle');
            }
          } else {
            if (!cancelled) setSaveStatus('loadError');
            loadLocalDraft();
          }
        } catch {
          if (!cancelled) setSaveStatus('loadError');
          loadLocalDraft();
        }
      } else {
        loadLocalDraft();
      }

      if (!cancelled) {
        setEditRevision(0);
        setSavedRevision(0);
        setIsProjectLoaded(true);
      }
    };

    void loadProject();
    return () => { cancelled = true; };
  }, [sessionStatus, accessToken, userId, isProjectLoaded, searchParams, t]);

  useEffect(() => {
    if (!isProjectLoaded || editRevision === savedRevision) return;

    const title = (projectName.trim() || t('untitledProject')).slice(0, 256);
    const content = serializeStudioProjectContent(title, clips);
    const localKey = `farnese_studio_${userId || 'guest'}_${projectId || 'draft'}`;
    try {
      window.localStorage.setItem(localKey, content);
    } catch {
      // Backend save below remains available when local storage is full or disabled.
    }

    const revisionToSave = editRevision;
    const timer = window.setTimeout(() => {
      if (sessionStatus !== 'authenticated' || !accessToken) {
        setSavedRevision(revisionToSave);
        return;
      }

      const save = async () => {
        setSaveStatus('saving');
        const currentId = projectIdRef.current;
        const baseUrl = (process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:5167').replace(/\/$/, '');
        const response = await fetch(currentId ? `${baseUrl}/api/projects/${currentId}` : `${baseUrl}/api/projects`, {
          method: currentId ? 'PUT' : 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({ title, type: 'studio-timeline', content }),
        });
        if (handleUnauthorized401(response.status)) return;
        if (!response.ok) throw new Error('Project save failed');
        const savedProject = await response.json() as { id: string };
        if (!currentId && savedProject.id) {
          projectIdRef.current = savedProject.id;
          skipLoadForLocalProjectIdRef.current = savedProject.id;
          setProjectId(savedProject.id);
          const nextParams = new URLSearchParams(searchParams.toString());
          nextParams.set('projectId', savedProject.id);
          router.replace(`${pathname}?${nextParams.toString()}`, { scroll: false });
          try {
            window.localStorage.setItem(`farnese_studio_${userId || 'guest'}_${savedProject.id}`, content);
          } catch {
            // The server copy is already saved.
          }
        }
        setSavedRevision(revisionToSave);
        setSaveStatus('saved');
      };

      saveQueueRef.current = saveQueueRef.current.catch(() => undefined).then(save).catch(() => {
        setSaveStatus('saveError');
      });
    }, 1000);

    return () => window.clearTimeout(timer);
  }, [clips, projectName, projectId, editRevision, savedRevision, isProjectLoaded, sessionStatus, accessToken, userId, pathname, router, searchParams, t]);

  // Auto-collapse tool drawer on compact viewports (< 1440px) so Preview/Timeline get maximum space
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 1439px)');
    const syncDrawer = () => setIsDrawerCollapsed(mq.matches);
    const timer = setTimeout(syncDrawer, 0);
    mq.addEventListener('change', syncDrawer);
    return () => {
      clearTimeout(timer);
      mq.removeEventListener('change', syncDrawer);
    };
  }, []);

  useEffect(() => () => {
    if (generatedAudioUrl?.startsWith('blob:')) URL.revokeObjectURL(generatedAudioUrl);
    if (generatedVideoUrl?.startsWith('blob:')) URL.revokeObjectURL(generatedVideoUrl);
  }, [generatedAudioUrl, generatedVideoUrl]);

  const totalDurationSec = Math.max(
    30,
    Math.ceil(Math.max(0, ...clips.map((clip) => clip.startSec + clip.durationSec)))
  );

  // Playback loop: advance currentTimeSec smoothly while isPlaying is true
  useEffect(() => {
    if (!isPlaying || mode !== 'pro') return;
    let rafId = 0;
    let lastTs = performance.now();

    const step = (now: number) => {
      const dtSec = (now - lastTs) / 1000;
      lastTs = now;
      setCurrentTimeSec((prev) => {
        const next = prev + dtSec;
        if (next >= totalDurationSec) {
          setIsPlaying(false);
          return totalDurationSec;
        }
        return next;
      });
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, mode, totalDurationSec]);

  const commitClips = useCallback((updater: (prev: TimelineClip[]) => TimelineClip[]) => {
    markDirty();
    setHistory((prev) => {
      const next = updater(prev.present);
      if (next === prev.present) return prev;
      return {
        past: [...prev.past.slice(-(TIMELINE_MAX_HISTORY - 1)), prev.present],
        present: next,
        future: [],
      };
    });
  }, [markDirty]);

  const handleUndo = useCallback(() => {
    markDirty();
    setHistory((prev) => {
      if (prev.past.length === 0) return prev;
      const previous = prev.past[prev.past.length - 1];
      return {
        past: prev.past.slice(0, -1),
        present: previous,
        future: [prev.present, ...prev.future].slice(0, TIMELINE_MAX_HISTORY),
      };
    });
  }, [markDirty]);

  const handleRedo = useCallback(() => {
    markDirty();
    setHistory((prev) => {
      if (prev.future.length === 0) return prev;
      const nextState = prev.future[0];
      return {
        past: [...prev.past.slice(-(TIMELINE_MAX_HISTORY - 1)), prev.present],
        present: nextState,
        future: prev.future.slice(1),
      };
    });
  }, [markDirty]);

  useEffect(() => {
    if (mode !== 'pro') return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target?.tagName ?? '')) return;
      if (event.key === ' ' && !event.ctrlKey && !event.metaKey && !event.altKey) {
        event.preventDefault();
        setIsPlaying((prev) => {
          if (!prev && currentTimeSec >= totalDurationSec) {
            setCurrentTimeSec(0);
          }
          return !prev;
        });
        return;
      }
      if (!(event.ctrlKey || event.metaKey)) return;
      const key = event.key.toLowerCase();
      const isZ = key === 'z' || event.code === 'KeyZ';
      const isY = key === 'y' || event.code === 'KeyY';
      if (isZ) {
        event.preventDefault();
        if (event.shiftKey) handleRedo();
        else handleUndo();
      } else if (isY && !event.shiftKey) {
        event.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode, handleUndo, handleRedo, currentTimeSec, totalDurationSec]);

  const selectedClip = clips.find((c) => c.id === selectedClipId) || null;

  const handleUpdateClipProperties = (
    clipId: string,
    patch: Partial<TimelineClip['properties']>
  ) => {
    commitClips((prev) =>
      prev.map((c) =>
        c.id === clipId ? { ...c, properties: { ...c.properties, ...patch } } : c
      )
    );
  };

  const handleUpdateClipTiming = (
    clipId: string,
    patch: Pick<TimelineClip, 'startSec' | 'durationSec'> &
      Partial<Pick<TimelineClip, 'trimStartSec' | 'trimEndSec'>>
  ) => {
    commitClips((prev) => prev.map((clip) => (clip.id === clipId ? { ...clip, ...patch } : clip)));
  };

  const handleReorderClip = (clipId: string, direction: 'left' | 'right') => {
    commitClips((prev) => reorderClipInTrack(prev, clipId, direction, totalDurationSec));
  };

  const handleDuplicateClip = (clipId: string) => {
    const result = duplicateClipInTrack(clips, clipId, totalDurationSec);
    if (!result.newClipId) return;
    commitClips(() => result.clips);
    setSelectedClipId(result.newClipId);
  };

  const handleDeleteClip = (clipId: string) => {
    commitClips((prev) => prev.filter((clip) => clip.id !== clipId));
    setSelectedClipId((current) => (current === clipId ? null : current));
  };

  const handleSplitClip = (clipId: string, atSec: number) => {
    const target = clips.find((c) => c.id === clipId);
    if (!target) return;
    const snappedAt = snapToGrid(atSec, TIMELINE_SNAP_SEC);
    const splitPoint = Math.max(
      target.startSec + MIN_CLIP_DURATION,
      Math.min(target.startSec + target.durationSec - MIN_CLIP_DURATION, snappedAt)
    );
    const firstDur = Number((splitPoint - target.startSec).toFixed(2));
    const secondDur = Number((target.startSec + target.durationSec - splitPoint).toFixed(2));
    if (firstDur < MIN_CLIP_DURATION || secondDur < MIN_CLIP_DURATION) return;

    const baseTrimStart = target.trimStartSec ?? 0;
    const firstClip: TimelineClip = {
      ...target,
      durationSec: firstDur,
      trimStartSec: baseTrimStart,
      trimEndSec: Number((baseTrimStart + firstDur).toFixed(2)),
    };
    const secondTrimStart = Number((baseTrimStart + firstDur).toFixed(2));
    const secondClip: TimelineClip = {
      ...target,
      id: `${target.id}-part-${Date.now()}`,
      startSec: Number(splitPoint.toFixed(2)),
      durationSec: secondDur,
      trimStartSec: secondTrimStart,
      trimEndSec: Number((secondTrimStart + secondDur).toFixed(2)),
      properties: { ...target.properties },
    };

    commitClips((prev) => prev.flatMap((c) => (c.id === clipId ? [firstClip, secondClip] : [c])));
    setSelectedClipId(secondClip.id);
  };

  const handleAddAsset = (asset: StudioAssetItem) => {
    const trackClips = clips.filter((c) => c.track === asset.track);
    const nextStart = trackClips.reduce((maxEnd, c) => Math.max(maxEnd, c.startSec + c.durationSec), 0);
    const newClip: TimelineClip = {
      id: `${asset.id}-${Date.now()}`,
      track: asset.track,
      label: asset.title,
      startSec: Math.min(totalDurationSec - 2, nextStart),
      durationSec: asset.durationSec,
      accentClass: asset.accentClass,
      content: asset.content,
      properties: {
        x: asset.properties?.x ?? 0,
        y: asset.properties?.y ?? 0,
        scale: asset.properties?.scale ?? 100,
        color: asset.properties?.color ?? '#ffffff',
        speed: asset.properties?.speed ?? 1.0,
      },
    };
    commitClips((prev) => [...prev, newClip]);
    setSelectedClipId(newClip.id);
  };

  const handleAIMagicGenerate = (input: AIMagicInput) => {
    if (generatedAudioUrl?.startsWith('blob:')) URL.revokeObjectURL(generatedAudioUrl);
    if (generatedVideoUrl?.startsWith('blob:')) URL.revokeObjectURL(generatedVideoUrl);
    const voiceUrl = URL.createObjectURL(input.audioBlob);
    const videoUrl = input.renderedVideoBlob ? URL.createObjectURL(input.renderedVideoBlob) : null;
    setGeneratedAudioUrl(voiceUrl);
    setGeneratedVideoUrl(videoUrl);
    setProjectNotice(input.renderWarning ?? '');
    const voiceDuration = Math.max(0.25, Math.min(30, input.audioDurationSec ?? 20));
    const musicDuration = Math.max(voiceDuration, 20);
    const generatedClips: TimelineClip[] = [
      {
        id: `ai-voice-${Date.now()}`,
        track: 'voice',
        label: `Voice: ${input.voiceName}`,
        startSec: 0,
        durationSec: voiceDuration,
        sourceUrl: voiceUrl,
        accentClass: 'bg-emerald-500/15 border-emerald-500/50 text-emerald-950 dark:bg-emerald-500/20 dark:border-emerald-400/50 dark:text-emerald-100',
        properties: { x: 0, y: 0, scale: 100, color: '#10b981', speed: 1.0 },
      },
      {
        id: `ai-text-script-${Date.now()}`,
        track: 'text',
        label: 'Generated radio script',
        startSec: 0,
        durationSec: voiceDuration,
        content: input.script,
        accentClass: 'bg-pink-500/15 border-pink-500/50 text-pink-950 dark:bg-pink-500/20 dark:border-pink-400/50 dark:text-pink-100',
        properties: { x: 50, y: 84, scale: 100, color: '#ffffff', speed: 1.0 },
      },
      ...(input.musicUrl ? [{
        id: `ai-music-${Date.now()}`,
        track: 'music' as const,
        label: `BGM: ${input.musicName}`,
        startSec: 0,
        durationSec: musicDuration,
        sourceUrl: input.musicUrl,
        accentClass: 'bg-teal-500/15 border-teal-500/50 text-teal-950 dark:bg-teal-500/20 dark:border-teal-400/50 dark:text-teal-100',
        properties: { x: 0, y: 0, scale: 75, color: '#14b8a6', speed: 1.0 },
      }] : []),
      ...(videoUrl ? [{
        id: `ai-video-rendered-${Date.now()}`,
        track: 'video' as const,
        label: 'Rendered podcast video',
        startSec: 0,
        durationSec: voiceDuration,
        sourceUrl: videoUrl,
        accentClass: 'bg-purple-500/15 border-purple-500/50 text-purple-950 dark:bg-purple-500/20 dark:border-purple-400/50 dark:text-purple-100',
        properties: { x: 0, y: 0, scale: 100, color: '#a855f7', speed: 1.0 },
      }] : []),
      ...input.selectedVideos.map((video, index) => ({
        id: `ai-video-${video.id}-${Date.now()}`,
        track: 'video' as const,
        label: video.tags || `Pixabay B-roll ${index + 1}`,
        startSec: input.selectedVideos.slice(0, index).reduce((sum, item) => sum + item.duration, 0),
        durationSec: Math.max(0.25, video.duration),
        sourceUrl: video.url,
        accentClass: 'bg-sky-500/15 border-sky-500/50 text-sky-950 dark:bg-sky-500/20 dark:border-sky-400/50 dark:text-sky-100',
        properties: { x: 0, y: 0, scale: 100, color: '#ffffff', speed: 1.0 },
      })),
    ];
    setHistory({
      past: [],
      present: generatedClips,
      future: [],
    });
    setSelectedClipId(generatedClips[0].id);
    setCurrentTimeSec(0);
    setIsPlaying(false);
    setMode('pro');
    markDirty();
  };

  return (
    <div className="h-[calc(100dvh-52px)] min-h-[600px] flex flex-col bg-background text-foreground overflow-hidden">
      {/* ── 1. TOP BAR (HEADER) ── */}
      <header className="h-14 shrink-0 border-b border-border bg-card/85 backdrop-blur-md px-3 sm:px-5 flex items-center justify-between gap-3">
        {/* Left: Logo + Click-to-rename Project Name */}
        <div className="flex items-center gap-2.5 min-w-0">
          <Link href={`/${locale}`} className="shrink-0" aria-label="Farnese Home">
            <AppLogo width={32} height={32} className="size-8 ring-1 ring-border/60" />
          </Link>
          {isEditingName ? (
            <input
              ref={nameInputRef}
              type="text"
              maxLength={256}
              value={projectName}
              onChange={(e) => {
                setProjectName(e.target.value);
                markDirty();
              }}
              onBlur={() => {
                if (!projectName.trim()) setProjectName(t('untitledProject'));
                setIsEditingName(false);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === 'Escape') {
                  if (!projectName.trim()) setProjectName(t('untitledProject'));
                  setIsEditingName(false);
                }
              }}
              autoFocus
              aria-label={t('projectNameAria')}
              className="bg-background text-xs sm:text-sm font-semibold text-foreground outline-none border border-pink-500/60 ring-2 ring-pink-500/15 rounded-lg px-2.5 py-1 min-w-0 w-44 sm:w-60"
            />
          ) : (
            <button
              type="button"
              onClick={() => {
                setIsEditingName(true);
                setTimeout(() => nameInputRef.current?.select(), 0);
              }}
              title={t('renameHint')}
              aria-label={`${projectName} — ${t('renameHint')}`}
              className="group inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs sm:text-sm font-semibold text-foreground hover:bg-muted/70 transition-colors min-w-0 max-w-[170px] sm:max-w-[260px] cursor-text"
            >
              <span className="truncate">{projectName}</span>
              <Pencil className="size-3 shrink-0 text-zinc-500 dark:text-zinc-400 opacity-75 group-hover:opacity-100 group-hover:text-foreground transition-opacity" />
            </button>
          )}
        </div>

        {/* Center: Undo/Redo + Switch Mode */}
        <div className="flex items-center gap-2 sm:gap-3">
          {mode === 'pro' && (
            <TooltipProvider>
              <div className="hidden sm:flex items-center gap-1 border-r border-border pr-3">
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      onClick={handleUndo}
                      disabled={historyPast.length === 0}
                      aria-label={t('undo')}
                      className="p-1.5 rounded-lg text-foreground hover:bg-muted disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
                    >
                      <Undo2 className="size-4" />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent side="bottom">{t('undo')}</TooltipContent>
                </Tooltip>

                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      onClick={handleRedo}
                      disabled={historyFuture.length === 0}
                      aria-label={t('redo')}
                      className="p-1.5 rounded-lg text-foreground hover:bg-muted disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
                    >
                      <Redo2 className="size-4" />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent side="bottom">{t('redo')}</TooltipContent>
                </Tooltip>
              </div>
            </TooltipProvider>
          )}

          <div
            role="tablist"
            aria-label={t('modeLabel')}
            className="inline-flex items-center rounded-xl bg-muted/70 p-1 border border-border/60"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'ai'}
              onClick={() => { setIsPlaying(false); setMode('ai'); }}
              className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                mode === 'ai'
                  ? 'bg-background text-pink-600 dark:text-pink-400 shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Sparkles className="size-3.5" />
              <span>{t('aiMagic')}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'pro'}
              onClick={() => setMode('pro')}
              className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                mode === 'pro'
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <SlidersHorizontal className="size-3.5" />
              <span>{t('proEditor')}</span>
            </button>
          </div>
        </div>

        {/* Right: Save Status + Export */}
        <div className="flex items-center gap-2.5 shrink-0">
          {saveStatus !== 'idle' && (
            <span
              role="status"
              data-testid="studio-save-status"
              className={`hidden sm:inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-medium ${
                saveStatus === 'saveError' || saveStatus === 'loadError'
                  ? 'bg-destructive/10 text-destructive'
                  : saveStatus === 'saving'
                    ? 'bg-muted text-muted-foreground'
                    : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {t(saveStatus)}
            </span>
          )}
          {mode === 'ai' ? (
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <span tabIndex={0} className="inline-flex">
                    <button
                      type="button"
                      disabled
                      aria-label={t('exportDisabledHint')}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-muted/50 px-3 sm:px-4 py-2 text-xs font-semibold text-zinc-600 dark:text-zinc-300 opacity-75 cursor-not-allowed"
                    >
                      <Download className="size-3.5" />
                      <span>{t('export')}</span>
                    </button>
                  </span>
                </TooltipTrigger>
                <TooltipContent side="bottom">{t('exportDisabledHint')}</TooltipContent>
              </Tooltip>
            </TooltipProvider>
          ) : (
            <button
              type="button"
              className="inline-flex items-center gap-1.5 rounded-xl bg-pink-600 hover:bg-pink-500 px-3 sm:px-4 py-2 text-xs font-semibold text-white shadow-md shadow-pink-600/25 transition active:scale-95 cursor-pointer"
            >
              <Download className="size-3.5" />
              <span>{t('export')}</span>
            </button>
          )}
        </div>
      </header>

      {/* ── 2. WORKSPACE BODY ── */}
      {mode === 'ai' ? (
        <div className="flex min-h-0 flex-1 overflow-hidden">
          <AIMagicForm onGenerateComplete={handleAIMagicGenerate} />
        </div>
      ) : (
        <div className="flex-1 min-h-0 flex overflow-hidden">
          {/* Left Sidebar (Collapsible Tools + Assets) */}
          <ToolSidebar
            activeTab={activeToolTab}
            onSelectTab={setActiveToolTab}
            clips={clips}
            onAddAsset={handleAddAsset}
            isDrawerCollapsed={isDrawerCollapsed}
            onToggleDrawer={() => setIsDrawerCollapsed((prev) => !prev)}
          />

          {/* Center (Preview + Timeline) */}
          <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
            {projectNotice && (
              <p role="status" className="shrink-0 border-b border-amber-500/20 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-700 dark:text-amber-300">
                {projectNotice}
              </p>
            )}
            <PreviewPlayer
              isPlaying={isPlaying}
              onTogglePlay={() => {
                if (!isPlaying && currentTimeSec >= totalDurationSec) {
                  setCurrentTimeSec(0);
                }
                setIsPlaying((p) => !p);
              }}
              currentTimeSec={currentTimeSec}
              totalDurationSec={totalDurationSec}
              onSeek={(tSec) => setCurrentTimeSec(Math.max(0, Math.min(totalDurationSec, tSec)))}
              clips={clips}
              selectedClip={selectedClip}
            />
            <Timeline
              clips={clips}
              selectedClipId={selectedClipId}
              onSelectClip={setSelectedClipId}
              onUpdateClip={handleUpdateClipTiming}
              onReorderClip={handleReorderClip}
              onDuplicateClip={handleDuplicateClip}
              onDeleteClip={handleDeleteClip}
              onSplitClip={handleSplitClip}
              totalDurationSec={totalDurationSec}
              currentTimeSec={currentTimeSec}
              onCurrentTimeChange={(tSec) => setCurrentTimeSec(Math.max(0, Math.min(totalDurationSec, tSec)))}
            />
          </div>

          {/* Right Panel (Properties) */}
          <PropertiesPanel
            selectedClip={selectedClip}
            onUpdateClip={handleUpdateClipProperties}
          />
        </div>
      )}
    </div>
  );
}
