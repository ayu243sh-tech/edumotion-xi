import { useCallback, useEffect, useState } from "react";
import {
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
} from "firebase/auth";
import { MessageSquare, Check, Clock } from "lucide-react";
import { api } from "@/lib/api";
import { auth, googleProvider } from "@/lib/firebase";
import {
  createDoubtRecord,
  recordLoginEvent,
  signOutAndTrack,
} from "@/lib/firestoreDb";
import { useAuth } from "@/lib/useAuth";

function friendlyAuthError(code) {
  switch (code) {
    case "auth/email-already-in-use": return "That email is already registered. Try logging in.";
    case "auth/invalid-email": return "That doesn't look like a valid email.";
    case "auth/weak-password": return "Password should be at least 6 characters.";
    case "auth/wrong-password":
    case "auth/invalid-credential": return "Incorrect email or password.";
    case "auth/user-not-found": return "No account with that email. Try signing up.";
    case "auth/too-many-requests": return "Too many attempts. Please wait a bit and try again.";
    case "auth/popup-closed-by-user": return "Sign-in window closed. Please try again.";
    case "auth/popup-blocked": return "Popup blocked by browser. Please allow popups and retry.";
    case "auth/operation-not-allowed": return "Email/Password login is not enabled yet. Please use Continue with Google.";
    case "auth/unauthorized-domain": return "This website isn't authorised in Firebase yet.";
    default: return "Something went wrong. Please try again.";
  }
}

export function InlineLogin({ message }) {
  const [mode, setMode] = useState("login"); // login | signup | reset
  const [showEmail, setShowEmail] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);

  const loginGoogle = async () => {
    setError("");
    setNotice("");
    setLoading(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      await recordLoginEvent(cred.user).catch(() => {});
    } catch (err) {
      setError(friendlyAuthError(err.code));
    } finally {
      setLoading(false);
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    setNotice("");
    setLoading(true);
    try {
      if (mode === "reset") {
        await sendPasswordResetEmail(auth, email.trim());
        setNotice("Password reset link sent! Check your email inbox and spam folder.");
      } else if (mode === "signup") {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        await recordLoginEvent(cred.user, "signup").catch(() => {});
      } else {
        const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
        await recordLoginEvent(cred.user, "login").catch(() => {});
      }
    } catch (err) {
      setError(friendlyAuthError(err.code));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-sm">
      <p className="text-sm text-[#78716C] mb-4">
        {mode === "reset"
          ? "Enter your account email and we'll send you a reset link."
          : message || "Log in to ask your doubts and access your batch portal."}
      </p>

      {/* Primary one-tap Google Sign-In */}
      <button
        type="button"
        onClick={loginGoogle}
        disabled={loading}
        className="w-full flex items-center justify-center gap-2.5 bg-white hover:bg-[#FAF9F6] border border-[#E7E5E4] text-[#292524] font-semibold text-sm rounded-full px-5 py-3 min-h-[44px] shadow-sm transition-colors disabled:opacity-60"
      >
        <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
          <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
          <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
          <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
          <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
        </svg>
        {loading ? "Please wait..." : "Continue with Google"}
      </button>

      {!showEmail && mode !== "reset" ? (
        <button
          type="button"
          onClick={() => { setShowEmail(true); setError(""); setNotice(""); }}
          className="w-full mt-3 text-xs text-[#78716C] hover:text-[#7B1E1E] underline"
        >
          Use email &amp; password instead
        </button>
      ) : (
        <div className="mt-4 pt-4 border-t border-[#E7E5E4]">
          {mode !== "reset" && (
            <div className="flex gap-2 mb-3">
              {["login", "signup"].map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => { setMode(m); setError(""); setNotice(""); }}
                  className={`flex-1 text-xs font-semibold rounded-full px-4 py-2 min-h-[38px] ${
                    mode === m ? "bg-[#7B1E1E] text-white" : "bg-[#FAF9F6] border border-[#E7E5E4]"
                  }`}
                >
                  {m === "login" ? "Log In" : "Sign Up"}
                </button>
              ))}
            </div>
          )}
          <form onSubmit={submit} className="space-y-3">
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email"
              required
              className="w-full border border-[#E7E5E4] rounded-full px-5 py-3 text-sm outline-none focus:border-[#7B1E1E]"
            />
            {mode !== "reset" && (
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
                required
                minLength={6}
                className="w-full border border-[#E7E5E4] rounded-full px-5 py-3 text-sm outline-none focus:border-[#7B1E1E]"
              />
            )}
            <button
              type="submit"
              disabled={loading}
              className="w-full bg-[#7B1E1E] hover:bg-[#611717] disabled:opacity-60 text-white text-sm font-semibold rounded-full px-5 py-3 min-h-[44px]"
            >
              {loading
                ? "Please wait..."
                : mode === "reset"
                ? "Send Reset Link"
                : mode === "login"
                ? "Log In"
                : "Create Account"}
            </button>
          </form>
          <div className="mt-3 text-center">
            {mode === "login" ? (
              <button
                type="button"
                onClick={() => { setMode("reset"); setError(""); setNotice(""); }}
                className="text-xs text-[#78716C] hover:text-[#7B1E1E] underline"
              >
                Forgot password?
              </button>
            ) : mode === "reset" ? (
              <button
                type="button"
                onClick={() => { setMode("login"); setError(""); setNotice(""); }}
                className="text-xs text-[#78716C] hover:text-[#7B1E1E] underline"
              >
                Back to Log In
              </button>
            ) : null}
          </div>
        </div>
      )}

      {notice && <div className="text-sm text-[#0F766E] mt-3">{notice}</div>}
      {error && <div className="text-sm text-[#B91C1C] mt-3">{error}</div>}
    </div>
  );
}

