import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  ArrowRight,
  BarChart3,
  Bell,
  BookOpen,
  CalendarClock,
  Camera,
  Check,
  ClipboardList,
  Clock,
  Copy,
  FilePlus2,
  FileText,
  Globe,
  Loader2,
  Lock,
  LogOut,
  Mail,
  MessageSquare,
  PenTool,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Send,
  Trash2,
  Upload,
  Users,
  Video,
} from "lucide-react";
import { toast } from "sonner";
import * as pdfjsLib from "pdfjs-dist/legacy/build/pdf";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/useAuth";
import { InlineLogin } from "@/components/DoubtBox";
import SmartboardAnnotator from "@/components/SmartboardAnnotator";
import { TeacherLivePollsPanel } from "@/components/BatchLivePolls";
import TeacherTestPapersPanel from "@/components/TeacherTestPapersPanel";
import DoubtThread from "@/components/DoubtThread";
import { isValidDoubtImageId } from "@/lib/doubtThreadDb";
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
  fetchTeacherCockpitData,
  fmtScheduled,
  fmtTs,
  getMyTeacherProfile,
  signOutAndTrack,
  updateBatchClass,
} from "@/lib/firestoreDb";
import {
  buildPdfPageOrder,
  createSmartboardDoc,
  deleteSmartboardDoc,
  fetchMySmartboardDocs,
  makeBlankPageDescriptor,
  updateSmartboardDoc,
  uploadSmartboardPdf,
} from "@/lib/smartboardDb";
import { clearActiveRole, setActiveRole } from "@/lib/roleMode";

pdfjsLib.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.js";

// Warm EduMotion XI brand tokens (#FAF9F6 / #FFFFFF / #E7E5E4 / #7B1E1E / #F5B400)
const CARD = "bg-white rounded-[20px] border border-[#E7E5E4] bento-shadow";
const INPUT =
  "w-full h-11 border border-[#E7E5E4] rounded-2xl px-4 text-sm outline-none focus:border-[#7B1E1E] bg-white text-[#292524]";
const TEXTAREA =
  "w-full border border-[#E7E5E4] rounded-2xl px-4 py-3 text-sm outline-none focus:border-[#7B1E1E] bg-white text-[#292524]";
const BTN_PRIMARY =
  "h-10 px-5 rounded-full bg-[#7B1E1E] hover:bg-[#631818] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60 whitespace-nowrap";
const BTN_GOLD =
  "h-10 px-5 rounded-full bg-[#F5B400] hover:bg-[#D99E00] text-[#292524] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60 whitespace-nowrap";
const BTN_OUTLINE =
  "h-9 px-4 rounded-full border border-[#E7E5E4] bg-white hover:border-[#7B1E1E] text-[#292524] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap";

const STATUS_BADGE = {
  scheduled: "bg-[#E0E7FF] text-[#3730A3]",
  live: "bg-[#FEE2E2] text-[#B91C1C]",
  completed: "bg-[#CCFBF1] text-[#0F766E]",
  cancelled: "bg-[#F5F5F4] text-[#78716C]",
};

function isPlaceholderPdfUrl(url) {
  const s = String(url || "").trim();
  if (!s) return true;
  return s.includes("REPLACE") || s.includes("YOUR_FILE_ID") || s.includes("file/file/preview");
}

