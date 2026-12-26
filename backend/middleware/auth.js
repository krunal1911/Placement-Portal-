const { prisma } = require("../../database/config/db");
const { verify } = require("../utils/authToken");

function getTokenFromRequest(req) {
  const authHeader = req.headers && req.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) return authHeader.slice(7).trim();
  if (req.query && req.query.tk) return req.query.tk;
  if (req.body && req.body.tk) return req.body.tk;
  return null;
}

function resolveAdmin(req) {
  const token = getTokenFromRequest(req);
  if (token) {
    const payload = verify(token);
    if (payload && payload.type === "admin") {
      return {
        _id: payload.id,
        id: payload.id,
        username: payload.username,
        role: String(payload.role || "admin").toLowerCase(),
        companyName: payload.companyName || ""
      };
    }
    return null;
  }
  if (req.session && req.session.user) return null;
  return (req.session && req.session.admin) || null;
}

function resolveUser(req) {
  const token = getTokenFromRequest(req);
  if (token) {
    const payload = verify(token);
    if (payload && payload.type === "user") {
      return {
        id: payload.id,
        _id: payload._id || payload.id,
        name: payload.name,
        email: payload.email,
        branch: payload.branch,
        semester: payload.semester
      };
    }
    return null;
  }
  if (req.session && req.session.admin) return null;
  return (req.session && req.session.user) || null;
}

function setNoCacheHeaders(res) {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private, max-age=0");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");
}

const requireUserOrAdmin = (req, res, next) => {
  setNoCacheHeaders(res);
  req.admin = resolveAdmin(req);
  req.user = resolveUser(req);
  if (!req.user && !req.admin) {
    if (req.xhr || (req.headers.accept && req.headers.accept.includes("json"))) {
      return res.status(401).json({ error: "Authentication required" });
    }
    return res.redirect("/login");
  }
  next();
};

const requireUser = (req, res, next) => {
  setNoCacheHeaders(res);
  req.user = resolveUser(req);
  if (!req.user) {
    const isJson =
      req.xhr ||
      (req.headers.accept && req.headers.accept.includes("json")) ||
      (req.headers["content-type"] && req.headers["content-type"].includes("json")) ||
      ["POST", "PUT", "DELETE"].includes(req.method);
    if (isJson) {
      return res.status(401).json({ error: "Authentication required. Please log in as a student." });
    }
    const redirectParam = req.query.token ? `?redirect=${encodeURIComponent(req.originalUrl)}` : "";
    return res.redirect(`/login${redirectParam}`);
  }
  next();
};

const requireAdmin = (req, res, next) => {
  setNoCacheHeaders(res);
  req.admin = resolveAdmin(req);
  if (!req.admin) {
    const isJson =
      req.xhr ||
      (req.headers.accept && req.headers.accept.includes("json")) ||
      (req.headers["content-type"] && req.headers["content-type"].includes("json")) ||
      ["POST", "PUT", "DELETE", "PATCH"].includes(req.method);
    if (isJson) {
      return res.status(401).json({ error: "Admin authentication required" });
    }
    return res.redirect("/admin-login");
  }
  next();
};

const requireSuperAdmin = (req, res, next) => {
  setNoCacheHeaders(res);
  req.admin = resolveAdmin(req);
  if (!req.admin) {
    return requireAdmin(req, res, next);
  }
  if (String(req.admin.role).toLowerCase() !== "superadmin") {
    const isJson =
      req.xhr ||
      (req.headers.accept && req.headers.accept.includes("json")) ||
      ["POST", "PUT", "DELETE", "PATCH"].includes(req.method);
    if (isJson) {
      return res.status(403).json({ error: "Forbidden: Super Admin access required" });
    }
    return res.status(403).send("Forbidden: Super Admin access required.");
  }
  next();
};

const verifyExamLink = async (req, res, next) => {
  const { company, token } = req.query;
  const examType = req.path.replace("/", "").toUpperCase();

  if (!company || company.trim().toLowerCase() === "general") {
    return next();
  }
  if (!token) {
    return res.status(403).send("A secure authorization token is required to access this company's assessment.");
  }

  try {
    const link = await prisma.activeExamLink.findUnique({ where: { token: String(token).trim() } });
    if (!link) {
      return res.status(403).send("Invalid or expired exam link token.");
    }
    if (link.companyName.trim().toLowerCase() !== company.trim().toLowerCase() || link.examType !== examType) {
      return res.status(400).send("Exam link parameters do not match the secure token data.");
    }
    if (!link.isActive || Date.now() > new Date(link.expiresAt).getTime()) {
      return res.status(410).send("Exam link has expired or been revoked by the admin.");
    }
    next();
  } catch (err) {
    console.error("verifyExamLink error:", err);
    res.status(500).send("Database error verifying exam link.");
  }
};

module.exports = {
  requireUser,
  requireAdmin,
  requireSuperAdmin,
  requireUserOrAdmin,
  verifyExamLink,
  resolveAdmin,
  resolveUser
};
