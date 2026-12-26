require("dotenv").config();

const express = require("express");
const session = require("express-session");
const path = require("path");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");

const connectDB = require("./database/config/db");
const { prisma } = connectDB;

const authRoutes = require("./backend/routes/authRoutes");
const studentRoutes = require("./backend/routes/studentRoutes");
const adminRoutes = require("./backend/routes/adminRoutes");
const renderView = require("./backend/utils/renderView");

const app = express();

// Ensure Neon PostgreSQL connection is warm
app.use(async (req, res, next) => {
  if (!connectDB.isReady()) {
    await connectDB();
  }
  next();
});

app.set("trust proxy", 1);

app.use(
  helmet({
    contentSecurityPolicy: false
  })
);

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 50,
  message: "Too many requests from this IP, please try again after 15 minutes.",
  standardHeaders: true,
  legacyHeaders: false,
  validate: { trustProxy: false },
  skip: () => !!process.env.VERCEL
});
app.use("/login", authLimiter);
app.use("/admin-login", authLimiter);
app.use("/register", authLimiter);

app.use(express.json({ limit: "5mb" }));
app.use(express.urlencoded({ extended: true }));

// Session config (auth tokens in Bearer headers handle multi-tab isolation cleanly)
app.use(
  session({
    secret: process.env.SESSION_SECRET || "placementPortalSecret",
    resave: false,
    saveUninitialized: false,
    cookie: {
      maxAge: 2 * 60 * 60 * 1000,
      httpOnly: true,
      secure: false,
      sameSite: "lax"
    }
  })
);

// Static files & views
app.use(express.static(path.join(process.cwd(), "frontend/public")));
app.use("/uploads", express.static(path.join(process.cwd(), "frontend/public/uploads")));
app.set("views", path.join(process.cwd(), "frontend/views"));

app.get("/uploads/profiles/default.png", (req, res) => {
  res.setHeader("Content-Type", "image/svg+xml");
  res.setHeader("Cache-Control", "public, max-age=86400");
  res.send(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><rect width="128" height="128" rx="64" fill="#e2e8f0"/><circle cx="64" cy="48" r="22" fill="#94a3b8"/><path d="M24 114c4-22 20-34 40-34s36 12 40 34" fill="#94a3b8"/></svg>'
  );
});

app.get("/health", async (req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: "ok", database: "postgresql", dbReady: true });
  } catch (err) {
    res.status(503).json({ status: "error", database: "postgresql", dbReady: false, message: err.message });
  }
});

app.get("/", (req, res) => {
  renderView(res, "index.html");
});

app.use("/", authRoutes);
app.use("/", studentRoutes);
app.use("/", adminRoutes);

app.use((req, res) => {
  res.status(404);
  renderView(res, "404.html");
});

app.use((err, req, res, _next) => {
  console.error(err);
  res.status(500);
  renderView(res, "500.html");
});

module.exports = app;

if (require.main === module) {
  const PORT = process.env.PORT || 3000;
  connectDB().then(() => {
    app.listen(PORT, () => {
      console.log(`✅ Placement Portal Website (PostgreSQL + Prisma) running on http://localhost:${PORT}`);
    });
  });
}
