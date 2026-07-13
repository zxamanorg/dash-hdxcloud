import { NextResponse } from "next/server";
import { getUserFromRequest } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { pterodactyl } from "@/lib/pterodactyl";

export async function GET(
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

    const stats = await pterodactyl.getServerResources(server.pterodactylIdentifier);

    return NextResponse.json(stats);
  } catch (error: any) {
    console.error("Fetch Resources Error:", error);
    return NextResponse.json({ error: error.message || "Failed to fetch resource usage" }, { status: 500 });
  }
}
