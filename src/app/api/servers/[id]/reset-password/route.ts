import { NextResponse } from "next/server";
import crypto from "crypto";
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

    if (!user.pterodactylUserId || !user.pterodactylUsername || !user.email) {
      return NextResponse.json({ error: "User profile not fully synchronized." }, { status: 400 });
    }

    const server = await prisma.server.findUnique({
      where: { id },
    });

    if (!server || server.userId !== user.id) {
      return NextResponse.json({ error: "Server not found" }, { status: 404 });
    }

    // Generate secure new password
    const newPassword = crypto.randomBytes(12).toString("hex") + "A1!";

    // Update password in Pterodactyl
    await pterodactyl.updateUserPassword(
      user.pterodactylUserId,
      newPassword,
      user.email,
      user.pterodactylUsername
    );

    // Log the password reset action
    await prisma.serverActivityLog.create({
      data: {
        serverId: server.id,
        userId: user.id,
        action: "PASSWORD_RESET",
        details: `Reset Pterodactyl user password for user "${user.username}"`,
      },
    });

    return NextResponse.json({
      success: true,
      password: newPassword,
    });
  } catch (error: any) {
    console.error("Reset Password Error:", error);
    return NextResponse.json({ error: error.message || "Failed to reset server password" }, { status: 500 });
  }
}
