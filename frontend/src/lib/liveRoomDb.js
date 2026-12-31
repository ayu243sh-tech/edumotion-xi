import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { OperationType, handleFirestoreError } from "@/lib/firestoreDb";

function cleanStr(val, maxLen) {
  return String(val || "").trim().slice(0, maxLen);
}

export function extractYoutubeId(url) {
  if (!url || typeof url !== "string") return null;
  const trimmed = url.trim();
  const match = trimmed.match(
    /(?:v=|youtu\.be\/|shorts\/|live\/|embed\/)([A-Za-z0-9_-]{11})/
  );
  return match ? match[1] : null;
}

export function isSafeHttpUrl(url) {
  return typeof url === "string" && /^https?:\/\//i.test(url.trim());
}

export function detectVideoProvider(url) {
  if (!url || !isSafeHttpUrl(url)) return "none";
  if (extractYoutubeId(url)) return "youtube";
  const lower = url.toLowerCase();
  if (lower.includes("meet.google.com")) return "meet";
  if (lower.includes("zoom.us")) return "zoom";
  if (lower.includes("meet.jit.si") || lower.includes("8x8.vc")) return "jitsi";
  if (lower.includes("teams.microsoft.com")) return "teams";
  return "link";
}

export function buildJitsiRoomUrl(batchId, classId) {
  const host = (process.env.REACT_APP_JITSI_DOMAIN || "meet.jit.si")
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/\/+$/, "");
  const cleanPart = (s) =>
    String(s || "")
      .replace(/[^a-zA-Z0-9]/g, "")
      .slice(0, 28);
  const room = `EduMotionXI-${cleanPart(batchId)}-${cleanPart(classId)}`;
  return `https://${host}/${room}`;
}

export function getJitsiEmbedSrc(url, displayName = "Student") {
  if (!url || !isSafeHttpUrl(url)) return "";
  try {
    const parsed = new URL(url);
    const roomPath = parsed.pathname.replace(/^\/+/, "").split("/")[0];
    if (!roomPath) return "";
    const hashParams = [
      "config.prejoinPageEnabled=false",
      "config.startWithAudioMuted=true",
      "config.startWithVideoMuted=true",
      "config.disableDeepLinking=true",
      `userInfo.displayName=${encodeURIComponent(JSON.stringify(String(displayName || "Student").slice(0, 60)))}`,
    ].join("&");
    return `${parsed.origin}/${roomPath}#${hashParams}`;
  } catch {
    return "";
  }
}

