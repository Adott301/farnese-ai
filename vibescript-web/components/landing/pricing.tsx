'use client';

import React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Check, Crown, Sparkles, Zap, ArrowRight, ShieldCheck } from "lucide-react";
import { Button } from "./ui/button";
import { Badge } from "./ui/badge";
import { AmbientGlow } from "./ui/AmbientGlow";

interface PlanItem {
  name: string;
  isPopular?: boolean;
  price: string;
  period: string;
  description: string;
  buttonText: string;
  buttonHref: string;
  buttonVariant: "default" | "outline" | "secondary";
  features: string[];
}

export const PricingSection = () => {
  const params = useParams();
  const locale = (params?.locale as string) || 'vi';

  let tLanding: ReturnType<typeof useTranslations<'Landing'>> | null = null;
  try {
    tLanding = useTranslations('Landing');
  } catch {
    // Fallback nếu render ngoài ngữ cảnh NextIntl
  }

  const renderHeadline = () => {
    if (tLanding?.rich) {
      return tLanding.rich('pricing.headline', {
        highlight: (chunks) => (
          <span className="bg-gradient-to-r from-pink-500 to-purple-500 bg-clip-text text-transparent font-bold">
            {chunks}
          </span>
        ),
      });
    }

    return locale === 'vi' ? (
      <>
        Nâng cấp để tận hưởng quyền truy cập rộng hơn vào{' '}
        <span className="bg-gradient-to-r from-pink-500 to-purple-500 bg-clip-text text-transparent font-bold">
          Farnese
        </span>
      </>
    ) : (
      <>
        Upgrade to enjoy broader access to{' '}
        <span className="bg-gradient-to-r from-pink-500 to-purple-500 bg-clip-text text-transparent font-bold">
          Farnese
        </span>
      </>
    );
  };

  const popularText = tLanding ? tLanding('pricing.popular') : 'Phổ biến nhất';
  const benefitsIncludedText = tLanding ? (locale === 'vi' ? 'Quyền lợi bao gồm:' : 'Privileges included:') : 'Quyền lợi bao gồm:';

  const plans: PlanItem[] = [
    {
      name: tLanding ? tLanding('pricing.free.name') : 'Free',
      isPopular: false,
      price: tLanding ? tLanding('pricing.free.price') : (locale === 'vi' ? '0đ' : '$0'),
      period: tLanding ? tLanding('pricing.perMonth') : (locale === 'vi' ? '/tháng' : '/month'),
      description: tLanding ? tLanding('pricing.free.description') : 'Dành cho cá nhân muốn trải nghiệm sức mạnh tạo kịch bản radio và nghe thử giọng đọc AI.',
      buttonText: tLanding ? tLanding('pricing.free.btn') : (locale === 'vi' ? 'Dùng thử miễn phí' : 'Try For Free'),
      buttonHref: `/${locale}/generator/radio`,
      buttonVariant: "outline",
      features: [
        tLanding ? tLanding('pricing.free.f1') : '2 lượt tải podcast hoàn chỉnh/tháng',
        tLanding ? tLanding('pricing.free.f2') : 'Trích xuất Lyrics YouTube với Whisper VAD',
        tLanding ? tLanding('pricing.free.f3') : 'Soạn kịch bản radio tự động',
        tLanding ? tLanding('pricing.free.f4') : 'Nghe thử Preview không giới hạn',
        tLanding ? tLanding('pricing.free.f5') : '5 giọng đọc AI tiêu chuẩn',
        tLanding ? tLanding('pricing.free.f6') : 'Hỗ trợ xuất file MP3',
      ],
    },
    {
      name: tLanding ? tLanding('pricing.starter.name') : 'Starter',
      isPopular: false,
      price: tLanding ? tLanding('pricing.starter.price') : (locale === 'vi' ? '99.000đ' : '$4.99'),
      period: tLanding ? tLanding('pricing.perMonth') : (locale === 'vi' ? '/tháng' : '/month'),
      description: tLanding ? tLanding('pricing.starter.description') : 'Lựa chọn lý tưởng cho các nhà sáng tạo nội dung mới bắt đầu xây dựng kênh podcast âm nhạc.',
      buttonText: tLanding ? tLanding('pricing.starter.btn') : (locale === 'vi' ? 'Đăng ký ngay' : 'Get Started'),
      buttonHref: `/${locale}/register`,
      buttonVariant: "outline",
      features: [
        tLanding ? tLanding('pricing.starter.f1') : '15 lượt tải podcast hoàn chỉnh/tháng',
        tLanding ? tLanding('pricing.starter.f2') : 'Tùy biến Mood, Style & 10+ ngôn ngữ',
        tLanding ? tLanding('pricing.starter.f3') : 'Toàn bộ kho giọng đọc AI cảm xúc',
        tLanding ? tLanding('pricing.starter.f4') : 'Hòa âm ghép nhạc nền tự động (Ducking)',
        tLanding ? tLanding('pricing.starter.f5') : 'Độ dài kịch bản lên tới 3.000 ký tự',
        tLanding ? tLanding('pricing.starter.f6') : 'Xuất âm thanh MP3 chất lượng cao 320kbps',
      ],
    },
    {
      name: tLanding ? tLanding('pricing.pro.name') : 'Pro',
      isPopular: true,
      price: tLanding ? tLanding('pricing.pro.price') : (locale === 'vi' ? '199.000đ' : '$9.99'),
      period: tLanding ? tLanding('pricing.perMonth') : (locale === 'vi' ? '/tháng' : '/month'),
      description: tLanding ? tLanding('pricing.pro.description') : 'Giải pháp hoàn hảo cho Podcaster, KOL và Creator xuất bản nội dung chất lượng cao hàng tuần.',
      buttonText: tLanding ? tLanding('pricing.pro.btn') : (locale === 'vi' ? 'Đăng ký ngay' : 'Get Pro Now'),
      buttonHref: `/${locale}/register`,
      buttonVariant: "default",
      features: [
        tLanding ? tLanding('pricing.pro.f1') : 'Tải xuống KHÔNG GIỚI HẠN số lượng tập',
        tLanding ? tLanding('pricing.pro.f2') : 'Âm thanh phòng thu 16-bit PCM WAV',
        tLanding ? tLanding('pricing.pro.f3') : 'Hòa âm Multi-track 3 bài nhạc nền',
        tLanding ? tLanding('pricing.pro.f4') : 'Xuất Video Podcast MP4 kèm phụ đề',
        tLanding ? tLanding('pricing.pro.f5') : 'Trình biên tập On-Air Tiptap chuyên sâu',
        tLanding ? tLanding('pricing.pro.f6') : 'Xử lý ưu tiên trên hạ tầng GPU tốc độ cao',
      ],
    },
    {
      name: tLanding ? tLanding('pricing.business.name') : 'Business',
      isPopular: false,
      price: tLanding ? tLanding('pricing.business.price') : (locale === 'vi' ? '499.000đ' : '$24.99'),
      period: tLanding ? tLanding('pricing.perMonth') : (locale === 'vi' ? '/tháng' : '/month'),
      description: tLanding ? tLanding('pricing.business.description') : 'Dành cho Agency, Studio phát thanh và các đội ngũ sản xuất nội dung quy mô lớn.',
      buttonText: tLanding ? tLanding('pricing.business.btn') : (locale === 'vi' ? 'Liên hệ' : 'Contact Us'),
      buttonHref: "#contact",
      buttonVariant: "outline",
      features: [
        tLanding ? tLanding('pricing.business.f1') : 'Toàn bộ đặc quyền của gói Pro',
        tLanding ? tLanding('pricing.business.f2') : 'Không gian làm việc nhóm (Team Workspace)',
        tLanding ? tLanding('pricing.business.f3') : 'Sao chép giọng đọc độc quyền (Voice Clone)',
        tLanding ? tLanding('pricing.business.f4') : 'Cổng API tích hợp hệ thống riêng',
        tLanding ? tLanding('pricing.business.f5') : 'Xuất video Full HD / 2K không watermark',
        tLanding ? tLanding('pricing.business.f6') : 'Hỗ trợ kỹ thuật 1-1 chuyên sâu 24/7',
      ],
    },
  ];

  return (
    <section id="pricing" className="relative z-10 scroll-mt-20 container mx-auto px-4 sm:px-8 max-w-7xl py-12 sm:py-16">
      {/* Title Header */}
      <div className="relative text-center max-w-4xl mx-auto mb-10 sm:mb-12">
        {/* Ambient Glow behind Section Headline */}
        <AmbientGlow color="purple" size="lg" position="center" className="-translate-y-4" opacity={0.22} />

        <h2
          className="text-3xl sm:text-5xl font-extrabold text-foreground mb-0 leading-[1.25] tracking-tight"
          style={{
            fontFamily:
              '-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Helvetica Neue", Arial, sans-serif',
            letterSpacing: '-0.02em',
          }}
        >
          {renderHeadline()}
        </h2>
      </div>

      {/* 4-column responsive grid — pt-8 ensures top badges are completely visible */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 items-stretch max-w-7xl mx-auto pt-8">
        {plans.map((plan) => (
          plan.isPopular ? (
            /* ── Obsidian Glass — Pro plan: elevated, glowing, premium ── */
            <div
              key={plan.name}
              className="group relative flex flex-col justify-between rounded-2xl overflow-visible lg:-translate-y-2 z-10"
              style={{
                background: 'linear-gradient(145deg, rgba(30,10,30,0.85) 0%, rgba(20,5,25,0.92) 100%)',
                backdropFilter: 'blur(24px) saturate(2)',
                WebkitBackdropFilter: 'blur(24px) saturate(2)',
                boxShadow: '0 0 0 1px rgba(219,39,119,0.35), 0 24px 64px -12px rgba(219,39,119,0.20), 0 8px 24px -4px rgba(0,0,0,0.50)',
                transition: 'transform 240ms cubic-bezier(0.23,1,0.32,1), box-shadow 240ms cubic-bezier(0.23,1,0.32,1)',
              }}
              onMouseEnter={(e) => {
                (e.currentTarget as HTMLElement).style.boxShadow =
                  '0 0 0 1px rgba(219,39,119,0.55), 0 32px 80px -12px rgba(219,39,119,0.30), 0 8px 24px -4px rgba(0,0,0,0.55)';
              }}
              onMouseLeave={(e) => {
                (e.currentTarget as HTMLElement).style.boxShadow =
                  '0 0 0 1px rgba(219,39,119,0.35), 0 24px 64px -12px rgba(219,39,119,0.20), 0 8px 24px -4px rgba(0,0,0,0.50)';
              }}
            >
              {/* Ambient diffuse glow behind card */}
              <div
                className="absolute -top-6 left-1/2 -translate-x-1/2 w-3/4 h-24 rounded-full pointer-events-none"
                style={{
                  background: 'radial-gradient(ellipse, rgba(219,39,119,0.20) 0%, transparent 70%)',
                  filter: 'blur(20px)',
                }}
              />
              {/* Top light-catching edge (brighter for Pro) */}
              <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/30 to-transparent pointer-events-none" />

              {/* Popular Badge */}
              <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 z-30">
                <Badge className="bg-background/90 backdrop-blur-md text-foreground dark:text-white px-3.5 py-1 text-xs font-semibold tracking-wide border border-primary/40 shadow-xs rounded-full flex items-center gap-1.5">
                  <Sparkles className="size-3 text-primary" /> {popularText}
                </Badge>
              </div>

              {/* Header */}
              <div className="pt-8 pb-4 px-5">
                <div className="flex items-center justify-between mb-2">
                  <span
                    className="text-xl font-bold text-white font-serif font-heading"
                    style={{ fontFamily: '"Playfair Display", var(--font-playfair), Georgia, serif', letterSpacing: '-0.01em' }}
                  >
                    {plan.name}
                  </span>
                  <Crown className="size-5 text-amber-400" />
                </div>
                <p className="text-xs text-white/60 mt-1 min-h-[2.5rem] leading-relaxed">{plan.description}</p>
                <div className="pt-4 pb-2 border-b border-white/10 flex items-baseline gap-1">
                  <span className="text-3xl sm:text-4xl font-extrabold text-white" style={{ letterSpacing: '-0.03em' }}>
                    {plan.price}
                  </span>
                  <span className="text-xs text-white/50 font-medium">{plan.period}</span>
                </div>
              </div>

              {/* Features */}
              <div className="px-5 flex-1">
                <p className="text-xs font-semibold text-white/60 mb-3 uppercase tracking-wider font-mono">
                  {benefitsIncludedText}
                </p>
                <div className="space-y-2.5">
                  {plan.features.map((feature) => (
                    <div key={feature} className="flex items-start gap-2.5 text-xs text-white/90">
                      <div className="flex size-4 items-center justify-center rounded-full bg-primary/25 text-primary shrink-0 mt-0.5">
                        <Check className="size-3 stroke-[2.5]" />
                      </div>
                      <span className="leading-5">{feature}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* CTA Button — Pro */}
              <div className="px-5 pt-5 pb-6">
                <Button
                  asChild
                  className="w-full font-bold h-11 rounded-xl text-sm text-primary-foreground bg-primary hover:bg-primary/90 border border-primary/40 ring-1 ring-primary/30 shadow-md shadow-primary/25 active:scale-[0.98]"
                  style={{
                    transition: 'transform 160ms cubic-bezier(0.23,1,0.32,1), box-shadow 160ms cubic-bezier(0.23,1,0.32,1), filter 160ms cubic-bezier(0.23,1,0.32,1)',
                  }}
                >
                  <Link href={plan.buttonHref} className="flex items-center justify-center gap-1.5">
                    <span>{plan.buttonText}</span>
                    <ArrowRight className="size-4" />
                  </Link>
                </Button>
              </div>
            </div>
          ) : (
            /* ── Standard frosted glass card — Free / Starter / Business ── */
            <div
              key={plan.name}
              className="group relative flex flex-col justify-between rounded-2xl border border-white/[0.07] bg-card/55 overflow-hidden shadow-xs"
              style={{
                backdropFilter: 'blur(20px) saturate(1.8)',
                WebkitBackdropFilter: 'blur(20px) saturate(1.8)',
                transition: 'transform 240ms cubic-bezier(0.23,1,0.32,1), box-shadow 240ms cubic-bezier(0.23,1,0.32,1), border-color 240ms cubic-bezier(0.23,1,0.32,1)',
              }}
              onMouseEnter={(e) => {
                (e.currentTarget as HTMLElement).style.transform = 'translateY(-3px)';
                (e.currentTarget as HTMLElement).style.boxShadow = '0 12px 32px -6px rgba(0,0,0,0.22), 0 0 0 1px rgba(219,39,119,0.15)';
                (e.currentTarget as HTMLElement).style.borderColor = 'rgba(219,39,119,0.20)';
              }}
              onMouseLeave={(e) => {
                (e.currentTarget as HTMLElement).style.transform = 'translateY(0)';
                (e.currentTarget as HTMLElement).style.boxShadow = 'none';
                (e.currentTarget as HTMLElement).style.borderColor = 'rgba(255,255,255,0.07)';
              }}
            >
              {/* Top edge highlight */}
              <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/12 to-transparent pointer-events-none" />

              {/* Header */}
              <div className="pt-7 pb-4 px-5">
                <div className="flex items-center justify-between mb-2">
                  <span
                    className="text-xl font-bold text-foreground font-serif font-heading"
                    style={{ fontFamily: '"Playfair Display", var(--font-playfair), Georgia, serif', letterSpacing: '-0.01em' }}
                  >
                    {plan.name}
                  </span>
                  <Zap className="size-4 text-muted-foreground/50" />
                </div>
                <p className="text-xs text-muted-foreground mt-1 min-h-[2.5rem] leading-relaxed">{plan.description}</p>
                <div className="pt-4 pb-2 border-b border-border/40 flex items-baseline gap-1">
                  <span className="text-3xl sm:text-4xl font-extrabold text-foreground" style={{ letterSpacing: '-0.03em' }}>
                    {plan.price}
                  </span>
                  <span className="text-xs text-muted-foreground font-medium">{plan.period}</span>
                </div>
              </div>

              {/* Features */}
              <div className="px-5 flex-1">
                <p className="text-xs font-semibold text-foreground/70 mb-3 uppercase tracking-wider font-mono">
                  {benefitsIncludedText}
                </p>
                <div className="space-y-2.5">
                  {plan.features.map((feature) => (
                    <div key={feature} className="flex items-start gap-2.5 text-xs text-foreground/85">
                      <div className="flex size-4 items-center justify-center rounded-full bg-primary/10 text-primary shrink-0 mt-0.5">
                        <Check className="size-3 stroke-[2.5]" />
                      </div>
                      <span className="leading-5">{feature}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* CTA Button */}
              <div className="px-5 pt-5 pb-6">
                <Button
                  asChild
                  variant="outline"
                  className="w-full font-bold h-11 rounded-xl text-sm border-border/70 hover:bg-muted/60 active:scale-[0.98]"
                  style={{ transition: 'transform 160ms cubic-bezier(0.23,1,0.32,1), background-color 160ms cubic-bezier(0.23,1,0.32,1)' }}
                >
                  <Link href={plan.buttonHref} className="flex items-center justify-center gap-1.5">
                    <span>{plan.buttonText}</span>
                    <ArrowRight className="size-4" />
                  </Link>
                </Button>
              </div>
            </div>
          )
        ))}
      </div>

      {/* Guarantee note */}
      <div className="mt-10 flex flex-wrap items-center justify-center gap-6 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <ShieldCheck className="size-4 text-emerald-400" />
          <span>{locale === 'vi' ? 'Bảo lưu quyền sở hữu bản quyền 100%' : '100% Commercial rights guaranteed'}</span>
        </span>
        <span>•</span>
        <span>{locale === 'vi' ? 'Hủy hoặc chuyển đổi gói bất kỳ lúc nào' : 'Cancel or switch plans anytime'}</span>
        <span>•</span>
        <span>{locale === 'vi' ? 'Hỗ trợ thanh toán bảo mật & đa phương thức' : 'Secure international & local payment methods'}</span>
      </div>
    </section>
  );
};
