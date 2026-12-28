import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { handleFirestoreError, OperationType } from "@/lib/firestoreDb";

const clamp = (str, max) => String(str || "").trim().slice(0, max);

function newPollId() {
  return `poll_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function subscribeBatchPolls(batchId, onUpdate, onError) {
  if (!batchId) return () => {};
  const path = `batches/${batchId}/polls`;
  const q = query(collection(db, path), orderBy("createdAt", "desc"), limit(30));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      onUpdate(items);
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribePollResponses(batchId, pollId, onUpdate, onError) {
  if (!batchId || !pollId) return () => {};
  const path = `batches/${batchId}/polls/${pollId}/responses`;
  const q = query(collection(db, path), limit(300));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      onUpdate(items);
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function createBatchPoll(
  batchId,
  user,
  { classId = "", kind = "poll", question, options, correctIndex = -1, explanation = "" }
) {
  const cleanOptions = (options || [])
    .map((o) => clamp(o, 120))
    .filter(Boolean)
    .slice(0, 6);
  const cleanQuestion = clamp(question, 300);
  if (!cleanQuestion) throw new Error("Enter a question.");
  if (cleanOptions.length < 2) throw new Error("Add at least 2 answer options.");

  const isQuiz = kind === "quiz";
  const resolvedCorrect =
    isQuiz && correctIndex >= 0 && correctIndex < cleanOptions.length
      ? Math.floor(correctIndex)
      : isQuiz
      ? 0
      : -1;

  const id = newPollId();
  const path = `batches/${batchId}/polls/${id}`;
  try {
    await setDoc(doc(db, path), {
      batchId: clamp(batchId, 80),
      classId: clamp(classId, 80),
      kind: isQuiz ? "quiz" : "poll",
      question: cleanQuestion,
      options: cleanOptions,
      correctIndex: resolvedCorrect,
      explanation: clamp(explanation, 500),
      status: "live",
      revealAnswer: false,
      teacherEmail: clamp((user?.email || "").toLowerCase(), 200),
      teacherName: clamp(user?.displayName || user?.email?.split("@")[0] || "Teacher", 120),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateBatchPollState(batchId, pollId, patch = {}) {
  const path = `batches/${batchId}/polls/${pollId}`;
  const clean = { updatedAt: serverTimestamp() };
  if (patch.status === "live" || patch.status === "closed") clean.status = patch.status;
  if (typeof patch.revealAnswer === "boolean") clean.revealAnswer = patch.revealAnswer;
  if (typeof patch.explanation === "string") clean.explanation = clamp(patch.explanation, 500);
  try {
    await updateDoc(doc(db, path), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteBatchPoll(batchId, pollId) {
  const pollPath = `batches/${batchId}/polls/${pollId}`;
  const respPath = `${pollPath}/responses`;
  try {
    const snap = await getDocs(query(collection(db, respPath), limit(300)));
    await Promise.all(snap.docs.map((d) => deleteDoc(doc(db, respPath, d.id))));
  } catch {
    /* ignore response cleanup errors */
  }
  try {
    await deleteDoc(doc(db, pollPath));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, pollPath);
  }
}

export async function submitPollVote(batchId, pollId, user, optionIndex) {
  if (!user?.uid) throw new Error("Sign in to submit your answer.");
  const path = `batches/${batchId}/polls/${pollId}/responses/${user.uid}`;
  try {
    await setDoc(doc(db, path), {
      uid: user.uid,
      studentName: clamp(user.displayName || user.email?.split("@")[0] || "Student", 120),
      optionIndex: Math.floor(Number(optionIndex)),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}
