'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useParams, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import {
  Menu,
  X,
  LogIn,
  LogOut,
  ChevronRight,
  ChevronDown,
  Search,
  User,
  FileText,
  Mic,
  Video,
  Sparkles,
  Zap,
  Headphones,
  ShieldCheck,
  Radio,
  Library,
  Wand2,
  Crown,
  Layers,
  HelpCircle,
  FileCheck,
  Mail,
  MessageSquare,
  ArrowRight,
} from 'lucide-react';
import { ThemeToggle } from '@/ui/ThemeToggle';
import { useAuth } from '@/hooks/useAuth';
import { getNextOnboardingRoute } from '@/lib/onboardingRedirect';

export interface SubMenuItem {
  label: string;
  description: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
}

export interface NavMenuItem {
  id: string;
  title: string;
  href: string;
  align?: 'left' | 'center' | 'right';
  subItems?: SubMenuItem[];
}

export const Navbar = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);
  const [activeDropdown, setActiveDropdown] = useState<string | null>(null);
  const [expandedMobileMenu, setExpandedMobileMenu] = useState<string | null>(null);

  const closeTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const { user, isAuthenticated, logout } = useAuth();
  const params = useParams();
  const router = useRouter();
  const locale = (params?.locale as string) || 'vi';
  const isVi = locale === 'vi';
  const isDe = locale === 'de';
  const isFr = locale === 'fr';

  // Hiệu ứng cuộn
  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 15);
    };
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // Tự động đóng Mobile Menu khi mở rộng lên desktop (> 833px)
  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth > 833) {
        setIsOpen(false);
        setExpandedMobileMenu(null);
      }
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Đa ngôn ngữ (i18n) an toàn
  let tLanding: ((key: string) => string) | null = null;
  try {
    tLanding = useTranslations('Landing');
  } catch {
    // Fallback nếu render ngoài ngữ cảnh NextIntl
  }

  // Danh sách cấu hình Menu đa cấp Dropdown
  const menuItems: NavMenuItem[] = [
    {
      id: 'features',
      title: tLanding ? tLanding('nav.features') : isVi ? 'Tính năng' : isDe ? 'Funktionen' : isFr ? 'Fonctionnalités' : 'Features',
      href: '/#features',
      align: 'left',
      subItems: [
        {
          label: 'Extract Lyrics',
          description: isVi
            ? 'Tách lời ca & hợp âm từ YouTube, file âm thanh'
            : isDe
            ? 'Songtext & Akkorde aus YouTube und Audiodateien extrahieren'
            : isFr
            ? 'Extraire les paroles et accords depuis YouTube ou audio'
            : 'Extract lyrics & chords from audio and YouTube',
          href: '/#feature-lyrics',
          icon: FileText,
        },
        {
          label: 'Voice-Over AI',
          description: isVi
            ? 'Lồng tiếng truyền cảm với hơn 50+ giọng đọc Studio'
            : isDe
            ? 'Ausdrucksstarke KI-Stimmen mit 50+ Studio-Sprechern'
            : isFr
            ? 'Voix off IA naturelle et expressive de qualité studio'
            : 'Emotion-rich natural AI voiceovers with 50+ voices',
          href: '/#feature-voiceover',
          icon: Mic,
        },
        {
          label: 'Video Podcast',
          description: isVi
            ? 'Tạo video ngắn kèm phụ đề tự động đa nền tảng'
            : isDe
            ? 'Synchronisierte Untertitel & Hintergrundvideos für Social Media'
            : isFr
            ? 'Vidéo d\'arrière-plan et sous-titres synchronisés pour réseaux sociaux'
            : 'Auto-sync subtitles & stock video for social media',
          href: '/#feature-video',
          icon: Video,
        },
        {
          label: isVi ? 'Tất cả tính năng' : isDe ? 'Alle Funktionen' : isFr ? 'Toutes les fonctionnalités' : 'All Features',
          description: isVi
            ? 'Khám phá công nghệ cốt lõi của FARNESE.AI'
            : isDe
            ? 'Entdecke alle innovativen KI-Podcast-Funktionen'
            : isFr
            ? 'Découvrez toute la suite d\'outils podcast IA de FARNESE.AI'
            : 'Explore all cutting-edge AI podcast features',
          href: '/#features',
          icon: Sparkles,
        },
      ],
    },
    {
      id: 'benefits',
      title: tLanding ? tLanding('nav.benefits') : isVi ? 'Lợi ích' : isDe ? 'Vorteile' : isFr ? 'Avantages' : 'Benefits',
      href: '/#benefits',
      align: 'left',
      subItems: [
        {
          label: isVi ? 'Sáng tạo siêu tốc' : isDe ? 'Blitzschneller Workflow' : isFr ? 'Flux de travail ultra-rapide' : 'Superfast Workflow',
          description: isVi
            ? 'Tiết kiệm 90% thời gian biên tập kịch bản phát thanh'
            : isDe
            ? 'Spart 90% der Zeit für Skripterstellung und Vertonung'
            : isFr
            ? 'Économisez 90 % du temps de rédaction et de voix off'
            : 'Cut 90% of script and voice production time',
          href: '/#benefits',
          icon: Zap,
        },
        {
          label: isVi ? 'Âm thanh chuẩn Studio' : isDe ? 'Studio-Klangqualität' : isFr ? 'Qualité sonore Studio' : 'Studio Sound Quality',
          description: isVi
            ? 'Hòa âm multi-track 320kbps với kho nhạc bản quyền'
            : isDe
            ? 'Kristallklarer 320kbps Mehrspur-Mix mit lizenzierter Musik'
            : isFr
            ? 'Mixage multi-pistes 320 kbps avec musique sous licence'
            : 'Pristine 320kbps multi-track mix with stock audio',
          href: '/generator/radio?tab=radio&section=voiceover',
          icon: Headphones,
        },
        {
          label: isVi ? 'Bản quyền thương mại' : isDe ? 'Kommerzielle Rechte' : isFr ? 'Droits commerciaux' : 'Commercial Rights',
          description: isVi
            ? 'Toàn quyền phân phối trên Spotify, Apple Podcasts, YouTube'
            : isDe
            ? 'Volle Lizenz zur Monetarisierung auf Spotify & YouTube'
            : isFr
            ? 'Licence complète de monétisation sur Spotify, YouTube et TikTok'
            : 'Full license to monetize across Spotify & YouTube',
          href: '/#pricing',
          icon: ShieldCheck,
        },
      ],
    },
    {
      id: 'services',
      title: tLanding ? tLanding('nav.services') : isVi ? 'Dịch vụ' : isDe ? 'Leistungen' : isFr ? 'Services' : 'Services',
      href: '/#services',
      align: 'center',
      subItems: [
        {
          label: 'Podcast Studio',
          description: isVi
            ? 'Không gian sáng tạo kịch bản & podcast hoàn chỉnh'
            : isDe
            ? 'Kompletter KI-Podcast-Studio-Arbeitsbereich'
            : isFr
            ? 'Espace de travail tout-en-un pour la création de podcasts IA'
            : 'All-in-one AI Podcast Studio workspace',
          href: '/generator/radio',
          icon: Radio,
        },
        {
          label: isVi ? 'Tùy biến kịch bản AI' : isDe ? 'KI-Skript-Generator' : isFr ? 'Générateur de scripts IA' : 'AI Script Generator',
          description: isVi
            ? 'Viết kịch bản radio theo phong cách và cảm xúc riêng'
            : isDe
            ? 'Sendebereite Skripte für jedes Thema und jede Stimmung'
            : isFr
            ? 'Rédigez des scripts radio prêts à diffuser selon vos envies'
            : 'Draft broadcast-ready scripts on any topic or mood',
          href: '/generator/radio?tab=text',
          icon: Wand2,
        },
        {
          label: isVi ? 'Tất cả dịch vụ khác' : isDe ? 'Alle Leistungen' : isFr ? 'Tous les autres services' : 'All Other Services',
          description: isVi
            ? 'Khám phá trọn gói giải pháp âm thanh và video'
            : isDe
            ? 'Entdecke das gesamte Leistungsangebot'
            : isFr
            ? 'Découvrez toute la gamme de solutions audio et vidéo'
            : 'Explore full-suite audio & video production services',
          href: '/#services',
          icon: Sparkles,
        },
      ],
    },
    {
      id: 'pricing',
      title: tLanding ? tLanding('nav.pricing') : isVi ? 'Bảng giá' : isDe ? 'Preise' : isFr ? 'Tarifs' : 'Pricing',
      href: '/#pricing',
      align: 'center',
      subItems: [
        {
          label: isVi ? 'Gói Miễn phí (Free)' : isDe ? 'Kostenloser Tarif' : isFr ? 'Formule Gratuite' : 'Free Starter Plan',
          description: isVi
            ? 'Trải nghiệm tạo kịch bản radio và dùng thử AI miễn phí'
            : isDe
            ? 'Kostenlos starten und Radio-Skripte erstellen'
            : isFr
            ? 'Découvrez la création de scripts radio et testez l\'IA gratuitement'
            : 'Get started creating radio scripts for free',
          href: '/#pricing',
          icon: Sparkles,
        },
        {
          label: isVi ? 'Gói Pro Creator' : isDe ? 'Pro Creator Tarif' : isFr ? 'Formule Pro Creator' : 'Pro Creator Plan',
          description: isVi
            ? 'Mở khóa xuất âm thanh, dựng video & không giới hạn'
            : isDe
            ? 'Unbegrenzter Audio-/Videoexport & vollständige Bibliothek'
            : isFr
            ? 'Export audio/vidéo illimité & bibliothèque complète débloquée'
            : 'Unlimited audio/video export & full asset library',
          href: '/#pricing',
          icon: Crown,
        },
        {
          label: isVi ? 'So sánh bảng giá' : isDe ? 'Tarife vergleichen' : isFr ? 'Comparer les offres' : 'Compare Plans',
          description: isVi
            ? 'Chi tiết quyền lợi, hạn mức và tính năng từng gói'
            : isDe
            ? 'Detaillierter Funktionsvergleich und Kontingente'
            : isFr
            ? 'Détails des avantages, quotas et fonctionnalités par formule'
            : 'Detailed feature comparison & usage quotas',
          href: '/#pricing',
          icon: Layers,
        },
      ],
    },
    {
      id: 'faq',
      title: tLanding ? tLanding('nav.faq') : isVi ? 'Hỏi đáp' : isDe ? 'FAQ' : isFr ? 'FAQ' : 'FAQ',
      href: '/#faq',
      align: 'right',
      subItems: [
        {
          label: isVi ? 'Câu hỏi thường gặp' : isDe ? 'Häufige Fragen' : isFr ? 'Questions fréquentes' : 'Common Questions',
          description: isVi
            ? 'Giải đáp nhanh các thắc mắc về cách sử dụng công cụ'
            : isDe
            ? 'Schnelle Antworten und Tipps für Creator'
            : isFr
            ? 'Réponses rapides aux questions courantes sur la plateforme'
            : 'Quick answers and tutorials for new creators',
          href: '/#faq',
          icon: HelpCircle,
        },
        {
          label: isVi ? 'Bản quyền & Sử dụng' : isDe ? 'Lizenz & Nutzungsrechte' : isFr ? 'Licences & Droits' : 'Licensing & Rights',
          description: isVi
            ? 'Quy định pháp lý khi đăng tải lên mạng xã hội'
            : isDe
            ? 'Rechtliche Richtlinien für Spotify & YouTube'
            : isFr
            ? 'Directives légales et droits commerciaux pour vos diffusions'
            : 'Commercial usage rules for Spotify & YouTube',
          href: '/#faq',
          icon: FileCheck,
        },
      ],
    },
    {
      id: 'contact',
      title: tLanding ? tLanding('nav.contact') : isVi ? 'Liên hệ' : isDe ? 'Kontakt' : isFr ? 'Contact' : 'Contact',
      href: '/#contact',
      align: 'right',
      subItems: [
        {
          label: isVi ? 'Hỗ trợ kỹ thuật' : isDe ? 'Technischer Support' : isFr ? 'Support technique' : 'Technical Support',
          description: isVi
            ? 'Gửi yêu cầu trợ giúp và nhận phản hồi trong 24h'
            : isDe
            ? 'Hilfe anfordern und Antwort innerhalb 24h erhalten'
            : isFr
            ? 'Contactez notre équipe et recevez une réponse sous 24h'
            : 'Reach our support team for quick assistance',
          href: '/#contact',
          icon: Mail,
        },
        {
          label: isVi ? 'Hợp tác doanh nghiệp' : isDe ? 'Unternehmenslösungen' : isFr ? 'Solutions Entreprise' : 'Enterprise Solutions',
          description: isVi
            ? 'Tư vấn giải pháp tùy biến cho cơ quan và studio'
            : isDe
            ? 'Maßgeschneiderte Partnerschaften für Studios und Agenturen'
            : isFr
            ? 'Partenariats sur-mesure pour agences et studios de production'
            : 'Custom partnerships and agency integrations',
          href: '/#contact',
          icon: MessageSquare,
        },
      ],
    },
  ];

  const loginText = tLanding ? tLanding('nav.login') : isVi ? 'Đăng nhập' : isFr ? 'Connexion' : 'Log in';
  const signUpText = tLanding ? tLanding('nav.signUp') : isVi ? 'Đăng ký miễn phí' : isFr ? 'Inscription gratuite' : 'Sign up for free';
  const intoStudioText = tLanding ? tLanding('nav.intoStudio') : isVi ? 'Vào Studio' : isFr ? 'Ouvrir le Studio' : 'Open Studio';
  const logoutText = tLanding ? tLanding('nav.logout') : isVi ? 'Đăng xuất' : isFr ? 'Déconnexion' : 'Sign Out';

  // Đường dẫn khi bấm "Vào Studio" - Trỏ trực tiếp đến Studio /generator/radio (cho cả khách và thành viên)
  const isOnboardingDone = Boolean(
    user?.onboardingCompleted ?? (user as Record<string, unknown> | undefined)?.OnboardingCompleted
  );
  const studioHref = user && !isOnboardingDone
    ? getNextOnboardingRoute(user, locale)
    : `/${locale}/generator/radio`;

  // Xử lý hover mượt mà với debounce chống giật
  const handleMouseEnter = (id: string) => {
    if (closeTimeoutRef.current) {
      clearTimeout(closeTimeoutRef.current);
      closeTimeoutRef.current = null;
    }
    setActiveDropdown(id);
  };

  const handleMouseLeave = () => {
    if (closeTimeoutRef.current) {
      clearTimeout(closeTimeoutRef.current);
    }
    closeTimeoutRef.current = setTimeout(() => {
      setActiveDropdown(null);
    }, 120);
  };

  const toggleMobileMenu = (id: string) => {
    setExpandedMobileMenu((prev) => (prev === id ? null : id));
  };

  // Cuộn mượt tới thanh search HeroSearch và tự động focus
  const handleSearchClick = () => {
    const searchSection = document.getElementById('hero-search');
    if (searchSection) {
      searchSection.scrollIntoView({ behavior: 'smooth' });
      const textarea = searchSection.querySelector('textarea');
      if (textarea) {
        setTimeout(() => textarea.focus(), 350);
      }
    }
  };

  // Helper chuyển đổi URL chuẩn hóa theo locale
  const resolveHref = (href: string) => {
    if (href.startsWith(`/${locale}`)) {
      return href;
    }
    if (href.startsWith('#')) {
      return `/${locale}${href}`;
    }
    if (href.startsWith('/#')) {
      return `/${locale}${href.substring(1)}`;
    }
    if (href.startsWith('/')) {
      return `/${locale}${href}`;
    }
    return `/${locale}/${href}`;
  };

  // Xử lý điều hướng chuẩn xác: Đóng dropdown + Cuộn mượt hoặc Chuyển trang
  const handleNavigate = (e: React.MouseEvent, href: string) => {
    // Nếu bấm Ctrl+Click hoặc Cmd (Mac) hoặc click chuột giữa -> giữ nguyên hành vi mở tab mới mặc định
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) {
      setActiveDropdown(null);
      return;
    }

    // 1. Đóng dropdown trên desktop và drawer trên mobile ngay lập tức
    setActiveDropdown(null);
    setIsOpen(false);
    setExpandedMobileMenu(null);
    if (closeTimeoutRef.current) {
      clearTimeout(closeTimeoutRef.current);
      closeTimeoutRef.current = null;
    }

    // 2. Nếu là anchor link nội bộ (#features, #benefits, #pricing...)
    if (href.startsWith('#') || href.startsWith('/#')) {
      const hash = href.startsWith('#') ? href : href.substring(1);
      const targetId = hash.replace('#', '');
      const targetElement = document.getElementById(targetId);

      if (targetElement) {
        e.preventDefault();
        targetElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
        window.history.pushState(null, '', `/${locale}${hash}`);
        return;
      }
    }

    // 3. Với các route khác (/generator/radio?tab=radio&section=lyrics...), chuyển trang bằng router.push
    const targetUrl = resolveHref(href);
    e.preventDefault();
    router.push(targetUrl);
  };

  return (
    /* ── Apple Global Navigation Bar (Chuẩn 44px, SF Pro, Frosted Glass) ── */
    <header
      className={`sticky top-0 left-0 right-0 z-[9999] w-full h-11 transition-all duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] ${
        isScrolled
          ? 'bg-white/90 dark:bg-[rgba(22,22,23,0.92)] border-b border-black/[0.08] dark:border-white/[0.08] shadow-xs'
          : 'bg-white/80 dark:bg-[rgba(22,22,23,0.82)] border-b border-black/[0.06] dark:border-white/[0.08]'
      } backdrop-blur-xl backdrop-saturate-180 [backdrop-filter:blur(20px)_saturate(180%)]`}
      style={{
        position: 'sticky',
        top: 0,
        left: 0,
        right: 0,
        width: '100%',
        zIndex: 9999,
        fontFamily:
          '-apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", "Helvetica Neue", Arial, sans-serif',
      }}
    >
      {/* Hairline highlight trên mép navbar giống Apple */}
      <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-black/[0.04] dark:via-white/15 to-transparent pointer-events-none" />

      {/* Grid chuẩn Apple (max-w-[1024px]) */}
      <div className="max-w-[1024px] mx-auto h-full px-4 sm:px-6 flex items-center justify-between">
        {/* Apple-style Logo Mark */}
        <Link
          href={`/${locale}`}
          aria-label="FARNESE.AI"
          className="opacity-80 hover:opacity-100 transition-opacity duration-200 flex items-center gap-2 shrink-0 py-1"
        >
          <div className="relative size-4 sm:size-4.5 rounded-sm overflow-hidden shrink-0">
            <Image
              src="/logo.png"
              alt="FARNESE"
              width={18}
              height={18}
              priority
              className="size-full object-contain"
            />
          </div>
          <span className="font-semibold text-[13px] tracking-tight text-foreground hidden sm:inline-block">
            FARNESE
          </span>
        </Link>

        {/* ── Desktop Navigation Links with Multi-level Dropdowns ── */}
        <nav className="hidden min-[834px]:flex items-center justify-between flex-1 max-w-[700px] mx-4 lg:mx-8 text-[12px] font-normal tracking-[-0.01em]">
          {menuItems.map((item) => {
            const hasSub = Boolean(item.subItems && item.subItems.length > 0);
            const isOpen = activeDropdown === item.id;
            const itemHref = resolveHref(item.href);

            return (
              <div
                key={item.id}
                className="relative py-2.5"
                onMouseEnter={() => handleMouseEnter(item.id)}
                onMouseLeave={handleMouseLeave}
              >
                <Link
                  href={itemHref}
                  onClick={(e) => handleNavigate(e, item.href)}
                  className={`flex items-center gap-1 transition-all duration-150 ease-out whitespace-nowrap py-1 px-1.5 rounded-md ${
                    isOpen
                      ? 'text-pink-600 dark:text-pink-400 font-medium opacity-100'
                      : 'text-zinc-700 hover:text-black dark:text-[#f5f5f7]/80 dark:hover:text-[#f5f5f7] opacity-80 hover:opacity-100'
                  }`}
                >
                  <span>{item.title}</span>
                  {hasSub && (
                    <ChevronDown
                      className={`size-2.5 transition-transform duration-200 ${
                        isOpen ? 'rotate-180 opacity-100 text-pink-500' : 'opacity-60'
                      }`}
                    />
                  )}
                </Link>

                {/* ── Dropdown Panel (Desktop) ── */}
                {hasSub && (
                  <div
                    className={`absolute top-full mt-1 w-72 sm:w-80 rounded-2xl p-2 bg-white/95 dark:bg-[rgba(24,24,27,0.96)] border border-black/[0.08] dark:border-white/[0.12] shadow-[0_20px_50px_rgba(0,0,0,0.15)] dark:shadow-[0_25px_65px_rgba(0,0,0,0.6)] backdrop-blur-2xl backdrop-saturate-180 z-50 transition-all duration-200 ease-out ${
                      isOpen
                        ? 'opacity-100 translate-y-0 scale-100 pointer-events-auto visible'
                        : 'opacity-0 translate-y-1.5 scale-95 pointer-events-none invisible'
                    } ${
                      item.align === 'left'
                        ? 'left-0 origin-top-left'
                        : item.align === 'right'
                        ? 'right-0 origin-top-right'
                        : 'left-1/2 -translate-x-1/2 origin-top'
                    }`}
                  >
                    {/* Invisible bridge to prevent mouse leaving container */}
                    <div className="absolute -top-3 inset-x-0 h-3" />

                    <div className="flex flex-col gap-1">
                      {item.subItems!.map((sub, sIdx) => {
                        const SubIcon = sub.icon;
                        const subHref = resolveHref(sub.href);

                        return (
                          <Link
                            key={sIdx}
                            href={subHref}
                            onClick={(e) => handleNavigate(e, sub.href)}
                            className="group/sub flex items-start gap-3 p-2.5 rounded-xl text-left hover:bg-black/5 dark:hover:bg-white/[0.08] active:scale-[0.98] transition-all duration-150 cursor-pointer"
                          >
                            <div className="size-8 rounded-lg flex items-center justify-center shrink-0 bg-pink-500/10 text-pink-600 dark:text-pink-400 border border-pink-500/20 group-hover/sub:bg-pink-600 group-hover/sub:text-white group-hover/sub:border-pink-600 transition-colors duration-150">
                              <SubIcon className="size-4" />
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="text-[13px] font-semibold text-foreground group-hover/sub:text-pink-600 dark:group-hover/sub:text-pink-400 transition-colors flex items-center justify-between">
                                <span>{sub.label}</span>
                                <ChevronRight className="size-3 text-muted-foreground opacity-0 -translate-x-1 group-hover/sub:opacity-100 group-hover/sub:translate-x-0 transition-all" />
                              </div>
                              <p className="text-[11px] text-muted-foreground line-clamp-1 leading-snug mt-0.5">
                                {sub.description}
                              </p>
                            </div>
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })}

          {/* Direct into Studio pill button */}
          <Link
            href={studioHref}
            className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-[12px] font-semibold text-pink-600 dark:text-pink-400 bg-pink-500/10 hover:bg-pink-500/20 border border-pink-500/25 hover:border-pink-500/40 shadow-xs active:scale-95 transition-all duration-150 whitespace-nowrap ml-1"
          >
            <span>{intoStudioText}</span>
            <ChevronRight className="size-3" />
          </Link>
        </nav>

        {/* Right Action Icons (Search, ThemeToggle, Account) chuẩn Apple */}
        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          {/* Nút tìm kiếm & prompt (Apple search icon) */}
          <button
            type="button"
            onClick={handleSearchClick}
            title={isVi ? 'Tìm kiếm & Sáng tạo kịch bản' : isDe ? 'Suchen & Skript erstellen' : 'Search & Create'}
            aria-label="Search"
            className="flex items-center justify-center size-8 rounded-full text-foreground/75 hover:text-foreground opacity-80 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/10 active:scale-95 transition-all duration-150 cursor-pointer"
          >
            <Search className="size-3.5 sm:size-4" />
          </button>

          {/* ThemeToggle thu gọn dạng icon Apple */}
          <ThemeToggle className="size-8 bg-transparent border-none hover:bg-black/5 dark:hover:bg-white/10 text-foreground/75 hover:text-foreground" />

          {/* Account / LogIn Link */}
          {!isAuthenticated ? (
            <Link
              href={`/${locale}/login`}
              title={loginText}
              aria-label={loginText}
              className="hidden min-[834px]:flex items-center justify-center size-8 rounded-full text-foreground/75 hover:text-foreground opacity-80 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/10 active:scale-95 transition-all duration-150"
            >
              <User className="size-3.5 sm:size-4" />
            </Link>
          ) : (
            <button
              type="button"
              onClick={() => logout()}
              title={logoutText}
              aria-label={logoutText}
              className="hidden min-[834px]:flex items-center justify-center size-8 rounded-full text-foreground/75 hover:text-foreground opacity-80 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/10 active:scale-95 transition-all duration-150 cursor-pointer"
            >
              <LogOut className="size-3.5 sm:size-4" />
            </button>
          )}

          {/* Nút "Đăng ký" tinh tế cho Desktop */}
          {!isAuthenticated && (
            <Link
              href={`/${locale}/register`}
              className="hidden min-[834px]:inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-medium bg-pink-600 hover:bg-pink-500 text-white shadow-xs active:scale-95 transition-all duration-150 ml-1"
            >
              {signUpText}
            </Link>
          )}

          {/* Mobile hamburger menu toggle */}
          <button
            type="button"
            onClick={() => setIsOpen(!isOpen)}
            className="min-[834px]:hidden flex size-8 items-center justify-center rounded-md text-foreground/80 hover:text-foreground hover:bg-black/5 dark:hover:bg-white/10 active:scale-95 transition-all duration-150"
            aria-label="Toggle navigation menu"
            aria-expanded={isOpen}
          >
            {isOpen ? <X className="size-4" /> : <Menu className="size-4" />}
          </button>
        </div>
      </div>

      {/* ── Mobile Menu Dropdown with Accordion (Drawer) ── */}
      {isOpen && (
        <div
          className="min-[834px]:hidden border-b border-black/[0.06] dark:border-white/[0.08] bg-white/95 dark:bg-[rgba(22,22,23,0.96)] backdrop-blur-2xl backdrop-saturate-180 p-5 shadow-2xl animate-in slide-in-from-top-2 max-h-[calc(100vh-3rem)] overflow-y-auto"
          style={{
            animationDuration: '220ms',
            animationTimingFunction: 'cubic-bezier(0.23,1,0.32,1)',
          }}
        >
          <nav className="flex flex-col gap-1.5">
            {menuItems.map((item) => {
              const hasSub = Boolean(item.subItems && item.subItems.length > 0);
              const isExpanded = expandedMobileMenu === item.id;
              const itemHref = resolveHref(item.href);

              return (
                <div key={item.id} className="flex flex-col">
                  {hasSub ? (
                    <button
                      type="button"
                      onClick={() => toggleMobileMenu(item.id)}
                      className={`flex items-center justify-between py-2 px-3 rounded-xl text-[15px] font-medium transition-all duration-150 ${
                        isExpanded
                          ? 'text-pink-600 dark:text-pink-400 bg-pink-500/10'
                          : 'text-zinc-800 dark:text-[#f5f5f7] hover:bg-black/5 dark:hover:bg-white/10'
                      }`}
                    >
                      <span>{item.title}</span>
                      <ChevronDown
                        className={`size-4 transition-transform duration-200 ${
                          isExpanded
                            ? 'rotate-180 text-pink-600 dark:text-pink-400'
                            : 'text-zinc-400 dark:text-[#86868b]'
                        }`}
                      />
                    </button>
                  ) : (
                    <Link
                      href={itemHref}
                      onClick={(e) => handleNavigate(e, item.href)}
                      className="flex items-center justify-between py-2 px-3 rounded-xl text-[15px] font-medium text-zinc-800 dark:text-[#f5f5f7] hover:bg-black/5 dark:hover:bg-white/10 active:scale-[0.99] whitespace-nowrap transition-all duration-150"
                    >
                      <span>{item.title}</span>
                      <ChevronRight className="size-4 text-zinc-400 dark:text-[#86868b]" />
                    </Link>
                  )}

                  {/* ── Accordion Sub-items (Mobile) ── */}
                  {hasSub && isExpanded && (
                    <div className="flex flex-col gap-1 pl-3 pr-1 py-1.5 ml-2.5 my-1 border-l-2 border-pink-500/30 animate-in fade-in slide-in-from-top-1 duration-150">
                      {item.subItems!.map((sub, sIdx) => {
                        const SubIcon = sub.icon;
                        const subHref = resolveHref(sub.href);

                        return (
                          <Link
                            key={sIdx}
                            href={subHref}
                            onClick={(e) => handleNavigate(e, sub.href)}
                            className="flex items-center gap-2.5 py-2 px-2.5 rounded-xl text-zinc-700 dark:text-zinc-200 hover:bg-pink-500/10 hover:text-pink-600 dark:hover:text-pink-400 active:scale-[0.99] transition-all"
                          >
                            <div className="size-6 rounded-md flex items-center justify-center shrink-0 bg-pink-500/10 text-pink-600 dark:text-pink-400 border border-pink-500/20">
                              <SubIcon className="size-3.5" />
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="text-[13px] font-medium leading-tight">{sub.label}</p>
                              <p className="text-[10px] text-muted-foreground truncate">
                                {sub.description}
                              </p>
                            </div>
                            <ArrowRight className="size-3 text-muted-foreground shrink-0 opacity-60" />
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}

            {/* Link vào Studio trên Mobile */}
            <Link
              href={studioHref}
              onClick={() => setIsOpen(false)}
              className="flex items-center justify-between py-2 px-3 rounded-xl text-[15px] font-semibold text-pink-600 dark:text-pink-400 bg-pink-500/10 hover:bg-pink-500/15 border border-pink-500/20 active:scale-[0.99] whitespace-nowrap transition-all duration-150 mt-1"
            >
              <span>{intoStudioText}</span>
              <ChevronRight className="size-4" />
            </Link>

            {/* Các nút hành động đăng nhập/đăng xuất */}
            <div className="mt-3 pt-3 border-t border-black/[0.06] dark:border-white/[0.08] flex flex-col gap-2">
              {!isAuthenticated ? (
                <>
                  <Link
                    href={`/${locale}/register`}
                    onClick={() => setIsOpen(false)}
                    className="flex items-center justify-center h-9 rounded-xl bg-pink-600 hover:bg-pink-500 text-white font-medium text-sm shadow-sm transition-all"
                  >
                    <span>{signUpText}</span>
                  </Link>
                  <Link
                    href={`/${locale}/login`}
                    onClick={() => setIsOpen(false)}
                    className="flex items-center justify-center gap-2 h-9 rounded-xl border border-black/[0.08] dark:border-white/[0.12] text-foreground text-sm font-medium hover:bg-black/5 dark:hover:bg-white/10 transition-all"
                  >
                    <LogIn className="size-4" />
                    <span>{loginText}</span>
                  </Link>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    logout();
                    setIsOpen(false);
                  }}
                  className="flex items-center justify-center gap-2 h-9 rounded-xl border border-black/[0.08] dark:border-white/[0.12] text-foreground text-sm font-medium hover:bg-black/5 dark:hover:bg-white/10 transition-all"
                >
                  <LogOut className="size-4" />
                  <span>{logoutText}</span>
                </button>
              )}
            </div>
          </nav>
        </div>
      )}
    </header>
  );
};

export default Navbar;
