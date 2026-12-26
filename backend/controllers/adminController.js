const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const ExcelJS = require("exceljs");
const PDFDocument = require("pdfkit");
const { prisma } = require("../../database/config/db");
const renderView = require("../utils/renderView");
const { sign: signAdminToken } = require("../utils/authToken");

const STATUS_TO_ENUM = {
  applied: "APPLIED",
  shortlisted: "SHORTLISTED",
  "interview scheduled": "INTERVIEW_SCHEDULED",
  interview_scheduled: "INTERVIEW_SCHEDULED",
  selected: "SELECTED",
  rejected: "REJECTED"
};

const ENUM_TO_STATUS = {
  APPLIED: "Applied",
  SHORTLISTED: "Shortlisted",
  INTERVIEW_SCHEDULED: "Interview Scheduled",
  SELECTED: "Selected",
  REJECTED: "Rejected"
};

function mapCompany(c) {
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
    description: c.description || "",
    tags: c.tags || []
  };
}

function mapQuestion(q) {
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

// ─── View Pages ───────────────────────────────────────────────────────────────
exports.showAdminLogin = (req, res) => renderView(res, "admin-login.html");
exports.showAdminDashboard = (req, res) => renderView(res, "admin-dashboard.html");
exports.showManageAdmins = (req, res) => renderView(res, "manage-admins.html");
exports.showStudents = (req, res) => renderView(res, "students.html");
exports.showManageQuestions = (req, res) => renderView(res, "add-question.html");
exports.showAddQuestion = (req, res) => renderView(res, "add-question.html");
exports.showImportQuestions = (req, res) => renderView(res, "import-questions.html");
exports.showAddCompany = (req, res) => renderView(res, "add-company.html");
exports.showManageCompanies = (req, res) => renderView(res, "add-company.html");
exports.showResults = (req, res) => renderView(res, "results.html");
exports.showApplications = (req, res) => renderView(res, "applications.html");
exports.showProctoring = (req, res) => renderView(res, "proctoring.html");
exports.showUpdateStatus = (req, res) => renderView(res, "update-status.html");

// ─── Admin Auth ───────────────────────────────────────────────────────────────
exports.adminLogin = async (req, res) => {
  try {
    const username = String(req.body?.username || "").trim();
    const password = String(req.body?.password || "").trim();
    if (!username || !password) return res.status(400).json({ error: "Username and password required." });

    const admin = await prisma.admin.findUnique({ where: { username } });
    if (!admin || !(await bcrypt.compare(password, admin.passwordHash))) {
      return res.status(401).json({ error: "Invalid admin username or password." });
    }

    const roleLower = admin.role.toLowerCase();
    const token = signAdminToken({
      type: "admin",
      id: admin.id,
      username: admin.username,
      role: roleLower,
      companyName: admin.companyName || ""
    });

    if (req.session) {
      delete req.session.user;
      req.session.admin = { _id: admin.id, id: admin.id, username: admin.username, role: roleLower, companyName: admin.companyName || "" };
      return req.session.save(() => res.json({ success: true, token, role: roleLower, username: admin.username, companyName: admin.companyName || "" }));
    }
    res.json({ success: true, token, role: roleLower, username: admin.username, companyName: admin.companyName || "" });
  } catch (err) {
    console.error("adminLogin:", err);
    res.status(500).json({ error: "Admin login failed." });
  }
};

exports.adminLogout = (req, res) => {
  if (req.session) {
    delete req.session.admin;
    return req.session.destroy(() => {
      res.clearCookie("connect.sid");
      res.redirect("/admin-login");
    });
  }
  res.redirect("/admin-login");
};

exports.getCurrentAdmin = (req, res) => {
  if (!req.admin) return res.status(401).json({ error: "Admin authentication required" });
  res.json({ _id: req.admin._id, username: req.admin.username, role: req.admin.role, companyName: req.admin.companyName || "" });
};

// ─── Data APIs ────────────────────────────────────────────────────────────────
exports.getAdminsData = async (req, res) => {
  const admins = await prisma.admin.findMany({ orderBy: { createdAt: "desc" } });
  res.json(admins.map((a) => ({ _id: a.id, id: a.id, username: a.username, role: a.role.toLowerCase(), companyName: a.companyName || "" })));
};

exports.getStudentsData = async (req, res) => {
  const students = await prisma.user.findMany({ orderBy: { createdAt: "desc" } });
  res.json(
    students.map((s) => ({
      _id: s.id,
      id: s.id,
      name: s.name,
      email: s.email,
      branch: s.branch,
      semester: s.semester,
      cgpa: s.cgpa,
      phone: s.phone,
      skills: s.skills,
      resume: s.resumeUrl || s.resumeName || "",
      testsTaken: s.testsTaken,
      averageScore: Number((s.averageScore || 0).toFixed(1)),
      passwordResetRequested: s.passwordResetRequested,
      atsScore: s.resumeName ? "82% (Grade A)" : "Not Scanned"
    }))
  );
};

exports.getExamSettings = async (req, res) => {
  const type = String(req.params.type || "APTITUDE").toUpperCase();
  const s = await prisma.examSettings.findUnique({ where: { examType: type } });
  res.json(s ? { examType: s.examType.toLowerCase(), examName: s.examName, duration: s.durationMinutes } : { examType: type.toLowerCase(), examName: `${type} Assessment`, duration: 15 });
};

exports.updateExamSettings = async (req, res) => {
  const type = String(req.params.type || "APTITUDE").toUpperCase();
  const examName = String(req.body?.examName || `Placement Portal - ${type}`);
  const durationMinutes = Math.max(5, Number(req.body?.duration || req.body?.durationMinutes) || 15);
  const updated = await prisma.examSettings.upsert({
    where: { examType: type },
    update: { examName, durationMinutes },
    create: { examType: type, examName, durationMinutes }
  });
  res.json({ success: true, settings: updated });
};

exports.getQuestionsList = async (req, res) => {
  const examCategory = req.params.type === "aptitude" ? "APTITUDE" : "TECHNICAL";
  const company = String(req.query.company || "").trim();
  const list = await prisma.question.findMany({
    where: {
      examCategory,
      ...(company && company.toLowerCase() !== "all" ? { companyName: { equals: company, mode: "insensitive" } } : {})
    },
    orderBy: { createdAt: "desc" }
  });
  res.json(list.map(mapQuestion));
};

exports.getAdminAnalytics = async (req, res) => {
  try {
    const [totalStudents, totalCompanies, totalApplications, agg, selectedCount, companies] = await Promise.all([
      prisma.user.count(),
      prisma.company.count(),
      prisma.application.count(),
      prisma.testResult.aggregate({ _count: { id: true }, _avg: { percentage: true } }),
      prisma.application.count({ where: { status: "SELECTED" } }),
      prisma.company.findMany()
    ]);

    const pkgNumbers = companies
      .map((c) => parseFloat(String(c.packageLpa || "").replace(/[^\d.]/g, "")))
      .filter((n) => !Number.isNaN(n) && n > 0);
    const avgPkg = pkgNumbers.length ? (pkgNumbers.reduce((a, b) => a + b, 0) / pkgNumbers.length).toFixed(1) : "0.0";
    const maxPkg = pkgNumbers.length ? Math.max(...pkgNumbers).toFixed(1) : "0.0";

    res.json({
      totalStudents,
      totalCompanies,
      totalApplications,
      totalTests: agg._count.id || 0,
      averageScore: Number((agg._avg.percentage || 0).toFixed(1)),
      placedCount: selectedCount,
      unplacedCount: Math.max(0, totalStudents - selectedCount),
      avgPackage: `${avgPkg} LPA`,
      highestPackage: `${maxPkg} LPA`,
      departments: {}
    });
  } catch (err) {
    console.error("getAdminAnalytics:", err);
    res.status(500).json({ error: "Analytics error" });
  }
};

exports.getApplicationsData = async (req, res) => {
  const apps = await prisma.application.findMany({
    include: { user: true, company: true },
    orderBy: { appliedAt: "desc" }
  });
  res.json(
    apps.map((a) => ({
      _id: a.id,
      id: a.id,
      status: ENUM_TO_STATUS[a.status] || a.status,
      appliedAt: a.appliedAt,
      userId: { _id: a.user.id, id: a.user.id, name: a.user.name, email: a.user.email, branch: a.user.branch, cgpa: a.user.cgpa, resume: a.user.resumeUrl || a.user.resumeName || "" },
      companyId: mapCompany(a.company)
    }))
  );
};

exports.getRecentActivity = exports.getApplicationsData;

exports.getResultsData = async (req, res) => {
  const results = await prisma.testResult.findMany({
    include: { user: true },
    orderBy: { createdAt: "desc" },
    take: 100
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
      createdAt: r.createdAt,
      userId: { _id: r.user.id, name: r.user.name, email: r.user.email, branch: r.user.branch }
    }))
  );
};

