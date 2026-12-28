import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Check,
  Copy,
  GraduationCap,
  LogIn,
  LogOut,
  MessageCircle,
  Pause,
  Pencil,
  Play,
  RefreshCw,
  Search,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import { api } from "@/lib/api";
import {
  answerDoubtRecord,
  deleteDoubtRecord,
  deleteTeacher,
  fetchAllDoubts,
  fetchAllEnrollments,
  fetchAllStudents,
  fetchAllTeachers,
  fetchAuthEvents,
  fmtTs,
  generateActivationCode,
  makeStudentId,
  setTeacherActive,
  syncAllBatchRosterContacts,
  updateEnrollmentDecision,
  upsertTeacher,
} from "@/lib/firestoreDb";

const CARD = "bg-white rounded-[20px] border border-[#E7E5E4] bento-shadow";
const BTN = "text-xs font-semibold rounded-full px-3.5 py-1.5 border border-[#E7E5E4] hover:border-[#7B1E1E]";
const BTN_ON = "text-xs font-semibold rounded-full px-3.5 py-1.5 bg-[#7B1E1E] text-white hover:bg-[#611717] disabled:opacity-60";
const STATUS_COLOR = {
  pending: "bg-[#FDE68A]/70 text-[#92400E]",
  accepted: "bg-[#CCFBF1] text-[#0F766E]",
  rejected: "bg-[#FEE2E2] text-[#B91C1C]",
  revoked: "bg-[#F5F5F4] text-[#57534E]",
};

function Avatar({ name, photoUrl }) {
  const letter = (name || "S").trim().charAt(0).toUpperCase();
  if (photoUrl) {
    return (
      <img
        src={photoUrl}
        alt={name}
        referrerPolicy="no-referrer"
        className="w-10 h-10 rounded-full object-cover bg-[#F5F5F4] shrink-0"
      />
    );
  }
  return (
    <div className="w-10 h-10 rounded-full bg-[#FDE68A] text-[#7B1E1E] font-display font-bold flex items-center justify-center shrink-0">
      {letter}
    </div>
  );
}

