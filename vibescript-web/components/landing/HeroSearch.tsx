'use client';

import React, { useState, useRef, useEffect } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter, useParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useTheme } from 'next-themes';
import { AnimatePresence, motion } from 'framer-motion';
import { getEasternSeason, SEASONAL_THEMES, type Season } from '@/lib/season';
import { SeasonalParticles } from './SeasonalParticles';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import {
  Mic,
  FileText,
  Music,
  Video,
  Bot,
  Image as ImageIcon,
  Box,
  Wand2,
  Paperclip,
  ArrowRight,
  X,
} from 'lucide-react';

export type HeroSearchMode =
  | 'podcast'
  | 'script'
  | 'audio'
  | 'video'
  | 'agent'
  | 'image'
  | '3d'
  | 'upscaler';

export interface HeroSearchSubmitData {
  mode: HeroSearchMode;
  prompt: string;
  fileName?: string;
  fileContent?: string;
}

interface AttachedFileState {
  name: string;
  content: string;
  size: number;
}

export interface HeroSearchProps {
  className?: string;
  backgroundImage?: string;
  title?: string;
  subtitle?: string;
  defaultMode?: HeroSearchMode;
  showPreview?: boolean;
  onSubmit?: (data: HeroSearchSubmitData) => void;
}

interface ActionModeConfig {
  id: HeroSearchMode;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  placeholder: string;
  isEnabled: boolean;
  tabTarget?: 'radio' | 'text';
  tooltip?: string;
}

