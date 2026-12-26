const { prisma } = require("../../database/config/db");

async function generateQuestionsWithGemini({
  examCategory = "APTITUDE",
  companyName = "General",
  topic = "",
  difficulty = "Medium",
  count = 5
}) {
  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) {
    const err = new Error(
      "GEMINI_API_KEY is not set in .env yet. Get a free key at https://aistudio.google.com/apikey."
    );
    err.status = 400;
    throw err;
  }

  const safeCategory = String(examCategory).toUpperCase() === "TECHNICAL" ? "TECHNICAL" : "APTITUDE";
  const safeCount = Math.max(1, Math.min(15, Number(count) || 5));
  const safeCompany = String(companyName || "General").trim() || "General";
  const safeDifficulty = ["Easy", "Medium", "Hard"].includes(difficulty) ? difficulty : "Medium";
  const model = (process.env.GEMINI_MODEL || "gemini-flash-latest").trim();

  const focusTopic = topic && topic.trim()
    ? `focusing specifically on "${topic.trim()}"`
    : safeCategory === "APTITUDE"
      ? "covering quantitative aptitude, percentages, time & work, probability, profit & loss, speed/distance, or logical reasoning"
      : "covering computer science placement topics like DSA, DBMS, SQL, OS, Computer Networks, OOP, Java/Kotlin, or Web APIs";

  const prompt = [
    `Generate exactly ${safeCount} unique, accurate ${safeDifficulty}-difficulty ${safeCategory} multiple-choice questions commonly asked in campus placement exams for "${safeCompany}", ${focusTopic}.`,
    `Return ONLY a JSON array (no markdown fences) with schema:`,
    `{ "subject": "short string", "topic": "short string", "difficulty": "${safeDifficulty}", "question": "clear question text", "options": ["opt A", "opt B", "opt C", "opt D"], "correctIndex": 0, "explanation": "concise 1-2 sentence solution" }`,
    `Rules: exactly 4 distinct options per question, correctIndex 0..3.`
  ].join("\n");

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.7, responseMimeType: "application/json" }
    })
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    const err = new Error(`Google Gemini API error (${response.status}): ${errText.slice(0, 220)}`);
    err.status = 502;
    throw err;
  }

  const data = await response.json();
  const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
  const cleaned = rawText.replace(/^```json\s*/i, "").replace(/```\s*$/i, "").trim();
  const parsed = JSON.parse(cleaned);
  const items = Array.isArray(parsed) ? parsed : Array.isArray(parsed.questions) ? parsed.questions : [];
  const savedQuestions = [];

  for (const item of items) {
    if (!item || !item.question || !Array.isArray(item.options) || item.options.length !== 4) continue;
    const cIdx = Number(item.correctIndex);
    if (Number.isNaN(cIdx) || cIdx < 0 || cIdx > 3) continue;
    try {
      const saved = await prisma.question.upsert({
        where: {
          companyName_examCategory_question: {
            companyName: safeCompany,
            examCategory: safeCategory,
            question: String(item.question).trim()
          }
        },
        update: {},
        create: {
          examCategory: safeCategory,
          subject: String(item.subject || "General").trim(),
          topic: String(item.topic || topic || "General").trim(),
          difficulty: safeDifficulty,
          companyName: safeCompany,
          question: String(item.question).trim(),
          options: item.options.map((o) => String(o).trim()),
          correctIndex: cIdx,
          explanation: String(item.explanation || "").trim(),
          marks: 1
        }
      });
      savedQuestions.push(saved);
    } catch (e) {
      if (e.code !== "P2002") throw e;
    }
  }
  return savedQuestions;
}

module.exports = { generateQuestionsWithGemini };
