import { NextResponse } from "next/server";
import { notifyRoomUpdated } from "@/lib/roomBroadcaster";
import { RoomError, applyRoomAction } from "@/lib/roomStore";
import type { RoomActionRequest } from "@/types/room";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  req: Request,
  context: { params: Promise<{ code: string }> }
) {
  try {
    const { code } = await context.params;
    const body = (await req.json()) as Partial<RoomActionRequest>;
    if (!body.clientId || !body.action) {
      return NextResponse.json(
        { error: "Missing clientId or action" },
        { status: 400 }
      );
    }

    const room = await applyRoomAction(code, {
      clientId: body.clientId,
      action: body.action,
      playerName: body.playerName,
      cutsceneId: body.cutsceneId,
      reaction: body.reaction,
    });

    notifyRoomUpdated(room);

    return NextResponse.json(
      { room },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    if (err instanceof RoomError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: "Failed to apply room action" },
      { status: 500 }
    );
  }
}
