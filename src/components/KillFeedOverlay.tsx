"use client";

import React, { useEffect, useRef, useState } from "react";
import { Camera, FastForward, Square as StopIcon } from "lucide-react";
import type { CutsceneRequest, HudCueEvent } from "@/types/kill";

export interface HudCueInstance {
  nonce: number;
  cue: HudCueEvent;
}

interface KillFeedOverlayProps {
  activeCutscene: CutsceneRequest | null;
  hudCues: HudCueInstance[];
  onSkip: () => void;
  slowMoActive?: boolean;
  onSlowMoChange?: (active: boolean) => void;
  onSnapshot?: () => void;
  reelProgress?: { current: number; total: number } | null;
  onStopReel?: () => void;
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

interface ImpactFrameState {
  nonce: number;
  style: "bw" | "invert" | "crimson" | "gold";
  durationMs: number;
}

interface ChromaticGlitchState {
  nonce: number;
  intensity: number;
  durationMs: number;
}

interface ImpactCalloutState {
  nonce: number;
  text: string;
  subtext?: string;
  color: string;
  durationMs: number;
}

interface BannerOverride {
  nonce: number;
  text: string;
  subtext?: string;
}

export const KillFeedOverlay = React.memo(function KillFeedOverlay({
  activeCutscene,
  hudCues,
  onSkip,
  slowMoActive = false,
  onSlowMoChange,
  onSnapshot,
  reelProgress = null,
  onStopReel,
}: KillFeedOverlayProps) {
  const [hitmarker, setHitmarker] = useState<HitmarkerState | null>(null);
  const [scopeFlash, setScopeFlash] = useState<ScopeState | null>(null);
  const [screenFlash, setScreenFlash] = useState<FlashState | null>(null);
  const [vignette, setVignette] = useState<VignetteState | null>(null);
  const [impactFrame, setImpactFrame] = useState<ImpactFrameState | null>(null);
  const [chromaticGlitch, setChromaticGlitch] =
    useState<ChromaticGlitchState | null>(null);
  const [impactCallout, setImpactCallout] =
    useState<ImpactCalloutState | null>(null);
  const [speedLines, setSpeedLines] = useState<{ active: boolean; color: string }>({
    active: false,
    color: "#ffffff",
  });
  const [bannerOverride, setBannerOverride] = useState<BannerOverride | null>(null);

  const lastProcessedNonceRef = useRef(0);
  const timersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const holdingRef = useRef(false);
  const lastTapAtRef = useRef(0);
  const onSlowMoChangeRef = useRef(onSlowMoChange);
  onSlowMoChangeRef.current = onSlowMoChange;

  const clearHoldTimer = () => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  };

  const endHold = () => {
    clearHoldTimer();
    if (holdingRef.current) {
      holdingRef.current = false;
      onSlowMoChangeRef.current?.(false);
    }
  };

  const clearAllTimers = () => {
    const map = timersRef.current;
    for (const key of Object.keys(map)) {
      clearTimeout(map[key]);
      delete map[key];
    }
  };

  const scheduleClear = (key: string, delayMs: number, fn: () => void) => {
    const existing = timersRef.current[key];
    if (existing) clearTimeout(existing);
    timersRef.current[key] = setTimeout(() => {
      delete timersRef.current[key];
      fn();
    }, delayMs);
  };

  // Clear all ephemeral cues & timers cleanly whenever cutscene changes or ends
  useEffect(() => {
    clearAllTimers();
    endHold();
    lastTapAtRef.current = 0;
    setHitmarker(null);
    setScopeFlash(null);
    setScreenFlash(null);
    setVignette(null);
    setImpactFrame(null);
    setChromaticGlitch(null);
    setImpactCallout(null);
    setSpeedLines({ active: false, color: "#ffffff" });
    setBannerOverride(null);
  }, [activeCutscene]);

  useEffect(() => {
    return () => {
      clearAllTimers();
      endHold();
    };
  }, []);

  // Process EVERY batched HUD cue in order (zero dropped cues under React 18/19 batching!)
  useEffect(() => {
    if (!activeCutscene || hudCues.length === 0) return;

    for (const item of hudCues) {
      if (item.nonce <= lastProcessedNonceRef.current) continue;
      lastProcessedNonceRef.current = item.nonce;
      const { nonce, cue } = item;

      switch (cue.type) {
        case "hitmarker": {
          const ms = Math.max(120, Math.min(800, cue.durationMs || 260));
          setHitmarker({ nonce, crit: Boolean(cue.crit), durationMs: ms });
          scheduleClear("hitmarker", ms + 30, () => {
            setHitmarker((prev) => (prev?.nonce === nonce ? null : prev));
          });
          break;
        }
        case "scope_flash": {
          const ms = Math.max(150, Math.min(1200, cue.durationMs || 320));
          setScopeFlash({ nonce, durationMs: ms });
          scheduleClear("scope_flash", ms + 30, () => {
            setScopeFlash((prev) => (prev?.nonce === nonce ? null : prev));
          });
          break;
        }
        case "screen_flash": {
          const ms = Math.max(100, Math.min(1500, cue.durationMs || 260));
          setScreenFlash({
            nonce,
            color: cue.color || "#ffffff",
            opacity: Math.max(0.05, Math.min(1, cue.opacity ?? 0.85)),
            durationMs: ms,
          });
          scheduleClear("screen_flash", ms + 30, () => {
            setScreenFlash((prev) => (prev?.nonce === nonce ? null : prev));
          });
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
          scheduleClear("vignette", ms + 30, () => {
            setVignette((prev) => (prev?.nonce === nonce ? null : prev));
          });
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
          setBannerOverride({ nonce, text: cue.text, subtext: cue.subtext });
          if (cue.durationMs) {
            const ms = Math.max(300, Math.min(4000, cue.durationMs));
            scheduleClear("feed_banner", ms, () => {
              setBannerOverride((prev) => (prev?.nonce === nonce ? null : prev));
            });
          }
          break;
        }
        case "impact_frame": {
          const ms = Math.max(60, Math.min(340, cue.durationMs ?? 120));
          const style = cue.style ?? "bw";
          setImpactFrame({ nonce, style, durationMs: ms });
          scheduleClear("impact_frame", ms + 25, () => {
            setImpactFrame((prev) => (prev?.nonce === nonce ? null : prev));
          });
          break;
        }
        case "chromatic_glitch": {
          const ms = Math.max(110, Math.min(750, cue.durationMs ?? 260));
          const intensity = Math.max(0.2, Math.min(1, cue.intensity ?? 0.85));
          setChromaticGlitch({ nonce, intensity, durationMs: ms });
          scheduleClear("chromatic_glitch", ms + 30, () => {
            setChromaticGlitch((prev) => (prev?.nonce === nonce ? null : prev));
          });
          break;
        }
        case "impact_callout": {
          const ms = Math.max(450, Math.min(2400, cue.durationMs ?? 1050));
          setImpactCallout({
            nonce,
            text: cue.text,
            subtext: cue.subtext,
            color: cue.color || "#ffffff",
            durationMs: ms,
          });
          scheduleClear("impact_callout", ms + 30, () => {
            setImpactCallout((prev) => (prev?.nonce === nonce ? null : prev));
          });
          break;
        }
        case "screen_shake": {
          // Handled directly on the 3D stage wrapper in GambitApp.tsx
          break;
        }
      }
    }
  }, [activeCutscene, hudCues]);

  if (!activeCutscene) return null;

  const feedText = bannerOverride?.text ?? activeCutscene.feedText;
  const subtext = bannerOverride?.subtext;
  const accentColor =
    activeCutscene.specialType === "checkmate"
      ? "#ff384c"
      : activeCutscene.specialType === "promotion"
      ? "#facc15"
      : "var(--main-color)";

  return (
    <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden rounded-[inherit] select-none">
      {/* Transparent gesture surface: hold for 0.3x slow-mo, double-tap anywhere to skip */}
      <div
        className="pointer-events-auto absolute inset-0 z-10"
        style={{ touchAction: "none" }}
        onPointerDown={(e) => {
          if (e.button !== 0 && e.pointerType === "mouse") return;
          clearHoldTimer();
          holdTimerRef.current = setTimeout(() => {
            holdTimerRef.current = null;
            holdingRef.current = true;
            onSlowMoChangeRef.current?.(true);
          }, 180);
        }}
        onPointerUp={() => {
          if (holdingRef.current) {
            endHold();
            return;
          }
          clearHoldTimer();
          const now = performance.now();
          if (now - lastTapAtRef.current < 280) {
            lastTapAtRef.current = 0;
            onSkip();
          } else {
            lastTapAtRef.current = now;
          }
        }}
        onPointerCancel={endHold}
        onPointerLeave={endHold}
      />
      {/* Vignette pulse (GPU opacity only — zero backdrop-filter!) */}
      {vignette && (
        <div
          key={`vig-${vignette.nonce}`}
          className="absolute inset-0 anim-flash"
          style={
            {
              background: `radial-gradient(circle at center, transparent 38%, ${vignette.color} 100%)`,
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
          <g stroke={speedLines.color} strokeOpacity="0.55" strokeWidth="2.6">
            {Array.from({ length: 36 }).map((_, i) => {
              const angle = (i / 36) * Math.PI * 2;
              const inner = 250 + (i % 3) * 44;
              const outer = 730;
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
              fillOpacity="0.93"
              mask="url(#gambit-scope-mask)"
            />
            <circle
              cx="300"
              cy="300"
              r="195"
              fill="none"
              stroke="rgba(255,255,255,0.78)"
              strokeWidth="2.5"
            />
            <line
              x1="105"
              y1="300"
              x2="278"
              y2="300"
              stroke="rgba(255,255,255,0.88)"
              strokeWidth="1.6"
            />
            <line
              x1="322"
              y1="300"
              x2="495"
              y2="300"
              stroke="rgba(255,255,255,0.88)"
              strokeWidth="1.6"
            />
            <line
              x1="300"
              y1="105"
              x2="300"
              y2="278"
              stroke="rgba(255,255,255,0.88)"
              strokeWidth="1.6"
            />
            <line
              x1="300"
              y1="322"
              x2="300"
              y2="495"
              stroke="rgba(255,255,255,0.88)"
              strokeWidth="1.6"
            />
            {[240, 260, 340, 360].map((p) => (
              <React.Fragment key={p}>
                <circle cx={p} cy="300" r="2.2" fill="rgba(255,255,255,0.88)" />
                <circle cx="300" cy={p} r="2.2" fill="rgba(255,255,255,0.88)" />
              </React.Fragment>
            ))}
            <circle cx="300" cy="300" r="3.4" fill="#ff3b4e" />
          </svg>
        </div>
      )}

      {/* Blinding screen flash (pure GPU opacity) */}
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

      {/* 1-2 Frame Anime Impact Frame (B&W / Invert / Crimson / Gold — ZERO backdrop-filter!) */}
      {impactFrame && (
        <div
          key={`if-${impactFrame.nonce}`}
          className="absolute inset-0 anim-impact-frame"
          style={
            {
              "--cue-ms": `${impactFrame.durationMs}ms`,
              backgroundColor:
                impactFrame.style === "invert"
                  ? "#ffffff"
                  : impactFrame.style === "crimson"
                  ? "#ff1738"
                  : impactFrame.style === "gold"
                  ? "#ffd43b"
                  : "#ffffff",
              mixBlendMode:
                impactFrame.style === "invert"
                  ? "difference"
                  : impactFrame.style === "crimson"
                  ? "hard-light"
                  : impactFrame.style === "gold"
                  ? "screen"
                  : "normal",
            } as React.CSSProperties
          }
        >
          {/* High-contrast manga radial burst spikes */}
          <svg
            className="w-full h-full"
            viewBox="0 0 1000 1000"
            preserveAspectRatio="none"
            aria-hidden
          >
            <g
              fill={
                impactFrame.style === "bw" || impactFrame.style === "crimson"
                  ? "#050507"
                  : impactFrame.style === "gold"
                  ? "#fff7d6"
                  : "#000000"
              }
              fillOpacity={impactFrame.style === "invert" ? "0.75" : "0.92"}
            >
              {Array.from({ length: 24 }).map((_, i) => {
                const a1 = (i / 24) * Math.PI * 2;
                const a2 = a1 + (i % 2 === 0 ? 0.055 : 0.032);
                const inner = i % 2 === 0 ? 220 : 300;
                const outer = 760;
                const x0 = 500 + Math.cos((a1 + a2) * 0.5) * inner;
                const y0 = 500 + Math.sin((a1 + a2) * 0.5) * inner;
                const x1 = 500 + Math.cos(a1) * outer;
                const y1 = 500 + Math.sin(a1) * outer;
                const x2 = 500 + Math.cos(a2) * outer;
                const y2 = 500 + Math.sin(a2) * outer;
                return (
                  <polygon
                    key={i}
                    points={`${x0},${y0} ${x1},${y1} ${x2},${y2}`}
                  />
                );
              })}
            </g>
          </svg>
        </div>
      )}

      {/* Chromatic RGB Glitch Border + Tear Slices + Scanline Pulse (GPU transform/opacity only) */}
      {chromaticGlitch && (
        <div
          key={`glitch-${chromaticGlitch.nonce}`}
          className="absolute inset-0 overflow-hidden"
          style={
            {
              "--cue-ms": `${chromaticGlitch.durationMs}ms`,
              "--glitch-peak": chromaticGlitch.intensity,
              "--glitch-px": `${Math.round(6 + chromaticGlitch.intensity * 10)}px`,
            } as React.CSSProperties
          }
        >
          {/* Red channel offset border & tear slice */}
          <div
            className="absolute inset-0 anim-glitch-r rounded-[inherit]"
            style={{
              boxShadow:
                "inset 6px 0 0 rgba(255, 24, 68, 0.85), inset -6px 0 0 rgba(255, 24, 68, 0.55), inset 0 0 28px rgba(255, 24, 68, 0.45)",
              mixBlendMode: "screen",
            }}
          >
            <div
              className="absolute left-0 right-0 top-[24%] h-2.5"
              style={{ backgroundColor: "rgba(255, 24, 68, 0.42)" }}
            />
            <div
              className="absolute left-0 right-0 top-[68%] h-1.5"
              style={{ backgroundColor: "rgba(255, 24, 68, 0.36)" }}
            />
          </div>

          {/* Cyan channel opposite offset border & tear slice */}
          <div
            className="absolute inset-0 anim-glitch-c rounded-[inherit]"
            style={{
              boxShadow:
                "inset -6px 0 0 rgba(0, 242, 255, 0.85), inset 6px 0 0 rgba(0, 242, 255, 0.55), inset 0 0 28px rgba(0, 242, 255, 0.45)",
              mixBlendMode: "screen",
            }}
          >
            <div
              className="absolute left-0 right-0 top-[25.5%] h-2"
              style={{ backgroundColor: "rgba(0, 242, 255, 0.4)" }}
            />
            <div
              className="absolute left-0 right-0 top-[52%] h-3"
              style={{ backgroundColor: "rgba(0, 242, 255, 0.28)" }}
            />
          </div>

          {/* Crisp CRT scanlines pulse */}
          <div
            className="absolute inset-0 anim-glitch-scan"
            style={{
              backgroundImage:
                "repeating-linear-gradient(0deg, rgba(255,255,255,0.12) 0px, rgba(255,255,255,0.12) 1px, transparent 1px, transparent 4px)",
            }}
          />
        </div>
      )}

      {/* Upgraded Bigger Razor-Sharp MLG X-Hitmarker + Crit Halo & Snap Ring */}
      {hitmarker && (
        <div
          key={`hm-${hitmarker.nonce}`}
          className="absolute inset-0 flex items-center justify-center"
        >
          {hitmarker.crit && (
            <div
              className="absolute w-22 h-22 sm:w-28 sm:h-28 rounded-full anim-hitmarker-ring"
              style={
                {
                  border: "3px solid #ff2e4c",
                  boxShadow:
                    "0 0 22px rgba(255, 46, 76, 0.9), inset 0 0 14px rgba(255, 46, 76, 0.7)",
                  "--cue-ms": `${hitmarker.durationMs}ms`,
                } as React.CSSProperties
              }
            />
          )}
          <svg
            viewBox="0 0 100 100"
            className={
              hitmarker.crit
                ? "w-20 h-20 sm:w-28 sm:h-28 anim-hitmarker"
                : "w-16 h-16 sm:w-24 sm:h-24 anim-hitmarker"
            }
            style={
              {
                "--cue-ms": `${hitmarker.durationMs}ms`,
                filter: hitmarker.crit
                  ? "drop-shadow(0 0 10px rgba(255, 46, 76, 0.95))"
                  : "drop-shadow(0 0 6px rgba(255, 255, 255, 0.75))",
              } as React.CSSProperties
            }
            aria-hidden
          >
            {/* Outer dark outline for razor contrast over bright flashes */}
            <g
              stroke="#050608"
              strokeWidth={hitmarker.crit ? "9.5" : "8"}
              strokeLinecap="square"
            >
              <line x1="16" y1="16" x2="37" y2="37" />
              <line x1="84" y1="16" x2="63" y2="37" />
              <line x1="16" y1="84" x2="37" y2="63" />
              <line x1="84" y1="84" x2="63" y2="63" />
            </g>
            {/* Razor-sharp inner stroke */}
            <g
              stroke={hitmarker.crit ? "#ff2e4c" : "#ffffff"}
              strokeWidth={hitmarker.crit ? "5.2" : "4.4"}
              strokeLinecap="square"
            >
              <line x1="16" y1="16" x2="37" y2="37" />
              <line x1="84" y1="16" x2="63" y2="37" />
              <line x1="16" y1="84" x2="37" y2="63" />
              <line x1="84" y1="84" x2="63" y2="63" />
            </g>
          </svg>
        </div>
      )}

      {/* Giant Bold Impact Callout Stamp (360 NOSCOPE!, BONK!, TACTICAL NUKE!, etc.) */}
      {impactCallout && (
        <div
          key={`co-${impactCallout.nonce}`}
          className="absolute inset-x-3 sm:inset-x-4 top-[16%] sm:top-[24%] flex flex-col items-center justify-center text-center"
        >
          <div
            className="anim-callout-slam inline-flex flex-col items-center gap-1 sm:gap-1.5 px-2 sm:px-4"
            style={
              {
                "--cue-ms": `${impactCallout.durationMs}ms`,
              } as React.CSSProperties
            }
          >
            <div
              className="font-mono-num font-black uppercase italic leading-none tracking-tight text-2xl sm:text-5xl md:text-6xl"
              style={{
                color: impactCallout.color,
                textShadow: `0 4px 0 #050608, 0 -2px 0 #050608, 3px 0 0 #050608, -3px 0 0 #050608, 0 0 26px ${impactCallout.color}`,
              }}
            >
              {impactCallout.text}
            </div>
            <div
              className="h-1 w-20 sm:w-40 rounded-full -skew-x-12"
              style={{
                backgroundColor: impactCallout.color,
                boxShadow: `0 0 14px ${impactCallout.color}`,
              }}
            />
            {impactCallout.subtext && (
              <div
                className="px-2.5 sm:px-3 py-0.5 rounded-sm font-mono-num font-bold uppercase tracking-[0.16em] sm:tracking-[0.22em] text-[10px] sm:text-xs"
                style={{
                  backgroundColor: "rgba(5, 6, 8, 0.88)",
                  color: impactCallout.color,
                  border: `1px solid ${impactCallout.color}`,
                  boxShadow: `0 0 14px ${impactCallout.color}55`,
                }}
              >
                {impactCallout.subtext}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Cinematic Letterbox Bars (ONLY during activeCutscene, GPU transform slide-in) */}
      <div
        key={`lb-top-${activeCutscene.id}`}
        className="anim-letterbox-top absolute top-0 inset-x-0 h-[5%] sm:h-[7.2%] bg-[#040507] border-b border-white/10"
      />
      <div
        key={`lb-bot-${activeCutscene.id}`}
        className="anim-letterbox-bottom absolute bottom-0 inset-x-0 h-[5%] sm:h-[7.2%] bg-[#040507] border-t border-white/10"
      />

      {/* Upgraded Kinetic Kill-Feed Banner (top-center, crisp monospace + glowing accent bars, zero blur) */}
      <div className="absolute top-[6.2%] sm:top-[9.5%] inset-x-2 sm:inset-x-4 flex justify-center">
        <div
          key={`feed-${activeCutscene.id}-${bannerOverride?.nonce ?? 0}`}
          className="anim-feed-in inline-flex flex-col items-center gap-0.5 px-2.5 py-1 sm:px-4 sm:py-2 max-w-[94%] rounded-full border shadow-2xl"
          style={{
            backgroundColor: "rgba(8, 9, 12, 0.92)",
            borderColor: "color-mix(in srgb, var(--main-color) 42%, transparent)",
            boxShadow:
              "0 10px 28px -6px rgba(0,0,0,0.75), 0 0 18px -6px var(--main-color)",
          }}
        >
          <div className="flex items-center gap-1.5 sm:gap-2.5 text-[10px] sm:text-sm font-mono-num font-bold uppercase tracking-[0.08em] sm:tracking-[0.14em] min-w-0">
            <span
              className="w-1 h-3 sm:h-4 rounded-full shrink-0"
              style={{
                backgroundColor: accentColor,
                boxShadow: `0 0 10px ${accentColor}`,
              }}
            />
            <span
              className="w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full shrink-0 border"
              style={{
                backgroundColor:
                  activeCutscene.attackerColor === "w" ? "#f4f6fa" : "#1c1e22",
                borderColor: "rgba(255,255,255,0.45)",
              }}
            />
            <span className="text-[#f4f6fa] truncate">{feedText}</span>
            {activeCutscene.specialType !== "promotion" && (
              <span
                className="w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full shrink-0 border"
                style={{
                  backgroundColor:
                    activeCutscene.victimColor === "w" ? "#f4f6fa" : "#1c1e22",
                  borderColor: "rgba(255,255,255,0.45)",
                }}
              />
            )}
            <span
              className="w-1 h-3 sm:h-4 rounded-full shrink-0"
              style={{
                backgroundColor: accentColor,
                boxShadow: `0 0 10px ${accentColor}`,
              }}
            />
          </div>
          {subtext && (
            <span className="text-[9px] sm:text-[10px] font-mono-num font-semibold uppercase tracking-[0.16em] sm:tracking-[0.2em] text-sub">
              {subtext}
            </span>
          )}
        </div>
      </div>

      {/* Bottom-left status/gesture pill */}
      <div className="pointer-events-none absolute bottom-1.5 sm:bottom-3 left-2 sm:left-4 z-20">
        {slowMoActive ? (
          <span
            className="inline-flex items-center px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-full text-[9px] sm:text-[10px] font-mono-num font-bold uppercase tracking-wider border"
            style={{
              backgroundColor: "rgba(12, 14, 18, 0.92)",
              borderColor: "var(--main-color)",
              color: "var(--main-color)",
            }}
          >
            0.3× SLOW-MO
          </span>
        ) : reelProgress ? (
          <span
            className="inline-flex items-center px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-full text-[9px] sm:text-[10px] font-mono-num font-semibold uppercase tracking-wider border"
            style={{
              backgroundColor: "rgba(12, 14, 18, 0.9)",
              borderColor: "rgba(255, 255, 255, 0.2)",
              color: "#eceef2",
            }}
          >
            HIGHLIGHT {reelProgress.current} / {reelProgress.total}
          </span>
        ) : (
          <span className="text-[9px] sm:text-[10px] font-mono-num text-white/45 tracking-wide">
            Hold: slow-mo · 2× tap: skip
          </span>
        )}
      </div>

      {/* Discreet Snapshot + Reel Stop + Skip Controls (bottom-right, sits over bottom letterbox bar) */}
      <div
        className="pointer-events-auto absolute bottom-1.5 sm:bottom-3 right-2 sm:right-4 z-20 flex items-center gap-1.5"
        onPointerDown={(e) => e.stopPropagation()}
      >
        {onSnapshot && (
          <button
            type="button"
            onClick={onSnapshot}
            className="pill-btn inline-flex items-center justify-center p-1 sm:p-1.5 border shadow-md hover:opacity-100"
            style={{
              backgroundColor: "rgba(12, 14, 18, 0.9)",
              borderColor: "rgba(255, 255, 255, 0.2)",
              color: "#eceef2",
            }}
            title="Share snapshot"
            aria-label="Share snapshot"
          >
            <Camera className="w-3.5 h-3.5 text-main" />
          </button>
        )}
        {reelProgress && onStopReel && (
          <button
            type="button"
            onClick={onStopReel}
            className="pill-btn inline-flex items-center gap-1 px-2.5 py-1 sm:px-3 sm:py-1.5 text-[11px] sm:text-xs font-mono-num border shadow-md hover:opacity-100"
            style={{
              backgroundColor: "rgba(12, 14, 18, 0.9)",
              borderColor: "rgba(255, 255, 255, 0.2)",
              color: "#eceef2",
            }}
            title="Stop highlights"
          >
            <StopIcon className="w-3 h-3 text-err fill-current" />
            <span>Stop</span>
          </button>
        )}
        <button
          type="button"
          onClick={onSkip}
          className="pill-btn inline-flex items-center gap-1 sm:gap-1.5 px-2.5 py-1 sm:px-3.5 sm:py-1.5 text-[11px] sm:text-xs font-mono-num border shadow-md hover:opacity-100"
          style={{
            backgroundColor: "rgba(12, 14, 18, 0.9)",
            borderColor: "rgba(255, 255, 255, 0.2)",
            color: "#eceef2",
          }}
          title={reelProgress ? "Next highlight" : "Skip animation"}
        >
          <FastForward className="w-3.5 h-3.5 text-main" />
          <span>{reelProgress ? "Next" : "Skip"}</span>
        </button>
      </div>
    </div>
  );
});
