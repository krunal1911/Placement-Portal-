const PDFDocument = require("pdfkit");
const { prisma } = require("../../database/config/db");
const { uploadFile } = require("../../database/config/cloudinary");
const renderView = require("../utils/renderView");
const extractPdfText = require("../utils/extractPdfText");

function activeUserId(req) {
  const u = req.user || (req.session && req.session.user);
  return u ? u.id || u._id : null;
}

function serializeWebUser(user, companiesApplied = 0) {
  return {
    _id: user.id,
    id: user.id,
    name: user.name,
    email: user.email,
    branch: user.branch,
    semester: user.semester,
    phone: user.phone || "",
    cgpa: user.cgpa || 0,
    skills: user.skills || "",
    linkedin: user.linkedin || "",
    github: user.github || "",
    resume: user.resumeUrl || user.resumeName || "",
    resumeName: user.resumeName || "",
    profileImage: user.profileImage || "default.png",
    testsTaken: user.testsTaken || 0,
    averageScore: Number((user.averageScore || 0).toFixed(1)),
    companiesApplied,
    projects: (user.projects || []).map((p) => ({
      _id: p.id,
      id: p.id,
      title: p.title,
      tech: p.tech || "",
      desc: p.description || "",
      description: p.description || ""
    }))
  };
}

function serializeWebCompany(c) {
  return {
    _id: c.id,
    id: c.id,
    companyName: c.companyName,
    jobRole: c.jobRole,
    package: c.packageLpa,
    packageLpa: c.packageLpa,
    location: c.location,
    workMode: c.workMode || "Hybrid",
    eligibility: c.eligibility,
    deadline: c.deadline,
    lastDate: c.deadline,
    description: c.description || "",
    tags: c.tags || []
  };
}

function serializeWebQuestion(q) {
  return {
    _id: q.id,
    id: q.id,
    subject: q.subject,
    topic: q.topic,
    difficulty: q.difficulty,
    companyName: q.companyName,
    question: q.question,
    options: q.options,
    answer: q.options[q.correctIndex] || q.options[0] || "",
    correctIndex: q.correctIndex,
    explanation: q.explanation || "",
    marks: q.marks || 1
  };
}

const CAREER_ROADMAPS = {
  "software-developer": {
    title: "Software Developer (SDE)",
    skills: ["DSA", "Java / C++ / Python", "OOP", "SQL", "Git", "System Design"],
    roadmap: ["Master one OOP language", "Solve 200+ DSA problems", "Learn DBMS, OS & CN", "Build 2 full-stack projects", "Practice mock interviews"],
    companies: ["TCS Digital", "Infosys", "Google", "Microsoft", "Amazon"]
  },
  "web-developer": {
    title: "Full-Stack Web Developer",
    skills: ["HTML/CSS", "JavaScript/TS", "React", "Node.js", "PostgreSQL", "Docker"],
    roadmap: ["Semantic HTML, CSS & JS", "React state & hooks", "Node.js + Express REST APIs", "PostgreSQL & Prisma modeling", "Deploy with CI/CD"],
    companies: ["Accenture", "Atlassian", "Adobe", "Swiggy", "Infosys"]
  },
  "android-developer": {
    title: "Android Developer",
    skills: ["Kotlin", "Jetpack Compose", "Coroutines", "MVVM", "Retrofit", "Room"],
    roadmap: ["Master Kotlin basics & OOP", "Jetpack Compose + Material 3", "MVVM + StateFlow", "Retrofit REST API integration", "Publish portfolio apps"],
    companies: ["Google", "PhonePe", "Flipkart", "Zomato", "Razorpay"]
  },
  "data-analyst": {
    title: "Data Analyst",
    skills: ["SQL", "Excel", "Power BI", "Tableau", "Python", "Statistics"],
    roadmap: ["SQL joins & window functions", "Excel KPI modeling", "Power BI / Tableau dashboards", "Python Pandas cleaning", "Publish 3 case studies"],
    companies: ["Deloitte", "EY", "KPMG", "Mu Sigma", "Amazon"]
  },
  "ai-ml": {
    title: "AI / ML Engineer",
    skills: ["Python", "NumPy/Pandas", "Scikit-learn", "PyTorch", "LLMs & RAG", "FastAPI"],
    roadmap: ["Linear algebra & stats", "Classical ML algorithms", "Deep learning with PyTorch", "Build LLM/RAG apps", "Deploy via FastAPI"],
    companies: ["NVIDIA", "Microsoft", "Fractal", "TCS Research", "IBM"]
  }
};

