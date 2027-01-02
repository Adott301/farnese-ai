'use client';

import React, { useState } from "react";
import { useTranslations } from "next-intl";
import { Mail, Send, CheckCircle2 } from "lucide-react";
import { Button } from "./ui/button";
import { AmbientGlow } from "./ui/AmbientGlow";

export const ContactSection = () => {
  let tLanding: ((key: string) => string) | null = null;
  try {
    tLanding = useTranslations('Landing');
  } catch {
    // Fallback nếu render ngoài ngữ cảnh NextIntl
  }

  const headline = tLanding ? tLanding('contact.headline') : 'Kết nối với chúng tôi';
  const formTitle = tLanding ? tLanding('contact.formTitle') : 'Gửi tin nhắn';
  const formSubtitle = tLanding ? tLanding('contact.formSubtitle') : 'Điền thông tin bên dưới để bắt đầu kết nối.';
  const nameLabel = tLanding ? tLanding('contact.nameLabel') : 'Họ và tên';
  const namePlaceholder = tLanding ? tLanding('contact.namePlaceholder') : 'Nguyễn Văn A';
  const emailLabel = tLanding ? tLanding('contact.emailLabel') : 'Email liên hệ';
  const emailPlaceholder = tLanding ? tLanding('contact.emailPlaceholder') : 'ban@example.com';
  const subjectLabel = tLanding ? tLanding('contact.subjectLabel') : 'Chủ đề';
  const messageLabel = tLanding ? tLanding('contact.messageLabel') : 'Nội dung lời nhắn';
  const messagePlaceholder = tLanding ? tLanding('contact.messagePlaceholder') : 'Hãy mô tả chi tiết yêu cầu hoặc câu hỏi của bạn...';
  const sendBtn = tLanding ? tLanding('contact.sendBtn') : 'Gửi tin nhắn ngay';
  const successTitle = tLanding ? tLanding('contact.successTitle') : 'Đã mở ứng dụng gửi thư!';
  const successDesc = tLanding
    ? tLanding('contact.successDesc')
    : 'Cảm ơn bạn đã liên hệ. Chúng tôi sẽ phản hồi lại ngay sau khi nhận được thư.';
  const sendAnother = tLanding ? tLanding('contact.sendAnother') : 'Gửi tin nhắn khác';

  const defaultSubject = tLanding ? tLanding('contact.subjectCollab') : 'Hợp tác / Tư vấn sản phẩm';

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [subject, setSubject] = useState(defaultSubject);
  const [message, setMessage] = useState("");
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const mailToLink = `mailto:support@farnese.ai?subject=${encodeURIComponent(
      subject
    )}&body=${encodeURIComponent(
      `Chào FARNESE.AI Team,\n\nTên tôi là: ${name}\nEmail liên hệ: ${email}\n\nNội dung:\n${message}`
    )}`;
    window.location.href = mailToLink;
    setSubmitted(true);
  };

  return (
    <section id="contact" className="relative z-10 scroll-mt-20 container mx-auto px-4 sm:px-8 max-w-7xl py-12 sm:py-16">
      <div className="grid lg:grid-cols-2 gap-10 sm:gap-12 items-start max-w-5xl mx-auto">
        {/* Contact Info */}
        <div className="relative">
          {/* Ambient Glow behind Section Headline */}
          <AmbientGlow color="pink" size="md" position="center" className="-translate-y-6" opacity={0.22} />

          <h2
            className="text-3xl sm:text-5xl font-extrabold text-foreground mb-8 leading-[1.2] font-serif font-heading tracking-tight"
            style={{ fontFamily: '"Playfair Display", var(--font-playfair), Georgia, serif', letterSpacing: '-0.015em' }}
          >
            {headline}
          </h2>

          <div className="space-y-6">
            <div className="group inline-flex items-center gap-4 rounded-2xl border border-black/[0.06] dark:border-white/[0.08] bg-card/60 px-4 py-3.5 shadow-xs backdrop-blur-md transition-all duration-300 hover:border-pink-300/60 dark:hover:border-pink-500/30 hover:shadow-md">
              <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-pink-50 to-pink-100 dark:from-pink-950/60 dark:to-pink-900/40 border border-pink-200/70 dark:border-pink-500/25 ring-1 ring-pink-500/10 shadow-[inset_0_1px_2px_rgba(255,255,255,0.7),0_2px_8px_rgba(236,72,153,0.08)] dark:shadow-[inset_0_1px_1px_rgba(255,255,255,0.12),0_4px_12px_rgba(236,72,153,0.18)] transition-all duration-300 group-hover:scale-110 group-hover:from-pink-100 group-hover:to-pink-200 dark:group-hover:from-pink-900/80 dark:group-hover:to-pink-800/60 group-hover:shadow-[inset_0_1px_2px_rgba(255,255,255,0.8),0_6px_16px_rgba(236,72,153,0.2)]">
                <Mail
                  className="size-6 text-pink-600 dark:text-pink-400 transition-transform duration-300 group-hover:rotate-6"
                  strokeWidth={2.5}
                />
              </div>
              <div>
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Email</p>
                <p className="text-sm font-bold text-foreground">vuogdat123@gmail.com</p>
              </div>
            </div>
          </div>
        </div>

        {/* Contact Form */}
        <div
          className="relative rounded-2xl border border-white/[0.08] bg-card/60 p-6 sm:p-8 overflow-hidden shadow-xs"
          style={{
            backdropFilter: 'blur(20px) saturate(1.8)',
            WebkitBackdropFilter: 'blur(20px) saturate(1.8)',
            boxShadow: '0 8px 32px -4px rgba(0,0,0,0.20)',
          }}
        >
          {/* Top light-catching edge */}
          <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/15 to-transparent pointer-events-none" />

          <div className="pb-6">
            <h3
              className="text-xl font-bold text-foreground font-serif font-heading tracking-tight"
              style={{ fontFamily: '"Playfair Display", var(--font-playfair), Georgia, serif', letterSpacing: '-0.01em', lineHeight: '1.3' }}
            >
              {formTitle}
            </h3>
            <p className="text-xs text-muted-foreground mt-1">
              {formSubtitle}
            </p>
          </div>

          {submitted ? (
            <div className="flex flex-col items-center justify-center py-8 text-center space-y-3">
              <CheckCircle2 className="size-12 text-emerald-500 animate-in zoom-in" />
              <h4 className="text-base font-bold text-foreground">{successTitle}</h4>
              <p className="text-xs text-muted-foreground max-w-xs">
                {successDesc}
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setSubmitted(false)}
                className="mt-4 active:scale-[0.98]"
                style={{ transition: 'transform 160ms cubic-bezier(0.23,1,0.32,1)' }}
              >
                {sendAnother}
              </Button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-foreground/90 mb-1.5">
                    {nameLabel}
                  </label>
                  <input
                    type="text"
                    required
                    placeholder={namePlaceholder}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full rounded-xl border border-input bg-background/80 px-3.5 py-2.5 text-xs text-foreground outline-none resize-none"
                    style={{
                      transition: 'border-color 200ms cubic-bezier(0.23,1,0.32,1), box-shadow 200ms cubic-bezier(0.23,1,0.32,1)',
                    }}
                    onFocus={(e) => {
                      e.target.style.borderColor = 'var(--primary)';
                      e.target.style.boxShadow = '0 0 0 3px rgba(219,39,119,0.15)';
                    }}
                    onBlur={(e) => {
                      e.target.style.borderColor = '';
                      e.target.style.boxShadow = 'none';
                    }}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-foreground/90 mb-1.5">
                    {emailLabel}
                  </label>
                  <input
                    type="email"
                    required
                    placeholder={emailPlaceholder}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded-xl border border-input bg-background/80 px-3.5 py-2.5 text-xs text-foreground outline-none"
                    style={{
                      transition: 'border-color 200ms cubic-bezier(0.23,1,0.32,1), box-shadow 200ms cubic-bezier(0.23,1,0.32,1)',
                    }}
                    onFocus={(e) => {
                      e.target.style.borderColor = 'var(--primary)';
                      e.target.style.boxShadow = '0 0 0 3px rgba(219,39,119,0.15)';
                    }}
                    onBlur={(e) => {
                      e.target.style.borderColor = '';
                      e.target.style.boxShadow = 'none';
                    }}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-foreground/90 mb-1.5">
                  {subjectLabel}
                </label>
                <input
                  type="text"
                  required
                  placeholder="Chủ đề bạn quan tâm..."
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full rounded-xl border border-input bg-background/80 px-3.5 py-2.5 text-xs text-foreground outline-none"
                  style={{
                    transition: 'border-color 200ms cubic-bezier(0.23,1,0.32,1), box-shadow 200ms cubic-bezier(0.23,1,0.32,1)',
                  }}
                  onFocus={(e) => {
                    e.target.style.borderColor = 'var(--primary)';
                    e.target.style.boxShadow = '0 0 0 3px rgba(219,39,119,0.15)';
                  }}
                  onBlur={(e) => {
                    e.target.style.borderColor = '';
                    e.target.style.boxShadow = 'none';
                  }}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-foreground/90 mb-1.5">
                  {messageLabel}
                </label>
                <textarea
                  rows={4}
                  required
                  placeholder={messagePlaceholder}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  className="w-full rounded-xl border border-input bg-background/80 px-3.5 py-2.5 text-xs text-foreground outline-none resize-none"
                  style={{
                    transition: 'border-color 200ms cubic-bezier(0.23,1,0.32,1), box-shadow 200ms cubic-bezier(0.23,1,0.32,1)',
                  }}
                  onFocus={(e) => {
                    e.target.style.borderColor = 'var(--primary)';
                    e.target.style.boxShadow = '0 0 0 3px rgba(219,39,119,0.15)';
                  }}
                  onBlur={(e) => {
                    e.target.style.borderColor = '';
                    e.target.style.boxShadow = 'none';
                  }}
                />
              </div>

              {/* Submit */}
              <Button
                type="submit"
                className="w-full font-bold gap-2 shadow-md shadow-primary/20 hover:shadow-primary/35 active:scale-[0.98]"
                style={{
                  transition: 'transform 160ms cubic-bezier(0.23,1,0.32,1), box-shadow 160ms cubic-bezier(0.23,1,0.32,1), filter 160ms cubic-bezier(0.23,1,0.32,1)',
                }}
              >
                <Send className="size-4" />
                <span>{sendBtn}</span>
              </Button>
            </form>
          )}
        </div>
      </div>
    </section>
  );
};
