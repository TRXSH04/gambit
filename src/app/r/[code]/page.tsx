import { GambitApp } from "@/components/GambitApp";

interface RoomPageProps {
  params: Promise<{ code: string }>;
}

export default async function RoomPage({ params }: RoomPageProps) {
  const { code } = await params;
  return <GambitApp initialRoomCode={code} />;
}
