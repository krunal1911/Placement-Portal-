const bcrypt = require("bcryptjs");
const { prisma } = require("../../database/config/db");
const renderView = require("../utils/renderView");
const { sign } = require("../utils/authToken");

exports.showRegister = (req, res) => {
  renderView(res, "register.html");
};

exports.register = async (req, res) => {
  try {
    let { name, email, password, branch, semester } = req.body || {};
    name = name?.trim();
    email = email?.trim().toLowerCase();
    password = password?.trim();
    branch = branch?.trim();
    semester = semester?.trim();

    if (!name || !email || !password || !branch || !semester) {
      return res.status(400).send("Please fill all required fields.");
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).send("Please enter a valid email address.");
    }
    if (password.length < 6) {
      return res.status(400).send("Password must be at least 6 characters.");
    }

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      return res.status(400).send("Email already registered.");
    }

    const semLabel = /^sem/i.test(semester) ? semester : `Sem ${semester}`;
    const passwordHash = await bcrypt.hash(password, 10);
    const user = await prisma.user.create({
      data: { name, email, passwordHash, branch, semester: semLabel }
    });

    await prisma.notification.create({
      data: {
        userId: user.id,
        title: "Welcome to Placement Portal!",
        message: "Complete your profile, upload your resume, and take your first practice test.",
        category: "SYSTEM"
      }
    });

    res.send("Registration Successful");
  } catch (err) {
    console.error("Registration Error:", err);
    if (err.code === "P2002") {
      return res.status(400).send("Email address is already registered.");
    }
    res.status(500).send(err.message || "Registration failed. Please try again.");
  }
};

exports.showLogin = (req, res) => {
  if (req.session && req.session.user) {
    delete req.session.user;
    req.session.save(() => {
      res.clearCookie("connect.sid");
      renderView(res, "login.html");
    });
    return;
  }
  renderView(res, "login.html");
};

exports.login = async (req, res) => {
  try {
    const email = req.body?.email?.trim().toLowerCase();
    const password = req.body?.password?.trim();

    if (!email || !password) {
      return res.status(400).json({ error: "Please fill all fields." });
    }

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      return res.status(400).json({ error: "Invalid Email or Password." });
    }

    const token = sign({
      type: "user",
      id: user.id,
      _id: user.id,
      name: user.name,
      email: user.email,
      branch: user.branch,
      semester: user.semester
    });

    if (!req.session) {
      return res.json({ success: true, message: "Login Successful", token });
    }

    delete req.session.admin;
    req.session.user = {
      id: user.id,
      _id: user.id,
      name: user.name,
      email: user.email,
      branch: user.branch,
      semester: user.semester
    };

    req.session.save((err) => {
      if (err) {
        console.error("Session save error:", err);
        return res.status(500).json({ error: "Session save failed. Please try again." });
      }
      return res.json({ success: true, message: "Login Successful", token });
    });
  } catch (err) {
    console.error("Login Error:", err);
    res.status(500).json({ error: "Something went wrong. Please try again." });
  }
};

exports.logout = (req, res) => {
  if (req.session) {
    delete req.session.user;
    req.session.destroy(() => {
      res.clearCookie("connect.sid");
      res.redirect("/login");
    });
    return;
  }
  res.clearCookie("connect.sid");
  res.redirect("/login");
};

exports.requestPasswordReset = async (req, res) => {
  try {
    const email = req.body?.email?.trim().toLowerCase();
    if (!email) {
      return res.status(400).json({ error: "Please enter your registered email address." });
    }
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      return res.status(404).json({ error: "No student account found with this email address." });
    }
    await prisma.user.update({
      where: { id: user.id },
      data: { passwordResetRequested: true, passwordResetRequestedAt: new Date() }
    });
    res.json({
      success: true,
      message: `Password reset request submitted for ${user.name} (${user.email}). The Placement Admin has been notified!`,
      studentName: user.name
    });
  } catch (err) {
    console.error("Password reset request error:", err);
    res.status(500).json({ error: "Failed to submit password reset request." });
  }
};
