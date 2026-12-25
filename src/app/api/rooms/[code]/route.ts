import { NextResponse } from "next/server";
import { RoomError, getRoomState } from "@/lib/roomStore";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  context: { params: Promise<{ code: string }> }
) {
  try {
    const { code } = await context.params;
    const url = new URL(req.url);
    const clientId = url.searchParams.get("clientId") ?? undefined;
    const sinceParam = url.searchParams.get("sinceVersion");
    const sinceVersion =
      sinceParam !== null && !Number.isNaN(Number(sinceParam))
        ? Number(sinceParam)
        : null;

    const result = await getRoomState(code, {
      clientId,
      touchPresence: Boolean(clientId),
    });

    if (sinceVersion !== null && result.room.version <= sinceVersion) {
      return new NextResponse(null, { status: 304 });
    }

    return NextResponse.json(result, {
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate",
      },
    });
  } catch (err) {
    if (err instanceof RoomError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: "Failed to fetch room" },
      { status: 500 }
    );
  }
}
