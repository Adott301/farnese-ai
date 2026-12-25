'use client';

import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useSession } from 'next-auth/react';
import { useTranslations } from 'next-intl';
import { ArrowLeft, ArrowRight, Check, Loader2, Link2, Mic2, Music2, Pause, Play, Search, Video, Upload, WandSparkles, RefreshCw } from 'lucide-react';
import { useVoiceOver } from '@/hooks/useVoiceOver';
import { useCredits } from '@/ui/CreditContext';
import { readApiErrorWithCreditCheck } from '@/lib/creditErrors';
import { handleUnauthorized401 } from '@/lib/handleUnauthorized';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';

interface MusicOption { id: string; name: string; title?: string; url: string; audioUrl?: string }
export interface VideoOption { id: number; url: string; thumbnail: string; duration: number; tags: string; }
export interface AIMagicInput {
  link: string; platform: string; voiceId: string; voiceName: string;
  musicId: string; musicName: string; musicUrl: string; script: string;
  audioBlob: Blob; audioDurationSec: number | null; selectedVideos: VideoOption[];
  renderedVideoBlob: Blob | null; renderWarning?: string;
  uploadedMediaUrl?: string;
}
interface AIMagicFormProps { onGenerateComplete: (input: AIMagicInput) => void }

const API_BASE = (process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:5167').replace(/\/$/, '');
const SAMPLE_YOUTUBE_URL = 'https://www.youtube.com/watch?v=vDgKtOoGljU';

function detectPlatformFromUrl(value: string): string | null {
  if (/(?:^|\/\/)(?:[\w-]+\.)*youtube\.com(?:[/:?#]|$)|(?:^|\/\/)(?:www\.)?youtu\.be(?:[/:?#]|$)/i.test(value)) return 'youtube';
  if (/(?:^|\/\/)(?:[\w-]+\.)*facebook\.com(?:[/:?#]|$)|(?:^|\/\/)fb\.watch(?:[/:?#]|$)/i.test(value)) return 'facebook';
  if (/(?:^|\/\/)(?:[\w-]+\.)*tiktok\.com(?:[/:?#]|$)/i.test(value)) return 'tiktok';
  if (/(?:^|\/\/)(?:[\w-]+\.)*instagram\.com(?:[/:?#]|$)/i.test(value)) return 'instagram';
  return null;
}

function getYouTubeEmbedUrl(value: string): string | null {
  try {
    const url = new URL(value);
    const host = url.hostname.replace(/^www\./, '').toLowerCase();
    const id = host === 'youtu.be'
      ? url.pathname.split('/').filter(Boolean)[0]
      : host === 'youtube.com' || host.endsWith('.youtube.com')
        ? url.searchParams.get('v') || (() => { const segments = url.pathname.split('/').filter(Boolean); return segments[segments.length - 1]; })()
        : null;
    return id && /^[\w-]{6,}$/.test(id) ? `https://www.youtube-nocookie.com/embed/${id}` : null;
  } catch { return null; }
}

function PlatformIcon({ platform, className = 'size-5' }: { platform: string; className?: string }) {
  if (platform === 'tiktok') return <Music2 className={className} />;
  if (platform === 'youtube') return <Video className={className} />;
  return <Link2 className={className} />;
}

export function AIMagicForm({ onGenerateComplete }: AIMagicFormProps) {
  const t = useTranslations('StudioEditor.aiMagic');
  const tSteps = useTranslations('StudioEditor.steps');
  const { data: session } = useSession();
  const token = session?.accessToken || (session as unknown as { token?: string } | null)?.token;
  const { refreshCredits, notifyInsufficientCredits } = useCredits();
  const { voices, isLoadingVoices, selectedVoiceId, setSelectedVoiceId, generateVoiceOver, isSynthesizing } = useVoiceOver();
  const [currentStep, setCurrentStep] = useState(1);
  const [completedSteps, setCompletedSteps] = useState<number[]>([]);
  const [sourceUrl, setSourceUrl] = useState('');
  const [uploadedMediaUrl, setUploadedMediaUrl] = useState('');
  const [uploadedFile, setUploadedFile] = useState<{ name: string; size: number; type: string } | null>(null);
  const [platform, setPlatform] = useState('youtube');
  const [lyricsText, setLyricsText] = useState('');
  const [selectedVideos, setSelectedVideos] = useState<VideoOption[]>([]);
  const [selectedMusic, setSelectedMusic] = useState<MusicOption | null>(null);
  const [musicOptions, setMusicOptions] = useState<MusicOption[]>([]);
  const [videoOptions, setVideoOptions] = useState<VideoOption[]>([]);
  const [videoQuery, setVideoQuery] = useState('');
  const [videoSearchTerm, setVideoSearchTerm] = useState('');
  const [videoSearchVersion, setVideoSearchVersion] = useState(0);
  const [isExtracting, setIsExtracting] = useState(false);
  const [isUploadingMedia, setIsUploadingMedia] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [isFileDragActive, setIsFileDragActive] = useState(false);
  const [isCleaning, setIsCleaning] = useState(false);
  const [isSearchingVideos, setIsSearchingVideos] = useState(false);
  const [isLoadingMusic, setIsLoadingMusic] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [stage, setStage] = useState('');
  const [error, setError] = useState('');
  const [playingPreview, setPlayingPreview] = useState<string | null>(null);
  const [voiceSearch, setVoiceSearch] = useState('');
  const previewRef = useRef<HTMLAudioElement | null>(null);
  const mediaFileInputRef = useRef<HTMLInputElement | null>(null);
  const urlInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    try {
      const prefill = sessionStorage.getItem('farnese_studio_prefill_script');
      if (prefill && prefill.trim()) {
        sessionStorage.removeItem('farnese_studio_prefill_script');
        setLyricsText(prefill.trim());
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const steps = [tSteps('source'), tSteps('voice'), tSteps('video'), tSteps('music')];
  const stepMeta: Record<number, { title: string; desc: string }> = {
    1: { title: t('step1Title'), desc: t('step1Desc') },
    2: { title: t('step2Title'), desc: t('step2Desc') },
    3: { title: t('step3Title'), desc: t('step3Desc') },
    4: { title: t('step4Title'), desc: t('step4Desc') },
  };

  const estimatedVoiceDurationSec = Math.max(20, Math.round(lyricsText.trim().split(/\s+/).filter(Boolean).length / 2.4));
  const totalSelectedVideoSec = selectedVideos.reduce((sum, video) => sum + video.duration, 0);
  const exceedsVoiceDuration = totalSelectedVideoSec > estimatedVoiceDurationSec;
  const transcriptWordCount = lyricsText.trim() ? lyricsText.trim().split(/\s+/).length : 0;
  const detectedPlatform = detectPlatformFromUrl(sourceUrl);
  const filteredVoices = voices.filter((voice) =>
    `${voice.name} ${voice.gender || ''} ${voice.description || ''}`.toLowerCase().includes(voiceSearch.trim().toLowerCase())
  );
  const youtubeEmbedUrl = sourceUrl ? getYouTubeEmbedUrl(sourceUrl) : null;
  const enabledStep = (step: number) => step === 1 || (step === 2 && Boolean(lyricsText.trim())) || (step === 3 && Boolean(lyricsText.trim() && selectedVoiceId)) || (step === 4 && Boolean(lyricsText.trim() && selectedVoiceId && completedSteps.includes(3)));

  useEffect(() => {
    if (currentStep !== 3 || !token) return;
    const query = videoSearchTerm.trim() || lyricsText.trim().split(/\s+/).slice(0, 3).join(' ') || 'nature';
    const controller = new AbortController();
    void (async () => {
      setIsSearchingVideos(true);
      try {
        const response = await fetch(`${API_BASE}/api/Video/search?query=${encodeURIComponent(query)}`, {
          signal: controller.signal, headers: { Authorization: `Bearer ${token}` },
        });
        if (handleUnauthorized401(response.status)) return;
        if (!response.ok) throw new Error(await readApiErrorWithCreditCheck(response, t('errors.searchVideoFail'), notifyInsufficientCredits));
        const videos = await response.json() as VideoOption[];
        if (Array.isArray(videos)) setVideoOptions(videos);
      } catch (err: unknown) {
        if (!(err instanceof Error && err.name === 'AbortError')) setError(err instanceof Error ? err.message : t('errors.searchVideoFail'));
      } finally {
        setIsSearchingVideos(false);
      }
    })();
    return () => controller.abort();
  }, [currentStep, token, lyricsText, videoSearchTerm, videoSearchVersion, notifyInsufficientCredits, t]);

  useEffect(() => {
    if (currentStep !== 4 || !token) return;
    const controller = new AbortController();
    void (async () => {
      setIsLoadingMusic(true);
      try {
        const response = await fetch(`${API_BASE}/api/Music/list`, { signal: controller.signal, headers: { Authorization: `Bearer ${token}` } });
        if (!response.ok) throw new Error(await readApiErrorWithCreditCheck(response, t('errors.loadMusicFail'), notifyInsufficientCredits));
        const tracks = await response.json() as MusicOption[];
        if (Array.isArray(tracks)) setMusicOptions(tracks);
      } catch (err: unknown) {
        if (!(err instanceof Error && err.name === 'AbortError')) setError(err instanceof Error ? err.message : t('errors.loadMusicFail'));
      } finally {
        setIsLoadingMusic(false);
      }
    })();
    return () => controller.abort();
  }, [currentStep, token, notifyInsufficientCredits, t]);

  const applySampleLink = () => {
    setError('');
    setSourceUrl(SAMPLE_YOUTUBE_URL);
    setUploadedMediaUrl('');
    setUploadedFile(null);
    setPlatform('youtube');
    setCompletedSteps((s) => s.filter((step) => step !== 1));
    setTimeout(() => urlInputRef.current?.focus(), 20);
  };

  const extractLyrics = async () => {
    if (!token || !sourceUrl.trim()) return;
    setIsExtracting(true); setError('');
    try {
      const response = await fetch(`${API_BASE}/api/LyricsExtraction/from-url`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ url: sourceUrl.trim() }),
      });
      if (handleUnauthorized401(response.status)) return;
      if (!response.ok) throw new Error(await readApiErrorWithCreditCheck(response, t('errors.extractUrlFail'), notifyInsufficientCredits));
      const data = await response.json() as { lyrics?: string; status?: string; platform?: string; sourceTitle?: string; video_title?: string };
      if (data.status === 'insufficient' || !data.lyrics?.trim()) throw new Error(t('errors.insufficientLyrics'));
      setUploadedMediaUrl('');
      setLyricsText(data.lyrics.trim());
      setPlatform(data.platform || platform);
      const sourceTitle = data.video_title || data.sourceTitle || '';
      setVideoQuery(sourceTitle);
      setVideoSearchTerm(sourceTitle);
      refreshCredits();
      setCompletedSteps((existing) => existing.includes(1) ? existing : [...existing, 1]);
    } catch (err) { setError(err instanceof Error ? err.message : t('errors.extractUrlFail')); }
    finally { setIsExtracting(false); }
  };

  const handleMediaFile = async (file?: File) => {
    if (!file || !token) return;
    const extension = file.name.split('.').pop()?.toLowerCase();
    if (!['mp4', 'mov', 'mp3', 'wav'].includes(extension || '')) {
      setError(t('errors.unsupportedFormat'));
      return;
    }
    setError('');
    setSourceUrl('');
    setPlatform('upload');
    setUploadedMediaUrl('');
    setUploadedFile({ name: file.name, size: file.size, type: file.type });
    setLyricsText('');
    setCompletedSteps((existing) => existing.filter((step) => step !== 1));
    setIsUploadingMedia(true);
    setUploadProgress(0);
    try {
      const uploadUrl = await new Promise<string>((resolve, reject) => {
        const form = new FormData();
        form.append('file', file);
        const xhr = new XMLHttpRequest();
        xhr.open('POST', `${API_BASE}/api/upload`);
        xhr.setRequestHeader('Authorization', `Bearer ${token}`);
        xhr.upload.onprogress = (event) => {
          if (event.lengthComputable) setUploadProgress(Math.round((event.loaded / event.total) * 85));
        };
        xhr.onerror = () => reject(new Error(t('errors.uploadConnectFail')));
        xhr.onload = () => {
          if (xhr.status < 200 || xhr.status >= 300) {
            let message = t('errors.uploadFailed');
            try { message = JSON.parse(xhr.responseText)?.message || message; } catch { /* keep fallback */ }
            reject(new Error(message));
            return;
          }
          try {
            const result = JSON.parse(xhr.responseText) as { url?: string };
            if (!result.url) throw new Error(t('errors.uploadNoUrl'));
            resolve(result.url);
          } catch (err) { reject(err instanceof Error ? err : new Error(t('errors.uploadInvalidResp'))); }
        };
        xhr.send(form);
      });
      setUploadedMediaUrl(uploadUrl);
      setUploadProgress(90);

      const form = new FormData();
      form.append('file', file);
      const response = await fetch(`${API_BASE}/api/LyricsExtraction/upload`, {
        method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form,
      });
      if (handleUnauthorized401(response.status)) return;
      if (!response.ok) throw new Error(await readApiErrorWithCreditCheck(response, t('errors.extractUploadFail'), notifyInsufficientCredits));
      const data = await response.json() as { lyrics?: string; status?: string; sourceTitle?: string; video_title?: string };
      if (data.status === 'insufficient' || !data.lyrics?.trim()) throw new Error(t('errors.noLyricsInFile'));
      setLyricsText(data.lyrics.trim());
      const title = data.video_title || data.sourceTitle || file.name;
      setVideoQuery(title);
      setVideoSearchTerm(title);
      setUploadProgress(100);
      refreshCredits();
      setCompletedSteps((existing) => existing.includes(1) ? existing : [...existing, 1]);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('errors.processUploadFail'));
    } finally {
      setIsUploadingMedia(false);
    }
  };

  const cleanTranscript = async () => {
    if (!token || !lyricsText.trim()) return;
    setIsCleaning(true); setError('');
    try {
      const response = await fetch(`${API_BASE}/api/LyricsExtraction/cleanup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ text: lyricsText }),
      });
      if (handleUnauthorized401(response.status)) return;
      if (!response.ok) throw new Error(await readApiErrorWithCreditCheck(response, t('errors.cleanupFail'), notifyInsufficientCredits));
      const data = await response.json() as { text?: string };
      if (!data.text?.trim()) throw new Error(t('errors.emptyCleanup'));
      setLyricsText(data.text.trim());
    } catch (err) {
      setError(err instanceof Error ? err.message : t('errors.cleanupFail'));
    } finally {
      setIsCleaning(false);
    }
  };

  const searchVideos = () => {
    setError('');
    setVideoSearchTerm(videoQuery.trim() || 'nature');
    setVideoOptions([]);
    setVideoSearchVersion((version) => version + 1);
  };

  const toggleVideo = (video: VideoOption) => {
    setSelectedVideos((current) => current.some((item) => item.id === video.id)
      ? current.filter((item) => item.id !== video.id)
      : [...current, video]);
  };

  const playPreview = (key: string, url: string) => {
    if (playingPreview === key) { previewRef.current?.pause(); setPlayingPreview(null); return; }
    if (!previewRef.current) previewRef.current = new Audio();
    previewRef.current.src = url; previewRef.current.currentTime = 0;
    void previewRef.current.play().then(() => setPlayingPreview(key)).catch(() => setError(t('errors.audioPreviewFail')));
    previewRef.current.onended = () => setPlayingPreview(null);
  };

  const handleGenerate = async () => {
    if (!token || !selectedVoiceId || isGenerating) return;
    setIsGenerating(true); setError('');
    try {
      setStage(t('stages.scripting'));
      const scriptResponse = await fetch(`${API_BASE}/api/RadioScript/generate`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ songLyrics: lyricsText, url: sourceUrl, platform, source_type: 'whisper', mood: 'Dreamy', length: 'Medium', duration: 'Medium', style: 'Indie Pop', language: 'Vietnamese', outputLanguage: 'Vietnamese' }),
      });
      if (handleUnauthorized401(scriptResponse.status)) return;
      if (!scriptResponse.ok) throw new Error(await readApiErrorWithCreditCheck(scriptResponse, t('errors.createScriptFail'), notifyInsufficientCredits));
      const generated = await scriptResponse.json() as { script?: string };
      const script = generated.script?.trim();
      if (!script) throw new Error(t('errors.emptyScript'));
      refreshCredits(); setStage(t('stages.voiceover'));
      const audio = await generateVoiceOver(script);
      if (!audio) throw new Error(t('errors.voiceFail'));
      let renderedVideoBlob: Blob | null = null;
      let renderWarning: string | undefined;
      if (selectedVideos.length) {
        setStage(t('stages.rendering'));
        try {
          const bytes = new Uint8Array(await audio.blob.arrayBuffer());
          let binary = '';
          for (let offset = 0; offset < bytes.length; offset += 0x8000) {
            binary += String.fromCharCode(...bytes.subarray(offset, Math.min(offset + 0x8000, bytes.length)));
          }
          const renderResponse = await fetch(`${API_BASE}/api/Video/render-timeline`, {
            method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify({
              videoUrls: selectedVideos.map((video) => video.url),
              voiceOverBase64: window.btoa(binary),
              musicPath: selectedMusic?.url || undefined,
              musicVolume: 0.25, enableSubtitles: true,
            }),
          });
          if (handleUnauthorized401(renderResponse.status)) return;
          if (!renderResponse.ok) throw new Error(await readApiErrorWithCreditCheck(renderResponse, t('errors.renderVideoFail'), notifyInsufficientCredits));
          renderedVideoBlob = await renderResponse.blob();
          refreshCredits();
        } catch (renderError) {
          renderWarning = renderError instanceof Error ? renderError.message : t('errors.renderFallbackWarning');
        }
      }
      const musicUrl = selectedMusic ? new URL(selectedMusic.audioUrl || selectedMusic.url, API_BASE).toString() : '';
      onGenerateComplete({
        link: sourceUrl.trim() || uploadedMediaUrl, platform: sourceUrl.trim() ? platform : 'upload', voiceId: selectedVoiceId,
        voiceName: voices.find((voice) => voice.voiceId === selectedVoiceId)?.name ?? selectedVoiceId,
        musicId: selectedMusic?.id ?? '', musicName: selectedMusic?.title ?? selectedMusic?.name ?? t('noBackgroundMusic'),
        musicUrl, script, audioBlob: audio.blob, audioDurationSec: audio.durationSeconds, selectedVideos,
        renderedVideoBlob, renderWarning, uploadedMediaUrl: uploadedMediaUrl || undefined,
      });
    } catch (err) { setError(err instanceof Error ? err.message : t('errors.createProjectFail')); }
    finally { setIsGenerating(false); }
  };

  const goBack = () => { setError(''); setCurrentStep((step) => Math.max(1, step - 1)); };
  const advance = () => {
    setError('');
    if ((currentStep === 1 && lyricsText.trim()) || (currentStep === 2 && selectedVoiceId) || currentStep === 3) {
      setCompletedSteps((existing) => existing.includes(currentStep) ? existing : [...existing, currentStep]);
    }
    setCurrentStep((step) => Math.min(4, step + 1));
  };

  if (isGenerating || isSynthesizing) return (
    <div className="flex-1 flex items-center justify-center p-6"><div className="w-full max-w-md rounded-2xl border border-border bg-card p-8 text-center">
      <Loader2 className="mx-auto mb-4 size-6 animate-spin text-pink-600" /><h2 className="font-medium">{t('buildingProject')}</h2><p className="mt-2 text-sm text-muted-foreground">{stage}</p>
    </div></div>
  );

  const checklistSteps = [
    { step: 1, label: steps[0], done: completedSteps.includes(1) || Boolean(lyricsText.trim()) },
    { step: 2, label: steps[1], done: completedSteps.includes(2) || Boolean(selectedVoiceId && currentStep > 2) },
    { step: 3, label: steps[2], done: completedSteps.includes(3) },
    { step: 4, label: steps[3], done: completedSteps.includes(4) },
  ];

  return (
    <div className="grid min-h-0 flex-1 grid-cols-1 grid-rows-[64px_minmax(240px,1fr)_minmax(280px,45vh)] overflow-hidden bg-background xl:grid-cols-[minmax(0,2fr)_minmax(360px,1fr)] xl:grid-rows-[64px_minmax(0,1fr)]">
      {/* Top 4-step Navigation */}
      <nav aria-label={t('stepCounter', { current: currentStep })} className="col-span-1 flex min-w-0 items-center border-b border-border bg-card px-4 sm:px-6 xl:col-span-2 xl:row-start-1">
        <Tabs value={String(currentStep)} onValueChange={(value) => { setError(''); setCurrentStep(Number(value)); }} className="h-full w-full">
          <TabsList className="flex h-full w-full justify-start gap-2 overflow-x-auto rounded-none border-0 bg-transparent p-0">
            {steps.map((label, index) => {
              const step = index + 1;
              const complete = completedSteps.includes(step);
              return (
                <TabsTrigger
                  key={label}
                  value={String(step)}
                  disabled={!enabledStep(step) || isGenerating || isExtracting || isUploadingMedia}
                  aria-label={`${t('stepAria', { step, label })} (${complete ? t('stepCompleted') : t('stepUnavailable')})`}
                  className="!relative !h-full !min-w-0 !flex-1 !gap-2 !rounded-none !border !border-transparent !px-2 sm:!px-4 !py-2 !text-sm !text-muted-foreground hover:!bg-muted/50 disabled:!cursor-not-allowed disabled:!opacity-40 data-[state=active]:!border-transparent data-[state=active]:!border-b-2 data-[state=active]:!border-b-pink-700 data-[state=active]:!bg-transparent data-[state=active]:!shadow-none data-[state=active]:!text-foreground"
                >
                  <span className={`flex size-6 shrink-0 items-center justify-center rounded-full text-xs tabular-nums ${complete ? 'bg-emerald-600 text-white' : currentStep === step ? 'bg-pink-700 text-white' : 'bg-muted text-muted-foreground'}`}>
                    {complete ? <Check className="size-3.5" /> : step}
                  </span>
                  <span className="truncate">{label}</span>
                </TabsTrigger>
              );
            })}
          </TabsList>
        </Tabs>
      </nav>

      {/* Center Canvas */}
      <main className="row-start-2 flex min-h-0 min-w-0 flex-col items-center justify-center overflow-y-auto border-b border-border bg-muted/15 p-4 sm:p-6 xl:col-start-1 xl:row-start-2 xl:border-b-0 xl:border-r xl:p-6">
        {currentStep === 1 ? (
          <div className="w-full max-w-4xl">
            {isExtracting || isUploadingMedia ? (
              <div className="flex aspect-video w-full flex-col items-center justify-center gap-6 overflow-hidden rounded-2xl border border-border bg-card p-8 text-center" aria-live="polite">
                <Loader2 className="size-8 animate-spin text-pink-600" />
                <div>
                  <h2 className="text-lg font-medium">{isUploadingMedia ? t('uploadingAndExtracting') : t('analyzingVideo')}</h2>
                  <p className="mt-2 text-sm text-muted-foreground">{t('transcriptRightHint')}</p>
                </div>
                {isUploadingMedia && (
                  <div className="w-full max-w-sm">
                    <div className="mb-2 flex justify-between text-xs tabular-nums text-muted-foreground">
                      <span>{t('uploadProgress')}</span>
                      <span>{uploadProgress}%</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-muted">
                      <div className="h-full rounded-full bg-pink-600" style={{ width: `${uploadProgress}%` }} />
                    </div>
                  </div>
                )}
              </div>
            ) : uploadedMediaUrl && uploadedFile ? (
              <div className="w-full space-y-3">
                {uploadedFile.type.startsWith('audio/') || /\.(mp3|wav)$/i.test(uploadedFile.name) ? (
                  <div className="flex aspect-video flex-col items-center justify-center gap-6 rounded-2xl border border-border bg-zinc-950 p-6 text-white">
                    <Music2 className="size-8 text-white/70" />
                    <audio controls src={uploadedMediaUrl} className="w-full max-w-xl" />
                  </div>
                ) : (
                  <video src={uploadedMediaUrl} controls className="aspect-video w-full rounded-2xl border border-border bg-black object-contain" />
                )}
              </div>
            ) : sourceUrl.trim() && lyricsText.trim() ? (
              <div className="w-full overflow-hidden rounded-2xl border border-border bg-black">
                {youtubeEmbedUrl ? (
                  <iframe title={videoQuery || t('extractedTitle')} src={youtubeEmbedUrl} className="aspect-video w-full" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowFullScreen />
                ) : (
                  <div className="flex aspect-video flex-col items-center justify-center gap-4 bg-zinc-950 p-8 text-center text-white">
                    <PlatformIcon platform={detectedPlatform || platform} className="size-5 text-white/70" />
                    <div>
                      <h2 className="text-lg font-medium">{videoQuery || t('extractedTitle')}</h2>
                      <p className="mt-2 max-w-lg truncate text-sm text-white/60">{sourceUrl}</p>
                    </div>
                    <span className="border-t border-white/10 pt-3 text-xs text-white/70">{t('transcriptReady')}</span>
                  </div>
                )}
              </div>
            ) : uploadedFile ? (
              <div className="flex aspect-video w-full flex-col items-center justify-center gap-4 rounded-2xl border border-border bg-card p-6 text-center">
                <Video className="size-8 text-muted-foreground" />
                <h2 className="max-w-full truncate text-lg font-medium">{uploadedFile.name}</h2>
                <p className="text-sm tabular-nums text-muted-foreground">{t('fileSelectedSize')} · {(uploadedFile.size / (1024 * 1024)).toFixed(1)} MB</p>
                <Button type="button" variant="outline" onClick={() => mediaFileInputRef.current?.click()}>
                  <Upload className="size-4" /> {t('chooseAnotherFile')}
                </Button>
              </div>
            ) : sourceUrl.trim() ? (
              <div className="flex aspect-video w-full flex-col items-center justify-center gap-4 rounded-2xl border border-border bg-zinc-950 p-8 text-center text-white">
                <PlatformIcon platform={detectedPlatform || platform} className="size-5 text-white/70" />
                <h2 className="max-w-full truncate text-lg font-medium">{t('linkReadyTitle')}</h2>
                <p className="max-w-full truncate text-sm text-white/60">{sourceUrl}</p>
                <p className="text-sm text-white/75">{t('linkReadyHint')}</p>
              </div>
            ) : (
              <div
                className={`flex aspect-video w-full flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-8 text-center transition-colors ${isFileDragActive ? 'border-pink-700 bg-pink-600/5' : 'border-border/80 bg-card/70 hover:border-pink-700/50 hover:bg-muted/40'}`}
                onDragEnter={(event) => { event.preventDefault(); setIsFileDragActive(true); }}
                onDragOver={(event) => event.preventDefault()}
                onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setIsFileDragActive(false); }}
                onDrop={(event) => { event.preventDefault(); setIsFileDragActive(false); if (!isUploadingMedia) void handleMediaFile(event.dataTransfer.files[0]); }}
              >
                <input ref={mediaFileInputRef} type="file" accept=".mp4,.mov,.mp3,.wav,video/mp4,video/quicktime,audio/mpeg,audio/wav" className="sr-only" onChange={(event) => { void handleMediaFile(event.target.files?.[0]); event.target.value = ''; }} />
                <Upload className="mb-4 size-8 text-muted-foreground" />
                <h2 className="text-lg font-medium sm:text-xl">{t('dropzoneTitle')}</h2>
                <p className="mt-1.5 text-sm text-muted-foreground">{t('dropzoneFormats')}</p>
                <p className="mt-1 text-xs text-muted-foreground/90">{t('supportedPlatformsHint')}</p>

                <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                  <Button type="button" variant="outline" onClick={() => mediaFileInputRef.current?.click()}>
                    <Upload className="size-4" /> {t('chooseFile')}
                  </Button>
                  <Button type="button" variant="ghost" onClick={applySampleLink} className="text-xs text-pink-600 dark:text-pink-400 hover:bg-pink-500/10">
                    <Link2 className="size-3.5" /> {t('useSampleLink')}
                  </Button>
                </div>
                <p className="mt-3 text-[11px] text-muted-foreground">{t('sampleLinkNote')}</p>
              </div>
            )}
          </div>
        ) : (
          <div className="w-full max-w-4xl space-y-4">
            <div className="relative mx-auto aspect-video w-full overflow-hidden rounded-2xl border border-border bg-black">
              {selectedVideos[0]?.url ? (
                <video key={selectedVideos[0].url} src={selectedVideos[0].url} controls className="size-full object-contain" />
              ) : (
                <div className="flex size-full flex-col items-center justify-center gap-4 bg-zinc-950 text-white">
                  <Video className="size-8 text-white/70" />
                  <span className="text-sm text-white/70">{t('previewSelectedHint')}</span>
                </div>
              )}
            </div>
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>{steps[currentStep - 1]} · Farnese</span>
              <span className="tabular-nums">
                {selectedVideos.length ? t('selectedVideosCount', { count: selectedVideos.length }) : t('previewRatioLabel')}
              </span>
            </div>
            {selectedVideos.length > 0 && (
              <div className="flex gap-2 overflow-x-auto rounded-xl border border-border bg-card p-2">
                {selectedVideos.map((video) => (
                  <div key={video.id} className="flex min-w-28 items-center gap-2 rounded-lg bg-muted/60 p-2 text-xs">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={video.thumbnail} alt="" className="size-10 rounded object-cover" />
                    <span className="max-w-28 truncate">{video.tags || 'B-roll'}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Right Panel (Compact & Deduped Header + Synced 4-Step Checklist) */}
      <aside className="row-start-3 flex min-h-0 flex-col overflow-hidden bg-card xl:col-start-2 xl:row-start-2">
        <div className="shrink-0 border-b border-border p-4 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-foreground">{stepMeta[currentStep].title}</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">{stepMeta[currentStep].desc}</p>
            </div>
            <span className="shrink-0 rounded-md bg-muted px-2 py-1 text-[11px] font-medium tabular-nums text-muted-foreground">
              {t('stepCounter', { current: currentStep })}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-1.5 pt-1">
            {checklistSteps.map((item) => (
              <div key={item.step} className="flex items-center gap-1.5 text-xs">
                <span className={`flex size-4 shrink-0 items-center justify-center rounded-full text-[10px] ${item.done ? 'bg-emerald-600 text-white' : currentStep === item.step ? 'bg-pink-700 text-white' : 'border border-border text-muted-foreground'}`}>
                  {item.done ? <Check className="size-2.5" /> : item.step}
                </span>
                <span className={`truncate ${item.done || currentStep === item.step ? 'text-foreground font-medium' : 'text-muted-foreground'}`}>
                  {item.label}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={currentStep} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }} className="min-h-64">
              {currentStep === 1 && (
                <div className="space-y-4">
                  <Card className="!shadow-none border-border/70 bg-muted/20">
                    <CardHeader className="pb-3">
                      <CardTitle className="!font-medium !tracking-normal text-sm">{t('sourceLinkTitle')}</CardTitle>
                      <CardDescription className="text-xs text-muted-foreground">{t('sourceLinkDesc')}</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      <label htmlFor="source-url" className="text-xs font-medium text-muted-foreground">{t('urlLabel')}</label>
                      {uploadedFile && (
                        <div className="flex items-center gap-3 rounded-xl border border-border bg-muted/50 p-3">
                          <Video className="size-4 shrink-0 text-muted-foreground" />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium">{uploadedFile.name}</p>
                            <p className="text-xs tabular-nums text-muted-foreground">
                              {(uploadedFile.size / (1024 * 1024)).toFixed(1)} MB
                            </p>
                          </div>
                          {uploadedMediaUrl && <Check className="size-4 shrink-0 text-emerald-600" />}
                        </div>
                      )}
                      <div className="relative">
                        <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted-foreground" aria-hidden="true">
                          <PlatformIcon platform={detectedPlatform || platform} className="size-4" />
                        </span>
                        <Input
                          ref={urlInputRef}
                          id="source-url"
                          type="url"
                          value={sourceUrl}
                          disabled={isExtracting || isUploadingMedia}
                          onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); void extractLyrics(); } }}
                          onChange={(event) => {
                            const nextUrl = event.target.value;
                            setSourceUrl(nextUrl);
                            setUploadedMediaUrl('');
                            setUploadedFile(null);
                            const inferredPlatform = detectPlatformFromUrl(nextUrl);
                            if (inferredPlatform) setPlatform(inferredPlatform);
                            setCompletedSteps((existing) => existing.filter((step) => step !== 1));
                          }}
                          placeholder={t('urlPlaceholder')}
                          className="h-10 rounded-xl pl-10"
                        />
                      </div>
                      <Button type="button" variant="outline" className="w-full" onClick={extractLyrics} disabled={!sourceUrl.trim() || isExtracting || isUploadingMedia}>
                        {isExtracting ? <Loader2 className="size-4 animate-spin" /> : <Link2 className="size-4" />}
                        {isExtracting ? t('extractingBtn') : t('extractBtn')}
                      </Button>
                    </CardContent>
                  </Card>

                  {(lyricsText.trim() || isExtracting) && (
                    <Card className="!shadow-none border-border/70 bg-muted/20">
                      <CardHeader className="flex-row items-center justify-between gap-2 pb-3">
                        <CardTitle className="!font-medium !tracking-normal text-sm">{t('extractedResultTitle')}</CardTitle>
                        {lyricsText.trim() && (
                          <TooltipProvider>
                            <div className="flex items-center gap-1">
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <Button type="button" variant="ghost" size="icon" aria-label={t('cleanAi')} onClick={cleanTranscript} disabled={isCleaning} className="!size-8 rounded-lg">
                                    {isCleaning ? <Loader2 className="size-4 animate-spin" /> : <WandSparkles className="size-4" />}
                                  </Button>
                                </TooltipTrigger>
                                <TooltipContent>{t('cleanAi')}</TooltipContent>
                              </Tooltip>
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <Button type="button" variant="ghost" size="icon" aria-label={t('reExtract')} onClick={extractLyrics} disabled={!sourceUrl.trim() || isExtracting} className="!size-8 rounded-lg">
                                    <RefreshCw className="size-4" />
                                  </Button>
                                </TooltipTrigger>
                                <TooltipContent>{t('reExtract')}</TooltipContent>
                              </Tooltip>
                            </div>
                          </TooltipProvider>
                        )}
                      </CardHeader>
                      <CardContent>
                        {lyricsText.trim() ? (
                          <>
                            <Textarea
                              id="source-transcript"
                              value={lyricsText}
                              onChange={(event) => {
                                const nextText = event.target.value;
                                setLyricsText(nextText);
                                if (!nextText.trim()) setCompletedSteps((existing) => existing.filter((step) => step !== 1));
                              }}
                              placeholder={t('transcriptPlaceholder')}
                              className="h-56 min-h-44 resize-y overflow-y-auto rounded-xl bg-background/80 leading-6"
                            />
                            <div className="mt-2 text-right text-xs tabular-nums text-muted-foreground">
                              {t('wordCount', { count: transcriptWordCount.toLocaleString() })}
                            </div>
                          </>
                        ) : (
                          <div className="flex min-h-24 items-center justify-center gap-2 text-sm text-muted-foreground">
                            <Loader2 className="size-4 animate-spin text-pink-600" />
                            {t('extractingText')}
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  )}
                </div>
              )}

              {currentStep === 2 && (
                <div className="space-y-4">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input value={voiceSearch} onChange={(event) => setVoiceSearch(event.target.value)} placeholder={t('voiceSearchPlaceholder')} aria-label={t('voiceSearchAria')} className="pl-9" />
                  </div>
                  <div className="max-h-[min(52vh,440px)] space-y-2 overflow-y-auto pr-1">
                    {isLoadingVoices ? (
                      <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
                        <Loader2 className="size-4 animate-spin" />
                        {t('loadingVoices')}
                      </div>
                    ) : filteredVoices.map((voice) => {
                      const selected = selectedVoiceId === voice.voiceId;
                      const isPlaying = playingPreview === voice.voiceId;
                      return (
                        <Card key={voice.voiceId} className={`!shadow-none transition-colors ${selected ? 'border-pink-700/50 bg-pink-600/5' : 'border-border hover:border-border/80 hover:bg-muted/30'}`}>
                          <CardContent className="flex items-center gap-3 p-3">
                            <button type="button" onClick={() => setSelectedVoiceId(voice.voiceId)} aria-pressed={selected} className="min-w-0 flex-1 text-left">
                              <span className="flex items-center gap-2">
                                <span className="truncate text-sm font-medium">{voice.name}</span>
                                {selected && <Check className="size-3.5 shrink-0 text-pink-700 dark:text-pink-300" />}
                              </span>
                              <span className="mt-1 block text-xs text-muted-foreground">
                                {voice.gender || t('voiceFallbackRole')}{voice.description ? ` · ${voice.description}` : ''}
                              </span>
                            </button>
                            {voice.previewUrl && (
                              <Button type="button" variant="ghost" size="icon" aria-label={isPlaying ? `${t('pauseVoice')} ${voice.name}` : `${t('previewVoice')} ${voice.name}`} title={isPlaying ? t('pauseVoice') : t('previewVoice')} onClick={() => playPreview(voice.voiceId, voice.previewUrl!)} className="size-9 shrink-0 rounded-full text-muted-foreground hover:text-foreground">
                                {isPlaying ? <Pause className="size-4" /> : <Play className="size-4" />}
                              </Button>
                            )}
                          </CardContent>
                        </Card>
                      );
                    })}
                    {!isLoadingVoices && !filteredVoices.length && (
                      <p className="rounded-lg border border-dashed border-border px-3 py-6 text-center text-sm text-muted-foreground">
                        {voices.length ? t('noMatchingVoice') : t('noAvailableVoice')}
                      </p>
                    )}
                  </div>
                </div>
              )}

              {currentStep === 3 && (
                <div className="space-y-4">
                  <div className="flex items-center justify-end text-xs tabular-nums text-muted-foreground">
                    {t('videoDurationRatio', { selected: totalSelectedVideoSec, estimated: estimatedVoiceDurationSec })}
                  </div>
                  <div className="flex gap-2">
                    <input value={videoQuery} onChange={(event) => setVideoQuery(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); searchVideos(); } }} placeholder={t('videoQueryPlaceholder')} className="min-w-0 flex-1 rounded-lg border border-border bg-background px-3 py-2 text-sm" />
                    <button type="button" onClick={searchVideos} aria-label={t('searchVideoAria')} className="rounded-lg border border-border px-3 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
                      <Search className="size-4" />
                    </button>
                  </div>
                  {exceedsVoiceDuration && <p role="alert" className="rounded-lg bg-amber-500/10 p-2 text-xs text-amber-700 dark:text-amber-300">{t('exceedsVoiceWarning')}</p>}
                  {isSearchingVideos ? (
                    <Loader2 className="mx-auto size-6 animate-spin text-pink-600" />
                  ) : (
                    <div className="grid max-h-60 grid-cols-2 gap-3 overflow-y-auto sm:grid-cols-3">
                      {videoOptions.map((video) => {
                        const selected = selectedVideos.some((item) => item.id === video.id);
                        return (
                          <button key={video.id} type="button" onClick={() => toggleVideo(video)} className={`relative overflow-hidden rounded-xl border text-left transition-colors ${selected ? 'border-pink-700/40 bg-pink-600/5' : 'border-border hover:bg-muted/50'}`}>
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={video.thumbnail} alt={video.tags || 'Video B-roll'} className="h-24 w-full object-cover" />
                            <span className="block truncate px-2 py-2 text-xs tabular-nums">{video.tags || 'B-roll'} · {video.duration}s</span>
                            {selected && <span className="absolute right-2 top-2 rounded-md bg-pink-700 p-1 text-white"><Check className="size-3" /></span>}
                          </button>
                        );
                      })}
                      {!videoOptions.length && !isSearchingVideos && <p className="col-span-full text-sm text-muted-foreground">{t('noVideosFound')}</p>}
                    </div>
                  )}
                </div>
              )}

              {currentStep === 4 && (
                <div className="space-y-4">
                  <div className="max-h-72 space-y-2 overflow-y-auto">
                    <button type="button" onClick={() => setSelectedMusic(null)} className={`flex w-full items-center justify-between rounded-xl border p-3 text-left text-sm transition-colors ${!selectedMusic ? 'border-pink-700/40 bg-pink-600/5' : 'border-border hover:bg-muted/50'}`}>
                      <span>{t('noBackgroundMusic')}</span>
                      {!selectedMusic && <Check className="size-4 text-pink-700 dark:text-pink-300" />}
                    </button>
                    {musicOptions.map((music) => {
                      const active = selectedMusic?.id === music.id;
                      return (
                        <div key={music.id} className={`flex items-center gap-3 rounded-xl border p-3 ${active ? 'border-pink-700/40 bg-pink-600/5' : 'border-border'}`}>
                          <button type="button" onClick={() => setSelectedMusic(music)} className="min-w-0 flex-1 truncate text-left text-sm">{music.title || music.name}</button>
                          <button type="button" onClick={() => playPreview(music.id, new URL(music.audioUrl || music.url, API_BASE).toString())} aria-label={t('previewMusicAria')} className="rounded-lg p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
                            <Play className="size-4" />
                          </button>
                          {active && <Check className="size-4 text-pink-700 dark:text-pink-300" />}
                        </div>
                      );
                    })}
                    {isLoadingMusic && <Loader2 className="mx-auto size-6 animate-spin text-pink-600" />}
                  </div>
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </div>

        {error && <p role="alert" className="mx-4 mt-2 rounded-xl border border-red-600/20 bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300">{error}</p>}
        <footer className="relative z-10 flex shrink-0 items-center justify-between gap-2 border-t border-border bg-card px-4 py-3.5">
          <Button type="button" variant="outline" onClick={goBack} disabled={currentStep === 1 || isExtracting || isUploadingMedia} className="transition-colors">
            <ArrowLeft className="size-4" /> {t('back')}
          </Button>
          {currentStep < 4 ? (
            <Button
              type="button"
              size="lg"
              disabled={(currentStep === 1 && !lyricsText.trim()) || (currentStep === 2 && !selectedVoiceId) || isSearchingVideos || isExtracting || isUploadingMedia}
              onClick={advance}
              className="min-w-36 bg-pink-700 text-white shadow-none transition-colors hover:bg-pink-800 disabled:opacity-45"
            >
              {t('continue')} <ArrowRight className="size-4" />
            </Button>
          ) : (
            <Button type="button" size="lg" disabled={isLoadingMusic || !selectedVoiceId} onClick={handleGenerate} className="min-w-36 bg-pink-700 text-white shadow-none transition-colors hover:bg-pink-800 disabled:opacity-45">
              <Video className="size-4" /> {t('generateVideo')}
            </Button>
          )}
        </footer>
        <span className="sr-only"><Video /><Mic2 /><Music2 /></span>
      </aside>
    </div>
  );
}