// ─── View Handlers ────────────────────────────────────────────────────────────
exports.showDashboard = (req, res) => renderView(res, "dashboard.html");
exports.showPresentation = (req, res) => renderView(res, "presentation.html");
exports.showProfile = (req, res) => renderView(res, "profile.html");
exports.showResume = (req, res) => renderView(res, "resume.html");
exports.showAptitude = (req, res) => renderView(res, "aptitude.html");
exports.showTechnical = (req, res) => renderView(res, "technical.html");
exports.showCombined = (req, res) => renderView(res, "combined.html");
exports.showCareerGuide = (req, res) => renderView(res, "career-guide.html");
exports.showLeaderboard = (req, res) => renderView(res, "leaderboard.html");
exports.showPlacementDrives = (req, res) => renderView(res, "placement-drives.html");
exports.showHistory = (req, res) => renderView(res, "history.html");
exports.showMyApplications = (req, res) => renderView(res, "my-applications.html");
exports.showMockInterview = (req, res) => renderView(res, "mock-interview.html");

// ─── Student APIs ─────────────────────────────────────────────────────────────
exports.getCurrentUser = async (req, res) => {
  try {
    const id = activeUserId(req);
    if (!id) return res.status(401).json({ error: "Not Logged In" });
    const user = await prisma.user.findUnique({ where: { id }, include: { projects: true } });
    if (!user) return res.status(404).json({ error: "User not found" });
    res.json(serializeWebUser(user));
  } catch (err) {
    console.error("getCurrentUser:", err);
    res.status(500).json({ error: "Server Error" });
  }
};

exports.getUserCompletionData = async (req, res) => {
  try {
    const id = activeUserId(req);
    if (!id) return res.status(401).json({ error: "Login First" });
    const [user, companiesApplied] = await Promise.all([
      prisma.user.findUnique({ where: { id }, include: { projects: { orderBy: { createdAt: "desc" } } } }),
      prisma.application.count({ where: { userId: id } })
    ]);
    if (!user) return res.status(404).json({ error: "User not found" });
    res.json(serializeWebUser(user, companiesApplied));
  } catch (err) {
    console.error("getUserCompletionData:", err);
    res.status(500).json({ error: "Server Error" });
  }
};

exports.getDashboardData = async (req, res) => {
  try {
    const id = activeUserId(req);
    if (!id) return res.status(401).json({ error: "Login First" });
    const [user, companiesApplied] = await Promise.all([
      prisma.user.findUnique({ where: { id } }),
      prisma.application.count({ where: { userId: id } })
    ]);
    if (!user) return res.status(404).json({ error: "User not found" });
    res.json({
      name: user.name,
      email: user.email,
      testsTaken: user.testsTaken || 0,
      averageScore: Number((user.averageScore || 0).toFixed(1)),
      resume: user.resumeUrl || user.resumeName || null,
      companiesApplied
    });
  } catch (err) {
    console.error("getDashboardData:", err);
    res.status(500).json({ error: "Error loading dashboard data" });
  }
};

