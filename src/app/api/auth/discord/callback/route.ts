import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { pterodactyl } from "@/lib/pterodactyl";
import { signToken } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const code = searchParams.get("code");

  if (!code) {
    return NextResponse.redirect(new URL("/auth?error=missing_code", req.url));
  }

  const clientId = process.env.DISCORD_CLIENT_ID!;
  const clientSecret = process.env.DISCORD_CLIENT_SECRET!;
  const redirectUri = process.env.DISCORD_REDIRECT_URI!;

  try {
    // 1. Exchange OAuth code for Discord Access Token
    const tokenResponse = await fetch("https://discord.com/api/oauth2/token", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        grant_type: "authorization_code",
        code,
        redirect_uri: redirectUri,
      }),
    });

    if (!tokenResponse.ok) {
      const errText = await tokenResponse.text();
      console.error("Discord Token Exchange Failed:", errText);
      return NextResponse.redirect(new URL("/auth?error=token_exchange_failed", req.url));
    }

    const tokenData = await tokenResponse.json();
    const accessToken = tokenData.access_token;

    // 2. Fetch User Profile Info from Discord
    const userResponse = await fetch("https://discord.com/api/users/@me", {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    });

    if (!userResponse.ok) {
      return NextResponse.redirect(new URL("/auth?error=fetch_user_failed", req.url));
    }

    const discordUser = await userResponse.json();
    const { id: discordId, username, email, avatar } = discordUser;

    if (!email) {
      return NextResponse.redirect(new URL("/auth?error=email_required", req.url));
    }

    // 3. Find or Create User & Sync with Pterodactyl
    let user = await prisma.user.findUnique({
      where: { email },
      include: { discordProfile: true },
    });

    let pUserId: number | null = null;
    let pUsername: string | null = null;

    if (!user) {
      // Create new user in our DB
      user = await prisma.user.create({
        data: {
          username,
          email,
          role: "USER",
        },
        include: { discordProfile: true },
      });
    }

    pUserId = user.pterodactylUserId;
    pUsername = user.pterodactylUsername;

    // Sync Pterodactyl user if not already set
    if (!pUserId) {
      try {
        const existingPUser = await pterodactyl.getUserByEmail(email);
        if (existingPUser) {
          pUserId = existingPUser.id;
          pUsername = existingPUser.username;
        } else {
          // Create Pterodactyl user
          const { user: newPUser } = await pterodactyl.createUser(
            email,
            username,
            "Discord",
            "User"
          );
          pUserId = newPUser.id;
          pUsername = newPUser.username;
        }

        // Save Pterodactyl mapping details in our database
        user = await prisma.user.update({
          where: { id: user.id },
          data: {
            pterodactylUserId: pUserId,
            pterodactylUsername: pUsername,
          },
          include: { discordProfile: true },
        });
      } catch (pError) {
        console.error("Failed to sync Pterodactyl user account:", pError);
        // Continue flow, we can prompt users or try again later
      }
    }

    // 4. Update or Create Discord Profile
    await prisma.discordProfile.upsert({
      where: { userId: user.id },
      update: {
        discordId,
        username,
        email,
        avatar,
        accessToken,
      },
      create: {
        userId: user.id,
        discordId,
        username,
        email,
        avatar,
        accessToken,
      },
    });

    // 5. Generate User Session JWT
    const sessionToken = signToken({
      userId: user.id,
      role: user.role,
      username: user.username,
      email: user.email,
    });

    // 6. Set HTTP-Only Session Cookie
    const response = NextResponse.redirect(new URL("/dashboard", req.url));
    response.cookies.set("hdxcloud_session", sessionToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 60 * 60 * 24 * 7, // 7 days
      path: "/",
    });

    return response;
  } catch (error) {
    console.error("Discord Callback Error:", error);
    return NextResponse.redirect(new URL("/auth?error=internal_server_error", req.url));
  }
}
