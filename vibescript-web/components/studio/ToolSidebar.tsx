'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Film,
  Type,
  Music,
  Sparkles,
  Wand2,
  Plus,
  Check,
  PanelLeftClose,
  PanelLeftOpen,
  Upload,
  ChevronLeft,
  Loader2,
} from 'lucide-react';
import { useSession } from 'next-auth/react';
import { useTranslations } from 'next-intl';
import { handleUnauthorized401 } from '@/lib/handleUnauthorized';
import { parseRetryAfterSeconds } from '@/lib/creditErrors';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import type { PersistedMediaItem, StudioAssetItem, TimelineClip, ToolTabId, TrackType } from './types';

interface ToolSidebarProps {
  activeTab: ToolTabId;
  onSelectTab: (tab: ToolTabId) => void;
  clips: TimelineClip[];
  onAddAsset: (asset: StudioAssetItem, targetTrackOverride?: TrackType) => void;
  importedMedia?: PersistedMediaItem[];
  onMediaImported?: (item: PersistedMediaItem) => void;
  isDrawerCollapsed: boolean;
  onToggleDrawer: () => void;
}

const STUDIO_ASSETS: Record<ToolTabId, StudioAssetItem[]> = {
  media: [
    {
      id: 'asset-media-1',
      tab: 'media',
      title: 'Studio Mic Close-up.mp4',
      meta: '00:15 • 1080p',
      track: 'video',
      durationSec: 8,
      accentClass: 'bg-sky-500/15 border-sky-500/50 text-sky-950 dark:bg-sky-500/20 dark:border-sky-400/50 dark:text-sky-100',
    },
    {
      id: 'asset-media-2',
      tab: 'media',
      title: 'City Night Rain.mp4',
      meta: '00:24 • 4K',
      track: 'video',
      durationSec: 10,
      accentClass: 'bg-sky-500/15 border-sky-500/50 text-sky-950 dark:bg-sky-500/20 dark:border-sky-400/50 dark:text-sky-100',
    },
    {
      id: 'asset-media-3',
      tab: 'media',
      title: 'Coffee Morning Desk.mp4',
      meta: '00:12 • 1080p',
      track: 'video',
      durationSec: 7,
      accentClass: 'bg-sky-500/15 border-sky-500/50 text-sky-950 dark:bg-sky-500/20 dark:border-sky-400/50 dark:text-sky-100',
    },
    {
      id: 'asset-media-4',
      tab: 'media',
      title: 'Neon Abstract Wave.mp4',
      meta: '00:20 • 1080p',
      track: 'video',
      durationSec: 9,
      accentClass: 'bg-sky-500/15 border-sky-500/50 text-sky-950 dark:bg-sky-500/20 dark:border-sky-400/50 dark:text-sky-100',
    },
  ],
  text: [
    {
      id: 'asset-text-1',
      tab: 'text',
      title: 'Podcast Title Serif',
      meta: 'Playfair Display',
      track: 'text',
      durationSec: 6,
      content: 'Farnese Podcast Session',
      accentClass: 'bg-pink-500/15 border-pink-500/50 text-pink-950 dark:bg-pink-500/20 dark:border-pink-400/50 dark:text-pink-100',
    },
    {
      id: 'asset-text-2',
      tab: 'text',
      title: 'Animated Karaoke Caption',
      meta: 'Word Highlight',
      track: 'text',
      durationSec: 8,
      content: 'Auto-synced karaoke subtitle',
      accentClass: 'bg-pink-500/15 border-pink-500/50 text-pink-950 dark:bg-pink-500/20 dark:border-pink-400/50 dark:text-pink-100',
    },
    {
      id: 'asset-text-3',
      tab: 'text',
      title: 'Guest Lower Third',
      meta: 'Minimal Clean',
      track: 'text',
      durationSec: 5,
      content: 'Host · Farnese Studio',
      accentClass: 'bg-pink-500/15 border-pink-500/50 text-pink-950 dark:bg-pink-500/20 dark:border-pink-400/50 dark:text-pink-100',
    },
  ],
  audio: [
    {
      id: 'asset-audio-1',
      tab: 'audio',
      title: 'Lofi Rainy Midnight.mp3',
      meta: '02:30 • Chill',
      track: 'music',
      durationSec: 14,
      accentClass: 'bg-teal-500/15 border-teal-500/50 text-teal-950 dark:bg-teal-500/20 dark:border-teal-400/50 dark:text-teal-100',
    },
    {
      id: 'asset-audio-2',
      tab: 'audio',
      title: 'Warm Acoustic Guitar.wav',
      meta: '01:45 • Acoustic',
      track: 'music',
      durationSec: 12,
      accentClass: 'bg-teal-500/15 border-teal-500/50 text-teal-950 dark:bg-teal-500/20 dark:border-teal-400/50 dark:text-teal-100',
    },
    {
      id: 'asset-audio-3',
      tab: 'audio',
      title: 'Soft Intro Voiceover.wav',
      meta: '00:10 • Voice',
      track: 'voice',
      durationSec: 10,
      accentClass: 'bg-emerald-500/15 border-emerald-500/50 text-emerald-950 dark:bg-emerald-500/20 dark:border-emerald-400/50 dark:text-emerald-100',
    },
  ],
  effects: [
    {
      id: 'asset-fx-1',
      tab: 'effects',
      title: 'Film Grain Vintage',
      meta: 'Color & Texture',
      track: 'video',
      durationSec: 6,
      accentClass: 'bg-purple-500/15 border-purple-500/50 text-purple-950 dark:bg-purple-500/20 dark:border-purple-400/50 dark:text-purple-100',
    },
    {
      id: 'asset-fx-2',
      tab: 'effects',
      title: 'Soft Dreamy Glow',
      meta: 'Light Leak',
      track: 'video',
      durationSec: 6,
      accentClass: 'bg-purple-500/15 border-purple-500/50 text-purple-950 dark:bg-purple-500/20 dark:border-purple-400/50 dark:text-purple-100',
    },
  ],
  ai: [
    {
      id: 'asset-ai-1',
      tab: 'ai',
      title: 'Auto Subtitles (Whisper)',
      meta: 'Speech-to-Text',
      track: 'text',
      durationSec: 10,
      content: 'Generated Whisper captions',
      accentClass: 'bg-pink-500/15 border-pink-500/50 text-pink-950 dark:bg-pink-500/20 dark:border-pink-400/50 dark:text-pink-100',
    },
    {
      id: 'asset-ai-2',
      tab: 'ai',
      title: 'Voice Isolation & Denoise',
      meta: 'Audio Enhance',
      track: 'voice',
      durationSec: 8,
      accentClass: 'bg-emerald-500/15 border-emerald-500/50 text-emerald-950 dark:bg-emerald-500/20 dark:border-emerald-400/50 dark:text-emerald-100',
    },
  ],
};

