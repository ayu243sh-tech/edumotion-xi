import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
} from "firebase/firestore";
import { db } from "./firebase";
import { API } from "./api";
import { OperationType, handleFirestoreError } from "./firestoreDb";

const MAX_UPLOAD_BYTES = 6 * 1024 * 1024;
const ALLOWED_MIME = new Set(["image/png", "image/jpeg", "image/webp"]);
const IMAGE_ID_RE = /^di_[0-9a-f-]{36}\.(png|jpg|webp)$/;

// Module-level blob URL cache so switching tabs never re-fetches already loaded images.
const blobUrlCache = new Map();
const pendingFetchMap = new Map();

function clamp(v, max) {
  const s = String(v ?? "").trim();
  return s.length > max ? s.slice(0, max) : s;
}

function makeMsgId() {
  const rand =
    typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID().replace(/-/g, "").slice(0, 12)
      : Math.random().toString(36).slice(2, 14);
  return `dm_${Date.now().toString(36)}_${rand}`;
}

export function isValidDoubtImageId(id) {
  return typeof id === "string" && IMAGE_ID_RE.test(id);
}

/**
 * Downscales and compresses large camera/notebook photos client-side so uploads stay
 * fast on mobile data and strictly under the 6 MB server cap.
 */
export async function compressImageForUpload(file, { maxDim = 1600, quality = 0.84 } = {}) {
  if (!file) throw new Error("No image selected.");
  if (!ALLOWED_MIME.has(file.type)) {
    throw new Error("Please select a PNG, JPG, or WebP image.");
  }
  if (file.size > 18 * 1024 * 1024) {
    throw new Error("Image is too large (max 18 MB before compression).");
  }

  // Already small enough and PNG/WebP/JPEG — keep PNG sharp for board snippets
  if (file.type === "image/png" && file.size <= 1.5 * 1024 * 1024) {
    return file;
  }

  return new Promise((resolve, reject) => {
    const img = new Image();
    const objUrl = URL.createObjectURL(file);
    img.onload = () => {
      try {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const scale = maxDim / Math.max(width, height);
          width = Math.max(1, Math.round(width * scale));
          height = Math.max(1, Math.round(height * scale));
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const outMime = file.type === "image/webp" ? "image/webp" : "image/jpeg";
        canvas.toBlob(
          (blob) => {
            URL.revokeObjectURL(objUrl);
            if (!blob) {
              reject(new Error("Could not process image. Please try another file."));
              return;
            }
            if (blob.size > MAX_UPLOAD_BYTES) {
              reject(new Error("Image is still over 6 MB after compression."));
              return;
            }
            resolve(blob);
          },
          outMime,
          quality
        );
      } catch (err) {
        URL.revokeObjectURL(objUrl);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objUrl);
      reject(new Error("Could not read this image file."));
    };
    img.src = objUrl;
  });
}

/**
 * Uploads a notebook photo or flattened smartboard PNG snippet via authenticated API route.
 */
export async function uploadDoubtImage(user, blobOrFile) {
  if (!user) throw new Error("Please sign in to upload an image.");
  if (!blobOrFile || blobOrFile.size < 16) throw new Error("Invalid image file.");
  if (blobOrFile.size > MAX_UPLOAD_BYTES) throw new Error("Image exceeds the 6 MB limit.");
  const contentType = ALLOWED_MIME.has(blobOrFile.type)
    ? blobOrFile.type
    : "image/png";

  const token = await user.getIdToken();
  const res = await fetch(`${API}/doubts/images/upload`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": contentType,
    },
    body: blobOrFile,
  });
  if (!res.ok) {
    let msg = "Failed to upload image.";
    try {
      const data = await res.json();
      if (data?.detail) msg = data.detail;
    } catch { /* ignore */ }
    throw new Error(msg);
  }
  const data = await res.json();
  if (!data?.imageId || !IMAGE_ID_RE.test(data.imageId)) {
    throw new Error("Server did not return a valid image ID.");
  }
  // Pre-seed cache with local blob URL so sender sees image instantaneously
  if (!blobUrlCache.has(data.imageId)) {
    blobUrlCache.set(data.imageId, URL.createObjectURL(blobOrFile));
  }
  return data.imageId;
}

/**
 * Fetches an authenticated doubt image as a cached Object URL for <img> rendering.
 */
export async function fetchDoubtImageBlobUrl(user, imageId) {
  if (!user || !isValidDoubtImageId(imageId)) return "";
  if (blobUrlCache.has(imageId)) return blobUrlCache.get(imageId);
  if (pendingFetchMap.has(imageId)) return pendingFetchMap.get(imageId);

  const task = (async () => {
    const token = await user.getIdToken();
    const res = await fetch(`${API}/doubts/images/${encodeURIComponent(imageId)}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) throw new Error("Image unavailable");
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    blobUrlCache.set(imageId, url);
    return url;
  })().finally(() => {
    pendingFetchMap.delete(imageId);
  });

  pendingFetchMap.set(imageId, task);
  return task;
}

/**
 * Real-time listener for messages inside /doubts/{doubtId}/messages.
 */
export function subscribeDoubtMessages(doubtId, onUpdate, onError) {
  if (!doubtId) return () => {};
  const path = `doubts/${doubtId}/messages`;
  const q = query(collection(db, "doubts", doubtId, "messages"), orderBy("createdAt", "asc"), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      onUpdate(items);
    },
    (error) => {
      if (onError) onError(error);
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch { /* logged by caller */ }
    }
  );
}

/**
 * Sends a text and/or image message into a doubt thread.
 */
export async function sendDoubtMessage(user, doubtId, { senderRole = "student", text = "", imageId = "", senderName = "" }) {
  if (!user?.uid || !doubtId) return null;
  const cleanText = clamp(text, 2000);
  const cleanImg = isValidDoubtImageId(imageId) ? imageId : "";
  if (!cleanText && !cleanImg) return null;

  const id = makeMsgId();
  const path = `doubts/${doubtId}/messages/${id}`;
  try {
    await setDoc(doc(db, "doubts", doubtId, "messages", id), {
      doubtId: clamp(doubtId, 120),
      senderUid: user.uid,
      senderName: clamp(senderName || user.displayName || user.email?.split("@")[0] || "User", 120),
      senderRole: senderRole === "teacher" || senderRole === "admin" ? senderRole : "student",
      text: cleanText,
      imageId: cleanImg,
      createdAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
  return null;
}
