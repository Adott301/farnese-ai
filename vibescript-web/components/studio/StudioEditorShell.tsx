'use client';

import React, { Suspense, useEffect, useState, useCallback, useRef } from 'react';
import { useParams, usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { Undo2, Redo2, Download, Route, Clapperboard, Loader2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { handleUnauthorized401 } from '@/lib/handleUnauthorized';
import { useStudioProject } from '@/ui/StudioProjectContext';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { ToolSidebar } from './ToolSidebar';
import { PreviewPlayer } from './PreviewPlayer';
import { Timeline } from './Timeline';
import { PropertiesPanel } from './PropertiesPanel';
import { AIMagicForm, type AIMagicInput } from './AIMagicForm';
import {
  duplicateClipInTrack,
  DEFAULT_TRACK_CONTROLS,
  INITIAL_PRO_CLIPS,
  MIN_CLIP_DURATION,
  reorderClipInTrack,
  snapToGrid,
  TIMELINE_MAX_HISTORY,
  TIMELINE_SNAP_SEC,
  parseStudioProjectContent,
  serializeStudioProjectContent,
  type EditorMode,
  type PersistedMediaItem,
  type StudioAssetItem,
  type TimelineClip,
  type ToolTabId,
  type TrackControlsMap,
  type TrackType,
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
  const tTimeline = useTranslations('StudioEditor.timeline');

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
  const aiTabRef = useRef<HTMLButtonElement>(null);
  const proTabRef = useRef<HTMLButtonElement>(null);
  const [aiStepperEl, setAiStepperEl] = useState<HTMLDivElement | null>(null);
  const [isEditingName, setIsEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const nameBeforeEditRef = useRef('');
  const nameInputRef = useRef<HTMLInputElement>(null);
  const { registerStudioProject, unregisterStudioProject, renameStudioProject } = useStudioProject();

  const [activeToolTab, setActiveToolTab] = useState<ToolTabId>('media');
  const [isDrawerCollapsed, setIsDrawerCollapsed] = useState(false);
  const [isPropertiesCollapsed, setIsPropertiesCollapsed] = useState(false);
  const [timelineHeightPct, setTimelineHeightPct] = useState(42);
  const centerColumnRef = useRef<HTMLDivElement>(null);
  const resizerDragRef = useRef<{ pointerId: number; startY: number; startPct: number; containerH: number } | null>(null);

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
  const [clipboardClip, setClipboardClip] = useState<TimelineClip | null>(null);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [trackControls, setTrackControls] = useState<TrackControlsMap>(DEFAULT_TRACK_CONTROLS);
  const [mediaLibrary, setMediaLibrary] = useState<PersistedMediaItem[]>([]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTimeSec, setCurrentTimeSec] = useState(4);
  const [generatedAudioUrl, setGeneratedAudioUrl] = useState<string | null>(null);
  const [generatedVideoUrl, setGeneratedVideoUrl] = useState<string | null>(null);
  const [projectNotice, setProjectNotice] = useState('');

  const markDirty = useCallback(() => {
    setEditRevision((revision) => revision + 1);
  }, []);

  const handleSidebarRename = useCallback(
    (nextName: string) => {
      const normalized = nextName.trim() || t('untitledProject');
      setProjectName(normalized);
      markDirty();
    },
    [markDirty, t]
  );

  useEffect(() => {
    registerStudioProject({
      projectName,
      saveStatus,
      onRename: handleSidebarRename,
    });
  }, [projectName, saveStatus, handleSidebarRename, registerStudioProject]);

  useEffect(() => {
    return () => {
      unregisterStudioProject();
    };
  }, [unregisterStudioProject]);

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
      setMediaLibrary(saved?.mediaLibrary ?? []);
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
    const content = serializeStudioProjectContent(title, clips, mediaLibrary);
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
  }, [clips, mediaLibrary, projectName, projectId, editRevision, savedRevision, isProjectLoaded, sessionStatus, accessToken, userId, pathname, router, searchParams, t]);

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
    const target = clips.find((c) => c.id === clipId);
    if (!target || target.locked || trackControls[target.track]?.locked) return;
    commitClips((prev) => prev.map((clip) => (clip.id === clipId ? { ...clip, ...patch } : clip)));
  };

  const handleReorderClip = (clipId: string, direction: 'left' | 'right') => {
    const target = clips.find((c) => c.id === clipId);
    if (!target || target.locked || trackControls[target.track]?.locked) return;
    commitClips((prev) => reorderClipInTrack(prev, clipId, direction, totalDurationSec));
  };

  const handleDuplicateClip = (clipId: string) => {
    const target = clips.find((c) => c.id === clipId);
    if (!target || target.locked || trackControls[target.track]?.locked) return;
    const result = duplicateClipInTrack(clips, clipId, totalDurationSec);
    if (!result.newClipId) return;
    commitClips(() => result.clips);
    setSelectedClipId(result.newClipId);
  };

  const handleDeleteClip = (clipId: string) => {
    const target = clips.find((c) => c.id === clipId);
    if (!target || target.locked || trackControls[target.track]?.locked) return;
    commitClips((prev) => prev.filter((clip) => clip.id !== clipId));
    setSelectedClipId((current) => (current === clipId ? null : current));
  };

  const handleCopyClip = (clipId: string) => {
    const target = clips.find((c) => c.id === clipId);
    if (!target) return;
    setClipboardClip({ ...target, properties: { ...target.properties } });
  };

  const handlePasteClip = (afterClipId?: string) => {
    if (!clipboardClip) return;
    const anchor = afterClipId ? clips.find((c) => c.id === afterClipId) : null;
    const targetTrack = anchor?.track ?? clipboardClip.track;
    if (trackControls[targetTrack]?.locked) return;
    const rawStart = anchor ? anchor.startSec + anchor.durationSec : currentTimeSec;
    const effectiveSnap = snapEnabled ? TIMELINE_SNAP_SEC : 0;
    const snapped = snapToGrid(rawStart, effectiveSnap);
    const startSec = Math.max(0, Math.min(Math.max(0, totalDurationSec - clipboardClip.durationSec), snapped));
    const pasted: TimelineClip = {
      ...clipboardClip,
      id: `${clipboardClip.id}-paste-${Date.now()}`,
      track: targetTrack,
      startSec: Number(startSec.toFixed(2)),
      locked: false,
      properties: { ...clipboardClip.properties },
    };
    commitClips((prev) => [...prev, pasted]);
    setSelectedClipId(pasted.id);
  };

  const handleToggleClipMute = (clipId: string) => {
    commitClips((prev) =>
      prev.map((c) => (c.id === clipId ? { ...c, muted: !c.muted } : c))
    );
  };

  const handleToggleClipLock = (clipId: string) => {
    const target = clips.find((c) => c.id === clipId);
    if (!target || trackControls[target.track]?.locked) return;
    commitClips((prev) =>
      prev.map((c) => (c.id === clipId ? { ...c, locked: !c.locked } : c))
    );
  };

  const handleToggleTrackMute = (track: TrackType) => {
    setTrackControls((prev) => ({
      ...prev,
      [track]: { ...prev[track], muted: !prev[track].muted },
    }));
  };

  const handleToggleTrackLock = (track: TrackType) => {
    setTrackControls((prev) => ({
      ...prev,
      [track]: { ...prev[track], locked: !prev[track].locked },
    }));
  };

  const handleSplitClip = (clipId: string, atSec: number) => {
    const target = clips.find((c) => c.id === clipId);
    if (!target || target.locked || trackControls[target.track]?.locked) return;
    const snappedAt = snapToGrid(atSec, snapEnabled ? TIMELINE_SNAP_SEC : 0);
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

  const handleAddAsset = (asset: StudioAssetItem, targetTrackOverride?: TrackType) => {
    const track = targetTrackOverride ?? asset.track;
    if (trackControls[track]?.locked) return;
    const trackClips = clips.filter((c) => c.track === track);
    const nextStart = trackClips.reduce((maxEnd, c) => Math.max(maxEnd, c.startSec + c.durationSec), 0);
    const newClip: TimelineClip = {
      id: `${asset.id}-${Date.now()}`,
      track,
      label: asset.title,
      startSec: Math.min(totalDurationSec - 2, nextStart),
      durationSec: asset.durationSec,
      accentClass: asset.accentClass,
      sourceUrl: asset.sourceUrl,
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

  const saveState: 'saving' | 'saved' | 'error' | 'unsaved' | 'idle' =
    saveStatus === 'saving'
      ? 'saving'
      : saveStatus === 'saveError' || saveStatus === 'loadError'
        ? 'error'
        : editRevision !== savedRevision
          ? 'unsaved'
          : saveStatus === 'saved'
            ? 'saved'
            : 'idle';

  const saveStateTooltip =
    saveStatus === 'saving'
      ? t('saving')
      : saveStatus === 'saved'
        ? t('saved')
        : saveStatus === 'saveError'
          ? t('saveError')
          : saveStatus === 'loadError'
            ? t('loadError')
            : undefined;

  const MAX_PROJECT_NAME_LENGTH = 80;

  const commitNameEdit = () => {
    const next = nameDraft.trim().slice(0, MAX_PROJECT_NAME_LENGTH) || t('untitledProject');
    renameStudioProject(next);
    setIsEditingName(false);
  };

  return (
    <div className="h-[calc(100dvh-52px)] min-h-[600px] flex flex-col bg-zinc-50 dark:bg-background text-foreground antialiased tracking-[-0.01em] overflow-hidden">
      {/* ── 1. COMPACT SINGLE-ROW UTILITY BAR (true 3-column center) ── */}
      <div className="h-11 shrink-0 border-b border-zinc-200 dark:border-[#E6C27A]/30 bg-white/95 dark:bg-zinc-950/75 backdrop-blur-md shadow-xs dark:shadow-[0_1px_18px_-8px_rgba(230,194,122,0.2)] px-2.5 sm:px-4 grid grid-cols-[minmax(0,1fr)_minmax(0,auto)_minmax(0,1fr)] items-center gap-2 overflow-hidden">
        {/* Left: Compact 4-step stepper (Guided) OR Undo/Redo (Timeline) */}
        <div className="flex items-center justify-start gap-1 min-w-0">
          {mode === 'ai' ? (
            <div ref={setAiStepperEl} className="flex items-center min-w-0" />
          ) : (
            <TooltipProvider>
              <div className="flex items-center gap-0.5 shrink-0">
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      onClick={handleUndo}
                      disabled={historyPast.length === 0}
                      aria-label={t('undo')}
                      className="inline-flex size-8 items-center justify-center rounded-lg text-foreground hover:bg-muted disabled:opacity-35 disabled:cursor-default transition-colors cursor-pointer"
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
                      className="inline-flex size-8 items-center justify-center rounded-lg text-foreground hover:bg-muted disabled:opacity-35 disabled:cursor-default transition-colors cursor-pointer"
                    >
                      <Redo2 className="size-4" />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent side="bottom">{t('redo')}</TooltipContent>
                </Tooltip>
              </div>
            </TooltipProvider>
          )}
        </div>

        {/* Middle: Compact Project Capsule (true centered, no visible status words) */}
        <div className="flex items-center justify-center min-w-0 px-1">
          <div className="inline-flex items-center gap-1.5 min-w-0 max-w-full sm:max-w-[280px] md:max-w-[360px]">
            {isEditingName ? (
              <div className="inline-flex items-center gap-1.5 min-w-0">
                <input
                  ref={nameInputRef}
                  type="text"
                  maxLength={MAX_PROJECT_NAME_LENGTH}
                  value={nameDraft}
                  onChange={(e) => setNameDraft(e.target.value.slice(0, MAX_PROJECT_NAME_LENGTH))}
                  onBlur={commitNameEdit}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      commitNameEdit();
                    } else if (e.key === 'Escape') {
                      setNameDraft(nameBeforeEditRef.current);
                      setIsEditingName(false);
                    }
                  }}
                  autoFocus
                  aria-label={t('projectNameAria')}
                  className="w-36 sm:w-56 min-w-0 rounded-lg border border-amber-700/50 dark:border-[#E6C27A]/60 bg-white dark:bg-zinc-950/80 px-2 py-0.5 text-xs font-semibold text-zinc-900 dark:text-zinc-100 outline-none focus-visible:border-pink-500 dark:focus-visible:border-[#F2D08A]/80 focus-visible:ring-1 focus-visible:ring-pink-500/40 dark:focus-visible:ring-[#F2D08A]/40"
                />
                {nameDraft.length >= 60 && (
                  <span
                    aria-live="polite"
                    className={`shrink-0 text-[10px] font-medium tabular-nums ${
                      nameDraft.length >= MAX_PROJECT_NAME_LENGTH
                        ? 'text-destructive'
                        : 'text-amber-700 dark:text-amber-300'
                    }`}
                  >
                    {nameDraft.length}/{MAX_PROJECT_NAME_LENGTH}
                  </span>
                )}
              </div>
            ) : (
              <button
                type="button"
                data-testid="studio-project-name"
                onClick={() => {
                  const current = (projectName || t('untitledProject')).slice(0, MAX_PROJECT_NAME_LENGTH);
                  nameBeforeEditRef.current = current;
                  setNameDraft(current);
                  setIsEditingName(true);
                  setTimeout(() => nameInputRef.current?.select(), 0);
                }}
                aria-label={`${projectName || t('untitledProject')} — ${t('renameHint')}`}
                className="inline-flex items-center min-w-0 max-w-full rounded-lg px-2 py-1 text-xs font-semibold text-zinc-900 dark:text-zinc-100 hover:bg-pink-50 dark:hover:bg-white/10 hover:ring-1 hover:ring-amber-700/40 dark:hover:ring-[#E6C27A]/30 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-pink-500/40 dark:focus-visible:ring-[#F2D08A]/60 transition-colors cursor-text"
              >
                <span className="truncate">{projectName || t('untitledProject')}</span>
              </button>
            )}

            {/* Minimal non-text save state indicator */}
            <span
              role="status"
              data-testid="studio-save-status"
              data-save-state={saveState}
              aria-label={saveStateTooltip}
              title={saveStateTooltip}
              className="inline-flex size-3.5 shrink-0 items-center justify-center"
            >
              {saveState === 'saving' && (
                <Loader2 className="size-3 animate-spin text-muted-foreground" aria-hidden="true" />
              )}
              {saveState === 'error' && (
                <span className="size-2 rounded-full bg-destructive" aria-hidden="true" />
              )}
            </span>
          </div>
        </div>

        {/* Right: Segmented Mode Slider + Icon-only Export */}
        <div className="flex items-center justify-end gap-2 min-w-0">
          <div
            role="tablist"
            aria-label={t('modeLabel')}
            onKeyDown={(e) => {
              if (e.key === 'ArrowLeft' || e.key === 'Home') {
                e.preventDefault();
                setIsPlaying(false);
                setMode('ai');
                aiTabRef.current?.focus();
              } else if (e.key === 'ArrowRight' || e.key === 'End') {
                e.preventDefault();
                setMode('pro');
                proTabRef.current?.focus();
              }
            }}
            className="relative inline-grid grid-cols-2 items-center rounded-full bg-zinc-100 dark:bg-zinc-900/80 p-1 border border-amber-700/40 dark:border-[#E6C27A]/35 shadow-inner dark:shadow-[0_0_16px_-6px_rgba(230,194,122,0.2)] shrink-0"
          >
            {/* Sliding active pill (always mounted, GPU-composited) */}
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute top-1 bottom-1 left-1 w-[calc(50%-0.25rem)] rounded-full z-0 bg-pink-600 dark:bg-zinc-950/90 shadow-xs ring-1 ring-pink-700/30 dark:ring-[#E6C27A]/35 will-change-transform transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
                mode === 'pro' ? 'translate-x-full' : 'translate-x-0'
              }`}
            />
            <button
              ref={aiTabRef}
              type="button"
              role="tab"
              aria-selected={mode === 'ai'}
              tabIndex={mode === 'ai' ? 0 : -1}
              onClick={() => { setIsPlaying(false); setMode('ai'); }}
              className={`relative z-10 inline-flex items-center justify-center gap-1.5 px-3 py-1 rounded-full text-[11px] sm:text-xs font-semibold whitespace-nowrap transition-colors duration-200 motion-reduce:transition-none cursor-pointer ${
                mode === 'ai'
                  ? 'text-white dark:text-pink-400'
                  : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-zinc-100'
              }`}
            >
              <Route className="size-3.5 shrink-0" />
              <span>{t('aiMagic')}</span>
            </button>
            <button
              ref={proTabRef}
              type="button"
              role="tab"
              aria-selected={mode === 'pro'}
              tabIndex={mode === 'pro' ? 0 : -1}
              onClick={() => setMode('pro')}
              className={`relative z-10 inline-flex items-center justify-center gap-1.5 px-3 py-1 rounded-full text-[11px] sm:text-xs font-semibold whitespace-nowrap transition-colors duration-200 motion-reduce:transition-none cursor-pointer ${
                mode === 'pro'
                  ? 'text-white dark:text-zinc-100'
                  : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-zinc-100'
              }`}
            >
              <Clapperboard className="size-3.5 shrink-0" />
              <span>{t('proEditor')}</span>
            </button>
          </div>

          {/* Reserve fixed width slot so the segmented toggle never jumps horizontally when Export mounts */}
          <div className="w-8 shrink-0 flex items-center justify-end">
            {mode === 'pro' && (
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      aria-label={t('export')}
                      className="inline-flex size-8 items-center justify-center rounded-lg bg-pink-600 hover:bg-pink-500 text-white shadow-sm shadow-pink-600/20 transition active:scale-95 cursor-pointer"
                    >
                      <Download className="size-4" />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent side="bottom">{t('export')}</TooltipContent>
                </Tooltip>
              </TooltipProvider>
            )}
          </div>
        </div>
      </div>

      {/* ── 2. WORKSPACE BODY ── */}
      {mode === 'ai' ? (
        <div className="flex min-h-0 flex-1 overflow-hidden">
          <AIMagicForm onGenerateComplete={handleAIMagicGenerate} stepperContainer={aiStepperEl} />
        </div>
      ) : (
        <div className="flex-1 min-h-0 flex overflow-hidden">
          {/* Left Sidebar (Collapsible Tools + Assets) */}
          <ToolSidebar
            activeTab={activeToolTab}
            onSelectTab={setActiveToolTab}
            clips={clips}
            onAddAsset={handleAddAsset}
            importedMedia={mediaLibrary}
            onMediaImported={(item) => {
              setMediaLibrary((prev) => [item, ...prev]);
              markDirty();
            }}
            isDrawerCollapsed={isDrawerCollapsed}
            onToggleDrawer={() => setIsDrawerCollapsed((prev) => !prev)}
          />

          {/* Center (Preview + Resizer + Timeline) */}
          <div ref={centerColumnRef} className="flex-1 min-w-0 flex flex-col overflow-hidden">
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
            <div
              role="separator"
              aria-orientation="horizontal"
              aria-label={tTimeline('resizeHandleAria')}
              aria-valuemin={30}
              aria-valuemax={70}
              aria-valuenow={Math.round(timelineHeightPct)}
              tabIndex={0}
              data-testid="studio-split-resizer"
              onPointerDown={(event) => {
                const containerH = centerColumnRef.current?.getBoundingClientRect().height ?? 0;
                if (containerH <= 0) return;
                resizerDragRef.current = {
                  pointerId: event.pointerId,
                  startY: event.clientY,
                  startPct: timelineHeightPct,
                  containerH,
                };
                event.currentTarget.setPointerCapture(event.pointerId);
              }}
              onPointerMove={(event) => {
                const state = resizerDragRef.current;
                if (!state || state.pointerId !== event.pointerId) return;
                const deltaPct = ((state.startY - event.clientY) / state.containerH) * 100;
                setTimelineHeightPct(Math.max(30, Math.min(70, state.startPct + deltaPct)));
              }}
              onPointerUp={(event) => {
                if (resizerDragRef.current?.pointerId === event.pointerId) {
                  resizerDragRef.current = null;
                  try {
                    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                      event.currentTarget.releasePointerCapture(event.pointerId);
                    }
                  } catch {
                    // ignore release errors
                  }
                }
              }}
              onPointerCancel={() => {
                resizerDragRef.current = null;
              }}
              onKeyDown={(event) => {
                if (event.key === 'ArrowUp') {
                  event.preventDefault();
                  setTimelineHeightPct((prev) => Math.min(70, prev + 5));
                } else if (event.key === 'ArrowDown') {
                  event.preventDefault();
                  setTimelineHeightPct((prev) => Math.max(30, prev - 5));
                }
              }}
              className="group relative h-1.5 shrink-0 cursor-ns-resize bg-zinc-200/80 hover:bg-pink-500/40 focus-visible:bg-pink-500/50 focus-visible:outline-none dark:bg-zinc-900 dark:hover:bg-[#E6C27A]/35 transition-colors select-none touch-none flex items-center justify-center"
            >
              <span className="h-0.5 w-10 rounded-full bg-zinc-400/70 group-hover:bg-pink-600 dark:bg-zinc-600 dark:group-hover:bg-[#E6C27A] transition-colors" aria-hidden="true" />
            </div>
            <Timeline
              clips={clips}
              selectedClipId={selectedClipId}
              onSelectClip={setSelectedClipId}
              onUpdateClip={handleUpdateClipTiming}
              onReorderClip={handleReorderClip}
              onDuplicateClip={handleDuplicateClip}
              onDeleteClip={handleDeleteClip}
              onSplitClip={handleSplitClip}
              onCopyClip={handleCopyClip}
              onPasteClip={handlePasteClip}
              hasClipboard={Boolean(clipboardClip)}
              onToggleClipMute={handleToggleClipMute}
              onToggleClipLock={handleToggleClipLock}
              trackControls={trackControls}
              onToggleTrackMute={handleToggleTrackMute}
              onToggleTrackLock={handleToggleTrackLock}
              snapEnabled={snapEnabled}
              onToggleSnap={() => setSnapEnabled((prev) => !prev)}
              heightPct={timelineHeightPct}
              totalDurationSec={totalDurationSec}
              currentTimeSec={currentTimeSec}
              onCurrentTimeChange={(tSec) => setCurrentTimeSec(Math.max(0, Math.min(totalDurationSec, tSec)))}
            />
          </div>

          {/* Right Panel (Properties / Project Settings) */}
          <PropertiesPanel
            selectedClip={selectedClip}
            onUpdateClip={handleUpdateClipProperties}
            clips={clips}
            totalDurationSec={totalDurationSec}
            isCollapsed={isPropertiesCollapsed}
            onToggleCollapse={() => setIsPropertiesCollapsed((prev) => !prev)}
          />
        </div>
      )}
    </div>
  );
}
