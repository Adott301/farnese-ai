'use client';

import React from "react";
import { useTranslations } from "next-intl";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "./ui/accordion";
import { AmbientGlow } from "./ui/AmbientGlow";

export const FAQSection = () => {
  let tLanding: ((key: string) => string) | null = null;
  try {
    tLanding = useTranslations('Landing');
  } catch {
    // Fallback nếu render ngoài ngữ cảnh NextIntl
  }

  const headline = tLanding ? tLanding('faq.headline') : 'Câu hỏi thường gặp';

  const FAQList = [
    {
      question: tLanding ? tLanding('faq.q1') : 'FARNESE.AI là gì và hoạt động như thế nào?',
      answer: tLanding
        ? tLanding('faq.a1')
        : 'FARNESE.AI là nền tảng sáng tạo nội dung audio thông minh ứng dụng trí tuệ nhân tạo Gemini AI và công nghệ xử lý âm thanh chuyên sâu. Bạn chỉ cần dán liên kết bài hát YouTube hoặc tải lên file âm thanh: hệ thống sẽ tự động tách lời (lyrics), viết kịch bản phát sóng đầy chất thơ, lồng tiếng voice-over truyền cảm và hòa âm với nhạc nền tạo thành một tập podcast hoàn chỉnh chỉ trong vài giây.',
      value: "item-1",
    },
    {
      question: tLanding ? tLanding('faq.q2') : 'Tôi có được nghe thử (Preview) trước khi nâng cấp gói không?',
      answer: tLanding
        ? tLanding('faq.a2')
        : 'Hoàn toàn CÓ! FARNESE.AI cho phép bạn nghe thử bản hòa âm kết hợp giọng đọc và nhạc nền không giới hạn số lần ngay trong trình phát Preview Player mà không tốn bất kỳ chi phí nào.',
      value: "item-2",
    },
    {
      question: tLanding ? tLanding('faq.q3') : 'Công nghệ Whisper VAD lọc ảo giác âm thanh giúp ích gì cho kịch bản?',
      answer: tLanding
        ? tLanding('faq.a3')
        : 'Whisper VAD (Voice Activity Detection) phân tích chính xác từng mili-giây có giọng người nói thực tế, tự động loại bỏ các đoạn nhạc dạo, tiếng chim hót, tiếng cười hay tiếng ồn môi trường. Nhờ đó, kịch bản trích xuất đạt độ chính xác cao và loại trừ triệt để hiện tượng Whisper bị ảo giác lặp lại các từ ngữ vô nghĩa.',
      value: "item-3",
    },
    {
      question: tLanding ? tLanding('faq.q4') : 'Tôi có quyền sở hữu thương mại đối với file âm thanh và video xuất ra không?',
      answer: tLanding
        ? tLanding('faq.a4')
        : 'Có! Tất cả các file âm thanh (MP3, WAV) và video (MP4) được tạo ra từ FARNESE.AI đều thuộc toàn quyền sở hữu của bạn. Bạn được phép xuất bản tự do trên Spotify, Apple Podcasts, YouTube, TikTok, Facebook Reels hoặc sử dụng trong các chiến dịch thương mại.',
      value: "item-4",
    },
    {
      question: tLanding ? tLanding('faq.q5') : 'Tính năng xuất Video Podcast kèm phụ đề hoạt động ra sao?',
      answer: tLanding
        ? tLanding('faq.a5')
        : 'Khi lựa chọn stock video nền trong thư viện, FARNESE.AI sẽ tự động render video MP4 chất lượng cao kết hợp phụ đề đồng bộ chuẩn xác với từng câu chữ của giọng đọc AI. Video sau khi tải về có thể đăng tải ngay lên mạng xã hội mà không cần qua phần mềm chỉnh sửa video bên ngoài.',
      value: "item-5",
    },
    {
      question: tLanding ? tLanding('faq.q6') : 'Chính sách hủy hoặc nâng cấp gói thành viên như thế nào?',
      answer: tLanding
        ? tLanding('faq.a6')
        : 'Bạn có thể tự do nâng cấp, chuyển đổi hoặc hủy gói dịch vụ bất kỳ lúc nào trực tiếp trong phần Cài đặt tài khoản. Sau khi hủy, bạn vẫn giữ nguyên toàn bộ quyền lợi của gói cho đến hết chu kỳ thanh toán hiện tại mà không có bất kỳ khoản phí phát sinh nào.',
      value: "item-6",
    },
    {
      question: tLanding ? tLanding('faq.q7') : 'Nếu gặp vấn đề kỹ thuật hoặc cần hỗ trợ thanh toán, tôi có thể liên hệ ở đâu?',
      answer: tLanding
        ? tLanding('faq.a7')
        : 'Đội ngũ FARNESE.AI luôn sẵn sàng hỗ trợ bạn qua kênh Discord cộng đồng chính thức, form liên hệ trực tuyến trên website hoặc email hỗ trợ: vuogdat123@gmail.com. Mọi yêu cầu sẽ được phản hồi trong vòng 24 giờ làm việc.',
      value: "item-7",
    },
  ];

  return (
    <section id="faq" className="relative z-10 scroll-mt-20 container mx-auto px-4 sm:px-8 max-w-4xl py-12 sm:py-16">
      <div className="relative text-center max-w-2xl mx-auto mb-10 sm:mb-12">
        {/* Ambient Glow behind Section Headline */}
        <AmbientGlow color="blue" size="md" position="center" className="-translate-y-4" opacity={0.20} />

        <h2
          className="text-3xl sm:text-5xl font-extrabold text-foreground mb-0 leading-[1.2] font-serif font-heading tracking-tight"
          style={{ fontFamily: '"Playfair Display", var(--font-playfair), Georgia, serif', letterSpacing: '-0.015em' }}
        >
          {headline}
        </h2>
      </div>

      <Accordion type="single" collapsible className="w-full">
        {FAQList.map(({ question, answer, value }) => (
          <AccordionItem key={value} value={value}>
            <AccordionTrigger className="text-left font-serif font-heading">{question}</AccordionTrigger>
            <AccordionContent className="text-muted-foreground leading-relaxed">{answer}</AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
    </section>
  );
};
