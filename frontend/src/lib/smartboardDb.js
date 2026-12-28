import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { API } from "@/lib/api";

function clamp(str, max) {
  return String(str || "").trim().slice(0, max);
}

function makeDocId(prefix = "sb") {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rand}`;
}

function draftKey(docId, pageKey) {
  return `emx_sb_draft_v1:${docId}:${pageKey}`;
}

export function saveDraftLocal(docId, pageKey, objects) {
  try {
    const payload = {
      objects,
      savedAt: Date.now(),
    };
    localStorage.setItem(draftKey(docId, pageKey), JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function loadDraftLocal(docId, pageKey) {
  try {
    const raw = localStorage.getItem(draftKey(docId, pageKey));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.objects)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearDraftLocal(docId, pageKey) {
  try {
    localStorage.removeItem(draftKey(docId, pageKey));
  } catch {
    // Ignore
  }
}

async function getBearerHeaders(user, extra = {}) {
  if (!user || typeof user.getIdToken !== "function") {
    throw new Error("Please sign in first.");
  }
  const token = await user.getIdToken();
  return {
    Authorization: `Bearer ${token}`,
    ...extra,
  };
}

export async function uploadSmartboardPdf(user, file) {
  if (!file) throw new Error("No PDF file selected.");
  if (file.size > 25 * 1024 * 1024) {
    throw new Error("PDF must be 25 MB or smaller.");
  }
  const buf = await file.arrayBuffer();
  const headers = await getBearerHeaders(user, { "Content-Type": "application/pdf" });
  const resp = await fetch(`${API}/smartboard/pdfs/upload`, {
    method: "POST",
    headers,
    body: buf,
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data.detail || "Could not upload PDF.");
  }
  return data; // { fileId, size, mime }
}

export async function fetchSmartboardPdfBytes(user, docMeta) {
  if (!docMeta) return null;
  if (docMeta.sourceType === "blank") return null;

  const headers = await getBearerHeaders(user);
  if (docMeta.sourceType === "upload" && docMeta.serverFileId) {
    const resp = await fetch(
      `${API}/smartboard/pdfs/${encodeURIComponent(docMeta.serverFileId)}`,
      { headers }
    );
    if (!resp.ok) {
      const err = await resp.json().catch(() => ({}));
      throw new Error(err.detail || "Could not load uploaded PDF.");
    }
    return new Uint8Array(await resp.arrayBuffer());
  }

  if (docMeta.sourceType === "chapter_pdf" && docMeta.sourceUrl) {
    const resp = await fetch(
      `${API}/smartboard/proxy-pdf?url=${encodeURIComponent(docMeta.sourceUrl)}`,
      { headers }
    );
    if (!resp.ok) {
      const err = await resp.json().catch(() => ({}));
      throw new Error(err.detail || "Could not fetch chapter PDF directly.");
    }
    return new Uint8Array(await resp.arrayBuffer());
  }

  return null;
}

export async function deleteSmartboardPdfFile(user, fileId) {
  if (!fileId) return;
  try {
    const headers = await getBearerHeaders(user);
    await fetch(`${API_BASE}/smartboard/pdfs/${encodeURIComponent(fileId)}`, {
      method: "DELETE",
      headers,
    });
  } catch {
    // Best-effort cleanup
  }
}

export async function createSmartboardDoc(user, teacherProfile, payload) {
  const docId = makeDocId("sb");
  const pageOrder = Array.isArray(payload.pageOrder) && payload.pageOrder.length > 0
    ? payload.pageOrder
    : [{ key: "p_blank_1", kind: "blank", bg: "white" }];

  const data = {
    ownerUid: user.uid,
    ownerTeacherEmail: clamp((user.email || "").toLowerCase(), 200),
    ownerTeacherName: clamp(teacherProfile?.name || user.displayName || user.email || "Teacher", 120),
    title: clamp(payload.title || "Untitled Board", 180),
    sourceType: payload.sourceType || "blank",
    sourceUrl: clamp(payload.sourceUrl || "", 600),
    serverFileId: clamp(payload.serverFileId || "", 120),
    classId: clamp(payload.classId || "", 40),
    subjectId: clamp(payload.subjectId || "", 80),
    chapterId: clamp(payload.chapterId || "", 120),
    chapterName: clamp(payload.chapterName || "", 180),
    batchId: clamp(payload.batchId || "", 80),
    pageOrder: pageOrder.slice(0, 300),
    pageCount: Math.min(300, Math.max(1, pageOrder.length)),
    sharedWithStudents: Boolean(payload.sharedWithStudents),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  await setDoc(doc(db, "smartboardDocs", docId), data);
  return { id: docId, ...data };
}

export async function updateSmartboardDoc(docId, patch) {
  const allowed = {};
  if ("title" in patch) allowed.title = clamp(patch.title, 180);
  if ("sourceUrl" in patch) allowed.sourceUrl = clamp(patch.sourceUrl, 600);
  if ("serverFileId" in patch) allowed.serverFileId = clamp(patch.serverFileId, 120);
  if ("classId" in patch) allowed.classId = clamp(patch.classId, 40);
  if ("subjectId" in patch) allowed.subjectId = clamp(patch.subjectId, 80);
  if ("chapterId" in patch) allowed.chapterId = clamp(patch.chapterId, 120);
  if ("chapterName" in patch) allowed.chapterName = clamp(patch.chapterName, 180);
  if ("batchId" in patch) allowed.batchId = clamp(patch.batchId, 80);
  if ("pageOrder" in patch && Array.isArray(patch.pageOrder)) {
    allowed.pageOrder = patch.pageOrder.slice(0, 300);
    allowed.pageCount = Math.min(300, Math.max(1, allowed.pageOrder.length));
  }
  if ("pageCount" in patch && !("pageOrder" in patch)) {
    allowed.pageCount = Math.min(300, Math.max(1, Number(patch.pageCount) || 1));
  }
  if ("sharedWithStudents" in patch) {
    allowed.sharedWithStudents = Boolean(patch.sharedWithStudents);
  }
  allowed.updatedAt = serverTimestamp();
  await updateDoc(doc(db, "smartboardDocs", docId), allowed);
}

export async function deleteSmartboardDoc(user, docMeta) {
  if (!docMeta?.id) return;
  try {
    const pagesSnap = await getDocs(collection(db, "smartboardDocs", docMeta.id, "pages"));
    await Promise.allSettled(pagesSnap.docs.map((d) => deleteDoc(d.ref)));
  } catch {
    // Continue deleting parent doc
  }
  await deleteDoc(doc(db, "smartboardDocs", docMeta.id));
  if (docMeta.serverFileId) {
    await deleteSmartboardPdfFile(user, docMeta.serverFileId);
  }
}

export async function fetchSmartboardDoc(docId) {
  if (!docId) return null;
  const snap = await getDoc(doc(db, "smartboardDocs", docId));
  if (!snap.exists()) return null;
  return { id: snap.id, ...snap.data() };
}

function sortByUpdatedDesc(rows) {
  return rows.sort((a, b) => {
    const ta = a.updatedAt && typeof a.updatedAt.toMillis === "function" ? a.updatedAt.toMillis() : 0;
    const tb = b.updatedAt && typeof b.updatedAt.toMillis === "function" ? b.updatedAt.toMillis() : 0;
    return tb - ta;
  });
}

export async function fetchMySmartboardDocs(user, isAdmin = false) {
  if (!user?.uid) return [];
  const col = collection(db, "smartboardDocs");
  const q = isAdmin ? col : query(col, where("ownerUid", "==", user.uid));
  const snap = await getDocs(q);
  return sortByUpdatedDesc(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
}

export async function fetchSharedSmartboardDocsForChapter(chapterId) {
  if (!chapterId) return [];
  const q = query(
    collection(db, "smartboardDocs"),
    where("chapterId", "==", chapterId),
    where("sharedWithStudents", "==", true)
  );
  const snap = await getDocs(q);
  return sortByUpdatedDesc(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
}

export async function fetchSharedSmartboardDocsForBatch(batchId) {
  if (!batchId) return [];
  const q = query(
    collection(db, "smartboardDocs"),
    where("batchId", "==", batchId),
    where("sharedWithStudents", "==", true)
  );
  const snap = await getDocs(q);
  return sortByUpdatedDesc(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
}

export async function fetchSmartboardPage(docId, pageKey) {
  const ref = doc(db, "smartboardDocs", docId, "pages", pageKey);
  const snap = await getDoc(ref);
  if (!snap.exists()) return { objects: [], version: 0, updatedAtMs: 0 };
  const data = snap.data();
  let objects = [];
  try {
    const parsed = JSON.parse(data.objectsJson || "[]");
    objects = Array.isArray(parsed) ? parsed : [];
  } catch {
    objects = [];
  }
  const updatedAtMs = data.updatedAt && typeof data.updatedAt.toMillis === "function"
    ? data.updatedAt.toMillis()
    : 0;
  return { objects, version: Number(data.version || 0), updatedAtMs };
}

export async function fetchAllSmartboardPages(docId) {
  const snap = await getDocs(collection(db, "smartboardDocs", docId, "pages"));
  const out = {};
  for (const d of snap.docs) {
    const data = d.data();
    try {
      const parsed = JSON.parse(data.objectsJson || "[]");
      out[d.id] = Array.isArray(parsed) ? parsed : [];
    } catch {
      out[d.id] = [];
    }
  }
  return out;
}

export async function saveSmartboardPage(docId, pageKey, objects, prevVersion = 0) {
  const safeObjects = Array.isArray(objects) ? objects : [];
  const objectsJson = JSON.stringify(safeObjects);
  if (objectsJson.length > 690000) {
    throw new Error("This page has too many drawings. Please insert a new blank page to continue.");
  }
  const nextVersion = Math.min(1000000, Math.max(1, Number(prevVersion || 0) + 1));
  await setDoc(doc(db, "smartboardDocs", docId, "pages", pageKey), {
    pageKey,
    objectsJson,
    version: nextVersion,
    updatedAt: serverTimestamp(),
  });
  return nextVersion;
}

export function buildPdfPageOrder(pageCount) {
  const count = Math.min(250, Math.max(1, Number(pageCount) || 1));
  const out = [];
  for (let i = 1; i <= count; i++) {
    out.push({ key: `p_pdf_${i}`, kind: "pdf", pdfPage: i, bg: "white" });
  }
  return out;
}

export function makeBlankPageDescriptor(bg = "white") {
  const suffix = Math.random().toString(36).slice(2, 8);
  return {
    key: `p_blk_${Date.now()}_${suffix}`,
    kind: "blank",
    bg: ["white", "ruled", "grid", "chalkboard"].includes(bg) ? bg : "white",
  };
}
