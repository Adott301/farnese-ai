'use client';

import React from "react";
import { useTranslations } from "next-intl";
import { Badge } from "./ui/badge";
import { AmbientGlow } from "./ui/AmbientGlow";

export const ServicesSection = () => {
  let tLanding: ((key: string) => string) | null = null;
  try {
    tLanding = useTranslations('Landing');
  } catch {
    // Fallback nếu render ngoài ngữ cảnh NextIntl
  }

  const headline = tLanding ? tLanding('services.headline') : 'Nâng tầm nội dung của bạn';

  const serviceList = [
    {
      title: tLanding ? tLanding('services.item1Title') : 'Sản xuất Podcast tự động',
      description: tLanding
        ? tLanding('services.item1Desc')
        : 'Tạo toàn bộ kịch bản phát thanh từ bất kỳ bài hát hoặc chủ đề nào mà bạn yêu thích.',
      isPro: false,
    },
    {
      title: tLanding ? tLanding('services.item2Title') : 'Lồng tiếng Voice-Over chuẩn AI',
      description: tLanding
        ? tLanding('services.item2Desc')
        : 'Bộ giọng đọc truyền cảm xúc với ngữ điệu ngắt nghỉ tự nhiên như phát thanh viên chuyên nghiệp.',
      isPro: false,
    },
    {
      title: tLanding ? tLanding('services.item3Title') : 'Hòa âm & Xử lý âm thanh Studio',
      description: tLanding
        ? tLanding('services.item3Desc')
        : 'Cân bằng âm lượng nền, lọc tạp âm và ghép đa luồng nhạc nền chuẩn chất lượng phát sóng.',
      isPro: true,
    },
    {
      title: tLanding ? tLanding('services.item4Title') : 'Video Podcast & Phụ đề Karaoke',
      description: tLanding
        ? tLanding('services.item4Desc')
        : 'Tạo video MP4 định dạng dọc hoặc ngang với phụ đề tự động đồng bộ từng giây cho mạng xã hội.',
      isPro: true,
    },
  ];

  return (
    <section id="services" className="relative z-10 scroll-mt-20 container mx-auto px-4 sm:px-8 max-w-7xl py-12 sm:py-16">
      <div className="relative text-center max-w-3xl mx-auto mb-10 sm:mb-12">
        {/* Ambient Glow behind Section Headline */}
        <AmbientGlow color="cyan" size="md" position="center" className="-translate-y-4" opacity={0.20} />

        <h2
          className="text-3xl sm:text-5xl font-extrabold text-foreground mb-0 leading-[1.2] font-serif font-heading tracking-tight"
          style={{ fontFamily: '"Playfair Display", var(--font-playfair), Georgia, serif', letterSpacing: '-0.015em' }}
        >
          {headline}
        </h2>
      </div>

      <div className="grid sm:grid-cols-2 gap-6 max-w-4xl mx-auto">
        {serviceList.map(({ title, description, isPro }) => (
          /* Frosted glass card: same treatment as features */
          <div
            key={title}
            className="group relative rounded-2xl border border-black/[0.08] dark:border-white/[0.08] bg-card/60 p-6 overflow-hidden shadow-xs"
            style={{
              backdropFilter: 'blur(20px) saturate(1.8)',
              WebkitBackdropFilter: 'blur(20px) saturate(1.8)',
              transition: 'transform 240ms cubic-bezier(0.23,1,0.32,1), box-shadow 240ms cubic-bezier(0.23,1,0.32,1), border-color 240ms cubic-bezier(0.23,1,0.32,1)',
            }}
            onMouseEnter={(e) => {
              (e.currentTarget as HTMLElement).style.transform = 'translateY(-4px)';
              (e.currentTarget as HTMLElement).style.boxShadow = '0 16px 40px -8px rgba(0,0,0,0.28), 0 0 0 1px rgba(219,39,119,0.18)';
              (e.currentTarget as HTMLElement).style.borderColor = 'rgba(219,39,119,0.25)';
            }}
            onMouseLeave={(e) => {
              (e.currentTarget as HTMLElement).style.transform = 'translateY(0)';
              (e.currentTarget as HTMLElement).style.boxShadow = '';
              (e.currentTarget as HTMLElement).style.borderColor = '';
            }}
          >
            {/* Top edge light-catching highlight */}
            <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/15 to-transparent pointer-events-none" />

            <div className="flex items-center justify-between mb-3">
              <h3
                className="text-xl font-bold text-foreground font-serif font-heading"
                style={{ fontFamily: '"Playfair Display", var(--font-playfair), Georgia, serif', letterSpacing: '-0.01em', lineHeight: '1.3' }}
              >
                {title}
              </h3>
              {isPro && (
                <Badge variant="outline" className="bg-transparent text-foreground/80 border-border/80 font-mono text-[10px] font-semibold tracking-wider shrink-0">
                  PRO
                </Badge>
              )}
            </div>
            <p className="text-sm text-muted-foreground leading-relaxed">
              {description}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
};
