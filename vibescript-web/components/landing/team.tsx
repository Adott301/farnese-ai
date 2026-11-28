'use client';

import React from "react";
import Image from "next/image";
import Link from "next/link";
import GithubIcon from "./icons/github-icon";
import LinkedInIcon from "./icons/linkedin-icon";
import XIcon from "./icons/x-icon";
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from "./ui/card";

interface TeamMember {
  imageUrl: string;
  name: string;
  role: string;
  socials: { name: string; url: string }[];
}

const teamList: TeamMember[] = [
  {
    imageUrl: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?q=80&w=400&auto=format&fit=crop",
    name: "Hoàng Long",
    role: "Founder & AI Audio Engineer",
    socials: [
      { name: "Github", url: "#" },
      { name: "LinkedIn", url: "#" },
      { name: "X", url: "#" },
    ],
  },
  {
    imageUrl: "https://images.unsplash.com/photo-1517841905240-472988babdf9?q=80&w=400&auto=format&fit=crop",
    name: "Mai Linh",
    role: "Lead UI/UX & Product Designer",
    socials: [
      { name: "LinkedIn", url: "#" },
      { name: "X", url: "#" },
    ],
  },
  {
    imageUrl: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?q=80&w=400&auto=format&fit=crop",
    name: "Tuấn Anh",
    role: "Audio DSP & Voice Model Specialist",
    socials: [
      { name: "Github", url: "#" },
      { name: "LinkedIn", url: "#" },
    ],
  },
  {
    imageUrl: "https://images.unsplash.com/photo-1573497019940-1c28c88b4f3e?q=80&w=400&auto=format&fit=crop",
    name: "Bảo Ngọc",
    role: "Community & Content Strategist",
    socials: [
      { name: "LinkedIn", url: "#" },
      { name: "X", url: "#" },
    ],
  },
];

export const TeamSection = () => {
  return (
    <section id="team" className="container mx-auto px-4 sm:px-8 max-w-7xl py-20 sm:py-28">
      <div className="text-center max-w-3xl mx-auto mb-16">
        <span className="text-xs font-mono uppercase tracking-[0.2em] text-primary font-bold">
          Đội ngũ phát triển
        </span>
        <h2 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-foreground mt-2 mb-4">
          Những người kiến tạo FARNESE.AI
        </h2>
        <p className="text-base sm:text-lg text-muted-foreground leading-relaxed">
          Đội ngũ chuyên gia đam mê công nghệ trí tuệ nhân tạo, âm nhạc và nghệ thuật phát thanh.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
        {teamList.map(({ imageUrl, name, role, socials }, index) => (
          <Card key={index} className="bg-card/70 border-border/70 overflow-hidden group/card hover:border-primary/40 transition">
            <CardHeader className="p-0">
              <div className="relative aspect-square w-full overflow-hidden bg-muted">
                <Image
                  src={imageUrl}
                  alt={name}
                  width={320}
                  height={320}
                  className="size-full object-cover grayscale group-hover/card:grayscale-0 group-hover/card:scale-105 transition-all duration-300"
                />
              </div>
            </CardHeader>
            <CardContent className="p-5 pb-2">
              <CardTitle className="text-lg font-bold text-foreground">{name}</CardTitle>
              <p className="text-xs text-muted-foreground mt-1">{role}</p>
            </CardContent>
            <CardFooter className="p-5 pt-2 flex items-center gap-3 text-muted-foreground">
              {socials.map((s, i) => (
                <Link key={i} href={s.url} className="hover:text-primary transition-colors">
                  {s.name === "Github" && <GithubIcon className="size-4" />}
                  {s.name === "LinkedIn" && <LinkedInIcon className="size-4" />}
                  {s.name === "X" && <XIcon className="size-3.5" />}
                </Link>
              ))}
            </CardFooter>
          </Card>
        ))}
      </div>
    </section>
  );
};

