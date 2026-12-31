import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import { db } from "./firebase";
import { OperationType, handleFirestoreError } from "./firestoreDb";

export const SECTION_ORDER = ["A", "B", "C", "D"];

export const SECTION_META = {
  A: {
    key: "sectionA",
    label: "Section A",
    title: "Multiple Choice Questions (MCQs)",
    shortTitle: "MCQs",
    defaultMarks: 1,
    defaultWordHint: "",
    isMcq: true,
    rows: 0,
  },
  B: {
    key: "sectionB",
    label: "Section B",
    title: "Very Short Answer Questions",
    shortTitle: "Very Short",
    defaultMarks: 2,
    defaultWordHint: "30–40 words",
    isMcq: false,
    rows: 3,
  },
  C: {
    key: "sectionC",
    label: "Section C",
    title: "Short Answer Questions",
    shortTitle: "Short Answer",
    defaultMarks: 3,
    defaultWordHint: "60–80 words",
    isMcq: false,
    rows: 5,
  },
  D: {
    key: "sectionD",
    label: "Section D",
    title: "Long Answer Questions",
    shortTitle: "Long Answer",
    defaultMarks: 5,
    defaultWordHint: "120–150 words",
    isMcq: false,
    rows: 8,
  },
};

export const OPTION_LETTERS = ["A", "B", "C", "D"];

function clamp(v, max) {
  const s = String(v ?? "").trim();
  return s.length > max ? s.slice(0, max) : s;
}

function makeShortId(prefix) {
  const rand =
    typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID().replace(/-/g, "").slice(0, 10)
      : Math.random().toString(36).slice(2, 12);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export function makeStudentCode(uid) {
  const s = String(uid || "").replace(/[^a-zA-Z0-9]/g, "").slice(-6).toUpperCase();
  return s ? `EMX-${s}` : "EMX-STD";
}

export function emptySections() {
  return {
    sectionA: [],
    sectionB: [],
    sectionC: [],
    sectionD: [],
  };
}

export function makeQuestion(secLetter) {
  const meta = SECTION_META[secLetter] || SECTION_META.A;
  const q = {
    id: makeShortId(`q${secLetter.toLowerCase()}`),
    text: "",
    marks: meta.defaultMarks,
    wordHint: meta.defaultWordHint,
    orText: "",
  };
  if (meta.isMcq) {
    q.options = ["", "", "", ""];
  }
  return q;
}

export function safeJsonParse(raw, fallback) {
  if (!raw || typeof raw !== "string") return fallback;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : fallback;
  } catch {
    return fallback;
  }
}

export function parseSections(paper) {
  const parsed = safeJsonParse(paper?.sectionsJson, {});
  const out = emptySections();
  for (const letter of SECTION_ORDER) {
    const key = SECTION_META[letter].key;
    const list = Array.isArray(parsed?.[key]) ? parsed[key] : [];
    out[key] = list.map((item, idx) => ({
      id: typeof item?.id === "string" && item.id.trim() ? item.id.trim() : `q${letter.toLowerCase()}_${idx + 1}`,
      text: String(item?.text || ""),
      marks: Number.isFinite(Number(item?.marks)) ? Math.max(0.5, Number(item.marks)) : SECTION_META[letter].defaultMarks,
      wordHint: String(item?.wordHint || SECTION_META[letter].defaultWordHint),
      orText: String(item?.orText || ""),
      ...(SECTION_META[letter].isMcq
        ? {
            options: Array.isArray(item?.options)
              ? [0, 1, 2, 3].map((i) => String(item.options[i] ?? ""))
              : ["", "", "", ""],
          }
        : {}),
    }));
  }
  return out;
}

export function computePaperTotals(sections) {
  const counts = {};
  const marksBySection = {};
  let totalQuestions = 0;
  let totalMarks = 0;
  for (const letter of SECTION_ORDER) {
    const list = Array.isArray(sections?.[SECTION_META[letter].key])
      ? sections[SECTION_META[letter].key]
      : [];
    counts[letter] = list.length;
    const sum = list.reduce((acc, q) => acc + (Number(q.marks) || 0), 0);
    marksBySection[letter] = Math.round(sum * 100) / 100;
    totalQuestions += list.length;
    totalMarks += sum;
  }
  return {
    counts,
    marksBySection,
    totalQuestions,
    totalMarks: Math.round(totalMarks * 100) / 100,
  };
}

