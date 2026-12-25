import { NextResponse } from "next/server";
import { notifyRoomUpdated } from "@/lib/roomBroadcaster";
import { RoomError, applyRoomMove } from "@/lib/roomStore";
import type { RoomMoveRequest } from "@/types/room";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  req: Request,
  context: { params: Promise<{ code: string }> }
) {
  try {
    const { code } = await context.params;
    const body = (await req.json()) as Partial<RoomMoveRequest>;
    if (!body.clientId || !body.from || !body.to) {
      return NextResponse.json(
        { error: "Missing clientId, from, or to" },
        { status: 400 }
      );
    }

    const result = await applyRoomMove(code, {
      clientId: body.clientId,
      from: body.from,
      to: body.to,
      promotion: body.promotion,
      preferredKillId: body.preferredKillId,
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
      { error: "Failed to apply move" },
      { status: 500 }
    );
  }
}