function fmtRelativeTs(ts) {
  if (!ts) return "Just now";
  const ms = typeof ts.toMillis === "function" ? ts.toMillis() : Number(ts) || 0;
  if (!ms) return "Just now";
  const diff = Math.max(0, Date.now() - ms);
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return new Date(ms).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

function fmtTimeShort(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
}

function getCountdownLabel(cls) {
  if (!cls) return "";
  if (cls.status === "live") return "LIVE NOW";
  const d = new Date(cls.scheduledAt);
  if (Number.isNaN(d.getTime())) return "UPCOMING";
  const diffMin = Math.round((d.getTime() - Date.now()) / 60000);
  if (diffMin <= 0 && diffMin >= -90) return "STARTING NOW";
  if (diffMin > 0 && diffMin < 60) return `IN ${diffMin} MIN`;
  const todayStr = new Date().toDateString();
  const tom = new Date(Date.now() + 86400000).toDateString();
  if (d.toDateString() === todayStr) return `TODAY · ${fmtTimeShort(cls.scheduledAt)}`;
  if (d.toDateString() === tom) return `TOMORROW · ${fmtTimeShort(cls.scheduledAt)}`;
  return fmtScheduled(cls.scheduledAt);
}

function normalizeSubjectKey(s) {
  return String(s || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function matchesTeacherSubject(chapterSubjectName, chapterSubjectId, teacherSubjects) {
  if (!Array.isArray(teacherSubjects) || teacherSubjects.length === 0) return false;
  const cname = normalizeSubjectKey(chapterSubjectName);
  const cid = normalizeSubjectKey(chapterSubjectId);
  return teacherSubjects.some((ts) => {
    const tk = normalizeSubjectKey(ts);
    if (!tk) return false;
    return cname.includes(tk) || tk.includes(cname) || cid.includes(tk) || tk.includes(cid);
  });
}

function initialsOf(name) {
  const parts = String(name || "S").trim().split(/\s+/);
  return ((parts[0]?.[0] || "") + (parts[1]?.[0] || "")).toUpperCase() || "S";
}

export default function TeacherPanel() {
  const user = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [roleState, setRoleState] = useState(null); // { isAdmin, teacher }

  const [tab, setTab] = useState(() => {
    const t = searchParams.get("tab") || "home";
    return ["home", "boards", "chapters", "batches"].includes(t) ? t : "home";
  });
  const [batchSubTab, setBatchSubTab] = useState("classes");

  // Scoped teacher data
  const [allBatches, setAllBatches] = useState([]);
  const [batchId, setBatchId] = useState("");
  const [cockpit, setCockpit] = useState({ classes: [], openDoubts: [], rosters: [] });
  const [loadingCockpit, setLoadingCockpit] = useState(false);

  // Active batch detail data
  const [classes, setClasses] = useState([]);
  const [announcements, setAnnouncements] = useState([]);
  const [materials, setMaterials] = useState([]);
  const [doubts, setDoubts] = useState([]);
  const [roster, setRoster] = useState([]);
  const [loadingBatch, setLoadingBatch] = useState(false);
  const [studentSearch, setStudentSearch] = useState("");
  const [copiedKey, setCopiedKey] = useState("");

  // Smartboard library
  const [boards, setBoards] = useState([]);
  const [loadingBoards, setLoadingBoards] = useState(false);
  const [activeBoard, setActiveBoard] = useState(null);
  const [boardSearch, setBoardSearch] = useState("");
  const [boardFilter, setBoardFilter] = useState("all");
  const [uploadingPdf, setUploadingPdf] = useState(false);
  const uploadInputRef = useRef(null);

  // Chapters browser (Assigned subjects first!)
  const [catalogClasses, setCatalogClasses] = useState([]);
  const [selClassId, setSelClassId] = useState("all");
  const [subjectScope, setSubjectScope] = useState("mine"); // "mine" | "all"
  const [selSubjectId, setSelSubjectId] = useState("all");
  const [chapterSearch, setChapterSearch] = useState("");
  const [allChapters, setAllChapters] = useState([]);
  const [loadingChapters, setLoadingChapters] = useState(false);

  // Forms
  const [classForm, setClassForm] = useState({
    subject: "",
    title: "",
    description: "",
    youtubeUrl: "",
    scheduledAt: "",
    status: "scheduled",
  });
  const [editingClassId, setEditingClassId] = useState(null);
  const [annForm, setAnnForm] = useState({ title: "", message: "" });
  const [matForm, setMatForm] = useState({ subject: "", kind: "notes", title: "", url: "", dueDate: "" });
  const [doubtFilter, setDoubtFilter] = useState("open");
  const [drafts, setDrafts] = useState({});
  const [homeReplyDrafts, setHomeReplyDrafts] = useState({});
  const [sendingDoubtId, setSendingDoubtId] = useState("");

  // Load static batch list + classes list
  useEffect(() => {
    api.get("/live/batches").then((r) => setAllBatches(Array.isArray(r.data) ? r.data : [])).catch(() => {});
    api.get("/catalog/classes").then((r) => setCatalogClasses(Array.isArray(r.data) ? r.data : [])).catch(() => {});
  }, []);

  // Load user role
  useEffect(() => {
    if (!user) {
      setRoleState(null);
      return;
    }
    Promise.allSettled([checkIsAdmin(user), getMyTeacherProfile(user)]).then(([a, t]) => {
      setRoleState({
        isAdmin: a.status === "fulfilled" ? Boolean(a.value) : false,
        teacher: t.status === "fulfilled" ? t.value : null,
      });
    });
  }, [user]);

  const isListedTeacher = Boolean(roleState?.teacher);
  const teacherSubjects = useMemo(
    () => (Array.isArray(roleState?.teacher?.subjects) ? roleState.teacher.subjects : []),
    [roleState?.teacher?.subjects]
  );

  // STRICT SCOPING: Teacher View ALWAYS shows ONLY the teacher's assigned batchIds,
  // even when the account is also an Admin (like Ayush Maurya)!
  const allowedBatches = useMemo(() => {
    if (!roleState?.teacher) return [];
    const assigned = new Set(roleState.teacher.batchIds || []);
    return allBatches.filter((b) => assigned.has(b.id));
  }, [roleState?.teacher, allBatches]);

  const assignedBatchIds = useMemo(
    () => allowedBatches.map((b) => b.id),
    [allowedBatches]
  );

  useEffect(() => {
    if (allowedBatches.length === 0) {
      setBatchId("");
      return;
    }
    if (!batchId || !allowedBatches.some((b) => b.id === batchId)) {
      setBatchId(allowedBatches[0].id);
    }
  }, [allowedBatches, batchId]);

  const loadBoards = useCallback(async () => {
    if (!user || !isListedTeacher) return;
    setLoadingBoards(true);
    try {
      // Strictly teacher's own boards inside Teacher View
      setBoards(await fetchMySmartboardDocs(user, false));
    } catch {
      setBoards([]);
    } finally {
      setLoadingBoards(false);
    }
  }, [user, isListedTeacher]);

  const loadCockpit = useCallback(async () => {
    if (!isListedTeacher || assignedBatchIds.length === 0) {
      setCockpit({ classes: [], openDoubts: [], rosters: [] });
      return;
    }
    setLoadingCockpit(true);
    try {
      const data = await fetchTeacherCockpitData(assignedBatchIds);
      setCockpit(data);
    } catch {
      setCockpit({ classes: [], openDoubts: [], rosters: [] });
    } finally {
      setLoadingCockpit(false);
    }
  }, [isListedTeacher, assignedBatchIds]);

  const loadBatchData = useCallback(async () => {
    if (!batchId || !assignedBatchIds.includes(batchId)) return;
    setLoadingBatch(true);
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
    setLoadingBatch(false);
  }, [batchId, assignedBatchIds]);

  useEffect(() => {
    if (user && isListedTeacher) {
      loadBoards();
    }
  }, [user, isListedTeacher, loadBoards]);

  useEffect(() => {
    if (isListedTeacher && assignedBatchIds.length > 0) {
      loadCockpit();
    }
  }, [isListedTeacher, assignedBatchIds, loadCockpit]);

  useEffect(() => {
    if (batchId && isListedTeacher && assignedBatchIds.includes(batchId)) {
      loadBatchData();
    }
  }, [batchId, isListedTeacher, assignedBatchIds, loadBatchData]);

  // Load catalog chapters across Classes 8–12 for "My Subjects" instant filtering
  useEffect(() => {
    const classIds =
      catalogClasses.length > 0
        ? catalogClasses.map((c) => c.id)
        : ["class-12", "class-11", "class-10", "class-9", "class-8"];
    setLoadingChapters(true);
    Promise.allSettled(classIds.map((cid) => api.get(`/catalog/classes/${cid}`)))
      .then((results) => {
        const flat = [];
        results.forEach((res, idx) => {
          if (res.status !== "fulfilled") return;
          const cid = classIds[idx];
          const cname =
            catalogClasses.find((c) => c.id === cid)?.name ||
            cid.replace("class-", "Class ");
          const subjects = res.value?.data?.subjects || [];
          for (const s of subjects) {
            for (const ch of s.chapters || []) {
              flat.push({
                ...ch,
                subject_id: ch.subject_id || s.id,
                subject_name: s.name || s.id,
                class_id: cid,
                class_name: cname,
              });
            }
          }
        });
        setAllChapters(flat);
      })
      .finally(() => setLoadingChapters(false));
  }, [catalogClasses]);

  const switchTab = (next) => {
    setTab(next);
    setSearchParams(next === "home" ? {} : { tab: next }, { replace: true });
  };

  // ---------- Computed Next Class, Today's Agenda, Unique Students ----------
  const batchNameMap = useMemo(() => {
    const m = new Map();
    allowedBatches.forEach((b) => m.set(b.id, b.name));
    return m;
  }, [allowedBatches]);

  const { nextClass, todayAgenda } = useMemo(() => {
    const now = Date.now();
    const active = cockpit.classes
      .filter((c) => c.status !== "cancelled" && c.status !== "completed")
      .map((c) => ({ ...c, _ms: new Date(c.scheduledAt).getTime() || 0 }))
      .sort((a, b) => {
        if (a.status === "live" && b.status !== "live") return -1;
        if (b.status === "live" && a.status !== "live") return 1;
        return a._ms - b._ms;
      });

    const upcoming = active.filter((c) => c.status === "live" || c._ms >= now - 90 * 60000);
    const next = upcoming[0] || active[0] || null;

    const todayStr = new Date().toDateString();
    const today = cockpit.classes
      .filter((c) => {
        const d = new Date(c.scheduledAt);
        return !Number.isNaN(d.getTime()) && d.toDateString() === todayStr && c.status !== "cancelled";
      })
      .sort((a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime());

    return { nextClass: next, todayAgenda: today };
  }, [cockpit.classes]);

  const uniqueStudentsCount = useMemo(() => {
    const s = new Set();
    cockpit.rosters.forEach((r) => s.add(r.uid || r.id));
    return s.size;
  }, [cockpit.rosters]);

  // ---------- Smartboard Handlers ----------
  const handleUploadNewPdf = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploadingPdf(true);
    try {
      const { fileId } = await uploadSmartboardPdf(user, file);
      let pageOrder = [makeBlankPageDescriptor("white")];
      try {
        const arr = new Uint8Array(await file.arrayBuffer());
        const pdf = await pdfjsLib.getDocument({ data: arr.slice(0) }).promise;
        pageOrder = buildPdfPageOrder(pdf.numPages);
      } catch {
        // Syncs in annotator
      }
      const cleanTitle = file.name.replace(/\.pdf$/i, "").trim() || "Uploaded PDF";
      const created = await createSmartboardDoc(user, roleState?.teacher, {
        title: cleanTitle,
        sourceType: "upload",
        serverFileId: fileId,
        batchId: batchId || "",
        pageOrder,
        sharedWithStudents: false,
      });
      setBoards((prev) => [created, ...prev]);
      setActiveBoard(created);
      toast.success("PDF ready on Smartboard!");
    } catch (err) {
      toast.error(err?.message || "Could not upload PDF.");
    } finally {
      setUploadingPdf(false);
    }
  };

  const handleCreateBlankBoard = async (bgStyle = "white") => {
    try {
      const created = await createSmartboardDoc(user, roleState?.teacher, {
        title: `Class Board · ${new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short" })}`,
        sourceType: "blank",
        batchId: batchId || "",
        pageOrder: [makeBlankPageDescriptor(bgStyle)],
        sharedWithStudents: false,
      });
      setBoards((prev) => [created, ...prev]);
      setActiveBoard(created);
    } catch (err) {
      toast.error(err?.message || "Could not create board.");
    }
  };

  const handleOpenChapterOnBoard = async (ch) => {
    const existing = boards.find((b) => b.chapterId === ch.id);
    if (existing) {
      setActiveBoard(existing);
      return;
    }
    const validPdf = !isPlaceholderPdfUrl(ch.notes_pdf);
    try {
      const created = await createSmartboardDoc(user, roleState?.teacher, {
        title: ch.name || "Chapter Board",
        sourceType: validPdf ? "chapter_pdf" : "blank",
        sourceUrl: validPdf ? ch.notes_pdf : "",
        classId: ch.class_id || "",
        subjectId: ch.subject_id || "",
        chapterId: ch.id,
        chapterName: ch.name || "",
        batchId: batchId || "",
        pageOrder: [makeBlankPageDescriptor("white")],
        sharedWithStudents: false,
      });
      setBoards((prev) => [created, ...prev]);
      setActiveBoard(created);
    } catch (err) {
      toast.error(err?.message || "Could not open chapter.");
    }
  };

  const toggleBoardShare = async (board) => {
    const next = !board.sharedWithStudents;
    try {
      await updateSmartboardDoc(board.id, { sharedWithStudents: next });
      setBoards((prev) =>
        prev.map((b) => (b.id === board.id ? { ...b, sharedWithStudents: next } : b))
      );
      toast.success(next ? "Shared with students!" : "Set to Private.");
    } catch {
      toast.error("Could not update sharing.");
    }
  };

  const handleDeleteBoard = async (board) => {
    try {
      await deleteSmartboardDoc(user, board);
      setBoards((prev) => prev.filter((b) => b.id !== board.id));
      toast.success("Board deleted.");
    } catch {
      toast.error("Could not delete board.");
    }
  };

  // ---------- Inline Doubt Reply (Home & Batch Tab) ----------
  const teacherName = roleState?.teacher?.name || user?.displayName || "Teacher";
  const replyHomeDoubt = async (doubt) => {
    const answer = (homeReplyDrafts[doubt.id] || "").trim();
    if (!answer) return;
    setSendingDoubtId(doubt.id);
    try {
      await answerDoubtRecord(doubt.id, { answer, answeredBy: teacherName });
      setHomeReplyDrafts((p) => ({ ...p, [doubt.id]: "" }));
      toast.success("Reply sent to student!");
      await Promise.all([loadCockpit(), doubt.batchId === batchId ? loadBatchData() : Promise.resolve()]);
    } catch {
      toast.error("Could not send reply.");
    } finally {
      setSendingDoubtId("");
    }
  };

  const replyBatchDoubt = async (dId) => {
    const answer = (drafts[dId] || "").trim();
    if (!answer) return;
    try {
      await answerDoubtRecord(dId, { answer, answeredBy: teacherName });
      setDrafts((p) => ({ ...p, [dId]: "" }));
      toast.success("Reply sent!");
      await Promise.all([loadBatchData(), loadCockpit()]);
    } catch {
      toast.error("Could not save reply.");
    }
  };

  const copyText = (key, text, label = "Copied!") => {
    try {
      navigator.clipboard?.writeText(text);
      setCopiedKey(key);
      toast.success(label);
      setTimeout(() => setCopiedKey(""), 1600);
    } catch {
      toast.info("Copy not supported here.");
    }
  };

  // ---------- Guards ----------
  if (user === undefined || (user && !roleState)) {
    return (
      <div className="min-h-screen bg-[#FAF9F6] flex items-center justify-center">
        <Loader2 className="w-7 h-7 animate-spin text-[#7B1E1E]" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-[#FAF9F6] flex items-center justify-center p-6">
        <div className={`${CARD} w-full max-w-md p-8`}>
          <div className="flex items-center gap-3 mb-5">
            <div className="w-10 h-10 rounded-2xl bg-[#7B1E1E] text-[#F5B400] flex items-center justify-center font-display font-extrabold text-lg">
              E
            </div>
            <div>
              <div className="text-[10px] font-mono-em uppercase tracking-[0.2em] text-[#7B1E1E]">
                Teacher Portal
              </div>
              <div className="font-display font-bold text-xl text-[#292524] leading-tight">
                EduMotion XI Faculty
              </div>
            </div>
          </div>
          <InlineLogin message="Sign in with your assigned faculty Gmail account to teach on Smartboard and manage your assigned batches." />
          <div className="mt-5 pt-4 border-t border-[#E7E5E4] text-center">
            <Link to="/" className="text-xs font-semibold text-[#78716C] hover:text-[#7B1E1E]">
              ← Back to Student App
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (!isListedTeacher) {
    return (
      <div className="min-h-screen bg-[#FAF9F6] flex items-center justify-center p-6" data-testid="teacher-denied-page">
        <div className={`${CARD} w-full max-w-lg p-8`}>
          <div className="font-display font-bold text-2xl text-[#7B1E1E]">
            {roleState.isAdmin ? "Not added to a Teacher profile yet" : "Teacher access required"}
          </div>
          <p className="text-sm text-[#78716C] mt-2 leading-relaxed">
            {roleState.isAdmin ? (
              <>
                To use Teacher View strictly with your own assigned batches & students, add <b>{user.email}</b> under <b>Admin → Teachers</b> and select your batches & subjects.
              </>
            ) : (
              <>
                <b>{user.email}</b> is not listed as an active Teacher. Please contact Admin or continue as a Student.
              </>
            )}
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            {roleState.isAdmin && (
              <Link to="/admin" className={BTN_PRIMARY}>
                Open Admin → Teachers
              </Link>
            )}
            <Link
              to="/portal"
              onClick={() => setActiveRole(user.uid, "student")}
              className={BTN_OUTLINE}
            >
              Continue as Student
            </Link>
            <button type="button" onClick={() => signOutAndTrack(user)} className={BTN_OUTLINE}>
              Switch Account
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (activeBoard) {
    return (
      <SmartboardAnnotator
        docMeta={activeBoard}
        user={user}
        readOnly={false}
        onBack={() => {
          setActiveBoard(null);
          loadBoards();
        }}
        onDocChange={(updated) => {
          setActiveBoard(updated);
          setBoards((prev) => prev.map((b) => (b.id === updated.id ? { ...b, ...updated } : b)));
        }}
      />
    );
  }

  // ---------- Filtered Lists ----------
  const activeBatch = allowedBatches.find((b) => b.id === batchId);
  const subjectChoices =
    teacherSubjects.length > 0 ? teacherSubjects : activeBatch?.subjects || ["General"];

  const filteredBoards = boards.filter((b) => {
    const q = boardSearch.trim().toLowerCase();
    const ok =
      !q ||
      String(b.title || "").toLowerCase().includes(q) ||
      String(b.chapterName || "").toLowerCase().includes(q);
    if (!ok) return false;
    if (boardFilter === "shared") return Boolean(b.sharedWithStudents);
    if (boardFilter === "all") return true;
    return b.sourceType === boardFilter;
  });

  const mySubjectChapters = allChapters.filter((ch) =>
    matchesTeacherSubject(ch.subject_name, ch.subject_id, teacherSubjects)
  );
  const effectiveSubjectScope =
    subjectScope === "mine" && mySubjectChapters.length > 0 ? "mine" : "all";
  const baseChapters =
    effectiveSubjectScope === "mine" ? mySubjectChapters : allChapters;
  const scopedByClass =
    selClassId === "all" ? baseChapters : baseChapters.filter((c) => c.class_id === selClassId);
  const subjectOptions = Array.from(
    new Map(scopedByClass.map((c) => [c.subject_id, c.subject_name])).entries()
  );
  const filteredChapters = scopedByClass.filter((c) => {
    if (selSubjectId !== "all" && c.subject_id !== selSubjectId) return false;
    const q = chapterSearch.trim().toLowerCase();
    return (
      !q ||
      String(c.name || "").toLowerCase().includes(q) ||
      String(c.subject_name || "").toLowerCase().includes(q)
    );
  });

  const filteredRoster = roster.filter((r) => {
    const q = studentSearch.trim().toLowerCase();
    if (!q) return true;
    return [r.studentName, r.studentId, r.email, r.phone, r.parentPhone, r.school, r.optionLabel]
      .some((v) => String(v || "").toLowerCase().includes(q));
  });

  const shownDoubts = doubts.filter((d) => doubtFilter === "all" || d.status === doubtFilter);
  const batchOpenDoubts = doubts.filter((d) => d.status === "open").length;
  const totalOpenDoubts = cockpit.openDoubts.length;

  // Batch Form Handlers
  const saveClass = async (e) => {
    e.preventDefault();
    if (!batchId) return;
    try {
      const payload = { ...classForm, subject: classForm.subject || subjectChoices[0] || "General" };
      if (editingClassId) {
        await updateBatchClass(batchId, editingClassId, payload);
        toast.success("Class updated!");
      } else {
        await createBatchClass(batchId, user, payload);
        toast.success("Class scheduled!");
      }
      setClassForm({ subject: "", title: "", description: "", youtubeUrl: "", scheduledAt: "", status: "scheduled" });
      setEditingClassId(null);
      await Promise.all([loadBatchData(), loadCockpit()]);
    } catch (err) {
      toast.error(err?.message || "Could not save class.");
    }
  };

  const postAnn = async (e) => {
    e.preventDefault();
    if (!batchId) return;
    try {
      await createBatchAnnouncement(batchId, user, annForm);
      setAnnForm({ title: "", message: "" });
      toast.success("Announcement posted!");
      await loadBatchData();
    } catch {
      toast.error("Could not post announcement.");
    }
  };

  const addMaterial = async (e) => {
    e.preventDefault();
    if (!batchId) return;
    try {
      await createBatchMaterial(batchId, user, {
        ...matForm,
        subject: matForm.subject || subjectChoices[0] || "General",
      });
      setMatForm({ subject: "", kind: "notes", title: "", url: "", dueDate: "" });
      toast.success("Material shared with batch!");
      await loadBatchData();
    } catch (err) {
      toast.error(err?.message || "Please enter a valid https:// link.");
    }
  };

  const TOP_TABS = [
    ["home", "Home"],
    ["boards", "My Boards"],
    ["chapters", "Chapters"],
    ["batches", `My Batches${totalOpenDoubts ? ` (${totalOpenDoubts})` : ""}`],
  ];

  const BATCH_TABS = [
    ["classes", "Classes", CalendarClock],
    ["papers", "Test Papers", ClipboardList],
    ["polls", "Live Polls", BarChart3],
    ["doubts", `Doubts (${batchOpenDoubts})`, MessageSquare],
    ["announcements", "Notices", Bell],
    ["materials", "Notes & HW", FileText],
    ["students", `Students (${roster.length})`, Users],
  ];

  const firstName = teacherName.trim().split(/\s+/)[0] || "Teacher";
  const todayFormatted = new Date().toLocaleDateString("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "short",
  });

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-[#292524]" data-testid="teacher-studio">
      <input
        ref={uploadInputRef}
        type="file"
        accept="application/pdf"
        className="hidden"
        onChange={handleUploadNewPdf}
      />

      {/* Clean Single-Row Brand Header */}
      <header className="sticky top-0 z-30 bg-[#FAF9F6]/92 backdrop-blur-md border-b border-[#E7E5E4]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <button type="button" onClick={() => switchTab("home")} className="flex items-center gap-2.5 shrink-0">
            <div className="w-9 h-9 rounded-xl bg-[#7B1E1E] text-[#F5B400] flex items-center justify-center font-display font-extrabold text-base">
              E
            </div>
            <div className="text-left leading-tight">
              <div className="font-display font-bold text-[15px] text-[#292524]">EduMotion XI</div>
              <div className="text-[10px] font-mono-em uppercase tracking-[0.16em] text-[#7B1E1E]">
                Faculty
              </div>
            </div>
          </button>

          <nav className="hidden md:flex items-center bg-white border border-[#E7E5E4] rounded-full p-1 gap-0.5">
            {TOP_TABS.map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => switchTab(id)}
                data-testid={`studio-nav-${id}`}
                className={`h-8 px-4 rounded-full text-xs font-semibold transition-all whitespace-nowrap ${
                  tab === id ? "bg-[#7B1E1E] text-white shadow-sm" : "text-[#57534E] hover:text-[#7B1E1E]"
                }`}
              >
                {label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => uploadInputRef.current?.click()}
              disabled={uploadingPdf}
              className={BTN_PRIMARY}
              data-testid="studio-upload-pdf-btn"
            >
              {uploadingPdf ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">Upload PDF</span>
            </button>
            <Link
              to="/profile"
              onClick={() => clearActiveRole(user.uid)}
              className="hidden sm:inline-flex h-10 px-3.5 rounded-full border border-[#E7E5E4] bg-white hover:border-[#7B1E1E] text-xs font-semibold text-[#57534E] items-center"
            >
              Switch Role
            </Link>
            <button
              type="button"
              onClick={() => signOutAndTrack(user)}
              className="h-10 w-10 rounded-full border border-[#E7E5E4] bg-white hover:border-[#7B1E1E] hover:text-[#7B1E1E] text-[#78716C] flex items-center justify-center"
              title="Sign out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="md:hidden px-4 pb-2.5 flex items-center gap-1.5 overflow-x-auto scrollbar-hide">
          {TOP_TABS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => switchTab(id)}
              className={`h-8 px-4 rounded-full text-xs font-semibold shrink-0 transition-colors ${
                tab === id ? "bg-[#7B1E1E] text-white" : "bg-white border border-[#E7E5E4] text-[#57534E]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-7 pb-20 space-y-7">
        {/* ==================== TAB 1: HOME COCKPIT ==================== */}
        {tab === "home" && (
          <div className="space-y-7 fade-up">
            {/* Editorial Today's Teaching Agenda & Next Class Hero */}
            <section
              className="rounded-[24px] p-6 sm:p-8 text-white relative overflow-hidden"
              style={{
                background:
                  "linear-gradient(125deg, #631818 0%, #7B1E1E 52%, #8F2424 100%)",
                boxShadow: "0 16px 40px -16px rgba(123, 30, 30, 0.45)",
              }}
            >
              <div
                className="absolute -right-24 -top-24 w-72 h-72 rounded-full pointer-events-none"
                style={{ background: "radial-gradient(circle, rgba(245,180,0,0.22) 0%, transparent 70%)" }}
              />
              <div className="relative z-10 grid lg:grid-cols-12 gap-6 items-center">
                {/* Left Greeting & Quick Stats */}
                <div className="lg:col-span-7 space-y-4">
                  <div className="text-[11px] font-mono-em uppercase tracking-[0.2em] text-[#FDE68A]">
                    {todayFormatted} · {allowedBatches.length} Assigned Batch{allowedBatches.length === 1 ? "" : "es"}
                  </div>
                  <div>
                    <h1 className="font-display text-3xl sm:text-4xl font-bold leading-tight">
                      Namaste, {firstName}
                    </h1>
                    <p className="text-sm text-white/80 mt-1.5">
                      {teacherSubjects.join(" · ") || "Faculty"} — ready for today&apos;s classes and student doubts.
                    </p>
                  </div>

                  {/* Quick Actions */}
                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => uploadInputRef.current?.click()}
                      className="h-10 px-5 rounded-full bg-[#F5B400] hover:bg-[#E0A500] text-[#292524] text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                    >
                      <Upload className="w-3.5 h-3.5" /> Upload PDF
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCreateBlankBoard("white")}
                      data-testid="studio-new-blank-btn"
                      className="h-10 px-5 rounded-full bg-white/15 hover:bg-white/25 border border-white/25 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                    >
                      <FilePlus2 className="w-3.5 h-3.5" /> Blank Board
                    </button>
                    <button
                      type="button"
                      onClick={() => switchTab("chapters")}
                      className="h-10 px-4 rounded-full text-white/90 hover:text-white text-xs font-semibold inline-flex items-center gap-1"
                    >
                      Browse My Chapters <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Clean Inline Stats Strip */}
                  <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-2 text-xs text-white/85 border-t border-white/15">
                    <span>
                      <b className="font-mono-em text-white text-sm tabular-nums">{uniqueStudentsCount}</b> Students
                    </span>
                    <span>
                      <b className="font-mono-em text-white text-sm tabular-nums">{boards.length}</b> Smartboards
                    </span>
                    <span>
                      <b className="font-mono-em text-[#FDE68A] text-sm tabular-nums">{totalOpenDoubts}</b> Open Doubts
                    </span>
                    <span>
                      <b className="font-mono-em text-white text-sm tabular-nums">{todayAgenda.length}</b> Classes Today
                    </span>
                  </div>
                </div>

                {/* Right Spotlight: Next Class Card */}
                <div className="lg:col-span-5">
                  <div className="rounded-[20px] bg-white/12 backdrop-blur-md border border-white/20 p-5 space-y-3">
                    {nextClass ? (
                      <>
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-[10px] font-mono-em uppercase tracking-[0.16em] text-[#FDE68A]">
                            <Clock className="w-3 h-3" /> {getCountdownLabel(nextClass)}
                          </span>
                          <span className="text-[11px] text-white/75 truncate">
                            {batchNameMap.get(nextClass.batchId) || nextClass.batchId}
                          </span>
                        </div>
                        <div>
                          <div className="font-display font-bold text-xl leading-snug">
                            {nextClass.title}
                          </div>
                          <div className="text-xs text-white/75 mt-1">
                            {nextClass.subject} · {fmtScheduled(nextClass.scheduledAt)}
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => handleCreateBlankBoard("white")}
                            className="h-9 px-4 rounded-full bg-white text-[#7B1E1E] text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[#FAF9F6]"
                          >
                            <PenTool className="w-3.5 h-3.5" /> Open Board
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setBatchId(nextClass.batchId);
                              setBatchSubTab("classes");
                              switchTab("batches");
                            }}
                            className="h-9 px-3.5 rounded-full bg-white/10 hover:bg-white/20 text-white text-xs font-semibold"
                          >
                            Manage Class
                          </button>
                        </div>
                      </>
                    ) : (
                      <div className="space-y-3 py-2">
                        <div className="text-[10px] font-mono-em uppercase tracking-[0.16em] text-[#FDE68A]">
                          Next Class
                        </div>
                        <div className="font-display font-bold text-lg">No upcoming class yet</div>
                        <p className="text-xs text-white/75 leading-relaxed">
                          Schedule your next session for {allowedBatches[0]?.name || "your batch"} and it will spotlight right here.
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setBatchSubTab("classes");
                            switchTab("batches");
                          }}
                          className="h-9 px-4 rounded-full bg-white text-[#7B1E1E] text-xs font-bold inline-flex items-center gap-1.5"
                        >
                          <Plus className="w-3.5 h-3.5" /> Schedule Class
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Today's Compact Agenda Timeline Strip */}
              {todayAgenda.length > 0 && (
                <div className="relative z-10 mt-6 pt-4 border-t border-white/15 flex items-center gap-3 overflow-x-auto scrollbar-hide">
                  <span className="text-[10px] font-mono-em uppercase tracking-[0.16em] text-[#FDE68A] shrink-0">
                    Today
                  </span>
                  {todayAgenda.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setBatchId(c.batchId);
                        setBatchSubTab("classes");
                        switchTab("batches");
                      }}
                      className="shrink-0 bg-white/10 hover:bg-white/20 border border-white/15 rounded-full px-3.5 py-1.5 text-xs flex items-center gap-2 transition-colors"
                    >
                      <span className="font-mono-em text-[#FDE68A] tabular-nums">
                        {fmtTimeShort(c.scheduledAt)}
                      </span>
                      <span className="font-medium truncate max-w-[180px]">{c.title}</span>
                    </button>
                  ))}
                </div>
              )}
            </section>

            {/* Two-Column Working Desk: Recent Smartboards + Quick Doubt Inbox */}
            <div className="grid lg:grid-cols-12 gap-6">
              {/* Left: Recent Smartboards */}
              <div className={`${CARD} lg:col-span-6 flex flex-col`}>
                <div className="px-6 py-4 border-b border-[#E7E5E4] flex items-center justify-between">
                  <div>
                    <h2 className="font-display font-bold text-lg text-[#292524]">Recent Smartboards</h2>
                    <div className="text-xs text-[#78716C]">Pick up right where you left off</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => switchTab("boards")}
                    className="text-xs font-semibold text-[#7B1E1E] hover:underline whitespace-nowrap"
                  >
                    See all ({boards.length}) →
                  </button>
                </div>
                {loadingBoards ? (
                  <div className="p-10 text-center text-sm text-[#78716C]">Loading boards…</div>
                ) : boards.length === 0 ? (
                  <div className="p-10 text-center space-y-2">
                    <div className="font-display font-bold text-base text-[#292524]">No saved boards yet</div>
                    <p className="text-xs text-[#78716C]">Upload a PDF or open any chapter from your subjects.</p>
                  </div>
                ) : (
                  <div className="divide-y divide-[#E7E5E4]">
                    {boards.slice(0, 5).map((b) => (
                      <div
                        key={b.id}
                        className="px-6 py-3.5 flex items-center justify-between gap-3 hover:bg-[#FAF9F6] transition-colors"
                      >
                        <button
                          type="button"
                          onClick={() => setActiveBoard(b)}
                          className="text-left min-w-0 flex-1"
                        >
                          <div className="font-display font-bold text-sm text-[#292524] truncate">
                            {b.title}
                          </div>
                          <div className="text-[11px] text-[#78716C] mt-0.5 tabular-nums">
                            {b.sourceType === "upload" ? "PDF" : b.sourceType === "chapter_pdf" ? "Chapter" : "Board"} ·{" "}
                            {b.pageCount || 1} pg · {fmtRelativeTs(b.updatedAt)}
                          </div>
                        </button>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => toggleBoardShare(b)}
                            className={`h-8 px-2.5 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 border ${
                              b.sharedWithStudents
                                ? "bg-[#FDE68A]/60 border-[#F5B400] text-[#7B1E1E]"
                                : "bg-white border-[#E7E5E4] text-[#78716C]"
                            }`}
                            title={b.sharedWithStudents ? "Shared read-only" : "Private"}
                          >
                            {b.sharedWithStudents ? <Globe className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => setActiveBoard(b)}
                            className="h-8 px-3.5 rounded-full bg-[#7B1E1E] hover:bg-[#631818] text-white text-xs font-semibold"
                          >
                            Open
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Right: Quick Doubt Inbox (Strictly Teacher's Own Batches!) */}
              <div className={`${CARD} lg:col-span-6 flex flex-col`} data-testid="teacher-quick-doubt-inbox">
                <div className="px-6 py-4 border-b border-[#E7E5E4] flex items-center justify-between">
                  <div>
                    <h2 className="font-display font-bold text-lg text-[#292524]">Quick Doubt Inbox</h2>
                    <div className="text-xs text-[#78716C]">
                      {totalOpenDoubts} unanswered across your batches
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setBatchSubTab("doubts");
                      switchTab("batches");
                    }}
                    className="text-xs font-semibold text-[#7B1E1E] hover:underline whitespace-nowrap"
                  >
                    Open all →
                  </button>
                </div>
                {loadingCockpit ? (
                  <div className="p-10 text-center text-sm text-[#78716C]">Checking doubts…</div>
                ) : cockpit.openDoubts.length === 0 ? (
                  <div className="p-10 text-center space-y-2">
                    <div className="w-10 h-10 rounded-full bg-[#FDE68A]/50 text-[#7B1E1E] flex items-center justify-center mx-auto">
                      <Check className="w-5 h-5" />
                    </div>
                    <div className="font-display font-bold text-base text-[#292524]">All caught up!</div>
                    <p className="text-xs text-[#78716C]">No pending student doubts in your assigned batches.</p>
                  </div>
                ) : (
                  <div className="divide-y divide-[#E7E5E4]">
                    {cockpit.openDoubts.slice(0, 4).map((d) => (
                      <div key={d.id} className="p-5 space-y-2.5">
                        <div className="flex items-center justify-between gap-2 text-xs text-[#78716C]">
                          <span className="truncate">
                            <b className="text-[#292524]">{d.studentName}</b> ·{" "}
                            {batchNameMap.get(d.batchId) || d.subject || "Batch"}
                          </span>
                          <span className="font-mono-em text-[10px] shrink-0">
                            {fmtRelativeTs(d.createdAt)}
                          </span>
                        </div>
                        <p className="text-sm text-[#292524] leading-snug line-clamp-2">{d.question}</p>
                        {isValidDoubtImageId(d.questionImageId) && (
                          <button
                            type="button"
                            onClick={() => {
                              setBatchId(d.batchId);
                              setBatchSubTab("doubts");
                              switchTab("batches");
                            }}
                            className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#7B1E1E] hover:underline"
                          >
                            <Camera className="w-3.5 h-3.5" /> Notebook photo attached — Open &amp; annotate →
                          </button>
                        )}
                        <div className="flex items-center gap-2">
                          <input
                            value={homeReplyDrafts[d.id] || ""}
                            onChange={(e) =>
                              setHomeReplyDrafts((p) => ({ ...p, [d.id]: e.target.value }))
                            }
                            onKeyDown={(e) => {
                              if (e.key === "Enter" && (homeReplyDrafts[d.id] || "").trim()) {
                                replyHomeDoubt(d);
                              }
                            }}
                            placeholder="Write quick reply…"
                            className="flex-1 h-9 px-3.5 rounded-full border border-[#E7E5E4] bg-[#FAF9F6] text-xs outline-none focus:border-[#7B1E1E]"
                          />
                          <button
                            type="button"
                            disabled={!(homeReplyDrafts[d.id] || "").trim() || sendingDoubtId === d.id}
                            onClick={() => replyHomeDoubt(d)}
                            className="h-9 px-3.5 rounded-full bg-[#7B1E1E] hover:bg-[#631818] text-white text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-40 shrink-0"
                          >
                            <Send className="w-3 h-3" /> Send
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Bottom Strip: My Assigned Batches Snapshot */}
            {allowedBatches.length > 0 && (
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {allowedBatches.map((b) => {
                  const bCount = cockpit.rosters.filter((r) => r.batchId === b.id).length;
                  const bDoubts = cockpit.openDoubts.filter((d) => d.batchId === b.id).length;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => {
                        setBatchId(b.id);
                        setBatchSubTab("students");
                        switchTab("batches");
                      }}
                      className={`${CARD} bento-shadow-hover p-5 text-left transition-all flex items-center justify-between gap-3`}
                    >
                      <div className="min-w-0">
                        <div className="text-[10px] font-mono-em uppercase tracking-[0.14em] text-[#7B1E1E]">
                          Class {b.class_level}
                        </div>
                        <div className="font-display font-bold text-base text-[#292524] truncate mt-0.5">
                          {b.name}
                        </div>
                        <div className="text-xs text-[#78716C] mt-1 tabular-nums">
                          {bCount} student{bCount === 1 ? "" : "s"} · {bDoubts} open doubt{bDoubts === 1 ? "" : "s"}
                        </div>
                      </div>
                      <ArrowRight className="w-4 h-4 text-[#7B1E1E] shrink-0" />
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ==================== TAB 2: MY BOARDS ==================== */}
        {tab === "boards" && (
          <div className="space-y-6 fade-up">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[220px] max-w-md">
                <Search className="w-4 h-4 text-[#78716C] absolute left-4 top-1/2 -translate-y-1/2" />
                <input
                  value={boardSearch}
                  onChange={(e) => setBoardSearch(e.target.value)}
                  placeholder="Search boards or chapters…"
                  className={`${INPUT} pl-10 rounded-full`}
                />
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  ["all", "All"],
                  ["upload", "Uploaded"],
                  ["chapter_pdf", "Chapters"],
                  ["blank", "Whiteboards"],
                  ["shared", "Shared"],
                ].map(([id, lbl]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setBoardFilter(id)}
                    className={`h-9 px-4 rounded-full text-xs font-semibold transition-colors ${
                      boardFilter === id
                        ? "bg-[#7B1E1E] text-white"
                        : "bg-white border border-[#E7E5E4] text-[#57534E] hover:border-[#7B1E1E]"
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            {filteredBoards.length === 0 ? (
              <div className={`${CARD} p-12 text-center text-sm text-[#78716C]`}>
                No boards match this filter. Upload a PDF or start a blank whiteboard.
              </div>
            ) : (
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {filteredBoards.map((b) => (
                  <div
                    key={b.id}
                    className={`${CARD} bento-shadow-hover p-5 flex flex-col justify-between gap-5 transition-all`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 text-[11px] font-mono-em uppercase text-[#78716C]">
                        <span>
                          {b.sourceType === "upload" ? "PDF Upload" : b.sourceType === "chapter_pdf" ? "Chapter PDF" : "Whiteboard"}
                        </span>
                        <button
                          type="button"
                          onClick={() => toggleBoardShare(b)}
                          className={`inline-flex items-center gap-1 font-sans text-[11px] font-semibold px-2.5 py-0.5 rounded-full ${
                            b.sharedWithStudents ? "bg-[#FDE68A]/70 text-[#7B1E1E]" : "bg-[#F5F5F4] text-[#78716C]"
                          }`}
                        >
                          {b.sharedWithStudents ? <Globe className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                          {b.sharedWithStudents ? "Shared" : "Private"}
                        </button>
                      </div>
                      <h3 className="font-display font-bold text-lg text-[#292524] mt-3 line-clamp-2">
                        {b.title}
                      </h3>
                      <div className="text-xs text-[#78716C] mt-1 tabular-nums">
                        {b.pageCount || 1} page{(b.pageCount || 1) === 1 ? "" : "s"} · {fmtRelativeTs(b.updatedAt)}
                      </div>
                    </div>
                    <div className="flex items-center justify-between pt-3 border-t border-[#F5F5F4]">
                      <button type="button" onClick={() => setActiveBoard(b)} className={BTN_PRIMARY}>
                        Open Board
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteBoard(b)}
                        className="h-9 w-9 rounded-full text-[#78716C] hover:text-[#B91C1C] hover:bg-[#FEE2E2] flex items-center justify-center"
                        title="Delete board"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ==================== TAB 3: CHAPTERS (MY SUBJECTS FIRST!) ==================== */}
        {tab === "chapters" && (
          <div className="space-y-5 fade-up">
            {/* Scope toggle: My Subjects first vs All Subjects */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 bg-white border border-[#E7E5E4] rounded-full p-1">
                <button
                  type="button"
                  onClick={() => {
                    setSubjectScope("mine");
                    setSelSubjectId("all");
                  }}
                  className={`h-8 px-4 rounded-full text-xs font-semibold transition-colors ${
                    effectiveSubjectScope === "mine"
                      ? "bg-[#7B1E1E] text-white"
                      : "text-[#57534E] hover:text-[#7B1E1E]"
                  }`}
                >
                  My Subjects ({mySubjectChapters.length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSubjectScope("all");
                    setSelSubjectId("all");
                  }}
                  className={`h-8 px-4 rounded-full text-xs font-semibold transition-colors ${
                    effectiveSubjectScope === "all"
                      ? "bg-[#7B1E1E] text-white"
                      : "text-[#57534E] hover:text-[#7B1E1E]"
                  }`}
                >
                  All Subjects
                </button>
              </div>

              <div className="relative w-full sm:w-64">
                <Search className="w-4 h-4 text-[#78716C] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  value={chapterSearch}
                  onChange={(e) => setChapterSearch(e.target.value)}
                  placeholder="Find chapter…"
                  className={`${INPUT} h-9 pl-9 rounded-full`}
                />
              </div>
            </div>

            {/* Class Pills */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setSelClassId("all");
                  setSelSubjectId("all");
                }}
                className={`h-9 px-4 rounded-full text-xs font-semibold ${
                  selClassId === "all"
                    ? "bg-[#292524] text-white"
                    : "bg-white border border-[#E7E5E4] text-[#57534E] hover:border-[#7B1E1E]"
                }`}
              >
                All Classes
              </button>
              {(catalogClasses.length > 0
                ? catalogClasses
                : [
                    { id: "class-12", name: "Class 12" },
                    { id: "class-11", name: "Class 11" },
                    { id: "class-10", name: "Class 10" },
                    { id: "class-9", name: "Class 9" },
                    { id: "class-8", name: "Class 8" },
                  ]
              ).map((cl) => (
                <button
                  key={cl.id}
                  type="button"
                  onClick={() => {
                    setSelClassId(cl.id);
                    setSelSubjectId("all");
                  }}
                  className={`h-9 px-4 rounded-full text-xs font-semibold transition-colors ${
                    selClassId === cl.id
                      ? "bg-[#292524] text-white"
                      : "bg-white border border-[#E7E5E4] text-[#57534E] hover:border-[#7B1E1E]"
                  }`}
                >
                  {cl.name}
                </button>
              ))}
            </div>

            {/* Subject Filter Pills */}
            {subjectOptions.length > 1 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSelSubjectId("all")}
                  className={`h-8 px-3.5 rounded-full text-xs font-semibold ${
                    selSubjectId === "all"
                      ? "bg-[#F5B400] text-[#292524]"
                      : "bg-white border border-[#E7E5E4] text-[#57534E]"
                  }`}
                >
                  All ({scopedByClass.length})
                </button>
                {subjectOptions.map(([sid, sname]) => (
                  <button
                    key={sid}
                    type="button"
                    onClick={() => setSelSubjectId(sid)}
                    className={`h-8 px-3.5 rounded-full text-xs font-semibold ${
                      selSubjectId === sid
                        ? "bg-[#F5B400] text-[#292524]"
                        : "bg-white border border-[#E7E5E4] text-[#57534E]"
                    }`}
                  >
                    {sname}
                  </button>
                ))}
              </div>
            )}

            {loadingChapters ? (
              <div className={`${CARD} p-12 text-center text-sm text-[#78716C]`}>Loading chapters…</div>
            ) : filteredChapters.length === 0 ? (
              <div className={`${CARD} p-12 text-center text-sm text-[#78716C]`}>
                No chapters match your current filter.
              </div>
            ) : (
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredChapters.map((ch) => {
                  const hasBoard = boards.some((b) => b.chapterId === ch.id);
                  const hasPdf = !isPlaceholderPdfUrl(ch.notes_pdf);
                  return (
                    <div
                      key={ch.id}
                      className={`${CARD} bento-shadow-hover p-5 flex flex-col justify-between gap-4 transition-all`}
                    >
                      <div>
                        <div className="text-[11px] font-mono-em uppercase tracking-[0.12em] text-[#7B1E1E]">
                          {ch.class_name} · {ch.subject_name}
                        </div>
                        <h3 className="font-display font-bold text-base text-[#292524] mt-1.5 leading-snug">
                          {ch.name}
                        </h3>
                        <div className="text-xs text-[#78716C] mt-1">
                          {hasPdf ? "PDF ready" : "Blank board + attach PDF"}
                          {hasBoard ? " · Saved notes" : ""}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleOpenChapterOnBoard(ch)}
                        className={hasBoard ? BTN_PRIMARY : BTN_GOLD}
                      >
                        <PenTool className="w-3.5 h-3.5" />
                        {hasBoard ? "Continue Board" : "Open on Board"}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ==================== TAB 4: MY BATCHES (STRICTLY ASSIGNED) ==================== */}
        {tab === "batches" && (
          <div className="space-y-6 fade-up">
            {allowedBatches.length === 0 ? (
              <div className={`${CARD} p-10 text-center text-sm text-[#78716C]`}>
                No batches are assigned to your faculty profile yet. Ask Admin to assign your batches under Admin → Teachers.
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    {allowedBatches.map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => setBatchId(b.id)}
                        className={`h-9 px-4 rounded-full text-xs font-semibold transition-colors ${
                          batchId === b.id
                            ? "bg-[#7B1E1E] text-white"
                            : "bg-white border border-[#E7E5E4] text-[#292524] hover:border-[#7B1E1E]"
                        }`}
                      >
                        Class {b.class_level} · {b.name}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => Promise.all([loadBatchData(), loadCockpit()])}
                    className={BTN_OUTLINE}
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loadingBatch ? "animate-spin" : ""}`} /> Refresh
                  </button>
                </div>

                {/* Sub-tabs */}
                <div className="flex gap-2 overflow-x-auto scrollbar-hide pb-1">
                  {BATCH_TABS.map(([id, label, Icon]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setBatchSubTab(id)}
                      className={`h-10 px-4 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors ${
                        batchSubTab === id
                          ? "bg-[#F5B400] text-[#292524]"
                          : "bg-white border border-[#E7E5E4] text-[#57534E] hover:border-[#7B1E1E]"
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" /> {label}
                    </button>
                  ))}
                </div>

                {batchSubTab === "classes" && (
                  <div className="space-y-5">
                    <form onSubmit={saveClass} className={`${CARD} p-6 space-y-3`}>
                      <div className="flex items-center justify-between">
                        <div className="font-display font-bold text-lg">
                          {editingClassId ? "Edit Class" : "Schedule a New Class"}
                        </div>
                        {editingClassId && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingClassId(null);
                              setClassForm({ subject: "", title: "", description: "", youtubeUrl: "", scheduledAt: "", status: "scheduled" });
                            }}
                            className="text-xs text-[#78716C] underline"
                          >
                            Cancel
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
                      <input className={INPUT} placeholder="Note: No link needed to go live! (Optional recorded video link for later)" value={classForm.youtubeUrl} onChange={(e) => setClassForm({ ...classForm, youtubeUrl: e.target.value })} />
                      <input className={INPUT} placeholder="Short note (optional)" value={classForm.description} onChange={(e) => setClassForm({ ...classForm, description: e.target.value })} />
                      <button type="submit" className={BTN_PRIMARY}>
                        <Plus className="w-3.5 h-3.5" /> {editingClassId ? "Save Changes" : "Add Class"}
                      </button>
                    </form>
                    <div className="space-y-3">
                      {classes.length === 0 ? (
                        <div className={`${CARD} p-8 text-center text-sm text-[#78716C]`}>No classes scheduled yet.</div>
                      ) : (
                        classes.map((c) => (
                          <div key={c.id} className={`${CARD} p-5 flex flex-wrap items-start justify-between gap-3`}>
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-display font-bold text-base">{c.title}</span>
                                <span className={`text-[10px] font-semibold uppercase px-2.5 py-0.5 rounded-full ${STATUS_BADGE[c.status] || STATUS_BADGE.scheduled}`}>
                                  {c.status}
                                </span>
                              </div>
                              <div className="text-xs text-[#78716C] mt-1">{c.subject} · {fmtScheduled(c.scheduledAt)}</div>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              <Link
                                to={`/live-room/${batchId}/${c.id}`}
                                className={BTN_PRIMARY}
                              >
                                <Video className="w-3.5 h-3.5" /> {c.status === "live" ? "Enter Live Room" : "Open Classroom"}
                              </Link>
                              <button
                                type="button"
                                onClick={() => {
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
                                }}
                                className={BTN_OUTLINE}
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  await deleteBatchClass(batchId, c.id);
                                  toast.success("Class removed");
                                  await Promise.all([loadBatchData(), loadCockpit()]);
                                }}
                                className="h-9 w-9 rounded-full text-[#78716C] hover:text-[#B91C1C] hover:bg-[#FEE2E2] flex items-center justify-center"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}

                {batchSubTab === "papers" && (
                  <TeacherTestPapersPanel
                    batchId={batchId}
                    batchName={batchNameMap.get(batchId) || batchId}
                    user={user}
                    teacherName={teacherName}
                    subjectChoices={subjectChoices}
                  />
                )}

                {batchSubTab === "polls" && (
                  <TeacherLivePollsPanel batchId={batchId} user={user} classes={classes} />
                )}

                {batchSubTab === "doubts" && (
                  <div className="space-y-4">
                    <div className="flex gap-2">
                      {[["open", "Unanswered"], ["answered", "Solved"], ["all", "All"]].map(([id, label]) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => setDoubtFilter(id)}
                          className={doubtFilter === id ? BTN_PRIMARY : BTN_OUTLINE}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    {shownDoubts.length === 0 ? (
                      <div className={`${CARD} p-8 text-center text-sm text-[#78716C]`}>No doubts in this batch right now.</div>
                    ) : (
                      shownDoubts.map((d) => (
                        <DoubtThread
                          key={d.id}
                          doubt={d}
                          user={user}
                          mode="teacher"
                          senderName={teacherName}
                          onStatusChange={() => {
                            loadCockpit();
                            loadBatchData();
                          }}
                        />
                      ))
                    )}
                  </div>
                )}

                {batchSubTab === "announcements" && (
                  <div className="space-y-5">
                    <form onSubmit={postAnn} className={`${CARD} p-6 space-y-3`}>
                      <div className="font-display font-bold text-lg">Post an Announcement</div>
                      <input className={INPUT} placeholder="Headline" required value={annForm.title} onChange={(e) => setAnnForm({ ...annForm, title: e.target.value })} />
                      <textarea className={TEXTAREA} rows={3} placeholder="Write details for your students…" required value={annForm.message} onChange={(e) => setAnnForm({ ...annForm, message: e.target.value })} />
                      <button type="submit" className={BTN_PRIMARY}>Post Notice</button>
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
                              <div className="text-[11px] text-[#78716C] mt-2">{a.teacherName} · {fmtTs(a.createdAt)}</div>
                            </div>
                            <button
                              type="button"
                              onClick={async () => {
                                await deleteBatchAnnouncement(batchId, a.id);
                                toast.success("Notice removed");
                                loadBatchData();
                              }}
                              className="h-8 w-8 rounded-full text-[#78716C] hover:text-[#B91C1C] hover:bg-[#FEE2E2] flex items-center justify-center"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}

                {batchSubTab === "materials" && (
                  <div className="space-y-5">
                    <form onSubmit={addMaterial} className={`${CARD} p-6 space-y-3`}>
                      <div className="font-display font-bold text-lg">Share Notes or Homework Link</div>
                      <div className="grid sm:grid-cols-2 gap-3">
                        <input className={INPUT} placeholder="Title (e.g. Ch 1 Notes)" required value={matForm.title} onChange={(e) => setMatForm({ ...matForm, title: e.target.value })} />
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
                      <button type="submit" className={BTN_PRIMARY}>Share with Batch</button>
                    </form>
                    <div className="space-y-3">
                      {materials.length === 0 ? (
                        <div className={`${CARD} p-8 text-center text-sm text-[#78716C]`}>No materials shared yet.</div>
                      ) : (
                        materials.map((m) => (
                          <div key={m.id} className={`${CARD} p-5 flex flex-wrap items-center justify-between gap-3`}>
                            <div>
                              <span className="font-display font-bold text-sm">{m.title}</span>
                              <div className="text-xs text-[#78716C] mt-0.5 uppercase font-mono-em">
                                {m.kind} · {m.subject}{m.dueDate ? ` · Due ${m.dueDate}` : ""}
                              </div>
                            </div>
                            <div className="flex items-center gap-3">
                              <a href={m.url} target="_blank" rel="noreferrer" className="text-xs font-semibold text-[#7B1E1E] hover:underline">
                                Open →
                              </a>
                              <button
                                type="button"
                                onClick={async () => {
                                  await deleteBatchMaterial(batchId, m.id);
                                  toast.success("Removed");
                                  loadBatchData();
                                }}
                                className="h-8 w-8 rounded-full text-[#78716C] hover:text-[#B91C1C] hover:bg-[#FEE2E2] flex items-center justify-center"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}

                {/* FULL BATCH-SCOPED STUDENT CONTACT DIRECTORY */}
                {batchSubTab === "students" && (
                  <div className="space-y-4" data-testid="teacher-student-directory">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="relative flex-1 min-w-[220px] max-w-md">
                        <Search className="w-4 h-4 text-[#78716C] absolute left-4 top-1/2 -translate-y-1/2" />
                        <input
                          value={studentSearch}
                          onChange={(e) => setStudentSearch(e.target.value)}
                          placeholder="Search by name, EMX ID, email or phone…"
                          className={`${INPUT} pl-10 rounded-full`}
                        />
                      </div>
                      <div className="text-xs font-mono-em text-[#78716C] tabular-nums">
                        {filteredRoster.length} of {roster.length} student{roster.length === 1 ? "" : "s"} in {activeBatch?.name || "this batch"}
                      </div>
                    </div>

                    {filteredRoster.length === 0 ? (
                      <div className={`${CARD} p-10 text-center text-sm text-[#78716C]`}>
                        {roster.length === 0
                          ? "No enrolled students in this batch yet."
                          : "No students match your search."}
                      </div>
                    ) : (
                      <div className="grid md:grid-cols-2 gap-4">
                        {filteredRoster.map((r) => {
                          const summaryText = [
                            `${r.studentName} (${r.studentId || "EMX"})`,
                            r.email ? `Email: ${r.email}` : "",
                            r.phone ? `Phone: ${r.phone}` : "",
                            r.parentPhone ? `Parent: ${r.parentPhone}` : "",
                            r.school ? `School: ${r.school}` : "",
                          ]
                            .filter(Boolean)
                            .join(" | ");
                          return (
                            <div key={r.id} className={`${CARD} p-5 space-y-4`}>
                              <div className="flex items-start justify-between gap-3">
                                <div className="flex items-center gap-3 min-w-0">
                                  <div className="w-11 h-11 rounded-2xl bg-[#FDF2F2] border border-[#7B1E1E]/15 text-[#7B1E1E] font-display font-bold text-sm flex items-center justify-center shrink-0">
                                    {initialsOf(r.studentName)}
                                  </div>
                                  <div className="min-w-0">
                                    <div className="font-display font-bold text-base text-[#292524] truncate">
                                      {r.studentName}
                                    </div>
                                    <div className="text-xs text-[#78716C] truncate">
                                      {r.optionLabel || (r.classLevel ? `Class ${r.classLevel}` : "Enrolled Student")}
                                      {r.school ? ` · ${r.school}` : ""}
                                    </div>
                                  </div>
                                </div>
                                <span className="font-mono-em text-[11px] bg-[#FDE68A]/55 text-[#7B1E1E] px-2.5 py-1 rounded-full shrink-0 tabular-nums">
                                  {r.studentId || "EMX"}
                                </span>
                              </div>

                              <div className="pt-3 border-t border-[#F5F5F4] space-y-2 text-xs">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[#78716C] inline-flex items-center gap-1.5 min-w-0 truncate">
                                    <Mail className="w-3.5 h-3.5 shrink-0 text-[#7B1E1E]" />
                                    {r.email ? (
                                      <a href={`mailto:${r.email}`} className="text-[#292524] hover:text-[#7B1E1E] hover:underline truncate">
                                        {r.email}
                                      </a>
                                    ) : (
                                      <span className="italic">Email not synced yet</span>
                                    )}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => copyText(r.id, summaryText, "Student details copied!")}
                                    className="h-7 px-2.5 rounded-full border border-[#E7E5E4] hover:border-[#7B1E1E] text-[11px] font-semibold text-[#57534E] inline-flex items-center gap-1 shrink-0"
                                  >
                                    {copiedKey === r.id ? <Check className="w-3 h-3 text-[#0F766E]" /> : <Copy className="w-3 h-3" />}
                                    {copiedKey === r.id ? "Copied" : "Copy"}
                                  </button>
                                </div>

                                <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
                                  <span className="text-[#78716C] inline-flex items-center gap-1.5">
                                    <Phone className="w-3.5 h-3.5 shrink-0 text-[#7B1E1E]" />
                                    {r.phone ? (
                                      <a href={`tel:${r.phone}`} className="font-mono-em text-[#292524] hover:text-[#7B1E1E] hover:underline tabular-nums">
                                        {r.phone}
                                      </a>
                                    ) : (
                                      <span className="italic">Phone not added</span>
                                    )}
                                  </span>
                                  {r.parentPhone && (
                                    <span className="text-[#78716C] inline-flex items-center gap-1">
                                      Parent:{" "}
                                      <a href={`tel:${r.parentPhone}`} className="font-mono-em text-[#292524] hover:text-[#7B1E1E] hover:underline tabular-nums">
                                        {r.parentPhone}
                                      </a>
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
