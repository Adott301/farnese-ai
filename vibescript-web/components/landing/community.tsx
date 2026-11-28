'use client';

import React from "react";
import DiscordIcon from "./icons/discord-icon";
import { Button } from "./ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "./ui/card";

export const CommunitySection = () => {
  return (
    <section id="community" className="container mx-auto px-4 sm:px-8 max-w-7xl py-10 sm:py-14">
      <div className="relative rounded-3xl border border-border/70 bg-card/60 backdrop-blur-xl p-6 sm:p-10 text-center overflow-hidden shadow-lg">
        {/* Subtle diffuse glow */}
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-96 h-96 bg-primary/10 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 max-w-2xl mx-auto flex flex-col items-center">
          <div className="flex size-16 items-center justify-center rounded-2xl bg-[#5865F2] text-white shadow-md shadow-[#5865F2]/20 mb-6">
            <DiscordIcon className="size-8" />
          </div>

          <h2
            className="text-3xl sm:text-5xl font-extrabold tracking-tight text-foreground font-serif font-heading"
            style={{ fontFamily: '"Playfair Display", var(--font-playfair), Georgia, serif', letterSpacing: '-0.01em' }}
          >
            Tham gia cộng đồng{' '}
            <span className="italic font-normal text-foreground">
              FARNESE.AI
            </span>
          </h2>

          <p className="mt-4 text-base sm:text-lg text-muted-foreground leading-relaxed">
            Kết nối với hàng nghìn nhà sáng tạo, chia sẻ những kịch bản radio đặc sắc, cập nhật tính năng mới nhất và nhận hỗ trợ trực tiếp từ đội ngũ phát triển! 🎙️
          </p>

          <div className="mt-8 flex flex-col sm:flex-row items-center gap-4">
            <Button asChild size="lg" className="font-bold bg-[#5865F2] hover:bg-[#4752C4] text-white shadow-md shadow-[#5865F2]/30 px-8">
              <a href="https://discord.com" target="_blank" rel="noreferrer">
                Tham gia Discord ngay
              </a>
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
};

