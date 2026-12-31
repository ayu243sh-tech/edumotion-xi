const express = require("express");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");

// Load .env manually if present (no extra dotenv requirement at root)
function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, "utf8");
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = val;
  }
}
loadEnvFile(path.join(__dirname, ".env"));

const app = express();
app.use(express.json({ limit: "2mb" }));

// CORS — restrict to ALLOWED_ORIGINS in production, allow same-origin and localhost dev
const DEFAULT_PROD_ORIGINS = [
  "https://edumotion-xi-9dcb.vercel.app",
];
const allowedOrigins = new Set(
  [
    ...DEFAULT_PROD_ORIGINS,
    ...String(process.env.ALLOWED_ORIGINS || "").split(","),
  ]
    .map((o) => o.trim().replace(/\/+$/, ""))
    .filter(Boolean)
);
app.use((req, res, next) => {
  const origin = req.headers.origin;
  const normalizedOrigin = origin ? origin.replace(/\/+$/, "") : "";
  const host = req.headers.host || "";
  const isSameOrigin = origin && (origin.endsWith(`//${host}`) || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin));
  if (origin && (isSameOrigin || allowedOrigins.has(normalizedOrigin))) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,DELETE,OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type,Authorization");
  }
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

// Lightweight in-memory rate limiter
const rateBuckets = new Map();
function rateLimit({ keyPrefix, max, windowMs }) {
  return (req, res, next) => {
    const ip = req.ip || (req.socket && req.socket.remoteAddress) || "unknown";
    const key = `${keyPrefix}:${ip}`;
    const now = Date.now();
    const hits = (rateBuckets.get(key) || []).filter((t) => now - t < windowMs);
    if (hits.length >= max) {
      return res.status(429).json({ detail: "Too many requests. Please slow down and try again shortly." });
    }
    hits.push(now);
    rateBuckets.set(key, hits);
    next();
  };
}

// Load exported JSON datasets
const readData = (name) => JSON.parse(fs.readFileSync(path.join(__dirname, "data", name), "utf8"));
const seed = readData("seed_data.json");
const liveData = readData("live_data.json");
const libraryData = readData("library_data.json");
const models3dData = readData("models3d_data.json");
const notesData = readData("notes_data.json");
const resourcesData = readData("resources_data.json");
const shortData = readData("short_data.json");
const shortsHis12 = readData("shorts_his12.json");
const shortsHis12X = readData("shorts_his12_x.json");
const shortsEco12 = readData("shorts_eco12.json");
const shortsEco12X = readData("shorts_eco12_x.json");
const shortsPol12 = readData("shorts_pol12.json");
const shortsPol12X = readData("shorts_pol12_x.json");
const shortsCls12Extra = readData("shorts_cls12_extra.json");
const shortsCls11 = readData("shorts_cls11.json");
const shortsCls10 = readData("shorts_cls10.json");
const shortsCls9 = readData("shorts_cls9.json");
const shortsCls8Sci = readData("shorts_cls8_sci.json");
const shortsCls8Sst = readData("shorts_cls8_sst.json");
const shortsCls8Eng = readData("shorts_cls8_eng.json");
const shortsCls8Hin = readData("shorts_cls8_hin.json");
const videoData = readData("video_data.json");
const portalTestsData = readData("portal_tests.json");
const resourcesApprovedData = readData("resources_approved.json");

const CLASSES = seed.CLASSES || [];
const SUBJECTS = seed.SUBJECTS || [];
const CHAPTERS = seed.CHAPTERS || [];
const LATEST_UPLOADS = seed.LATEST_UPLOADS || [];
const REVIEWS = seed.REVIEWS || [];
const LEADERBOARD = seed.LEADERBOARD || [];
const PYQ_QUESTIONS = seed.PYQ_QUESTIONS || {};
const FLASHCARDS = seed.FLASHCARDS || {};
const QUIZZES = seed.QUIZZES || {};
const ACHIEVEMENTS = seed.ACHIEVEMENTS || [];
const CURRENT_AFFAIRS = seed.CURRENT_AFFAIRS || [];
const BOOKS = seed.BOOKS || [];
const BATCHES = liveData.BATCHES || {};
const STATIC_LIVE_CLASSES = liveData.LIVE_CLASSES || {};
const LIBRARY_BOOKS = libraryData.BOOKS || {};
const MODELS_3D = models3dData.MODELS_3D || {};
const NOTES = notesData.NOTES || {};
const RESOURCE_CHAPTERS = resourcesData.RESOURCE_CHAPTERS || {};
const MCQ_SETS = resourcesData.MCQ_SETS || {};
const IMPORTANT_QUESTIONS = resourcesData.IMPORTANT_QUESTIONS || {};
const MIND_MAPS = resourcesData.MIND_MAPS || {};
const FORMULA_SHEETS = resourcesData.FORMULA_SHEETS || {};
const SAMPLE_PAPERS = resourcesData.SAMPLE_PAPERS || {};
const PYQ_PAPERS = resourcesData.PYQ_PAPERS || {};
const PREMIUM_BOOKS = resourcesData.PREMIUM_BOOKS || {};
const toShortsArray = (d) => (Array.isArray(d) ? d : d?.SHORTS || []);
const SHORTS = [
  ...toShortsArray(shortData),
  ...toShortsArray(shortsHis12),
  ...toShortsArray(shortsHis12X),
  ...toShortsArray(shortsEco12),
  ...toShortsArray(shortsEco12X),
  ...toShortsArray(shortsPol12),
  ...toShortsArray(shortsPol12X),
  ...toShortsArray(shortsCls12Extra),
  ...toShortsArray(shortsCls11),
  ...toShortsArray(shortsCls10),
  ...toShortsArray(shortsCls9),
  ...toShortsArray(shortsCls8Sci),
  ...toShortsArray(shortsCls8Sst),
  ...toShortsArray(shortsCls8Eng),
  ...toShortsArray(shortsCls8Hin),
];
const VIDEO_LECTURES = videoData.VIDEO_LECTURES || {};
const TESTS = portalTestsData.TESTS || {};
const APPROVED_EMAILS = new Set(resourcesApprovedData.APPROVED_EMAILS || []);

// In-memory stores (replacing Supabase/PostgreSQL for AI Studio runtime)
const visits = new Map(); // YYYY-MM-DD -> Set<ip>
const validResourceSessions = new Map(); // token -> email
const batchEnrollments = new Map(); // `${uid}::${batch_id}` -> record
const enrollmentRequests = []; // array of request objects
let nextEnrollmentReqId = 1;
const liveDoubts = []; // array of doubt objects
let nextDoubtId = 1;
const portalClasses = new Map(); // id -> class obj
const portalResources = []; // array of resource objects
let nextResourceId = 1;
const portalAnnouncements = []; // array of announcement objects
let nextAnnouncementId = 1;
const classAttendance = new Set(); // `${class_id}::${uid}`
const homeworkStatus = new Map(); // `${resource_id}::${uid}` -> { done_at, note }
const testAttempts = []; // array of attempt objects
const activateAttempts = new Map(); // uid -> number[] timestamps

// Helpers
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
function getIstDayKey(date = new Date()) {
  const ist = new Date(date.getTime() + IST_OFFSET_MS);
  return ist.toISOString().slice(0, 10);
}

function getAllClasses() {
  const out = { ...STATIC_LIVE_CLASSES };
  for (const [id, c] of portalClasses.entries()) {
    out[id] = {
      id,
      batch_id: c.batch_id,
      option_id: c.option_id || null,
      class_level: (BATCHES[c.batch_id] && BATCHES[c.batch_id].class_level) || "",
      subject: c.subject,
      title: c.title,
      start: c.start_at,
      duration_min: c.duration_min,
      youtube_id: c.youtube_id || "",
      free: Boolean(c.free),
    };
  }
  return out;
}

function withStatus(c) {
  const startMs = Date.parse(c.start);
  const endMs = startMs + Number(c.duration_min || 60) * 60 * 1000;
  const nowMs = Date.now();
  let status = "ended";
  if (nowMs < startMs) status = "upcoming";
  else if (nowMs <= endMs) status = "live";
  const yt = c.youtube_id || "";
  const pub = { ...c };
  delete pub.youtube_id;
  return {
    ...pub,
    status,
    end: new Date(endMs).toISOString(),
    free: Boolean(c.free),
    has_video: Boolean(yt) && !yt.startsWith("REPLACE"),
  };
}

function sortClasses(items) {
  const order = { live: 0, upcoming: 1, ended: 2 };
  return [...items].sort((a, b) => {
    const oa = order[a.status] ?? 2;
    const ob = order[b.status] ?? 2;
    if (oa !== ob) return oa - ob;
    if (a.status !== "ended") return (a.start || "").localeCompare(b.start || "");
    return 0;
  });
}

function orderedPortalClasses(items) {
  const nowUp = items.filter((c) => c.status !== "ended").sort((a, b) => a.start.localeCompare(b.start));
  const ended = items.filter((c) => c.status === "ended").sort((a, b) => b.start.localeCompare(a.start));
  return [...nowUp, ...ended];
}

// Firebase ID token verification using Google's public certs (no firebase-admin needed)
let cachedCerts = null;
let certsExpiry = 0;

async function getFirebaseCerts() {
  if (cachedCerts && Date.now() < certsExpiry) return cachedCerts;
  const resp = await fetch("https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com");
  if (!resp.ok) throw new Error("Could not fetch Firebase public keys");
  const cc = resp.headers.get("cache-control") || "";
  const match = cc.match(/max-age=(\d+)/);
  const maxAge = match ? Number(match[1]) : 3600;
  cachedCerts = await resp.json();
  certsExpiry = Date.now() + maxAge * 1000;
  return cachedCerts;
}

function b64UrlDecode(str) {
  const pad = str.length % 4 === 0 ? "" : "=".repeat(4 - (str.length % 4));
  return Buffer.from(str.replace(/-/g, "+").replace(/_/g, "/") + pad, "base64");
}

