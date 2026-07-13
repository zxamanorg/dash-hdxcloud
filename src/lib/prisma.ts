import { PrismaClient } from "@prisma/client";
import { PrismaLibSql } from "@prisma/adapter-libsql";
import dotenv from "dotenv";

// Explicitly load .env variables for standalone execution
dotenv.config();

const prismaClientSingleton = () => {
  const rawUrl = process.env.DATABASE_URL || "file:./dev.db";
  // Pass configuration object directly to the adapter in Prisma 7
  const adapter = new PrismaLibSql({
    url: rawUrl,
  });
  return new PrismaClient({ adapter });
};

declare global {
  var prisma: undefined | ReturnType<typeof prismaClientSingleton>;
}

const prisma = globalThis.prisma ?? prismaClientSingleton();

export default prisma;

if (process.env.NODE_ENV !== "production") {
  globalThis.prisma = prisma;
}
