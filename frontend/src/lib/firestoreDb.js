import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import { signOut } from "firebase/auth";
import { auth, db } from "@/lib/firebase";
import { clearActiveRole } from "@/lib/roleMode";

export const OperationType = {
  CREATE: "create",
  UPDATE: "update",
  DELETE: "delete",
  LIST: "list",
  GET: "get",
  WRITE: "write",
};

export function handleFirestoreError(error, operationType, path) {
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error("Firestore Error: ", JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

const ADMIN_EMAILS = new Set(["ayu243sh@gmail.com"]);

export function teacherKey(email) {
  return String(email || "").trim().toLowerCase().replace(/[^a-z0-9]/g, "_");
}

export function makeStudentId(uid) {
  const s = String(uid || "guest");
  let hash = 2166136261;
  for (let i = 0; i < s.length; i++) {
    hash ^= s.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const num = (Math.abs(hash) % 90000) + 10000;
  const yr = new Date().getFullYear();
  return `EMX-${yr}-${num}`;
}

export function isVerifiedAdminEmail(user) {
  if (!user || !user.email || !user.emailVerified) return false;
  return ADMIN_EMAILS.has(String(user.email).trim().toLowerCase());
}

export async function checkIsAdmin(user) {
  if (!user) return false;
  if (isVerifiedAdminEmail(user)) return true;
  const path = `admins/${user.uid}`;
  try {
    const snap = await getDoc(doc(db, "admins", user.uid));
    return snap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
  return false;
}

export async function getMyTeacherProfile(user) {
  if (!user?.email || !user.emailVerified) return null;
  const key = teacherKey(user.email);
  if (!key) return null;
  const path = `teachers/${key}`;
  try {
    const snap = await getDoc(doc(db, "teachers", key));
    if (!snap.exists()) return null;
    const data = snap.data();
    if (!data.active || String(data.email || "").toLowerCase() !== String(user.email).toLowerCase()) {
      return null;
    }
    return { id: snap.id, ...data };
  } catch {
    return null;
  }
}

function clamp(str, max) {
  return String(str || "").trim().slice(0, max);
}

function safeUrl(url, max = 500) {
  const s = clamp(url, max);
  if (!s) return "";
  if (/^https?:\/\//i.test(s)) return s;
  return "";
}

function makeId(prefix = "id") {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rand}`;
}

export function detectDeviceLabel() {
  try {
    const ua = navigator.userAgent || "";
    const isMobile = /Android|iPhone|iPad|iPod/i.test(ua);
    const os = /Android/i.test(ua)
      ? "Android"
      : /iPhone|iPad|iPod/i.test(ua)
      ? "iOS"
      : /Windows/i.test(ua)
      ? "Windows"
      : /Mac/i.test(ua)
      ? "Mac"
      : "Linux";
    const browser = /Edg/i.test(ua)
      ? "Edge"
      : /Chrome/i.test(ua)
      ? "Chrome"
      : /Safari/i.test(ua)
      ? "Safari"
      : /Firefox/i.test(ua)
      ? "Firefox"
      : "Browser";
    return clamp(`${isMobile ? "Mobile" : "Desktop"} · ${os} · ${browser}`, 120);
  } catch {
    return "Web Browser";
  }
}

function getProviderId(user) {
  const p = user?.providerData?.[0]?.providerId || "password";
  return clamp(p, 50);
}

function getDisplayName(user) {
  if (user?.displayName) return clamp(user.displayName, 120);
  const email = String(user?.email || "");
  if (email.includes("@")) return clamp(email.split("@")[0], 120);
  return "Student";
}

function sortByCreatedDesc(rows) {
  return rows.sort((a, b) => {
    const ta = a.createdAt && typeof a.createdAt.toMillis === "function" ? a.createdAt.toMillis() : 0;
    const tb = b.createdAt && typeof b.createdAt.toMillis === "function" ? b.createdAt.toMillis() : 0;
    return tb - ta;
  });
}

// ---------- Student Profile & Auth Tracking ----------
export async function fetchMyStudentProfile(uid) {
  if (!uid) return null;
  const path = `students/${uid}`;
  try {
    const snap = await getDoc(doc(db, "students", uid));
    if (!snap.exists()) return null;
    return { id: snap.id, ...snap.data() };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
  return null;
}

export async function recordLoginEvent(user, forceEvent = null) {
  if (!user?.uid) return;
  const studentPath = `students/${user.uid}`;
  const eventId = makeId("auth");
  const eventPath = `authEvents/${eventId}`;
  const name = getDisplayName(user);
  const email = clamp(user.email || "", 200);
  const photoUrl = clamp(user.photoURL || "", 500);
  const provider = getProviderId(user);
  const device = detectDeviceLabel();
  const studentId = makeStudentId(user.uid);

  let eventType = forceEvent || "login";
  try {
    const ref = doc(db, "students", user.uid);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      eventType = "signup";
      await setDoc(ref, {
        uid: user.uid,
        studentId,
        name,
        email,
        photoUrl,
        provider,
        status: "online",
        loginCount: 1,
        createdAt: serverTimestamp(),
        lastLoginAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const existing = snap.data();
      const patch = {
        name,
        email,
        photoUrl,
        provider,
        status: "online",
        loginCount: increment(1),
        lastLoginAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (!existing.studentId) patch.studentId = studentId;
      await updateDoc(ref, patch);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, studentPath);
  }

  try {
    await setDoc(doc(db, "authEvents", eventId), {
      uid: user.uid,
      name,
      email,
      event: eventType,
      device,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, eventPath);
  }
}

export async function recordLogoutEvent(user) {
  if (!user?.uid) return;
  const eventId = makeId("auth");
  try {
    const ref = doc(db, "students", user.uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        status: "offline",
        lastLogoutAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    console.warn("Could not record offline status on logout:", error);
  }

  try {
    await setDoc(doc(db, "authEvents", eventId), {
      uid: user.uid,
      name: getDisplayName(user),
      email: clamp(user.email || "", 200),
      event: "logout",
      device: detectDeviceLabel(),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    console.warn("Could not record logout event:", error);
  }
}

export async function signOutAndTrack(user) {
  const uid = user?.uid || auth.currentUser?.uid || null;
  try {
    if (user || auth.currentUser) {
      await recordLogoutEvent(user || auth.currentUser);
    }
  } finally {
    clearActiveRole(uid);
    await signOut(auth);
  }
}

export async function updateStudentProfile(uid, { name, classLevel, stream, school, phone, parentPhone }) {
  const path = `students/${uid}`;
  try {
    await updateDoc(doc(db, "students", uid), {
      name: clamp(name, 120),
      classLevel: clamp(classLevel, 20),
      stream: clamp(stream, 40),
      school: clamp(school, 120),
      phone: clamp(phone, 30),
      parentPhone: clamp(parentPhone, 30),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ---------- Enrollments & Roster Sync ----------
export async function createEnrollmentRecord(user, data) {
  if (!user?.uid) return null;
  const id = makeId("enr");
  const path = `enrollments/${id}`;
  try {
    await setDoc(doc(db, "enrollments", id), {
      uid: user.uid,
      studentId: makeStudentId(user.uid),
      studentName: clamp(data.studentName || getDisplayName(user), 120) || "Student",
      email: clamp(data.email || user.email || "", 200),
      phone: clamp(data.phone || "", 30),
      batchId: clamp(data.batchId, 80),
      batchName: clamp(data.batchName, 120),
      classLevel: clamp(data.classLevel || "", 20),
      optionLabel: clamp(data.optionLabel || "", 80),
      status: "pending",
      utr: clamp(data.utr || "", 80),
      activationCode: "",
      adminNote: "",
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
  return null;
}

export async function fetchMyEnrollments(uid) {
  const path = "enrollments";
  try {
    const q = query(collection(db, path), where("uid", "==", uid), limit(30));
    const snap = await getDocs(q);
    return sortByCreatedDesc(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
  return [];
}

export async function syncBatchRosterFromEnrollment(row, active, studentProfile = null) {
  if (!row?.uid || !row?.batchId) return;
  const rosterId = `${row.uid}_${row.batchId}`;
  const path = `batchRosters/${rosterId}`;
  try {
    let profile = studentProfile;
    if (!profile) {
      try {
        const sSnap = await getDoc(doc(db, "students", row.uid));
        if (sSnap.exists()) profile = sSnap.data();
      } catch {
        profile = null;
      }
    }
    const ref = doc(db, "batchRosters", rosterId);
    const snap = await getDoc(ref);
    const studentId = clamp(row.studentId || profile?.studentId || makeStudentId(row.uid), 32);
    const email = clamp(row.email || profile?.email || "", 200);
    const phone = clamp(row.phone || profile?.phone || "", 30);
    const parentPhone = clamp(profile?.parentPhone || "", 30);
    const school = clamp(profile?.school || "", 120);

    if (!snap.exists()) {
      await setDoc(ref, {
        uid: row.uid,
        studentId,
        studentName: clamp(row.studentName || profile?.name || "Student", 120),
        batchId: clamp(row.batchId, 80),
        batchName: clamp(row.batchName || row.batchId, 120),
        classLevel: clamp(row.classLevel || profile?.classLevel || "", 20),
        optionLabel: clamp(row.optionLabel || "", 80),
        email,
        phone,
        parentPhone,
        school,
        active: Boolean(active),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        studentId,
        studentName: clamp(row.studentName || profile?.name || "Student", 120),
        batchName: clamp(row.batchName || row.batchId, 120),
        classLevel: clamp(row.classLevel || profile?.classLevel || "", 20),
        optionLabel: clamp(row.optionLabel || "", 80),
        email,
        phone,
        parentPhone,
        school,
        active: Boolean(active),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncAllBatchRosterContacts() {
  const [enrSnap, stuSnap, rosSnap] = await Promise.all([
    getDocs(query(collection(db, "enrollments"), limit(300))),
    getDocs(query(collection(db, "students"), limit(300))),
    getDocs(query(collection(db, "batchRosters"), limit(300))),
  ]);
  const stuMap = new Map();
  stuSnap.docs.forEach((d) => stuMap.set(d.id, d.data()));
  const enrMap = new Map();
  enrSnap.docs.forEach((d) => {
    const r = d.data();
    if (r?.uid && r?.batchId) enrMap.set(`${r.uid}_${r.batchId}`, r);
  });

  let updated = 0;
  for (const d of rosSnap.docs) {
    const r = d.data();
    const key = d.id;
    const stu = stuMap.get(r.uid) || {};
    const enr = enrMap.get(key) || {};
    const patch = {
      studentId: clamp(r.studentId || stu.studentId || enr.studentId || makeStudentId(r.uid), 32),
      studentName: clamp(r.studentName || stu.name || enr.studentName || "Student", 120),
      batchName: clamp(r.batchName || enr.batchName || r.batchId, 120),
      classLevel: clamp(r.classLevel || stu.classLevel || enr.classLevel || "", 20),
      optionLabel: clamp(r.optionLabel || enr.optionLabel || "", 80),
      email: clamp(enr.email || stu.email || r.email || "", 200),
      phone: clamp(enr.phone || stu.phone || r.phone || "", 30),
      parentPhone: clamp(stu.parentPhone || r.parentPhone || "", 30),
      school: clamp(stu.school || r.school || "", 120),
      active: r.active !== false,
      updatedAt: serverTimestamp(),
    };
    await updateDoc(doc(db, "batchRosters", d.id), patch);
    updated++;
  }
  // Ensure accepted enrollments have a roster entry even if created earlier
  for (const d of enrSnap.docs) {
    const r = d.data();
    if (r.status === "accepted" && r.uid && r.batchId) {
      const rid = `${r.uid}_${r.batchId}`;
      const already = rosSnap.docs.some((x) => x.id === rid);
      if (!already) {
        await syncBatchRosterFromEnrollment(r, true, stuMap.get(r.uid) || null);
        updated++;
      }
    }
  }
  return updated;
}

export async function fetchTeacherCockpitData(batchIds = []) {
  const uniqueIds = [...new Set((batchIds || []).filter(Boolean))].slice(0, 15);
  if (uniqueIds.length === 0) return { classes: [], openDoubts: [], rosters: [] };

  const [clsRes, dbtRes, rosRes] = await Promise.all([
    Promise.allSettled(uniqueIds.map((bid) => fetchBatchClasses(bid))),
    Promise.allSettled(uniqueIds.map((bid) => fetchBatchDoubts(bid))),
    Promise.allSettled(uniqueIds.map((bid) => fetchBatchRoster(bid))),
  ]);

  const classes = clsRes
    .filter((r) => r.status === "fulfilled")
    .flatMap((r) => r.value || []);
  const allDoubts = dbtRes
    .filter((r) => r.status === "fulfilled")
    .flatMap((r) => r.value || []);
  const rosters = rosRes
    .filter((r) => r.status === "fulfilled")
    .flatMap((r) => r.value || []);

  const openDoubts = sortByCreatedDesc(allDoubts.filter((d) => d.status === "open"));
  return { classes, openDoubts, rosters };
}

export async function fetchBatchRoster(batchId) {
  const path = "batchRosters";
  try {
    const q = query(collection(db, path), where("batchId", "==", batchId), limit(200));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .filter((r) => r.active !== false)
      .sort((a, b) => String(a.studentName || "").localeCompare(String(b.studentName || "")));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
  return [];
}

// ---------- Doubts ----------
export async function createDoubtRecord(user, { batchId, subject, chapterId, chapterName, question }) {
  if (!user?.uid) return null;
  const id = makeId("dbt");
  const path = `doubts/${id}`;
  try {
    await setDoc(doc(db, "doubts", id), {
      uid: user.uid,
      studentId: makeStudentId(user.uid),
      studentName: getDisplayName(user),
      email: clamp(user.email || "", 200),
      batchId: clamp(batchId || "", 80),
      subject: clamp(subject || "", 80),
      chapterId: clamp(chapterId || "", 120),
      chapterName: clamp(chapterName || "", 160),
      question: clamp(question, 1000),
      answer: "",
      answeredBy: "",
      status: "open",
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
  return null;
}

export async function fetchMyDoubts(uid) {
  const path = "doubts";
  try {
    const q = query(collection(db, path), where("uid", "==", uid), limit(50));
    const snap = await getDocs(q);
    return sortByCreatedDesc(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
  return [];
}

export async function fetchBatchDoubts(batchId) {
  const path = "doubts";
  try {
    const q = query(collection(db, path), where("batchId", "==", batchId), limit(100));
    const snap = await getDocs(q);
    return sortByCreatedDesc(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
  return [];
}

export async function answerDoubtRecord(id, { answer, answeredBy }) {
  const path = `doubts/${id}`;
  try {
    await updateDoc(doc(db, "doubts", id), {
      answer: clamp(answer, 2000),
      answeredBy: clamp(answeredBy || "Teacher", 120),
      status: "answered",
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteDoubtRecord(id) {
  const path = `doubts/${id}`;
  try {
    await deleteDoc(doc(db, "doubts", id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------- Per-Batch Workspace (Classes, Announcements, Materials) ----------
export async function fetchBatchClasses(batchId) {
  const path = `batches/${batchId}/classes`;
  try {
    const q = query(collection(db, "batches", batchId, "classes"), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => String(a.scheduledAt || "").localeCompare(String(b.scheduledAt || "")));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
  return [];
}

export async function createBatchClass(batchId, user, payload) {
  const id = makeId("cls");
  const path = `batches/${batchId}/classes/${id}`;
  try {
    await setDoc(doc(db, "batches", batchId, "classes", id), {
      batchId: clamp(batchId, 80),
      subject: clamp(payload.subject, 80),
      title: clamp(payload.title, 160),
      description: clamp(payload.description || "", 500),
      youtubeUrl: safeUrl(payload.youtubeUrl || "", 300),
      scheduledAt: clamp(payload.scheduledAt, 40),
      status: ["scheduled", "live", "completed", "cancelled"].includes(payload.status)
        ? payload.status
        : "scheduled",
      teacherEmail: clamp(user?.email || "", 200),
      teacherName: clamp(getDisplayName(user), 120),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
  return null;
}

export async function updateBatchClass(batchId, classId, payload) {
  const path = `batches/${batchId}/classes/${classId}`;
  try {
    await updateDoc(doc(db, "batches", batchId, "classes", classId), {
      subject: clamp(payload.subject, 80),
      title: clamp(payload.title, 160),
      description: clamp(payload.description || "", 500),
      youtubeUrl: safeUrl(payload.youtubeUrl || "", 300),
      scheduledAt: clamp(payload.scheduledAt, 40),
      status: ["scheduled", "live", "completed", "cancelled"].includes(payload.status)
        ? payload.status
        : "scheduled",
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteBatchClass(batchId, classId) {
  const path = `batches/${batchId}/classes/${classId}`;
  try {
    await deleteDoc(doc(db, "batches", batchId, "classes", classId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchBatchAnnouncements(batchId) {
  const path = `batches/${batchId}/announcements`;
  try {
    const q = query(collection(db, "batches", batchId, "announcements"), limit(60));
    const snap = await getDocs(q);
    return sortByCreatedDesc(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
  return [];
}

export async function createBatchAnnouncement(batchId, user, { title, message }) {
  const id = makeId("ann");
  const path = `batches/${batchId}/announcements/${id}`;
  try {
    await setDoc(doc(db, "batches", batchId, "announcements", id), {
      batchId: clamp(batchId, 80),
      title: clamp(title, 160),
      message: clamp(message, 1000),
      teacherEmail: clamp(user?.email || "", 200),
      teacherName: clamp(getDisplayName(user), 120),
      createdAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
  return null;
}

export async function deleteBatchAnnouncement(batchId, annId) {
  const path = `batches/${batchId}/announcements/${annId}`;
  try {
    await deleteDoc(doc(db, "batches", batchId, "announcements", annId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchBatchMaterials(batchId) {
  const path = `batches/${batchId}/materials`;
  try {
    const q = query(collection(db, "batches", batchId, "materials"), limit(100));
    const snap = await getDocs(q);
    return sortByCreatedDesc(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
  return [];
}

export async function createBatchMaterial(batchId, user, { subject, kind, title, url, dueDate }) {
  const cleanUrl = safeUrl(url, 500);
  if (!cleanUrl) throw new Error("Please enter a valid https:// link.");
  const id = makeId("mat");
  const path = `batches/${batchId}/materials/${id}`;
  try {
    await setDoc(doc(db, "batches", batchId, "materials", id), {
      batchId: clamp(batchId, 80),
      subject: clamp(subject, 80),
      kind: kind === "homework" ? "homework" : "notes",
      title: clamp(title, 160),
      url: cleanUrl,
      dueDate: clamp(dueDate || "", 40),
      teacherEmail: clamp(user?.email || "", 200),
      teacherName: clamp(getDisplayName(user), 120),
      createdAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
  return null;
}

export async function deleteBatchMaterial(batchId, matId) {
  const path = `batches/${batchId}/materials/${matId}`;
  try {
    await deleteDoc(doc(db, "batches", batchId, "materials", matId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------- Admin Queries ----------
export async function fetchAllStudents(maxCount = 150) {
  const path = "students";
  try {
    const q = query(collection(db, path), orderBy("lastLoginAt", "desc"), limit(maxCount));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
  return [];
}

export async function fetchAuthEvents(maxCount = 150) {
  const path = "authEvents";
  try {
    const q = query(collection(db, path), orderBy("createdAt", "desc"), limit(maxCount));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
  return [];
}

export async function fetchAllEnrollments(maxCount = 150) {
  const path = "enrollments";
  try {
    const q = query(collection(db, path), orderBy("createdAt", "desc"), limit(maxCount));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
  return [];
}

export async function generateActivationCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < 8; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

export async function updateEnrollmentDecision(row, { status, activationCode, adminNote }) {
  const id = typeof row === "string" ? row : row.id;
  const path = `enrollments/${id}`;
  try {
    await updateDoc(doc(db, "enrollments", id), {
      status,
      activationCode: clamp(activationCode || "", 20),
      adminNote: clamp(adminNote || "", 300),
      updatedAt: serverTimestamp(),
    });
    if (typeof row === "object" && row?.uid && row?.batchId) {
      await syncBatchRosterFromEnrollment(row, status === "accepted");
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchAllDoubts(maxCount = 150) {
  const path = "doubts";
  try {
    const q = query(collection(db, path), orderBy("createdAt", "desc"), limit(maxCount));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
  return [];
}

export async function fetchAllTeachers() {
  const path = "teachers";
  try {
    const q = query(collection(db, path), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
  return [];
}

export async function upsertTeacher({ email, name, batchIds, subjects, active = true }) {
  const cleanEmail = clamp(email, 200).toLowerCase();
  const key = teacherKey(cleanEmail);
  if (!key) throw new Error("Please enter a valid Gmail address.");
  const cleanBatches = (batchIds || []).filter(Boolean).slice(0, 20);
  const cleanSubjects = (subjects || []).map((s) => clamp(s, 80)).filter(Boolean).slice(0, 20);
  if (cleanBatches.length === 0) throw new Error("Select at least one batch.");
  if (cleanSubjects.length === 0) throw new Error("Add at least one subject.");
  const path = `teachers/${key}`;
  try {
    const ref = doc(db, "teachers", key);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        email: cleanEmail,
        name: clamp(name || cleanEmail.split("@")[0], 120),
        batchIds: cleanBatches,
        subjects: cleanSubjects,
        active: Boolean(active),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        name: clamp(name || snap.data().name, 120),
        batchIds: cleanBatches,
        subjects: cleanSubjects,
        active: Boolean(active),
        updatedAt: serverTimestamp(),
      });
    }
    return key;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
  return null;
}

export async function setTeacherActive(teacherId, active) {
  const path = `teachers/${teacherId}`;
  try {
    await updateDoc(doc(db, "teachers", teacherId), {
      active: Boolean(active),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteTeacher(teacherId) {
  const path = `teachers/${teacherId}`;
  try {
    await deleteDoc(doc(db, "teachers", teacherId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteStudentAccountData(uid) {
  for (const col of ["authEvents", "enrollments", "doubts", "batchRosters"]) {
    try {
      const q = query(collection(db, col), where("uid", "==", uid), limit(100));
      const snap = await getDocs(q);
      await Promise.all(snap.docs.map((d) => deleteDoc(doc(db, col, d.id))));
    } catch (error) {
      console.warn(`Cleanup skipped for ${col}:`, error);
    }
  }
  try {
    await deleteDoc(doc(db, "students", uid));
  } catch (error) {
    console.warn("Cleanup skipped for students:", error);
  }
}

export function fmtTs(ts) {
  if (!ts) return "—";
  try {
    const d = typeof ts.toDate === "function" ? ts.toDate() : new Date(ts);
    return d.toLocaleString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "—";
  }
}

export function fmtScheduled(iso) {
  if (!iso) return "—";
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString("en-IN", {
      weekday: "short",
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}