export default function DoubtBox({ classId }) {
  const user = useAuth();
  const [quota, setQuota] = useState(null);
  const [doubts, setDoubts] = useState([]);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [msg, setMsg] = useState(null);

  const authConfig = useCallback(async () => {
    const token = await user.getIdToken();
    return { headers: { Authorization: `Bearer ${token}` } };
  }, [user]);

  const load = useCallback(async () => {
    if (!user) return;
    try {
      const cfg = await authConfig();
      const [q, d] = await Promise.all([
        api.get("/live/doubts/quota", cfg),
        api.get(`/live/classes/${classId}/doubts`, cfg),
      ]);
      setQuota(q.data);
      setDoubts(d.data || []);
    } catch {
      setMsg({ type: "error", text: "Couldn't load your doubts. Try again in a moment." });
    }
  }, [user, classId, authConfig]);

  useEffect(() => { load(); }, [load]);

  const submit = async (e) => {
    e.preventDefault();
    setMsg(null);
    setSending(true);
    const question = text.trim();
    try {
      const cfg = await authConfig();
      await Promise.allSettled([
        api.post(`/live/classes/${classId}/doubts`, { question }, cfg),
        createDoubtRecord(user, { chapterId: classId, chapterName: classId, question }),
      ]);
      setText("");
      setMsg({ type: "ok", text: "Doubt sent! The answer will appear here once a teacher replies." });
      await load();
    } catch (err) {
      const detail = err?.response?.data?.detail;
      setMsg({ type: "error", text: typeof detail === "string" ? detail : "Something went wrong. Please try again." });
    } finally {
      setSending(false);
    }
  };

  if (user === undefined) return null;

  return (
    <div className="bg-white rounded-[20px] border border-[#E7E5E4] p-6 bento-shadow" data-testid="doubt-box">
      <div className="flex items-center justify-between flex-wrap gap-2 mb-4">
        <div className="flex items-center gap-2">
          <div className="w-9 h-9 rounded-xl bg-[#FDE68A] flex items-center justify-center">
            <MessageSquare className="w-4 h-4 text-[#7B1E1E]" />
          </div>
          <div>
            <div className="text-xs text-[#78716C]">After class</div>
            <div className="font-display font-bold text-lg leading-tight">Ask your doubts</div>
          </div>
        </div>
        {user && (
          <button onClick={() => signOutAndTrack(user)} className="text-xs text-[#78716C] hover:text-[#7B1E1E]">
            Log out
          </button>
        )}
      </div>

      {!user ? (
        <InlineLogin />
      ) : (
        <>
          {quota && (
            <div className="text-xs text-[#78716C] mb-3 tabular-nums">
              {quota.remaining} of {quota.limit} questions left today
            </div>
          )}
          <form onSubmit={submit}>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={500}
              rows={3}
              placeholder="Type your doubt from this class..."
              disabled={quota && quota.remaining === 0}
              className="w-full border border-[#E7E5E4] rounded-2xl px-4 py-3 text-sm outline-none focus:border-[#7B1E1E] resize-y disabled:bg-[#FAF9F6]"
            />
            <div className="flex items-center justify-between mt-2">
              <span className="text-xs text-[#78716C] tabular-nums">{text.length}/500</span>
              <button
                type="submit"
                disabled={sending || text.trim().length < 5 || (quota && quota.remaining === 0)}
                className="bg-[#7B1E1E] hover:bg-[#611717] disabled:opacity-50 text-white text-sm font-semibold rounded-full px-5 py-2 min-h-[40px]"
              >
                {sending ? "Sending..." : "Send doubt"}
              </button>
            </div>
          </form>

          {msg && (
            <div className={`text-sm mt-3 ${msg.type === "ok" ? "text-[#0F766E]" : "text-[#B91C1C]"}`}>{msg.text}</div>
          )}

          {doubts.length > 0 && (
            <div className="mt-6 space-y-3">
              <div className="text-xs font-semibold text-[#78716C]">Your doubts for this class</div>
              {doubts.map((d) => (
                <div key={d.id} className="border border-[#E7E5E4] rounded-2xl p-4">
                  <div className="text-sm font-medium">{d.question}</div>
                  {d.answer ? (
                    <div className="mt-2 text-sm bg-[#CCFBF1]/50 rounded-xl p-3 flex gap-2">
                      <Check className="w-4 h-4 text-[#0F766E] shrink-0 mt-0.5" /> <span>{d.answer}</span>
                    </div>
                  ) : (
                    <div className="mt-2 text-xs text-[#78716C] flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5" /> Waiting for a reply
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
