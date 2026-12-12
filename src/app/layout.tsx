import type { Metadata } from "next";
import localFont from "next/font/local";

import { DitherBackground } from "@/components/dither-background";
import { SiteShell } from "@/components/site-shell";
import { ThemeProvider } from "@/components/theme-provider";
import { getGitHubProfile } from "@/lib/github";
import { site } from "@/lib/site";

import "./globals.css";

const pixelMplus = localFont({
  src: [
    {
      path: "../fonts/PixelMplus10-Regular.woff2",
      weight: "400",
      style: "normal",
    },
    {
      path: "../fonts/PixelMplus10-Bold.woff2",
      weight: "700",
      style: "normal",
    },
  ],
  variable: "--font-pixel-face",
  display: "swap",
  fallback: ["ui-sans-serif", "system-ui", "sans-serif"],
});

export async function generateMetadata(): Promise<Metadata> {
  const profile = await getGitHubProfile(site.githubUser);

  return {
    metadataBase: new URL(site.url),
    title: {
      default: profile.name,
      template: `%s · ${profile.name}`,
    },
    description: profile.bio,
    openGraph: {
      title: profile.name,
      description: profile.bio,
      type: "website",
    },
    twitter: {
      card: "summary_large_image",
      title: profile.name,
      description: profile.bio,
    },
  };
}

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={pixelMplus.variable} suppressHydrationWarning>
      <body>
        <ThemeProvider
          attribute="class"
          defaultTheme="light"
          disableTransitionOnChange
        >
          <a
            href="#main"
            className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-base focus:border-4 focus:border-border focus:bg-main focus:px-4 focus:py-3 focus:text-xs focus:font-bold focus:uppercase focus:tracking-[0.16em] focus:text-main-foreground focus:shadow-shadow"
          >
            Skip to content
          </a>
          <DitherBackground />
          <SiteShell>{children}</SiteShell>
        </ThemeProvider>
      </body>
    </html>
  );
}
