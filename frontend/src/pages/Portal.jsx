import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Bell,
  BookOpen,
  CalendarClock,
  FileText,
  GraduationCap,
  IdCard,
  Key,
  PenTool,
  PlayCircle,
  ShieldCheck,
} from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/useAuth";
import { InlineLogin } from "@/components/DoubtBox";
import RoleSelector from "@/components/RoleSelector";
import {
  fetchBatchAnnouncements,
  fetchBatchClasses,
  fetchBatchMaterials,
  fetchMyEnrollments,
  fmtScheduled,
  getMyTeacherProfile,
  redeemBatchInvite,
  signOutAndTrack,
} from "@/lib/firestoreDb";
import { fetchSharedSmartboardDocsForBatch } from "@/lib/smartboardDb";
import { clearActiveRole, useActiveRole } from "@/lib/roleMode";
import { errText, pget, ppost } from "@/lib/portalApi";

function parseTimeMs(iso) {
  if (!iso) return Number.POSITIVE_INFINITY;
  const t = new Date(iso).getTime();
  return Number.isNaN(t) ? Number.POSITIVE_INFINITY : t;
}

function getNextClass(classes = []) {
  const now = Date.now() - 2 * 60 * 60 * 1000;
  const live = classes.find((c) => c.status === "live");
  if (live) return live;
  const upcoming = classes
    .filter((c) => c.status !== "completed" && c.status !== "cancelled" && parseTimeMs(c.scheduledAt) >= now)
    .sort((a, b) => parseTimeMs(a.scheduledAt) - parseTimeMs(b.scheduledAt));
  return upcoming[0] || null;
}

