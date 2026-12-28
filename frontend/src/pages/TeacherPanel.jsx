import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Bell,
  CalendarClock,
  FileText,
  LogOut,
  MessageSquare,
  Plus,
  RefreshCw,
  Trash2,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/useAuth";
import { InlineLogin } from "@/components/DoubtBox";
import {
  answerDoubtRecord,
  checkIsAdmin,
  createBatchAnnouncement,
  createBatchClass,
  createBatchMaterial,
  deleteBatchAnnouncement,
  deleteBatchClass,
  deleteBatchMaterial,
  fetchBatchAnnouncements,
  fetchBatchClasses,
  fetchBatchDoubts,
  fetchBatchMaterials,
  fetchBatchRoster,
  fmtScheduled,
  fmtTs,
  getMyTeacherProfile,
  signOutAndTrack,
  updateBatchClass,
} from "@/lib/firestoreDb";
import { clearActiveRole, setActiveRole, useActiveRole } from "@/lib/roleMode";

const CARD = "bg-white rounded-[20px] border border-[#E7E5E4] bento-shadow";
const INPUT = "w-full border border-[#E7E5E4] rounded-2xl px-4 py-2.5 text-sm outline-none focus:border-[#7B1E1E] bg-white";
const BTN = "text-xs font-semibold rounded-full px-3.5 py-1.5 border border-[#E7E5E4] hover:border-[#7B1E1E]";
const BTN_ON = "text-xs font-semibold rounded-full px-4 py-2 bg-[#7B1E1E] text-white hover:bg-[#611717] disabled:opacity-60";
const STATUS_BADGE = {
  scheduled: "bg-[#E0E7FF] text-[#3730A3]",
  live: "bg-[#FEE2E2] text-[#B91C1C]",
  completed: "bg-[#CCFBF1] text-[#0F766E]",
  cancelled: "bg-[#F5F5F4] text-[#78716C]",
};