export function StudentsTab() {
  const [students, setStudents] = useState([]);
  const [enrollments, setEnrollments] = useState([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [s, e] = await Promise.all([fetchAllStudents(150), fetchAllEnrollments(200)]);
      setStudents(s);
      setEnrollments(e);
    } catch {
      setError("Could not load students list. Check your internet connection or admin access.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const batchesByUid = useMemo(() => {
    const map = {};
    for (const r of enrollments) {
      if (r.status === "accepted") {
        if (!map[r.uid]) map[r.uid] = [];
        map[r.uid].push(r.batchName);
      }
    }
    return map;
  }, [enrollments]);

  const onlineCount = students.filter((s) => s.status === "online").length;
  const totalLogins = students.reduce((acc, s) => acc + (Number(s.loginCount) || 0), 0);
  const enrolledStudentsCount = Object.keys(batchesByUid).length;

  const q = search.trim().toLowerCase();
  const filtered = students.filter((s) => {
    const sid = s.studentId || makeStudentId(s.uid);
    return (
      !q ||
      String(s.name || "").toLowerCase().includes(q) ||
      String(s.email || "").toLowerCase().includes(q) ||
      String(s.phone || "").toLowerCase().includes(q) ||
      String(sid).toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          ["Total students", students.length],
          ["Online now", onlineCount],
          ["Enrolled students", enrolledStudentsCount],
          ["Total logins", totalLogins],
        ].map(([label, val]) => (
          <div key={label} className={`${CARD} p-4 text-center`}>
            <div className="font-display text-2xl font-bold text-[#7B1E1E]">{val}</div>
            <div className="text-[11px] text-[#78716C]">{label}</div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="flex-1 min-w-[220px] flex items-center bg-white border border-[#E7E5E4] rounded-full px-4 py-2">
          <Search className="w-4 h-4 text-[#78716C] mr-2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, EMX ID, email, or phone..."
            className="flex-1 text-sm outline-none bg-transparent"
          />
        </div>
        <button onClick={load} className="inline-flex items-center gap-1.5 text-xs font-semibold rounded-full px-4 py-2.5 bg-white border border-[#E7E5E4] hover:border-[#7B1E1E]">
          <RefreshCw className="w-3.5 h-3.5" /> Refresh
        </button>
      </div>

      {error && <div className="text-sm text-[#B91C1C]">{error}</div>}
      {loading ? (
        <div className={`${CARD} p-8 text-center text-sm text-[#78716C]`}>Loading students...</div>
      ) : filtered.length === 0 ? (
        <div className={`${CARD} p-8 text-center text-sm text-[#78716C]`}>
          <Users className="w-8 h-8 mx-auto mb-2 text-[#A8A29E]" />
          No students have logged in yet. As soon as students sign in, their name, email, login/logout times, and batches will appear here automatically.
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((s) => {
            const batches = batchesByUid[s.uid] || [];
            return (
              <div key={s.id} className={`${CARD} p-5 flex flex-wrap items-start justify-between gap-4`}>
                <div className="flex items-start gap-3 min-w-0">
                  <Avatar name={s.name} photoUrl={s.photoUrl} />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-display font-bold text-base text-[#292524]">{s.name || "Student"}</span>
                      <span className="text-[10px] font-mono-em font-semibold px-2 py-0.5 rounded-full bg-[#FAF9F6] border border-[#E7E5E4] text-[#7B1E1E]">
                        {s.studentId || makeStudentId(s.uid)}
                      </span>
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-full uppercase ${
                          s.status === "online"
                            ? "bg-[#CCFBF1] text-[#0F766E]"
                            : "bg-[#F5F5F4] text-[#78716C]"
                        }`}
                      >
                        {s.status === "online" ? "Online" : "Offline"}
                      </span>
                    </div>
                    <div className="text-xs text-[#78716C] break-all">{s.email}</div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#57534E] mt-2">
                      <span>Joined: <b>{fmtTs(s.createdAt)}</b></span>
                      <span>Last login: <b>{fmtTs(s.lastLoginAt)}</b></span>
                      <span>Last logout: <b>{fmtTs(s.lastLogoutAt)}</b></span>
                      <span>Logins: <b>{s.loginCount || 0}</b></span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 mt-2">
                      {batches.length > 0 ? (
                        batches.map((b) => (
                          <span key={b} className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-[#FDE68A]/60 text-[#7B1E1E]">
                            {b}
                          </span>
                        ))
                      ) : (
                        <span className="text-[11px] text-[#78716C]">No active batch yet</span>
                      )}
                    </div>
                  </div>
                </div>
                {s.phone && (
                  <a
                    href={`https://wa.me/${s.phone.replace(/\D/g, "")}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F766E] border border-[#0F766E]/40 rounded-full px-3 py-1.5 hover:bg-[#CCFBF1]/40"
                  >
                    <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
                  </a>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function ActivityTab() {
  const [events, setEvents] = useState([]);
  const [filter, setFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setEvents(await fetchAuthEvents(150));
    } catch {
      setError("Could not load login/logout activity.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const shown = events.filter((e) => filter === "all" || e.event === filter);

  const meta = (ev) => {
    if (ev === "signup") return { label: "Signed up", icon: UserPlus, cls: "bg-[#E0E7FF] text-[#3730A3]" };
    if (ev === "logout") return { label: "Logged out", icon: LogOut, cls: "bg-[#FEE2E2] text-[#B91C1C]" };
    return { label: "Logged in", icon: LogIn, cls: "bg-[#CCFBF1] text-[#0F766E]" };
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {[["all", "All"], ["signup", "Signups"], ["login", "Logins"], ["logout", "Logouts"]].map(([id, label]) => (
            <button key={id} onClick={() => setFilter(id)} className={filter === id ? BTN_ON : BTN}>
              {label}
            </button>
          ))}
        </div>
        <button onClick={load} className="inline-flex items-center gap-1.5 text-xs font-semibold rounded-full px-4 py-2 bg-white border border-[#E7E5E4] hover:border-[#7B1E1E]">
          <RefreshCw className="w-3.5 h-3.5" /> Refresh
        </button>
      </div>

      {error && <div className="text-sm text-[#B91C1C]">{error}</div>}
      {loading ? (
        <div className={`${CARD} p-8 text-center text-sm text-[#78716C]`}>Loading activity...</div>
      ) : shown.length === 0 ? (
        <div className={`${CARD} p-8 text-center text-sm text-[#78716C]`}>No login or logout events recorded yet.</div>
      ) : (
        <div className={`${CARD} divide-y divide-[#E7E5E4]`}>
          {shown.map((e) => {
            const m = meta(e.event);
            const Icon = m.icon;
            return (
              <div key={e.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${m.cls}`}>
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#292524]">
                      {e.name || "Student"}{" "}
                      <span className="font-normal text-[#78716C]">({e.email})</span>
                    </div>
                    <div className="text-xs text-[#78716C] mt-0.5">
                      {m.label} · {e.device || "Web"}
                    </div>
                  </div>
                </div>
                <div className="text-xs font-mono-em text-[#57534E] whitespace-nowrap">
                  {fmtTs(e.createdAt)}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function FirestoreEnrollmentsTab() {
  const [rows, setRows] = useState([]);
  const [filter, setFilter] = useState("pending");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(null);
  const [copied, setCopied] = useState(null);
  const [err, setErr] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setErr("");
    try {
      setRows(await fetchAllEnrollments(150));
    } catch {
      setErr("Could not load enrolments.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const counts = useMemo(
    () => rows.reduce((a, r) => ({ ...a, [r.status]: (a[r.status] || 0) + 1 }), {}),
    [rows]
  );
  const shown = rows.filter((r) => filter === "all" || r.status === filter);

  const decide = async (row, status) => {
    setBusy(row.id);
    setErr("");
    try {
      const activationCode =
        status === "accepted"
          ? row.activationCode || (await generateActivationCode())
          : row.activationCode || "";
      await updateEnrollmentDecision(row, { status, activationCode, adminNote: row.adminNote || "" });
      await load();
    } catch {
      setErr("Failed to update enrolment status.");
    } finally {
      setBusy(null);
    }
  };

  const copyMsg = async (r) => {
    const text = `Hi ${r.studentName}, your enrolment in ${r.batchName}${r.optionLabel ? ` (${r.optionLabel})` : ""} is confirmed!\n\n1. Open ${window.location.origin}/portal\n2. Log in with ${r.email}\n3. Your activation code: ${r.activationCode || "Active"}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(r.id);
      setTimeout(() => setCopied(null), 1800);
    } catch { /* ignore */ }
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          ["Pending", counts.pending || 0],
          ["Accepted", counts.accepted || 0],
          ["Rejected", counts.rejected || 0],
          ["Total", rows.length],
        ].map(([l, n]) => (
          <div key={l} className={`${CARD} p-4 text-center`}>
            <div className="font-display text-2xl font-bold text-[#7B1E1E]">{n}</div>
            <div className="text-[11px] text-[#78716C]">{l}</div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          {["pending", "accepted", "rejected", "revoked", "all"].map((s) => (
            <button key={s} onClick={() => setFilter(s)} className={filter === s ? BTN_ON : BTN}>
              {s[0].toUpperCase() + s.slice(1)}
            </button>
          ))}
        </div>
        <button onClick={load} className="inline-flex items-center gap-1.5 text-xs font-semibold rounded-full px-4 py-2 bg-white border border-[#E7E5E4] hover:border-[#7B1E1E]">
          <RefreshCw className="w-3.5 h-3.5" /> Refresh
        </button>
      </div>

      {err && <div className="text-sm text-[#B91C1C]">{err}</div>}
      {loading ? (
        <div className={`${CARD} p-8 text-center text-sm text-[#78716C]`}>Loading enrolments...</div>
      ) : shown.length === 0 ? (
        <div className={`${CARD} p-8 text-center text-sm text-[#78716C]`}>No enrolments in this filter yet.</div>
      ) : (
        <div className="space-y-3">
          {shown.map((r) => (
            <div key={r.id} className={`${CARD} p-5`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-display font-bold text-lg">{r.studentName}</span>
                    <span className="text-[10px] font-mono-em font-semibold px-2 py-0.5 rounded-full bg-[#FAF9F6] border border-[#E7E5E4] text-[#7B1E1E]">
                      {r.studentId || makeStudentId(r.uid)}
                    </span>
                  </div>
                  <div className="text-xs text-[#78716C] mt-0.5">
                    {r.batchName}{r.optionLabel ? ` · ${r.optionLabel}` : ""}
                  </div>
                  <div className="text-xs text-[#57534E] mt-1">
                    {r.email}{r.phone ? ` · ${r.phone}` : ""}
                  </div>
                  {r.utr && <div className="text-xs font-mono-em text-[#57534E] mt-1">UTR: {r.utr}</div>}
                  {r.activationCode && (
                    <div className="text-xs font-mono-em text-[#0F766E] mt-1">Code: <b>{r.activationCode}</b></div>
                  )}
                  <div className="text-[11px] text-[#78716C] mt-1">Applied: {fmtTs(r.createdAt)}</div>
                </div>
                <span className={`text-[10px] font-semibold uppercase px-2.5 py-1 rounded-full ${STATUS_COLOR[r.status] || STATUS_COLOR.pending}`}>
                  {r.status}
                </span>
              </div>

              <div className="flex flex-wrap gap-2 mt-4">
                {r.status !== "accepted" && (
                  <button disabled={busy === r.id} onClick={() => decide(r, "accepted")} className={BTN_ON}>
                    Approve &amp; generate code
                  </button>
                )}
                {r.status === "pending" && (
                  <button disabled={busy === r.id} onClick={() => decide(r, "rejected")} className={BTN}>
                    Reject
                  </button>
                )}
                {r.status === "accepted" && (
                  <>
                    <button onClick={() => copyMsg(r)} className="inline-flex items-center gap-1 text-xs font-semibold rounded-full px-3.5 py-1.5 border border-[#0F766E]/40 text-[#0F766E] hover:bg-[#CCFBF1]/40">
                      {copied === r.id ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      {copied === r.id ? "Copied" : "Copy message"}
                    </button>
                    <button disabled={busy === r.id} onClick={() => decide(r, "revoked")} className={BTN}>
                      Revoke
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function FirestoreDoubtsTab({ user }) {
  const [rows, setRows] = useState([]);
  const [filter, setFilter] = useState("open");
  const [drafts, setDrafts] = useState({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(null);
  const [err, setErr] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setErr("");
    try {
      setRows(await fetchAllDoubts(150));
    } catch {
      setErr("Could not load doubts.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const shown = rows.filter((d) => filter === "all" || d.status === filter);

  const sendReply = async (id) => {
    const answer = (drafts[id] || "").trim();
    if (!answer) return;
    setBusy(id);
    setErr("");
    try {
      await answerDoubtRecord(id, { answer, answeredBy: user?.displayName || user?.email || "Admin" });
      setDrafts((p) => ({ ...p, [id]: "" }));
      await load();
    } catch {
      setErr("Could not save reply.");
    } finally {
      setBusy(null);
    }
  };

  const remove = async (id) => {
    setBusy(id);
    try {
      await deleteDoubtRecord(id);
      await load();
    } catch {
      setErr("Could not delete doubt.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2">
          {[["open", "Unanswered"], ["answered", "Answered"], ["all", "All"]].map(([id, label]) => (
            <button key={id} onClick={() => setFilter(id)} className={filter === id ? BTN_ON : BTN}>
              {label}
            </button>
          ))}
        </div>
        <button onClick={load} className="inline-flex items-center gap-1.5 text-xs font-semibold rounded-full px-4 py-2 bg-white border border-[#E7E5E4] hover:border-[#7B1E1E]">
          <RefreshCw className="w-3.5 h-3.5" /> Refresh
        </button>
      </div>

      {err && <div className="text-sm text-[#B91C1C]">{err}</div>}
      {loading ? (
        <div className={`${CARD} p-8 text-center text-sm text-[#78716C]`}>Loading doubts...</div>
      ) : shown.length === 0 ? (
        <div className={`${CARD} p-8 text-center text-sm text-[#78716C]`}>No doubts here yet.</div>
      ) : (
        <div className="space-y-3">
          {shown.map((d) => (
            <div key={d.id} className={`${CARD} p-5 space-y-3`}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-xs text-[#78716C]">
                    <b>{d.studentName}</b> · {d.email}{d.chapterName ? ` · ${d.chapterName}` : ""} · {fmtTs(d.createdAt)}
                  </div>
                  <div className="text-sm font-medium mt-1 text-[#292524]">{d.question}</div>
                </div>
                <button disabled={busy === d.id} onClick={() => remove(d.id)} className="text-[#78716C] hover:text-[#B91C1C]" aria-label="Delete doubt">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
              {d.answer && (
                <div className="text-sm bg-[#CCFBF1]/50 rounded-xl p-3">
                  <span className="text-[11px] font-semibold text-[#0F766E] uppercase block mb-0.5">
                    Reply{d.answeredBy ? ` by ${d.answeredBy}` : ""}
                  </span>
                  {d.answer}
                </div>
              )}
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  className="flex-1 border border-[#E7E5E4] rounded-2xl px-4 py-2 text-sm outline-none focus:border-[#7B1E1E]"
                  placeholder={d.answer ? "Update reply..." : "Write a clear reply for this student..."}
                  value={drafts[d.id] || ""}
                  onChange={(e) => setDrafts((p) => ({ ...p, [d.id]: e.target.value }))}
                />
                <button
                  disabled={busy === d.id || !(drafts[d.id] || "").trim()}
                  onClick={() => sendReply(d.id)}
                  className={`${BTN_ON} shrink-0 px-5 py-2.5`}
                >
                  {busy === d.id ? "Saving..." : "Send reply"}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const INPUT_CLS = "w-full border border-[#E7E5E4] rounded-2xl px-4 py-2.5 text-sm outline-none focus:border-[#7B1E1E] bg-white";

export function TeachersTab() {
  const [teachers, setTeachers] = useState([]);
  const [batches, setBatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [syncingContacts, setSyncingContacts] = useState(false);
  const [err, setErr] = useState("");
  const [okMsg, setOkMsg] = useState("");
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({
    name: "",
    email: "",
    batchIds: [],
    subjectsText: "",
    active: true,
  });

  const load = useCallback(async () => {
    setLoading(true);
    setErr("");
    try {
      const [tRes, bRes] = await Promise.allSettled([
        fetchAllTeachers(),
        api.get("/live/batches"),
      ]);
      if (tRes.status === "fulfilled") setTeachers(tRes.value);
      else setErr("Could not load teachers list.");
      if (bRes.status === "fulfilled") setBatches(bRes.value?.data || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const batchMap = useMemo(() => {
    const m = {};
    for (const b of batches) m[b.id] = b;
    return m;
  }, [batches]);

  const toggleBatch = (id) => {
    setForm((p) => ({
      ...p,
      batchIds: p.batchIds.includes(id)
        ? p.batchIds.filter((x) => x !== id)
        : [...p.batchIds, id],
    }));
  };

  const resetForm = () => {
    setEditing(false);
    setForm({ name: "", email: "", batchIds: [], subjectsText: "", active: true });
  };

  const submit = async (e) => {
    e.preventDefault();
    setErr("");
    setOkMsg("");
    const subjects = form.subjectsText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    setBusy(true);
    try {
      await upsertTeacher({
        email: form.email,
        name: form.name,
        batchIds: form.batchIds,
        subjects,
        active: form.active,
      });
      setOkMsg(editing ? "Teacher updated." : "Teacher added! They can now sign in at /teacher with that Gmail.");
      resetForm();
      await load();
    } catch (error) {
      setErr(error?.message?.startsWith("{") ? "Could not save teacher. Check admin permissions." : error.message || "Could not save teacher.");
    } finally {
      setBusy(false);
    }
  };

  const startEdit = (t) => {
    setEditing(true);
    setErr("");
    setOkMsg("");
    setForm({
      name: t.name || "",
      email: t.email || "",
      batchIds: Array.isArray(t.batchIds) ? t.batchIds : [],
      subjectsText: Array.isArray(t.subjects) ? t.subjects.join(", ") : "",
      active: t.active !== false,
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const toggleActive = async (t) => {
    setBusy(true);
    setErr("");
    try {
      await setTeacherActive(t.id, !(t.active !== false));
      await load();
    } catch {
      setErr("Could not update teacher status.");
    } finally {
      setBusy(false);
    }
  };

  const remove = async (t) => {
    setBusy(true);
    setErr("");
    try {
      await deleteTeacher(t.id);
      if (editing && form.email.toLowerCase() === String(t.email || "").toLowerCase()) resetForm();
      await load();
    } catch {
      setErr("Could not remove teacher.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <form onSubmit={submit} className={`${CARD} p-5 space-y-4`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="font-display font-bold text-lg flex items-center gap-2">
              <GraduationCap className="w-5 h-5 text-[#7B1E1E]" />
              {editing ? "Edit teacher access" : "Add a restricted teacher"}
            </div>
            <p className="text-xs text-[#78716C] mt-0.5">
              Teachers only see their assigned batches, subjects, doubts, and enrolled students (with contact info for coordination — never payment records or other batches).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={syncingContacts}
              onClick={async () => {
                setSyncingContacts(true);
                setErr("");
                setOkMsg("");
                try {
                  const count = await syncAllBatchRosterContacts();
                  setOkMsg(`Synced contact info for ${count} batch roster student record(s).`);
                } catch {
                  setErr("Could not sync student contacts right now.");
                } finally {
                  setSyncingContacts(false);
                }
              }}
              className={BTN}
            >
              {syncingContacts ? "Syncing…" : "Sync Student Contacts"}
            </button>
            {editing && (
              <button type="button" onClick={resetForm} className={BTN}>
                Cancel edit
              </button>
            )}
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-3">
          <input
            className={INPUT_CLS}
            placeholder="Teacher name, e.g. Priya Ma'am"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            required
          />
          <input
            type="email"
            className={INPUT_CLS}
            placeholder="Teacher Gmail (must use Google Sign-In)"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            disabled={editing}
            required
          />
        </div>

        <div>
          <div className="text-xs font-semibold text-[#57534E] mb-2">Assign batches</div>
          {batches.length === 0 ? (
            <div className="text-xs text-[#78716C]">No batches loaded yet.</div>
          ) : (
            <div className="grid sm:grid-cols-2 gap-2">
              {batches.map((b) => {
                const checked = form.batchIds.includes(b.id);
                return (
                  <label
                    key={b.id}
                    className={`flex items-center gap-2.5 text-sm rounded-2xl border px-3.5 py-2.5 cursor-pointer transition-colors ${
                      checked ? "border-[#7B1E1E] bg-[#7B1E1E]/5 text-[#7B1E1E] font-medium" : "border-[#E7E5E4] bg-white hover:border-[#A8A29E]"
                    }`}
                  >
                    <input
                      type="checkbox"
                      className="accent-[#7B1E1E]"
                      checked={checked}
                      onChange={() => toggleBatch(b.id)}
                    />
                    <span className="truncate">Class {b.class_level} · {b.name}</span>
                  </label>
                );
              })}
            </div>
          )}
        </div>

        <input
          className={INPUT_CLS}
          placeholder="Subjects (comma-separated), e.g. Economics, Political Science"
          value={form.subjectsText}
          onChange={(e) => setForm({ ...form, subjectsText: e.target.value })}
          required
        />

        {err && <div className="text-sm text-[#B91C1C]">{err}</div>}
        {okMsg && <div className="text-sm text-[#0F766E]">{okMsg}</div>}

        <button disabled={busy} className={`${BTN_ON} px-6 py-2.5`}>
          {busy ? "Saving..." : editing ? "Save teacher changes" : "Grant teacher access"}
        </button>
      </form>

      <div className="flex items-center justify-between">
        <div className="text-xs uppercase tracking-[0.15em] font-mono-em text-[#78716C]">
          Active &amp; Paused Teachers ({teachers.length})
        </div>
        <button onClick={load} className="inline-flex items-center gap-1.5 text-xs font-semibold rounded-full px-4 py-2 bg-white border border-[#E7E5E4] hover:border-[#7B1E1E]">
          <RefreshCw className="w-3.5 h-3.5" /> Refresh
        </button>
      </div>

      {loading ? (
        <div className={`${CARD} p-8 text-center text-sm text-[#78716C]`}>Loading teachers...</div>
      ) : teachers.length === 0 ? (
        <div className={`${CARD} p-8 text-center text-sm text-[#78716C]`}>
          No teachers added yet. Add a teacher Gmail above to give them restricted batch access at <b>/teacher</b>.
        </div>
      ) : (
        <div className="space-y-3">
          {teachers.map((t) => {
            const isActive = t.active !== false;
            return (
              <div key={t.id} className={`${CARD} p-5 flex flex-wrap items-start justify-between gap-4`}>
                <div className="min-w-0 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-display font-bold text-base text-[#292524]">{t.name || "Teacher"}</span>
                    <span
                      className={`text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full ${
                        isActive ? "bg-[#CCFBF1] text-[#0F766E]" : "bg-[#F5F5F4] text-[#78716C]"
                      }`}
                    >
                      {isActive ? "Active" : "Paused"}
                    </span>
                  </div>
                  <div className="text-xs text-[#78716C] break-all">{t.email}</div>
                  <div className="flex flex-wrap gap-1.5">
                    {(t.batchIds || []).map((bid) => (
                      <span key={bid} className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-[#FDE68A]/60 text-[#7B1E1E]">
                        {batchMap[bid] ? `Class ${batchMap[bid].class_level} · ${batchMap[bid].name}` : bid}
                      </span>
                    ))}
                  </div>
                  {(t.subjects || []).length > 0 && (
                    <div className="text-xs text-[#57534E]">
                      Subjects: <b>{t.subjects.join(", ")}</b>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => startEdit(t)} className={`${BTN} inline-flex items-center gap-1`}>
                    <Pencil className="w-3.5 h-3.5" /> Edit
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => toggleActive(t)}
                    className={`${BTN} inline-flex items-center gap-1`}
                  >
                    {isActive ? <><Pause className="w-3.5 h-3.5" /> Pause</> : <><Play className="w-3.5 h-3.5" /> Resume</>}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => remove(t)}
                    className={`${BTN} text-[#B91C1C] inline-flex items-center gap-1`}
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Remove
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

