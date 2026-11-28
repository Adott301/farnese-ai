'use client';

import React from "react";
import Image from "next/image";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { ArrowRight, Mic } from "lucide-react";
import { useTheme } from "next-themes";
import { Button } from "./ui/button";
import { useAuth } from "@/hooks/useAuth";
import { getNextOnboardingRoute } from "@/lib/onboardingRedirect";
import { AmbientGlow } from "./ui/AmbientGlow";

export const HeroSection = () => {
  const { theme } = useTheme();
  const { user, isAuthenticated } = useAuth();
  const params = useParams();
  const locale = (params?.locale as string) || 'vi';

  // Đa ngôn ngữ (i18n) với fallback an toàn
  let tLanding: ((key: string) => string) | null = null;
  try {
    tLanding = useTranslations('Landing');
  } catch {
    // Fallback nếu render ngoài ngữ cảnh NextIntl
  }

  // Tính toán đường dẫn khi bấm "Bắt đầu tạo Podcast"
  const isOnboardingDone = Boolean(user?.onboardingCompleted ?? (user as Record<string, unknown> | undefined)?.OnboardingCompleted);
  const startPodcastHref = !isAuthenticated || !user
    ? `/${locale}/login`
    : !isOnboardingDone
    ? getNextOnboardingRoute(user, locale)
    : `/${locale}/generator/radio`;

  // Bản dịch với fallback
  const titlePart1 = tLanding ? tLanding('hero.titlePart1') : 'Biến lời bài hát thành';
  const titleHighlight = tLanding ? tLanding('hero.titleHighlight') : 'kịch bản podcast';
  const titlePart2 = tLanding ? tLanding('hero.titlePart2') : 'chuyên nghiệp';
  const subtitle = tLanding
    ? tLanding('hero.subtitle')
    : 'Nền tảng sáng tạo nội dung audio thông minh: Trích xuất lyrics, viết lời dẫn giàu cảm xúc, lồng tiếng AI đa cảm xúc và dựng video kèm phụ đề tự động chỉ trong vài giây.';
  const startPodcastText = tLanding ? tLanding('hero.startPodcast') : 'Bắt đầu tạo Podcast';

  return (
    <section className="relative z-20 w-full overflow-visible min-h-[135vh] sm:min-h-[145vh] pb-24 sm:pb-32">
      {/* ── Sticky Hero Header: Ghim chắc chắn dưới Navbar (top-11 / 44px), đứng yên khi cuộn ── */}
      <div
        className="sticky top-11 min-[834px]:top-11 z-30 w-full pt-6 sm:pt-8 pb-5 sm:pb-6 bg-background/85 dark:bg-background/85 backdrop-blur-xl border-b border-border/10 transition-colors duration-200"
        style={{
          position: 'sticky',
          top: '2.75rem',
          zIndex: 30,
        }}
      >
        <div className="container mx-auto px-4 sm:px-8 max-w-4xl text-center">
          {/* Ambient Glows */}
          <AmbientGlow color="pink" size="lg" position="top-left" className="-translate-x-12 -translate-y-6 pointer-events-none" />
          <AmbientGlow color="purple" size="lg" position="top-right" className="translate-x-12 -translate-y-6 pointer-events-none" />
          <AmbientGlow color="purple" size="md" position="center" className="-translate-y-8 pointer-events-none" opacity={0.18} />

          {/* Headline — Cố định kích thước chuẩn Apple, không bị co giật hay di chuyển khi cuộn */}
          <h1
            className="font-extrabold text-foreground font-serif font-heading tracking-tight text-3xl sm:text-5xl lg:text-6xl leading-[1.2]"
            style={{ fontFamily: '"Playfair Display", var(--font-playfair), Georgia, serif' }}
          >
            {titlePart1}{' '}
            <span className="italic font-normal text-foreground inline-block">
              {titleHighlight}
            </span>{' '}
            {titlePart2}
          </h1>

          {/* Subtitle */}
          <p className="text-sm sm:text-base text-muted-foreground max-w-2xl mx-auto mt-3 sm:mt-4 leading-relaxed">
            {subtitle}
          </p>

          {/* Duy nhất 1 nút CTA nổi bật */}
          <div className="flex items-center justify-center mt-5 sm:mt-6">
            <Button
              asChild
              size="lg"
              className="font-bold rounded-full bg-primary hover:bg-primary/90 text-primary-foreground shadow-lg shadow-primary/25 active:scale-[0.98] transition-all h-11 sm:h-12 px-7 sm:px-8 text-sm sm:text-base cursor-pointer"
            >
              <Link href={startPodcastHref} className="flex items-center justify-center gap-2">
                <Mic className="size-4 sm:size-5" />
                <span>{startPodcastText}</span>
                <ArrowRight className="size-4 sm:size-5" />
              </Link>
            </Button>
          </div>
        </div>
      </div>

      {/* Enlarged Dashboard Preview — Studio Display Frame (Cuộn trượt mượt mà bên dưới cụm Sticky Hero) */}
      <div className="relative z-10 container mx-auto px-4 sm:px-8 max-w-6xl xl:max-w-7xl mt-8 sm:mt-12">
        {/* Ambient Glow */}
        <div
          className="absolute top-4 left-1/2 -translate-x-1/2 w-[80%] h-32 sm:h-56 rounded-full pointer-events-none"
          style={{
            background: 'radial-gradient(ellipse at center, rgba(219,39,119,0.14) 0%, transparent 70%)',
            filter: 'blur(60px)',
          }}
        />

        {/* Studio Display outer ring — double border Retina frame */}
        <div
          className="relative rounded-[20px] sm:rounded-[28px] p-[3px] sm:p-[4px]"
          style={{
            background: 'linear-gradient(145deg, rgba(255,255,255,0.12) 0%, rgba(255,255,255,0.04) 50%, rgba(255,255,255,0.10) 100%)',
            boxShadow: '0 24px 80px -12px rgba(0,0,0,0.55), 0 0 0 1px rgba(255,255,255,0.08)',
          }}
        >
          {/* Inner bezel — content container */}
          <div
            className="relative rounded-[18px] sm:rounded-[25px] bg-card p-1.5 sm:p-2.5 overflow-hidden backdrop-blur-sm"
            style={{ boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.08)' }}
          >
            <Image
              src={
                theme === "light"
                  ? "/landing/hero-image-light.jpeg"
                  : "/landing/hero-image-dark.jpeg"
              }
              width={1400}
              height={820}
              alt="FARNESE.AI Studio Preview"
              priority
              sizes="(max-width: 768px) 100vw, (max-width: 1200px) 90vw, 1400px"
              className="w-full h-auto rounded-[14px] sm:rounded-[20px] object-cover"
              style={{ width: '100%', height: 'auto', display: 'block' }}
            />
            {/* Bottom gradient fade — blend vào background */}
            <div className="absolute inset-x-0 bottom-0 h-24 sm:h-36 bg-gradient-to-t from-background via-background/60 to-transparent pointer-events-none" />
          </div>
        </div>
      </div>
    </section>
  );
};
