import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Bell,
  BookOpen,
  CalendarClock,
  Camera,
  CheckCircle2,
  Circle,
  ClipboardList,
  ExternalLink,
  FileText,
  MessageSquare,
  PenTool,
  PlayCircle,
  Send,
  User,
  Video,
  X,
} from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/useAuth";
import { InlineLogin } from "@/components/DoubtBox";
import {
  checkIsAdmin,
  createDoubtRecord,
  fetchBatchAnnouncements,
  fetchBatchClasses,
  fetchBatchMaterials,
  fetchMyDoubts,
  fetchMyEnrollments,
  fmtScheduled,
  fmtTs,
  getMyTeacherProfile,
} from "@/lib/firestoreDb";
import { fetchSharedSmartboardDocsForBatch } from "@/lib/smartboardDb";
import { StudentLivePollsPanel } from "@/components/BatchLivePolls";
import DoubtThread from "@/components/DoubtThread";
import { compressImageForUpload, uploadDoubtImage } from "@/lib/doubtThreadDb";
import BatchTestPapersList from "@/components/BatchTestPapersList";
import { fetchMyTestAttempts, fetchPublishedTestsForBatch } from "@/lib/batchTestsDb";
import { pget } from "@/lib/portalApi";
import { getPyqPapersForBatch } from "@/data/class12PyqPapers";

const TABS = [
  ["overview", "Overview"],
  ["classes", "Live Classes"],
  ["papers", "Test Papers"],
  ["polls", "Polls & Quizzes"],
  ["notes", "Notes & Smartboard"],
  ["homework", "Homework"],
  ["announcements", "Announcements"],
  ["doubts", "Ask Doubt"],
];

function isSafeHttpUrl(url) {
  return typeof url === "string" && /^https?:\/\//i.test(url.trim());
}

function getYoutubeId(url) {
  if (!url || typeof url !== "string") return null;
  const match = url
    .trim()
    .match(/(?:v=|youtu\.be\/|shorts\/|live\/|embed\/)([A-Za-z0-9_-]{11})/);
  return match ? match[1] : null;
}

function parseTimeMs(iso) {
  if (!iso) return Number.POSITIVE_INFINITY;
  const t = new Date(iso).getTime();
  return Number.isNaN(t) ? Number.POSITIVE_INFINITY : t;
}

function getClassBadge(cls) {
  if (cls.status === "live") {
    return { label: "Live now", cls: "text-[#B91C1C]" };
  }
  if (cls.status === "completed") {
    return { label: "Completed", cls: "text-[#0F766E]" };
  }
  if (cls.status === "cancelled") {
    return { label: "Cancelled", cls: "text-[#78716C]" };
  }
  return { label: "Upcoming", cls: "text-[#92400E]" };
}

function getHeroCountdown(cls) {
  if (!cls) return "";
  if (cls.status === "live") return "LIVE NOW";
  const diffMin = Math.round((parseTimeMs(cls.scheduledAt) - Date.now()) / 60000);
  if (Number.isFinite(diffMin) && diffMin >= -10 && diffMin <= 60) {
    return diffMin <= 0 ? "STARTING NOW" : `STARTS IN ${diffMin} MIN`;
  }
  const d = new Date(cls.scheduledAt);
  if (Number.isNaN(d.getTime())) return "UPCOMING CLASS";
  const today = new Date();
  const isToday = d.toDateString() === today.toDateString();
  const tom = new Date(today);
  tom.setDate(today.getDate() + 1);
  const isTomorrow = d.toDateString() === tom.toDateString();
  const timeStr = d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
  if (isToday) return `TODAY · ${timeStr}`;
  if (isTomorrow) return `TOMORROW · ${timeStr}`;
  return fmtScheduled(cls.scheduledAt).toUpperCase();
}

function SubjectFilter({ subjects, value, onChange }) {
  if (!subjects || subjects.length <= 1) return null;
  return (
    <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter by subject">
      {["all", ...subjects].map((s) => (
        <button
          key={s}
          type="button"
          onClick={() => onChange(s)}
          className={`px-3.5 py-1.5 text-xs font-semibold rounded-full whitespace-nowrap transition-colors ${
            value === s
              ? "bg-[#7B1E1E] text-white"
              : "bg-white text-[#57534E] border border-[#E7E5E4] hover:border-[#7B1E1E]"
          }`}
        >
          {s === "all" ? "All subjects" : s}
        </button>
      ))}
    </div>
  );
}