async function verifyFirebaseToken(authHeader) {
  let defaultProjectId = "";
  try {
    const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, "firebase-applet-config.json"), "utf8"));
    defaultProjectId = cfg.projectId || "";
  } catch { /* ignore */ }
  const projectId = process.env.FIREBASE_PROJECT_ID || defaultProjectId;
  if (!projectId) {
    const err = new Error("Server login check is not configured");
    err.status = 500;
    throw err;
  }
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    const err = new Error("Please log in first");
    err.status = 401;
    throw err;
  }
  const token = authHeader.slice(7).trim();
  const parts = token.split(".");
  if (parts.length !== 3) {
    const err = new Error("Your login expired. Please log in again.");
    err.status = 401;
    throw err;
  }
  try {
    const header = JSON.parse(b64UrlDecode(parts[0]).toString("utf8"));
    const payload = JSON.parse(b64UrlDecode(parts[1]).toString("utf8"));
    const certs = await getFirebaseCerts();
    const cert = certs[header.kid];
    if (!cert || header.alg !== "RS256") throw new Error("Invalid key");
    const verifier = crypto.createVerify("RSA-SHA256");
    verifier.update(`${parts[0]}.${parts[1]}`);
    const sigOk = verifier.verify(cert, b64UrlDecode(parts[2]));
    const nowSec = Math.floor(Date.now() / 1000);
    if (
      !sigOk ||
      payload.aud !== projectId ||
      payload.iss !== `https://securetoken.google.com/${projectId}` ||
      !payload.sub ||
      payload.exp < nowSec
    ) {
      throw new Error("Invalid claims");
    }
    return {
      uid: payload.user_id || payload.sub,
      email: payload.email || "",
      email_verified: Boolean(payload.email_verified),
    };
  } catch {
    const err = new Error("Your login expired. Please log in again.");
    err.status = 401;
    throw err;
  }
}

const DEFAULT_ADMIN_EMAILS = ["ayu243sh@gmail.com"];

function isAdminUser(user) {
  if (!user) return false;
  const rawUids = process.env.ADMIN_UIDS || "";
  const uids = new Set(rawUids.split(",").map((x) => x.trim()).filter(Boolean));
  if (user.uid && uids.has(user.uid)) return true;

  const rawEmails = process.env.ADMIN_EMAILS || "";
  const envEmails = rawEmails.split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
  const emails = new Set([...DEFAULT_ADMIN_EMAILS, ...envEmails]);
  if (user.email && user.email_verified && emails.has(String(user.email).trim().toLowerCase())) {
    return true;
  }
  return false;
}

async function requireUser(req, res, next) {
  try {
    req.user = await verifyFirebaseToken(req.headers.authorization);
    next();
  } catch (e) {
    res.status(e.status || 401).json({ detail: e.message || "Unauthorized" });
  }
}

async function optionalUser(req, _res, next) {
  try {
    if (req.headers.authorization) {
      req.user = await verifyFirebaseToken(req.headers.authorization);
    } else {
      req.user = null;
    }
  } catch {
    req.user = null;
  }
  next();
}

function requireAdmin(req, res, next) {
  requireUser(req, res, () => {
    if (!isAdminUser(req.user)) {
      return res.status(403).json({ detail: "Admin access only" });
    }
    next();
  });
}

// Pure-JS minimal A4 PDF generator (no native dependencies)
function escapePdfText(text) {
  return String(text || "")
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

function wrapText(text, maxChars = 88) {
  const lines = [];
  for (const rawLine of String(text || "").split(/\r?\n/)) {
    const clean = rawLine.trim();
    if (!clean) {
      lines.push("");
      continue;
    }
    let current = "";
    for (const word of clean.split(/\s+/)) {
      if ((current + " " + word).trim().length > maxChars) {
        if (current) lines.push(current);
        current = word;
      } else {
        current = (current + " " + word).trim();
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

function buildSimplePdf(title, content) {
  const wrapped = wrapText(content, 85);
  const pages = [];
  let cursor = 0;
  const maxLinesFirst = 42;
  const maxLinesNext = 48;

  // Paginate text cleanly across A4 pages
  pages.push(wrapped.slice(cursor, cursor + maxLinesFirst));
  cursor += maxLinesFirst;
  while (cursor < wrapped.length) {
    pages.push(wrapped.slice(cursor, cursor + maxLinesNext));
    cursor += maxLinesNext;
  }

  const objs = [];
  const pageObjNums = [];
  // Obj 1: Catalog, Obj 2: Pages, Obj 3: F1 Helvetica, Obj 4: F2 Helvetica-Bold
  objs.push(""); // placeholder 1
  objs.push(""); // placeholder 2
  objs.push("3 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj");
  objs.push("4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >> endobj");

  pages.forEach((lines, idx) => {
    const contentLines = ["BT"];
    if (idx === 0) {
      contentLines.push(
        "/F2 18 Tf",
        "0.482 0.118 0.118 rg",
        "56 790 Td",
        "(EDUMOTION XI) Tj",
        "/F2 13 Tf",
        "0 -24 Td",
        `(${escapePdfText(title)}) Tj`,
        "/F1 10.5 Tf",
        "0.16 0.145 0.14 rg",
        "0 -22 Td"
      );
    } else {
      contentLines.push(
        "/F1 10.5 Tf",
        "0.16 0.145 0.14 rg",
        "56 790 Td"
      );
    }
    for (const line of lines) {
      if (line === "") {
        contentLines.push("0 -10 Td");
      } else {
        contentLines.push(`(${escapePdfText(line)}) Tj`);
        contentLines.push("0 -15 Td");
      }
    }
    contentLines.push("ET");
    contentLines.push(`BT /F1 9 Tf 0.47 0.44 0.42 rg 270 30 Td (Page ${idx + 1} of ${pages.length}) Tj ET`);
    const stream = contentLines.join("\n");
    const contentObjNum = objs.length + 1;
    objs.push(`${contentObjNum} 0 obj << /Length ${Buffer.byteLength(stream, "utf8")} >> stream\n${stream}\nendstream endobj`);
    const pageObjNum = objs.length + 1;
    objs.push(`${pageObjNum} 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentObjNum} 0 R >> endobj`);
    pageObjNums.push(pageObjNum);
  });

  objs[0] = "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj";
  objs[1] = `2 0 obj << /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(" ")}] /Count ${pageObjNums.length} >> endobj`;

  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (const obj of objs) {
    offsets.push(Buffer.byteLength(pdf, "utf8"));
    pdf += obj + "\n";
  }
  const xrefStart = Buffer.byteLength(pdf, "utf8");
  pdf += `xref\n0 ${objs.length + 1}\n`;
  pdf += "0000000000 65535 f \n";
  for (let i = 1; i <= objs.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer << /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  return Buffer.from(pdf, "utf8");
}

// =========================================================================
// API Routes
// =========================================================================
const api = express.Router();

api.get("/", (_req, res) => res.json({ message: "Edumotion XI API" }));

// Catalog
api.get("/catalog/classes", (_req, res) => {
  const counts = {};
  for (const ch of CHAPTERS) counts[ch.class_id] = (counts[ch.class_id] || 0) + 1;
  res.json(CLASSES.map((c) => ({ ...c, chapter_count: counts[c.id] || 0 })));
});

api.get("/catalog/subjects", (req, res) => {
  const { class_id } = req.query;
  if (class_id) return res.json(SUBJECTS.filter((s) => (s.classes || []).includes(String(class_id))));
  res.json(SUBJECTS);
});

api.get("/catalog/chapters", (req, res) => {
  let items = CHAPTERS;
  const { class_id, subject_id, trending } = req.query;
  if (class_id) items = items.filter((c) => c.class_id === String(class_id));
  if (subject_id) items = items.filter((c) => c.subject_id === String(subject_id));
  if (trending === "true" || trending === "1") items = items.filter((c) => Boolean(c.trending));
  res.json(items);
});

function findStructuredNote(ch) {
  if (NOTES[ch.id]) return cleanNote(NOTES[ch.id]);
  const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const chNorm = norm(ch.name);
  if (!chNorm) return null;
  for (const [key, note] of Object.entries(NOTES)) {
    const rc = RESOURCE_CHAPTERS[key] || {};
    const nt = norm(rc.title || note.title || key);
    if (!nt) continue;
    const words = nt.split(" ").filter((w) => w.length > 3);
    const common = words.filter((w) => chNorm.includes(w)).length;
    if (chNorm.includes(nt) || nt.includes(chNorm) || (words.length >= 2 && common >= Math.min(2, words.length))) {
      return cleanNote(note);
    }
  }
  return null;
}

api.get("/catalog/chapters/:chapterId", (req, res) => {
  const cid = req.params.chapterId;
  const ch = CHAPTERS.find((c) => c.id === cid);
  if (!ch) return res.status(404).json({ detail: "Chapter not found" });
  res.json({
    ...ch,
    pyqs: PYQ_QUESTIONS[cid] || [],
    flashcards: FLASHCARDS[cid] || [],
    quiz: QUIZZES[cid] || [],
    structured_note: findStructuredNote(ch),
  });
});

api.get("/catalog/latest-uploads", (_req, res) => {
  const ids = new Set(CHAPTERS.map((c) => c.id));
  res.json(LATEST_UPLOADS.filter((u) => ids.has(u.chapter_id)));
});

api.get("/catalog/reviews", (_req, res) => res.json(REVIEWS));
api.get("/catalog/leaderboard", (_req, res) => res.json(LEADERBOARD));
api.get("/catalog/achievements", (_req, res) => res.json(ACHIEVEMENTS));
api.get("/catalog/current-affairs", (_req, res) => res.json(CURRENT_AFFAIRS));

api.get("/catalog/books", (req, res) => {
  let items = BOOKS;
  if (req.query.class_id) items = items.filter((b) => b.class_id === String(req.query.class_id));
  if (req.query.subject_id) items = items.filter((b) => b.subject_id === String(req.query.subject_id));
  res.json(items);
});

api.get("/catalog/books/:bookId", (req, res) => {
  const book = BOOKS.find((b) => b.id === req.params.bookId);
  if (!book) return res.status(404).json({ detail: "Book not found" });
  res.json(book);
});

// Search
api.get("/search", (req, res) => {
  const qLower = String(req.query.q || "").toLowerCase().trim();
  const classId = req.query.class_id ? String(req.query.class_id) : null;
  const subjectId = req.query.subject_id ? String(req.query.subject_id) : null;
  const type = req.query.type ? String(req.query.type) : null;
  const results = [];

  const chIds = new Set(CHAPTERS.map((c) => c.id));
  for (const ch of CHAPTERS) {
    if (classId && ch.class_id !== classId) continue;
    if (subjectId && ch.subject_id !== subjectId) continue;
    if (type === "quiz" || type === "tests") {
      if (!(QUIZZES[ch.id] && QUIZZES[ch.id].length > 0)) continue;
    } else if (type === "pyq") {
      if (!(PYQ_QUESTIONS[ch.id] && PYQ_QUESTIONS[ch.id].length > 0)) continue;
    } else if (type === "notes") {
      const hasRealPdf = ch.notes_pdf && !String(ch.notes_pdf).includes("YOUR_FILE_ID") && !String(ch.notes_pdf).includes("REPLACE");
      if (!NOTES[ch.id] && !hasRealPdf) continue;
    } else if (type === "video") {
      const v = VIDEO_LECTURES[ch.id];
      const hasReal = v && Object.values(v).some((parts) => (parts || []).some((p) => p.youtube_id && !String(p.youtube_id).startsWith("REPLACE")));
      if (!hasReal) continue;
    }
    if (
      qLower &&
      !String(ch.name || "").toLowerCase().includes(qLower) &&
      !String(ch.overview || "").toLowerCase().includes(qLower)
    ) {
      continue;
    }
    results.push({
      type: type === "quiz" || type === "tests" ? "test" : type || "chapter",
      id: ch.id,
      chapter_id: ch.id,
      title: ch.name,
      subject_id: ch.subject_id,
      class_id: ch.class_id,
      difficulty: ch.difficulty,
      href: type === "video" ? `/video-lecture/${ch.id}` : `/chapter/${ch.id}`,
    });
  }

  // Also include real standalone Video Lectures not in CHAPTERS
  if (type === "video") {
    for (const [vid, langs] of Object.entries(VIDEO_LECTURES)) {
      if (chIds.has(vid)) continue;
      const parts = Object.values(langs || {}).flatMap((arr) =>
        (arr || []).filter((p) => p.youtube_id && !String(p.youtube_id).startsWith("REPLACE"))
      );
      if (!parts.length) continue;
      const title = parts[0].title || vid;
      if (qLower && !title.toLowerCase().includes(qLower)) continue;
      results.push({
        type: "video",
        id: vid,
        chapter_id: vid,
        title,
        href: `/video-lecture/${vid}`,
      });
    }
  }

  if (!type || type === "upload") {
    const chMap = new Map(CHAPTERS.map((c) => [c.id, c]));
    for (const u of LATEST_UPLOADS) {
      const linked = chMap.get(u.chapter_id);
      if (!linked) continue;
      if (classId && linked.class_id !== classId) continue;
      if (subjectId && linked.subject_id !== subjectId) continue;
      if (qLower && !String(u.title || "").toLowerCase().includes(qLower)) continue;
      results.push({ type: u.type, id: u.id, title: u.title, chapter_id: u.chapter_id, href: `/chapter/${u.chapter_id}` });
    }
  }

  res.json({ count: results.length, results });
});

// Visits
api.post("/visits", rateLimit({ keyPrefix: "visits", max: 30, windowMs: 60_000 }), (req, res) => {
  const ip = req.ip || (req.socket && req.socket.remoteAddress) || "unknown";
  const day = new Date().toISOString().slice(0, 10);
  if (!visits.has(day)) visits.set(day, new Set());
  visits.get(day).add(ip);
  res.json({ today: visits.get(day).size });
});

api.get("/visits/today", (_req, res) => {
  const day = new Date().toISOString().slice(0, 10);
  res.json({ today: visits.has(day) ? visits.get(day).size : 0 });
});

// AI Chat (Groq server-side proxy using EDUMOTION_API_KEY)
const SYSTEM_PROMPT =
  "Your name is Leo, you are Edumotion AI, a friendly and knowledgeable assistant for Indian " +
  "school students in Classes 9-12 (CBSE board). Answer questions on any topic " +
  "in clear, helpful detail — academic subjects, general knowledge, everyday " +
  "questions, or anything else the student asks. When explaining academic " +
  "concepts, break things down step by step using simple language and keep " +
  "answers exam-relevant where applicable. For non-academic questions, answer " +
  "just as helpfully and completely.";

api.post("/ai/chat", rateLimit({ keyPrefix: "ai", max: 20, windowMs: 60_000 }), async (req, res) => {
  const message = String((req.body && req.body.message) || "").trim().slice(0, 1500);
  if (!message) return res.status(400).json({ detail: "Message is required" });

  const apiKey = process.env.EDUMOTION_API_KEY;
  if (!apiKey) {
    return res.status(503).json({
      detail: "AI service is not configured yet. Please check back soon.",
    });
  }

  try {
    const resp = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "openai/gpt-oss-120b",
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: message },
        ],
      }),
    });
    const data = await resp.json();
    if (!resp.ok) {
      throw new Error((data && data.error && data.error.message) || "Unknown API error");
    }
    const reply = data.choices[0].message.content;
    res.json({ reply });
  } catch (e) {
    console.error("AI chat error:", e);
    res.status(502).json({ detail: "AI service is temporarily unavailable. Please try again." });
  }
});