export function fmtTimeOnly(ts) {
  if (!ts) return "";
  try {
    const d = ts?.toDate ? ts.toDate() : new Date(ts);
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

export async function fetchBatchClassById(batchId, classId) {
  if (!batchId || !classId) return null;
  const path = `batches/${batchId}/classes/${classId}`;
  try {
    const snap = await getDoc(doc(db, "batches", batchId, "classes", classId));
    if (!snap.exists()) return null;
    return { id: snap.id, ...snap.data() };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
    return null;
  }
}

export function subscribeBatchClass(batchId, classId, onData, onError) {
  if (!batchId || !classId) return () => {};
  const path = `batches/${batchId}/classes/${classId}`;
  return onSnapshot(
    doc(db, "batches", batchId, "classes", classId),
    (snap) => {
      onData(snap.exists() ? { id: snap.id, ...snap.data() } : null);
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
      if (onError) onError(error);
    }
  );
}

// ---------- Live Chat ----------
export function subscribeLiveChat(batchId, classId, onData, onError) {
  if (!batchId || !classId) return () => {};
  const path = `batches/${batchId}/classes/${classId}/chat`;
  const q = query(
    collection(db, "batches", batchId, "classes", classId, "chat"),
    orderBy("createdAt", "desc"),
    limit(150)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .reverse();
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
      if (onError) onError(error);
    }
  );
}

export async function sendLiveChatMessage(
  batchId,
  classId,
  user,
  { text, senderRole = "student", senderName }
) {
  if (!user?.uid) throw new Error("Please sign in first.");
  const cleanedText = cleanStr(text, 600);
  if (!cleanedText) return;
  const path = `batches/${batchId}/classes/${classId}/chat`;
  try {
    await addDoc(
      collection(db, "batches", batchId, "classes", classId, "chat"),
      {
        batchId: cleanStr(batchId, 80),
        classId: cleanStr(classId, 80),
        senderUid: user.uid,
        senderName: cleanStr(
          senderName || user.displayName || user.email?.split("@")[0] || "Student",
          120
        ),
        senderRole,
        text: cleanedText,
        createdAt: serverTimestamp(),
      }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
    throw error;
  }
}

export async function deleteLiveChatMessage(batchId, classId, msgId) {
  const path = `batches/${batchId}/classes/${classId}/chat/${msgId}`;
  try {
    await deleteDoc(doc(db, "batches", batchId, "classes", classId, "chat", msgId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
    throw error;
  }
}

// ---------- Raise Hand Queue ----------
export function subscribeRaisedHands(batchId, classId, onData, onError) {
  if (!batchId || !classId) return () => {};
  const path = `batches/${batchId}/classes/${classId}/hands`;
  const q = query(
    collection(db, "batches", batchId, "classes", classId, "hands"),
    limit(200)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .filter((h) => h.status === "raised")
        .sort((a, b) => {
          const ta = a?.updatedAt?.toMillis ? a.updatedAt.toMillis() : 0;
          const tb = b?.updatedAt?.toMillis ? b.updatedAt.toMillis() : 0;
          return ta - tb;
        });
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
      if (onError) onError(error);
    }
  );
}

export async function setMyHandRaised(batchId, classId, user, raised, studentName) {
  if (!user?.uid) return;
  const ref = doc(db, "batches", batchId, "classes", classId, "hands", user.uid);
  const path = `batches/${batchId}/classes/${classId}/hands/${user.uid}`;
  try {
    const existing = await getDoc(ref);
    const name = cleanStr(
      studentName || user.displayName || user.email?.split("@")[0] || "Student",
      120
    );
    if (!existing.exists()) {
      if (!raised) return;
      await setDoc(ref, {
        batchId: cleanStr(batchId, 80),
        classId: cleanStr(classId, 80),
        uid: user.uid,
        studentName: name,
        status: "raised",
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        studentName: name,
        status: raised ? "raised" : "lowered",
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(
      error,
      raised ? OperationType.CREATE : OperationType.UPDATE,
      path
    );
    throw error;
  }
}

export async function lowerStudentHand(batchId, classId, uid) {
  const ref = doc(db, "batches", batchId, "classes", classId, "hands", uid);
  const path = `batches/${batchId}/classes/${classId}/hands/${uid}`;
  try {
    await updateDoc(ref, {
      status: "lowered",
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
    throw error;
  }
}

export async function clearAllRaisedHands(batchId, classId, raisedItems = []) {
  if (!raisedItems.length) return;
  try {
    const batch = writeBatch(db);
    for (const h of raisedItems) {
      batch.update(
        doc(db, "batches", batchId, "classes", classId, "hands", h.uid || h.id),
        { status: "lowered", updatedAt: serverTimestamp() }
      );
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `batches/${batchId}/classes/${classId}/hands`
    );
    throw error;
  }
}

// ---------- Attendance ----------
export async function recordLiveAttendance(batchId, classId, user, studentName) {
  if (!user?.uid || !batchId || !classId) return;
  const ref = doc(db, "batches", batchId, "classes", classId, "attendance", user.uid);
  const path = `batches/${batchId}/classes/${classId}/attendance/${user.uid}`;
  const name = cleanStr(
    studentName || user.displayName || user.email?.split("@")[0] || "Student",
    120
  );
  try {
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        batchId: cleanStr(batchId, 80),
        classId: cleanStr(classId, 80),
        uid: user.uid,
        studentName: name,
        joinedAt: serverTimestamp(),
        lastSeenAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        studentName: name,
        lastSeenAt: serverTimestamp(),
      });
    }
  } catch (error) {
    // Non-fatal so attendance issues never kick a student out of class
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchClassAttendance(batchId, classId) {
  if (!batchId || !classId) return [];
  const path = `batches/${batchId}/classes/${classId}/attendance`;
  try {
    const q = query(
      collection(db, "batches", batchId, "classes", classId, "attendance"),
      limit(300)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => {
        const ta = a?.joinedAt?.toMillis ? a.joinedAt.toMillis() : 0;
        const tb = b?.joinedAt?.toMillis ? b.joinedAt.toMillis() : 0;
        return ta - tb;
      });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
    return [];
  }
}

export function downloadAttendanceCsv(classTitle, rows = []) {
  const esc = (v) => `"${String(v ?? "").replaceAll('"', '""')}"`;
  const lines = [
    ["Student Name", "Joined At", "Last Seen"].map(esc).join(","),
    ...rows.map((r) => {
      const j = r?.joinedAt?.toDate ? r.joinedAt.toDate().toLocaleString("en-IN") : "";
      const l = r?.lastSeenAt?.toDate ? r.lastSeenAt.toDate().toLocaleString("en-IN") : "";
      return [r.studentName, j, l].map(esc).join(",");
    }),
  ];
  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  const safeName = String(classTitle || "live-class")
    .replace(/[^a-z0-9]+/gi, "_")
    .slice(0, 48);
  a.download = `attendance_${safeName}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