function sortByCreatedDesc(items) {
  return [...items].sort((a, b) => {
    const ta = a?.createdAt?.toMillis ? a.createdAt.toMillis() : 0;
    const tb = b?.createdAt?.toMillis ? b.createdAt.toMillis() : 0;
    return tb - ta;
  });
}

// ---------- Teacher / Admin CRUD ----------
export async function fetchBatchTestsForTeacher(batchId) {
  if (!batchId) return [];
  const path = "batchTests";
  try {
    const q = query(collection(db, path), where("batchId", "==", batchId), limit(60));
    const snap = await getDocs(q);
    return sortByCreatedDesc(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
  return [];
}

export async function fetchTestAnswerKey(testId) {
  if (!testId) return { mcqAnswers: {}, modelAnswers: {} };
  const path = `batchTests/${testId}/answerKey/main`;
  try {
    const snap = await getDoc(doc(db, "batchTests", testId, "answerKey", "main"));
    if (!snap.exists()) return { mcqAnswers: {}, modelAnswers: {} };
    const data = snap.data();
    return {
      mcqAnswers: safeJsonParse(data?.mcqAnswersJson, {}),
      modelAnswers: safeJsonParse(data?.modelAnswersJson, {}),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
  return { mcqAnswers: {}, modelAnswers: {} };
}

export async function saveBatchTestPaper(user, payload) {
  if (!user?.uid) throw new Error("Please sign in first.");
  const {
    id,
    batchId,
    batchName,
    subject,
    chapterName = "",
    title,
    instructions = "",
    durationMin = 60,
    dueDate = "",
    status = "draft",
    sections,
    mcqAnswers = {},
    modelAnswers = {},
    createdByName = "",
    existingVersion = 0,
    existingCreatedByUid = "",
    existingCreatedByName = "",
  } = payload;

  const isUpdate = Boolean(id);
  const testId = isUpdate ? id : makeShortId("paper");

  // Clean and bound every section cleanly
  const cleanSections = emptySections();
  const cleanMcqKey = {};
  const cleanModelKey = {};

  for (const letter of SECTION_ORDER) {
    const key = SECTION_META[letter].key;
    const rawList = Array.isArray(sections?.[key]) ? sections[key].slice(0, 40) : [];
    cleanSections[key] = rawList.map((q, idx) => {
      const qid = clamp(q?.id || `q${letter.toLowerCase()}_${idx + 1}`, 48);
      const item = {
        id: qid,
        text: clamp(q?.text || "", 2000),
        marks: Math.max(0.5, Math.min(20, Number(q?.marks) || SECTION_META[letter].defaultMarks)),
        wordHint: clamp(q?.wordHint || "", 80),
        orText: clamp(q?.orText || "", 2000),
      };
      if (SECTION_META[letter].isMcq) {
        item.options = [0, 1, 2, 3].map((i) => clamp(q?.options?.[i] ?? "", 400));
        const ans = mcqAnswers?.[qid];
        if (ans === 0 || ans === 1 || ans === 2 || ans === 3) {
          cleanMcqKey[qid] = ans;
        }
      }
      const model = clamp(modelAnswers?.[qid] || "", 2500);
      if (model) cleanModelKey[qid] = model;
      return item;
    });
  }

  const totals = computePaperTotals(cleanSections);
  const sectionsJson = JSON.stringify(cleanSections);
  if (sectionsJson.length > 249000) {
    throw new Error("This paper is too large. Please shorten question text slightly.");
  }

  const paperPath = `batchTests/${testId}`;
  const docData = {
    batchId: clamp(batchId, 80),
    batchName: clamp(batchName || batchId, 120),
    subject: clamp(subject || "General", 80),
    chapterName: clamp(chapterName, 160),
    title: clamp(title, 180),
    instructions: clamp(instructions, 2500),
    durationMin: Math.max(0, Math.min(300, Math.round(Number(durationMin) || 0))),
    totalMarks: Math.min(1000, totals.totalMarks),
    dueDate: clamp(dueDate, 40),
    status: status === "published" ? "published" : "draft",
    sectionACount: totals.counts.A,
    sectionBCount: totals.counts.B,
    sectionCCount: totals.counts.C,
    sectionDCount: totals.counts.D,
    sectionsJson,
    createdByUid: isUpdate && existingCreatedByUid ? existingCreatedByUid : user.uid,
    createdByName: clamp(
      isUpdate && existingCreatedByName
        ? existingCreatedByName
        : createdByName || user.displayName || user.email?.split("@")[0] || "Teacher",
      120
    ),
    questionVersion: Math.max(1, (Number(existingVersion) || 0) + 1),
    updatedAt: serverTimestamp(),
  };

  try {
    if (isUpdate) {
      await updateDoc(doc(db, "batchTests", testId), docData);
    } else {
      await setDoc(doc(db, "batchTests", testId), {
        ...docData,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, isUpdate ? OperationType.UPDATE : OperationType.CREATE, paperPath);
  }

  const keyPath = `batchTests/${testId}/answerKey/main`;
  try {
    await setDoc(doc(db, "batchTests", testId, "answerKey", "main"), {
      batchId: clamp(batchId, 80),
      mcqAnswersJson: JSON.stringify(cleanMcqKey),
      modelAnswersJson: JSON.stringify(cleanModelKey),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, keyPath);
  }

  return testId;
}

export async function toggleBatchTestStatus(testId, nextStatus) {
  const path = `batchTests/${testId}`;
  try {
    await updateDoc(doc(db, "batchTests", testId), {
      status: nextStatus === "published" ? "published" : "draft",
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function duplicateBatchTestPaper(user, paper, answerKey, createdByName) {
  const sections = parseSections(paper);
  return saveBatchTestPaper(user, {
    batchId: paper.batchId,
    batchName: paper.batchName,
    subject: paper.subject,
    chapterName: paper.chapterName || "",
    title: `${paper.title} (Copy)`.slice(0, 180),
    instructions: paper.instructions || "",
    durationMin: paper.durationMin || 60,
    dueDate: "",
    status: "draft",
    sections,
    mcqAnswers: answerKey?.mcqAnswers || {},
    modelAnswers: answerKey?.modelAnswers || {},
    createdByName,
  });
}

export async function deleteBatchTestPaper(testId) {
  const path = `batchTests/${testId}`;
  try {
    await deleteDoc(doc(db, "batchTests", testId, "answerKey", "main")).catch(() => {});
    await deleteDoc(doc(db, "batchTests", testId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------- Student Reads & Attempts ----------
export async function fetchPublishedTestsForBatch(batchId) {
  if (!batchId) return [];
  const path = "batchTests";
  try {
    const q = query(
      collection(db, path),
      where("batchId", "==", batchId),
      where("status", "==", "published"),
      limit(50)
    );
    const snap = await getDocs(q);
    return sortByCreatedDesc(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
  return [];
}

export async function fetchPublishedTestsForBatches(batchIds) {
  const unique = [...new Set((batchIds || []).filter(Boolean))];
  if (unique.length === 0) return [];
  const results = await Promise.allSettled(unique.map((id) => fetchPublishedTestsForBatch(id)));
  const merged = [];
  for (const res of results) {
    if (res.status === "fulfilled" && Array.isArray(res.value)) {
      merged.push(...res.value);
    }
  }
  return sortByCreatedDesc(merged);
}

export async function fetchBatchTestById(testId) {
  if (!testId) return null;
  const path = `batchTests/${testId}`;
  try {
    const snap = await getDoc(doc(db, "batchTests", testId));
    return snap.exists() ? { id: snap.id, ...snap.data() } : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
  return null;
}

export async function fetchMyAttempt(testId, uid) {
  if (!testId || !uid) return null;
  const attemptId = `${testId}_${uid}`;
  const path = `batchTestAttempts/${attemptId}`;
  try {
    const snap = await getDoc(doc(db, "batchTestAttempts", attemptId));
    return snap.exists() ? { id: snap.id, ...snap.data() } : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
  return null;
}

export async function fetchMyTestAttempts(uid) {
  if (!uid) return [];
  const path = "batchTestAttempts";
  try {
    const q = query(collection(db, path), where("uid", "==", uid), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
  return [];
}

export async function submitBatchTestAttempt(user, paper, { answers = {}, answerImages = {} }) {
  if (!user?.uid || !paper?.id) throw new Error("Unable to submit right now.");
  const attemptId = `${paper.id}_${user.uid}`;
  const path = `batchTestAttempts/${attemptId}`;
  const payload = {
    testId: paper.id,
    batchId: paper.batchId,
    batchName: clamp(paper.batchName || paper.batchId, 120),
    testTitle: clamp(paper.title || "Test Paper", 180),
    subject: clamp(paper.subject || "General", 80),
    uid: user.uid,
    studentId: makeStudentCode(user.uid),
    studentName: clamp(user.displayName || user.email?.split("@")[0] || "Student", 120),
    answersJson: JSON.stringify(answers),
    answerImagesJson: JSON.stringify(answerImages || {}),
    status: "submitted",
    sectionScoresJson: JSON.stringify({ A: 0, B: 0, C: 0, D: 0 }),
    questionMarksJson: "{}",
    questionRemarksJson: "{}",
    revealedMcqAnswersJson: "{}",
    totalScore: 0,
    maxMarks: Number(paper.totalMarks) || 0,
    teacherNote: "",
    gradedBy: "",
    submittedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, "batchTestAttempts", attemptId), payload);
    return attemptId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
  return null;
}

// ---------- Teacher Grading ----------
export async function fetchAttemptsForTest(testId, batchId) {
  if (!testId || !batchId) return [];
  const path = "batchTestAttempts";
  try {
    const q = query(
      collection(db, path),
      where("batchId", "==", batchId),
      where("testId", "==", testId),
      limit(150)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => {
        const ta = a?.submittedAt?.toMillis ? a.submittedAt.toMillis() : 0;
        const tb = b?.submittedAt?.toMillis ? b.submittedAt.toMillis() : 0;
        return tb - ta;
      });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
  return [];
}

export async function gradeBatchTestAttempt(
  attemptId,
  {
    sectionScores,
    questionMarks,
    questionRemarks,
    revealedMcqAnswers,
    totalScore,
    maxMarks,
    teacherNote = "",
    gradedBy = "Teacher",
  }
) {
  const path = `batchTestAttempts/${attemptId}`;
  try {
    await updateDoc(doc(db, "batchTestAttempts", attemptId), {
      status: "graded",
      sectionScoresJson: JSON.stringify(sectionScores || {}),
      questionMarksJson: JSON.stringify(questionMarks || {}),
      questionRemarksJson: JSON.stringify(questionRemarks || {}),
      revealedMcqAnswersJson: JSON.stringify(revealedMcqAnswers || {}),
      totalScore: Math.max(0, Math.min(1000, Math.round((Number(totalScore) || 0) * 100) / 100)),
      maxMarks: Math.max(0, Math.min(1000, Math.round((Number(maxMarks) || 0) * 100) / 100)),
      teacherNote: clamp(teacherNote, 2000),
      gradedBy: clamp(gradedBy || "Teacher", 120),
      gradedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteBatchTestAttempt(attemptId) {
  const path = `batchTestAttempts/${attemptId}`;
  try {
    await deleteDoc(doc(db, "batchTestAttempts", attemptId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function formatShortDate(ts) {
  if (!ts) return "";
  const ms = ts?.toMillis ? ts.toMillis() : typeof ts === "number" ? ts : Date.parse(ts);
  if (!Number.isFinite(ms)) return "";
  return new Date(ms).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}
