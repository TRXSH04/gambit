import type { Metadata, Viewport } from "next";
import { Analytics } from "@vercel/analytics/next";
import "./globals.css";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#131416",
};

export const metadata: Metadata = {
  title: "gambit — Minimal 3D Chess",
  description:
    "Minimal frosted-glass 3D chess with 188 themes, Esc command palette, local play, bot opponent, and instant friend rooms.",
  metadataBase: new URL("https://play-gambit.vercel.app"),
  appleWebApp: {
    capable: true,
    title: "gambit",
    statusBarStyle: "black-translucent",
  },
  openGraph: {
    title: "gambit — Minimal 3D Chess",
    description:
      "Minimal frosted-glass 3D chess with 188 themes, Esc command palette, and instant friend rooms.",
    url: "https://play-gambit.vercel.app",
    siteName: "gambit",
    type: "website",
  },
  twitter: {
    card: "summary",
    title: "gambit — Minimal 3D Chess",
    description:
      "Minimal frosted-glass 3D chess with 188 themes, Esc command palette, and instant friend rooms.",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" data-theme-mode="dark" data-theme="neutral_glass">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link
          href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>
        {children}
        <Analytics />
      </body>
    </html>
  );
}