// PDF Generation
api.post("/generate-pdf", rateLimit({ keyPrefix: "pdf", max: 20, windowMs: 60_000 }), (req, res) => {
  const title = String((req.body && req.body.title) || "Edumotion AI Notes").slice(0, 120);
  const content = String((req.body && req.body.content) || "");
  const pdfBuf = buildSimplePdf(title, content);
  const safeName = title.replace(/[^A-Za-z0-9_-]/g, "_") || "Edumotion_Notes";
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="${safeName}.pdf"`);
  res.send(pdfBuf);
});

// Library
api.get("/library/books", (req, res) => {
  let books = Object.values(LIBRARY_BOOKS);
  if (req.query.class_level) books = books.filter((b) => b.class_level === String(req.query.class_level));
  if (req.query.subject) books = books.filter((b) => b.subject.toLowerCase() === String(req.query.subject).toLowerCase());
  if (req.query.q) {
    const q = String(req.query.q).toLowerCase();
    books = books.filter((b) => b.title.toLowerCase().includes(q) || b.author.toLowerCase().includes(q));
  }
  res.json(books);
});

api.get("/library/books/:bookId", (req, res) => {
  const book = LIBRARY_BOOKS[req.params.bookId];
  if (!book) return res.status(404).json({ detail: "Book not found" });
  res.json(book);
});

api.get("/library/subjects", (_req, res) => {
  res.json([...new Set(Object.values(LIBRARY_BOOKS).map((b) => b.subject))].sort());
});

api.get("/library/classes", (_req, res) => {
  res.json([...new Set(Object.values(LIBRARY_BOOKS).map((b) => b.class_level))].sort());
});

// 3D Models
api.get("/models3d", (req, res) => {
  let models = Object.values(MODELS_3D);
  if (req.query.subject) models = models.filter((m) => m.subject.toLowerCase() === String(req.query.subject).toLowerCase());
  if (req.query.class_level) models = models.filter((m) => m.class_level === String(req.query.class_level));
  res.json(models.map(({ hotspots, ...rest }) => rest));
});

api.get("/models3d/:modelId", (req, res) => {
  const model = MODELS_3D[req.params.modelId];
  if (!model) return res.status(404).json({ detail: "Model not found" });
  res.json(model);
});

// Resources
function filterItems(obj, subject, classLevel) {
  let result = Object.values(obj);
  if (subject) result = result.filter((i) => i.subject.toLowerCase() === String(subject).toLowerCase());
  if (classLevel) result = result.filter((i) => i.class_level === String(classLevel));
  return result;
}

api.get("/resources/subjects", (req, res) => {
  let chapters = Object.values(RESOURCE_CHAPTERS);
  if (req.query.class_level) chapters = chapters.filter((c) => c.class_level === String(req.query.class_level));
  const counts = {};
  for (const c of chapters) counts[c.subject] = (counts[c.subject] || 0) + 1;
  res.json(Object.entries(counts).map(([subject, chapter_count]) => ({ subject, chapter_count })));
});

api.get("/resources/chapters", (req, res) => {
  res.json(filterItems(RESOURCE_CHAPTERS, req.query.subject, req.query.class_level));
});

api.get("/resources/chapters/:chapterId", (req, res) => {
  const cid = req.params.chapterId;
  const chapter = RESOURCE_CHAPTERS[cid];
  if (!chapter) return res.status(404).json({ detail: "Chapter not found" });
  const mcq = Object.values(MCQ_SETS).find((m) => m.chapter_id === cid) || null;
  res.json({
    chapter,
    mcq_set: mcq ? { ...mcq, question_count: (mcq.questions || []).length } : null,
    important_questions: Object.values(IMPORTANT_QUESTIONS).find((q) => q.chapter_id === cid) || null,
    mind_map: Object.values(MIND_MAPS).find((m) => m.chapter_id === cid) || null,
    formula_sheet: Object.values(FORMULA_SHEETS).find((f) => f.chapter_id === cid) || null,
  });
});

api.get("/resources/mcq-sets/:setId", (req, res) => {
  const s = MCQ_SETS[req.params.setId];
  if (!s) return res.status(404).json({ detail: "MCQ set not found" });
  res.json(s);
});

api.get("/resources/sample-papers", (req, res) => {
  res.json(filterItems(SAMPLE_PAPERS, req.query.subject, req.query.class_level));
});

api.get("/resources/sample-papers/:paperId", (req, res) => {
  const p = SAMPLE_PAPERS[req.params.paperId];
  if (!p) return res.status(404).json({ detail: "Sample paper not found" });
  res.json(p);
});

api.get("/resources/pyqs", (req, res) => {
  let items = filterItems(PYQ_PAPERS, req.query.subject, req.query.class_level);
  if (req.query.year) items = items.filter((i) => i.year === String(req.query.year));
  res.json(items);
});

api.get("/resources/pyqs/:pyqId", (req, res) => {
  const p = PYQ_PAPERS[req.params.pyqId];
  if (!p) return res.status(404).json({ detail: "PYQ not found" });
  res.json(p);
});

api.get("/resources/premium-books", (req, res) => {
  res.json(filterItems(PREMIUM_BOOKS, req.query.subject, req.query.class_level));
});

api.get("/resources/premium-books/:bookId", (req, res) => {
  const b = PREMIUM_BOOKS[req.params.bookId];
  if (!b) return res.status(404).json({ detail: "Book not found" });
  res.json(b);
});

// Resources Auth
api.post("/resources-auth/google-login", async (req, res) => {
  const credential = req.body && req.body.credential;
  if (!credential) return res.status(400).json({ detail: "Missing credential" });
  try {
    const r = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`);
    if (!r.ok) return res.status(401).json({ detail: "Invalid Google token" });
    const idinfo = await r.json();
    const expectedClientId = process.env.GOOGLE_CLIENT_ID || "";
    if (expectedClientId && idinfo.aud !== expectedClientId) {
      return res.status(401).json({ detail: "Invalid Google token audience" });
    }
    const email = String(idinfo.email || "").toLowerCase();
    if (!APPROVED_EMAILS.has(email)) {
      return res.status(403).json({ detail: "This account is not approved for access" });
    }
    const token = crypto.randomBytes(16).toString("hex");
    validResourceSessions.set(token, email);
    res.json({ granted: true, token, name: idinfo.name, email });
  } catch {
    res.status(401).json({ detail: "Invalid Google token" });
  }
});

api.get("/resources-auth/check", (req, res) => {
  res.json({ valid: validResourceSessions.has(String(req.query.token || "")) });
});

// Notes
function usableBlock(b) {
  if (b.type === "audio" || b.type === "image") {
    return Boolean(b.url) && !String(b.url).startsWith("REPLACE");
  }
  if (b.type === "video") {
    const yt = b.youtube_id || "";
    return Boolean(yt) && !String(yt).startsWith("REPLACE");
  }
  return true;
}

