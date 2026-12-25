"use client";

import React, { useEffect, useState } from "react";
import { FastForward } from "lucide-react";
import type { CutsceneRequest, HudCueEvent } from "@/types/kill";

export interface HudCueInstance {
  nonce: number;
  cue: HudCueEvent;
}

interface KillFeedOverlayProps {
  activeCutscene: CutsceneRequest | null;
  lastHudCue: HudCueInstance | null;
  onSkip: () => void;
}

interface FlashState {
  nonce: number;
  color: string;
  opacity: number;
  durationMs: number;
}

interface HitmarkerState {
  nonce: number;
  crit: boolean;
  durationMs: number;
}

interface ScopeState {
  nonce: number;
  durationMs: number;
}

interface VignetteState {
  nonce: number;
  color: string;
  intensity: number;
  durationMs: number;
}

interface BannerOverride {
  text: string;
  subtext?: string;
}

export const KillFeedOverlay = React.memo(function KillFeedOverlay({
  activeCutscene,
  lastHudCue,
  onSkip,
}: KillFeedOverlayProps) {
  const [hitmarker, setHitmarker] = useState<HitmarkerState | null>(null);
  const [scopeFlash, setScopeFlash] = useState<ScopeState | null>(null);
  const [screenFlash, setScreenFlash] = useState<FlashState | null>(null);
  const [vignette, setVignette] = useState<VignetteState | null>(null);
  const [speedLines, setSpeedLines] = useState<{ active: boolean; color: string }>({
    active: false,
    color: "#ffffff",
  });
  const [bannerOverride, setBannerOverride] = useState<BannerOverride | null>(null);

  // Clear ephemeral cues cleanly whenever cutscene changes or ends
  useEffect(() => {
    if (!activeCutscene) {
      setHitmarker(null);
      setScopeFlash(null);
      setScreenFlash(null);
      setVignette(null);
      setSpeedLines({ active: false, color: "#ffffff" });
      setBannerOverride(null);
    } else {
      setBannerOverride(null);
      setSpeedLines({ active: false, color: "#ffffff" });
    }
  }, [activeCutscene]);

  useEffect(() => {
    if (!lastHudCue) return;
    const { nonce, cue } = lastHudCue;
    let timer: ReturnType<typeof setTimeout> | null = null;

    switch (cue.type) {
      case "hitmarker": {
        const ms = Math.max(120, Math.min(800, cue.durationMs || 240));
        setHitmarker({ nonce, crit: Boolean(cue.crit), durationMs: ms });
        timer = setTimeout(() => {
          setHitmarker((prev) => (prev?.nonce === nonce ? null : prev));
        }, ms + 30);
        break;
      }
      case "scope_flash": {
        const ms = Math.max(150, Math.min(1200, cue.durationMs || 320));
        setScopeFlash({ nonce, durationMs: ms });
        timer = setTimeout(() => {
          setScopeFlash((prev) => (prev?.nonce === nonce ? null : prev));
        }, ms + 30);
        break;
      }
      case "screen_flash": {
        const ms = Math.max(120, Math.min(1500, cue.durationMs || 280));
        setScreenFlash({
          nonce,
          color: cue.color || "#ffffff",
          opacity: Math.max(0.05, Math.min(1, cue.opacity ?? 0.85)),
          durationMs: ms,
        });
        timer = setTimeout(() => {
          setScreenFlash((prev) => (prev?.nonce === nonce ? null : prev));
        }, ms + 30);
        break;
      }
      case "vignette": {
        const ms = Math.max(200, Math.min(2500, cue.durationMs || 600));
        setVignette({
          nonce,
          color: cue.color || "#000000",
          intensity: Math.max(0.1, Math.min(1, cue.intensity ?? 0.6)),
          durationMs: ms,
        });
        timer = setTimeout(() => {
          setVignette((prev) => (prev?.nonce === nonce ? null : prev));
        }, ms + 30);
        break;
      }
      case "speed_lines": {
        setSpeedLines({
          active: cue.active,
          color: cue.color || "#ffffff",
        });
        break;
      }
      case "feed_banner": {
        setBannerOverride({ text: cue.text, subtext: cue.subtext });
        break;
      }
    }

    return () => {
      if (timer) clearTimeout(timer);
    };
  }, [lastHudCue]);

  if (!activeCutscene) return null;

  const feedText = bannerOverride?.text ?? activeCutscene.feedText;
  const subtext = bannerOverride?.subtext;

  return (
    <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden rounded-3xl select-none">
      {/* Vignette pulse (GPU opacity only — zero backdrop-filter!) */}
      {vignette && (
        <div
          key={`vig-${vignette.nonce}`}
          className="absolute inset-0 anim-flash"
          style={
            {
              background: `radial-gradient(circle at center, transparent 42%, ${vignette.color} 100%)`,
              "--flash-peak": vignette.intensity,
              "--cue-ms": `${vignette.durationMs}ms`,
            } as React.CSSProperties
          }
        />
      )}

      {/* Anime speed lines */}
      {speedLines.active && (
        <svg
          className="absolute inset-0 w-full h-full anim-speed-lines"
          viewBox="0 0 1000 1000"
          preserveAspectRatio="none"
          aria-hidden
        >
          <g stroke={speedLines.color} strokeOpacity="0.48" strokeWidth="2.4">
            {Array.from({ length: 32 }).map((_, i) => {
              const angle = (i / 32) * Math.PI * 2;
              const inner = 270 + (i % 3) * 42;
              const outer = 720;
              return (
                <line
                  key={i}
                  x1={500 + Math.cos(angle) * inner}
                  y1={500 + Math.sin(angle) * inner}
                  x2={500 + Math.cos(angle) * outer}
                  y2={500 + Math.sin(angle) * outer}
                />
              );
            })}
          </g>
        </svg>
      )}

      {/* Sniper scope reticle flash */}
      {scopeFlash && (
        <div
          key={`scope-${scopeFlash.nonce}`}
          className="absolute inset-0 flex items-center justify-center anim-scope"
          style={{ "--cue-ms": `${scopeFlash.durationMs}ms` } as React.CSSProperties}
        >
          <svg
            viewBox="0 0 600 600"
            className="w-full h-full"
            preserveAspectRatio="xMidYMid slice"
            aria-hidden
          >
            <defs>
              <mask id="gambit-scope-mask">
                <rect width="600" height="600" fill="white" />
                <circle cx="300" cy="300" r="195" fill="black" />
              </mask>
            </defs>
            <rect
              width="600"
              height="600"
              fill="#050608"
              fillOpacity="0.92"
              mask="url(#gambit-scope-mask)"
            />
            <circle
              cx="300"
              cy="300"
              r="195"
              fill="none"
              stroke="rgba(255,255,255,0.72)"
              strokeWidth="2.5"
            />
            <line x1="105" y1="300" x2="278" y2="300" stroke="rgba(255,255,255,0.85)" strokeWidth="1.6" />
            <line x1="322" y1="300" x2="495" y2="300" stroke="rgba(255,255,255,0.85)" strokeWidth="1.6" />
            <line x1="300" y1="105" x2="300" y2="278" stroke="rgba(255,255,255,0.85)" strokeWidth="1.6" />
            <line x1="300" y1="322" x2="300" y2="495" stroke="rgba(255,255,255,0.85)" strokeWidth="1.6" />
            {/* Mil-dots */}
            {[240, 260, 340, 360].map((p) => (
              <React.Fragment key={p}>
                <circle cx={p} cy="300" r="2.2" fill="rgba(255,255,255,0.85)" />
                <circle cx="300" cy={p} r="2.2" fill="rgba(255,255,255,0.85)" />
              </React.Fragment>
            ))}
            <circle cx="300" cy="300" r="3" fill="#ff3b4e" />
          </svg>
        </div>
      )}

      {/* Blinding screen flash (pure opacity) */}
      {screenFlash && (
        <div
          key={`flash-${screenFlash.nonce}`}
          className="absolute inset-0 anim-flash"
          style={
            {
              backgroundColor: screenFlash.color,
              "--flash-peak": screenFlash.opacity,
              "--cue-ms": `${screenFlash.durationMs}ms`,
            } as React.CSSProperties
          }
        />
      )}

      {/* Crisp classic MLG X-Hitmarker SVG */}
      {hitmarker && (
        <div
          key={`hm-${hitmarker.nonce}`}
          className="absolute inset-0 flex items-center justify-center"
        >
          <svg
            viewBox="0 0 80 80"
            className="w-16 h-16 anim-hitmarker"
            style={{ "--cue-ms": `${hitmarker.durationMs}ms` } as React.CSSProperties}
            aria-hidden
          >
            <g
              stroke={hitmarker.crit ? "#ff384c" : "#ffffff"}
              strokeWidth={hitmarker.crit ? "4.6" : "3.8"}
              strokeLinecap="square"
            >
              <line x1="16" y1="16" x2="31" y2="31" />
              <line x1="64" y1="16" x2="49" y2="31" />
              <line x1="16" y1="64" x2="31" y2="49" />
              <line x1="64" y1="64" x2="49" y2="49" />
            </g>
          </svg>
        </div>
      )}

      {/* FPS-style Monospace Kill-Feed Banner (top-center, zero blur on animated node) */}
      <div className="absolute top-4 inset-x-4 flex justify-center">
        <div
          key={activeCutscene.id}
          className="anim-feed-in inline-flex flex-col items-center gap-0.5 px-4 py-2 rounded-full border shadow-lg"
          style={{
            backgroundColor: "color-mix(in srgb, var(--bg-color) 88%, transparent)",
            borderColor: "color-mix(in srgb, var(--main-color) 32%, transparent)",
          }}
        >
          <div className="flex items-center gap-2.5 text-xs sm:text-sm font-mono-num font-semibold tracking-wider">
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0 border"
              style={{
                backgroundColor:
                  activeCutscene.attackerColor === "w" ? "#eceef2" : "#1c1e22",
                borderColor: "color-mix(in srgb, var(--sub-color) 55%, transparent)",
              }}
            />
            <span style={{ color: "var(--text-color)" }}>{feedText}</span>
            {activeCutscene.specialType !== "promotion" && (
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0 border"
                style={{
                  backgroundColor:
                    activeCutscene.victimColor === "w" ? "#eceef2" : "#1c1e22",
                  borderColor: "color-mix(in srgb, var(--sub-color) 55%, transparent)",
                }}
              />
            )}
          </div>
          {subtext && (
            <span className="text-[10px] font-mono-num uppercase tracking-widest text-sub">
              {subtext}
            </span>
          )}
        </div>
      </div>

      {/* Discreet Skip Pill (bottom-right) */}
      <div className="pointer-events-auto absolute bottom-4 right-4">
        <button
          type="button"
          onClick={onSkip}
          className="pill-btn inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-mono-num border shadow-md hover:opacity-100"
          style={{
            backgroundColor: "color-mix(in srgb, var(--bg-color) 86%, transparent)",
            borderColor: "color-mix(in srgb, var(--sub-color) 28%, transparent)",
            color: "var(--text-color)",
          }}
          title="Skip animation"
        >
          <FastForward className="w-3.5 h-3.5 text-main" />
          <span>Skip</span>
        </button>
      </div>
    </div>
  );
});
