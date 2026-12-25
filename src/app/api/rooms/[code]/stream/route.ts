import { RoomError, getRoomState } from "@/lib/roomStore";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const POLL_INTERVAL_MS = 180;
const HEARTBEAT_INTERVAL_MS = 10_000;
const MAX_STREAM_MS = 52_000;

export async function GET(
  req: Request,
  context: { params: Promise<{ code: string }> }
) {
  const { code } = await context.params;
  const url = new URL(req.url);
  const clientId = url.searchParams.get("clientId") ?? undefined;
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
  const startedAt = Date.now();
  let lastHeartbeat = startedAt;
  let closed = false;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const sendEvent = (event: string, data: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(
            encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
          );
        } catch {
          closed = true;
        }
      };

      const sendComment = (text: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`: ${text}\n\n`));
        } catch {
          closed = true;
        }
      };

      req.signal.addEventListener("abort", () => {
        closed = true;
        try {
          controller.close();
        } catch {
          // already closed
        }
      });

      // Push initial room snapshot
      if (initial.room.version >= lastVersion) {
        lastVersion = initial.room.version;
        sendEvent("room", initial);
      }

      while (!closed && Date.now() - startedAt < MAX_STREAM_MS) {
        await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
        if (closed) break;

        try {
          const snapshot = await getRoomState(code, {
            clientId,
            touchPresence: false,
          });
          if (snapshot.room.version !== lastVersion) {
            lastVersion = snapshot.room.version;
            sendEvent("room", snapshot);
          }
        } catch (err) {
          if (err instanceof RoomError && err.status === 404) {
            sendEvent("room_error", { error: "Room not found" });
            break;
          }
        }

        const now = Date.now();
        if (now - lastHeartbeat >= HEARTBEAT_INTERVAL_MS) {
          lastHeartbeat = now;
          sendComment("hb");
        }
      }

      if (!closed) {
        // Tell client to seamlessly reconnect before Fluid Compute timeout
        sendEvent("close_stream", { reason: "refresh" });
        closed = true;
        try {
          controller.close();
        } catch {
          // already closed
        }
      }
    },
    cancel() {
      closed = true;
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
