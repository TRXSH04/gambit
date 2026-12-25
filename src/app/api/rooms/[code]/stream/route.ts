import { RoomError, getRoomState } from "@/lib/roomStore";
import { subscribeRoomBroadcast } from "@/lib/roomBroadcaster";
import type { PlayerRole, RoomState } from "@/types/room";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const HEARTBEAT_INTERVAL_MS = 10_000;
const MAX_STREAM_MS = 52_000;

function resolveRole(room: RoomState, clientId?: string): PlayerRole {
  if (!clientId) return "spectator";
  if (room.players.w?.clientId === clientId) return "w";
  if (room.players.b?.clientId === clientId) return "b";
  return "spectator";
}

export async function GET(
  req: Request,
  context: { params: Promise<{ code: string }> }
) {
  const { code } = await context.params;
  const url = new URL(req.url);
  const clientId = url.searchParams.get("clientId")?.trim() || undefined;
  const sinceParam = url.searchParams.get("sinceVersion");
  let lastVersion =
    sinceParam !== null && !Number.isNaN(Number(sinceParam))
      ? Number(sinceParam)
      : -1;

  // Validate room exists before opening SSE stream
  let initial: Awaited<ReturnType<typeof getRoomState>>;
  try {
    initial = await getRoomState(code, {
      clientId,
      touchPresence: Boolean(clientId),
    });
  } catch (err) {
    if (err instanceof RoomError) {
      return new Response(JSON.stringify({ error: err.message }), {
        status: err.status,
        headers: { "Content-Type": "application/json" },
      });
    }
    return new Response(JSON.stringify({ error: "Failed to open stream" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }

  const encoder = new TextEncoder();
  let cleanupFn: (() => void) | null = null;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      let unsubscribe: () => void = () => {};
      let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
      let maxStreamTimer: ReturnType<typeof setTimeout> | null = null;

      const onAbort = () => {
        cleanup(true);
      };

      const cleanup = (closeController: boolean) => {
        if (closed) return;
        closed = true;
        unsubscribe();
        if (heartbeatTimer !== null) {
          clearInterval(heartbeatTimer);
          heartbeatTimer = null;
        }
        if (maxStreamTimer !== null) {
          clearTimeout(maxStreamTimer);
          maxStreamTimer = null;
        }
        req.signal.removeEventListener("abort", onAbort);
        if (closeController) {
          try {
            controller.close();
          } catch {
            // already closed
          }
        }
      };

      cleanupFn = () => cleanup(false);

      const sendEvent = (event: string, data: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(
            encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
          );
        } catch {
          cleanup(false);
        }
      };

      const sendComment = (text: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`: ${text}\n\n`));
        } catch {
          cleanup(false);
        }
      };

      if (req.signal.aborted) {
        cleanup(true);
        return;
      }

      req.signal.addEventListener("abort", onAbort, { once: true });

      // Push initial room snapshot
      if (initial.room.version >= lastVersion) {
        lastVersion = initial.room.version;
        sendEvent("room", initial);
      }

      unsubscribe = subscribeRoomBroadcast(
        code,
        (room) => {
          if (closed) return;
          if (room.version !== lastVersion) {
            lastVersion = room.version;
            sendEvent("room", {
              room,
              role: resolveRole(room, clientId),
            });
          }
        },
        (err) => {
          if (closed) return;
          if (err instanceof RoomError && err.status === 404) {
            sendEvent("room_error", { error: "Room not found" });
            cleanup(true);
          }
        }
      );

      heartbeatTimer = setInterval(() => {
        sendComment("hb");
      }, HEARTBEAT_INTERVAL_MS);

      maxStreamTimer = setTimeout(() => {
        if (!closed) {
          // Tell client to seamlessly reconnect before Fluid Compute timeout
          sendEvent("close_stream", { reason: "refresh" });
          cleanup(true);
        }
      }, MAX_STREAM_MS);
    },
    cancel() {
      cleanupFn?.();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
