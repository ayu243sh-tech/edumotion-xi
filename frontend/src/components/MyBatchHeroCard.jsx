import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  BookOpen,
  CalendarClock,
  ClipboardList,
  FileText,
  GraduationCap,
  Key,
  MessageSquare,
  PlayCircle,
  ShieldCheck,
} from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/useAuth";
import {
  fetchBatchClasses,
  fetchBatchMaterials,
  fetchMyEnrollments,
  fmtScheduled,
  getMyTeacherProfile,
} from "@/lib/firestoreDb";
import { fetchSharedSmartboardDocsForBatch } from "@/lib/smartboardDb";
import { useActiveRole } from "@/lib/roleMode";
import { pget } from "@/lib/portalApi";

function subjectSlug(name) {
  return String(name || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-");
}

function classSlugFromBatch(classLevel, batchId) {
  const digits = String(classLevel || "").match(/\d+/)?.[0] || String(batchId || "").match(/^c(\d+)/)?.[1];
  return digits ? `class-${digits}` : "";
}

function parseTimeMs(iso) {
  if (!iso) return Number.POSITIVE_INFINITY;
  const t = new Date(iso).getTime();
  return Number.isNaN(t) ? Number.POSITIVE_INFINITY : t;
}

export default function MyBatchHeroCard() {
  const user = useAuth();
  const activeRole = useActiveRole(user);

  const [loading, setLoading] = useState(false);
  const [batches, setBatches] = useState([]);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [details, setDetails] = useState({});
  const [teacherProfile, setTeacherProfile] = useState(null);

  const load = useCallback(async () => {
    if (!user) {
      setBatches([]);
      setDetails({});
      setTeacherProfile(null);
      return;
    }
    setLoading(true);
    try {
      const [enrRes, meRes, catRes, teacherRes] = await Promise.allSettled([
        fetchMyEnrollments(user.uid),
        pget(user, "/portal/me"),
        api.get("/live/batches"),
        getMyTeacherProfile(user),
      ]);

      setTeacherProfile(teacherRes.status === "fulfilled" ? teacherRes.value : null);

      const catMap = new Map();
      if (catRes.status === "fulfilled" && Array.isArray(catRes.value?.data)) {
        for (const b of catRes.value.data) catMap.set(b.id, b);
      }

      const enrollments = enrRes.status === "fulfilled" ? enrRes.value : [];
      const meData = meRes.status === "fulfilled" ? meRes.value : { memberships: [] };

      const map = new Map();
      for (const r of enrollments) {
        if (r.status === "accepted" && r.batchId && !map.has(r.batchId)) {
          const meta = catMap.get(r.batchId) || {};
          map.set(r.batchId, {
            id: r.batchId,
            name: meta.name || r.batchName || r.batchId,
            classLevel: r.classLevel || (meta.class_level ? `Class ${meta.class_level}` : ""),
            schedule: meta.schedule || "",
            subjects: Array.isArray(meta.subjects) ? meta.subjects : [],
          });
        }
      }
      for (const m of meData?.memberships || []) {
        if (m.batch_id && !map.has(m.batch_id)) {
          const meta = catMap.get(m.batch_id) || {};
          map.set(m.batch_id, {
            id: m.batch_id,
            name: meta.name || m.batch_name || m.batch_id,
            classLevel: m.class_level ? `Class ${m.class_level}` : "",
            schedule: meta.schedule || "",
            subjects: Array.isArray(meta.subjects) ? meta.subjects : [],
          });
        }
      }

      const list = [...map.values()];
      setBatches(list);
      setSelectedIdx(0);

      if (list.length === 0) {
        setDetails({});
        return;
      }

      const nextDetails = {};
      await Promise.all(
        list.map(async (b) => {
          const [cRes, mRes, bRes] = await Promise.allSettled([
            fetchBatchClasses(b.id),
            fetchBatchMaterials(b.id),
            fetchSharedSmartboardDocsForBatch(b.id),
          ]);
          const classes = cRes.status === "fulfilled" ? cRes.value : [];
          const materials = mRes.status === "fulfilled" ? mRes.value : [];
          const boards = bRes.status === "fulfilled" ? bRes.value : [];

          const now = Date.now() - 2 * 60 * 60 * 1000;
          const liveClass = classes.find((c) => c.status === "live");
          const upcoming = classes
            .filter((c) => c.status !== "completed" && c.status !== "cancelled" && parseTimeMs(c.scheduledAt) >= now)
            .sort((a, b2) => parseTimeMs(a.scheduledAt) - parseTimeMs(b2.scheduledAt));
          const nextClass = liveClass || upcoming[0] || null;

          const hwCount = materials.filter((m) => m.kind === "homework").length;
          const notesCount = materials.filter((m) => m.kind !== "homework").length + boards.length;
          const classCount = classes.filter((c) => c.status === "live" || c.status === "scheduled").length;

          nextDetails[b.id] = { nextClass, hwCount, notesCount, classCount };
        })
      );
      setDetails(nextDetails);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (user !== undefined) load();
  }, [user, load]);

  const activeBatch = batches[selectedIdx] || null;
  const activeStats = activeBatch ? details[activeBatch.id] || {} : {};
  const classId = useMemo(
    () => (activeBatch ? classSlugFromBatch(activeBatch.classLevel, activeBatch.id) : ""),
    [activeBatch]
  );

  // Teacher / Admin quick workspace card when active role is not student
  if (user && (activeRole === "teacher" || activeRole === "admin") && batches.length === 0) {
    const isTeacher = activeRole === "teacher";
    return (
      <div
        data-testid="home-my-batch-card"
        className="bg-white rounded-[28px] border border-[#E7E5E4] bento-shadow overflow-hidden"
      >
        <div
          className="p-7 text-white"
          style={{
            background:
              "radial-gradient(circle at 90% 15%, rgba(245, 180, 0, 0.24), transparent 45%), linear-gradient(135deg, #641515 0%, #7B1E1E 100%)",
          }}
        >
          <p className="text-xs font-medium text-[#F5B400] tracking-wide">
            {isTeacher ? "Teacher Workspace" : "Admin Console"}
          </p>
          <h2 className="font-display text-2xl font-bold mt-1.5">
            {isTeacher ? "Manage your classes" : "Manage batches & students"}
          </h2>
          <p className="text-sm text-white/80 mt-2 leading-relaxed">
            {isTeacher
              ? "Schedule live classes, share smartboard PDFs, post homework, and reply to batch doubts."
              : "Approve enrolments, generate 8-character batch codes, and manage teachers."}
          </p>
        </div>
        <div className="p-6 space-y-3">
          <Link
            to={isTeacher ? "/teacher" : "/admin"}
            className="w-full inline-flex items-center justify-center gap-2 bg-[#7B1E1E] hover:bg-[#611717] text-white text-sm font-semibold rounded-full px-6 py-3 transition-colors"
          >
            {isTeacher ? <GraduationCap className="w-4 h-4" /> : <ShieldCheck className="w-4 h-4" />}
            {isTeacher ? "Open Teacher Panel" : "Open Admin Panel"}
          </Link>
          {teacherProfile && !isTeacher && (
            <Link
              to="/teacher"
              className="w-full inline-flex items-center justify-center gap-2 border border-[#E7E5E4] hover:border-[#7B1E1E] text-[#1C1917] text-sm font-semibold rounded-full px-6 py-2.5 transition-colors"
            >
              <GraduationCap className="w-4 h-4" /> Open Teacher Panel
            </Link>
          )}
          <Link
            to="/portal"
            className="w-full inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-[#7B1E1E] hover:underline pt-1"
          >
            Go to My Batches <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>
    );
  }

  // Signed-in student with active enrolled batch
  if (activeBatch) {
    const isLive = activeStats.nextClass?.status === "live";
    return (
      <div
        data-testid="home-my-batch-card"
        className="bg-white rounded-[28px] border border-[#E7E5E4] bento-shadow overflow-hidden"
      >
        <div
          className="p-6 text-white"
          style={{
            background:
              "radial-gradient(circle at 90% 15%, rgba(245, 180, 0, 0.24), transparent 45%), linear-gradient(135deg, #641515 0%, #7B1E1E 100%)",
          }}
        >
          <div className="flex items-center justify-between gap-2 text-xs text-white/80">
            <span className="font-medium text-[#F5B400]">
              My Batch{activeBatch.classLevel ? ` · ${activeBatch.classLevel}` : ""}
            </span>
            {isLive && (
              <span className="inline-flex items-center gap-1 text-white font-semibold">
                <PlayCircle className="w-3.5 h-3.5 text-[#F5B400]" /> Live Now
              </span>
            )}
          </div>
          <h2 className="font-display text-2xl font-bold mt-1.5 leading-snug">
            {activeBatch.name}
          </h2>
          {activeBatch.schedule && (
            <p className="text-xs text-white/80 mt-1.5 flex items-center gap-1.5">
              <CalendarClock className="w-3.5 h-3.5 text-[#F5B400] shrink-0" />
              <span>{activeBatch.schedule}</span>
            </p>
          )}
          {batches.length > 1 && (
            <div className="flex flex-wrap gap-1.5 mt-3.5">
              {batches.map((b, idx) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setSelectedIdx(idx)}
                  className={`text-[11px] font-semibold rounded-full px-3 py-1 transition-colors whitespace-nowrap ${
                    idx === selectedIdx
                      ? "bg-[#F5B400] text-[#1C1917]"
                      : "bg-white/15 text-white hover:bg-white/25"
                  }`}
                >
                  {b.name}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="p-6 space-y-5">
          {/* Next class spotlight */}
          {activeStats.nextClass ? (
            <Link
              to={`/portal/${activeBatch.id}?tab=classes`}
              className="block pb-4 border-b border-[#E7E5E4] group"
            >
              <div className="text-[11px] font-medium text-[#78716C]">
                {isLive ? "Live right now" : "Next class"}
              </div>
              <div className="font-semibold text-sm text-[#1C1917] group-hover:text-[#7B1E1E] transition-colors mt-0.5 truncate">
                {activeStats.nextClass.title}
              </div>
              <div className="text-xs text-[#57534E] mt-0.5 tabular-nums">
                {activeStats.nextClass.subject} · {fmtScheduled(activeStats.nextClass.scheduledAt)}
              </div>
            </Link>
          ) : (
            <div className="pb-4 border-b border-[#E7E5E4] text-xs text-[#78716C]">
              Open your batch classroom to check live classes, homework, notes, and doubts.
            </div>
          )}

          {/* 2x2 Quick Batch Shortcuts */}
          <div className="grid grid-cols-2 gap-3">
            {[
              {
                label: "Live Classes",
                meta: `${activeStats.classCount ?? 0} scheduled`,
                to: `/portal/${activeBatch.id}?tab=classes`,
                icon: PlayCircle,
              },
              {
                label: "Homework",
                meta: `${activeStats.hwCount ?? 0} assigned`,
                to: `/portal/${activeBatch.id}?tab=homework`,
                icon: ClipboardList,
              },
              {
                label: "Notes & PDFs",
                meta: `${activeStats.notesCount ?? 0} available`,
                to: `/portal/${activeBatch.id}?tab=notes`,
                icon: FileText,
              },
              {
                label: "Ask Doubt",
                meta: "Batch teachers",
                to: `/portal/${activeBatch.id}?tab=doubts`,
                icon: MessageSquare,
              },
            ].map(({ label, meta, to, icon: Icon }) => (
              <Link
                key={label}
                to={to}
                className="rounded-2xl border border-[#E7E5E4] hover:border-[#7B1E1E]/60 p-3.5 transition-colors group"
              >
                <Icon className="w-4 h-4 text-[#7B1E1E]" />
                <div className="font-semibold text-sm text-[#1C1917] group-hover:text-[#7B1E1E] mt-2 leading-tight">
                  {label}
                </div>
                <div className="text-[11px] text-[#78716C] mt-0.5 tabular-nums">{meta}</div>
              </Link>
            ))}
          </div>

          {/* Subjects & Chapters quick links */}
          {activeBatch.subjects.length > 0 && (
            <div className="pt-1">
              <div className="text-[11px] font-medium text-[#78716C] mb-1.5">
                Subjects &amp; Chapters
              </div>
              <div className="flex flex-wrap gap-x-2.5 gap-y-1 text-xs">
                {activeBatch.subjects.slice(0, 6).map((sub) => (
                  <Link
                    key={sub}
                    to={
                      classId
                        ? `/class/${classId}?subject=${encodeURIComponent(subjectSlug(sub))}`
                        : `/search?subject=${encodeURIComponent(subjectSlug(sub))}`
                    }
                    className="font-semibold text-[#7B1E1E] hover:underline"
                  >
                    {sub}
                  </Link>
                ))}
              </div>
            </div>
          )}

          {/* Primary Classroom CTA */}
          <div className="flex items-center justify-between gap-3 pt-1">
            <Link
              to={`/portal/${activeBatch.id}`}
              className="flex-1 inline-flex items-center justify-center gap-1.5 bg-[#7B1E1E] hover:bg-[#611717] text-white text-sm font-semibold rounded-full px-5 py-3 transition-colors whitespace-nowrap"
            >
              Open My Batch <ArrowRight className="w-4 h-4" />
            </Link>
            {batches.length > 1 && (
              <Link
                to="/portal"
                className="text-xs font-semibold text-[#57534E] hover:text-[#7B1E1E] whitespace-nowrap"
              >
                All ({batches.length})
              </Link>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Default: Signed out OR signed in without an enrolled batch yet
  return (
    <div
      data-testid="home-my-batch-card"
      className="bg-white rounded-[28px] border border-[#E7E5E4] bento-shadow overflow-hidden"
    >
      <div
        className="p-7 text-white"
        style={{
          background:
            "radial-gradient(circle at 90% 15%, rgba(245, 180, 0, 0.24), transparent 45%), linear-gradient(135deg, #641515 0%, #7B1E1E 100%)",
        }}
      >
        <p className="text-xs font-medium text-[#F5B400] tracking-wide">My Batch</p>
        <h2 className="font-display text-2xl sm:text-3xl font-bold mt-1.5 leading-tight">
          {loading ? "Loading your batch..." : "Your entire batch in one place"}
        </h2>
        <p className="text-sm text-white/80 mt-2 leading-relaxed">
          Open your classroom to watch live classes, check homework, revise chapter notes, and view teacher smartboard PDFs.
        </p>
      </div>

      <div className="p-6 space-y-5">
        <div className="grid grid-cols-2 gap-3 text-sm">
          {[
            { icon: PlayCircle, label: "Live Classes" },
            { icon: ClipboardList, label: "Daily Homework" },
            { icon: BookOpen, label: "Subjects & Chapters" },
            { icon: FileText, label: "Notes & Smartboard" },
          ].map(({ icon: Icon, label }) => (
            <div key={label} className="flex items-center gap-2.5 text-[#57534E]">
              <Icon className="w-4 h-4 text-[#7B1E1E] shrink-0" />
              <span className="font-medium text-xs sm:text-sm text-[#1C1917]">{label}</span>
            </div>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
          <Link
            to="/portal"
            className="flex-1 inline-flex items-center justify-center gap-1.5 bg-[#7B1E1E] hover:bg-[#611717] text-white text-sm font-semibold rounded-full px-5 py-3 transition-colors whitespace-nowrap"
          >
            <Key className="w-4 h-4" />
            {user ? "Open My Batches" : "Open My Batch"}
          </Link>
          <Link
            to="/batches"
            className="inline-flex items-center justify-center gap-1.5 border border-[#E7E5E4] hover:border-[#7B1E1E] text-[#1C1917] text-sm font-semibold rounded-full px-5 py-3 transition-colors whitespace-nowrap"
          >
            Explore Batches
          </Link>
        </div>
      </div>
    </div>
  );
}
