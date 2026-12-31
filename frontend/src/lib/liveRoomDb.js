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

export function formatDuration(totalSeconds) {
  const s = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  const pad = (n) => String(n).padStart(2, "0");
  return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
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

// ---------- Native WebRTC Signaling (Teacher ↔ Enrolled Students) ----------
function serializeCandidatesCapped(candidates = []) {
  const capped = candidates.slice(-40);
  let json = JSON.stringify(capped);
  while (json.length > 29000 && capped.length > 0) {
    capped.shift();
    json = JSON.stringify(capped);
  }
  return json;
}

export function subscribeRtcPeersForTeacher(batchId, classId, onData, onError) {
  if (!batchId || !classId) return () => {};
  const path = `batches/${batchId}/classes/${classId}/rtcPeers`;
  const q = query(collection(db, "batches", batchId, "classes", classId, "rtcPeers"), limit(120));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
      if (onError) onError(error);
    }
  );
}

export function subscribeMyRtcPeer(batchId, classId, uid, onData, onError) {
  if (!batchId || !classId || !uid) return () => {};
  const path = `batches/${batchId}/classes/${classId}/rtcPeers/${uid}`;
  return onSnapshot(
    doc(db, "batches", batchId, "classes", classId, "rtcPeers", uid),
    (snap) => {
      onData(snap.exists() ? { id: snap.id, ...snap.data() } : null);
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
      if (onError) onError(error);
    }
  );
}

export async function joinRtcAsStudent(batchId, classId, user, { studentName, sessionId }) {
  if (!user?.uid || !batchId || !classId || !sessionId) return;
  const ref = doc(db, "batches", batchId, "classes", classId, "rtcPeers", user.uid);
  const path = `batches/${batchId}/classes/${classId}/rtcPeers/${user.uid}`;
  const name = cleanStr(
    studentName || user.displayName || user.email?.split("@")[0] || "Student",
    120
  );
  const cleanSession = cleanStr(sessionId, 64);

  try {
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        batchId: cleanStr(batchId, 80),
        classId: cleanStr(classId, 80),
        uid: user.uid,
        studentName: name,
        sessionId: cleanSession,
        offerSdp: "",
        answerSdp: "",
        teacherCandidatesJson: "[]",
        studentCandidatesJson: "[]",
        status: "waiting",
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        studentName: name,
        sessionId: cleanSession,
        offerSdp: "",
        answerSdp: "",
        teacherCandidatesJson: "[]",
        studentCandidatesJson: "[]",
        status: "waiting",
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
    throw error;
  }
}

export async function sendTeacherRtcOffer(
  batchId,
  classId,
  uid,
  { offerSdp, candidates = [], status = "offering" }
) {
  const ref = doc(db, "batches", batchId, "classes", classId, "rtcPeers", uid);
  const path = `batches/${batchId}/classes/${classId}/rtcPeers/${uid}`;
  try {
    await updateDoc(ref, {
      offerSdp: String(offerSdp || "").slice(0, 40000),
      teacherCandidatesJson: serializeCandidatesCapped(candidates),
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateTeacherRtcCandidates(batchId, classId, uid, candidates = [], status) {
  const ref = doc(db, "batches", batchId, "classes", classId, "rtcPeers", uid);
  const patch = {
    teacherCandidatesJson: serializeCandidatesCapped(candidates),
    updatedAt: serverTimestamp(),
  };
  if (status) patch.status = status;
  try {
    await updateDoc(ref, patch);
  } catch {
    // Peer may have disconnected while ICE candidates were flushing
  }
}

export async function submitStudentRtcAnswer(
  batchId,
  classId,
  uid,
  { studentName, answerSdp, candidates = [], status = "connected" }
) {
  const ref = doc(db, "batches", batchId, "classes", classId, "rtcPeers", uid);
  const path = `batches/${batchId}/classes/${classId}/rtcPeers/${uid}`;
  try {
    await updateDoc(ref, {
      studentName: cleanStr(studentName || "Student", 120),
      answerSdp: String(answerSdp || "").slice(0, 40000),
      studentCandidatesJson: serializeCandidatesCapped(candidates),
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateStudentRtcCandidates(batchId, classId, uid, { studentName, candidates = [] }) {
  const ref = doc(db, "batches", batchId, "classes", classId, "rtcPeers", uid);
  try {
    await updateDoc(ref, {
      studentName: cleanStr(studentName || "Student", 120),
      studentCandidatesJson: serializeCandidatesCapped(candidates),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Ignore late ICE flush errors on closed peers
  }
}

export async function cleanupRtcPeer(batchId, classId, uid) {
  if (!batchId || !classId || !uid) return;
  try {
    await deleteDoc(doc(db, "batches", batchId, "classes", classId, "rtcPeers", uid));
  } catch {
    // Best-effort cleanup
  }
}

export async function clearAllRtcPeers(batchId, classId) {
  if (!batchId || !classId) return;
  try {
    const q = query(collection(db, "batches", batchId, "classes", classId, "rtcPeers"), limit(150));
    const snap = await getDocs(q);
    if (snap.empty) return;
    const batch = writeBatch(db);
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  } catch {
    // Best-effort cleanup
  }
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