export default function Portal() {
  const user = useAuth();
  const activeRole = useActiveRole(user);
  const navigate = useNavigate();

  const [data, setData] = useState(null);
  const [fsEnrollments, setFsEnrollments] = useState([]);
  const [catalogMap, setCatalogMap] = useState({});
  const [teacherProfile, setTeacherProfile] = useState(null);
  const [batchSummary, setBatchSummary] = useState({});
  const [loading, setLoading] = useState(true);

  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [okMsg, setOkMsg] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [meRes, fsRes, teacherRes, catRes] = await Promise.allSettled([
        pget(user, "/portal/me"),
        fetchMyEnrollments(user.uid),
        getMyTeacherProfile(user),
        api.get("/live/batches"),
      ]);

      const meData = meRes.status === "fulfilled" ? meRes.value : { memberships: [], is_admin: false };
      setData(meData);
      const enrollments = fsRes.status === "fulfilled" ? fsRes.value : [];
      setFsEnrollments(enrollments);
      setTeacherProfile(teacherRes.status === "fulfilled" ? teacherRes.value : null);

      const catObj = {};
      if (catRes.status === "fulfilled" && Array.isArray(catRes.value?.data)) {
        for (const b of catRes.value.data) {
          catObj[b.id] = b;
        }
      }
      setCatalogMap(catObj);

      const acceptedIds = new Set();
      for (const r of enrollments) {
        if (r.status === "accepted" && r.batchId) acceptedIds.add(r.batchId);
      }
      for (const m of meData.memberships || []) {
        if (m.batch_id) acceptedIds.add(m.batch_id);
      }

      const uniqueBatchIds = [...acceptedIds];
      if (uniqueBatchIds.length === 0) {
        setBatchSummary({});
        return;
      }

      const summary = {};
      await Promise.all(
        uniqueBatchIds.map(async (bid) => {
          const [cRes, aRes, mRes, bRes] = await Promise.allSettled([
            fetchBatchClasses(bid),
            fetchBatchAnnouncements(bid),
            fetchBatchMaterials(bid),
            fetchSharedSmartboardDocsForBatch(bid),
          ]);
          const classes = cRes.status === "fulfilled" ? cRes.value : [];
          const announcements = aRes.status === "fulfilled" ? aRes.value : [];
          const materials = mRes.status === "fulfilled" ? mRes.value : [];
          const boards = bRes.status === "fulfilled" ? bRes.value : [];
          const liveOrUpcoming = classes.filter((c) => c.status === "live" || c.status === "scheduled").length;
          summary[bid] = {
            liveOrUpcoming,
            totalClasses: classes.length,
            announcementsCount: announcements.length,
            materialsCount: materials.length,
            boardsCount: boards.length,
            nextClass: getNextClass(classes),
          };
        })
      );
      setBatchSummary(summary);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (user && activeRole === "student") load();
  }, [user, activeRole, load]);

  useEffect(() => {
    if (user && activeRole === "teacher") {
      navigate("/teacher", { replace: true });
    }
  }, [user, activeRole, navigate]);

  const enrolledBatches = useMemo(() => {
    const map = new Map();
    for (const r of fsEnrollments) {
      if (r.status === "accepted" && r.batchId && !map.has(r.batchId)) {
        const meta = catalogMap[r.batchId] || {};
        map.set(r.batchId, {
          batchId: r.batchId,
          batchName: meta.name || r.batchName || r.batchId,
          classLevel: r.classLevel || (meta.class_level ? `Class ${meta.class_level}` : ""),
          optionLabel: r.optionLabel || "",
          schedule: meta.schedule || "",
          subjects: Array.isArray(meta.subjects) ? meta.subjects : [],
          teacher: meta.teacher || "",
          activationCode: r.activationCode || "",
          description: meta.description || "",
        });
      }
    }
    for (const m of data?.memberships || []) {
      if (m.batch_id && !map.has(m.batch_id)) {
        const meta = catalogMap[m.batch_id] || {};
        map.set(m.batch_id, {
          batchId: m.batch_id,
          batchName: meta.name || m.batch_name || m.batch_id,
          classLevel: m.class_level ? `Class ${m.class_level}` : "",
          optionLabel: m.option_label || "",
          schedule: meta.schedule || "",
          subjects: Array.isArray(meta.subjects) ? meta.subjects : [],
          teacher: meta.teacher || "",
          activationCode: "",
          description: meta.description || "",
        });
      }
    }
    return [...map.values()];
  }, [fsEnrollments, data, catalogMap]);

  const nonAcceptedRequests = useMemo(
    () => fsEnrollments.filter((r) => r.status !== "accepted"),
    [fsEnrollments]
  );

  const activate = async (e) => {
    e.preventDefault();
    setBusy(true);
    setMsg("");
    setOkMsg("");
    try {
      let joinedName = "";
      try {
        const res = await redeemBatchInvite(user, code);
        joinedName = res?.batchName || "";
      } catch (fsErr) {
        if (fsErr?.message === "CODE_NOT_FOUND") {
          await ppost(user, "/portal/activate", { code });
        } else {
          throw fsErr;
        }
      }
      setCode("");
      setOkMsg(joinedName ? `Enrolled in ${joinedName}. Click your batch card below to open classes.` : "Batch unlocked successfully.");
      await load();
    } catch (err) {
      setMsg(err?.message && !err?.response ? err.message : errText(err));
    } finally {
      setBusy(false);
    }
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
    <div className="max-w-5xl mx-auto px-5 sm:px-6 py-10" data-testid="portal-page">
      {/* Top heading row */}
      <div className="flex flex-wrap items-end justify-between gap-4 pb-6 border-b border-[#E7E5E4]">
        <div>
          <p className="text-xs font-medium text-[#78716C] tracking-wide">Student Classroom</p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#1C1917] mt-1">
            My Batches
          </h1>
          {user && activeRole === "student" && !loading && (
            <p className="text-sm text-[#57534E] mt-1.5 tabular-nums">
              {enrolledBatches.length === 0
                ? "No active batch enrolled yet."
                : `${enrolledBatches.length} enrolled ${enrolledBatches.length === 1 ? "batch" : "batches"} · Select a batch to join live classes and view notes`}
            </p>
          )}
        </div>
        {user && (
          <div className="flex flex-wrap items-center gap-2">
            {teacherProfile && (
              <Link
                to="/teacher"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#7B1E1E] border border-[#E7E5E4] bg-white rounded-full px-4 py-2 hover:border-[#7B1E1E] whitespace-nowrap transition-colors"
              >
                <GraduationCap className="w-3.5 h-3.5" /> Teacher View
              </Link>
            )}
            <Link
              to="/profile"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#7B1E1E] border border-[#E7E5E4] bg-white rounded-full px-4 py-2 hover:border-[#7B1E1E] whitespace-nowrap transition-colors"
            >
              <IdCard className="w-3.5 h-3.5" /> Digital Student ID
            </Link>
            <button
              onClick={() => signOutAndTrack(user)}
              className="text-xs font-semibold text-[#57534E] border border-[#E7E5E4] bg-white rounded-full px-4 py-2 hover:border-[#7B1E1E] hover:text-[#7B1E1E] whitespace-nowrap transition-colors"
            >
              Log out
            </button>
          </div>
        )}
      </div>

      {!user ? (
        <div className="bg-white rounded-[20px] border border-[#E7E5E4] p-6 sm:p-8 mt-8 max-w-xl">
          <InlineLogin message="Sign in with your enrolled Gmail account to open your batches, live classes, notes, and doubts." />
        </div>
      ) : activeRole === "admin" ? (
        <div className="bg-white rounded-[20px] border border-[#E7E5E4] p-6 sm:p-8 mt-8 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="font-display font-bold text-lg text-[#1C1917]">Signed in as Admin</div>
            <p className="text-sm text-[#78716C] mt-0.5">Open the Admin Control Panel or switch to Student mode.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              to="/admin"
              className="inline-flex items-center gap-1.5 text-xs font-semibold bg-[#7B1E1E] text-white rounded-full px-5 py-2.5 hover:bg-[#611717] whitespace-nowrap"
            >
              <ShieldCheck className="w-3.5 h-3.5" /> Open Admin Panel
            </Link>
            <button
              onClick={() => clearActiveRole(user.uid)}
              className="text-xs font-semibold border border-[#E7E5E4] rounded-full px-4 py-2.5 hover:border-[#7B1E1E] whitespace-nowrap"
            >
              Switch role
            </button>
          </div>
        </div>
      ) : loading ? (
        <div className="grid md:grid-cols-2 gap-5 mt-8">
          {[0, 1].map((i) => (
            <div key={i} className="bg-white rounded-[20px] border border-[#E7E5E4] p-7 h-52 animate-pulse" />
          ))}
        </div>
      ) : (
        <>
          {/* Enrolled Batches Only */}
          {enrolledBatches.length > 0 ? (
            <section className="mt-8" aria-label="Your enrolled batches">
              <div className={`grid gap-6 ${enrolledBatches.length === 1 ? "grid-cols-1" : "md:grid-cols-2"}`}>
                {enrolledBatches.map((b) => {
                  const s = batchSummary[b.batchId] || {
                    liveOrUpcoming: 0,
                    totalClasses: 0,
                    announcementsCount: 0,
                    materialsCount: 0,
                    boardsCount: 0,
                    nextClass: null,
                  };
                  const isLiveNow = s.nextClass?.status === "live";
                  return (
                    <Link
                      key={b.batchId}
                      to={`/portal/${b.batchId}`}
                      data-testid={`enrolled-batch-card-${b.batchId}`}
                      className="group block bg-white rounded-[22px] border border-[#E7E5E4] hover:border-[#7B1E1E]/60 transition-all duration-200 overflow-hidden"
                    >
                      <div className="p-6 sm:p-7">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#78716C]">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-[#7B1E1E]">Enrolled</span>
                            {b.classLevel && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{b.classLevel}</span>
                              </>
                            )}
                            {b.optionLabel && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{b.optionLabel}</span>
                              </>
                            )}
                          </div>
                          {isLiveNow && (
                            <span className="text-xs font-semibold text-[#B91C1C] inline-flex items-center gap-1">
                              <PlayCircle className="w-3.5 h-3.5" /> Live Class Now
                            </span>
                          )}
                        </div>

                        <h2 className="font-display text-2xl sm:text-[26px] font-bold text-[#1C1917] mt-2 group-hover:text-[#7B1E1E] transition-colors">
                          {b.batchName}
                        </h2>

                        {b.subjects.length > 0 && (
                          <p className="text-sm text-[#57534E] mt-2 leading-relaxed">
                            {b.subjects.join(" · ")}
                          </p>
                        )}
                        {b.schedule && (
                          <p className="text-xs text-[#78716C] mt-1.5 flex items-center gap-1.5">
                            <CalendarClock className="w-3.5 h-3.5 shrink-0" />
                            <span>{b.schedule}</span>
                          </p>
                        )}

                        {s.nextClass && (
                          <div className="mt-5 pt-4 border-t border-[#E7E5E4] flex flex-wrap items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-[11px] font-medium text-[#78716C]">
                                {isLiveNow ? "Happening now" : "Next class"}
                              </div>
                              <div className="text-sm font-semibold text-[#1C1917] truncate mt-0.5">
                                {s.nextClass.title}
                              </div>
                              <div className="text-xs text-[#57534E] mt-0.5 tabular-nums">
                                {s.nextClass.subject} · {fmtScheduled(s.nextClass.scheduledAt)}
                              </div>
                            </div>
                          </div>
                        )}

                        <div className="mt-5 pt-4 border-t border-[#E7E5E4] flex flex-wrap items-center justify-between gap-4">
                          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[#57534E] tabular-nums">
                            <span className="inline-flex items-center gap-1.5">
                              <PlayCircle className="w-3.5 h-3.5 text-[#7B1E1E]" />
                              {s.liveOrUpcoming} live / upcoming
                            </span>
                            <span className="inline-flex items-center gap-1.5">
                              <FileText className="w-3.5 h-3.5 text-[#7B1E1E]" />
                              {s.materialsCount} notes &amp; HW
                            </span>
                            <span className="inline-flex items-center gap-1.5">
                              <PenTool className="w-3.5 h-3.5 text-[#7B1E1E]" />
                              {s.boardsCount} board PDFs
                            </span>
                            <span className="inline-flex items-center gap-1.5">
                              <Bell className="w-3.5 h-3.5 text-[#7B1E1E]" />
                              {s.announcementsCount} notices
                            </span>
                          </div>

                          <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-white bg-[#7B1E1E] group-hover:bg-[#611717] rounded-full px-5 py-2 transition-colors whitespace-nowrap shrink-0">
                            Open Classroom <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
                          </span>
                        </div>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </section>
          ) : (
            <section className="mt-8 bg-white rounded-[22px] border border-[#E7E5E4] p-8 sm:p-10 text-center">
              <div className="w-12 h-12 rounded-2xl bg-[#FDE68A]/60 text-[#7B1E1E] flex items-center justify-center mx-auto">
                <BookOpen className="w-6 h-6" />
              </div>
              <h2 className="font-display text-xl font-bold text-[#1C1917] mt-4">
                No enrolled batch yet
              </h2>
              <p className="text-sm text-[#57534E] max-w-md mx-auto mt-1.5">
                Enter your 8-character batch code below or browse available batches to enrol.
              </p>
              <Link
                to="/batches"
                className="inline-flex items-center gap-1.5 mt-5 bg-[#7B1E1E] hover:bg-[#611717] text-white text-sm font-semibold rounded-full px-6 py-2.5 transition-colors whitespace-nowrap"
              >
                Explore Batches <ArrowRight className="w-4 h-4" />
              </Link>
            </section>
          )}

          {/* Non-accepted requests (kept cleanly separate from enrolled batches) */}
          {nonAcceptedRequests.length > 0 && (
            <section className="mt-10 pt-6 border-t border-[#E7E5E4]">
              <h2 className="text-sm font-semibold text-[#1C1917] mb-3">Pending &amp; past requests</h2>
              <div className="divide-y divide-[#E7E5E4] bg-white rounded-[20px] border border-[#E7E5E4]">
                {nonAcceptedRequests.map((r) => (
                  <div key={r.id} className="p-4 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-semibold text-sm text-[#1C1917]">{r.batchName}</div>
                      <div className="text-xs text-[#78716C] mt-0.5">
                        {r.optionLabel ? `${r.optionLabel} · ` : ""}
                        Status: <span className="capitalize font-medium text-[#57534E]">{r.status}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Activate with 8-character code */}
          <section className="mt-10 bg-white rounded-[22px] border border-[#E7E5E4] p-6 sm:p-7">
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-[#FDE68A]/70 flex items-center justify-center shrink-0">
                <Key className="w-5 h-5 text-[#7B1E1E]" />
              </div>
              <div className="min-w-0">
                <h2 className="font-display font-bold text-lg text-[#1C1917]">
                  {enrolledBatches.length ? "Add another batch with code" : "Activate your batch code"}
                </h2>
                <p className="text-xs text-[#78716C] mt-0.5">
                  Enter the 8-character code shared with your email to unlock your classroom immediately.
                </p>
              </div>
            </div>
            <form onSubmit={activate} className="mt-5 flex flex-col sm:flex-row gap-3">
              <input
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="e.g. K7M2X9QD"
                maxLength={12}
                required
                className="flex-1 border border-[#E7E5E4] rounded-full px-5 py-2.5 text-sm font-mono-em tracking-widest outline-none focus:border-[#7B1E1E] bg-[#FAF9F6]"
              />
              <button
                type="submit"
                disabled={busy}
                className="bg-[#7B1E1E] hover:bg-[#611717] disabled:opacity-60 text-white text-sm font-semibold rounded-full px-7 py-2.5 whitespace-nowrap shrink-0 transition-colors"
              >
                {busy ? "Checking..." : "Unlock Batch"}
              </button>
            </form>
            {msg && <p className="text-sm text-[#B91C1C] mt-3">{msg}</p>}
            {okMsg && <p className="text-sm text-[#0F766E] mt-3 font-medium">{okMsg}</p>}
          </section>
        </>
      )}
    </div>
  );
}