function cleanNote(note) {
  return { ...note, blocks: (note.blocks || []).filter(usableBlock) };
}

api.get("/notes/available", (_req, res) => {
  const out = {};
  for (const [cid, n] of Object.entries(NOTES)) {
    out[cid] = { title: n.title, blocks: cleanNote(n).blocks.length };
  }
  res.json(out);
});

api.get("/notes/:chapterId", (req, res) => {
  const cid = req.params.chapterId;
  const note = NOTES[cid];
  if (!note) return res.status(404).json({ detail: "Notes not found" });
  res.json({ chapter: RESOURCE_CHAPTERS[cid] || {}, ...cleanNote(note) });
});

// Shorts
const isValidShort = (s) => {
  if (s.type === "reel" && Array.isArray(s.slides) && s.slides.length > 0) return true;
  const yt = s.youtube_id || "";
  return Boolean(s.video_url) || (Boolean(yt) && !String(yt).startsWith("REPLACE"));
};

api.get("/shorts/catalog", (_req, res) => {
  res.json(
    SHORTS.filter(isValidShort).map((s) => ({
      id: s.id,
      type: s.type || (s.youtube_id ? "video" : "reel"),
      class_level: String(s.class_level || ""),
      subject: s.subject || "General",
      chapter: s.chapter || "",
      title: s.title || "",
      theme: s.theme || "maroon",
      youtube_id: s.youtube_id || "",
      video_url: s.video_url || "",
      slideCount: Array.isArray(s.slides) ? s.slides.length : 0,
      hookBig: s.slides?.[0]?.big || "",
    }))
  );
});

api.get("/shorts", (req, res) => {
  const { class_level, subject, chapter } = req.query || {};
  res.json(
    SHORTS.filter((s) => {
      if (!isValidShort(s)) return false;
      if (class_level && String(s.class_level) !== String(class_level)) return false;
      if (subject && s.subject !== String(subject)) return false;
      if (chapter && (s.chapter || "Quick Revision") !== String(chapter)) return false;
      return true;
    })
  );
});

// Video Lectures
const VIDEO_LANGS = ["hindi", "english"];
function cleanVideoParts(parts) {
  return (parts || []).filter((p) => p.youtube_id && !String(p.youtube_id).startsWith("REPLACE"));
}

api.get("/videos/available", (_req, res) => {
  const out = {};
  for (const [cid, langs] of Object.entries(VIDEO_LECTURES)) {
    const have = VIDEO_LANGS.filter((l) => cleanVideoParts(langs[l]).length > 0);
    if (have.length > 0) out[cid] = have;
  }
  res.json(out);
});

api.get("/videos/:chapterId", (req, res) => {
  const langs = VIDEO_LECTURES[req.params.chapterId] || {};
  const out = {};
  for (const l of VIDEO_LANGS) out[l] = cleanVideoParts(langs[l]);
  res.json(out);
});

// Live Classes & Batches
api.get("/live/classes", (req, res) => {
  let items = Object.values(getAllClasses()).map(withStatus);
  if (req.query.batch_id) items = items.filter((c) => c.batch_id === String(req.query.batch_id));
  if (req.query.class_level) items = items.filter((c) => c.class_level === String(req.query.class_level));
  if (req.query.status) items = items.filter((c) => c.status === String(req.query.status));
  items = sortClasses(items);
  if (req.query.status === "ended") items.sort((a, b) => b.start.localeCompare(a.start));
  res.json(items);
});

api.get("/live/classes/:classId", (req, res) => {
  const c = getAllClasses()[req.params.classId];
  if (!c) return res.status(404).json({ detail: "Class not found" });
  res.json(withStatus(c));
});

api.get("/live/batches", (req, res) => {
  let items = Object.values(BATCHES);
  if (req.query.class_level) items = items.filter((b) => b.class_level === String(req.query.class_level));
  res.json(items);
});

api.get("/live/batches/:batchId", (req, res) => {
  const b = BATCHES[req.params.batchId];
  if (!b) return res.status(404).json({ detail: "Batch not found" });
  const classes = sortClasses(
    Object.values(getAllClasses())
      .filter((c) => c.batch_id === b.id)
      .map(withStatus)
  );
  res.json({ ...b, classes });
});

// Batch teacher-option enrollments (in-memory)
const MAX_SWITCHES = 3;

api.get("/live/enrollments/me", requireUser, (req, res) => {
  const rows = [];
  for (const r of batchEnrollments.values()) {
    if (r.user_id === req.user.uid) rows.push(r);
  }
  res.json({ max_switches: MAX_SWITCHES, enrollments: rows });
});

api.post("/live/batches/:batchId/enroll", requireUser, (req, res) => {
  const batchId = req.params.batchId;
  const optionId = req.body && req.body.option_id;
  const batch = BATCHES[batchId];
  if (!batch) return res.status(404).json({ detail: "Batch not found" });
  const optionIds = new Set((batch.options || []).map((o) => o.id));
  if (optionIds.size === 0) return res.status(400).json({ detail: "This batch has no teacher options to choose from." });
  if (!optionIds.has(optionId)) return res.status(400).json({ detail: "That option doesn't exist for this batch." });

  const key = `${req.user.uid}::${batchId}`;
  const existing = batchEnrollments.get(key);
  if (existing && existing.option_id === optionId) {
    return res.json({ option_id: existing.option_id, switch_count: existing.switch_count, changed: false, max_switches: MAX_SWITCHES });
  }
  if (existing && MAX_SWITCHES !== null && existing.switch_count >= MAX_SWITCHES) {
    return res.status(403).json({
      detail: `You've used all ${MAX_SWITCHES} teacher changes for this batch. Please contact us if you need help.`,
    });
  }
  const now = new Date().toISOString();
  if (existing) {
    existing.previous_option_id = existing.option_id;
    existing.option_id = optionId;
    existing.switch_count += 1;
    existing.updated_at = now;
    return res.json({ option_id: existing.option_id, switch_count: existing.switch_count, changed: true, max_switches: MAX_SWITCHES });
  }
  const rec = {
    user_id: req.user.uid,
    user_email: req.user.email,
    batch_id: batchId,
    option_id: optionId,
    switch_count: 0,
    enrolled_at: now,
    updated_at: now,
  };
  batchEnrollments.set(key, rec);
  res.json({ option_id: rec.option_id, switch_count: rec.switch_count, changed: true, max_switches: MAX_SWITCHES });
});

// Enrollment requests (in-memory)
function cleanField(text, label) {
  const t = String(text || "").trim().replace(/\s+/g, " ");
  if (t.length < 2 || t.length > 60) {
    const err = new Error(`Please enter ${label}.`);
    err.status = 400;
    throw err;
  }
  return t;
}

