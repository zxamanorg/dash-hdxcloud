import crypto from "crypto";

const PANEL_URL = process.env.PTERODACTYL_PANEL_URL;
const APP_KEY = process.env.PTERODACTYL_APP_API_KEY;
const CLIENT_KEY = process.env.PTERODACTYL_CLIENT_API_KEY;

if (!PANEL_URL || !APP_KEY) {
  console.warn("Pterodactyl URL or Application API Key is not set in environment variables.");
}

async function appFetch(endpoint: string, options: RequestInit = {}) {
  const url = `${PANEL_URL}${endpoint}`;
  const response = await fetch(url, {
    ...options,
    headers: {
      "Authorization": `Bearer ${APP_KEY}`,
      "Accept": "application/json",
      "Content-Type": "application/json",
      ...options.headers,
    },
  });

  if (!response.ok) {
    let errorText = "";
    try {
      const errJson = await response.json();
      errorText = JSON.stringify(errJson);
    } catch {
      errorText = await response.text();
    }
    throw new Error(`Pterodactyl Application API Error [${response.status}]: ${errorText}`);
  }

  if (response.status === 204) return null;
  return response.json();
}

async function clientFetch(endpoint: string, options: RequestInit = {}) {
  const url = `${PANEL_URL}${endpoint}`;
  const response = await fetch(url, {
    ...options,
    headers: {
      "Authorization": `Bearer ${CLIENT_KEY}`,
      "Accept": "application/json",
      "Content-Type": "application/json",
      ...options.headers,
    },
  });

  if (!response.ok) {
    let errorText = "";
    try {
      const errJson = await response.json();
      errorText = JSON.stringify(errJson);
    } catch {
      errorText = await response.text();
    }
    throw new Error(`Pterodactyl Client API Error [${response.status}]: ${errorText}`);
  }

  if (response.status === 204) return null;
  return response.json();
}

export const pterodactyl = {
  // --- USER OPERATIONS ---
  async getUserByEmail(email: string) {
    try {
      const data = await appFetch(`/api/application/users?filter[email]=${encodeURIComponent(email)}`);
      if (data && data.data && data.data.length > 0) {
        return data.data[0].attributes;
      }
      return null;
    } catch (e: any) {
      if (e.message?.includes("404")) return null;
      throw e;
    }
  },

  async createUser(email: string, username: string, firstName: string, lastName: string) {
    // Generate secure temporary password
    const tempPassword = crypto.randomBytes(16).toString("hex") + "A1!";
    const payload = {
      email,
      username: username.replace(/[^a-zA-Z0-9]/g, "").toLowerCase() || "hdxuser",
      first_name: firstName || "Discord",
      last_name: lastName || "User",
      password: tempPassword,
    };

    const data = await appFetch("/api/application/users", {
      method: "POST",
      body: JSON.stringify(payload),
    });

    return {
      user: data.attributes,
      generatedPassword: tempPassword,
    };
  },

  async updateUserPassword(pterodactylUserId: number, password: string, email: string, username: string) {
    const payload = {
      email,
      username: username.replace(/[^a-zA-Z0-9]/g, "").toLowerCase(),
      first_name: "Discord",
      last_name: "User",
      password,
    };

    const data = await appFetch(`/api/application/users/${pterodactylUserId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });

    return data.attributes;
  },

  // --- NODE & ALLOCATION OPERATIONS ---
  async getFirstUnassignedAllocation(pterodactylNodeId: number) {
    const data = await appFetch(`/api/application/nodes/${pterodactylNodeId}/allocations`);
    if (data && data.data && data.data.length > 0) {
      const unassigned = data.data.find((item: any) => !item.attributes.assigned);
      if (unassigned) {
        return unassigned.attributes;
      }
    }
    throw new Error(`No unassigned allocations found on node ${pterodactylNodeId}`);
  },

  // --- SERVER OPERATIONS ---
  async createServer(params: {
    name: string;
    pterodactylUserId: number;
    eggId: number;
    pterodactylNodeId: number;
    cpuLimitPercent: number; // e.g. 200 = 2 cores
    ramLimitMb: number;
    diskLimitMb: number;
    minecraftVersion?: string;
  }) {
    // 1. Get location id or default allocation
    const allocation = await this.getFirstUnassignedAllocation(params.pterodactylNodeId);

    // 2. Set default egg and docker image values
    // Spigot/Paper (Egg ID 1) uses java 17/21. Vanilla (Egg ID 4) uses java 17/21.
    // Let's use standard pterodactyl ghcr java images.
    let dockerImage = "ghcr.io/pterodactyl/yolks:java_17";
    let startup = "java -Xms128M -XX:MaxRAMPercentage=95.0 -jar {{SERVER_JARFILE}}";
    
    if (params.eggId === 1) {
      // Paper startup Command from API includes Terminal details
      startup = "java -Xms128M -XX:MaxRAMPercentage=95.0 -Dterminal.jline=false -Dterminal.ansi=true -jar {{SERVER_JARFILE}}";
    }

    const payload = {
      name: params.name,
      user: params.pterodactylUserId,
      egg: params.eggId,
      nest: 1, // Minecraft nest
      docker_image: dockerImage,
      startup: startup,
      limits: {
        memory: params.ramLimitMb,
        swap: 0,
        disk: params.diskLimitMb,
        io: 500,
        cpu: params.cpuLimitPercent,
      },
      feature_limits: {
        databases: 0,
        backups: 0,
        allocations: 1,
      },
      environment: {
        SERVER_JARFILE: "server.jar",
        MINECRAFT_VERSION: params.minecraftVersion || "latest",
        VANILLA_VERSION: params.minecraftVersion || "latest",
      },
      allocation: {
        default: allocation.id,
      },
    };

    const data = await appFetch("/api/application/servers", {
      method: "POST",
      body: JSON.stringify(payload),
    });

    return {
      server: data.attributes,
      ip: allocation.ip,
      port: allocation.port,
    };
  },

  async deleteServer(pterodactylServerId: number) {
    return appFetch(`/api/application/servers/${pterodactylServerId}`, {
      method: "DELETE",
    });
  },

  // --- CLIENT SERVER POWER & STATUS OPERATIONS ---
  async sendPowerAction(serverIdentifier: string, action: "start" | "stop" | "restart" | "kill") {
    return clientFetch(`/api/client/servers/${serverIdentifier}/power`, {
      method: "POST",
      body: JSON.stringify({ action }),
    });
  },

  async getServerResources(serverIdentifier: string) {
    try {
      const data = await clientFetch(`/api/client/servers/${serverIdentifier}/resources`);
      return data.attributes;
    } catch (e: any) {
      // Return offline stats if server cannot be contacted
      return {
        current_state: "offline",
        is_suspended: false,
        resources: {
          memory_bytes: 0,
          cpu_absolute: 0,
          disk_bytes: 0,
          network_rx_bytes: 0,
          network_tx_bytes: 0,
        },
      };
    }
  },
};