exports.getHistoryData = async (req, res) => {
  try {
    const id = activeUserId(req);
    if (!id) return res.status(401).json({ error: "Login First" });
    const results = await prisma.testResult.findMany({
      where: { userId: id },
      orderBy: { createdAt: "desc" }
    });
    res.json(
      results.map((r) => ({
        _id: r.id,
        id: r.id,
        score: r.score,
        totalQuestions: r.totalQuestions,
        percentage: r.percentage,
        testType: r.examType.charAt(0) + r.examType.slice(1).toLowerCase(),
        companyName: r.companyName,
        createdAt: r.createdAt
      }))
    );
  } catch (err) {
    console.error("getHistoryData:", err);
    res.status(500).json({ error: "Server Error" });
  }
};

exports.getLeaderboardData = async (req, res) => {
  try {
    const users = await prisma.user.findMany({
      orderBy: [{ averageScore: "desc" }, { testsTaken: "desc" }],
      take: 50
    });
    res.json(
      users.map((u) => ({
        _id: u.id,
        name: u.name,
        branch: u.branch,
        testsTaken: u.testsTaken,
        averageScore: Number((u.averageScore || 0).toFixed(1))
      }))
    );
  } catch (err) {
    console.error("getLeaderboardData:", err);
    res.status(500).json({ error: "Server Error" });
  }
};

exports.getCompanies = async (req, res) => {
  try {
    const companies = await prisma.company.findMany({ orderBy: { createdAt: "desc" } });
    res.json(companies.map(serializeWebCompany));
  } catch (err) {
    console.error("getCompanies:", err);
    res.status(500).json({ error: "Server Error" });
  }
};

exports.getMyApplicationsData = async (req, res) => {
  try {
    const id = activeUserId(req);
    if (!id) return res.status(401).json({ error: "Login First" });
    const apps = await prisma.application.findMany({
      where: { userId: id },
      include: { company: true },
      orderBy: { appliedAt: "desc" }
    });
    const statusMap = {
      APPLIED: "Applied",
      SHORTLISTED: "Shortlisted",
      INTERVIEW_SCHEDULED: "Interview Scheduled",
      SELECTED: "Selected",
      REJECTED: "Rejected"
    };
    res.json(
      apps.map((a) => ({
        _id: a.id,
        id: a.id,
        status: statusMap[a.status] || a.status,
        appliedAt: a.appliedAt,
        companyId: serializeWebCompany(a.company)
      }))
    );
  } catch (err) {
    console.error("getMyApplicationsData:", err);
    res.status(500).json({ error: "Server Error" });
  }
};

exports.getNotifications = async (req, res) => {
  try {
    const id = activeUserId(req);
    if (!id) return res.status(401).json({ error: "Login First" });
    const list = await prisma.notification.findMany({
      where: { OR: [{ userId: id }, { userId: null }] },
      orderBy: { createdAt: "desc" },
      take: 30
    });
    res.json(list.map((n) => ({ _id: n.id, id: n.id, title: n.title, message: n.message, isRead: n.isRead, createdAt: n.createdAt })));
  } catch (err) {
    console.error("getNotifications:", err);
    res.status(500).json({ error: "Server Error" });
  }
};

exports.getCareerGuideRoadmap = (req, res) => {
  const key = String(req.params.career || "").toLowerCase();
  const data = CAREER_ROADMAPS[key] || CAREER_ROADMAPS["software-developer"];
  res.json(data);
};

exports.getQuestions = async (req, res) => {
  try {
    const company = String(req.query.company || "General").trim();
    const list = await prisma.question.findMany({
      where: {
        examCategory: "APTITUDE",
        ...(company.toLowerCase() !== "general" ? { companyName: { equals: company, mode: "insensitive" } } : {})
      },
      orderBy: { createdAt: "asc" }
    });
    const fallback = list.length ? list : await prisma.question.findMany({ where: { examCategory: "APTITUDE" } });
    res.json(fallback.map(serializeWebQuestion));
  } catch (err) {
    console.error("getQuestions:", err);
    res.status(500).json({ error: "Server Error" });
  }
};

