import { useEffect, useState } from "react";

const PREFIX = "emx_active_role_";
const EVENT = "emx-role-change";
const VALID = new Set(["student", "teacher", "admin"]);

function storageKey(uid) {
  return `${PREFIX}${uid}`;
}

export function getActiveRole(uid) {
  if (!uid) return null;
  try {
    const val = window.localStorage.getItem(storageKey(uid));
    return val && VALID.has(val) ? val : null;
  } catch {
    return null;
  }
}

export function setActiveRole(uid, role) {
  if (!uid) return;
  try {
    if (role && VALID.has(role)) {
      window.localStorage.setItem(storageKey(uid), role);
    } else {
      window.localStorage.removeItem(storageKey(uid));
    }
    window.dispatchEvent(new CustomEvent(EVENT, { detail: { uid, role: role || null } }));
  } catch {
    // ignore storage errors in restricted browsing modes
  }
}

export function clearActiveRole(uid) {
  try {
    if (uid) {
      window.localStorage.removeItem(storageKey(uid));
    } else {
      const keys = [];
      for (let i = 0; i < window.localStorage.length; i++) {
        const k = window.localStorage.key(i);
        if (k && k.startsWith(PREFIX)) keys.push(k);
      }
      keys.forEach((k) => window.localStorage.removeItem(k));
    }
    window.dispatchEvent(new CustomEvent(EVENT, { detail: { uid: uid || null, role: null } }));
  } catch {
    // ignore
  }
}

/**
 * Returns:
 * - undefined while auth is loading
 * - null if signed out or no role has been chosen yet for this login
 * - "student" | "teacher" | "admin"
 */
export function useActiveRole(user) {
  const uid = user?.uid || null;
  const [role, setRole] = useState(() => (uid ? getActiveRole(uid) : null));

  useEffect(() => {
    setRole(uid ? getActiveRole(uid) : null);
    if (!uid) return undefined;

    const onChange = (e) => {
      if (!e?.detail?.uid || e.detail.uid === uid) {
        setRole(getActiveRole(uid));
      }
    };
    const onStorage = (e) => {
      if (!e.key || e.key === storageKey(uid)) {
        setRole(getActiveRole(uid));
      }
    };

    window.addEventListener(EVENT, onChange);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(EVENT, onChange);
      window.removeEventListener("storage", onStorage);
    };
  }, [uid]);

  if (user === undefined) return undefined;
  if (!uid) return null;
  return role;
}