export default function PortalBatch() {
  const { batchId } = useParams();
  const user = useAuth();
  const [params, setParams] = useSearchParams();
  const activeTab = params.get("tab") || "overview";

  const [loading, setLoading] = useState(true);
  const [allowed, setAllowed] = useState(false);
  const [enrollment, setEnrollment] = useState(null);
  const [batchMeta, setBatchMeta] = useState(null);
  const [classes, setClasses] = useState([]);
  const [announcements, setAnnouncements] = useState([]);
  const [materials, setMaterials] = useState([]);
  const [boards, setBoards] = useState([]);
  const [doubts, setDoubts] = useState([]);
  const [testPapers, setTestPapers] = useState([]);
  const [testAttempts, setTestAttempts] = useState([]);
  const [legacyTests, setLegacyTests] = useState([]);
  const [error, setError] = useState("");

  // Interactive UI states
  const [classFilter, setClassFilter] = useState("all");
  const [subjectFilter, setSubjectFilter] = useState("all");
  const [playingClassId, setPlayingClassId] = useState(null);

  // Local homework completion state keyed by student + batch
  const hwKey = user?.uid ? `emx_hw_done_${user.uid}_${batchId}` : "";
  const [hwDoneMap, setHwDoneMap] = useState({});

  // Doubt composer
  const doubtFileRef = useRef(null);
  const [doubtSubject, setDoubtSubject] = useState("");
  const [doubtText, setDoubtText] = useState("");
  const [doubtFile, setDoubtFile] = useState(null);
  const [doubtPreview, setDoubtPreview] = useState("");
  const [doubtBusy, setDoubtBusy] = useState(false);
  const [doubtMsg, setDoubtMsg] = useState("");
  const [doubtErr, setDoubtErr] = useState("");

  useEffect(() => {
    return () => {
      if (doubtPreview) URL.revokeObjectURL(doubtPreview);
    };
  }, [doubtPreview]);

  useEffect(() => {
    if (!hwKey) return;
    try {
      const raw = localStorage.getItem(hwKey);
      setHwDoneMap(raw ? JSON.parse(raw) : {});
    } catch {
      setHwDoneMap({});
    }
  }, [hwKey]);

  const toggleHwDone = (matId) => {
    setHwDoneMap((prev) => {
      const next = { ...prev, [matId]: !prev[matId] };
      if (hwKey) {
        try {
          localStorage.setItem(hwKey, JSON.stringify(next));
        } catch { /* ignore storage quota */ }
      }
      return next;
    });
  };

  const loadClassroom = useCallback(async () => {
    if (!user || !batchId) return;
    setLoading(true);
    setError("");
    try {
      const [enrRes, metaRes, adminRes, teacherRes, meRes] = await Promise.allSettled([
        fetchMyEnrollments(user.uid),
        api.get(`/live/batches/${batchId}`),
        checkIsAdmin(user),
        getMyTeacherProfile(user),
        pget(user, "/portal/me"),
      ]);

      const enrollments = enrRes.status === "fulfilled" ? enrRes.value : [];
      const myEnr = enrollments.find((r) => r.batchId === batchId && r.status === "accepted") || null;
      const meta = metaRes.status === "fulfilled" ? metaRes.value?.data : null;
      const isAdmin = adminRes.status === "fulfilled" ? Boolean(adminRes.value) : false;
      const teacher = teacherRes.status === "fulfilled" ? teacherRes.value : null;
      const isBatchTeacher = Boolean(
        teacher?.active && Array.isArray(teacher.batchIds) && teacher.batchIds.includes(batchId)
      );
      const legacyMember =
        meRes.status === "fulfilled" &&
        Array.isArray(meRes.value?.memberships) &&
        meRes.value.memberships.some((m) => m.batch_id === batchId);

      setEnrollment(myEnr);
      setBatchMeta(meta);

      const hasAccess = Boolean(myEnr || legacyMember || isAdmin || isBatchTeacher);
      setAllowed(hasAccess);
      if (!hasAccess) {
        return;
      }

      const [cRes, aRes, mRes, bRes, dRes, tRes, pRes, paRes] = await Promise.allSettled([
        fetchBatchClasses(batchId),
        fetchBatchAnnouncements(batchId),
        fetchBatchMaterials(batchId),
        fetchSharedSmartboardDocsForBatch(batchId),
        fetchMyDoubts(user.uid),
        pget(user, `/portal/batch/${batchId}/tests`),
        fetchPublishedTestsForBatch(batchId),
        fetchMyTestAttempts(user.uid),
      ]);

      setClasses(cRes.status === "fulfilled" ? cRes.value : []);
      setAnnouncements(aRes.status === "fulfilled" ? aRes.value : []);
      setMaterials(mRes.status === "fulfilled" ? mRes.value : []);
      setBoards(bRes.status === "fulfilled" ? bRes.value : []);
      const myDoubts = dRes.status === "fulfilled" ? dRes.value : [];
      setDoubts(myDoubts.filter((d) => d.batchId === batchId));
      setLegacyTests(
        tRes.status === "fulfilled" && Array.isArray(tRes.value) ? tRes.value : []
      );
      setTestPapers(pRes.status === "fulfilled" && Array.isArray(pRes.value) ? pRes.value : []);
      setTestAttempts(paRes.status === "fulfilled" && Array.isArray(paRes.value) ? paRes.value : []);
    } catch {
      setError("Could not load this batch classroom. Please try again.");
    } finally {
      setLoading(false);
    }
  }, [user, batchId]);

  useEffect(() => {
    if (user) loadClassroom();
  }, [user, loadClassroom]);

  const setTab = (id) => {
    setSubjectFilter("all");
    setParams({ tab: id });
  };

  const subjects = useMemo(() => {
    const s = new Set();
    for (const sub of batchMeta?.subjects || []) if (sub) s.add(sub);
    for (const c of classes) if (c.subject) s.add(c.subject);
    for (const m of materials) if (m.subject) s.add(m.subject);
    return [...s];
  }, [batchMeta, classes, materials]);

  useEffect(() => {
    if (!doubtSubject && subjects.length > 0) setDoubtSubject(subjects[0]);
  }, [subjects, doubtSubject]);

  const sortedClasses = useMemo(() => {
    return [...classes].sort((a, b) => {
      if (a.status === "live" && b.status !== "live") return -1;
      if (b.status === "live" && a.status !== "live") return 1;
      return parseTimeMs(a.scheduledAt) - parseTimeMs(b.scheduledAt);
    });
  }, [classes]);

  const heroClass = useMemo(() => {
    const live = sortedClasses.find((c) => c.status === "live");
    if (live) return live;
    const now = Date.now() - 2 * 60 * 60 * 1000;
    const upcoming = sortedClasses.find(
      (c) => c.status !== "completed" && c.status !== "cancelled" && parseTimeMs(c.scheduledAt) >= now
    );
    return upcoming || null;
  }, [sortedClasses]);

  const notesList = useMemo(
    () => materials.filter((m) => m.kind !== "homework"),
    [materials]
  );
  const homeworkList = useMemo(
    () => materials.filter((m) => m.kind === "homework"),
    [materials]
  );
  const pendingHwCount = useMemo(
    () => homeworkList.filter((h) => !hwDoneMap[h.id]).length,
    [homeworkList, hwDoneMap]
  );
  const liveUpcomingCount = useMemo(
    () => classes.filter((c) => c.status === "live" || c.status === "scheduled").length,
    [classes]
  );
  const completedCount = useMemo(
    () => classes.filter((c) => c.status === "completed").length,
    [classes]
  );

  const filteredClasses = useMemo(() => {
    return sortedClasses.filter((c) => {
      const okSubj = subjectFilter === "all" || c.subject === subjectFilter;
      const okStatus =
        classFilter === "all" ||
        (classFilter === "upcoming" && (c.status === "live" || c.status === "scheduled")) ||
        (classFilter === "completed" && c.status === "completed");
      return okSubj && okStatus;
    });
  }, [sortedClasses, subjectFilter, classFilter]);

  const filteredNotes = useMemo(
    () => notesList.filter((n) => subjectFilter === "all" || n.subject === subjectFilter),
    [notesList, subjectFilter]
  );

  const filteredHomework = useMemo(
    () => homeworkList.filter((h) => subjectFilter === "all" || h.subject === subjectFilter),
    [homeworkList, subjectFilter]
  );

  const tabs = useMemo(() => {
    const out = [...TABS];
    if (legacyTests.length > 0) out.push(["tests", "Tests"]);
    return out;
  }, [legacyTests.length]);

  const clearDoubtPhoto = () => {
    if (doubtPreview) URL.revokeObjectURL(doubtPreview);
    setDoubtFile(null);
    setDoubtPreview("");
    if (doubtFileRef.current) doubtFileRef.current.value = "";
  };

  const handleDoubtPhoto = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setDoubtErr("");
    try {
      const processed = await compressImageForUpload(file);
      if (doubtPreview) URL.revokeObjectURL(doubtPreview);
      setDoubtFile(processed);
      setDoubtPreview(URL.createObjectURL(processed));
    } catch (error) {
      setDoubtErr(error?.message || "Could not attach image.");
      if (doubtFileRef.current) doubtFileRef.current.value = "";
    }
  };

  const submitDoubt = async (e) => {
    e.preventDefault();
    const q = doubtText.trim();
    if (!q && !doubtFile) return;
    setDoubtBusy(true);
    setDoubtErr("");
    setDoubtMsg("");
    try {
      let questionImageId = "";
      if (doubtFile) {
        questionImageId = await uploadDoubtImage(user, doubtFile);
      }
      await createDoubtRecord(user, {
        batchId,
        subject: doubtSubject || subjects[0] || "General",
        chapterId: "",
        chapterName: batchMeta?.name || enrollment?.batchName || batchId,
        question: q || "Attached notebook question photo.",
        questionImageId,
      });
      setDoubtText("");
      clearDoubtPhoto();
      setDoubtMsg("Your doubt has been sent to your batch teachers.");
      const latest = await fetchMyDoubts(user.uid);
      setDoubts(latest.filter((d) => d.batchId === batchId));
    } catch (error) {
      setDoubtErr(error?.message || "Could not send your doubt. Please try again.");
    } finally {
      setDoubtBusy(false);
    }
  };

  if (user === undefined) return null;

  if (!user) {
    return (
      <div className="max-w-md mx-auto px-6 py-16">
        <div className="bg-white rounded-[22px] border border-[#E7E5E4] p-7">
          <InlineLogin message="Sign in with your enrolled account to enter this batch classroom." />
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="max-w-6xl mx-auto px-5 sm:px-6 py-10 space-y-5">
        <div className="h-48 rounded-[24px] bg-[#7B1E1E]/10 animate-pulse" />
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-20 rounded-[18px] bg-white border border-[#E7E5E4] animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (error || !allowed) {
    return (
      <div className="max-w-lg mx-auto px-6 py-16 text-center">
        <div className="bg-white rounded-[22px] border border-[#E7E5E4] p-8">
          <div className="w-11 h-11 rounded-2xl bg-[#FEE2E2] text-[#B91C1C] flex items-center justify-center mx-auto">
            <AlertCircle className="w-5 h-5" />
          </div>
          <h1 className="font-display text-xl font-bold text-[#1C1917] mt-4">
            {error ? "Could not open classroom" : "You are not enrolled in this batch"}
          </h1>
          <p className="text-sm text-[#57534E] mt-1.5">
            {error || "Open My Batches to view your enrolled classrooms or enter an 8-character activation code."}
          </p>
          <div className="flex flex-wrap justify-center gap-3 mt-6">
            <Link
              to="/portal"
              className="bg-[#7B1E1E] hover:bg-[#611717] text-white text-sm font-semibold rounded-full px-5 py-2.5 whitespace-nowrap"
            >
              Go to My Batches
            </Link>
            <Link
              to={`/batch/${batchId}`}
              className="border border-[#E7E5E4] hover:border-[#7B1E1E] text-[#1C1917] text-sm font-semibold rounded-full px-5 py-2.5 whitespace-nowrap"
            >
              View Batch Details
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const batchName = batchMeta?.name || enrollment?.batchName || batchId;
  const classLevel = enrollment?.classLevel || (batchMeta?.class_level ? `Class ${batchMeta.class_level}` : "");
  const optionLabel = enrollment?.optionLabel || "";
  const selectedOpt = optionLabel && Array.isArray(batchMeta?.options)
    ? batchMeta.options.find((o) => o.label === optionLabel)
    : null;
  const todayIso = new Date().toISOString().slice(0, 10);

  return (
    <div className="max-w-6xl mx-auto px-5 sm:px-6 py-8 pb-16" data-testid="portal-batch-page">
      {/* Back nav */}
      <Link
        to="/portal"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-[#57534E] hover:text-[#7B1E1E] transition-colors"
      >
        <ArrowLeft className="w-4 h-4" /> My Batches
      </Link>

      {/* Classroom Hero */}
      <section
        className="mt-4 rounded-[26px] text-white overflow-hidden"
        style={{
          background:
            "radial-gradient(circle at 88% 18%, rgba(245, 180, 0, 0.22), transparent 42%), linear-gradient(135deg, #641515 0%, #7B1E1E 62%, #5A1414 100%)",
        }}
      >
        <div className="p-6 sm:p-8 grid lg:grid-cols-12 gap-6 items-center">
          <div className={heroClass ? "lg:col-span-7" : "lg:col-span-12"}>
            <div className="flex flex-wrap items-center gap-2 text-xs text-white/80 font-medium">
              <span>Classroom</span>
              {classLevel && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{classLevel}</span>
                </>
              )}
              {optionLabel && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{optionLabel}</span>
                </>
              )}
            </div>
            <h1 className="font-display text-3xl sm:text-4xl font-bold mt-2 leading-tight [text-wrap:balance]">
              {batchName}
            </h1>
            {batchMeta?.schedule && (
              <p className="text-sm text-white/85 mt-2 flex items-center gap-2">
                <CalendarClock className="w-4 h-4 text-[#F5B400] shrink-0" />
                <span>{batchMeta.schedule}</span>
              </p>
            )}
            {subjects.length > 0 && (
              <p className="text-xs sm:text-sm text-white/75 mt-2 leading-relaxed">
                {subjects.join(" · ")}
              </p>
            )}
          </div>

          {heroClass && (
            <div className="lg:col-span-5 bg-white/10 backdrop-blur-sm border border-white/20 rounded-[20px] p-5">
              <div className="text-[11px] font-mono-em tracking-[0.14em] text-[#F5B400] font-semibold">
                {getHeroCountdown(heroClass)}
              </div>
              <div className="font-display text-lg font-bold text-white mt-1.5 leading-snug">
                {heroClass.title}
              </div>
              <div className="text-xs text-white/80 mt-1">
                {heroClass.subject}
                {heroClass.teacherName ? ` · ${heroClass.teacherName}` : ""}
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <Link
                  to={`/live-room/${batchId}/${heroClass.id}`}
                  className="inline-flex items-center gap-1.5 text-xs font-bold bg-[#F5B400] hover:bg-[#eab308] text-[#1C1917] rounded-full px-5 py-2 transition-colors whitespace-nowrap"
                >
                  <PlayCircle className="w-4 h-4" />
                  {heroClass.status === "live" ? "Join Live Classroom" : "Enter Classroom"}
                </Link>
                {isSafeHttpUrl(heroClass.youtubeUrl) && (
                  <a
                    href={heroClass.youtubeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold bg-white/15 hover:bg-white/25 text-white rounded-full px-4 py-2 transition-colors whitespace-nowrap"
                  >
                    Stream Link <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Summary metrics row */}
      <section className="grid grid-cols-2 sm:grid-cols-4 gap-3.5 mt-5" aria-label="Batch summary">
        {[
          { label: "Live & Upcoming", value: liveUpcomingCount, tab: "classes" },
          { label: "Notes & Board PDFs", value: notesList.length + boards.length, tab: "notes" },
          { label: "Homework Pending", value: pendingHwCount, tab: "homework" },
          { label: "Your Doubts", value: doubts.length, tab: "doubts" },
        ].map((tile) => (
          <button
            key={tile.label}
            type="button"
            onClick={() => setTab(tile.tab)}
            className="bg-white rounded-[18px] border border-[#E7E5E4] hover:border-[#7B1E1E]/50 p-4 text-left transition-colors"
          >
            <div className="font-display text-2xl font-bold text-[#7B1E1E] tabular-nums">
              {tile.value}
            </div>
            <div className="text-xs text-[#57534E] mt-0.5">{tile.label}</div>
          </button>
        ))}
      </section>

      {/* Classroom Tabs */}
      <div
        className="flex items-center gap-1.5 overflow-x-auto mt-7 mb-6 pb-1"
        style={{ scrollbarWidth: "none" }}
        role="tablist"
        aria-label="Classroom sections"
      >
        {tabs.map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={activeTab === id}
            onClick={() => setTab(id)}
            className={`shrink-0 whitespace-nowrap text-sm font-semibold rounded-full px-5 py-2 transition-colors ${
              activeTab === id
                ? "bg-[#7B1E1E] text-white"
                : "bg-white text-[#57534E] border border-[#E7E5E4] hover:border-[#7B1E1E]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* ==================== OVERVIEW ==================== */}
      {activeTab === "overview" && (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          {/* Left column: Notices + Latest Classes + Board Notes */}
          <div className="lg:col-span-8 space-y-6">
            <StudentLivePollsPanel
              batchId={batchId}
              user={user}
              classes={classes}
              compact={true}
              onOpenAll={() => setTab("polls")}
            />
            {/* Announcements preview */}
            <div className="bg-white rounded-[20px] border border-[#E7E5E4] p-6">
              <div className="flex items-center justify-between gap-2 mb-4">
                <h2 className="font-display text-lg font-bold text-[#1C1917] flex items-center gap-2">
                  <Bell className="w-4 h-4 text-[#7B1E1E]" /> Latest Announcements
                </h2>
                {announcements.length > 3 && (
                  <button
                    type="button"
                    onClick={() => setTab("announcements")}
                    className="text-xs font-semibold text-[#7B1E1E] hover:underline whitespace-nowrap"
                  >
                    View all
                  </button>
                )}
              </div>
              {announcements.length === 0 ? (
                <p className="text-sm text-[#78716C]">No teacher announcements posted yet.</p>
              ) : (
                <div className="divide-y divide-[#E7E5E4]">
                  {announcements.slice(0, 3).map((a) => (
                    <div key={a.id} className="py-3.5 first:pt-0 last:pb-0">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <h3 className="font-semibold text-sm text-[#1C1917]">{a.title}</h3>
                        <span className="text-xs text-[#78716C] tabular-nums">{fmtTs(a.createdAt)}</span>
                      </div>
                      {a.message && (
                        <p className="text-sm text-[#57534E] mt-1 whitespace-pre-line leading-relaxed">
                          {a.message}
                        </p>
                      )}
                      {a.teacherName && (
                        <p className="text-xs text-[#78716C] mt-1">{a.teacherName}</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Upcoming / Recent classes preview */}
            <div className="bg-white rounded-[20px] border border-[#E7E5E4] p-6">
              <div className="flex items-center justify-between gap-2 mb-4">
                <h2 className="font-display text-lg font-bold text-[#1C1917] flex items-center gap-2">
                  <PlayCircle className="w-4 h-4 text-[#7B1E1E]" /> Classes Schedule
                </h2>
                <button
                  type="button"
                  onClick={() => setTab("classes")}
                  className="text-xs font-semibold text-[#7B1E1E] hover:underline whitespace-nowrap"
                >
                  All classes ({classes.length})
                </button>
              </div>
              {sortedClasses.length === 0 ? (
                <p className="text-sm text-[#78716C]">No live classes scheduled yet. Check back soon.</p>
              ) : (
                <div className="divide-y divide-[#E7E5E4]">
                  {sortedClasses.slice(0, 4).map((c) => {
                    const badge = getClassBadge(c);
                    return (
                      <div key={c.id} className="py-3.5 first:pt-0 last:pb-0 flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-xs font-medium flex flex-wrap items-center gap-1.5">
                            <span className={`font-semibold ${badge.cls}`}>{badge.label}</span>
                            <span className="text-[#78716C]">·</span>
                            <span className="text-[#57534E]">{c.subject}</span>
                            <span className="text-[#78716C]">·</span>
                            <span className="text-[#78716C] tabular-nums">{fmtScheduled(c.scheduledAt)}</span>
                          </div>
                          <div className="font-semibold text-sm text-[#1C1917] mt-0.5">{c.title}</div>
                        </div>
                        <Link
                          to={`/live-room/${batchId}/${c.id}`}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#7B1E1E] border border-[#7B1E1E]/30 hover:bg-[#7B1E1E] hover:text-white rounded-full px-3.5 py-1.5 transition-colors whitespace-nowrap shrink-0"
                        >
                          <PlayCircle className="w-3.5 h-3.5" />
                          {c.status === "completed" ? "Watch" : c.status === "live" ? "Join Live" : "Classroom"}
                        </Link>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Smartboard PDFs preview */}
            {boards.length > 0 && (
              <div className="bg-white rounded-[20px] border border-[#E7E5E4] p-6">
                <div className="flex items-center justify-between gap-2 mb-4">
                  <h2 className="font-display text-lg font-bold text-[#1C1917] flex items-center gap-2">
                    <PenTool className="w-4 h-4 text-[#7B1E1E]" /> Teacher Smartboard Notes
                  </h2>
                  <button
                    type="button"
                    onClick={() => setTab("notes")}
                    className="text-xs font-semibold text-[#7B1E1E] hover:underline whitespace-nowrap"
                  >
                    View all
                  </button>
                </div>
                <div className="divide-y divide-[#E7E5E4]">
                  {boards.slice(0, 3).map((b) => (
                    <Link
                      key={b.id}
                      to={`/board/${b.id}`}
                      className="py-3.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3 group"
                    >
                      <div className="min-w-0">
                        <div className="text-xs text-[#78716C] tabular-nums">
                          Annotated PDF · {b.pageCount || 1} page{b.pageCount === 1 ? "" : "s"} · {b.ownerTeacherName || "Teacher"}
                        </div>
                        <div className="font-semibold text-sm text-[#1C1917] group-hover:text-[#7B1E1E] transition-colors mt-0.5 truncate">
                          {b.title}
                        </div>
                      </div>
                      <ArrowRight className="w-4 h-4 text-[#7B1E1E] shrink-0" />
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Right column: Batch details, Teachers & Quick actions */}
          <div className="lg:col-span-4 space-y-6">
            <div className="bg-white rounded-[20px] border border-[#E7E5E4] p-6 space-y-4">
              <h2 className="font-display text-lg font-bold text-[#1C1917]">Batch Details</h2>
              {batchMeta?.description && (
                <p className="text-sm text-[#57534E] leading-relaxed">{batchMeta.description}</p>
              )}
              <dl className="space-y-2.5 text-sm border-t border-[#E7E5E4] pt-4">
                {classLevel && (
                  <div className="flex justify-between gap-2">
                    <dt className="text-[#78716C]">Class</dt>
                    <dd className="font-medium text-[#1C1917]">{classLevel}</dd>
                  </div>
                )}
                {optionLabel && (
                  <div className="flex justify-between gap-2">
                    <dt className="text-[#78716C]">Option</dt>
                    <dd className="font-medium text-[#1C1917]">{optionLabel}</dd>
                  </div>
                )}
                <div className="flex justify-between gap-2">
                  <dt className="text-[#78716C]">Completed classes</dt>
                  <dd className="font-medium text-[#1C1917] tabular-nums">{completedCount}</dd>
                </div>
                {enrollment?.activationCode && (
                  <div className="flex justify-between gap-2">
                    <dt className="text-[#78716C]">Batch code</dt>
                    <dd className="font-mono-em font-semibold text-[#0F766E]">{enrollment.activationCode}</dd>
                  </div>
                )}
              </dl>

              {(selectedOpt?.teachers?.length > 0 || batchMeta?.teacher) && (
                <div className="border-t border-[#E7E5E4] pt-4">
                  <div className="text-xs font-semibold text-[#78716C] mb-2 flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5" /> Faculty
                  </div>
                  {selectedOpt?.teachers?.length > 0 ? (
                    <div className="space-y-1 text-xs text-[#57534E]">
                      {selectedOpt.teachers.map((t, idx) => (
                        <div key={`${t.subject}_${idx}`}>
                          <span className="font-medium text-[#1C1917]">{t.name}</span> · {t.subject}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-sm font-medium text-[#1C1917]">{batchMeta.teacher}</div>
                  )}
                </div>
              )}
            </div>

            <div className="bg-white rounded-[20px] border border-[#E7E5E4] p-6 space-y-3">
              <h2 className="font-display text-lg font-bold text-[#1C1917]">Need Help?</h2>
              <p className="text-xs text-[#57534E] leading-relaxed">
                Confused about any topic from class? Ask your batch teachers directly and track replies here.
              </p>
              <button
                type="button"
                onClick={() => setTab("doubts")}
                className="w-full inline-flex items-center justify-center gap-1.5 bg-[#7B1E1E] hover:bg-[#611717] text-white text-sm font-semibold rounded-full px-5 py-2.5 transition-colors"
              >
                <MessageSquare className="w-4 h-4" /> Ask a Doubt
              </button>
              <Link
                to="/profile"
                className="w-full inline-flex items-center justify-center gap-1.5 border border-[#E7E5E4] hover:border-[#7B1E1E] text-[#1C1917] text-sm font-semibold rounded-full px-5 py-2 transition-colors"
              >
                <BookOpen className="w-4 h-4" /> My Student Profile &amp; ID
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* ==================== LIVE CLASSES ==================== */}
      {activeTab === "classes" && (
        <div className="space-y-5">
          <StudentLivePollsPanel
            batchId={batchId}
            user={user}
            classes={classes}
            compact={true}
            onOpenAll={() => setTab("polls")}
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter classes by status">
              {[
                ["all", "All"],
                ["upcoming", "Live & Upcoming"],
                ["completed", "Completed"],
              ].map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setClassFilter(id)}
                  className={`px-3.5 py-1.5 text-xs font-semibold rounded-full whitespace-nowrap transition-colors ${
                    classFilter === id
                      ? "bg-[#1C1917] text-white"
                      : "bg-white text-[#57534E] border border-[#E7E5E4] hover:border-[#1C1917]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <SubjectFilter subjects={subjects} value={subjectFilter} onChange={setSubjectFilter} />
          </div>

          {filteredClasses.length === 0 ? (
            <div className="bg-white rounded-[20px] border border-[#E7E5E4] p-10 text-center text-sm text-[#78716C]">
              No classes match this filter yet.
            </div>
          ) : (
            <div className="space-y-4">
              {filteredClasses.map((c) => {
                const badge = getClassBadge(c);
                const ytId = getYoutubeId(c.youtubeUrl);
                const isPlaying = playingClassId === c.id && ytId;
                return (
                  <div
                    key={c.id}
                    className="bg-white rounded-[20px] border border-[#E7E5E4] overflow-hidden"
                  >
                    <div className="p-5 flex flex-wrap items-start justify-between gap-4">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className={`font-semibold ${badge.cls}`}>{badge.label}</span>
                          <span className="text-[#78716C]">·</span>
                          <span className="text-[#57534E] font-medium">{c.subject}</span>
                          <span className="text-[#78716C]">·</span>
                          <span className="text-[#78716C] tabular-nums">{fmtScheduled(c.scheduledAt)}</span>
                          {c.teacherName && (
                            <>
                              <span className="text-[#78716C]">·</span>
                              <span className="text-[#78716C]">{c.teacherName}</span>
                            </>
                          )}
                        </div>
                        <h3 className="font-display text-lg font-bold text-[#1C1917] mt-1">{c.title}</h3>
                        {c.description && (
                          <p className="text-sm text-[#57534E] mt-1 leading-relaxed">{c.description}</p>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-2 shrink-0">
                        <Link
                          to={`/live-room/${batchId}/${c.id}`}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold bg-[#7B1E1E] hover:bg-[#611717] text-white rounded-full px-4 py-2 whitespace-nowrap transition-colors"
                        >
                          <PlayCircle className="w-4 h-4" />
                          {c.status === "live" ? "Join Live Classroom" : c.status === "completed" ? "Open Recording" : "Enter Classroom"}
                        </Link>
                        {ytId && (
                          <button
                            type="button"
                            onClick={() => setPlayingClassId(isPlaying ? null : c.id)}
                            className="inline-flex items-center gap-1 text-xs font-semibold border border-[#E7E5E4] hover:border-[#7B1E1E] text-[#1C1917] rounded-full px-4 py-2 whitespace-nowrap transition-colors"
                          >
                            {isPlaying ? "Hide Video" : "Quick Preview"}
                          </button>
                        )}
                      </div>
                    </div>

                    {isPlaying && (
                      <div className="border-t border-[#E7E5E4] bg-black aspect-video w-full">
                        <iframe
                          title={c.title}
                          src={`https://www.youtube-nocookie.com/embed/${ytId}?rel=0`}
                          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                          allowFullScreen
                          className="w-full h-full border-0"
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ==================== LIVE POLLS & QUIZZES ==================== */}
      {activeTab === "polls" && (
        <StudentLivePollsPanel batchId={batchId} user={user} classes={classes} />
      )}

      {/* ==================== NOTES & SMARTBOARD ==================== */}
      {activeTab === "notes" && (
        <div className="space-y-8">
          {boards.length > 0 && (
            <section data-testid="batch-shared-boards">
              <h2 className="font-display text-lg font-bold text-[#1C1917] mb-3 flex items-center gap-2">
                <PenTool className="w-4 h-4 text-[#7B1E1E]" /> Teacher Annotated Smartboard PDFs
              </h2>
              <div className="grid md:grid-cols-2 gap-4">
                {boards.map((b) => (
                  <Link
                    key={b.id}
                    to={`/board/${b.id}`}
                    className="bg-white rounded-[20px] border border-[#E7E5E4] hover:border-[#7B1E1E] p-5 transition-colors block group"
                  >
                    <div className="text-xs text-[#78716C] tabular-nums">
                      Read-only Board · {b.pageCount || 1} page{b.pageCount === 1 ? "" : "s"} · {b.ownerTeacherName || "Teacher"}
                    </div>
                    <h3 className="font-display font-bold text-base text-[#1C1917] mt-1 group-hover:text-[#7B1E1E] transition-colors">
                      {b.title}
                    </h3>
                    <span className="inline-flex items-center gap-1 mt-3 text-xs font-semibold text-[#7B1E1E]">
                      Open Board Notes <ArrowRight className="w-3.5 h-3.5" />
                    </span>
                  </Link>
                ))}
              </div>
            </section>
          )}

          <section>
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <h2 className="font-display text-lg font-bold text-[#1C1917] flex items-center gap-2">
                <FileText className="w-4 h-4 text-[#7B1E1E]" /> Class Notes &amp; Study Links
              </h2>
              <SubjectFilter subjects={subjects} value={subjectFilter} onChange={setSubjectFilter} />
            </div>

            {filteredNotes.length === 0 ? (
              <div className="bg-white rounded-[20px] border border-[#E7E5E4] p-10 text-center text-sm text-[#78716C]">
                No class notes uploaded yet.
              </div>
            ) : (
              <div className="grid md:grid-cols-2 gap-4">
                {filteredNotes.map((n) => (
                  <div key={n.id} className="bg-white rounded-[20px] border border-[#E7E5E4] p-5 flex flex-col justify-between gap-4">
                    <div>
                      <div className="text-xs text-[#78716C]">
                        {n.subject}
                        {n.teacherName ? ` · ${n.teacherName}` : ""}
                      </div>
                      <h3 className="font-display font-bold text-base text-[#1C1917] mt-1">{n.title}</h3>
                    </div>
                    {isSafeHttpUrl(n.url) && (
                      <a
                        href={n.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#7B1E1E] hover:underline self-start"
                      >
                        Open Note <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ==================== HOMEWORK ==================== */}
      {activeTab === "homework" && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-[#57534E] tabular-nums">
              {pendingHwCount} pending · {homeworkList.length - pendingHwCount} completed
            </p>
            <SubjectFilter subjects={subjects} value={subjectFilter} onChange={setSubjectFilter} />
          </div>

          {filteredHomework.length === 0 ? (
            <div className="bg-white rounded-[20px] border border-[#E7E5E4] p-10 text-center text-sm text-[#78716C]">
              No homework assigned right now.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredHomework.map((h) => {
                const done = Boolean(hwDoneMap[h.id]);
                const overdue = !done && h.dueDate && h.dueDate < todayIso;
                return (
                  <div
                    key={h.id}
                    className="bg-white rounded-[20px] border border-[#E7E5E4] p-5 flex flex-wrap items-center justify-between gap-4"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <ClipboardList className="w-3.5 h-3.5 text-[#7B1E1E]" />
                        <span className="font-medium text-[#57534E]">{h.subject}</span>
                        {h.dueDate && (
                          <>
                            <span className="text-[#78716C]">·</span>
                            <span className={`tabular-nums font-medium ${overdue ? "text-[#B91C1C]" : "text-[#78716C]"}`}>
                              {overdue ? `Overdue (${h.dueDate})` : `Due ${h.dueDate}`}
                            </span>
                          </>
                        )}
                        {h.teacherName && (
                          <>
                            <span className="text-[#78716C]">·</span>
                            <span className="text-[#78716C]">{h.teacherName}</span>
                          </>
                        )}
                      </div>
                      <h3 className={`font-display font-bold text-base mt-1 ${done ? "line-through text-[#78716C]" : "text-[#1C1917]"}`}>
                        {h.title}
                      </h3>
                      {isSafeHttpUrl(h.url) && (
                        <a
                          href={h.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#7B1E1E] hover:underline mt-2"
                        >
                          Open Worksheet <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => toggleHwDone(h.id)}
                      className={`inline-flex items-center gap-1.5 text-xs font-semibold rounded-full px-4 py-2 whitespace-nowrap transition-colors shrink-0 ${
                        done
                          ? "bg-[#CCFBF1] text-[#0F766E] hover:bg-[#99F6E4]"
                          : "border border-[#E7E5E4] text-[#1C1917] hover:border-[#0F766E] hover:text-[#0F766E]"
                      }`}
                    >
                      {done ? <CheckCircle2 className="w-4 h-4" /> : <Circle className="w-4 h-4" />}
                      {done ? "Completed" : "Mark Done"}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ==================== ANNOUNCEMENTS ==================== */}
      {activeTab === "announcements" && (
        announcements.length === 0 ? (
          <div className="bg-white rounded-[20px] border border-[#E7E5E4] p-10 text-center text-sm text-[#78716C]">
            No announcements posted in this batch yet.
          </div>
        ) : (
          <div className="bg-white rounded-[20px] border border-[#E7E5E4] divide-y divide-[#E7E5E4]">
            {announcements.map((a) => (
              <div key={a.id} className="p-6">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="font-display font-bold text-base text-[#1C1917]">{a.title}</h3>
                  <span className="text-xs text-[#78716C] tabular-nums">{fmtTs(a.createdAt)}</span>
                </div>
                {a.message && (
                  <p className="text-sm text-[#57534E] mt-2 whitespace-pre-line leading-relaxed">
                    {a.message}
                  </p>
                )}
                {a.teacherName && (
                  <p className="text-xs text-[#78716C] mt-2">Posted by {a.teacherName}</p>
                )}
              </div>
            ))}
          </div>
        )
      )}

      {/* ==================== ASK DOUBT ==================== */}
      {activeTab === "doubts" && (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={submitDoubt}
            className="lg:col-span-5 bg-white rounded-[20px] border border-[#E7E5E4] p-6 space-y-4"
          >
            <div>
              <h2 className="font-display text-lg font-bold text-[#1C1917]">Ask a Doubt</h2>
              <p className="text-xs text-[#78716C] mt-0.5">
                Sent directly to your teachers in {batchName}.
              </p>
            </div>
            <div>
              <label className="text-xs font-medium text-[#57534E] block mb-1.5">Subject</label>
              <select
                value={doubtSubject}
                onChange={(e) => setDoubtSubject(e.target.value)}
                className="w-full border border-[#E7E5E4] rounded-xl px-3.5 py-2.5 text-sm bg-white outline-none focus:border-[#7B1E1E]"
              >
                {(subjects.length > 0 ? subjects : ["General"]).map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-[#57534E] block mb-1.5">Your Question</label>
              <textarea
                rows={4}
                required={!doubtFile}
                maxLength={1000}
                value={doubtText}
                onChange={(e) => setDoubtText(e.target.value)}
                placeholder="Write your question clearly or attach a photo of your notebook…"
                className="w-full border border-[#E7E5E4] rounded-xl px-3.5 py-2.5 text-sm outline-none focus:border-[#7B1E1E] resize-none"
              />
            </div>
            <div>
              <input
                ref={doubtFileRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                capture="environment"
                onChange={handleDoubtPhoto}
                className="hidden"
              />
              {doubtPreview ? (
                <div className="relative inline-block">
                  <img
                    src={doubtPreview}
                    alt="Notebook preview"
                    className="max-h-36 rounded-xl border border-[#E7E5E4] object-contain bg-[#FAF9F6]"
                  />
                  <button
                    type="button"
                    onClick={clearDoubtPhoto}
                    className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-[#1C1917] text-white flex items-center justify-center shadow"
                    aria-label="Remove photo"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => doubtFileRef.current?.click()}
                  className="w-full border border-dashed border-[#D6D3D1] hover:border-[#7B1E1E] rounded-xl px-4 py-3 text-xs font-medium text-[#57534E] hover:text-[#7B1E1E] bg-[#FAF9F6] inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <Camera className="w-4 h-4" /> Attach notebook photo (optional)
                </button>
              )}
              <p className="text-[11px] text-[#78716C] mt-1">
                PNG, JPG, or WebP up to 6 MB. Teachers can annotate it directly.
              </p>
            </div>
            <button
              type="submit"
              disabled={doubtBusy || (!doubtText.trim() && !doubtFile)}
              className="w-full inline-flex items-center justify-center gap-1.5 bg-[#7B1E1E] hover:bg-[#611717] disabled:opacity-60 text-white text-sm font-semibold rounded-full px-5 py-2.5 transition-colors"
            >
              <Send className="w-4 h-4" /> {doubtBusy ? "Sending..." : "Send Doubt"}
            </button>
            {doubtErr && <p className="text-xs text-[#B91C1C]">{doubtErr}</p>}
            {doubtMsg && <p className="text-xs text-[#0F766E] font-medium">{doubtMsg}</p>}
          </form>

          <div className="lg:col-span-7 space-y-3">
            <h2 className="font-display text-lg font-bold text-[#1C1917]">
              Your Batch Doubts ({doubts.length})
            </h2>
            {doubts.length === 0 ? (
              <div className="bg-white rounded-[20px] border border-[#E7E5E4] p-8 text-center text-sm text-[#78716C]">
                You haven&apos;t asked any doubt in this batch yet.
              </div>
            ) : (
              doubts.map((d) => (
                <DoubtThread
                  key={d.id}
                  doubt={d}
                  user={user}
                  mode="student"
                  senderName={user?.displayName || user?.email?.split("@")[0] || "Student"}
                />
              ))
            )}
          </div>
        </div>
      )}

      {/* ==================== BOARD-STYLE TEST PAPERS ==================== */}
      {activeTab === "papers" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-bold text-[#1C1917]">Test Papers</h2>
              <p className="text-xs text-[#78716C]">
                Section A (MCQs), Section B (Very Short), Section C (Short), and Section D (Long) papers for this batch.
              </p>
            </div>
            <Link to="/tests" className="text-xs font-semibold text-[#7B1E1E] hover:underline">
              All my batch papers →
            </Link>
          </div>
          <BatchTestPapersList
            papers={(() => {
              const seenTitles = new Set(
                testPapers.map((p) => String(p.title || "").trim().toLowerCase())
              );
              const extras = getPyqPapersForBatch(batchId)
                .filter((p) => !seenTitles.has(String(p.title || "").trim().toLowerCase()))
                .map((p) => ({
                  ...p,
                  batchId,
                  batchName: batchName || batchId,
                }));
              return [...testPapers, ...extras];
            })()}
            attemptsByTest={Object.fromEntries(testAttempts.map((a) => [a.testId, a]))}
            emptyText="Your teachers haven't published a test paper for this batch yet."
          />
        </div>
      )}

      {/* ==================== LEGACY TESTS (if available) ==================== */}
      {activeTab === "tests" && (
        <div className="grid md:grid-cols-2 gap-4">
          {legacyTests.map((t) => (
            <div key={t.id} className="bg-white rounded-[20px] border border-[#E7E5E4] p-5">
              <div className="text-xs text-[#78716C]">{t.subject}</div>
              <div className="font-display font-bold text-base mt-1 text-[#1C1917]">{t.title}</div>
              <div className="text-xs text-[#78716C] mt-1 tabular-nums">
                {t.questions} questions · {t.duration_min} min
              </div>
              <div className="flex items-center justify-between mt-4">
                <div className="text-sm tabular-nums">
                  {t.best !== null ? (
                    <>Best: <b className="text-[#7B1E1E]">{t.best}/{t.questions}</b></>
                  ) : (
                    <span className="text-[#78716C]">Not attempted</span>
                  )}
                </div>
                <Link
                  to={`/portal/test/${t.id}?batch=${batchId}`}
                  className="bg-[#7B1E1E] hover:bg-[#611717] text-white text-xs font-semibold rounded-full px-5 py-2 whitespace-nowrap"
                >
                  {t.attempts ? "Retake" : "Start"}
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
