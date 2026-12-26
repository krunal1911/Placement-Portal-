const dns = require("dns");
if (typeof dns.setDefaultResultOrder === "function") {
  dns.setDefaultResultOrder("ipv4first");
}

const { PrismaClient } = require("@prisma/client");

function tuneNeonUrl(rawUrl) {
  if (!rawUrl) return rawUrl;
  let url = rawUrl.trim();
  const addParam = (key, value) => {
    if (!url.includes(`${key}=`)) {
      url += (url.includes("?") ? "&" : "?") + `${key}=${value}`;
    }
  };
  if (url.includes("-pooler")) {
    addParam("pgbouncer", "true");
  }
  addParam("connect_timeout", "30");
  addParam("pool_timeout", "30");
  return url;
}

const globalForPrisma = globalThis;

// Prefer DATABASE_URL, tuned with pgbouncer + generous timeouts for Neon cold starts
const dbUrl = tuneNeonUrl(process.env.DATABASE_URL || process.env.DATABASE_URL_UNPOOLED);

const prisma =
  globalForPrisma.__webPlacementPrisma ||
  new PrismaClient({
    datasources: dbUrl ? { db: { url: dbUrl } } : undefined,
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"]
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.__webPlacementPrisma = prisma;
}

let isReady = false;

const connectDB = async () => {
  if (isReady) return true;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      await prisma.$queryRaw`SELECT 1`;
      isReady = true;
      console.log("✅ Neon PostgreSQL connected (shared with Android app & backend API)!");
      return true;
    } catch (err) {
      isReady = false;
      console.warn(`⏳ PostgreSQL attempt ${attempt} failed: ${err.message.split("\n").pop()}`);
      if (attempt < 2) {
        await new Promise((r) => setTimeout(r, 1500));
      }
    }
  }
  console.error("❌ Could not connect to Neon PostgreSQL right now (check Wi-Fi IPv6 or test on mobile hotspot / deploy to Render).");
  return false;
};

connectDB.prisma = prisma;
connectDB.isReady = () => isReady;

module.exports = connectDB;
module.exports.prisma = prisma;
