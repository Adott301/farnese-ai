'use client';

import React, { useState, useRef, useEffect } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter, useParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useTheme } from 'next-themes';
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
  Sparkles,
} from 'lucide-react';
import { ChatModal } from '@/components/chat/ChatModal';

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
  const defaultDevNotice = tLanding ? tLanding('heroSearch.featureInDev') : 'Tính năng đang được phát triển - Sắp ra mắt!';
  const directToStudioText = tLanding
    ? tLanding('heroSearch.directToStudio')
    : 'Hoặc đi thẳng vào Studio làm việc →';
  const quickToolsLabel = tLanding
    ? tLanding('heroSearch.quickToolsLabel')
    : 'Truy cập nhanh';
  const extractLyricsText = tLanding
    ? tLanding('heroSearch.quickTools.extractLyrics')
    : 'Extract Lyrics';
  const voiceOverText = tLanding
    ? tLanding('heroSearch.quickTools.voiceOver')
    : 'Voice-Over AI';
  const videoText = tLanding
    ? tLanding('heroSearch.quickTools.video')
    : 'Video Podcast';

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
  const [disabledNotice, setDisabledNotice] = useState<string | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatInitialPrompt, setChatInitialPrompt] = useState<string | null>(null);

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

  // Xử lý submit
  const handleSubmit = () => {
    const trimmed = inputValue.trim();
    if (!trimmed) return;

    // In ra console theo đúng yêu cầu: { mode, prompt }
    console.log({ mode: activeMode, prompt: trimmed });

    // Lưu vào sessionStorage để đảm bảo không bị mất
    if (typeof window !== 'undefined') {
      sessionStorage.setItem('farnese_pending_prompt', trimmed);
    }

    if (onSubmit) {
      onSubmit({ mode: activeMode, prompt: trimmed });
    } else {
      setChatInitialPrompt(trimmed);
      setChatOpen(true);
      setInputValue('');
    }
  };

  // Bấm Enter (không kèm Shift) để gửi
  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  // Đính kèm file text/lyrics
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      if (content) {
        setInputValue(content);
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

  const isButtonDisabled = !inputValue.trim();

  return (
    <section
      id="hero-search"
      className={`relative w-full min-h-[70vh] sm:min-h-[78vh] flex flex-col items-center justify-center px-4 sm:px-6 lg:px-8 py-12 sm:py-20 overflow-hidden ${className}`}
    >
      {/* ── 1. BACKGROUND (NỀN ẢNH PHÒNG THU VỚI MẶT NẠ MỜ DẦN VÀO NỀN) ── */}
      <div
        className="absolute inset-0 z-0 pointer-events-none"
        style={{
          maskImage: 'linear-gradient(to bottom, black 0%, black 65%, transparent 100%)',
          WebkitMaskImage: 'linear-gradient(to bottom, black 0%, black 65%, transparent 100%)',
        }}
      >
        <Image
          src={backgroundImage}
          alt="Studio Background"
          fill
          priority
          sizes="100vw"
          className="object-cover object-center"
        />
        {/* Lớp Overlay tối giúp giữ độ sâu và làm nổi bật nội dung Hero */}
        <div className="absolute inset-0 bg-gradient-to-b from-black/85 via-black/60 to-black/80 pointer-events-none" />
      </div>

      {/* ── NỘI DUNG CHÍNH (FOREGROUND) ── */}
      <div className="relative z-10 w-full max-w-4xl mx-auto flex flex-col items-center text-center">
        {/* Tiêu đề chính */}
        {resolvedTitle && (
          <h1
            className="text-3xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-white mb-6 sm:mb-8 drop-shadow-md font-serif"
            style={{ fontFamily: '"Playfair Display", var(--font-playfair), Georgia, serif', letterSpacing: '-0.02em' }}
          >
            {resolvedTitle}
          </h1>
        )}

        {/* ── 2. THANH SEARCH (CORE COMPONENT) ── */}
        <div className="w-full rounded-2xl border border-white/20 shadow-2xl bg-black/50 backdrop-blur-md transition-all duration-300 focus-within:border-pink-500/70 focus-within:ring-2 focus-within:ring-pink-500/20 p-2 sm:p-3">
          <div className="flex items-center gap-2 sm:gap-3">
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
              className="flex items-center justify-center size-10 rounded-xl text-gray-400 hover:text-white hover:bg-white/10 active:scale-95 transition-all duration-150 shrink-0 cursor-pointer"
            >
              <Paperclip className="size-5" />
            </button>

            {/* Ô Textarea tự động giãn nở (Auto-resize) */}
            <textarea
              ref={textareaRef}
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={currentConfig.placeholder}
              rows={1}
              className="flex-1 bg-transparent resize-none outline-none text-white placeholder:text-gray-400 text-sm sm:text-base leading-relaxed py-2 px-1 min-h-[44px] max-h-[200px] overflow-y-auto scrollbar-thin scrollbar-thumb-white/20"
            />

            {/* Nút "Tạo" (Generate) màu hồng nổi bật */}
            <button
              type="button"
              onClick={handleSubmit}
              disabled={isButtonDisabled}
              aria-label={generateText}
              className={`flex items-center gap-1.5 sm:gap-2 px-4 sm:px-5 py-2.5 rounded-xl font-semibold text-sm transition-all duration-200 shrink-0 ${
                isButtonDisabled
                  ? 'opacity-50 cursor-not-allowed bg-pink-600/60 text-white/70'
                  : 'bg-pink-600 hover:bg-pink-500 text-white shadow-lg shadow-pink-600/30 active:scale-95 cursor-pointer'
              }`}
            >
              <span>{generateText}</span>
              <ArrowRight className="size-4" />
            </button>
          </div>
        </div>

        {/* ── NÚT VÀO STUDIO TRỰC TIẾP (DIRECT TO STUDIO) ── */}
        <div className="mt-3.5 flex items-center justify-center">
          <Link
            href={`/${locale}/generator/radio`}
            className="group inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs sm:text-sm font-medium text-gray-300 hover:text-white bg-white/[0.06] hover:bg-white/[0.14] border border-white/10 hover:border-white/25 backdrop-blur-sm transition-all duration-200 cursor-pointer active:scale-95 shadow-sm"
          >
            <span>{directToStudioText}</span>
          </Link>
        </div>

        {/* Thông báo tính năng chưa khả dụng nếu người dùng bấm vào các mục disabled */}
        {disabledNotice && (
          <div className="mt-3 px-3.5 py-1.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs font-medium animate-in fade-in duration-200">
            {disabledNotice}
          </div>
        )}

        {/* ── 3. CÁC NÚT QUICK ACTIONS (ICON TRÒN DƯỚI THANH SEARCH) ── */}
        <div className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-3 mt-5 sm:mt-6 w-full max-w-3xl mx-auto px-2">
          {actionModes.map((mode) => {
            const Icon = mode.icon;
            const isActive = activeMode === mode.id && mode.isEnabled;

            return (
              <button
                key={mode.id}
                type="button"
                onClick={() => handleModeClick(mode)}
                disabled={!mode.isEnabled}
                aria-label={mode.isEnabled ? `Chọn chế độ ${mode.label}` : mode.tooltip}
                className={`group relative items-center gap-2 px-3.5 sm:px-4 py-2 rounded-full border text-xs sm:text-sm font-medium transition-all duration-200 ${
                  !mode.isEnabled ? 'hidden sm:inline-flex' : 'inline-flex'
                } ${
                  mode.isEnabled
                    ? isActive
                      ? 'border-pink-500 text-white bg-pink-600/20 shadow-md shadow-pink-500/20 ring-1 ring-pink-500/40 cursor-pointer active:scale-95'
                      : 'border-white/10 text-gray-300 bg-black/40 hover:bg-white/10 hover:border-white/25 hover:text-white cursor-pointer active:scale-95'
                    : 'border-white/5 text-gray-500 bg-black/25 opacity-50 cursor-not-allowed'
                }`}
              >
                <span
                  className={`flex items-center justify-center size-5 sm:size-6 rounded-full transition-colors ${
                    isActive
                      ? 'text-pink-400'
                      : mode.isEnabled
                      ? 'text-gray-400 group-hover:text-white'
                      : 'text-gray-600'
                  }`}
                >
                  <Icon className="size-3.5 sm:size-4" />
                </span>
                <span>{mode.label}</span>

                {/* Nhãn "Soon" cho các tính năng chưa khả dụng (Agent, Image, 3D, Upscaler) */}
                {!mode.isEnabled && (
                  <span className="text-[10px] uppercase font-semibold px-1.5 py-0.5 rounded-full bg-white/10 text-gray-400 border border-white/10 ml-0.5">
                    {comingSoonText}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* ── CÁC LIÊN KẾT NHANH TRỰC TIẾP ĐẾN TÍNH NĂNG (QUICK LINKS) ── */}
        <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-2.5 mt-4 sm:mt-5 text-xs text-gray-400">
          <span className="text-gray-400 font-medium hidden sm:inline-flex items-center gap-1 mr-1">
            <Sparkles className="size-3.5 text-pink-400" />
            {quickToolsLabel}:
          </span>
          <Link
            href={`/${locale}/generator/radio?tab=radio`}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium text-gray-300 hover:text-white bg-black/40 hover:bg-white/10 border border-white/10 hover:border-white/25 transition-all duration-150 active:scale-95 cursor-pointer"
            aria-label="Mở công cụ trích xuất lời bài hát / audio / video"
          >
            <FileText className="size-3.5 text-blue-400" />
            <span>{extractLyricsText}</span>
          </Link>
          <span className="text-gray-600 hidden sm:inline">•</span>
          <Link
            href={`/${locale}/generator/radio?tab=radio&section=voiceover`}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium text-gray-300 hover:text-white bg-black/40 hover:bg-white/10 border border-white/10 hover:border-white/25 transition-all duration-150 active:scale-95 cursor-pointer"
            aria-label="Mở phòng thu Voice-Over giọng đọc AI"
          >
            <Mic className="size-3.5 text-pink-400" />
            <span>{voiceOverText}</span>
          </Link>
          <span className="text-gray-600 hidden sm:inline">•</span>
          <Link
            href={`/${locale}/generator/radio?tab=radio&section=video`}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium text-gray-300 hover:text-white bg-black/40 hover:bg-white/10 border border-white/10 hover:border-white/25 transition-all duration-150 active:scale-95 cursor-pointer"
            aria-label="Mở công cụ ghép nhạc và dựng Video Podcast"
          >
            <Video className="size-3.5 text-purple-400" />
            <span>{videoText}</span>
          </Link>
        </div>
      </div>

      {/* ── 4. DASHBOARD PREVIEW (MOCKUP RETINA STUDIO DISPLAY) ── */}
      {showPreview && (
        <div className="relative z-10 w-full max-w-6xl xl:max-w-7xl mx-auto mt-12 sm:mt-16 px-2 sm:px-4">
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
            className="relative rounded-[22px] sm:rounded-[32px] p-[3px] sm:p-[5px] transition-all duration-300 shadow-2xl border border-white/20 ring-1 ring-white/10"
            style={{
              background: isDark
                ? 'linear-gradient(145deg, rgba(255,255,255,0.20) 0%, rgba(255,255,255,0.06) 50%, rgba(255,255,255,0.16) 100%)'
                : 'linear-gradient(145deg, rgba(255,255,255,0.85) 0%, rgba(240,240,245,0.35) 50%, rgba(255,255,255,0.75) 100%)',
              boxShadow:
                '0 28px 90px -15px rgba(0,0,0,0.65), 0 0 0 1px rgba(255,255,255,0.15)',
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
                src={isDark ? '/landing/hero-image-dark.jpeg' : '/landing/hero-image-light.jpeg'}
                width={1400}
                height={820}
                alt={isDark ? 'FARNESE.AI Studio Dark Preview' : 'FARNESE.AI Studio Light Preview'}
                priority
                sizes="(max-width: 768px) 100vw, (max-width: 1400px) 95vw, 1400px"
                className="w-full h-auto rounded-[15px] sm:rounded-[22px] object-cover block transition-opacity duration-300 select-none pointer-events-none"
                style={{ width: '100%', height: 'auto', display: 'block' }}
              />
            </div>
          </div>
        </div>
      )}

      <ChatModal
        isOpen={chatOpen}
        onClose={() => setChatOpen(false)}
        initialPrompt={chatInitialPrompt}
        onInitialPromptConsumed={() => setChatInitialPrompt(null)}
      />
    </section>
  );
};

export default HeroSearch;
