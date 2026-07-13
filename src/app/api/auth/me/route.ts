import { NextResponse } from "next/server";
import { getUserFromRequest } from "@/lib/auth";
import prisma from "@/lib/prisma";

export async function GET(req: Request) {
  const user = await getUserFromRequest(req);

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Get user's servers
  const servers = await prisma.server.findMany({
    where: { userId: user.id },
    include: { node: true },
  });

  // Get default plan limits (or specific user plans if extended later)
  const planLimits = await prisma.planLimit.findUnique({
    where: { name: "DEFAULT" },
  });

  return NextResponse.json({
    user: {
      id: user.id,
      username: user.username,
      email: user.email,
      pterodactylUsername: user.pterodactylUsername,
      pterodactylUserId: user.pterodactylUserId,
      avatar: user.discordProfile?.avatar,
      discordId: user.discordProfile?.discordId,
    },
    servers,
    limits: planLimits || {
      maxCpu: 200,
      maxRam: 6144,
      maxDisk: 10240,
      maxSlots: 1,
    },
  });
}
