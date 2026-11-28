'use client';

import React, { useState } from "react";
import { Star, ChevronLeft, ChevronRight } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "./ui/avatar";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "./ui/card";
import { Button } from "./ui/button";

interface ReviewItem {
  image: string;
  name: string;
  role: string;
  comment: string;
  rating: number;
}

const reviewList: ReviewItem[] = [
  {
    image: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?q=80&w=200&auto=format&fit=crop",
    name: "Minh Anh",
    role: "Podcast Host @ ChillVibes",
    comment: "FARNESE.AI giúp mình tiết kiệm hàng giờ viết kịch bản mỗi tuần. Giọng đọc AI tự nhiên đến mức khán giả không nhận ra là máy đọc!",
    rating: 5,
  },
  {
    image: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?q=80&w=200&auto=format&fit=crop",
    name: "Quốc Tuấn",
    role: "Audio Producer & YouTuber",
    comment: "Khả năng ghép nhạc nền tự động và xuất file WAV 16-bit chuẩn phòng thu thật sự là cứu tinh cho các dự án tản văn âm nhạc của mình.",
    rating: 5,
  },
  {
    image: "https://images.unsplash.com/photo-1517841905240-472988babdf9?q=80&w=200&auto=format&fit=crop",
    name: "Thảo Vy",
    role: "Content Creator TikTok",
    comment: "Tính năng xuất Video kèm phụ đề tự động siêu tiện lợi! Chỉ cần tải về là có thể đăng ngay lên kênh TikTok và Reels mà không cần dựng lại.",
    rating: 5,
  },
  {
    image: "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?q=80&w=200&auto=format&fit=crop",
    name: "Đăng Khoa",
    role: "Radio Producer",
    comment: "Whisper VAD lọc tạp âm bài hát cực tốt, trích xuất lyrics chuẩn xác và không bị ảo giác lặp từ như các công cụ khác.",
    rating: 5,
  },
];

export const TestimonialSection = () => {
  const [currentIndex, setCurrentIndex] = useState(0);

  const prevSlide = () => {
    setCurrentIndex((prev) => (prev === 0 ? reviewList.length - 1 : prev - 1));
  };

  const nextSlide = () => {
    setCurrentIndex((prev) => (prev === reviewList.length - 1 ? 0 : prev + 1));
  };

  return (
    <section id="testimonials" className="container mx-auto px-4 sm:px-8 max-w-7xl py-12 sm:py-16">
      <div className="text-center max-w-3xl mx-auto mb-10 sm:mb-12">
        <span className="text-xs font-mono uppercase tracking-[0.2em] text-primary font-bold">
          Đánh giá từ cộng đồng
        </span>
        <h2 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-foreground mt-2 mb-4">
          Được tin dùng bởi hơn 1,000+ nhà sáng tạo
        </h2>
        <p className="text-base sm:text-lg text-muted-foreground leading-relaxed">
          Lắng nghe những chia sẻ thực tế từ các podcaster, nhà sáng tạo nội dung và nghệ sĩ âm thanh.
        </p>
      </div>

      <div className="max-w-4xl mx-auto">
        {/* Review Card */}
        <div className="grid md:grid-cols-2 gap-6">
          {reviewList.slice(currentIndex, currentIndex + 2).concat(
            currentIndex + 2 > reviewList.length
              ? reviewList.slice(0, (currentIndex + 2) % reviewList.length)
              : []
          ).slice(0, 2).map((review) => (
            <Card key={review.name} className="bg-card/70 border-border/70 p-6 flex flex-col justify-between">
              <div>
                <div className="flex gap-1 mb-4">
                  {[...Array(review.rating)].map((_, i) => (
                    <Star key={i} className="size-4 fill-amber-400 text-amber-400" />
                  ))}
                </div>
                <p className="text-sm sm:text-base text-foreground/90 italic leading-relaxed mb-6">
                  &ldquo;{review.comment}&rdquo;
                </p>
              </div>

              <div className="flex items-center gap-3.5 pt-4 border-t border-border/50">
                <Avatar className="size-11">
                  <AvatarImage src={review.image} alt={review.name} />
                  <AvatarFallback>{review.name.slice(0, 2)}</AvatarFallback>
                </Avatar>
                <div>
                  <h4 className="text-sm font-bold text-foreground">{review.name}</h4>
                  <p className="text-xs text-muted-foreground">{review.role}</p>
                </div>
              </div>
            </Card>
          ))}
        </div>

        {/* Carousel Navigation */}
        <div className="flex items-center justify-center gap-3 mt-8">
          <Button
            variant="outline"
            size="icon"
            onClick={prevSlide}
            aria-label="Previous testimonial"
            className="rounded-full"
          >
            <ChevronLeft className="size-4" />
          </Button>
          <span className="text-xs font-mono text-muted-foreground">
            {currentIndex + 1} / {reviewList.length}
          </span>
          <Button
            variant="outline"
            size="icon"
            onClick={nextSlide}
            aria-label="Next testimonial"
            className="rounded-full"
          >
            <ChevronRight className="size-4" />
          </Button>
        </div>
      </div>
    </section>
  );
};

