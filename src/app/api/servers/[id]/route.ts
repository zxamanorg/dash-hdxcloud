import { NextResponse } from "next/server";
import { getUserFromRequest } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { pterodactyl } from "@/lib/pterodactyl";

export async function DELETE(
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

    // Delete server in Pterodactyl
    try {
      await pterodactyl.deleteServer(server.pterodactylServerId);
    } catch (pError: any) {
      // If server is not found on panel, continue with local deletion
      if (!pError.message?.includes("404")) {
        throw pError;
      }
    }

    // Log the server deletion activity
    await prisma.serverActivityLog.create({
      data: {
        userId: user.id,
        action: "DELETE",
        details: `Deleted server "${server.name}" (Pterodactyl ID: ${server.pterodactylServerId})`,
      },
    });

    // Delete server in database
    await prisma.server.delete({
      where: { id },
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error("Delete Server Error:", error);
    return NextResponse.json({ error: error.message || "Failed to delete server" }, { status: 500 });
  }
}
