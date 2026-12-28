import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Bell,
  CalendarClock,
  ExternalLink,
  FileText,
  GraduationCap,
  IdCard,
  Key,
  PlayCircle,
  ShieldCheck,
} from "lucide-react";
import { useAuth } from "@/lib/useAuth";
import { InlineLogin } from "@/components/DoubtBox";
import RoleSelector from "@/components/RoleSelector";
import {
  fetchBatchAnnouncements,
  fetchBatchClasses,
  fetchBatchMaterials,
  fetchMyEnrollments,
  fmtScheduled,
  fmtTs,
  getMyTeacherProfile,
  signOutAndTrack,
} from "@/lib/firestoreDb";
import { clearActiveRole, useActiveRole } from "@/lib/roleMode";
import { errText, pget, ppost } from "@/lib/portalApi";

const CARD = "bg-white rounded-[20px] border border-[#E7E5E4] bento-shadow";
const CLASS_STATUS_CLS = {
  scheduled: "bg-[#FDE68A]/70 text-[#92400E]",
  live: "bg-[#FEE2E2] text-[#B91C1C]",
  completed: "bg-[#CCFBF1] text-[#0F766E]",
  cancelled: "bg-[#F5F5F4] text-[#78716C]",
};

function isSafeHttpUrl(url) {
  return typeof url === "string" && /^https?:\/\//i.test(url.trim());
}

