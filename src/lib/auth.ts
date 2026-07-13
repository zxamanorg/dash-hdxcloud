import jwt, { type SignOptions } from "jsonwebtoken";
import prisma from "./prisma";

const JWT_SECRET = process.env.JWT_SECRET || "fallback_super_secret_jwt_key_hdxcloud";

export interface UserSessionPayload {
  userId: string;
  role: string;
  username: string;
  email: string | null;
}

export interface AdminSessionPayload {
  adminId: string;
  email: string;
  role: "ADMIN";
}

export function signToken(payload: any, expiresIn: SignOptions["expiresIn"] = "7d"): string {
  const options: SignOptions = { expiresIn };
  return jwt.sign(payload, JWT_SECRET, options);
}

export function verifyToken(token: string): any {
  try {
    return jwt.verify(token, JWT_SECRET);
  } catch {
    return null;
  }
}

// NextJS Cookie parser
function getCookieValue(cookieString: string, name: string): string | null {
  if (!cookieString) return null;
  const cookies = cookieString.split(";");
  for (let cookie of cookies) {
    const [cookieName, cookieValue] = cookie.trim().split("=");
    if (cookieName === name) {
      return decodeURIComponent(cookieValue);
    }
  }
  return null;
}

export async function getUserFromRequest(req: Request) {
  const cookieHeader = req.headers.get("cookie") || "";
  const token = getCookieValue(cookieHeader, "hdxcloud_session");
  
  if (!token) return null;

  const payload = verifyToken(token) as UserSessionPayload | null;
  if (!payload || payload.role !== "USER") return null;

  // Retrieve user details from database
  const user = await prisma.user.findUnique({
    where: { id: payload.userId },
    include: { discordProfile: true },
  });

  return user;
}

export async function getAdminFromRequest(req: Request) {
  const cookieHeader = req.headers.get("cookie") || "";
  const token = getCookieValue(cookieHeader, "hdxcloud_admin_session");

  if (!token) return null;

  const payload = verifyToken(token) as AdminSessionPayload | null;
  if (!payload || payload.role !== "ADMIN") return null;

  // Verify admin account exists in database
  const admin = await prisma.adminAccount.findUnique({
    where: { id: payload.adminId },
  });

  return admin;
}
