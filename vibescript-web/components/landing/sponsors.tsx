'use client';

import React from "react";
import { Sparkles, Radio, Cpu, Music, Mic2, Layers, Zap } from "lucide-react";

interface SponsorItem {
  icon: React.ComponentType<{ className?: string }>;
  name: string;
}

const sponsors: SponsorItem[] = [
  { icon: Cpu,      name: "Google Gemini AI" },
  { icon: Mic2,     name: "ElevenLabs Voice" },
  { icon: Radio,    name: "Whisper VAD Tech" },
  { icon: Music,    name: "Studio SoundFX"   },
  { icon: Layers,   name: "Multi-Track Mixer" },
  { icon: Zap,      name: "Supabase Fast-DB" },
];

export const SponsorsSection = () => {
  return (
    <section id="sponsors" className="container mx-auto px-4 sm:px-8 max-w-7xl py-12 sm:py-16">
      <div className="text-center mb-8">
        <p className="text-xs font-mono uppercase tracking-[0.2em] text-muted-foreground/70">
          Được hỗ trợ bởi các công nghệ AI tiên tiến hàng đầu
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-4 sm:gap-8">
        {sponsors.map(({ icon: Icon, name }) => (
          <div
            key={name}
            className="flex items-center gap-2.5 rounded-2xl border border-border/60 bg-muted/30 hover:bg-muted/60 px-4 py-2.5 transition duration-200"
          >
            <Icon className="size-4 text-primary shrink-0" />
            <span className="text-sm font-semibold text-foreground/80">{name}</span>
          </div>
        ))}
      </div>
    </section>
  );
};

