import { NextResponse } from "next/server";
import { getUserFromRequest } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { pterodactyl } from "@/lib/pterodactyl";

export async function POST(
  req: Request,
  props: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await props.params;
    const user = await getUserFromRequest(req);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const server = await prisma.server.findUnique({
      where: { id },
    });

    if (!server || server.userId !== user.id) {
      return NextResponse.json({ error: "Server not found" }, { status: 404 });
    }

    const { action } = await req.json();
    if (!["start", "stop", "restart", "kill"].includes(action)) {
      return NextResponse.json({ error: "Invalid action" }, { status: 400 });
    }

    await pterodactyl.sendPowerAction(server.pterodactylIdentifier, action);

    // Log the power action
    await prisma.serverActivityLog.create({
      data: {
        serverId: server.id,
        userId: user.id,
        action: action.toUpperCase(),
        details: `Sent ${action} power action to server "${server.name}"`,
      },
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error("Power Action Error:", error);
    return NextResponse.json({ error: error.message || "Failed to execute power action" }, { status: 500 });
  }
}