exports.getProctoringData = async (req, res) => {
  const logs = await prisma.cheatingLog.findMany({ orderBy: { createdAt: "desc" }, take: 100 });
  res.json(logs.map((l) => ({ ...l, _id: l.id })));
};

exports.getCompaniesList = async (req, res) => {
  const list = await prisma.company.findMany({ orderBy: { createdAt: "desc" } });
  res.json(list.map(mapCompany));
};

exports.getMyDrive = async (req, res) => {
  const cname = req.admin?.companyName || "";
  if (!cname) return res.json(null);
  const c = await prisma.company.findFirst({ where: { companyName: { equals: cname, mode: "insensitive" } } });
  res.json(c ? mapCompany(c) : null);
};

// ─── Write Actions ────────────────────────────────────────────────────────────
exports.addCompany = async (req, res) => {
  const { companyName, jobRole, location, eligibility, deadline, description } = req.body || {};
  const packageLpa = req.body?.package || req.body?.packageLpa || "6.0 LPA";
  const created = await prisma.company.create({
    data: {
      companyName: String(companyName || "").trim(),
      jobRole: String(jobRole || "").trim(),
      packageLpa: String(packageLpa).trim(),
      location: String(location || "").trim(),
      eligibility: String(eligibility || "").trim(),
      deadline: String(deadline || "").trim(),
      description: String(description || "").trim()
    }
  });
  res.json({ success: true, company: mapCompany(created) });
};

