import type { Metadata, Viewport } from "next";
import { JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import { Analytics } from "@vercel/analytics/next";
import "./globals.css";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
  variable: "--font-sans",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
  variable: "--font-mono",
});

// Synchronous pre-paint theme hydration from localStorage ("gambit.theme.vars").
// Strictly validates hex colors and safe theme names to remain XSS-proof.
const THEME_HYDRATION_SCRIPT = `(function(){try{var raw=localStorage.getItem("gambit.theme.vars");if(!raw)return;var d=JSON.parse(raw);if(!d||typeof d!=="object")return;var r=document.documentElement;var hex=/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;var vars=[["--bg-color",d.bgColor],["--sub-alt-color",d.subAltColor],["--main-color",d.mainColor],["--sub-color",d.subColor],["--text-color",d.textColor],["--error-color",d.errorColor],["--caret-color",d.caretColor||d.mainColor]];for(var i=0;i<vars.length;i++){var v=vars[i][1];if(typeof v==="string"&&hex.test(v))r.style.setProperty(vars[i][0],v);}var mode=d.isLight?"light":"dark";r.setAttribute("data-theme-mode",mode);r.style.colorScheme=mode;if(typeof d.name==="string"&&/^[a-zA-Z0-9_-]{1,64}$/.test(d.name))r.setAttribute("data-theme",d.name);}catch(e){}})();`;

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
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/icon.svg", type: "image/svg+xml" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: "/icons/apple-touch-icon.png",
  },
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
  const fontClasses = `${plusJakarta.variable} ${jetbrainsMono.variable}`;

  return (
    <html
      lang="en"
      data-theme-mode="dark"
      data-theme="neutral_glass"
      className={fontClasses}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_HYDRATION_SCRIPT }} />
      </head>
      <body className={fontClasses}>
        {children}
        <Analytics />
      </body>
    </html>
  );
}