api.get("/live/enroll-request/mine", requireUser, (req, res) => {
  const batchId = String(req.query.batch_id || "");
  const matches = enrollmentRequests
    .filter((r) => r.submitted_by === req.user.uid && r.batch_id === batchId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  const row = matches[0];
  if (!row) return res.json({ exists: false });
  const b = BATCHES[batchId] || {};
  const opt = (b.options || []).find((o) => o.id === row.option_id);
  res.json({
    exists: true,
    student_name: row.student_name,
    status: row.status,
    activated: Boolean(row.user_id),
    option_label: opt ? opt.label : null,
    created_at: row.created_at,
  });
});

api.post("/live/enroll-request", requireUser, (req, res) => {
  const body = req.body || {};
  const batch = BATCHES[body.batch_id];
  if (!batch) return res.status(404).json({ detail: "Batch not found" });
  if (!body.consent) return res.status(400).json({ detail: "Please tick the consent box." });

  let optionId = null;
  const options = batch.options || [];
  if (options.length > 0) {
    if (!options.some((o) => o.id === body.option_id)) {
      return res.status(400).json({ detail: "Please choose your teachers." });
    }
    optionId = body.option_id;
  }

  let studentName, fatherName, motherName;
  try {
    studentName = cleanField(body.student_name, "the student's name");
    fatherName = cleanField(body.father_name, "the father's name");
    motherName = cleanField(body.mother_name, "the mother's name");
  } catch (e) {
    return res.status(e.status || 400).json({ detail: e.message });
  }

  const dobDate = new Date(body.dob);
  if (!body.dob || Number.isNaN(dobDate.getTime())) {
    return res.status(400).json({ detail: "Please enter a valid date of birth." });
  }
  const age = (Date.now() - dobDate.getTime()) / (365.25 * 24 * 60 * 60 * 1000);
  if (age < 4 || age > 30) {
    return res.status(400).json({ detail: "Please check the date of birth." });
  }

  const digits = String(body.phone || "").replace(/\D/g, "");
  if (digits.length < 10) return res.status(400).json({ detail: "Please enter a 10-digit phone number." });
  const phone = digits.slice(-10);
  const utr = String(body.utr || "").trim().slice(0, 30) || null;

  const mine = enrollmentRequests.find((r) => r.submitted_by === req.user.uid && r.batch_id === body.batch_id);
  if (mine) return res.json({ ok: true, already: true });
  const dup = enrollmentRequests.find((r) => r.batch_id === body.batch_id && r.phone === phone);
  if (dup) return res.json({ ok: true, already: true });

  enrollmentRequests.push({
    id: nextEnrollmentReqId++,
    batch_id: body.batch_id,
    option_id: optionId,
    student_name: studentName,
    dob: body.dob,
    father_name: fatherName,
    mother_name: motherName,
    phone,
    utr,
    status: "pending",
    note: null,
    activation_code: null,
    user_id: null,
    submitted_by: req.user.uid,
    submitted_email: req.user.email,
    accepted_at: null,
    activated_at: null,
    created_at: new Date().toISOString(),
  });
  res.json({ ok: true, already: false });
});

// Live Doubts (in-memory)
const DAILY_DOUBT_LIMIT = 10;
function countDoubtsToday(uid) {
  const todayIst = getIstDayKey();
  return liveDoubts.filter((d) => d.user_id === uid && getIstDayKey(new Date(d.created_at)) === todayIst).length;
}

api.get("/live/doubts/quota", requireUser, (req, res) => {
  const used = countDoubtsToday(req.user.uid);
  res.json({ used, limit: DAILY_DOUBT_LIMIT, remaining: Math.max(0, DAILY_DOUBT_LIMIT - used) });
});

api.get("/live/classes/:classId/doubts", requireUser, (req, res) => {
  const rows = liveDoubts
    .filter((d) => d.class_id === req.params.classId && d.user_id === req.user.uid)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map(({ id, question, answer, answered_at, created_at }) => ({ id, question, answer, answered_at, created_at }));
  res.json(rows);
});

api.post("/live/classes/:classId/doubts", requireUser, (req, res) => {
  const c = getAllClasses()[req.params.classId];
  if (!c) return res.status(404).json({ detail: "Class not found" });
  if (withStatus(c).status !== "ended") return res.status(403).json({ detail: "Doubts open after the class ends." });
  const question = String((req.body && req.body.question) || "").trim();
  if (question.length < 5 || question.length > 500) {
    return res.status(400).json({ detail: "Question must be 5–500 characters." });
  }
  const used = countDoubtsToday(req.user.uid);
  if (used >= DAILY_DOUBT_LIMIT) {
    return res.status(429).json({
      detail: `You've used all ${DAILY_DOUBT_LIMIT} questions for today. Come back tomorrow!`,
    });
  }
  const doubt = {
    id: nextDoubtId++,
    class_id: req.params.classId,
    user_id: req.user.uid,
    user_email: req.user.email,
    question,
    answer: null,
    answered_at: null,
    created_at: new Date().toISOString(),
  };
  liveDoubts.push(doubt);
  res.json({ id: doubt.id, remaining: DAILY_DOUBT_LIMIT - used - 1 });
});

// Portal helpers
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const KINDS = new Set(["ppt", "notes", "homework", "other"]);
const STATUS_FOR = { paid: "paid", reject: "rejected", pending: "pending", revoke: "revoked" };

function newCode() {
  let out = "";
  for (let i = 0; i < 8; i++) out += CODE_CHARS[crypto.randomInt(CODE_CHARS.length)];
  return out;
}

function optOk(itemOption, m) {
  return m.admin || !itemOption || itemOption === m.option_id;
}

function getMember(user, batchId) {
  if (!BATCHES[batchId]) {
    const err = new Error("Batch not found");
    err.status = 404;
    throw err;
  }
  if (isAdminUser(user)) return { admin: true, option_id: null, name: "Admin" };
  const row = enrollmentRequests.find(
    (r) => r.user_id === user.uid && r.batch_id === batchId && r.status === "accepted"
  );
  if (!row) {
    const err = new Error("You're not enrolled in this batch.");
    err.status = 403;
    throw err;
  }
  return { admin: false, option_id: row.option_id, name: row.student_name };
}

function checkScope(batchId, optionId) {
  const b = BATCHES[batchId];
  if (!b) {
    const err = new Error("Choose a batch.");
    err.status = 400;
    throw err;
  }
  if (optionId && !(b.options || []).some((o) => o.id === optionId)) {
    const err = new Error("That teacher option doesn't exist for this batch.");
    err.status = 400;
    throw err;
  }
  return b;
}

function extractYtId(text) {
  const t = String(text || "").trim();
  if (!t) return null;
  const m = t.match(/(?:v=|youtu\.be\/|shorts\/|live\/|embed\/)([A-Za-z0-9_-]{11})/);
  if (m) return m[1];
  if (/^[A-Za-z0-9_-]{11}$/.test(t)) return t;
  const err = new Error("That doesn't look like a YouTube link or video ID.");
  err.status = 400;
  throw err;
}

function checkTestAccess(user, t) {
  if (isAdminUser(user)) return;
  const ok = enrollmentRequests.some(
    (r) =>
      r.user_id === user.uid &&
      r.status === "accepted" &&
      (t.batches || []).includes(r.batch_id) &&
      (!t.option_id || t.option_id === r.option_id)
  );
  if (!ok) {
    const err = new Error("This test is for enrolled students.");
    err.status = 403;
    throw err;
  }
}

// Portal student routes
api.get("/portal/whoami", requireUser, (req, res) => {
  res.json({ uid: req.user.uid, email: req.user.email, email_verified: Boolean(req.user.email_verified), is_admin: isAdminUser(req.user) });
});

api.post("/portal/activate", requireUser, (req, res) => {
  const now = Date.now();
  const hits = (activateAttempts.get(req.user.uid) || []).filter((t) => now - t < 3600 * 1000);
  if (hits.length >= 10) return res.status(429).json({ detail: "Too many attempts. Please try again in an hour." });
  hits.push(now);
  activateAttempts.set(req.user.uid, hits);

  const code = String((req.body && req.body.code) || "").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  if (code.length !== 8) return res.status(400).json({ detail: "Enter the 8-character code you were given." });
  const row = enrollmentRequests.find((r) => r.activation_code === code);
  if (!row || row.status !== "accepted") {
    return res.status(404).json({ detail: "That code isn't valid. Check it and try again." });
  }
  if (row.user_id && row.user_id !== req.user.uid) {
    return res.status(409).json({ detail: "This code has already been used." });
  }
  row.user_id = req.user.uid;
  if (!row.activated_at) row.activated_at = new Date().toISOString();
  res.json({ ok: true, batch_id: row.batch_id });
});

api.get("/portal/me", requireUser, (req, res) => {
  const rows = enrollmentRequests
    .filter((r) => r.user_id === req.user.uid && r.status === "accepted")
    .sort((a, b) => (a.accepted_at || "").localeCompare(b.accepted_at || ""));
  const memberships = [];
  for (const r of rows) {
    const b = BATCHES[r.batch_id];
    if (!b) continue;
    const opt = (b.options || []).find((o) => o.id === r.option_id);
    memberships.push({
      batch_id: b.id,
      batch_name: b.name,
      class_level: b.class_level,
      option_label: opt ? opt.label : null,
      student_name: r.student_name,
      subjects: b.subjects,
    });
  }
  res.json({ memberships, is_admin: isAdminUser(req.user) });
});

api.get("/portal/batch/:batchId/overview", requireUser, (req, res) => {
  try {
    const batchId = req.params.batchId;
    const m = getMember(req.user, batchId);
    const b = BATCHES[batchId];
    const ann = portalAnnouncements
      .filter((a) => a.batch_id === batchId && optOk(a.option_id, m))
      .sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || b.created_at.localeCompare(a.created_at))
      .slice(0, 20);
    const mine = Object.values(getAllClasses())
      .filter((c) => c.batch_id === batchId && optOk(c.option_id, m))
      .map(withStatus);
    const held = mine.filter((c) => c.status !== "upcoming");
    const nxt = orderedPortalClasses(mine).find((c) => c.status !== "ended") || null;
    const hw = portalResources.filter((r) => r.batch_id === batchId && r.published && r.kind === "homework" && optOk(r.option_id, m));
    const pendingHw = hw.filter((r) => !homeworkStatus.has(`${r.id}::${req.user.uid}`)).length;
    const tested = new Set(testAttempts.filter((a) => a.user_id === req.user.uid).map((a) => a.test_id));
    const myTests = Object.values(TESTS).filter((t) => (t.batches || []).includes(batchId) && optOk(t.option_id, m));
    const opt = (b.options || []).find((o) => o.id === m.option_id) || null;
    res.json({
      batch: { id: b.id, name: b.name, class_level: b.class_level, subjects: b.subjects, schedule: b.schedule },
      option: opt,
      student_name: m.name,
      announcements: ann,
      next_class: nxt,
      stats: {
        held: held.length,
        attended: held.filter((c) => classAttendance.has(`${c.id}::${req.user.uid}`)).length,
        pending_homework: pendingHw,
        tests_total: myTests.length,
        tests_done: myTests.filter((t) => tested.has(t.id)).length,
      },
    });
  } catch (e) {
    res.status(e.status || 400).json({ detail: e.message });
  }
});

api.get("/portal/batch/:batchId/classes", requireUser, (req, res) => {
  try {
    const m = getMember(req.user, req.params.batchId);
    const items = Object.values(getAllClasses())
      .filter((c) => c.batch_id === req.params.batchId && optOk(c.option_id, m))
      .map((c) => ({ ...withStatus(c), attended: classAttendance.has(`${c.id}::${req.user.uid}`) }));
    res.json(orderedPortalClasses(items));
  } catch (e) {
    res.status(e.status || 400).json({ detail: e.message });
  }
});

api.get("/portal/batch/:batchId/resources", requireUser, (req, res) => {
  try {
    const m = getMember(req.user, req.params.batchId);
    const rows = portalResources
      .filter((r) => r.batch_id === req.params.batchId && r.published && r.kind !== "homework" && optOk(r.option_id, m))
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
    res.json(rows);
  } catch (e) {
    res.status(e.status || 400).json({ detail: e.message });
  }
});

api.get("/portal/batch/:batchId/homework", requireUser, (req, res) => {
  try {
    const m = getMember(req.user, req.params.batchId);
    const rows = portalResources
      .filter((r) => r.batch_id === req.params.batchId && r.published && r.kind === "homework" && optOk(r.option_id, m))
      .map((r) => {
        const hs = homeworkStatus.get(`${r.id}::${req.user.uid}`);
        return { ...r, done: Boolean(hs), done_at: hs ? hs.done_at : null, note: hs ? hs.note : null };
      })
      .sort((a, b) => (a.due_date || "9999").localeCompare(b.due_date || "9999") || b.created_at.localeCompare(a.created_at));
    res.json(rows);
  } catch (e) {
    res.status(e.status || 400).json({ detail: e.message });
  }
});

api.post("/portal/homework/:resourceId/done", requireUser, (req, res) => {
  try {
    const rid = Number(req.params.resourceId);
    const row = portalResources.find((r) => r.id === rid && r.published && r.kind === "homework");
    if (!row) return res.status(404).json({ detail: "Homework not found" });
    const m = getMember(req.user, row.batch_id);
    if (!optOk(row.option_id, m)) return res.status(403).json({ detail: "This homework is for the other teacher group." });
    const key = `${rid}::${req.user.uid}`;
    if (req.body && req.body.done !== false) {
      homeworkStatus.set(key, {
        done_at: new Date().toISOString(),
        note: String((req.body && req.body.note) || "").trim().slice(0, 300) || null,
      });
    } else {
      homeworkStatus.delete(key);
    }
    res.json({ ok: true });
  } catch (e) {
    res.status(e.status || 400).json({ detail: e.message });
  }
});

api.get("/portal/batch/:batchId/tests", requireUser, (req, res) => {
  try {
    const m = getMember(req.user, req.params.batchId);
    const out = [];
    for (const t of Object.values(TESTS)) {
      if ((t.batches || []).includes(req.params.batchId) && optOk(t.option_id, m)) {
        const attempts = testAttempts.filter((a) => a.user_id === req.user.uid && a.test_id === t.id);
        const best = attempts.length ? Math.max(...attempts.map((a) => a.score)) : null;
        out.push({
          id: t.id,
          title: t.title,
          subject: t.subject,
          duration_min: t.duration_min,
          questions: (t.questions || []).length,
          best,
          attempts: attempts.length,
        });
      }
    }
    res.json(out);
  } catch (e) {
    res.status(e.status || 400).json({ detail: e.message });
  }
});