exports.updateCompanyDrive = async (req, res) => {
  const { companyName, jobRole, location, eligibility, deadline, description } = req.body || {};
  const packageLpa = req.body?.package || req.body?.packageLpa;
  const updated = await prisma.company.update({
    where: { id: req.params.id },
    data: {
      ...(companyName !== undefined ? { companyName: String(companyName) } : {}),
      ...(jobRole !== undefined ? { jobRole: String(jobRole) } : {}),
      ...(packageLpa !== undefined ? { packageLpa: String(packageLpa) } : {}),
      ...(location !== undefined ? { location: String(location) } : {}),
      ...(eligibility !== undefined ? { eligibility: String(eligibility) } : {}),
      ...(deadline !== undefined ? { deadline: String(deadline) } : {}),
      ...(description !== undefined ? { description: String(description) } : {})
    }
  });
  res.json({ success: true, company: mapCompany(updated) });
};

exports.deleteCompany = async (req, res) => {
  await prisma.company.delete({ where: { id: req.params.id } });
  res.json({ success: true });
};

exports.updateStatus = async (req, res) => {
  const appId = req.params.id || req.body?.applicationId || req.body?.id;
  const rawStatus = String(req.body?.status || "Applied").toLowerCase();
  const status = STATUS_TO_ENUM[rawStatus] || "APPLIED";
  const updated = await prisma.application.update({
    where: { id: String(appId) },
    data: { status },
    include: { company: true }
  });
  await prisma.notification.create({
    data: {
      userId: updated.userId,
      title: `${updated.company.companyName} Application Update`,
      message: `Status updated to ${ENUM_TO_STATUS[status]}.`,
      category: "DRIVE"
    }
  });
  res.json({ success: true, status: ENUM_TO_STATUS[status] });
};

