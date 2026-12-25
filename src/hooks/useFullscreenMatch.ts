"use client";

import { useCallback, useEffect, useRef, useState } from "react";

interface WebkitDocument extends Document {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
}

interface WebkitHTMLElement extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
}

function getNativeFullscreenElement(): Element | null {
  if (typeof document === "undefined") return null;
  const doc = document as WebkitDocument;
  return doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
}

export interface UseFullscreenMatchResult {
  isFullscreen: boolean;
  toggleFullscreen: () => void;
  exitFullscreen: () => void;
}

export function useFullscreenMatch(): UseFullscreenMatchResult {
  const [isFullscreen, setIsFullscreen] = useState(false);
  const nativeActiveRef = useRef(false);

  const exitFullscreen = useCallback(() => {
    setIsFullscreen(false);
    nativeActiveRef.current = false;

    if (typeof document === "undefined") return;
    const doc = document as WebkitDocument;
    if (getNativeFullscreenElement()) {
      try {
        if (typeof doc.exitFullscreen === "function") {
          void doc.exitFullscreen().catch(() => {});
        } else if (typeof doc.webkitExitFullscreen === "function") {
          void Promise.resolve(doc.webkitExitFullscreen()).catch(() => {});
        }
      } catch {
        // ignore native fullscreen exit errors
      }
    }
  }, []);

  const enterFullscreen = useCallback(() => {
    setIsFullscreen(true);

    if (typeof document === "undefined") return;
    const docEl = document.documentElement as WebkitHTMLElement;
    try {
      if (typeof docEl.requestFullscreen === "function") {
        void docEl
          .requestFullscreen()
          .then(() => {
            nativeActiveRef.current = true;
          })
          .catch(() => {
            // Seamlessly stay in fixed 100dvh viewport fallback
            nativeActiveRef.current = false;
          });
      } else if (typeof docEl.webkitRequestFullscreen === "function") {
        void Promise.resolve(docEl.webkitRequestFullscreen())
          .then(() => {
            nativeActiveRef.current = Boolean(getNativeFullscreenElement());
          })
          .catch(() => {
            nativeActiveRef.current = false;
          });
      }
    } catch {
      nativeActiveRef.current = false;
    }
  }, []);

  const toggleFullscreen = useCallback(() => {
    setIsFullscreen((prev) => {
      if (prev) {
        nativeActiveRef.current = false;
        if (typeof document !== "undefined" && getNativeFullscreenElement()) {
          const doc = document as WebkitDocument;
          try {
            if (typeof doc.exitFullscreen === "function") {
              void doc.exitFullscreen().catch(() => {});
            } else if (typeof doc.webkitExitFullscreen === "function") {
              void Promise.resolve(doc.webkitExitFullscreen()).catch(() => {});
            }
          } catch {
            // ignore
          }
        }
        return false;
      }

      if (typeof document !== "undefined") {
        const docEl = document.documentElement as WebkitHTMLElement;
        try {
          if (typeof docEl.requestFullscreen === "function") {
            void docEl
              .requestFullscreen()
              .then(() => {
                nativeActiveRef.current = true;
              })
              .catch(() => {
                nativeActiveRef.current = false;
              });
          } else if (typeof docEl.webkitRequestFullscreen === "function") {
            void Promise.resolve(docEl.webkitRequestFullscreen())
              .then(() => {
                nativeActiveRef.current = Boolean(getNativeFullscreenElement());
              })
              .catch(() => {
                nativeActiveRef.current = false;
              });
          }
        } catch {
          nativeActiveRef.current = false;
        }
      }
      return true;
    });
  }, []);

  // Keep enterFullscreen referenced cleanly if needed in future
  void enterFullscreen;

  // Sync with browser fullscreenchange / webkitfullscreenchange
  useEffect(() => {
    if (typeof document === "undefined") return;
    const handleFsChange = () => {
      const activeEl = getNativeFullscreenElement();
      if (activeEl) {
        nativeActiveRef.current = true;
        setIsFullscreen(true);
      } else if (nativeActiveRef.current) {
        nativeActiveRef.current = false;
        setIsFullscreen(false);
      }
    };
    document.addEventListener("fullscreenchange", handleFsChange);
    document.addEventListener("webkitfullscreenchange", handleFsChange);
    return () => {
      document.removeEventListener("fullscreenchange", handleFsChange);
      document.removeEventListener("webkitfullscreenchange", handleFsChange);
    };
  }, []);

  // Escape exits maximized fallback mode (modals use capture phase & stopPropagation first)
  useEffect(() => {
    if (!isFullscreen || typeof window === "undefined") return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) {
        e.preventDefault();
        exitFullscreen();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isFullscreen, exitFullscreen]);

  // Lock body scroll while fullscreen is active
  useEffect(() => {
    if (!isFullscreen || typeof document === "undefined") return;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
    };
  }, [isFullscreen]);

  return {
    isFullscreen,
    toggleFullscreen,
    exitFullscreen,
  };
}
