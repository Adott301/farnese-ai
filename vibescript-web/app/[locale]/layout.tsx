import type { Metadata, Viewport } from "next";
import { Geist, Space_Grotesk, JetBrains_Mono, Playfair_Display } from "next/font/google";
import { NextIntlClientProvider } from 'next-intl';
import { getMessages, setRequestLocale } from 'next-intl/server';
import { locales } from "@/i18n";
import AppShell from "@/ui/AppShell";
import AuthProvider from "@/ui/AuthProvider";
import { CreditProvider } from "@/ui/CreditContext";
import { StudioProjectProvider } from "@/ui/StudioProjectContext";
import { ThemeProvider } from "@/ui/ThemeProvider";
import { SessionExpiryNotifier } from "@/components/auth/SessionExpiryNotifier";
import { PageTransitionLoader } from "@/components/shared/PageTransitionLoader";
import { CustomCursor } from "@/components/ui/CustomCursor";
import "../globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const spaceGrotesk = Space_Grotesk({
  variable: "--font-space-grotesk",
  subsets: ["latin"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
});

const playfair = Playfair_Display({
  variable: "--font-playfair",
  subsets: ["latin", "vietnamese"],
  display: "swap",
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
};

export const metadata: Metadata = {
  title: {
    default: 'Farnese',
    template: '%s | Farnese',
  },
  description: "Transform song lyrics into captivating narratives, radio scripts, and voice-overs powered by Gemini AI with FARNESE.AI.",
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/icon.png", type: "image/png", sizes: "64x64" },
    ],
    shortcut: "/favicon.ico",
    apple: "/apple-touch-icon.png",
  },
};

export default async function RootLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<any>;
}) {
  const resolvedParams = await params;
  const rawLocale = resolvedParams?.locale || 'vi';
  const locale = locales.includes(rawLocale) ? rawLocale : 'vi';
  setRequestLocale(locale);
  const messages = await getMessages({ locale });

  return (
    <html lang={locale} className="min-h-full" suppressHydrationWarning>
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,400;0,600;0,700;0,800;0,900;1,400;1,600;1,700;1,800;1,900&display=swap"
          rel="stylesheet"
        />
        <link rel="icon" href="/favicon.ico" sizes="any" />
        <link rel="icon" type="image/png" href="/icon.png" sizes="64x64" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
      </head>
      <body
        className={`${geistSans.variable} ${spaceGrotesk.variable} ${jetbrainsMono.variable} ${playfair.variable} antialiased min-h-screen bg-background text-foreground`}
      >
        <ThemeProvider
          attribute="class"
          defaultTheme="dark"
          enableSystem={false}
          disableTransitionOnChange
        >
          <PageTransitionLoader />
          <CustomCursor />
          <NextIntlClientProvider locale={locale} messages={messages}>
            {/* AppShell provides the Spotify-like shell:
                Sidebar (left) + scrollable content (center) + PlayerBar (bottom) */}
            <AuthProvider>
              <CreditProvider>
                <StudioProjectProvider>
                  <AppShell>
                    {children}
                  </AppShell>
                  <SessionExpiryNotifier />
                </StudioProjectProvider>
              </CreditProvider>
            </AuthProvider>
          </NextIntlClientProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