exports.getTechnicalQuestions = async (req, res) => {
  try {
    const company = String(req.query.company || "General").trim();
    const list = await prisma.question.findMany({
      where: {
        examCategory: "TECHNICAL",
        ...(company.toLowerCase() !== "general" ? { companyName: { equals: company, mode: "insensitive" } } : {})
      },
      orderBy: { createdAt: "asc" }
    });
    const fallback = list.length ? list : await prisma.question.findMany({ where: { examCategory: "TECHNICAL" } });
    res.json(fallback.map(serializeWebQuestion));
  } catch (err) {
    console.error("getTechnicalQuestions:", err);
    res.status(500).json({ error: "Server Error" });
  }
};

exports.verifyTokenAPI = async (req, res) => {
  try {
    const { company, token } = req.query;
    if (!company || company === "General") return res.json({ valid: true });
    const link = await prisma.activeExamLink.findUnique({ where: { token: String(token || "") } });
    if (!link || !link.isActive || link.companyName.toLowerCase() !== company.toLowerCase() || Date.now() > new Date(link.expiresAt).getTime()) {
      return res.status(410).json({ valid: false, message: "Exam token stopped or expired." });
    }
    res.json({ valid: true });
  } catch (err) {
    console.error("verifyTokenAPI:", err);
    res.status(500).json({ valid: false });
  }
};

// ─── Write Actions ────────────────────────────────────────────────────────────
exports.updateProfile = async (req, res) => {
  try {
    const id = activeUserId(req);
    if (!id) return res.status(401).json({ error: "Login First" });
    const { name, branch, semester, phone, cgpa, skills, linkedin, github, projects } = req.body || {};

    const updated = await prisma.user.update({
      where: { id },
      data: {
        ...(name !== undefined ? { name: String(name).trim() } : {}),
        ...(branch !== undefined ? { branch: String(branch).trim() } : {}),
        ...(semester !== undefined ? { semester: String(semester).trim() } : {}),
        ...(phone !== undefined ? { phone: String(phone).trim() } : {}),
        ...(cgpa !== undefined ? { cgpa: Number(cgpa) || 0 } : {}),
        ...(skills !== undefined ? { skills: String(skills).trim() } : {}),
        ...(linkedin !== undefined ? { linkedin: String(linkedin).trim() } : {}),
        ...(github !== undefined ? { github: String(github).trim() } : {})
      },
      include: { projects: true }
    });

    if (Array.isArray(projects)) {
      await prisma.project.deleteMany({ where: { userId: id } });
      if (projects.length > 0) {
        await prisma.project.createMany({
          data: projects.filter((p) => p && p.title).map((p) => ({
            userId: id,
            title: String(p.title),
            tech: String(p.tech || ""),
            description: String(p.desc || p.description || "")
          }))
        });
      }
    }

    res.json({ success: true, message: "Profile updated successfully!", user: serializeWebUser(updated) });
  } catch (err) {
    console.error("updateProfile:", err);
    res.status(500).json({ error: "Failed to update profile" });
  }
};

exports.uploadProfileImage = async (req, res) => {
  try {
    const id = activeUserId(req);
    if (!req.file) return res.status(400).send("No image file selected.");
    let imageUrl = "";
    try {
      const uploaded = await uploadFile(req.file.buffer, "profiles", "image");
      imageUrl = uploaded.secure_url || uploaded.url || "";
    } catch {
      imageUrl = `data:${req.file.mimetype};base64,${req.file.buffer.toString("base64")}`;
    }
    await prisma.user.update({ where: { id }, data: { profileImage: imageUrl } });
    res.json({ success: true, profileImage: imageUrl });
  } catch (err) {
    console.error("uploadProfileImage:", err);
    res.status(500).send("Failed to upload profile image.");
  }
};