exports.addQuestion = async (req, res) => {
  const { type, question, options, answer, explanation, topic, difficulty, marks, subject, companyName } = req.body || {};
  const opts = Array.isArray(options) ? options.map(String) : [req.body.option1, req.body.option2, req.body.option3, req.body.option4].filter(Boolean).map(String);
  const idx = Math.max(0, opts.findIndex((o) => o.trim().toLowerCase() === String(answer || "").trim().toLowerCase()));
  const examCategory = String(type || "aptitude").toLowerCase() === "technical" ? "TECHNICAL" : "APTITUDE";
  const created = await prisma.question.create({
    data: {
      examCategory,
      subject: String(subject || topic || "General"),
      topic: String(topic || "General"),
      difficulty: String(difficulty || "Easy"),
      companyName: String(companyName || "General"),
      question: String(question || "").trim(),
      options: opts,
      correctIndex: idx,
      explanation: String(explanation || ""),
      marks: Number(marks) || 1
    }
  });
  res.json({ success: true, question: mapQuestion(created) });
};

exports.updateQuestion = async (req, res) => {
  const { question, options, answer, explanation, topic, difficulty } = req.body || {};
  const existing = await prisma.question.findUnique({ where: { id: req.params.id } });
  const opts = Array.isArray(options) ? options.map(String) : existing.options;
  const idx = answer !== undefined ? Math.max(0, opts.findIndex((o) => o.trim() === String(answer).trim())) : existing.correctIndex;
  const updated = await prisma.question.update({
    where: { id: req.params.id },
    data: { ...(question ? { question } : {}), options: opts, correctIndex: idx, ...(explanation !== undefined ? { explanation } : {}), ...(topic ? { topic } : {}), ...(difficulty ? { difficulty } : {}) }
  });
  res.json({ success: true, question: mapQuestion(updated) });
};
exports.updateTechnicalQuestion = exports.updateQuestion;

exports.deleteQuestion = async (req, res) => {
  await prisma.question.delete({ where: { id: req.params.id } });
  res.json({ success: true });
};
exports.deleteTechnicalQuestion = exports.deleteQuestion;

exports.deleteStudent = async (req, res) => {
  await prisma.user.delete({ where: { id: req.params.id } });
  res.json({ success: true });
};

exports.resetStudentPassword = async (req, res) => {
  const email = String(req.body?.email || "").trim().toLowerCase();
  const newPassword = String(req.body?.newPassword || "student123");
  const passwordHash = await bcrypt.hash(newPassword, 10);
  await prisma.user.update({ where: { email }, data: { passwordHash, passwordResetRequested: false } });
  res.json({ success: true, message: "Password reset successfully." });
};

exports.addAdmin = async (req, res) => {
  const { username, password, role, companyName } = req.body || {};
  const passwordHash = await bcrypt.hash(String(password), 10);
  const created = await prisma.admin.create({
    data: { username: String(username).trim(), passwordHash, role: role === "superadmin" ? "SUPERADMIN" : "ADMIN", companyName: String(companyName || "") }
  });
  res.json({ success: true, admin: { _id: created.id, username: created.username, role: created.role.toLowerCase(), companyName: created.companyName } });
};

exports.deleteAdmin = async (req, res) => {
  await prisma.admin.delete({ where: { id: req.params.id } });
  res.json({ success: true });
};

exports.generateSignedLink = async (req, res) => {
  const examType = String(req.body?.examType || "APTITUDE").toUpperCase();
  const companyName = String(req.body?.companyName || "General");
  const durationMinutes = Math.max(5, Number(req.body?.durationMinutes) || 60);
  const link = await prisma.activeExamLink.create({
    data: { examType, companyName, token: crypto.randomBytes(16).toString("hex"), expiresAt: new Date(Date.now() + durationMinutes * 60000), createdById: req.admin?.id || null }
  });
  res.json({ success: true, link: { ...link, _id: link.id } });
};

exports.getActiveLinks = async (req, res) => {
  const links = await prisma.activeExamLink.findMany({ orderBy: { createdAt: "desc" } });
  res.json(links.map((l) => ({ ...l, _id: l.id, examType: l.examType.toLowerCase() })));
};

exports.extendLink = async (req, res) => {
  const link = await prisma.activeExamLink.findUnique({ where: { id: req.params.id } });
  const updated = await prisma.activeExamLink.update({ where: { id: req.params.id }, data: { expiresAt: new Date(new Date(link.expiresAt).getTime() + 30 * 60000), isActive: true } });
  res.json({ success: true, link: updated });
};