api.get("/portal/tests/:testId", requireUser, (req, res) => {
  try {
    const t = TESTS[req.params.testId];
    if (!t) return res.status(404).json({ detail: "Test not found" });
    checkTestAccess(req.user, t);
    res.json({
      id: t.id,
      title: t.title,
      subject: t.subject,
      duration_min: t.duration_min,
      questions: t.questions.map((q) => ({ q: q.q, options: q.options })),
    });
  } catch (e) {
    res.status(e.status || 400).json({ detail: e.message });
  }
});

api.post("/portal/tests/:testId/submit", requireUser, (req, res) => {
  try {
    const t = TESTS[req.params.testId];
    if (!t) return res.status(404).json({ detail: "Test not found" });
    checkTestAccess(req.user, t);
    const qs = t.questions || [];
    const incoming = Array.isArray(req.body && req.body.answers) ? req.body.answers : [];
    const answers = qs.map((_, i) => (incoming[i] !== undefined ? incoming[i] : null));
    let score = 0;
    const review = qs.map((q, i) => {
      const ok = answers[i] === q.answer;
      if (ok) score += 1;
      return { correct: q.answer, chosen: answers[i], ok, explain: q.explain || "" };
    });
    testAttempts.push({ test_id: t.id, user_id: req.user.uid, score, total: qs.length, answers, created_at: new Date().toISOString() });
    res.json({ score, total: qs.length, review });
  } catch (e) {
    res.status(e.status || 400).json({ detail: e.message });
  }
});

api.get("/portal/classes/:classId/stream", optionalUser, (req, res) => {
  const c = getAllClasses()[req.params.classId];
  if (!c) return res.status(404).json({ detail: "Class not found" });
  const pub = withStatus(c);
  let allowed = Boolean(c.free);
  let member = false;
  if (!allowed) {
    if (!req.user) return res.status(401).json({ detail: "Please log in to watch this class." });
    if (isAdminUser(req.user)) {
      allowed = true;
    } else {
      const row = enrollmentRequests.find(
        (r) => r.user_id === req.user.uid && r.batch_id === c.batch_id && r.status === "accepted"
      );
      if (!row) return res.status(403).json({ detail: "This class is for enrolled students of this batch." });
      if (c.option_id && c.option_id !== row.option_id) {
        return res.status(403).json({ detail: "This class is for the other teacher group in your batch." });
      }
      allowed = true;
      member = true;
    }
  }
  if (member && pub.status === "live") {
    classAttendance.add(`${req.params.classId}::${req.user.uid}`);
  }
  const show = pub.has_video && pub.status !== "upcoming";
  res.json({ youtube_id: show ? c.youtube_id : null, status: pub.status });
});

// Portal Admin routes
api.get("/portal/admin/enrollments", requireAdmin, (_req, res) => {
  const out = [...enrollmentRequests]
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, 500)
    .map((r) => {
      const b = BATCHES[r.batch_id] || {};
      const opt = (b.options || []).find((o) => o.id === r.option_id);
      return {
        ...r,
        activated: Boolean(r.user_id),
        batch_name: b.name || r.batch_id,
        option_label: opt ? opt.label : null,
      };
    });
  res.json(out);
});

api.post("/portal/admin/enrollments/:reqId", requireAdmin, (req, res) => {
  const row = enrollmentRequests.find((r) => r.id === Number(req.params.reqId));
  if (!row) return res.status(404).json({ detail: "Request not found" });
  const { action, note } = req.body || {};
  if (action === "accept") {
    row.status = "accepted";
    if (!row.accepted_at) row.accepted_at = new Date().toISOString();
    if (!row.activation_code) row.activation_code = newCode();
  } else if (STATUS_FOR[action]) {
    row.status = STATUS_FOR[action];
  } else if (action === "reset") {
    row.user_id = null;
    row.activated_at = null;
  } else if (action === "note") {
    row.note = String(note || "").trim().slice(0, 300) || null;
  } else {
    return res.status(400).json({ detail: "Unknown action" });
  }
  res.json({ id: row.id, status: row.status, activation_code: row.activation_code });
});

api.get("/portal/admin/resources", requireAdmin, (_req, res) => {
  const rows = [...portalResources]
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, 300)
    .map((r) => {
      let doneCount = 0;
      for (const k of homeworkStatus.keys()) if (k.startsWith(`${r.id}::`)) doneCount += 1;
      return { ...r, done_count: doneCount };
    });
  res.json(rows);
});

api.post("/portal/admin/resources", requireAdmin, (req, res) => {
  try {
    const body = req.body || {};
    const optionId = body.option_id || null;
    checkScope(body.batch_id, optionId);
    if (!KINDS.has(body.kind)) return res.status(400).json({ detail: "Choose a type." });
    const title = String(body.title || "").trim();
    if (title.length < 2 || title.length > 120) return res.status(400).json({ detail: "Please enter a title." });
    const url = String(body.url || "").trim() || null;
    if (url && !/^https?:\/\//.test(url)) return res.status(400).json({ detail: "The link must start with http:// or https://" });
    portalResources.push({
      id: nextResourceId++,
      batch_id: body.batch_id,
      option_id: optionId,
      subject: String(body.subject || "").trim(),
      kind: body.kind,
      title,
      description: String(body.description || "").trim().slice(0, 500) || null,
      url,
      chapter: String(body.chapter || "").trim().slice(0, 80) || null,
      due_date: body.due_date || null,
      published: body.published !== false,
      created_at: new Date().toISOString(),
    });
    res.json({ ok: true });
  } catch (e) {
    res.status(e.status || 400).json({ detail: e.message });
  }
});

api.delete("/portal/admin/resources/:rid", requireAdmin, (req, res) => {
  const idx = portalResources.findIndex((r) => r.id === Number(req.params.rid));
  if (idx !== -1) portalResources.splice(idx, 1);
  res.json({ ok: true });
});

api.get("/portal/admin/announcements", requireAdmin, (_req, res) => {
  res.json([...portalAnnouncements].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 100));
});

api.post("/portal/admin/announcements", requireAdmin, (req, res) => {
  try {
    const body = req.body || {};
    const optionId = body.option_id || null;
    checkScope(body.batch_id, optionId);
    const title = String(body.title || "").trim();
    if (title.length < 2 || title.length > 120) return res.status(400).json({ detail: "Please enter a title." });
    portalAnnouncements.push({
      id: nextAnnouncementId++,
      batch_id: body.batch_id,
      option_id: optionId,
      title,
      body: String(body.body || "").trim().slice(0, 1000) || null,
      pinned: Boolean(body.pinned),
      created_at: new Date().toISOString(),
    });
    res.json({ ok: true });
  } catch (e) {
    res.status(e.status || 400).json({ detail: e.message });
  }
});

api.delete("/portal/admin/announcements/:aid", requireAdmin, (req, res) => {
  const idx = portalAnnouncements.findIndex((a) => a.id === Number(req.params.aid));
  if (idx !== -1) portalAnnouncements.splice(idx, 1);
  res.json({ ok: true });
});

api.get("/portal/admin/classes", requireAdmin, (_req, res) => {
  const rows = [...portalClasses.values()]
    .sort((a, b) => b.start_at.localeCompare(a.start_at))
    .slice(0, 200)
    .map((c) => {
      let attended = 0;
      for (const k of classAttendance.values()) if (k.startsWith(`${c.id}::`)) attended += 1;
      return { ...c, start: c.start_at, attended };
    });
  res.json(rows);
});

api.post("/portal/admin/classes", requireAdmin, (req, res) => {
  try {
    const body = req.body || {};
    const optionId = body.option_id || null;
    checkScope(body.batch_id, optionId);
    const title = String(body.title || "").trim();
    if (title.length < 2 || title.length > 120) return res.status(400).json({ detail: "Please enter a title." });
    let startStr = String(body.start || "").trim();
    if (!startStr) return res.status(400).json({ detail: "Please choose the class date and time." });
    if (!/[+-]\d{2}:\d{2}|Z$/.test(startStr)) startStr += "+05:30";
    if (Number.isNaN(Date.parse(startStr))) return res.status(400).json({ detail: "Please choose the class date and time." });
    const duration = Math.min(Math.max(Number(body.duration_min) || 60, 10), 360);
    const cid = body.id || `c-${crypto.randomBytes(4).toString("hex")}`;
    portalClasses.set(cid, {
      id: cid,
      batch_id: body.batch_id,
      option_id: optionId,
      subject: String(body.subject || "").trim(),
      title,
      start_at: startStr,
      duration_min: duration,
      youtube_id: extractYtId(body.youtube),
      free: Boolean(body.free),
    });
    res.json({ ok: true, id: cid });
  } catch (e) {
    res.status(e.status || 400).json({ detail: e.message });
  }
});

api.delete("/portal/admin/classes/:cid", requireAdmin, (req, res) => {
  portalClasses.delete(req.params.cid);
  res.json({ ok: true });
});

// Teacher Doubts Management (Admin)
api.get("/portal/admin/doubts", requireAdmin, (_req, res) => {
  const allCls = getAllClasses();
  const rows = [...liveDoubts]
    .sort((a, b) => (a.answer ? 1 : 0) - (b.answer ? 1 : 0) || b.created_at.localeCompare(a.created_at))
    .slice(0, 300)
    .map((d) => ({
      ...d,
      class_title: (allCls[d.class_id] && allCls[d.class_id].title) || d.class_id,
    }));
  res.json(rows);
});

api.post("/portal/admin/doubts/:doubtId/answer", requireAdmin, (req, res) => {
  const doubt = liveDoubts.find((d) => d.id === Number(req.params.doubtId));
  if (!doubt) return res.status(404).json({ detail: "Doubt not found" });
  const answer = String((req.body && req.body.answer) || "").trim().slice(0, 1500);
  if (answer.length < 2) return res.status(400).json({ detail: "Please write an answer." });
  doubt.answer = answer;
  doubt.answered_at = new Date().toISOString();
  res.json({ ok: true, id: doubt.id, answer: doubt.answer, answered_at: doubt.answered_at });
});

api.delete("/portal/admin/doubts/:doubtId", requireAdmin, (req, res) => {
  const idx = liveDoubts.findIndex((d) => d.id === Number(req.params.doubtId));
  if (idx !== -1) liveDoubts.splice(idx, 1);
  res.json({ ok: true });
});

// User Account Data Deletion (Google Play Store Requirement)
api.delete("/portal/account", requireUser, (req, res) => {
  const uid = req.user.uid;
  for (let i = liveDoubts.length - 1; i >= 0; i--) {
    if (liveDoubts[i].user_id === uid) liveDoubts.splice(i, 1);
  }
  for (let i = enrollmentRequests.length - 1; i >= 0; i--) {
    if (enrollmentRequests[i].submitted_by === uid || enrollmentRequests[i].user_id === uid) {
      enrollmentRequests.splice(i, 1);
    }
  }
  for (const key of [...batchEnrollments.keys()]) {
    if (key.startsWith(`${uid}::`)) batchEnrollments.delete(key);
  }
  for (const key of [...classAttendance.values()]) {
    if (key.endsWith(`::${uid}`)) classAttendance.delete(key);
  }
  for (const key of [...homeworkStatus.keys()]) {
    if (key.endsWith(`::${uid}`)) homeworkStatus.delete(key);
  }
  for (let i = testAttempts.length - 1; i >= 0; i--) {
    if (testAttempts[i].user_id === uid) testAttempts.splice(i, 1);
  }
  res.json({ ok: true });
});