export default function Portal() {
  const user = useAuth();
  const activeRole = useActiveRole(user);
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  const [fsEnrollments, setFsEnrollments] = useState([]);
  const [teacherProfile, setTeacherProfile] = useState(null);
  const [batchFeed, setBatchFeed] = useState({});
  const [feedLoading, setFeedLoading] = useState(false);

  const load = useCallback(async () => {
    const [meRes, fsRes, teacherRes] = await Promise.allSettled([
      pget(user, "/portal/me"),
      fetchMyEnrollments(user.uid),
      getMyTeacherProfile(user),
    ]);
    setData(meRes.status === "fulfilled" ? meRes.value : { memberships: [], is_admin: false });
    const enrollments = fsRes.status === "fulfilled" ? fsRes.value : [];
    setFsEnrollments(enrollments);
    setTeacherProfile(teacherRes.status === "fulfilled" ? teacherRes.value : null);

    const accepted = enrollments.filter((r) => r.status === "accepted" && r.batchId);
    const uniqueBatchIds = [...new Set(accepted.map((r) => r.batchId))];
    if (uniqueBatchIds.length === 0) {
      setBatchFeed({});
      return;
    }
    setFeedLoading(true);
    try {
      const next = {};
      await Promise.all(
        uniqueBatchIds.map(async (bid) => {
          const [cRes, aRes, mRes] = await Promise.allSettled([
            fetchBatchClasses(bid),
            fetchBatchAnnouncements(bid),
            fetchBatchMaterials(bid),
          ]);
          next[bid] = {
            classes: cRes.status === "fulfilled" ? cRes.value : [],
            announcements: aRes.status === "fulfilled" ? aRes.value : [],
            materials: mRes.status === "fulfilled" ? mRes.value : [],
          };
        })
      );
      setBatchFeed(next);
    } finally {
      setFeedLoading(false);
    }
  }, [user]);

  useEffect(() => { if (user && activeRole === "student") load(); }, [user, activeRole, load]);

  useEffect(() => {
    if (user && activeRole === "teacher") {
      navigate("/teacher", { replace: true });
    }
  }, [user, activeRole, navigate]);

  useEffect(() => {
    if (activeRole === "student" && data && !data.is_admin && data.memberships.length === 1 && !fsEnrollments.some((r) => r.status === "accepted")) {
      navigate(`/portal/${data.memberships[0].batch_id}`, { replace: true });
    }
  }, [activeRole, data, fsEnrollments, navigate]);

  const acceptedBatches = useMemo(() => {
    const map = {};
    for (const r of fsEnrollments) {
      if (r.status === "accepted" && r.batchId && !map[r.batchId]) {
        map[r.batchId] = r;
      }
    }
    return Object.values(map);
  }, [fsEnrollments]);

  const activate = async (e) => {
    e.preventDefault();
    setBusy(true);
    setMsg("");
    try { await ppost(user, "/portal/activate", { code }); setCode(""); await load(); }
    catch (err) { setMsg(errText(err)); }
    finally { setBusy(false); }
  };

  if (user === undefined) return null;

  if (user && !activeRole) {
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

  return (
    <div className="max-w-3xl mx-auto px-6 py-10" data-testid="portal-page">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-xs uppercase tracking-[0.2em] font-mono-em text-[#78716C]">Student portal</div>
          <h1 className="font-display text-4xl font-bold mt-2">My Batch</h1>
        </div>
        {user && (
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/profile"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#7B1E1E] border border-[#E7E5E4] rounded-full px-4 py-1.5 hover:border-[#7B1E1E]"
            >
              <IdCard className="w-3.5 h-3.5" /> Digital Student ID
            </Link>
            <button onClick={() => signOutAndTrack(user)} className="text-xs font-semibold text-[#7B1E1E] border border-[#E7E5E4] rounded-full px-4 py-1.5 hover:border-[#7B1E1E]">
              Log out
            </button>
          </div>
        )}
      </div>

      {!user ? (
        <div className={`${CARD} p-6 mt-8`}>
          <InlineLogin message="Log in with the account you'll use for classes. New here? Sign in with Google in one tap." />
        </div>
      ) : activeRole === "admin" ? (
        <div className={`${CARD} p-6 mt-8 flex flex-wrap items-center justify-between gap-4`}>
          <div>
            <div className="font-display font-bold text-lg text-[#292524]">Signed in as Admin</div>
            <p className="text-sm text-[#78716C] mt-0.5">Open the Admin Control Panel or switch to Student mode.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to="/admin" className="inline-flex items-center gap-1.5 text-xs font-semibold bg-[#7B1E1E] text-white rounded-full px-5 py-2.5">
              <ShieldCheck className="w-3.5 h-3.5" /> Open Admin Panel →
            </Link>
            <button onClick={() => clearActiveRole(user.uid)} className="text-xs font-semibold border border-[#E7E5E4] rounded-full px-4 py-2.5 hover:border-[#7B1E1E]">
              Switch role
            </button>
          </div>
        </div>
      ) : !data ? null : (
        <>
          {activeRole === "teacher" && teacherProfile && (
            <div className="flex flex-wrap gap-3 mt-5">
              <Link
                to="/teacher"
                className="inline-flex items-center gap-1.5 text-xs font-semibold bg-[#FDE68A]/70 text-[#7B1E1E] rounded-full px-4 py-2 hover:bg-[#FDE68A]"
              >
                <GraduationCap className="w-3.5 h-3.5" /> Teacher Workspace →
              </Link>
            </div>
          )}

          {fsEnrollments.length > 0 && (
            <div className="mt-6 space-y-2">
              <div className="text-xs uppercase tracking-[0.15em] font-mono-em text-[#78716C]">Your Batch Requests</div>
              {fsEnrollments.map((r) => (
                <div key={r.id} className={`${CARD} p-4 flex flex-wrap items-center justify-between gap-2`}>
                  <div>
                    <div className="font-display font-bold">{r.batchName}</div>
                    <div className="text-xs text-[#78716C]">
                      {r.optionLabel ? `${r.optionLabel} · ` : ""}Status: <b className="capitalize">{r.status}</b>
                      {r.activationCode ? ` · Code: ${r.activationCode}` : ""}
                    </div>
                  </div>
                  <span className={`text-[10px] uppercase font-semibold px-2.5 py-1 rounded-full ${r.status === "accepted" ? "bg-[#CCFBF1] text-[#0F766E]" : r.status === "rejected" ? "bg-[#FEE2E2] text-[#B91C1C]" : "bg-[#FDE68A]/70 text-[#92400E]"}`}>
                    {r.status}
                  </span>
                </div>
              ))}
            </div>
          )}

          {acceptedBatches.length > 0 && (
            <div className="mt-8 space-y-6">
              <div className="text-xs uppercase tracking-[0.15em] font-mono-em text-[#78716C]">
                Live Batch Updates
              </div>
              {feedLoading ? (
                <div className={`${CARD} p-6 text-center text-sm text-[#78716C]`}>Loading classes &amp; updates...</div>
              ) : (
                acceptedBatches.map((b) => {
                  const feed = batchFeed[b.batchId] || { classes: [], announcements: [], materials: [] };
                  const hasAny =
                    feed.announcements.length > 0 ||
                    feed.classes.length > 0 ||
                    feed.materials.length > 0;
                  return (
                    <div key={b.batchId} className={`${CARD} p-6 space-y-5`}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="text-[11px] font-mono-em uppercase tracking-[0.12em] text-[#78716C]">
                            Active Batch{b.classLevel ? ` · Class ${b.classLevel}` : ""}
                          </div>
                          <h2 className="font-display text-xl font-bold text-[#292524]">{b.batchName}</h2>
                        </div>
                        <Link
                          to="/profile"
                          className="text-xs font-semibold text-[#7B1E1E] hover:underline"
                        >
                          Ask a doubt →
                        </Link>
                      </div>

                      {!hasAny && (
                        <div className="text-sm text-[#78716C]">
                          Your teachers haven&apos;t posted classes, notices, or homework for this batch yet. Check back soon!
                        </div>
                      )}

                      {feed.announcements.length > 0 && (
                        <div className="space-y-2">
                          <div className="text-xs font-semibold text-[#57534E] flex items-center gap-1.5">
                            <Bell className="w-3.5 h-3.5 text-[#7B1E1E]" /> Announcements
                          </div>
                          {feed.announcements.slice(0, 5).map((a) => (
                            <div key={a.id} className="rounded-2xl bg-[#FAF9F6] border border-[#E7E5E4] p-3.5">
                              <div className="flex flex-wrap items-baseline justify-between gap-2">
                                <div className="font-semibold text-sm text-[#292524]">{a.title}</div>
                                <div className="text-[11px] text-[#78716C]">{fmtTs(a.createdAt)}</div>
                              </div>
                              {a.message && <p className="text-xs text-[#57534E] mt-1 whitespace-pre-line">{a.message}</p>}
                              {a.teacherName && <div className="text-[11px] text-[#78716C] mt-1.5">— {a.teacherName}</div>}
                            </div>
                          ))}
                        </div>
                      )}

                      {feed.classes.length > 0 && (
                        <div className="space-y-2">
                          <div className="text-xs font-semibold text-[#57534E] flex items-center gap-1.5">
                            <CalendarClock className="w-3.5 h-3.5 text-[#7B1E1E]" /> Class Schedule
                          </div>
                          {feed.classes.map((c) => (
                            <div key={c.id} className="rounded-2xl border border-[#E7E5E4] p-3.5 flex flex-wrap items-center justify-between gap-3">
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-semibold text-sm text-[#292524]">{c.title}</span>
                                  <span className={`text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full ${CLASS_STATUS_CLS[c.status] || CLASS_STATUS_CLS.scheduled}`}>
                                    {c.status || "scheduled"}
                                  </span>
                                </div>
                                <div className="text-xs text-[#78716C] mt-0.5">
                                  {c.subject} · {fmtScheduled(c.scheduledAt)}
                                  {c.teacherName ? ` · ${c.teacherName}` : ""}
                                </div>
                                {c.description && <div className="text-xs text-[#57534E] mt-1">{c.description}</div>}
                              </div>
                              {isSafeHttpUrl(c.youtubeUrl) && (
                                <a
                                  href={c.youtubeUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1.5 text-xs font-semibold rounded-full px-3.5 py-2 bg-[#7B1E1E] text-white hover:bg-[#611717] shrink-0"
                                >
                                  <PlayCircle className="w-3.5 h-3.5" /> Join / Watch
                                </a>
                              )}
                            </div>
                          ))}
                        </div>
                      )}

                      {feed.materials.length > 0 && (
                        <div className="space-y-2">
                          <div className="text-xs font-semibold text-[#57534E] flex items-center gap-1.5">
                            <FileText className="w-3.5 h-3.5 text-[#7B1E1E]" /> Notes &amp; Homework
                          </div>
                          {feed.materials.map((m) => (
                            <div key={m.id} className="rounded-2xl border border-[#E7E5E4] p-3.5 flex flex-wrap items-center justify-between gap-3">
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-semibold text-sm text-[#292524]">{m.title}</span>
                                  <span className={`text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full ${m.kind === "homework" ? "bg-[#FDE68A]/70 text-[#92400E]" : "bg-[#E0E7FF] text-[#3730A3]"}`}>
                                    {m.kind === "homework" ? "Homework" : "Notes"}
                                  </span>
                                </div>
                                <div className="text-xs text-[#78716C] mt-0.5">
                                  {m.subject}
                                  {m.dueDate ? ` · Due: ${m.dueDate}` : ""}
                                  {m.teacherName ? ` · ${m.teacherName}` : ""}
                                </div>
                              </div>
                              {isSafeHttpUrl(m.url) && (
                                <a
                                  href={m.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-xs font-semibold rounded-full px-3.5 py-2 border border-[#7B1E1E]/40 text-[#7B1E1E] hover:bg-[#7B1E1E]/5 shrink-0"
                                >
                                  Open <ExternalLink className="w-3.5 h-3.5" />
                                </a>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}

          {data.memberships.length > 0 && (
            <div className="grid sm:grid-cols-2 gap-4 mt-8">
              {data.memberships.map((m) => (
                <Link key={m.batch_id} to={`/portal/${m.batch_id}`} className={`${CARD} p-6 hover:-translate-y-1 transition-transform`}>
                  <div className="text-xs font-mono-em uppercase tracking-[0.15em] text-[#78716C]">Class {m.class_level}{m.option_label ? ` · ${m.option_label}` : ""}</div>
                  <div className="font-display text-xl font-bold mt-1">{m.batch_name}</div>
                  <div className="text-sm text-[#78716C] mt-1">{m.student_name}</div>
                  <ArrowRight className="w-5 h-5 mt-4 text-[#7B1E1E]" />
                </Link>
              ))}
            </div>
          )}

          <div className={`${CARD} p-6 md:p-8 mt-8`}>
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#FDE68A] flex items-center justify-center"><Key className="w-5 h-5 text-[#7B1E1E]" /></div>
              <div>
                <div className="font-display font-bold text-lg">{data.memberships.length ? "Add another batch" : "Activate your batch"}</div>
                <div className="text-xs text-[#78716C]">Enter the 8-character code we sent you after your payment was verified.</div>
              </div>
            </div>
            <form onSubmit={activate} className="mt-5 flex flex-col sm:flex-row gap-3">
              <input
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="e.g. K7M2X9QD"
                maxLength={12}
                required
                className="flex-1 border border-[#E7E5E4] rounded-full px-5 py-3 text-sm font-mono-em tracking-widest outline-none focus:border-[#7B1E1E]"
              />
              <button type="submit" disabled={busy} className="bg-[#7B1E1E] hover:bg-[#611717] disabled:opacity-60 text-white font-semibold rounded-full px-7 py-3">
                {busy ? "Checking..." : "Activate"}
              </button>
            </form>
            {msg && <div className="text-sm text-[#B91C1C] mt-3">{msg}</div>}
            {!data.memberships.length && acceptedBatches.length === 0 && (
              <p className="text-sm text-[#78716C] mt-5">
                Haven&apos;t enrolled yet? <Link to="/batches" className="text-[#7B1E1E] font-semibold">Choose a batch</Link>.
                After you pay and submit the form, we verify the payment and send you a code.
              </p>
            )}
          </div>
          <div className="mt-6 text-center text-xs text-[#78716C]">
            Need help with your account?{" "}
            <Link to="/contact" className="text-[#7B1E1E] font-medium hover:underline">Contact support</Link>
            {" · "}
            <Link to="/delete-account" className="hover:text-[#7B1E1E] hover:underline">Delete account</Link>
          </div>
        </>
      )}
    </div>
  );
}
