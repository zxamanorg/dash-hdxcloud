import { NextResponse } from "next/server";
import { getUserFromRequest } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { pterodactyl } from "@/lib/pterodactyl";

export async function POST(req: Request) {
  try {
    const user = await getUserFromRequest(req);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (!user.pterodactylUserId) {
      return NextResponse.json(
        { error: "Your Pterodactyl account is not fully synchronized. Please log in again." },
        { status: 400 }
      );
    }

    const body = await req.json();
    const { name, eggId, version, cpu, ram, disk } = body;

    // 1. Basic validation
    if (!name || !eggId || !version || !cpu || !ram || !disk) {
      return NextResponse.json({ error: "Missing required fields." }, { status: 400 });
    }

    // 2. Fetch Plan limits
    const planLimits = await prisma.planLimit.findUnique({
      where: { name: "DEFAULT" },
    });

    const maxCpu = planLimits?.maxCpu ?? 200;    // 2 cores = 200%
    const maxRam = planLimits?.maxRam ?? 6144;   // 6 GB in MB
    const maxDisk = planLimits?.maxDisk ?? 10240; // 10 GB in MB
    const maxSlots = planLimits?.maxSlots ?? 1;

    // Validate resource limits
    const cpuPercent = cpu * 100;
    if (cpuPercent > maxCpu) {
      return NextResponse.json({ error: `CPU limit exceeded. Maximum allowed: ${maxCpu / 100} cores.` }, { status: 400 });
    }
    if (ram > maxRam) {
      return NextResponse.json({ error: `RAM limit exceeded. Maximum allowed: ${maxRam} MB.` }, { status: 400 });
    }
    if (disk > maxDisk) {
      return NextResponse.json({ error: `Disk limit exceeded. Maximum allowed: ${maxDisk} MB.` }, { status: 400 });
    }

    // 3. Validate Server Slots limit
    const existingServersCount = await prisma.server.count({
      where: { userId: user.id },
    });

    if (existingServersCount >= maxSlots) {
      return NextResponse.json({ error: `Server slot limit reached. You can create at most ${maxSlots} server.` }, { status: 400 });
    }

    // 4. Find Selected/Default Node
    // We fetch the default node. Admin can update this in the admin panel.
    const defaultNode = await prisma.node.findFirst({
      where: { isDefault: true },
    }) || await prisma.node.findFirst();

    if (!defaultNode) {
      return NextResponse.json({ error: "No node configured on the panel. Please contact an administrator." }, { status: 500 });
    }

    // 5. Create Server in Pterodactyl
    const pServerData = await pterodactyl.createServer({
      name,
      pterodactylUserId: user.pterodactylUserId,
      eggId: parseInt(eggId),
      pterodactylNodeId: defaultNode.pterodactylNodeId,
      cpuLimitPercent: cpuPercent,
      ramLimitMb: ram,
      diskLimitMb: disk,
      minecraftVersion: version,
    });

    // 6. Save Server in Dashboard database
    const newServer = await prisma.server.create({
      data: {
        name,
        pterodactylServerId: pServerData.server.id,
        pterodactylIdentifier: pServerData.server.identifier,
        eggId: parseInt(eggId),
        cpuLimit: cpu,
        ramLimit: ram,
        diskLimit: disk,
        pterodactylIp: pServerData.ip,
        pterodactylPort: pServerData.port,
        userId: user.id,
        nodeId: defaultNode.id,
      },
    });

    // 7. Log activity
    await prisma.serverActivityLog.create({
      data: {
        serverId: newServer.id,
        userId: user.id,
        action: "CREATE",
        details: `Created Minecraft server "${name}" on ${defaultNode.name} (${pServerData.ip}:${pServerData.port})`,
      },
    });

    return NextResponse.json(newServer);
  } catch (error: any) {
    console.error("Create Server Error:", error);
    return NextResponse.json({ error: error.message || "Failed to create server" }, { status: 500 });
  }
}
