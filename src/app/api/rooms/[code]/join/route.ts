import { NextResponse } from "next/server";
import { notifyRoomUpdated } from "@/lib/roomBroadcaster";
import { RoomError, joinRoom } from "@/lib/roomStore";
import type { JoinRoomRequest } from "@/types/room";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  req: Request,
  context: { params: Promise<{ code: string }> }
) {
  try {
    const { code } = await context.params;
    const body = (await req.json()) as Partial<JoinRoomRequest>;
    if (!body.clientId || typeof body.clientId !== "string") {
      return NextResponse.json({ error: "Missing clientId" }, { status: 400 });
    }

    const result = await joinRoom(code, {
      clientId: body.clientId,
      playerName: body.playerName,
    });

    notifyRoomUpdated(result.room);

    return NextResponse.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    if (err instanceof RoomError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: "Failed to join room" },
      { status: 500 }
    );
  }
}
