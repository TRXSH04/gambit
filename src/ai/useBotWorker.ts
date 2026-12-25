"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { BotDifficulty } from "@/types/chess";
import type { BotMoveResult } from "./botEngine";
import type { BotWorkerRequest, BotWorkerResponse } from "./botWorker";

interface PendingRequest {
  resolve: (result: BotMoveResult | null) => void;
  reject: (err: Error) => void;
}

export function useBotWorker() {
  const workerRef = useRef<Worker | null>(null);
  const requestIdRef = useRef(0);
  const pendingRef = useRef<Map<number, PendingRequest>>(new Map());
  const [thinking, setThinking] = useState(false);

  useEffect(() => {
    const worker = new Worker(new URL("./botWorker.ts", import.meta.url), {
      type: "module",
    });
    workerRef.current = worker;

    worker.onmessage = (event: MessageEvent<BotWorkerResponse>) => {
      const { requestId, result, error } = event.data;
      const pending = pendingRef.current.get(requestId);
      if (!pending) return;
      pendingRef.current.delete(requestId);
      setThinking(pendingRef.current.size > 0);
      if (error) {
        pending.reject(new Error(error));
      } else {
        pending.resolve(result);
      }
    };

    worker.onerror = (evt) => {
      const err = new Error(evt.message || "Bot worker error");
      for (const pending of pendingRef.current.values()) {
        pending.reject(err);
      }
      pendingRef.current.clear();
      setThinking(false);
    };

    const pendingMap = pendingRef.current;
    return () => {
      worker.terminate();
      workerRef.current = null;
      for (const pending of pendingMap.values()) {
        pending.reject(new Error("Bot worker terminated"));
      }
      pendingMap.clear();
      setThinking(false);
    };
  }, []);

  const requestMove = useCallback(
    (fen: string, difficulty: BotDifficulty): Promise<BotMoveResult | null> => {
      const worker = workerRef.current;
      if (!worker) {
        return Promise.reject(new Error("Bot worker is not ready"));
      }
      const requestId = ++requestIdRef.current;
      setThinking(true);
      return new Promise<BotMoveResult | null>((resolve, reject) => {
        pendingRef.current.set(requestId, { resolve, reject });
        const payload: BotWorkerRequest = { requestId, fen, difficulty };
        worker.postMessage(payload);
      });
    },
    []
  );

  return { requestMove, thinking };
}
