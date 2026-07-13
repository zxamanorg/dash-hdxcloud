import prisma from "./prisma";
import bcrypt from "bcryptjs";

async function main() {
  console.log("Starting database seeding...");

  // 1. Seed Plan limits
  const defaultPlan = await prisma.planLimit.upsert({
    where: { name: "DEFAULT" },
    update: {},
    create: {
      name: "DEFAULT",
      maxCpu: 200,      // 200% = 2 cores
      maxRam: 6144,     // 6 GB
      maxDisk: 10240,    // 10 GB
      maxSlots: 1,
    },
  });
  console.log("Plan limits seeded:", defaultPlan);

  // 2. Seed Node-1 (Default Node)
  // Pterodactyl Node ID for Node-1 from API is 1
  const defaultNode = await prisma.node.upsert({
    where: { pterodactylNodeId: 1 },
    update: {},
    create: {
      name: "Node-1",
      pterodactylNodeId: 1,
      isDefault: true,
    },
  });
  console.log("Default node (Node-1) seeded:", defaultNode);

  // 3. Seed Seeded Admin Login
  const adminEmail = "admin@hdxcloud.xyz";
  const adminPassword = "hdxcloudxyz";
  const passwordHash = await bcrypt.hash(adminPassword, 10);

  const adminAccount = await prisma.adminAccount.upsert({
    where: { email: adminEmail },
    update: {
      passwordHash: passwordHash, // Ensure password is correct
    },
    create: {
      email: adminEmail,
      passwordHash: passwordHash,
    },
  });
  console.log("Admin account seeded:", adminAccount.email);

  console.log("Database seeding completed successfully!");
}

main()
  .catch((e) => {
    console.error("Error during seeding:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
