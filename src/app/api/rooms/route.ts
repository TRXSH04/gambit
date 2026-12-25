import { NextResponse } from "next/server";
import { RoomError, createRoom } from "@/lib/roomStore";
import type { CreateRoomRequest } from "@/types/room";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as Partial<CreateRoomRequest>;
    if (!body.clientId || typeof body.clientId !== "string") {
      return NextResponse.json({ error: "Missing clientId" }, { status: 400 });
    }

    const result = await createRoom({
      clientId: body.clientId,
      timeControl: body.timeControl ?? "5+0",
      colorPreference: body.colorPreference ?? "random",
      playerName: body.playerName,
    });

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    if (err instanceof RoomError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: "Failed to create room" },
      { status: 500 }
    );
  }
}