// ---------- Smartboard PDF Storage & Safe External Proxy ----------
const dnsPromises = require("dns").promises;
const netMod = require("net");
const SMARTBOARD_PDF_DIR = path.resolve(__dirname, "data", "teacher_pdfs");
const SMARTBOARD_FILE_RE = /^sb_[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\.pdf$/;
const SMARTBOARD_MAX_BYTES = 25 * 1024 * 1024;
const ALLOWED_PDF_HOSTS = new Set([
  "drive.google.com",
  "docs.google.com",
  "ncert.nic.in",
  "epathshala.nic.in",
  "storage.googleapis.com",
]);

function ensureSmartboardDir() {
  if (!fs.existsSync(SMARTBOARD_PDF_DIR)) {
    fs.mkdirSync(SMARTBOARD_PDF_DIR, { recursive: true });
  }
}
ensureSmartboardDir();

function safeSmartboardPath(fileName) {
  const resolved = path.resolve(SMARTBOARD_PDF_DIR, fileName);
  if (!resolved.startsWith(SMARTBOARD_PDF_DIR + path.sep)) return null;
  return resolved;
}

function getFirebaseConfigSafe() {
  try {
    return JSON.parse(fs.readFileSync(path.join(__dirname, "firebase-applet-config.json"), "utf8"));
  } catch {
    return {};
  }
}

function toTeacherDocKey(email) {
  return String(email || "").trim().toLowerCase().replace(/[^a-z0-9]/g, "_");
}

async function isAuthorizedTeacherOrAdmin(req) {
  if (!req.user) return false;
  if (isAdminUser(req.user)) return true;
  if (!req.user.email || !req.user.email_verified || !req.headers.authorization) return false;
  const cfg = getFirebaseConfigSafe();
  const projectId = process.env.FIREBASE_PROJECT_ID || cfg.projectId || "";
  const databaseId = cfg.firestoreDatabaseId || "(default)";
  if (!projectId) return false;
  const tKey = toTeacherDocKey(req.user.email);
  if (!tKey) return false;
  try {
    const restUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents/teachers/${encodeURIComponent(tKey)}`;
    const r = await fetch(restUrl, {
      headers: { Authorization: req.headers.authorization },
      signal: AbortSignal.timeout(5000),
    });
    if (!r.ok) return false;
    const doc = await r.json();
    const active = Boolean(doc?.fields?.active?.booleanValue);
    const email = String(doc?.fields?.email?.stringValue || "").toLowerCase();
    return active && email === String(req.user.email).toLowerCase();
  } catch {
    return false;
  }
}

function isPrivateOrReservedIp(ip) {
  const family = netMod.isIP(ip);
  if (family === 4) {
    const p = ip.split(".").map(Number);
    if (p[0] === 0 || p[0] === 10 || p[0] === 127) return true;
    if (p[0] === 169 && p[1] === 254) return true;
    if (p[0] === 172 && p[1] >= 16 && p[1] <= 31) return true;
    if (p[0] === 192 && p[1] === 168) return true;
    if (p[0] >= 224) return true;
    return false;
  }
  if (family === 6) {
    const low = ip.toLowerCase();
    if (low === "::1" || low === "::" || low.startsWith("fc") || low.startsWith("fd") || low.startsWith("fe80")) return true;
    if (low.startsWith("::ffff:")) return isPrivateOrReservedIp(low.slice(7));
    return false;
  }
  return true;
}

function isAllowedPdfHost(hostname) {
  const h = String(hostname || "").toLowerCase();
  return ALLOWED_PDF_HOSTS.has(h) || h.endsWith(".googleusercontent.com");
}

function normalizeDrivePdfUrl(rawUrl) {
  let u;
  try {
    u = new URL(String(rawUrl || "").trim());
  } catch {
    return null;
  }
  if (u.protocol !== "https:") return null;
  if (!isAllowedPdfHost(u.hostname)) return null;
  if (u.hostname === "drive.google.com") {
    const m = u.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
    if (m) {
      return new URL(`https://drive.google.com/uc?export=download&id=${encodeURIComponent(m[1])}`);
    }
    const idParam = u.searchParams.get("id");
    if (idParam && /^[a-zA-Z0-9_-]+$/.test(idParam) && u.pathname.startsWith("/open")) {
      return new URL(`https://drive.google.com/uc?export=download&id=${encodeURIComponent(idParam)}`);
    }
  }
  return u;
}

function looksLikePdf(buf) {
  return Buffer.isBuffer(buf) && buf.length >= 5 && buf.subarray(0, 5).toString("ascii") === "%PDF-";
}

api.post(
  "/smartboard/pdfs/upload",
  requireUser,
  rateLimit({ keyPrefix: "sb_upload", max: 30, windowMs: 60 * 1000 }),
  express.raw({ type: ["application/pdf", "application/octet-stream"], limit: "25mb" }),
  async (req, res) => {
    try {
      const allowed = await isAuthorizedTeacherOrAdmin(req);
      if (!allowed) {
        return res.status(403).json({ detail: "Only active teachers or admins can upload Smartboard PDFs." });
      }
      const buf = req.body;
      if (!Buffer.isBuffer(buf) || buf.length < 10 || buf.length > SMARTBOARD_MAX_BYTES) {
        return res.status(400).json({ detail: "PDF file must be between 10 bytes and 25 MB." });
      }
      if (!looksLikePdf(buf)) {
        return res.status(400).json({ detail: "Invalid PDF file. Please upload a genuine .pdf document." });
      }
      ensureSmartboardDir();
      const fileId = `sb_${crypto.randomUUID()}.pdf`;
      const pdfPath = safeSmartboardPath(fileId);
      const metaPath = safeSmartboardPath(`${fileId}.meta.json`);
      if (!pdfPath || !metaPath) {
        return res.status(400).json({ detail: "Could not prepare storage path." });
      }
      await fs.promises.writeFile(pdfPath, buf);
      await fs.promises.writeFile(
        metaPath,
        JSON.stringify({
          fileId,
          ownerUid: req.user.uid,
          ownerEmail: req.user.email || "",
          size: buf.length,
          uploadedAt: new Date().toISOString(),
        }),
        "utf8"
      );
      return res.json({ fileId, size: buf.length, mime: "application/pdf" });
    } catch {
      return res.status(500).json({ detail: "Failed to save PDF. Please try again." });
    }
  }
);

api.get(
  "/smartboard/pdfs/:fileId",
  requireUser,
  rateLimit({ keyPrefix: "sb_read", max: 180, windowMs: 60 * 1000 }),
  (req, res) => {
    const fileId = String(req.params.fileId || "");
    if (!SMARTBOARD_FILE_RE.test(fileId)) {
      return res.status(400).json({ detail: "Invalid PDF identifier." });
    }
    const pdfPath = safeSmartboardPath(fileId);
    if (!pdfPath || !fs.existsSync(pdfPath)) {
      return res.status(404).json({ detail: "PDF file not found." });
    }
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "private, max-age=3600");
    res.sendFile(pdfPath);
  }
);

api.delete(
  "/smartboard/pdfs/:fileId",
  requireUser,
  rateLimit({ keyPrefix: "sb_del", max: 40, windowMs: 60 * 1000 }),
  async (req, res) => {
    const fileId = String(req.params.fileId || "");
    if (!SMARTBOARD_FILE_RE.test(fileId)) {
      return res.status(400).json({ detail: "Invalid PDF identifier." });
    }
    const pdfPath = safeSmartboardPath(fileId);
    const metaPath = safeSmartboardPath(`${fileId}.meta.json`);
    if (!pdfPath || !metaPath) {
      return res.status(400).json({ detail: "Invalid PDF path." });
    }
    let ownerUid = "";
    if (fs.existsSync(metaPath)) {
      try {
        const meta = JSON.parse(fs.readFileSync(metaPath, "utf8"));
        ownerUid = meta.ownerUid || "";
      } catch { /* ignore */ }
    }
    if (!isAdminUser(req.user) && (!ownerUid || ownerUid !== req.user.uid)) {
      return res.status(403).json({ detail: "You do not have permission to delete this PDF." });
    }
    try {
      if (fs.existsSync(pdfPath)) await fs.promises.unlink(pdfPath);
      if (fs.existsSync(metaPath)) await fs.promises.unlink(metaPath);
      return res.json({ ok: true });
    } catch {
      return res.status(500).json({ detail: "Could not delete PDF." });
    }
  }
);

api.get(
  "/smartboard/proxy-pdf",
  requireUser,
  rateLimit({ keyPrefix: "sb_proxy", max: 40, windowMs: 60 * 1000 }),
  async (req, res) => {
    const targetUrl = normalizeDrivePdfUrl(req.query.url);
    if (!targetUrl) {
      return res.status(400).json({ detail: "Only supported HTTPS PDF links (Google Drive / NCERT) can be fetched directly. You can also upload the PDF from your device." });
    }
    try {
      const resolved = await dnsPromises.lookup(targetUrl.hostname, { all: true });
      if (!resolved.length || resolved.some((r) => isPrivateOrReservedIp(r.address))) {
        return res.status(403).json({ detail: "This link cannot be fetched." });
      }
    } catch {
      return res.status(422).json({ detail: "Could not resolve the PDF link host." });
    }
    try {
      let currentUrl = targetUrl;
      let resp = null;
      for (let hops = 0; hops < 4; hops++) {
        resp = await fetch(currentUrl.toString(), {
          redirect: "manual",
          signal: AbortSignal.timeout(15000),
          headers: { "User-Agent": "EduMotionXI-Smartboard/1.0" },
        });
        if ([301, 302, 303, 307, 308].includes(resp.status)) {
          const loc = resp.headers.get("location");
          if (!loc) break;
          const nextU = new URL(loc, currentUrl);
          if (nextU.protocol !== "https:" || !isAllowedPdfHost(nextU.hostname)) {
            return res.status(422).json({ detail: "PDF link redirected to an unsupported host. Please upload the PDF directly from your device." });
          }
          const nextAddrs = await dnsPromises.lookup(nextU.hostname, { all: true });
          if (!nextAddrs.length || nextAddrs.some((r) => isPrivateOrReservedIp(r.address))) {
            return res.status(403).json({ detail: "Redirect target blocked." });
          }
          currentUrl = nextU;
          continue;
        }
        break;
      }
      if (!resp || !resp.ok) {
        return res.status(422).json({ detail: "External PDF could not be loaded automatically. Please download it and upload directly to Smartboard." });
      }
      const lenHeader = Number(resp.headers.get("content-length") || 0);
      if (lenHeader > SMARTBOARD_MAX_BYTES) {
        return res.status(413).json({ detail: "PDF exceeds the 25 MB limit." });
      }
      const arr = await resp.arrayBuffer();
      const buf = Buffer.from(arr);
      if (buf.length > SMARTBOARD_MAX_BYTES) {
        return res.status(413).json({ detail: "PDF exceeds the 25 MB limit." });
      }
      if (!looksLikePdf(buf)) {
        return res.status(422).json({ detail: "Google Drive blocked direct PDF access for this file. Please upload the PDF from your device to annotate it smoothly." });
      }
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Cache-Control", "private, max-age=1800");
      return res.send(buf);
    } catch {
      return res.status(422).json({ detail: "Could not fetch external PDF. Please upload the PDF from your device instead." });
    }
  }
);

