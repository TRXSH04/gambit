import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "gambit — Minimal 3D Chess",
    short_name: "gambit",
    description:
      "Minimal frosted-glass 3D chess with 188 themes, local play, engine opponent, and instant friend rooms.",
    start_url: "/",
    display: "standalone",
    orientation: "portrait-primary",
    background_color: "#131416",
    theme_color: "#131416",
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
      },
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
      },
    ],
  };
}
