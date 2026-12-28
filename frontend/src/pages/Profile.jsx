import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  BookOpen,
  Check,
  ClipboardList,
  Copy,
  Flame,
  GraduationCap,
  HelpCircle,
  LogOut,
  MessageSquare,
  RefreshCw,
  Shield,
  Sparkles,
  UserCheck,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/useAuth";
import { InlineLogin } from "@/components/DoubtBox";
import RoleSelector from "@/components/RoleSelector";
import { getDashboardData } from "@/lib/progress";
import {
  checkIsAdmin,
  createDoubtRecord,
  fetchMyDoubts,
  fetchMyEnrollments,
  fetchMyStudentProfile,
  fmtTs,
  getMyTeacherProfile,
  makeStudentId,
  signOutAndTrack,
  updateStudentProfile,
} from "@/lib/firestoreDb";
import { clearActiveRole, useActiveRole } from "@/lib/roleMode";

const CARD = "bg-white rounded-[20px] border border-[#E7E5E4] bento-shadow";
const INPUT = "w-full border border-[#E7E5E4] rounded-2xl px-4 py-2.5 text-sm outline-none focus:border-[#7B1E1E] bg-white";

export default function Profile() {
  const user = useAuth();
  const activeRole = useActiveRole(user);
  const navigate = useNavigate();
  const [tab, setTab] = useState("batches");
  const [profile, setProfile] = useState(null);
  const [enrollments, setEnrollments] = useState([]);
  const [doubts, setDoubts] = useState([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [teacher, setTeacher] = useState(null);
  const [copied, setCopied] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: "",
    classLevel: "",
    stream: "",
    school: "",
    phone: "",
    parentPhone: "",
  });
  const [doubtForm, setDoubtForm] = useState({ batchId: "", subject: "", question: "" });
  const [sendingDoubt, setSendingDoubt] = useState(false);

  const stats = getDashboardData([]).stats;

  const load = useCallback(async () => {
    if (!user) return;
    const [pRes, eRes, dRes, aRes, tRes] = await Promise.allSettled([
      fetchMyStudentProfile(user.uid),
      fetchMyEnrollments(user.uid),
      fetchMyDoubts(user.uid),
      checkIsAdmin(user),
      getMyTeacherProfile(user),
    ]);
    const p = pRes.status === "fulfilled" ? pRes.value : null;
    const e = eRes.status === "fulfilled" ? eRes.value : [];
    setProfile(p);
    setEnrollments(e);
    setDoubts(dRes.status === "fulfilled" ? dRes.value : []);
    setIsAdmin(aRes.status === "fulfilled" ? Boolean(aRes.value) : false);
    setTeacher(tRes.status === "fulfilled" ? tRes.value : null);

    setForm({
      name: p?.name || user.displayName || "",
      classLevel: p?.classLevel || "",
      stream: p?.stream || "",
      school: p?.school || "",
      phone: p?.phone || "",
      parentPhone: p?.parentPhone || "",
    });
    const firstActive = e.find((x) => x.status === "accepted");
    if (firstActive) {
      setDoubtForm((f) => ({ ...f, batchId: f.batchId || firstActive.batchId }));
    }
  }, [user]);

  useEffect(() => {
    if (user) load();
  }, [user, load]);

  if (user === undefined) return null;

  if (!user) {
    return (
      <div className="max-w-md mx-auto px-6 py-16">
        <div className={`${CARD} p-6`}>
          <div className="text-xs uppercase tracking-[0.2em] font-mono-em text-[#78716C]">Account Login</div>
          <h1 className="font-display text-2xl font-bold mt-1 mb-2">Sign in to EduMotion XI</h1>
          <InlineLogin message="Sign in with Google — then choose whether you're logging in as a Student or a Teacher." />
        </div>
      </div>
    );
  }

  if (!activeRole) {
    return (
      <RoleSelector
        user={user}
        onSelected={(role) => {
          if (role === "teacher") navigate("/teacher");
          else if (role === "admin") navigate("/admin");
        }}
      />
    );
  }

  const studentId = profile?.studentId || makeStudentId(user.uid);
  const displayName = profile?.name || user.displayName || user.email?.split("@")[0] || "Student";
  const activeBatches = enrollments.filter((e) => e.status === "accepted");
  const initial = displayName.trim().charAt(0).toUpperCase();

  const copyId = async () => {
    try {
      await navigator.clipboard.writeText(studentId);
      setCopied(true);
      toast.success("Student ID copied!");
      setTimeout(() => setCopied(false), 1800);
    } catch { /* ignore */ }
  };

  const saveProfile = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateStudentProfile(user.uid, form);
      toast.success("Profile updated!");
      await load();
    } catch {
      toast.error("Could not update profile right now.");
    } finally {
      setSaving(false);
    }
  };

  const submitDoubt = async (e) => {
    e.preventDefault();
    const q = doubtForm.question.trim();
    if (q.length < 5) return;
    setSendingDoubt(true);
    try {
      await createDoubtRecord(user, {
        batchId: doubtForm.batchId || "",
        subject: doubtForm.subject || "",
        chapterName: doubtForm.subject || "General",
        question: q,
      });
      setDoubtForm((f) => ({ ...f, question: "" }));
      toast.success("Doubt sent to your teacher!");
      await load();
    } catch {
      toast.error("Could not send doubt. Please try again.");
    } finally {
      setSendingDoubt(false);
    }
  };

  const TABS = [
    ["batches", "My Batches"],
    ["doubts", "My Doubts"],
    ["edit", "Edit Details"],
    ["account", "Account & Help"],
  ];

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 pb-24" data-testid="profile-page">
      {/* Digital Student ID Card */}
      <div className="relative overflow-hidden rounded-[28px] bg-gradient-to-br from-[#7B1E1E] via-[#631818] to-[#3B0F0F] text-white p-6 sm:p-8 bento-shadow">
        <div className="absolute -right-14 -top-14 w-56 h-56 rounded-full bg-[#F5B400]/20" />
        <div className="absolute right-8 bottom-4 text-[11px] font-mono-em uppercase tracking-[0.25em] text-white/25 hidden sm:block">
          EduMotion XI · Digital ID
        </div>
        <div className="relative flex flex-col sm:flex-row sm:items-center gap-5">
          {user.photoURL ? (
            <img
              src={user.photoURL}
              alt={displayName}
              referrerPolicy="no-referrer"
              className="w-20 h-20 rounded-2xl object-cover border-2 border-[#F5B400]/70 bg-white/10 shrink-0"
            />
          ) : (
            <div className="w-20 h-20 rounded-2xl bg-[#F5B400] text-[#7B1E1E] font-display text-3xl font-bold flex items-center justify-center shrink-0">
              {initial}
            </div>
          )}
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 text-[10px] font-mono-em uppercase tracking-[0.18em] bg-[#F5B400] text-[#292524] font-semibold px-2.5 py-0.5 rounded-full">
                <Sparkles className="w-3 h-3" />
                {activeBatches.length > 0 ? "Enrolled Student" : "Free Learner"}
              </span>
              {activeRole === "admin" && isAdmin && (
                <span className="text-[10px] font-mono-em uppercase tracking-[0.15em] bg-white/20 px-2.5 py-0.5 rounded-full">
                  Admin
                </span>
              )}
              {activeRole === "teacher" && teacher && (
                <span className="text-[10px] font-mono-em uppercase tracking-[0.15em] bg-emerald-400/25 text-emerald-100 px-2.5 py-0.5 rounded-full">
                  Teacher
                </span>
              )}
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold mt-2 truncate">{displayName}</h1>
            <p className="text-xs sm:text-sm text-white/75 truncate">{user.email}</p>

            <div className="mt-4 flex flex-wrap items-center gap-2.5">
              <button
                onClick={copyId}
                className="inline-flex items-center gap-2 bg-white/15 hover:bg-white/25 border border-white/25 rounded-full px-4 py-1.5 text-xs font-mono-em tracking-wider"
              >
                <span>ID: <b>{studentId}</b></span>
                {copied ? <Check className="w-3.5 h-3.5 text-[#F5B400]" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
              {(profile?.classLevel || profile?.stream) && (
                <span className="text-xs bg-white/10 rounded-full px-3 py-1.5">
                  {profile?.classLevel ? `Class ${profile.classLevel}` : ""}
                  {profile?.classLevel && profile?.stream ? " · " : ""}
                  {profile?.stream || ""}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Role shortcut — strictly shows ONLY the currently selected role */}
      {activeRole === "admin" && isAdmin && (
        <div className="mt-4 flex flex-wrap gap-3">
          <Link to="/admin" className="inline-flex items-center gap-2 bg-[#292524] text-white text-xs font-semibold rounded-full px-5 py-2.5 hover:bg-[#44403C]">
            <Shield className="w-3.5 h-3.5 text-[#F5B400]" /> Open Admin Control Panel
          </Link>
        </div>
      )}
      {activeRole === "teacher" && teacher && (
        <div className="mt-4 flex flex-wrap gap-3">
          <Link to="/teacher" className="inline-flex items-center gap-2 bg-[#0F766E] text-white text-xs font-semibold rounded-full px-5 py-2.5 hover:bg-[#0D655E]">
            <UserCheck className="w-3.5 h-3.5" /> Open Teacher Workspace
          </Link>
        </div>
      )}

      {/* Stats Row */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4 mt-6">
        {[
          { icon: Flame, label: "Day Streak", val: `${stats.current_streak}d`, color: "#F5B400" },
          { icon: BookOpen, label: "Chapters Done", val: stats.chapters_completed, color: "#7B1E1E" },
          { icon: ClipboardList, label: "Tests Taken", val: stats.tests_taken, color: "#0F766E" },
          { icon: MessageSquare, label: "Doubts Asked", val: doubts.length, color: "#3730A3" },
        ].map(({ icon: Icon, label, val, color }) => (
          <div key={label} className={`${CARD} p-4 sm:p-5`}>
            <div className="w-9 h-9 rounded-xl flex items-center justify-center mb-3" style={{ background: `${color}18` }}>
              <Icon className="w-4 h-4" style={{ color }} />
            </div>
            <div className="font-display text-2xl font-bold text-[#292524]">{val}</div>
            <div className="text-xs text-[#78716C]">{label}</div>
          </div>
        ))}
      </div>

      {/* Tabs */}
      <div className="flex gap-2 overflow-x-auto mt-6 mb-5 pb-1" style={{ scrollbarWidth: "none" }}>
        {TABS.map(([id, label]) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`shrink-0 text-sm font-semibold rounded-full px-5 py-2 ${
              tab === id ? "bg-[#7B1E1E] text-white" : "bg-white border border-[#E7E5E4] hover:border-[#7B1E1E]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* My Batches */}
      {tab === "batches" && (
        <div className="space-y-4">
          {enrollments.length === 0 ? (
            <div className={`${CARD} p-8 text-center`}>
              <GraduationCap className="w-10 h-10 mx-auto text-[#7B1E1E] mb-3" />
              <div className="font-display text-xl font-bold">No batches yet</div>
              <p className="text-sm text-[#78716C] mt-1">Explore live batches for Class 9–12 and join with your EduMotion ID.</p>
              <Link to="/batches" className="inline-block mt-4 bg-[#7B1E1E] text-white text-sm font-semibold rounded-full px-6 py-2.5">
                Explore Batches
              </Link>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs uppercase tracking-[0.15em] font-mono-em text-[#78716C]">
                  Your Batches ({enrollments.length})
                </div>
                <div className="flex flex-wrap gap-2">
                  <Link
                    to="/batches"
                    className="text-xs font-semibold border border-[#7B1E1E] text-[#7B1E1E] hover:bg-[#7B1E1E]/5 rounded-full px-4 py-1.5"
                  >
                    + Enroll in a Batch
                  </Link>
                  <Link
                    to="/portal"
                    className="text-xs font-semibold bg-[#7B1E1E] text-white hover:bg-[#611717] rounded-full px-4 py-1.5"
                  >
                    Open My Batch Portal
                  </Link>
                </div>
              </div>
              {enrollments.map((r) => (
                <div key={r.id} className={`${CARD} p-5 flex flex-wrap items-center justify-between gap-3`}>
                  <div>
                    <div className="font-display text-lg font-bold">{r.batchName}</div>
                    <div className="text-xs text-[#78716C] mt-0.5">
                      {r.optionLabel ? `${r.optionLabel} · ` : ""}Applied {fmtTs(r.createdAt)}
                    </div>
                    {r.activationCode && (
                      <div className="text-xs font-mono-em text-[#0F766E] mt-1">Activation Code: <b>{r.activationCode}</b></div>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`text-[10px] font-semibold uppercase px-2.5 py-1 rounded-full ${
                      r.status === "accepted"
                        ? "bg-[#CCFBF1] text-[#0F766E]"
                        : r.status === "rejected"
                        ? "bg-[#FEE2E2] text-[#B91C1C]"
                        : "bg-[#FDE68A]/70 text-[#92400E]"
                    }`}>
                      {r.status}
                    </span>
                    {r.status === "accepted" && (
                      <Link to="/portal" className="text-xs font-semibold bg-[#7B1E1E] text-white rounded-full px-4 py-1.5">
                        Open Portal
                      </Link>
                    )}
                  </div>
                </div>
              ))}
            </>
          )}
        </div>
      )}

      {/* My Doubts */}
      {tab === "doubts" && (
        <div className="space-y-4">
          <form onSubmit={submitDoubt} className={`${CARD} p-5 space-y-3`}>
            <div className="font-display font-bold text-lg">Ask a new doubt</div>
            <div className="grid sm:grid-cols-2 gap-3">
              <select
                className={INPUT}
                value={doubtForm.batchId}
                onChange={(e) => setDoubtForm((f) => ({ ...f, batchId: e.target.value }))}
              >
                <option value="">General / All Teachers</option>
                {activeBatches.map((b) => (
                  <option key={b.batchId} value={b.batchId}>{b.batchName}</option>
                ))}
              </select>
              <input
                className={INPUT}
                placeholder="Subject (e.g. Economics, History)"
                value={doubtForm.subject}
                onChange={(e) => setDoubtForm((f) => ({ ...f, subject: e.target.value }))}
                maxLength={80}
              />
            </div>
            <textarea
              className={`${INPUT} resize-y`}
              rows={3}
              required
              minLength={5}
              maxLength={1000}
              placeholder="Write your question clearly..."
              value={doubtForm.question}
              onChange={(e) => setDoubtForm((f) => ({ ...f, question: e.target.value }))}
            />
            <button
              type="submit"
              disabled={sendingDoubt}
              className="bg-[#7B1E1E] hover:bg-[#611717] disabled:opacity-60 text-white text-sm font-semibold rounded-full px-6 py-2.5"
            >
              {sendingDoubt ? "Sending..." : "Send doubt"}
            </button>
          </form>

          {doubts.length === 0 ? (
            <div className={`${CARD} p-8 text-center text-sm text-[#78716C]`}>No doubts asked yet.</div>
          ) : (
            <div className="space-y-3">
              {doubts.map((d) => (
                <div key={d.id} className={`${CARD} p-5 space-y-2`}>
                  <div className="flex items-center justify-between gap-2 text-xs text-[#78716C]">
                    <span>{d.subject || d.chapterName || "General"} · {fmtTs(d.createdAt)}</span>
                    <span className={`px-2 py-0.5 rounded-full font-semibold uppercase text-[10px] ${
                      d.status === "answered" ? "bg-[#CCFBF1] text-[#0F766E]" : "bg-[#FDE68A]/70 text-[#92400E]"
                    }`}>
                      {d.status === "answered" ? "Solved" : "Pending"}
                    </span>
                  </div>
                  <div className="text-sm font-medium text-[#292524]">{d.question}</div>
                  {d.answer && (
                    <div className="bg-[#CCFBF1]/50 rounded-xl p-3 text-sm text-[#292524]">
                      <span className="text-[11px] font-semibold text-[#0F766E] uppercase block mb-0.5">
                        Reply{d.answeredBy ? ` by ${d.answeredBy}` : ""}
                      </span>
                      {d.answer}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Edit Details */}
      {tab === "edit" && (
        <form onSubmit={saveProfile} className={`${CARD} p-6 space-y-4`}>
          <div className="font-display font-bold text-lg">Update your student profile</div>
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-semibold text-[#57534E] block mb-1">Full Name</label>
              <input className={INPUT} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required maxLength={120} />
            </div>
            <div>
              <label className="text-xs font-semibold text-[#57534E] block mb-1">Class</label>
              <select className={INPUT} value={form.classLevel} onChange={(e) => setForm({ ...form, classLevel: e.target.value })}>
                <option value="">Select class</option>
                {["6", "7", "8", "9", "10", "11", "12"].map((c) => <option key={c} value={c}>Class {c}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-[#57534E] block mb-1">Stream</label>
              <select className={INPUT} value={form.stream} onChange={(e) => setForm({ ...form, stream: e.target.value })}>
                <option value="">Select stream</option>
                {["Humanities / Arts", "Commerce", "Science (PCM)", "Science (PCB)", "General (6–10)"].map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-[#57534E] block mb-1">School Name</label>
              <input className={INPUT} value={form.school} onChange={(e) => setForm({ ...form, school: e.target.value })} placeholder="Your school name" maxLength={120} />
            </div>
            <div>
              <label className="text-xs font-semibold text-[#57534E] block mb-1">Phone Number</label>
              <input className={INPUT} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="+91 ..." maxLength={30} />
            </div>
            <div>
              <label className="text-xs font-semibold text-[#57534E] block mb-1">Parent Phone (Optional)</label>
              <input className={INPUT} value={form.parentPhone} onChange={(e) => setForm({ ...form, parentPhone: e.target.value })} placeholder="+91 ..." maxLength={30} />
            </div>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="bg-[#7B1E1E] hover:bg-[#611717] disabled:opacity-60 text-white text-sm font-semibold rounded-full px-7 py-2.5"
          >
            {saving ? "Saving..." : "Save changes"}
          </button>
        </form>
      )}

      {/* Account & Help */}
      {tab === "account" && (
        <div className={`${CARD} divide-y divide-[#E7E5E4]`}>
          <Link to="/contact" className="flex items-center justify-between p-5 hover:bg-[#FAF9F6]">
            <span className="inline-flex items-center gap-3 text-sm font-medium"><HelpCircle className="w-4 h-4 text-[#7B1E1E]" /> Contact Support (WhatsApp)</span>
            <span className="text-xs text-[#78716C]">→</span>
          </Link>
          <Link to="/privacy-policy" className="flex items-center justify-between p-5 hover:bg-[#FAF9F6] text-sm font-medium">
            <span>Privacy Policy &amp; Terms</span>
            <span className="text-xs text-[#78716C]">→</span>
          </Link>
          <Link to="/delete-account" className="flex items-center justify-between p-5 hover:bg-[#FAF9F6] text-sm font-medium text-[#B91C1C]">
            <span>Delete Account &amp; Data</span>
            <span className="text-xs">→</span>
          </Link>
          <button
            type="button"
            onClick={() => clearActiveRole(user.uid)}
            className="w-full flex items-center justify-between p-5 hover:bg-[#FAF9F6] text-sm font-medium text-[#292524]"
          >
            <span className="inline-flex items-center gap-3"><RefreshCw className="w-4 h-4 text-[#0F766E]" /> Switch role (Student / Teacher)</span>
            <span className="text-xs text-[#78716C]">→</span>
          </button>
          <button
            onClick={() => signOutAndTrack(user)}
            className="w-full flex items-center justify-between p-5 hover:bg-[#FAF9F6] text-sm font-semibold text-[#7B1E1E]"
          >
            <span className="inline-flex items-center gap-2"><LogOut className="w-4 h-4" /> Log out</span>
          </button>
        </div>
      )}
    </div>
  );
}
