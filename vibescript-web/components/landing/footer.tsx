'use client';

import React from "react";
import Link from "next/link";
import Image from "next/image";
import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";

export const FooterSection = () => {
  const params = useParams();
  const locale = (params?.locale as string) || 'vi';

  let tLanding: ((key: string) => string) | null = null;
  try {
    tLanding = useTranslations('Landing');
  } catch {
    // Fallback nếu render ngoài ngữ cảnh NextIntl
  }

  const tagline = tLanding
    ? tLanding('footer.tagline')
    : 'Nền tảng sáng tạo kịch bản radio, podcast và lồng tiếng tự động ứng dụng trí tuệ nhân tạo Gemini AI.';
  const productsTitle = tLanding ? tLanding('footer.products') : 'Sản phẩm';
  const studioText = tLanding ? tLanding('footer.studio') : 'Podcast Studio';
  const libraryText = tLanding ? tLanding('footer.library') : 'Thư viện Script';
  const featuresText = tLanding ? tLanding('footer.features') : 'Tính năng';
  const pricingText = tLanding ? tLanding('footer.pricing') : 'Bảng giá';

  const resourcesTitle = tLanding ? tLanding('footer.resources') : 'Tài nguyên';
  const faqText = tLanding ? tLanding('footer.faq') : 'Hỏi đáp (FAQ)';
  const contactText = tLanding ? tLanding('footer.contact') : 'Hỗ trợ kỹ thuật';

  const legalTitle = tLanding ? tLanding('footer.legal') : 'Chính sách';
  const termsText = tLanding ? tLanding('footer.terms') : 'Điều khoản sử dụng';
  const privacyText = tLanding ? tLanding('footer.privacy') : 'Chính sách bảo mật';
  const rightsText = tLanding ? tLanding('footer.allRightsReserved') : 'Tất cả quyền được bảo lưu.';

  return (
    <footer id="footer" className="relative z-10 container mx-auto px-4 sm:px-8 max-w-7xl py-8 sm:py-12">
      {/* Frosted glass footer container */}
      <div
        className="relative rounded-3xl overflow-hidden border border-white/[0.07] bg-card/55 p-6 sm:p-10 shadow-xs"
        style={{
          backdropFilter: 'blur(20px) saturate(1.8)',
          WebkitBackdropFilter: 'blur(20px) saturate(1.8)',
          boxShadow: '0 4px 24px -4px rgba(0,0,0,0.15)',
        }}
      >
        {/* Top light-catching edge */}
        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/15 to-transparent pointer-events-none" />

        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-8">
          {/* Brand Info */}
          <div className="col-span-2">
            <Link
              href={`/${locale}`}
              className="flex items-center gap-2.5 font-bold tracking-tight mb-4 group"
            >
              <Image
                src="/logo.png"
                alt="FARNESE.AI Logo"
                width={36}
                height={36}
                className="size-9 rounded-xl object-cover shadow-sm ring-1 ring-border/50"
                style={{ transition: 'transform 160ms cubic-bezier(0.23,1,0.32,1)' }}
              />
              <span
                className="text-xl font-bold font-serif font-heading tracking-tight text-foreground"
                style={{ fontFamily: '"Playfair Display", var(--font-playfair), Georgia, serif', letterSpacing: '-0.01em' }}
              >
                FARNESE.AI
              </span>
            </Link>
            <p className="text-sm text-muted-foreground leading-relaxed max-w-sm mb-4">
              {tagline}
            </p>
          </div>

          {/* Column 1: Sản phẩm */}
          <div className="flex flex-col gap-2.5 text-xs sm:text-sm">
            <h4 className="font-bold text-foreground mb-1 text-sm tracking-tight">
              {productsTitle}
            </h4>
            <Link
              href={`/${locale}/generator/radio`}
              className="text-muted-foreground/80 hover:text-foreground transition-colors duration-150"
            >
              {studioText}
            </Link>
            <Link
              href={`/${locale}/library`}
              className="text-muted-foreground/80 hover:text-foreground transition-colors duration-150"
            >
              {libraryText}
            </Link>
            <a
              href="#features"
              className="text-muted-foreground/80 hover:text-foreground transition-colors duration-150"
            >
              {featuresText}
            </a>
            <a
              href="#pricing"
              className="text-muted-foreground/80 hover:text-foreground transition-colors duration-150"
            >
              {pricingText}
            </a>
          </div>

          {/* Column 2: Tài nguyên */}
          <div className="flex flex-col gap-2.5 text-xs sm:text-sm">
            <h4 className="font-bold text-foreground mb-1 text-sm tracking-tight">
              {resourcesTitle}
            </h4>
            <a
              href="#faq"
              className="text-muted-foreground/80 hover:text-foreground transition-colors duration-150"
            >
              {faqText}
            </a>
            <a
              href="#contact"
              className="text-muted-foreground/80 hover:text-foreground transition-colors duration-150"
            >
              {contactText}
            </a>
            <a
              href="https://discord.com"
              target="_blank"
              rel="noreferrer"
              className="text-muted-foreground/80 hover:text-foreground transition-colors duration-150"
            >
              Discord Community
            </a>
          </div>

          {/* Column 3: Chính sách */}
          <div className="flex flex-col gap-2.5 text-xs sm:text-sm">
            <h4 className="font-bold text-foreground mb-1 text-sm tracking-tight">
              {legalTitle}
            </h4>
            <Link
              href={`/${locale}/terms`}
              className="text-muted-foreground/80 hover:text-foreground transition-colors duration-150"
            >
              {termsText}
            </Link>
            <Link
              href={`/${locale}/privacy`}
              className="text-muted-foreground/80 hover:text-foreground transition-colors duration-150"
            >
              {privacyText}
            </Link>
          </div>
        </div>

        {/* Soft separator */}
        <div
          className="my-8 h-px w-full"
          style={{
            background: 'linear-gradient(to right, transparent, rgba(255,255,255,0.08) 20%, rgba(255,255,255,0.08) 80%, transparent)',
          }}
        />

        {/* Bottom bar */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-muted-foreground/70">
          <p className="font-medium">
            © {new Date().getFullYear()} FARNESE.AI Inc.{' '}
            <span className="text-muted-foreground/50">{rightsText}</span>
          </p>
          <div className="flex items-center gap-6">
            <Link
              href={`/${locale}/terms`}
              className="hover:text-foreground transition-colors duration-150"
            >
              {termsText}
            </Link>
            <Link
              href={`/${locale}/privacy`}
              className="hover:text-foreground transition-colors duration-150"
            >
              {privacyText}
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
};