exports.stopLink = async (req, res) => {
  const updated = await prisma.activeExamLink.update({ where: { id: req.params.id }, data: { isActive: false } });
  res.json({ success: true, link: updated });
};

exports.exportStudents = async (req, res) => {
  const students = await prisma.user.findMany({ orderBy: { name: "asc" } });
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Students");
  ws.addRow(["Name", "Email", "Branch", "Semester", "CGPA", "Tests Taken", "Average Score (%)"]);
  students.forEach((s) => ws.addRow([s.name, s.email, s.branch, s.semester, s.cgpa, s.testsTaken, s.averageScore]));
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", "attachment; filename=students.xlsx");
  await wb.xlsx.write(res);
  res.end();
};

exports.exportResultPDF = async (req, res) => {
  const r = await prisma.testResult.findUnique({ where: { id: req.params.resultId }, include: { user: true } });
  if (!r) return res.status(404).send("Result not found");
  res.setHeader("Content-Type", "application/pdf");
  const doc = new PDFDocument();
  doc.pipe(res);
  doc.fontSize(18).text("Placement Portal — Result Report");
  doc.moveDown().fontSize(12).text(`Student: ${r.user.name} (${r.user.email})`);
  doc.text(`Exam: ${r.examType} | Company: ${r.companyName}`);
  doc.text(`Score: ${r.score}/${r.totalQuestions} (${r.percentage}%)`);
  doc.end();
};

exports.exportCheatingReportPDF = async (req, res) => {
  const log = await prisma.cheatingLog.findUnique({ where: { id: req.params.logId } });
  if (!log) return res.status(404).send("Log not found");
  res.setHeader("Content-Type", "application/pdf");
  const doc = new PDFDocument();
  doc.pipe(res);
  doc.fontSize(18).text("Proctoring Incident Report");
  doc.moveDown().fontSize(12).text(`Candidate: ${log.candidateName} (${log.candidateEmail})`);
  doc.text(`Incident: ${log.incidentType} — ${log.details}`);
  doc.end();
};

exports.postAdminRequest = async (req, res) => {
  const { name, email, companyName, reason } = req.body || {};
  const created = await prisma.adminRequest.create({ data: { name: String(name || ""), email: String(email || "").toLowerCase(), companyName: String(companyName || ""), reason: String(reason || "") } });
  res.json({ success: true, request: created });
};
exports.getAdminRequests = async (req, res) => {
  const list = await prisma.adminRequest.findMany({ orderBy: { createdAt: "desc" } });
  res.json(list.map((r) => ({ ...r, _id: r.id, status: r.status.toLowerCase() })));
};
exports.approveAdminRequest = async (req, res) => {
  await prisma.adminRequest.update({ where: { id: req.params.id }, data: { status: "APPROVED" } });
  res.json({ success: true });
};
exports.rejectAdminRequest = async (req, res) => {
  await prisma.adminRequest.update({ where: { id: req.params.id }, data: { status: "REJECTED" } });
  res.json({ success: true });
};

exports.importQuestions = async (req, res) => {
  res.status(501).json({ error: "Bulk import endpoint — add questions via Add Question or placement-portal-backend seed script." });
};

exports.downloadQuestionTemplate = async (req, res) => {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Questions");
  ws.addRow(["question", "option1", "option2", "option3", "option4", "answer", "topic", "difficulty", "companyName"]);
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", "attachment; filename=question-template.xlsx");
  await wb.xlsx.write(res);
  res.end();
};

exports.generateAIQuestions = async (req, res) => {
  try {
    const { generateQuestionsWithGemini } = require("../utils/geminiQuestions");
    const { examCategory, type, companyName, topic, difficulty, count } = req.body || {};
    const generated = await generateQuestionsWithGemini({
      examCategory: examCategory || type || "APTITUDE",
      companyName: companyName || "General",
      topic: topic || "",
      difficulty: difficulty || "Medium",
      count: count || 5
    });
    res.json({ success: true, count: generated.length, questions: generated.map(mapQuestion) });
  } catch (err) {
    console.error("generateAIQuestions:", err);
    res.status(err.status || 500).json({ error: err.message || "Failed to generate questions with Google Gemini." });
  }
};