export const HeroSearch: React.FC<HeroSearchProps> = ({
  className = '',
  backgroundImage = '/images/studio-bg.jpg',
  title,
  subtitle,
  defaultMode = 'podcast',
  showPreview = true,
  onSubmit,
}) => {
  const router = useRouter();
  const params = useParams();
  const locale = (params?.locale as string) || 'vi';

  // Đa ngôn ngữ (i18n) an toàn
  let tLanding: ((key: string) => string) | null = null;
  try {
    tLanding = useTranslations('Landing');
  } catch {
    // Fallback nếu render ngoài ngữ cảnh NextIntl
  }

  // Danh sách các Action Modes hỗ trợ đa ngôn ngữ
  const actionModes: ActionModeConfig[] = [
    // ── 1. Các tính năng đã hoạt động (Enabled) ──
    {
      id: 'podcast',
      label: tLanding ? tLanding('heroSearch.modes.podcast.label') : 'Podcast',
      icon: Mic,
      placeholder: tLanding
        ? tLanding('heroSearch.modes.podcast.placeholder')
        : 'Ask Farnese',
      isEnabled: true,
      tabTarget: 'radio',
    },
    {
      id: 'script',
      label: tLanding ? tLanding('heroSearch.modes.script.label') : 'Kịch bản',
      icon: FileText,
      placeholder: tLanding
        ? tLanding('heroSearch.modes.script.placeholder')
        : 'Nhập ý tưởng hoặc lời bài hát để viết kịch bản phát thanh chi tiết...',
      isEnabled: true,
      tabTarget: 'text',
    },
    {
      id: 'audio',
      label: tLanding ? tLanding('heroSearch.modes.audio.label') : 'Âm thanh',
      icon: Music,
      placeholder: tLanding
        ? tLanding('heroSearch.modes.audio.placeholder')
        : 'Mô tả giai điệu, phong cách âm nhạc hoặc tạo hiệu ứng âm thanh AI...',
      isEnabled: true,
      tabTarget: 'radio',
    },
    {
      id: 'video',
      label: tLanding ? tLanding('heroSearch.modes.video.label') : 'Video',
      icon: Video,
      placeholder: tLanding
        ? tLanding('heroSearch.modes.video.placeholder')
        : 'Nhập kịch bản để tạo Video Podcast kèm phụ đề tự động...',
      isEnabled: true,
      tabTarget: 'radio',
    },

    // ── 2. Các tính năng sắp ra mắt (Disabled / Coming Soon) ──
    {
      id: 'agent',
      label: tLanding ? tLanding('heroSearch.modes.agent.label') : 'Agent',
      icon: Bot,
      placeholder: tLanding
        ? tLanding('heroSearch.modes.agent.placeholder')
        : 'AI Agent tự động hóa chuỗi sản xuất podcast đa nền tảng...',
      isEnabled: false,
      tooltip: tLanding
        ? tLanding('heroSearch.modes.agent.tooltip')
        : 'AI Agent tự động hóa - Sắp ra mắt',
    },
    {
      id: 'image',
      label: tLanding ? tLanding('heroSearch.modes.image.label') : 'Image',
      icon: ImageIcon,
      placeholder: tLanding
        ? tLanding('heroSearch.modes.image.placeholder')
        : 'Tạo ảnh bìa podcast nghệ thuật bằng AI...',
      isEnabled: false,
      tooltip: tLanding
        ? tLanding('heroSearch.modes.image.tooltip')
        : 'Tạo ảnh bìa Podcast - Sắp ra mắt',
    },
    {
      id: '3d',
      label: tLanding ? tLanding('heroSearch.modes.3d.label') : '3D',
      icon: Box,
      placeholder: tLanding
        ? tLanding('heroSearch.modes.3d.placeholder')
        : 'Âm thanh không gian 3D Spatial Audio đa chiều...',
      isEnabled: false,
      tooltip: tLanding
        ? tLanding('heroSearch.modes.3d.tooltip')
        : 'Không gian âm thanh 3D - Sắp ra mắt',
    },
    {
      id: 'upscaler',
      label: tLanding ? tLanding('heroSearch.modes.upscaler.label') : 'Upscaler',
      icon: Wand2,
      placeholder: tLanding
        ? tLanding('heroSearch.modes.upscaler.placeholder')
        : 'Nâng cấp chất lượng âm thanh HD Studio 320kbps...',
      isEnabled: false,
      tooltip: tLanding
        ? tLanding('heroSearch.modes.upscaler.tooltip')
        : 'Nâng cấp âm thanh HD - Sắp ra mắt',
    },
  ];

  // Tiêu đề rút gọn theo yêu cầu
  const resolvedTitle = title ?? (tLanding ? tLanding('heroSearch.title') : 'Audio Podcast AI');
  const generateText = tLanding ? tLanding('heroSearch.generate') : 'Tạo';
  const attachTooltip = tLanding ? tLanding('heroSearch.attachFile') : 'Đính kèm file lời bài hát / text';
  const comingSoonText = tLanding ? tLanding('heroSearch.comingSoon') : 'Soon';
  const emptyPromptTooltipText = tLanding
    ? tLanding('heroSearch.emptyPromptTooltip')
    : 'Vui lòng nhập câu lệnh';
  const comingSoonTooltipText = tLanding
    ? tLanding('heroSearch.comingSoonTooltip')
    : 'Tính năng đang phát triển';
  const defaultDevNotice = tLanding ? tLanding('heroSearch.featureInDev') : 'Tính năng đang được phát triển - Sắp ra mắt!';
  const directToStudioText = tLanding
    ? tLanding('heroSearch.directToStudio')
    : 'Hoặc đi thẳng vào Studio làm việc →';

  // Theo dõi theme để chỉ render duy nhất 1 ảnh (Light hoặc Dark)
  const { theme, resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const isDark = mounted ? (resolvedTheme === 'dark' || theme === 'dark') : true;
  const currentHeroImageSrc = isDark
    ? '/landing/hero-image-dark.jpeg'
    : '/landing/hero-image-light.jpeg';

  const [activeMode, setActiveMode] = useState<HeroSearchMode>(defaultMode);
  const [inputValue, setInputValue] = useState('');
  const [attachedFile, setAttachedFile] = useState<AttachedFileState | null>(null);
  const [disabledNotice, setDisabledNotice] = useState<string | null>(null);
  const [season, setSeason] = useState<Season>('winter');
  const [isEffectEnabled, setIsEffectEnabled] = useState(true);
  const [isFocused, setIsFocused] = useState(false);

  const chatContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        chatContainerRef.current &&
        !chatContainerRef.current.contains(e.target as Node) &&
        !inputValue.trim() &&
        !attachedFile
      ) {
        setIsFocused(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [inputValue, attachedFile]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSeason(getEasternSeason());
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  const seasonalTheme = SEASONAL_THEMES[season];
  const seasonalEffectLabel = (() => {
    const map: Record<Season, { hideKey: string; showKey: string; hideFallback: string; showFallback: string }> = {
      winter: { hideKey: 'heroSearch.seasonalEffects.hideSnow', showKey: 'heroSearch.seasonalEffects.showSnow', hideFallback: 'Hide snow', showFallback: 'Show snow' },
      autumn: { hideKey: 'heroSearch.seasonalEffects.hideLeaves', showKey: 'heroSearch.seasonalEffects.showLeaves', hideFallback: 'Hide leaves', showFallback: 'Show leaves' },
      spring: { hideKey: 'heroSearch.seasonalEffects.hidePetals', showKey: 'heroSearch.seasonalEffects.showPetals', hideFallback: 'Hide petals', showFallback: 'Show petals' },
      summer: { hideKey: 'heroSearch.seasonalEffects.hideSun', showKey: 'heroSearch.seasonalEffects.showSun', hideFallback: 'Hide sun', showFallback: 'Show sun' },
    };
    const cfg = map[season];
    if (tLanding) {
      return tLanding(isEffectEnabled ? cfg.hideKey : cfg.showKey);
    }
    return isEffectEnabled ? cfg.hideFallback : cfg.showFallback;
  })();

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Tìm placeholder tương ứng với activeMode hiện tại
  const currentConfig = actionModes.find((m) => m.id === activeMode) || actionModes[0];

  // Logic tự động giãn chiều cao (Auto-resize) theo nội dung, tối đa 200px
  useEffect(() => {
    const textarea = textareaRef.current;
    if (textarea) {
      textarea.style.height = 'auto';
      const nextHeight = Math.min(textarea.scrollHeight, 200);
      textarea.style.height = `${Math.max(nextHeight, 44)}px`;
    }
  }, [inputValue]);

  // Xử lý submit: chuyển hướng sang trang Full-page Chat Workspace (/chat?prompt=...)
  const handleSubmit = (e?: React.SyntheticEvent) => {
    e?.preventDefault();
    e?.stopPropagation();
    const trimmed = inputValue.trim();
    if (!trimmed && !attachedFile) return;

    const currentFile = attachedFile;
    setAttachedFile(null);

    if (onSubmit) {
      onSubmit({
        mode: activeMode,
        prompt: trimmed,
        fileName: currentFile?.name,
        fileContent: currentFile?.content,
      });
      return;
    }

    const combinedPrompt = currentFile
      ? trimmed
        ? `${trimmed}\n\n[Tệp đính kèm: ${currentFile.name}]\n${currentFile.content}`
        : `[Tệp đính kèm: ${currentFile.name}]\n${currentFile.content}`
      : trimmed;

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('farnese:page-transition-start'));
    }
    router.push(`/${locale}/chat?prompt=${encodeURIComponent(combinedPrompt)}`);
  };

  // Bấm Enter (không kèm Shift) để gửi
  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  // Đính kèm file text/lyrics dạng Chip thu gọn (không đổ vào ô nhập)
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      if (typeof content === 'string') {
        setAttachedFile({
          name: file.name,
          content,
          size: file.size,
        });
        if (textareaRef.current) {
          textareaRef.current.focus();
        }
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  // Click vào action mode
  const handleModeClick = (mode: ActionModeConfig) => {
    if (!mode.isEnabled) {
      setDisabledNotice(mode.tooltip || defaultDevNotice);
      setTimeout(() => setDisabledNotice(null), 2500);
      return;
    }
    setActiveMode(mode.id);
    setDisabledNotice(null);
    if (textareaRef.current) {
      textareaRef.current.focus();
    }
  };

  const isButtonDisabled = !inputValue.trim() && !attachedFile;

  return (
    <section
      id="hero-search"
      className={`relative w-full min-h-[calc(100dvh-2.75rem)] flex flex-col items-center justify-start px-4 sm:px-6 lg:px-8 pt-8 sm:pt-10 pb-6 sm:pb-8 overflow-hidden bg-zinc-50 dark:bg-black text-zinc-900 dark:text-white transition-colors duration-300 ${className}`}
    >
      {/* ── 1. BACKGROUND (LIGHT: STUDIO SÁNG | DARK: PHÒNG THU NEON) ── */}
      <div
        className="absolute inset-0 z-0 pointer-events-none"
        style={{
          maskImage: 'linear-gradient(to bottom, black 0%, black 84%, transparent 100%)',
          WebkitMaskImage: 'linear-gradient(to bottom, black 0%, black 84%, transparent 100%)',
        }}
      >
        {/* Light Mode Studio Background */}
        <Image
          src="/landing/lightmodestudio.jpg"
          alt="Light Studio Background"
          fill
          priority
          sizes="(max-width: 1023px) 100vw, calc(100vw - 7rem)"
          className="object-cover object-center absolute inset-0 z-0 dark:hidden"
        />
        {/* Dark Mode Studio Background */}
        <Image
          src={backgroundImage}
          alt="Dark Studio Background"
          fill
          priority
          sizes="(max-width: 1023px) 100vw, calc(100vw - 7rem)"
          className="object-cover object-center absolute inset-0 z-0 hidden dark:block"
        />
        {/* Lớp phủ Gradient giúp ảnh nền mờ ảo, sang trọng và đảm bảo độ tương phản cho chữ */}
        <div className="absolute inset-0 bg-gradient-to-b from-white/40 via-white/10 to-black/10 dark:from-black/55 dark:via-black/30 dark:to-black/40 pointer-events-none" />
      </div>

      {/* ── NỘI DUNG CHÍNH (FOREGROUND) ── */}
      <div className="relative z-10 w-full max-w-4xl mx-auto flex flex-col items-center text-center">
        {/* Tiêu đề chính */}
        {resolvedTitle && (
          <h1
            className="text-3xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-zinc-950 dark:text-white mb-5 sm:mb-6 drop-shadow-[0_1px_3px_rgba(255,255,255,0.65)] dark:drop-shadow-[0_1px_3px_rgba(0,0,0,0.55)] font-serif"
            style={{ fontFamily: '"Playfair Display", var(--font-playfair), Georgia, serif', letterSpacing: '-0.02em' }}
          >
            {resolvedTitle}
          </h1>
        )}

        {/* ── 2. THANH SEARCH (CORE COMPONENT - EXPAND ON FOCUS + SEASONAL PARTICLES) ── */}
        <TooltipProvider>
        <div
          ref={chatContainerRef}
          onClick={() => setIsFocused(true)}
          onFocusCapture={() => setIsFocused(true)}
          className="relative group w-full pt-3"
        >
          {/* Hover Toggle Button (floating cleanly above the chat box) */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setIsEffectEnabled((prev) => !prev);
            }}
            className="absolute -top-10 right-2 z-20 opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity duration-300 bg-white dark:bg-zinc-800 shadow-md border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-300 px-3 py-1 rounded-full cursor-pointer hover:bg-zinc-50 dark:hover:bg-zinc-700"
          >
            {seasonalEffectLabel}
          </button>

          <div
            data-season={season}
            className={`relative w-full p-[2px] rounded-2xl overflow-hidden transition-shadow duration-500 shadow-[0_20px_50px_-12px_rgba(0,0,0,0.15)] ${seasonalTheme.glowClass}`}
          >
            {/* Layer 1: Animated Seasonal Gradient Border */}
            <div
              aria-hidden="true"
              className={`absolute inset-0 bg-gradient-to-r ${seasonalTheme.gradientClass} animate-seasonal-gradient z-0 opacity-90 dark:opacity-100`}
            />

          {/* Layer 2: Inner Input Surface (Masks center of border, hosts particles + input + expanded modes) */}
          <div className="relative z-10 rounded-[14px] bg-white/95 dark:bg-zinc-950/95 backdrop-blur-md transition-colors duration-300 overflow-hidden p-2 sm:p-3">
            {/* Layer 2a: Physics Box Seasonal Particles */}
            <SeasonalParticles season={season} isEnabled={isEffectEnabled} />

            {/* Compact Attached File Chip */}
            {attachedFile && (
              <div className="relative z-10 flex items-center pb-2 px-1">
                <div className="inline-flex items-center gap-2 max-w-[260px] rounded-lg bg-pink-500/10 border border-pink-500/25 px-2.5 py-1 text-xs font-medium text-zinc-800 dark:text-zinc-100">
                  <FileText className="size-3.5 text-pink-500 shrink-0" />
                  <span className="truncate">{attachedFile.name}</span>
                  <span className="text-[10px] text-zinc-500 dark:text-zinc-400 shrink-0">
                    ({Math.max(1, Math.round(attachedFile.size / 1024))} KB)
                  </span>
                  <button
                    type="button"
                    onClick={() => setAttachedFile(null)}
                    aria-label="Remove attached file"
                    className="rounded-full p-0.5 text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white hover:bg-pink-500/20 transition cursor-pointer shrink-0"
                  >
                    <X className="size-3" />
                  </button>
                </div>
              </div>
            )}

            {/* Layer 2b: Input Controls */}
            <div className="relative z-10 flex items-center gap-2 sm:gap-3">
              {/* Nút Upload đính kèm file */}
              <input
                type="file"
                ref={fileInputRef}
                onChange={handleFileUpload}
                accept=".txt,.lrc,.md,.doc,.docx"
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                aria-label={attachTooltip}
                className="flex items-center justify-center size-10 rounded-xl text-zinc-500 dark:text-gray-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/10 active:scale-95 transition-all duration-150 shrink-0 cursor-pointer"
              >
                <Paperclip className="size-5" />
              </button>

              {/* Ô Textarea tự động giãn nở (Auto-resize) */}
              <textarea
                ref={textareaRef}
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                onKeyDown={handleKeyDown}
                onFocus={() => setIsFocused(true)}
                placeholder={currentConfig.placeholder}
                rows={1}
                className="flex-1 bg-transparent resize-none outline-none text-zinc-900 dark:text-white placeholder:text-zinc-400 dark:placeholder:text-gray-400 text-sm sm:text-base leading-relaxed py-2 px-1 min-h-[44px] max-h-[200px] overflow-y-auto scrollbar-thin scrollbar-thumb-zinc-300 dark:scrollbar-thumb-white/20"
              />

              {/* Nút "Tạo" (Generate) kèm Tooltip khi trống */}
              {isButtonDisabled ? (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span tabIndex={0} className="inline-flex shrink-0">
                      <button
                        type="button"
                        disabled
                        aria-label={generateText}
                        className="flex items-center gap-1.5 sm:gap-2 px-4 sm:px-5 py-2.5 rounded-xl font-semibold text-sm transition-all duration-200 opacity-50 cursor-default bg-pink-600/60 text-white/80"
                      >
                        <span>{generateText}</span>
                        <ArrowRight className="size-4" />
                      </button>
                    </span>
                  </TooltipTrigger>
                  <TooltipContent>{emptyPromptTooltipText}</TooltipContent>
                </Tooltip>
              ) : (
                <button
                  type="button"
                  onClick={handleSubmit}
                  aria-label={generateText}
                  className="flex items-center gap-1.5 sm:gap-2 px-4 sm:px-5 py-2.5 rounded-xl font-semibold text-sm transition-all duration-200 shrink-0 bg-pink-600 hover:bg-pink-500 text-white shadow-lg shadow-pink-600/30 active:scale-95 cursor-pointer"
                >
                  <span>{generateText}</span>
                  <ArrowRight className="size-4" />
                </button>
              )}
            </div>

            {/* ── Expand on Focus: Mode Selector Pills ── */}
            <AnimatePresence initial={false}>
              {isFocused && (
                <motion.div
                  initial={{ opacity: 0, height: 0, y: -6 }}
                  animate={{ opacity: 1, height: 'auto', y: 0 }}
                  exit={{ opacity: 0, height: 0, y: -6 }}
                  transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                  className="relative z-10 overflow-hidden"
                >
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-4">
                    {actionModes.map((mode) => {
                      const Icon = mode.icon;
                      const isActive = activeMode === mode.id && mode.isEnabled;

                      if (!mode.isEnabled) {
                        return (
                          <Tooltip key={mode.id}>
                            <TooltipTrigger asChild>
                              <span tabIndex={0} className="hidden sm:inline-flex">
                                <button
                                  type="button"
                                  disabled
                                  aria-label={comingSoonTooltipText}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-zinc-200/70 dark:border-white/5 text-zinc-400 dark:text-gray-500 bg-zinc-100/70 dark:bg-black/25 opacity-65 dark:opacity-50 text-xs font-medium cursor-default"
                                >
                                  <span className="flex items-center justify-center size-4 text-zinc-400 dark:text-gray-600">
                                    <Icon className="size-3.5" />
                                  </span>
                                  <span>{mode.label}</span>
                                  <span className="text-[9px] uppercase font-semibold px-1.5 py-0.5 rounded-full bg-zinc-200/80 dark:bg-white/10 text-zinc-600 dark:text-gray-400 border border-zinc-300/60 dark:border-white/10">
                                    {comingSoonText}
                                  </span>
                                </button>
                              </span>
                            </TooltipTrigger>
                            <TooltipContent side="bottom">{comingSoonTooltipText}</TooltipContent>
                          </Tooltip>
                        );
                      }

                      return (
                        <button
                          key={mode.id}
                          type="button"
                          onClick={() => handleModeClick(mode)}
                          aria-label={`Chọn chế độ ${mode.label}`}
                          className={`group relative inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-medium transition-all duration-200 cursor-pointer active:scale-95 ${
                            isActive
                              ? 'border-pink-500 text-pink-700 dark:text-white bg-pink-500/10 dark:bg-pink-600/20 shadow-sm ring-1 ring-pink-500/35'
                              : 'border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-gray-300 bg-white/85 dark:bg-black/40 hover:bg-zinc-100 dark:hover:bg-white/10 hover:text-zinc-950 dark:hover:text-white'
                          }`}
                        >
                          <span
                            className={`flex items-center justify-center size-4 transition-colors ${
                              isActive
                                ? 'text-pink-600 dark:text-pink-400'
                                : 'text-zinc-500 dark:text-gray-400 group-hover:text-zinc-900 dark:group-hover:text-white'
                            }`}
                          >
                            <Icon className="size-3.5" />
                          </span>
                          <span>{mode.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
          </div>
        </div>
        </TooltipProvider>

        {/* ── NÚT VÀO STUDIO TRỰC TIẾP (DIRECT TO STUDIO) ── */}
        <div className="mt-4 flex items-center justify-center">
          <Link
            href={`/${locale}/generator/radio`}
            className="group inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs sm:text-sm font-medium text-zinc-700 dark:text-gray-300 hover:text-zinc-950 dark:hover:text-white bg-white/90 dark:bg-white/[0.06] hover:bg-zinc-100 dark:hover:bg-white/[0.14] border border-zinc-200 dark:border-white/10 hover:border-zinc-300 dark:hover:border-white/25 backdrop-blur-sm transition-all duration-200 cursor-pointer active:scale-95 shadow-xs"
          >
            <span>{directToStudioText}</span>
          </Link>
        </div>

        {/* Thông báo tính năng chưa khả dụng nếu người dùng bấm vào các mục disabled */}
        {disabledNotice && (
          <div className="mt-3 px-3.5 py-1.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-xs font-medium animate-in fade-in duration-200">
            {disabledNotice}
          </div>
        )}
      </div>

      {/* ── 4. DASHBOARD PREVIEW (MOCKUP RETINA STUDIO DISPLAY) ── */}
      {showPreview && (
        <div className="relative z-10 w-full max-w-6xl mx-auto mt-7 sm:mt-8 px-1 sm:px-4 pb-1">
          {/* Ambient Glow phía sau Dashboard Preview */}
          <div
            className="absolute -top-8 left-1/2 -translate-x-1/2 w-[90%] h-48 sm:h-72 rounded-full pointer-events-none"
            style={{
              background:
                'radial-gradient(ellipse at center, rgba(219,39,119,0.22) 0%, rgba(124,58,237,0.14) 45%, transparent 70%)',
              filter: 'blur(75px)',
            }}
          />

          {/* Khung Retina Studio Display với viền sáng & bóng đổ tách biệt nổi bật */}
          <div
            className="relative rounded-[22px] sm:rounded-[32px] p-[3px] sm:p-[5px] transition-all duration-300 shadow-2xl border border-zinc-200/90 dark:border-white/20 ring-1 ring-black/5 dark:ring-white/10"
            style={{
              background: isDark
                ? 'linear-gradient(145deg, rgba(255,255,255,0.20) 0%, rgba(255,255,255,0.06) 50%, rgba(255,255,255,0.16) 100%)'
                : 'linear-gradient(145deg, rgba(255,255,255,0.95) 0%, rgba(244,244,245,0.65) 50%, rgba(255,255,255,0.90) 100%)',
              boxShadow: isDark
                ? '0 28px 90px -15px rgba(0,0,0,0.65), 0 0 0 1px rgba(255,255,255,0.15)'
                : '0 24px 70px -15px rgba(15,23,42,0.14), 0 0 0 1px rgba(0,0,0,0.05)',
            }}
          >
            {/* Vành màn hình bên trong */}
            <div
              className="relative rounded-[19px] sm:rounded-[28px] bg-card/90 dark:bg-[#121214] p-1.5 sm:p-2.5 overflow-hidden backdrop-blur-md border border-white/15 dark:border-white/10"
              style={{
                boxShadow: isDark
                  ? 'inset 0 1px 0 rgba(255,255,255,0.12)'
                  : 'inset 0 1px 2px rgba(0,0,0,0.06)',
              }}
            >
              {/* Render DUY NHẤT 1 ảnh Dashboard tương ứng với Theme (Dark hoặc Light) */}
              <Image
                key={isDark ? 'dashboard-preview-dark' : 'dashboard-preview-light'}
                src={currentHeroImageSrc}
                width={1250}
                height={isDark ? 863 : 859}
                alt={isDark ? 'FARNESE.AI Studio Dark Preview' : 'FARNESE.AI Studio Light Preview'}
                priority
                sizes="(max-width: 768px) 100vw, (max-width: 1400px) calc(95vw - 7rem), 1250px"
                className="w-full h-auto rounded-[15px] sm:rounded-[22px] object-cover block transition-opacity duration-300 select-none pointer-events-none"
                style={{ width: '100%', height: 'auto', display: 'block' }}
              />
            </div>
          </div>
        </div>
      )}
    </section>
  );
};

export default HeroSearch;