function measureMediaDuration(file: File): Promise<number> {
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const el = document.createElement(file.type.startsWith('audio/') ? 'audio' : 'video');
    let settled = false;
    const finish = (seconds: number) => {
      if (settled) return;
      settled = true;
      URL.revokeObjectURL(objectUrl);
      resolve(Number.isFinite(seconds) && seconds > 0 ? Number(seconds.toFixed(2)) : 10);
    };
    el.preload = 'metadata';
    el.onloadedmetadata = () => finish(el.duration);
    el.onerror = () => finish(10);
    setTimeout(() => finish(10), 4000);
    el.src = objectUrl;
  });
}

export function ToolSidebar({
  activeTab,
  onSelectTab,
  clips,
  onAddAsset,
  importedMedia = [],
  onMediaImported,
  isDrawerCollapsed,
  onToggleDrawer,
}: ToolSidebarProps) {
  const t = useTranslations('StudioEditor.tools');
  const tApi = useTranslations('Api');
  const { data: session } = useSession();
  const accessToken = session?.accessToken;

  const toolTabs: { id: ToolTabId; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'media', label: t('tabs.media'), icon: Film },
    { id: 'text', label: t('tabs.text'), icon: Type },
    { id: 'audio', label: t('tabs.audio'), icon: Music },
    { id: 'effects', label: t('tabs.effects'), icon: Sparkles },
    { id: 'ai', label: t('tabs.ai'), icon: Wand2 },
  ];

  const [localImportedItems, setLocalImportedItems] = useState<PersistedMediaItem[]>([]);
  const [isUploadingMedia, setIsUploadingMedia] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [mediaFilter, setMediaFilter] = useState<'all' | 'video' | 'audio' | 'image'>('all');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const effectiveImported = onMediaImported ? importedMedia : localImportedItems;
  const importedAssets: StudioAssetItem[] = effectiveImported.map((item) => ({
    id: item.id,
    tab: 'media',
    title: item.name,
    meta: `${item.durationSec.toFixed(1)}s · ${(item.size / (1024 * 1024)).toFixed(1)} MB`,
    track: item.type === 'audio' ? 'music' : 'video',
    durationSec: item.durationSec,
    sourceUrl: item.url,
    accentClass:
      item.type === 'audio'
        ? 'bg-teal-500/15 border-teal-500/50 text-teal-950 dark:bg-teal-500/20 dark:border-teal-400/50 dark:text-teal-100'
        : 'bg-sky-500/15 border-sky-500/50 text-sky-950 dark:bg-sky-500/20 dark:border-sky-400/50 dark:text-sky-100',
  }));

  const rawItems =
    activeTab === 'media'
      ? [...importedAssets, ...STUDIO_ASSETS.media]
      : STUDIO_ASSETS[activeTab];

  const getItemKind = (item: StudioAssetItem): 'video' | 'audio' | 'image' => {
    if (item.track === 'voice' || item.track === 'music') return 'audio';
    if (/\.(png|jpe?g|webp|gif|svg)$/i.test(item.title)) return 'image';
    return 'video';
  };

  const hasVideo = rawItems.some((item) => getItemKind(item) === 'video');
  const hasAudio = rawItems.some((item) => getItemKind(item) === 'audio');
  const hasImage = rawItems.some((item) => getItemKind(item) === 'image');
  const availableFilters: { id: 'all' | 'video' | 'audio' | 'image'; label: string }[] =
    activeTab === 'media'
      ? [
          { id: 'all', label: t('filterAll') },
          ...(hasVideo ? [{ id: 'video' as const, label: t('filterVideo') }] : []),
          ...(hasAudio ? [{ id: 'audio' as const, label: t('filterAudio') }] : []),
          ...(hasImage ? [{ id: 'image' as const, label: t('filterImage') }] : []),
        ]
      : [];

  const activeFilter =
    availableFilters.some((f) => f.id === mediaFilter) ? mediaFilter : 'all';
  const items =
    activeTab === 'media' && activeFilter !== 'all'
      ? rawItems.filter((item) => getItemKind(item) === activeFilter)
      : rawItems;

  const addedLabels = new Set(clips.map((c) => c.label));
  const [mediaMenu, setMediaMenu] = useState<{ item: StudioAssetItem; x: number; y: number } | null>(null);
  const mediaMenuRef = useRef<HTMLDivElement>(null);

  const handleImportFile = async (file: File | undefined) => {
    if (!file) return;
    setUploadError(null);
    setIsUploadingMedia(true);
    try {
      const apiBase = (process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:5167').replace(/\/$/, '');
      const formData = new FormData();
      formData.append('file', file);

      const response = await fetch(`${apiBase}/api/Upload/media`, {
        method: 'POST',
        headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
        body: formData,
      });
      if (handleUnauthorized401(response.status)) return;
      if (response.status === 429) {
        setUploadError(tApi('rateLimited', { seconds: parseRetryAfterSeconds(response, 60) }));
        return;
      }
      if (!response.ok) {
        let serverMessage: string | undefined;
        try {
          const payload = (await response.json()) as { message?: string };
          serverMessage = payload?.message;
        } catch {
          // ignore parse errors
        }
        setUploadError(serverMessage || t('uploadMediaError'));
        return;
      }

      const uploaded = (await response.json()) as {
        url: string;
        fileName: string;
        mimeType: string;
        size: number;
      };
      const durationSec = await measureMediaDuration(file);
      const isAudio =
        uploaded.mimeType.startsWith('audio/') ||
        /\.(mp3|wav|m4a|ogg)$/i.test(uploaded.fileName);

      const mediaItem: PersistedMediaItem = {
        id: `imported-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: uploaded.fileName || file.name,
        type: isAudio ? 'audio' : 'video',
        durationSec,
        url: uploaded.url,
        fileName: uploaded.fileName || file.name,
        mimeType: uploaded.mimeType || file.type || (isAudio ? 'audio/mpeg' : 'video/mp4'),
        size: uploaded.size ?? file.size,
      };

      if (onMediaImported) {
        onMediaImported(mediaItem);
      } else {
        setLocalImportedItems((prev) => [mediaItem, ...prev]);
      }
      if (activeTab !== 'media') onSelectTab('media');
      setMediaFilter('all');
    } catch {
      setUploadError(t('uploadMediaError'));
    } finally {
      setIsUploadingMedia(false);
    }
  };

  useEffect(() => {
    if (!mediaMenu) return;
    const handleOutside = (event: MouseEvent) => {
      if (mediaMenuRef.current && !mediaMenuRef.current.contains(event.target as Node)) {
        setMediaMenu(null);
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMediaMenu(null);
        return;
      }
      if (!mediaMenuRef.current) return;
      const buttons = Array.from(
        mediaMenuRef.current.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')
      );
      if (buttons.length === 0) return;
      const idx = buttons.indexOf(document.activeElement as HTMLButtonElement);
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        buttons[(idx + 1) % buttons.length]?.focus();
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        buttons[(idx - 1 + buttons.length) % buttons.length]?.focus();
      }
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    const raf = requestAnimationFrame(() => {
      mediaMenuRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
    });
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [mediaMenu]);

  return (
    <aside className="flex shrink-0 border-r border-zinc-200 dark:border-[#E6C27A]/30 bg-white shadow-sm dark:shadow-none dark:bg-zinc-950/75 backdrop-blur-md antialiased tracking-[-0.01em]">
      {/* Vertical Icon Rail */}
      <div className="w-16 sm:w-[72px] flex flex-col items-center py-3 gap-1.5 border-r border-zinc-200/80 dark:border-[#E6C27A]/20 bg-zinc-50/80 dark:bg-zinc-950/60">
        {toolTabs.map(({ id, label, icon: Icon }) => {
          const isActive = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                if (isActive && isDrawerCollapsed) {
                  onToggleDrawer();
                } else {
                  onSelectTab(id);
                }
              }}
              className={`flex flex-col items-center justify-center gap-1 w-14 py-2 rounded-xl text-[10px] font-medium transition-colors cursor-pointer ${
                isActive
                  ? 'bg-pink-600 text-white shadow-xs dark:bg-pink-500/15 dark:text-pink-400 dark:ring-1 dark:ring-pink-500/30'
                  : 'text-zinc-600 hover:text-zinc-900 hover:bg-pink-50 dark:text-muted-foreground dark:hover:text-foreground dark:hover:bg-muted/70'
              }`}
            >
              <Icon className="size-4 shrink-0" />
              <span className="truncate max-w-full px-0.5">{label}</span>
            </button>
          );
        })}

        <div className="mt-auto pt-2">
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={onToggleDrawer}
                  aria-label={isDrawerCollapsed ? t('expandDrawer') : t('collapseDrawer')}
                  className="flex size-9 items-center justify-center rounded-xl border border-border/60 bg-background/70 text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                >
                  {isDrawerCollapsed ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
                </button>
              </TooltipTrigger>
              <TooltipContent side="top">
                {isDrawerCollapsed ? t('expandDrawer') : t('collapseDrawer')}
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
        </div>
      </div>

      {/* Collapsible Asset Drawer */}
      {!isDrawerCollapsed && (
        <div className="hidden md:flex w-56 xl:w-64 flex-col p-3 gap-2.5 bg-background/60 overflow-y-auto">
          <div className="flex items-center justify-between gap-1.5">
            <div className="flex items-center gap-1.5 min-w-0">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground truncate">
                {toolTabs.find((tab) => tab.id === activeTab)?.label}
              </h3>
              <span className="text-[11px] tabular-nums text-muted-foreground shrink-0">
                {t('itemsCount', { count: items.length })}
              </span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {activeTab === 'media' && (
                <>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".mp4,.webm,.mov,.m4v,.mp3,.wav,.m4a,.ogg,video/*,audio/*"
                    className="sr-only"
                    onChange={(event) => {
                      void handleImportFile(event.target.files?.[0]);
                      event.target.value = '';
                    }}
                  />
                  <TooltipProvider>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <button
                          type="button"
                          disabled={isUploadingMedia}
                          onClick={() => fileInputRef.current?.click()}
                          aria-label={isUploadingMedia ? t('uploadingMedia') : t('importMedia')}
                          data-testid="studio-import-media"
                          className="inline-flex size-6 items-center justify-center rounded-md border border-amber-700/30 bg-white text-zinc-700 hover:bg-pink-50 hover:text-pink-700 disabled:opacity-50 disabled:cursor-default dark:border-[#E6C27A]/30 dark:bg-zinc-900/70 dark:text-zinc-200 dark:hover:bg-white/10 transition-colors cursor-pointer"
                        >
                          {isUploadingMedia ? (
                            <Loader2 className="size-3.5 animate-spin" />
                          ) : (
                            <Upload className="size-3.5" />
                          )}
                        </button>
                      </TooltipTrigger>
                      <TooltipContent side="bottom">
                        {isUploadingMedia ? t('uploadingMedia') : t('importMedia')}
                      </TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                </>
              )}
              <button
                type="button"
                onClick={onToggleDrawer}
                aria-label={t('collapseDrawer')}
                title={t('collapseDrawer')}
                className="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground transition-colors cursor-pointer"
              >
                <ChevronLeft className="size-3.5" />
              </button>
            </div>
          </div>

          {uploadError && activeTab === 'media' && (
            <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-1.5 text-[11px] text-red-700 dark:text-red-300">
              {uploadError}
            </p>
          )}

          {availableFilters.length > 2 && (
            <div
              role="tablist"
              aria-label={t('tabs.media')}
              className="flex items-center gap-0.5 rounded-lg border border-amber-700/30 bg-zinc-100 p-0.5 dark:border-[#E6C27A]/25 dark:bg-zinc-900/80"
            >
              {availableFilters.map((filter) => {
                const active = activeFilter === filter.id;
                return (
                  <button
                    key={filter.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setMediaFilter(filter.id)}
                    className={`flex-1 rounded-md px-1.5 py-1 text-[10px] font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-pink-600 text-white shadow-2xs dark:bg-zinc-950/90 dark:text-pink-400 dark:ring-1 dark:ring-[#E6C27A]/35'
                        : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-zinc-100'
                    }`}
                  >
                    {filter.label}
                  </button>
                );
              })}
            </div>
          )}

          <div className="space-y-2">
            {items.map((item) => {
              const isAdded = addedLabels.has(item.title);
              return (
                <div
                  key={item.id}
                  onContextMenu={(event) => {
                    event.preventDefault();
                    const x = Math.max(8, Math.min(window.innerWidth - 220, event.clientX));
                    const y = Math.max(8, Math.min(window.innerHeight - 160, event.clientY));
                    setMediaMenu({ item, x, y });
                  }}
                  className="flex items-center justify-between gap-2 rounded-xl border border-amber-700/30 bg-white shadow-2xs dark:border-[#E6C27A]/30 dark:bg-zinc-950/75 p-2.5 transition-colors hover:border-amber-700/55 dark:hover:border-[#F2D08A]/55 dark:shadow-[0_0_14px_-8px_rgba(230,194,122,0.18)]"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-foreground truncate">{item.title}</p>
                    <p className="text-[10px] text-muted-foreground truncate">{item.meta}</p>
                  </div>
                  {isAdded ? (
                    <button
                      type="button"
                      disabled
                      aria-label={t('added')}
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-[10px] font-medium text-emerald-700 dark:text-emerald-400 shrink-0 cursor-default"
                    >
                      <Check className="size-3" />
                      <span>{t('added')}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onAddAsset(item)}
                      aria-label={`${t('add')} ${item.title}`}
                      className="inline-flex size-7 items-center justify-center rounded-lg border border-border bg-muted/70 text-muted-foreground hover:bg-zinc-200 dark:hover:bg-zinc-700 hover:text-foreground transition-colors shrink-0 cursor-pointer"
                    >
                      <Plus className="size-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {mediaMenu && (
        <div
          ref={mediaMenuRef}
          role="menu"
          aria-label={mediaMenu.item.title}
          style={{ left: mediaMenu.x, top: mediaMenu.y }}
          className="fixed z-[120] min-w-48 rounded-xl border border-amber-700/35 bg-white/95 p-1 shadow-xl backdrop-blur-md dark:border-[#E6C27A]/35 dark:bg-zinc-950/95 dark:shadow-[0_8px_28px_-8px_rgba(0,0,0,0.7)]"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onAddAsset(mediaMenu.item);
              setMediaMenu(null);
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-zinc-900 hover:bg-pink-50 hover:text-pink-700 focus-visible:bg-pink-50 focus-visible:text-pink-700 focus-visible:outline-none dark:text-zinc-100 dark:hover:bg-white/10 dark:focus-visible:bg-white/10 cursor-pointer"
          >
            <Plus className="size-3.5 shrink-0" />
            <span>{t('addToTimeline')}</span>
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={mediaMenu.item.track !== 'video'}
            onClick={() => {
              onAddAsset(mediaMenu.item, 'video');
              setMediaMenu(null);
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-zinc-900 hover:bg-pink-50 hover:text-pink-700 focus-visible:bg-pink-50 focus-visible:text-pink-700 focus-visible:outline-none disabled:opacity-40 disabled:cursor-default dark:text-zinc-100 dark:hover:bg-white/10 dark:focus-visible:bg-white/10 cursor-pointer"
          >
            <Film className="size-3.5 shrink-0" />
            <span>{t('addToVideoTrack')}</span>
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={mediaMenu.item.track !== 'voice' && mediaMenu.item.track !== 'music'}
            onClick={() => {
              onAddAsset(mediaMenu.item, mediaMenu.item.track === 'music' ? 'music' : 'voice');
              setMediaMenu(null);
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-zinc-900 hover:bg-pink-50 hover:text-pink-700 focus-visible:bg-pink-50 focus-visible:text-pink-700 focus-visible:outline-none disabled:opacity-40 disabled:cursor-default dark:text-zinc-100 dark:hover:bg-white/10 dark:focus-visible:bg-white/10 cursor-pointer"
          >
            <Music className="size-3.5 shrink-0" />
            <span>{t('addToAudioTrack')}</span>
          </button>
        </div>
      )}
    </aside>
  );
}
