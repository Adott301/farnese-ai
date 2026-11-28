'use client';

import React from "react";
import { useTranslations } from "next-intl";
import { Mic2, Music, Video, Zap } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "./ui/card";
import { AmbientGlow } from "./ui/AmbientGlow";

export const BenefitsSection = () => {
  let tLanding: ((key: string) => string) | null = null;
  try {
    tLanding = useTranslations('Landing');
  } catch {
    // Fallback nếu render ngoài ngữ cảnh NextIntl
  }

  const headline = tLanding ? tLanding('benefits.headline') : 'Giải pháp toàn diện cho nhà sáng tạo âm thanh';

  const benefitList = [
    {
      icon: Zap,
      title: tLanding ? tLanding('benefits.item1Title') : 'Tạo kịch bản siêu tốc',
      description: tLanding
        ? tLanding('benefits.item1Desc')
        : 'AI phân tích ca từ, bắt trọn tinh thần bài hát và tạo kịch bản radio phát sóng đầy chất thơ trong vài giây.',
    },
    {
      icon: Mic2,
      title: tLanding ? tLanding('benefits.item2Title') : 'Lồng tiếng Voice-Over đa cảm xúc',
      description: tLanding
        ? tLanding('benefits.item2Desc')
        : 'Bộ sưu tập giọng đọc AI chuyên nghiệp, tự nhiên, đa dạng phong cách từ truyền cảm, trầm ấm đến sôi động.',
    },
    {
      icon: Music,
      title: tLanding ? tLanding('benefits.item3Title') : 'Hòa âm Multi-track thông minh',
      description: tLanding
        ? tLanding('benefits.item3Desc')
        : 'Ghép giọng đọc và nhạc nền mượt mà, hỗ trợ multi-track lên tới 3 bài cùng thanh điều chỉnh âm lượng chuẩn studio.',
    },
    {
      icon: Video,
      title: tLanding ? tLanding('benefits.item4Title') : 'Xuất Video Podcast & Phụ đề',
      description: tLanding
        ? tLanding('benefits.item4Desc')
        : 'Tự động tạo phụ đề đồng bộ và ghép video nền chất lượng Full HD, sẵn sàng xuất bản lên TikTok, YouTube, Reels.',
    },
  ];

  return (
    <section id="benefits" className="relative z-10 scroll-mt-20 container mx-auto px-4 sm:px-8 max-w-7xl py-12 sm:py-16">
      <div className="grid lg:grid-cols-2 gap-12 lg:gap-16 items-center">
        <div className="relative">
          {/* Ambient Glow behind Section Headline */}
          <AmbientGlow color="pink" size="md" position="center" className="-translate-y-6" opacity={0.22} />

          <h2
            className="text-3xl sm:text-5xl font-extrabold text-foreground mb-0 leading-[1.2] font-serif font-heading tracking-tight"
            style={{ fontFamily: '"Playfair Display", var(--font-playfair), Georgia, serif', letterSpacing: '-0.015em' }}
          >
            {headline}
          </h2>
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          {benefitList.map(({ icon: Icon, title, description }) => (
            <Card
              key={title}
              className="bg-card/70 hover:bg-card border-border/70 hover:border-primary/40 transition-all duration-200 group/card rounded-2xl shadow-xs"
            >
              <CardHeader className="p-6 pb-2.5">
                <div className="flex size-11 items-center justify-center rounded-xl bg-primary/10 text-primary border border-primary/20 mb-3.5 group-hover/card:scale-105 transition-transform">
                  <Icon className="size-5" />
                </div>
                <CardTitle
                  className="text-lg font-bold text-foreground font-serif font-heading"
                  style={{ fontFamily: '"Playfair Display", var(--font-playfair), Georgia, serif', letterSpacing: '-0.01em', lineHeight: '1.3' }}
                >
                  {title}
                </CardTitle>
              </CardHeader>
              <CardContent className="px-6 pb-6 pt-0 text-sm text-muted-foreground leading-relaxed">
                {description}
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    </section>
  );
};