exports.uploadResume = async (req, res) => {
  try {
    const id = activeUserId(req);
    if (!req.file) return res.status(400).send("Please select a PDF file.");
    let resumeUrl = "";
    try {
      const uploaded = await uploadFile(req.file.buffer, "resumes", "raw");
      resumeUrl = uploaded.secure_url || uploaded.url || "";
    } catch {
      resumeUrl = req.file.originalname;
    }
    await prisma.user.update({
      where: { id },
      data: { resumeName: req.file.originalname, resumeUrl }
    });
    await prisma.notification.create({
      data: {
        userId: id,
        title: "Resume Uploaded",
        message: `${req.file.originalname} uploaded successfully.`,
        category: "RESUME"
      }
    });
    res.json({ success: true, message: "Resume uploaded successfully!", resume: resumeUrl });
  } catch (err) {
    console.error("uploadResume:", err);
    res.status(500).send("Failed to upload resume.");
  }
};

exports.viewOwnResume = async (req, res) => {
  const id = activeUserId(req);
  const user = await prisma.user.findUnique({ where: { id } });
  if (user && user.resumeUrl && user.resumeUrl.startsWith("http")) {
    return res.redirect(user.resumeUrl);
  }
  res.status(404).send("No uploaded resume PDF URL found for your account.");
};

exports.viewStudentResume = async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: req.params.studentId } });
  if (user && user.resumeUrl && user.resumeUrl.startsWith("http")) {
    return res.redirect(user.resumeUrl);
  }
  res.status(404).send("Student has not uploaded a cloud PDF resume.");
};

exports.buildResume = async (req, res) => {
  try {
    const id = activeUserId(req);
    const user = await prisma.user.findUnique({ where: { id }, include: { projects: true } });
    if (!user) return res.status(404).send("User not found.");
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${user.name.replace(/\s+/g, "_")}_Resume.pdf"`);
    const doc = new PDFDocument({ margin: 50 });
    doc.pipe(res);
    doc.fontSize(22).text(user.name, { align: "center" });
    doc.fontSize(11).text(`${user.email} | ${user.phone || ""} | ${user.branch} (${user.semester})`, { align: "center" });
    doc.moveDown();
    if (user.cgpa) doc.fontSize(12).text(`CGPA: ${user.cgpa}`);
    if (user.skills) doc.moveDown(0.5).fontSize(13).text("Skills").fontSize(11).text(user.skills);
    if (user.linkedin) doc.moveDown(0.3).fontSize(10).text(`LinkedIn: ${user.linkedin}`);
    if (user.github) doc.fontSize(10).text(`GitHub: ${user.github}`);
    if (user.projects && user.projects.length) {
      doc.moveDown().fontSize(13).text("Projects");
      user.projects.forEach((p) => {
        doc.moveDown(0.3).fontSize(11).text(`${p.title} (${p.tech})`).fontSize(10).text(p.description || "");
      });
    }
    doc.end();
  } catch (err) {
    console.error("buildResume:", err);
    res.status(500).send("Failed to generate resume PDF.");
  }
};

exports.deleteResume = async (req, res) => {
  const id = activeUserId(req);
  await prisma.user.update({ where: { id }, data: { resumeName: "", resumeUrl: "" } });
  res.json({ success: true, message: "Resume deleted." });
};

exports.submitTest = async (req, res) => {
  try {
    const id = activeUserId(req);
    if (!id) return res.status(401).json({ error: "Login First" });
    const { score, totalQuestions, testType, companyName } = req.body || {};
    const safeTotal = Math.max(1, Number(totalQuestions) || 1);
    const safeScore = Math.max(0, Math.min(safeTotal, Number(score) || 0));
    const percentage = Math.round(((safeScore * 100) / safeTotal) * 10) / 10;
    const rawType = String(testType || "APTITUDE").toUpperCase();
    const examType = ["APTITUDE", "TECHNICAL", "COMBINED"].includes(rawType) ? rawType : "APTITUDE";

    const result = await prisma.testResult.create({
      data: {
        userId: id,
        examType,
        companyName: String(companyName || "General"),
        score: safeScore,
        totalQuestions: safeTotal,
        percentage
      }
    });

    const stats = await prisma.testResult.aggregate({
      where: { userId: id },
      _count: { id: true },
      _avg: { percentage: true }
    });
    await prisma.user.update({
      where: { id },
      data: {
        testsTaken: stats._count.id || 1,
        averageScore: Math.round((stats._avg.percentage || percentage) * 10) / 10
      }
    });

    res.json({ success: true, result: { ...result, _id: result.id }, score: safeScore, totalQuestions: safeTotal, percentage });
  } catch (err) {
    console.error("submitTest:", err);
    res.status(500).json({ error: "Failed to save test result" });
  }
};