// ---------- Doubt Photo & Annotated Smartboard Snippet Storage ----------
const DOUBT_IMG_DIR = path.resolve(__dirname, "data", "doubt_images");
const DOUBT_IMG_MAX_BYTES = 6 * 1024 * 1024;
const DOUBT_IMG_RE = /^di_[0-9a-f-]{36}\.(png|jpg|webp)$/;

function ensureDoubtImgDir() {
  if (!fs.existsSync(DOUBT_IMG_DIR)) {
    fs.mkdirSync(DOUBT_IMG_DIR, { recursive: true });
  }
}

function safeDoubtImgPath(filename) {
  const clean = String(filename || "");
  if (!clean || clean.includes("/") || clean.includes("\\") || clean.includes("..")) return null;
  const resolved = path.resolve(DOUBT_IMG_DIR, clean);
  if (!resolved.startsWith(DOUBT_IMG_DIR + path.sep)) return null;
  return resolved;
}

function detectImageType(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 16) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { ext: "png", mime: "image/png" };
  }
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: "jpg", mime: "image/jpeg" };
  }
  // WebP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return { ext: "webp", mime: "image/webp" };
  }
  return null;
}

function mimeFromExt(filename) {
  if (filename.endsWith(".png")) return "image/png";
  if (filename.endsWith(".webp")) return "image/webp";
  return "image/jpeg";
}

api.post(
  "/doubts/images/upload",
  requireUser,
  rateLimit({ keyPrefix: "dbt_img_up", max: 40, windowMs: 60 * 1000 }),
  express.raw({
    type: ["image/png", "image/jpeg", "image/webp", "application/octet-stream"],
    limit: "6mb",
  }),
  async (req, res) => {
    try {
      const buf = req.body;
      if (!Buffer.isBuffer(buf) || buf.length < 16 || buf.length > DOUBT_IMG_MAX_BYTES) {
        return res.status(400).json({ detail: "Image must be between 16 bytes and 6 MB." });
      }
      const detected = detectImageType(buf);
      if (!detected) {
        return res.status(400).json({ detail: "Only genuine PNG, JPG, or WebP images are supported." });
      }
      ensureDoubtImgDir();
      const imageId = `di_${crypto.randomUUID()}.${detected.ext}`;
      const imgPath = safeDoubtImgPath(imageId);
      const metaPath = safeDoubtImgPath(`${imageId}.meta.json`);
      if (!imgPath || !metaPath) {
        return res.status(400).json({ detail: "Could not prepare image storage path." });
      }
      await fs.promises.writeFile(imgPath, buf);
      await fs.promises.writeFile(
        metaPath,
        JSON.stringify({
          imageId,
          ownerUid: req.user.uid,
          mime: detected.mime,
          size: buf.length,
          uploadedAt: new Date().toISOString(),
        }),
        "utf8"
      );
      return res.json({ imageId, mime: detected.mime, size: buf.length });
    } catch {
      return res.status(500).json({ detail: "Failed to upload image. Please try again." });
    }
  }
);

api.get(
  "/doubts/images/:imageId",
  requireUser,
  rateLimit({ keyPrefix: "dbt_img_rd", max: 240, windowMs: 60 * 1000 }),
  (req, res) => {
    const imageId = String(req.params.imageId || "");
    if (!DOUBT_IMG_RE.test(imageId)) {
      return res.status(400).json({ detail: "Invalid image identifier." });
    }
    const imgPath = safeDoubtImgPath(imageId);
    if (!imgPath || !fs.existsSync(imgPath)) {
      return res.status(404).json({ detail: "Image not found." });
    }
    res.setHeader("Content-Type", mimeFromExt(imageId));
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "private, max-age=86400");
    return res.sendFile(imgPath);
  }
);

api.delete(
  "/doubts/images/:imageId",
  requireUser,
  rateLimit({ keyPrefix: "dbt_img_dl", max: 40, windowMs: 60 * 1000 }),
  async (req, res) => {
    const imageId = String(req.params.imageId || "");
    if (!DOUBT_IMG_RE.test(imageId)) {
      return res.status(400).json({ detail: "Invalid image identifier." });
    }
    const imgPath = safeDoubtImgPath(imageId);
    const metaPath = safeDoubtImgPath(`${imageId}.meta.json`);
    if (!imgPath || !metaPath) {
      return res.status(400).json({ detail: "Invalid image path." });
    }
    let ownerUid = "";
    try {
      const meta = JSON.parse(await fs.promises.readFile(metaPath, "utf8"));
      ownerUid = String(meta?.ownerUid || "");
    } catch { /* ignore */ }
    if (!isAdminUser(req.user) && (!ownerUid || ownerUid !== req.user.uid)) {
      return res.status(403).json({ detail: "You cannot delete another user's image." });
    }
    await fs.promises.unlink(imgPath).catch(() => {});
    await fs.promises.unlink(metaPath).catch(() => {});
    return res.json({ ok: true });
  }
);

app.use("/api", api);

// Serve built React frontend
const buildDir = path.join(__dirname, "frontend", "build");
const indexFile = path.join(buildDir, "index.html");

api.get("/health", (_req, res) => {
  res.json({
    ok: true,
    uptime: Math.round(process.uptime()),
    buildReady: isBuildHealthy(),
  });
});

// Express global error handler (must come after /api routes)
app.use((err, _req, res, _next) => {
  console.error("Server error:", err && err.message ? err.message : err);
  if (res.headersSent) return;
  res.status(err.status || 500).json({ detail: "Something went wrong. Please try again." });
});

const { spawn } = require("child_process");

const staticHandler = express.static(buildDir, {
  index: false,
  setHeaders: (res, filePath) => {
    const base = path.basename(filePath);
    if (base === "index.html" || base === "service-worker.js" || base === "manifest.json") {
      res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
    } else if (filePath.includes(`${path.sep}static${path.sep}`)) {
      res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    }
  },
});

let buildInProgress = false;
const BUILD_LOCK_FILE = path.join(__dirname, "frontend", ".build.lock");

function isBuildHealthy() {
  try {
    if (!fs.existsSync(indexFile)) return false;
    const html = fs.readFileSync(indexFile, "utf8");
    return html.includes("/static/js/main.");
  } catch {
    return false;
  }
}

function shouldSkipFrontendBuild() {
  return (
    process.env.SKIP_FRONTEND_BUILD === "true" ||
    process.env.RENDER === "true"
  );
}

function acquireBuildLock() {
  try {
    // Clear stale locks (dead owner PID or older than 10 minutes)
    if (fs.existsSync(BUILD_LOCK_FILE)) {
      let stale = false;
      try {
        const ageMs = Date.now() - fs.statSync(BUILD_LOCK_FILE).mtimeMs;
        const pid = Number(fs.readFileSync(BUILD_LOCK_FILE, "utf8").trim());
        if (ageMs > 10 * 60 * 1000) {
          stale = true;
        } else if (Number.isInteger(pid) && pid > 0) {
          try {
            process.kill(pid, 0);
          } catch (e) {
            if (e && e.code === "ESRCH") stale = true;
          }
        } else {
          stale = true;
        }
      } catch {
        stale = true;
      }
      if (stale) {
        fs.unlinkSync(BUILD_LOCK_FILE);
      }
    }
    const fd = fs.openSync(BUILD_LOCK_FILE, "wx");
    fs.writeFileSync(fd, String(process.pid));
    fs.closeSync(fd);
    return true;
  } catch {
    return false;
  }
}

function releaseBuildLock() {
  try {
    if (fs.existsSync(BUILD_LOCK_FILE)) fs.unlinkSync(BUILD_LOCK_FILE);
  } catch { /* ignore */ }
}

function ensureFrontendBuild() {
  if (shouldSkipFrontendBuild() || isBuildHealthy() || buildInProgress) return;
  if (!acquireBuildLock()) {
    console.log("Frontend build already in progress (lock active) — skipping duplicate run.");
    return;
  }
  buildInProgress = true;
  console.log("frontend/build missing or incomplete — building frontend in background...");
  const child = spawn("npm", ["run", "build:frontend"], {
    cwd: __dirname,
    stdio: "inherit",
    env: { ...process.env, NODE_ENV: "production" },
    shell: process.platform === "win32",
  });
  child.on("close", (code) => {
    buildInProgress = false;
    releaseBuildLock();
    console.log(`Background frontend build finished (exit code ${code}).`);
  });
  child.on("error", (err) => {
    buildInProgress = false;
    releaseBuildLock();
    console.error("Background frontend build failed to spawn:", err);
  });
}

app.use((req, res, next) => {
  if (req.path.startsWith("/api")) return next();
  if (!isBuildHealthy()) return next();
  staticHandler(req, res, next);
});

app.get(/^(?!\/api).*/, (_req, res) => {
  res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
  if (isBuildHealthy()) {
    return res.sendFile(indexFile);
  }
  ensureFrontendBuild();
  res.status(503).send(
    '<!doctype html><html><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><meta http-equiv="refresh" content="5"/><title>EduMotion XI</title><style>body{font-family:system-ui,sans-serif;background:#FAF9F6;color:#292524;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;text-align:center}div{max-width:380px;background:#fff;border:1px solid #E7E5E4;border-radius:20px;padding:28px}</style></head><body><div><h2 style="color:#7B1E1E;margin:0 0 8px">EduMotion XI is starting…</h2><p style="color:#78716C;font-size:14px;margin:0">Building app assets. This page will automatically refresh in a few seconds.</p></div></body></html>'
  );
});

process.on("unhandledRejection", (reason) => {
  console.error("Unhandled rejection:", reason);
});
process.on("uncaughtException", (err) => {
  console.error("Uncaught exception:", err);
});

const PORT = Number(process.env.PORT) || 3000;
app.listen(PORT, "0.0.0.0", () => {
  console.log(`Edumotion XI server running on http://0.0.0.0:${PORT}`);
  ensureFrontendBuild();
});
