'use client';

import React from "react";
import { useTranslations } from "next-intl";
import { 
  FileText, Sliders, Edit3, Headphones, 
  Music, DownloadCloud 
} from "lucide-react";
import { AmbientGlow } from "./ui/AmbientGlow";

export const FeaturesSection = () => {
  let tLanding: ((key: string) => string) | null = null;
  try {
    tLanding = useTranslations('Landing');
  } catch {
    // Fallback nếu render ngoài ngữ cảnh NextIntl
  }

  const headline = tLanding ? tLanding('features.headline') : 'Công nghệ tiên phong cho nội dung phát thanh';

  const featureList = [
    {
      id: 'feature-lyrics',
      icon: FileText,
      title: tLanding ? tLanding('features.item1Title') : 'Trích xuất Lyrics từ YouTube',
      description: tLanding
        ? tLanding('features.item1Desc')
        : 'Nhập link YouTube để tự động lấy lời bài hát và lọc bỏ tạp âm, tiếng vỗ tay hay ảo giác âm thanh nhờ Whisper VAD.',
    },
    {
      icon: Sliders,
      title: tLanding ? tLanding('features.item2Title') : 'Tùy biến Mood & Phong cách',
      description: tLanding
        ? tLanding('features.item2Desc')
        : 'Lựa chọn tâm trạng (Melancholic, Uplifting, Chill...), phong cách tự sự (R&B Soul, Acoustic...) và độ dài mong muốn.',
    },
    {
      id: 'feature-voiceover',
      icon: Edit3,
      title: tLanding ? tLanding('features.item3Title') : 'Trình biên tập On-Air Tiptap',
      description: tLanding
        ? tLanding('features.item3Desc')
        : 'Chỉnh sửa trực tiếp kịch bản ngay trên giao diện với bộ đếm ký tự 3000 từ, tự động lưu và làm nổi bật câu dẫn.',
    },
    {
      icon: Headphones,
      title: tLanding ? tLanding('features.item4Title') : 'Nghe thử Preview Miễn phí',
      description: tLanding
        ? tLanding('features.item4Desc')
        : 'Nghe thử bản hòa âm giọng đọc và nhạc nền không giới hạn trước khi quyết định tải xuống file chính thức.',
    },
    {
      icon: Music,
      title: tLanding ? tLanding('features.item5Title') : 'Thư viện Nhạc nền Podcast',
      description: tLanding
        ? tLanding('features.item5Desc')
        : 'Kho nhạc nền đa dạng thể loại được tối ưu hóa cho radio podcast, dễ dàng điều chỉnh âm lượng nền (audio ducking).',
    },
    {
      id: 'feature-video',
      icon: DownloadCloud,
      title: tLanding ? tLanding('features.item6Title') : 'Xuất file MP3, WAV & MP4',
      description: tLanding
        ? tLanding('features.item6Desc')
        : 'Tải file âm thanh nén MP3 hoặc âm thanh chất lượng phòng thu 16-bit PCM WAV cùng video MP4 đồng bộ phụ đề.',
    },
  ];

  return (
    <section id="features" className="relative z-10 scroll-mt-20 container mx-auto px-4 sm:px-8 max-w-7xl py-12 sm:py-16">
      <div className="relative text-center max-w-3xl mx-auto mb-10 sm:mb-12">
        <AmbientGlow color="blue" size="md" position="center" className="-translate-y-4" opacity={0.25} />
        <h2
          className="text-3xl sm:text-5xl font-extrabold text-foreground mb-0 leading-[1.2] font-serif font-heading tracking-tight"
          style={{ fontFamily: '"Playfair Display", var(--font-playfair), Georgia, serif', letterSpacing: '-0.015em' }}
        >
          {headline}
        </h2>
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
        {featureList.map(({ id, icon: Icon, title, description }) => (
          /* Frosted glass card: backdrop-blur + semi-transparent bg + hover lift */
          <div
            key={title}
            id={id}
            className={`group relative flex flex-col rounded-2xl border border-black/[0.08] dark:border-white/[0.08] bg-card/60 p-6 overflow-hidden shadow-xs transition-all duration-300 ${
              id ? 'scroll-mt-24 target:ring-2 target:ring-primary/60 target:border-primary/40 target:shadow-[0_0_30px_rgba(219,39,119,0.25)]' : ''
            }`}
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
            {/* Subtle top-edge highlight (Apple light-catching) */}
            <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/15 to-transparent pointer-events-none" />

            {/* Premium Icon container */}
            <div className="mb-4 flex size-12 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-pink-50 to-pink-100 dark:from-pink-950/60 dark:to-pink-900/40 border border-pink-200/70 dark:border-pink-500/25 ring-1 ring-pink-500/10 shadow-[inset_0_1px_2px_rgba(255,255,255,0.7),0_2px_8px_rgba(236,72,153,0.08)] dark:shadow-[inset_0_1px_1px_rgba(255,255,255,0.12),0_4px_12px_rgba(236,72,153,0.18)] transition-all duration-300 group-hover:scale-110 group-hover:from-pink-100 group-hover:to-pink-200 dark:group-hover:from-pink-900/80 dark:group-hover:to-pink-800/60 group-hover:shadow-[inset_0_1px_2px_rgba(255,255,255,0.8),0_6px_16px_rgba(236,72,153,0.2)]">
              <Icon
                className="size-6 text-pink-600 dark:text-pink-400 transition-transform duration-300 group-hover:rotate-6"
                strokeWidth={2.5}
              />
            </div>

            {/* Title */}
            <h3
              className="text-lg font-bold text-foreground mb-2 leading-snug font-serif font-heading"
              style={{ fontFamily: '"Playfair Display", var(--font-playfair), Georgia, serif', letterSpacing: '-0.01em', lineHeight: '1.3' }}
            >
              {title}
            </h3>

            {/* Description */}
            <p className="text-sm text-muted-foreground leading-relaxed flex-1">
              {description}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
};