exports.applyCompany = async (req, res) => {
  try {
    const id = activeUserId(req);
    const companyId = req.body?.companyId;
    if (!id || !companyId) return res.status(400).json({ error: "Missing student or company ID" });

    const company = await prisma.company.findUnique({ where: { id: String(companyId) } });
    if (!company) return res.status(404).json({ error: "Company drive not found" });

    const existing = await prisma.application.findUnique({
      where: { userId_companyId: { userId: id, companyId: company.id } }
    });
    if (existing) {
      return res.status(400).json({ error: "Already applied to this company." });
    }

    await prisma.application.create({ data: { userId: id, companyId: company.id, status: "APPLIED" } });
    await prisma.notification.create({
      data: {
        userId: id,
        title: `Applied to ${company.companyName}`,
        message: `Your application for ${company.jobRole} has been submitted.`,
        category: "DRIVE"
      }
    });

    res.json({ success: true, message: `Successfully applied to ${company.companyName}!` });
  } catch (err) {
    console.error("applyCompany:", err);
    res.status(500).json({ error: "Failed to submit application" });
  }
};

exports.startMockInterview = (req, res) => {
  const category = String(req.body?.category || "HR");
  const prompts = {
    HR: "Tell me about yourself and highlight one project you are most proud of.",
    Technical: "Explain the difference between INNER JOIN and LEFT JOIN with a real example.",
    DSA: "How would you detect a cycle in a linked list in O(1) extra space?"
  };
  res.json({
    sessionId: `mock_${Date.now()}`,
    category,
    question: prompts[category] || prompts.HR,
    questionNumber: 1,
    totalQuestions: 3
  });
};

exports.evaluateMockAnswer = (req, res) => {
  const answer = String(req.body?.answer || "").trim();
  const words = answer ? answer.split(/\s+/).length : 0;
  const score = words >= 28 ? 9 : words >= 16 ? 8 : words >= 8 ? 7 : 5;
  res.json({
    score,
    feedback: words >= 16 ? "Clear and well-structured answer!" : "Try adding a concrete example using the STAR method.",
    nextQuestion: "What is the most challenging bug you fixed recently, and how did you debug it?"
  });
};

exports.analyzeATSResume = async (req, res) => {
  try {
    const id = activeUserId(req);
    const user = await prisma.user.findUnique({ where: { id }, include: { projects: true } });
    const rawText = req.body?.resumeText || (user ? `${user.name} ${user.skills} ${user.branch}` : "");
    const text = String(rawText).toLowerCase();
    const keywords = ["kotlin", "java", "javascript", "node", "react", "sql", "postgresql", "git", "rest api", "dsa", "dbms"];
    const matched = keywords.filter((k) => text.includes(k));
    const missing = keywords.filter((k) => !text.includes(k));
    const score = Math.min(100, Math.max(40, Math.round((matched.length / keywords.length) * 60 + 35)));
    res.json({ score, matchedKeywords: matched, missingKeywords: missing.slice(0, 5), extractPdfTextAvailable: !!extractPdfText });
  } catch (err) {
    console.error("analyzeATSResume:", err);
    res.status(500).json({ error: "ATS analysis failed" });
  }
};