export default function TeacherPanel() {
  const user = useAuth();
  const activeRole = useActiveRole(user);
  const [roleState, setRoleState] = useState(null); // { isAdmin, teacher }
  const [allBatches, setAllBatches] = useState([]);
  const [batchId, setBatchId] = useState("");
  const [tab, setTab] = useState("classes");

  const [classes, setClasses] = useState([]);
  const [announcements, setAnnouncements] = useState([]);
  const [materials, setMaterials] = useState([]);
  const [doubts, setDoubts] = useState([]);
  const [roster, setRoster] = useState([]);
  const [loadingData, setLoadingData] = useState(false);

  // Forms
  const [classForm, setClassForm] = useState({ subject: "", title: "", description: "", youtubeUrl: "", scheduledAt: "", status: "scheduled" });
  const [editingClassId, setEditingClassId] = useState(null);
  const [annForm, setAnnForm] = useState({ title: "", message: "" });
  const [matForm, setMatForm] = useState({ subject: "", kind: "notes", title: "", url: "", dueDate: "" });
  const [doubtFilter, setDoubtFilter] = useState("open");
  const [drafts, setDrafts] = useState({});

  useEffect(() => {
    api.get("/live/batches").then((r) => setAllBatches(r.data || [])).catch(() => {});
  }, []);

  useEffect(() => {
    if (!user) { setRoleState(null); return; }
    Promise.allSettled([checkIsAdmin(user), getMyTeacherProfile(user)]).then(([a, t]) => {
      setRoleState({
        isAdmin: a.status === "fulfilled" ? Boolean(a.value) : false,
        teacher: t.status === "fulfilled" ? t.value : null,
      });
    });
  }, [user]);

  const canPreviewAsAdmin = Boolean(roleState?.isAdmin && activeRole === "admin");
  const isListedTeacher = Boolean(roleState?.teacher);

  const allowedBatches = (() => {
    if (!roleState) return [];
    if (canPreviewAsAdmin) return allBatches;
    const ids = new Set(roleState.teacher?.batchIds || []);
    return allBatches.filter((b) => ids.has(b.id));
  })();

  useEffect(() => {
    if (!batchId && allowedBatches.length > 0) {
      setBatchId(allowedBatches[0].id);
    }
  }, [allowedBatches, batchId]);

  const loadBatchData = useCallback(async () => {
    if (!batchId) return;
    setLoadingData(true);
    const [c, a, m, d, r] = await Promise.allSettled([
      fetchBatchClasses(batchId),
      fetchBatchAnnouncements(batchId),
      fetchBatchMaterials(batchId),
      fetchBatchDoubts(batchId),
      fetchBatchRoster(batchId),
    ]);
    setClasses(c.status === "fulfilled" ? c.value : []);
    setAnnouncements(a.status === "fulfilled" ? a.value : []);
    setMaterials(m.status === "fulfilled" ? m.value : []);
    setDoubts(d.status === "fulfilled" ? d.value : []);
    setRoster(r.status === "fulfilled" ? r.value : []);
    setLoadingData(false);
  }, [batchId]);

  useEffect(() => {
    if (batchId && roleState && (canPreviewAsAdmin || isListedTeacher)) {
      loadBatchData();
    }
  }, [batchId, roleState, canPreviewAsAdmin, isListedTeacher, loadBatchData]);

  if (user === undefined) return null;
  if (!user) {
    return (
      <div className="max-w-md mx-auto px-6 py-16">
        <div className={`${CARD} p-6`}>
          <div className="text-xs uppercase tracking-[0.2em] font-mono-em text-[#78716C]">Faculty Portal</div>
          <h1 className="font-display text-2xl font-bold mt-1 mb-2">Teacher Login</h1>
          <InlineLogin message="Sign in with your assigned faculty Gmail account to manage your classes, announcements, notes, and doubts." />
        </div>
      </div>
    );
  }
  if (!roleState) return null;

  if (!isListedTeacher && !canPreviewAsAdmin) {
    return (
      <div className="max-w-lg mx-auto px-6 py-16" data-testid="teacher-denied-page">
        <div className={`${CARD} p-6`}>
          <div className="font-display font-bold text-xl text-[#B91C1C]">Teacher access denied</div>
          <p className="text-sm text-[#78716C] mt-2 leading-relaxed">
            <b>{user.email}</b> is not listed as an active Teacher in Admin&apos;s faculty list. Only listed faculty members can access the Teacher Panel.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link
              to="/portal"
              onClick={() => setActiveRole(user.uid, "student")}
              className="text-xs font-semibold bg-[#7B1E1E] text-white rounded-full px-5 py-2"
            >
              Continue as Student
            </Link>
            <button
              type="button"
              onClick={() => signOutAndTrack(user)}
              className="text-xs font-semibold border border-[#E7E5E4] rounded-full px-5 py-2"
            >
              Switch Account
            </button>
          </div>
        </div>
      </div>
    );
  }

  const activeBatch = allowedBatches.find((b) => b.id === batchId);
  const subjectChoices = canPreviewAsAdmin
    ? activeBatch?.subjects || ["General"]
    : roleState.teacher?.subjects || activeBatch?.subjects || ["General"];

  const saveClass = async (e) => {
    e.preventDefault();
    if (!batchId) return;
    try {
      const payload = { ...classForm, subject: classForm.subject || subjectChoices[0] || "General" };
      if (editingClassId) {
        await updateBatchClass(batchId, editingClassId, payload);
        toast.success("Class timing/details updated!");
      } else {
        await createBatchClass(batchId, user, payload);
        toast.success("Class scheduled!");
      }
      setClassForm({ subject: "", title: "", description: "", youtubeUrl: "", scheduledAt: "", status: "scheduled" });
      setEditingClassId(null);
      await loadBatchData();
    } catch (err) {
      toast.error(err?.message || "Could not save class.");
    }
  };

  const startEditClass = (c) => {
    setEditingClassId(c.id);
    setClassForm({
      subject: c.subject || "",
      title: c.title || "",
      description: c.description || "",
      youtubeUrl: c.youtubeUrl || "",
      scheduledAt: c.scheduledAt || "",
      status: c.status || "scheduled",
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const postAnn = async (e) => {
    e.preventDefault();
    if (!batchId) return;
    try {
      await createBatchAnnouncement(batchId, user, annForm);
      setAnnForm({ title: "", message: "" });
      toast.success("Announcement posted to batch!");
      await loadBatchData();
    } catch {
      toast.error("Could not post announcement.");
    }
  };

  const addMaterial = async (e) => {
    e.preventDefault();
    if (!batchId) return;
    try {
      await createBatchMaterial(batchId, user, { ...matForm, subject: matForm.subject || subjectChoices[0] || "General" });
      setMatForm({ subject: "", kind: "notes", title: "", url: "", dueDate: "" });
      toast.success("Material shared with batch!");
      await loadBatchData();
    } catch (err) {
      toast.error(err?.message || "Please enter a valid https:// link.");
    }
  };

  const replyDoubt = async (dId) => {
    const answer = (drafts[dId] || "").trim();
    if (!answer) return;
    try {
      await answerDoubtRecord(dId, { answer, answeredBy: roleState.teacher?.name || user.displayName || user.email });
      setDrafts((p) => ({ ...p, [dId]: "" }));
      toast.success("Reply sent!");
      await loadBatchData();
    } catch {
      toast.error("Could not save reply.");
    }
  };

  const shownDoubts = doubts.filter((d) => doubtFilter === "all" || d.status === doubtFilter);
  const TABS = [
    ["classes", "Classes", CalendarClock],
    ["announcements", "Announcements", Bell],
    ["doubts", `Doubts (${doubts.filter((d) => d.status === "open").length})`, MessageSquare],
    ["materials", "Notes & HW", FileText],
    ["students", `Students (${roster.length})`, Users],
  ];

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 pb-24" data-testid="teacher-panel">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-xs uppercase tracking-[0.2em] font-mono-em text-[#0F766E]">Faculty Workspace</div>
          <h1 className="font-display text-3xl font-bold mt-1">Teacher Panel</h1>
          <p className="text-xs text-[#78716C] mt-1">
            Signed in as <b>{roleState.teacher?.name || user.displayName || user.email}</b> · Manage only your assigned batches
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={loadBatchData} className="inline-flex items-center gap-1.5 text-xs font-semibold border border-[#E7E5E4] bg-white rounded-full px-4 py-2 hover:border-[#7B1E1E]">
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
          <Link
            to="/profile"
            onClick={() => clearActiveRole(user.uid)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold border border-[#E7E5E4] bg-white rounded-full px-4 py-2 hover:border-[#7B1E1E]"
          >
            Switch role
          </Link>
          <button onClick={() => signOutAndTrack(user)} className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#7B1E1E] border border-[#E7E5E4] bg-white rounded-full px-4 py-2 hover:border-[#7B1E1E]">
            <LogOut className="w-3.5 h-3.5" /> Log out
          </button>
        </div>
      </div>
      {canPreviewAsAdmin && !isListedTeacher && (
        <div className="mt-4 rounded-2xl border border-[#FDE68A] bg-[#FEF9C3]/60 px-4 py-2.5 text-xs text-[#854D0E] flex flex-wrap items-center justify-between gap-2">
          <span>Admin Preview Mode — you are viewing all batches because you opened Teacher View from Admin.</span>
          <Link to="/admin" className="font-semibold underline">Back to Admin →</Link>
        </div>
      )}

      {/* Batch Switcher */}
      {allowedBatches.length === 0 ? (
        <div className={`${CARD} p-8 mt-6 text-center text-sm text-[#78716C]`}>
          No batches are assigned to you yet. Ask Admin to assign batches under Admin → Teachers.
        </div>
      ) : (
        <>
          <div className="mt-5 flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-[#78716C] mr-1">Active batch:</span>
            {allowedBatches.map((b) => (
              <button
                key={b.id}
                onClick={() => setBatchId(b.id)}
                className={`text-xs font-semibold rounded-full px-4 py-2 ${
                  batchId === b.id ? "bg-[#0F766E] text-white" : "bg-white border border-[#E7E5E4] hover:border-[#0F766E]"
                }`}
              >
                Class {b.class_level} · {b.name}
              </button>
            ))}
          </div>

          <div className="flex gap-2 overflow-x-auto mt-5 mb-6 pb-1" style={{ scrollbarWidth: "none" }}>
            {TABS.map(([id, label, Icon]) => (
              <button
                key={id}
                onClick={() => setTab(id)}
                className={`shrink-0 inline-flex items-center gap-1.5 text-sm font-semibold rounded-full px-5 py-2 ${
                  tab === id ? "bg-[#7B1E1E] text-white" : "bg-white border border-[#E7E5E4] hover:border-[#7B1E1E]"
                }`}
              >
                <Icon className="w-4 h-4" /> {label}
              </button>
            ))}
          </div>

          {loadingData && <div className="text-xs text-[#78716C] mb-3">Refreshing batch data…</div>}

          {/* Classes tab */}
          {tab === "classes" && (
            <div className="space-y-5">
              <form onSubmit={saveClass} className={`${CARD} p-5 sm:p-6 space-y-3`}>
                <div className="flex items-center justify-between">
                  <div className="font-display font-bold text-lg">{editingClassId ? "Reschedule / Edit Class" : "Schedule a New Class"}</div>
                  {editingClassId && (
                    <button type="button" onClick={() => { setEditingClassId(null); setClassForm({ subject: "", title: "", description: "", youtubeUrl: "", scheduledAt: "", status: "scheduled" }); }} className="text-xs text-[#78716C] underline">
                      Cancel edit
                    </button>
                  )}
                </div>
                <div className="grid sm:grid-cols-2 gap-3">
                  <input className={INPUT} placeholder="Topic / Class Title" required value={classForm.title} onChange={(e) => setClassForm({ ...classForm, title: e.target.value })} />
                  <select className={INPUT} value={classForm.subject} onChange={(e) => setClassForm({ ...classForm, subject: e.target.value })}>
                    {subjectChoices.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                  <input type="datetime-local" className={INPUT} required value={classForm.scheduledAt} onChange={(e) => setClassForm({ ...classForm, scheduledAt: e.target.value })} />
                  <select className={INPUT} value={classForm.status} onChange={(e) => setClassForm({ ...classForm, status: e.target.value })}>
                    <option value="scheduled">Scheduled</option>
                    <option value="live">Live Now</option>
                    <option value="completed">Completed</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </div>
                <input className={INPUT} placeholder="YouTube Live / Recording URL (optional, https://...)" value={classForm.youtubeUrl} onChange={(e) => setClassForm({ ...classForm, youtubeUrl: e.target.value })} />
                <input className={INPUT} placeholder="Short note (optional)" value={classForm.description} onChange={(e) => setClassForm({ ...classForm, description: e.target.value })} />
                <button type="submit" className={BTN_ON}>
                  <Plus className="w-3.5 h-3.5 inline mr-1" /> {editingClassId ? "Save changes" : "Add class"}
                </button>
              </form>

              <div className="space-y-3">
                {classes.length === 0 ? (
                  <div className={`${CARD} p-8 text-center text-sm text-[#78716C]`}>No classes scheduled for this batch yet.</div>
                ) : (
                  classes.map((c) => (
                    <div key={c.id} className={`${CARD} p-5 flex flex-wrap items-start justify-between gap-3`}>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-display font-bold text-base">{c.title}</span>
                          <span className={`text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full ${STATUS_BADGE[c.status] || STATUS_BADGE.scheduled}`}>{c.status}</span>
                        </div>
                        <div className="text-xs text-[#78716C] mt-1">{c.subject} · {fmtScheduled(c.scheduledAt)}</div>
                        {c.description && <div className="text-xs text-[#57534E] mt-1">{c.description}</div>}
                      </div>
                      <div className="flex items-center gap-2">
                        <button onClick={() => startEditClass(c)} className={BTN}>Reschedule / Edit</button>
                        <button onClick={async () => { await deleteBatchClass(batchId, c.id); toast.success("Class removed"); loadBatchData(); }} className="text-[#78716C] hover:text-[#B91C1C]" aria-label="Delete class">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* Announcements tab */}
          {tab === "announcements" && (
            <div className="space-y-5">
              <form onSubmit={postAnn} className={`${CARD} p-5 sm:p-6 space-y-3`}>
                <div className="font-display font-bold text-lg">Post an announcement to this batch</div>
                <input className={INPUT} placeholder="Headline (e.g. Class timing changed to 7:30 PM)" required value={annForm.title} onChange={(e) => setAnnForm({ ...annForm, title: e.target.value })} />
                <textarea className={`${INPUT} resize-y`} rows={3} placeholder="Write details for your students..." required value={annForm.message} onChange={(e) => setAnnForm({ ...annForm, message: e.target.value })} />
                <button type="submit" className={BTN_ON}>Post notice</button>
              </form>
              <div className="space-y-3">
                {announcements.length === 0 ? (
                  <div className={`${CARD} p-8 text-center text-sm text-[#78716C]`}>No announcements yet.</div>
                ) : (
                  announcements.map((a) => (
                    <div key={a.id} className={`${CARD} p-5 flex items-start justify-between gap-3`}>
                      <div>
                        <div className="font-display font-bold">{a.title}</div>
                        <p className="text-sm text-[#57534E] mt-1">{a.message}</p>
                        <div className="text-[11px] text-[#78716C] mt-2">Posted by {a.teacherName} · {fmtTs(a.createdAt)}</div>
                      </div>
                      <button onClick={async () => { await deleteBatchAnnouncement(batchId, a.id); toast.success("Notice removed"); loadBatchData(); }} className="text-[#78716C] hover:text-[#B91C1C]" aria-label="Delete announcement">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* Doubts tab */}
          {tab === "doubts" && (
            <div className="space-y-4">
              <div className="flex gap-2">
                {[["open", "Unanswered"], ["answered", "Solved"], ["all", "All"]].map(([id, label]) => (
                  <button key={id} onClick={() => setDoubtFilter(id)} className={doubtFilter === id ? BTN_ON : BTN}>{label}</button>
                ))}
              </div>
              {shownDoubts.length === 0 ? (
                <div className={`${CARD} p-8 text-center text-sm text-[#78716C]`}>No doubts in this batch right now.</div>
              ) : (
                shownDoubts.map((d) => (
                  <div key={d.id} className={`${CARD} p-5 space-y-3`}>
                    <div className="text-xs text-[#78716C]">
                      <b>{d.studentName}</b>{d.studentId ? ` (${d.studentId})` : ""} · {d.subject || "General"} · {fmtTs(d.createdAt)}
                    </div>
                    <div className="text-sm font-medium text-[#292524]">{d.question}</div>
                    {d.answer && (
                      <div className="bg-[#CCFBF1]/50 rounded-xl p-3 text-sm">
                        <span className="text-[11px] font-semibold text-[#0F766E] uppercase block mb-0.5">Reply by {d.answeredBy || "Teacher"}</span>
                        {d.answer}
                      </div>
                    )}
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input className={INPUT} placeholder={d.answer ? "Update your reply..." : "Write a clear answer..."} value={drafts[d.id] || ""} onChange={(e) => setDrafts((p) => ({ ...p, [d.id]: e.target.value }))} />
                      <button onClick={() => replyDoubt(d.id)} disabled={!(drafts[d.id] || "").trim()} className={`${BTN_ON} shrink-0 px-5`}>Send reply</button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* Materials tab */}
          {tab === "materials" && (
            <div className="space-y-5">
              <form onSubmit={addMaterial} className={`${CARD} p-5 sm:p-6 space-y-3`}>
                <div className="font-display font-bold text-lg">Share Notes or Homework</div>
                <div className="grid sm:grid-cols-2 gap-3">
                  <input className={INPUT} placeholder="Title (e.g. Ch 1 Handwritten Notes)" required value={matForm.title} onChange={(e) => setMatForm({ ...matForm, title: e.target.value })} />
                  <select className={INPUT} value={matForm.subject} onChange={(e) => setMatForm({ ...matForm, subject: e.target.value })}>
                    {subjectChoices.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                  <select className={INPUT} value={matForm.kind} onChange={(e) => setMatForm({ ...matForm, kind: e.target.value })}>
                    <option value="notes">PDF Notes</option>
                    <option value="homework">Homework / DPP</option>
                  </select>
                  <input type="date" className={INPUT} value={matForm.dueDate} onChange={(e) => setMatForm({ ...matForm, dueDate: e.target.value })} />
                </div>
                <input className={INPUT} placeholder="Google Drive or resource link (https://...)" required value={matForm.url} onChange={(e) => setMatForm({ ...matForm, url: e.target.value })} />
                <button type="submit" className={BTN_ON}>Share with batch</button>
              </form>
              <div className="space-y-3">
                {materials.length === 0 ? (
                  <div className={`${CARD} p-8 text-center text-sm text-[#78716C]`}>No notes or homework shared yet.</div>
                ) : (
                  materials.map((m) => (
                    <div key={m.id} className={`${CARD} p-5 flex flex-wrap items-center justify-between gap-3`}>
                      <div>
                        <span className={`text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full mr-2 ${m.kind === "homework" ? "bg-[#FDE68A]/80 text-[#92400E]" : "bg-[#E0E7FF] text-[#3730A3]"}`}>
                          {m.kind}
                        </span>
                        <span className="font-semibold text-sm">{m.title}</span>
                        <div className="text-xs text-[#78716C] mt-1">{m.subject}{m.dueDate ? ` · Due ${m.dueDate}` : ""} · by {m.teacherName}</div>
                      </div>
                      <div className="flex items-center gap-3">
                        <a href={m.url} target="_blank" rel="noreferrer" className="text-xs font-semibold text-[#7B1E1E] hover:underline">Open →</a>
                        <button onClick={async () => { await deleteBatchMaterial(batchId, m.id); toast.success("Removed"); loadBatchData(); }} className="text-[#78716C] hover:text-[#B91C1C]" aria-label="Delete material">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* Limited PII-safe Students roster */}
          {tab === "students" && (
            <div className={`${CARD} overflow-hidden`}>
              <div className="p-4 bg-[#FAF9F6] border-b border-[#E7E5E4] text-xs text-[#78716C]">
                For student privacy, teachers see only Name, EduMotion ID, and Class (emails, phones, and payment records remain Admin-only).
              </div>
              {roster.length === 0 ? (
                <div className="p-8 text-center text-sm text-[#78716C]">No enrolled students in this batch yet.</div>
              ) : (
                <div className="divide-y divide-[#E7E5E4]">
                  {roster.map((r) => (
                    <div key={r.id} className="p-4 flex items-center justify-between gap-3">
                      <div>
                        <div className="font-semibold text-sm text-[#292524]">{r.studentName}</div>
                        <div className="text-xs text-[#78716C]">{r.optionLabel || `Class ${r.classLevel || "—"}`}</div>
                      </div>
                      <span className="font-mono-em text-xs bg-[#FDE68A]/50 text-[#7B1E1E] px-3 py-1 rounded-full">
                        {r.studentId || "EMX"}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
