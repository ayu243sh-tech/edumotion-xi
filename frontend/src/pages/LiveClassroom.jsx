import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  BarChart3,
  CheckCircle2,
  Download,
  ExternalLink,
  Hand,
  Link2,
  Lock,
  MessageSquare,
  PenTool,
  Radio,
  RefreshCw,
  Send,
  Trash2,
  Users,
  Video,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/useAuth";
import { InlineLogin } from "@/components/DoubtBox";
import {
  checkIsAdmin,
  fetchMyEnrollments,
  fmtScheduled,
  getMyTeacherProfile,
  updateBatchClass,
} from "@/lib/firestoreDb";
import { fetchSharedSmartboardDocsForBatch } from "@/lib/smartboardDb";
import {
  StudentLivePollsPanel,
  TeacherLivePollsPanel,
} from "@/components/BatchLivePolls";
import {
  buildJitsiRoomUrl,
  clearAllRaisedHands,
  deleteLiveChatMessage,
  detectVideoProvider,
  downloadAttendanceCsv,
  extractYoutubeId,
  fetchClassAttendance,
  fmtTimeOnly,
  getJitsiEmbedSrc,
  isSafeHttpUrl,
  lowerStudentHand,
  recordLiveAttendance,
  sendLiveChatMessage,
  setMyHandRaised,
  subscribeBatchClass,
  subscribeLiveChat,
  subscribeRaisedHands,
} from "@/lib/liveRoomDb";

const STATUS_META = {
  live: { label: "Live", cls: "bg-[#FEE2E2] text-[#B91C1C]" },
  scheduled: { label: "Upcoming", cls: "bg-[#FEF3C7] text-[#92400E]" },
  completed: { label: "Recording", cls: "bg-[#CCFBF1] text-[#0F766E]" },
  cancelled: { label: "Cancelled", cls: "bg-[#F5F5F4] text-[#78716C]" },
};

const PROVIDER_LABEL = {
  meet: "Google Meet",
  zoom: "Zoom",
  jitsi: "Jitsi Meet",
  teams: "Microsoft Teams",
  link: "External Live Room",
};

export default function LiveClassroom() {
  const { batchId, classId } = useParams();
  const user = useAuth();

  const [loading, setLoading] = useState(true);
  const [allowed, setAllowed] = useState(false);
  const [role, setRole] = useState("student"); // "student" | "teacher" | "admin"
  const [displayName, setDisplayName] = useState("Student");
  const [cls, setCls] = useState(null);
  const [notFound, setNotFound] = useState(false);

  // Real-time interactive state
  const [chatItems, setChatItems] = useState([]);
  const [chatInput, setChatInput] = useState("");
  const [sendingChat, setSendingChat] = useState(false);
  const chatEndRef = useRef(null);

  const [raisedHands, setRaisedHands] = useState([]);
  const [handBusy, setHandBusy] = useState(false);

  const [attendance, setAttendance] = useState([]);
  const [loadingAtt, setLoadingAtt] = useState(false);

  const [boards, setBoards] = useState([]);
  const [activeSideTab, setActiveSideTab] = useState("chat"); // "chat" | "polls" | "hands" | "notes"

  // Teacher quick controls
  const [showUrlEditor, setShowUrlEditor] = useState(false);
  const [urlDraft, setUrlDraft] = useState("");
  const [savingClass, setSavingClass] = useState(false);

  const canManage = role === "teacher" || role === "admin";
  const myHandRaised = useMemo(
    () => Boolean(user?.uid && raisedHands.some((h) => h.uid === user.uid || h.id === user.uid)),
    [raisedHands, user?.uid]
  );

  // Verify access + role once
  useEffect(() => {
    if (!user || !batchId || !classId) {
      setLoading(false);
      return;
    }
    let alive = true;
    (async () => {
      setLoading(true);
      try {
        const [adminRes, teacherRes, enrRes] = await Promise.all([
          checkIsAdmin(user).catch(() => false),
          getMyTeacherProfile(user).catch(() => null),
          fetchMyEnrollments(user.uid).catch(() => []),
        ]);
        if (!alive) return;

        const isAdmin = adminRes === true;
        const isTeacher = Boolean(
          teacherRes &&
            teacherRes.active !== false &&
            Array.isArray(teacherRes.batchIds) &&
            teacherRes.batchIds.includes(batchId)
        );
        const myEnr = Array.isArray(enrRes)
          ? enrRes.find((e) => e.batchId === batchId && e.status === "accepted")
          : null;

        if (!isAdmin && !isTeacher && !myEnr) {
          setAllowed(false);
          return;
        }

        const resolvedRole = isAdmin ? "admin" : isTeacher ? "teacher" : "student";
        const resolvedName = isTeacher && teacherRes?.name
          ? teacherRes.name
          : myEnr?.studentName || user.displayName || user.email?.split("@")[0] || "Student";

        setRole(resolvedRole);
        setDisplayName(resolvedName);
        setAllowed(true);

        // Log student/teacher attendance once per entry (non-blocking)
        recordLiveAttendance(batchId, classId, user, resolvedName);

        // Load shared smartboard notes once
        fetchSharedSmartboardDocsForBatch(batchId)
          .then((list) => {
            if (alive) setBoards(Array.isArray(list) ? list : []);
          })
          .catch(() => {});
      } finally {
        if (alive) setLoading(false);
      }
    })();

    return () => {
      alive = false;
    };
  }, [user, batchId, classId]);

  // Real-time subscriptions (only once access is confirmed)
  useEffect(() => {
    if (!allowed || !batchId || !classId) return;

    const unsubCls = subscribeBatchClass(
      batchId,
      classId,
      (data) => {
        if (!data) {
          setNotFound(true);
          setCls(null);
        } else {
          setNotFound(false);
          setCls(data);
          setUrlDraft((prev) => (prev === "" ? data.youtubeUrl || "" : prev));
        }
      },
      () => {}
    );

    const unsubChat = subscribeLiveChat(
      batchId,
      classId,
      (items) => setChatItems(items),
      () => {}
    );

    const unsubHands = subscribeRaisedHands(
      batchId,
      classId,
      (items) => setRaisedHands(items),
      () => {}
    );

    return () => {
      unsubCls();
      unsubChat();
      unsubHands();
    };
  }, [allowed, batchId, classId]);

  // Auto-scroll chat when new messages arrive
  useEffect(() => {
    if (activeSideTab === "chat" && chatEndRef.current) {
      chatEndRef.current.scrollIntoView({ behavior: "smooth", block: "end" });
    }
  }, [chatItems.length, activeSideTab]);

  const loadAttendance = useCallback(async () => {
    if (!canManage || !batchId || !classId) return;
    setLoadingAtt(true);
    try {
      const rows = await fetchClassAttendance(batchId, classId);
      setAttendance(rows);
    } finally {
      setLoadingAtt(false);
    }
  }, [canManage, batchId, classId]);

  useEffect(() => {
    if (allowed && canManage && activeSideTab === "hands") {
      loadAttendance();
    }
  }, [allowed, canManage, activeSideTab, loadAttendance]);

  const handleSendChat = async (e) => {
    e.preventDefault();
    const text = chatInput.trim();
    if (!text || sendingChat) return;
    setSendingChat(true);
    try {
      await sendLiveChatMessage(batchId, classId, user, {
        text,
        senderRole: role,
        senderName: displayName,
      });
      setChatInput("");
    } catch (err) {
      toast.error(err?.message || "Could not send message.");
    } finally {
      setSendingChat(false);
    }
  };

  const handleToggleHand = async () => {
    if (handBusy) return;
    setHandBusy(true);
    try {
      const next = !myHandRaised;
      await setMyHandRaised(batchId, classId, user, next, displayName);
      toast.success(next ? "Hand raised! Teacher can see your request." : "Hand lowered.");
    } catch {
      toast.error("Could not update raise hand status.");
    } finally {
      setHandBusy(false);
    }
  };

  const handleUpdateClassStatus = async (nextStatus) => {
    if (!canManage || !cls || savingClass) return;
    setSavingClass(true);
    try {
      await updateBatchClass(batchId, classId, {
        subject: cls.subject,
        title: cls.title,
        description: cls.description || "",
        youtubeUrl: cls.youtubeUrl || "",
        scheduledAt: cls.scheduledAt,
        status: nextStatus,
      });
      toast.success(
        nextStatus === "live"
          ? "Class is now LIVE!"
          : nextStatus === "completed"
          ? "Class ended — link saved as recording."
          : `Status updated to ${nextStatus}.`
      );
    } catch {
      toast.error("Could not update class status.");
    } finally {
      setSavingClass(false);
    }
  };

  const handleStartInAppVideo = async () => {
    if (!canManage || !cls || savingClass) return;
    setSavingClass(true);
    try {
      const nextUrl =
        cls.youtubeUrl && isSafeHttpUrl(cls.youtubeUrl)
          ? cls.youtubeUrl
          : buildJitsiRoomUrl(batchId, classId);
      await updateBatchClass(batchId, classId, {
        subject: cls.subject,
        title: cls.title,
        description: cls.description || "",
        youtubeUrl: nextUrl,
        scheduledAt: cls.scheduledAt,
        status: "live",
      });
      toast.success("In-app live video class started!");
    } catch {
      toast.error("Could not start live video class.");
    } finally {
      setSavingClass(false);
    }
  };

  const handleSaveStreamUrl = async (e) => {
    e.preventDefault();
    if (!canManage || !cls || savingClass) return;
    const trimmed = urlDraft.trim();
    if (trimmed && !isSafeHttpUrl(trimmed)) {
      toast.error("Please paste a valid https:// link.");
      return;
    }
    setSavingClass(true);
    try {
      await updateBatchClass(batchId, classId, {
        subject: cls.subject,
        title: cls.title,
        description: cls.description || "",
        youtubeUrl: trimmed,
        scheduledAt: cls.scheduledAt,
        status: cls.status,
      });
      setShowUrlEditor(false);
      toast.success("Live stream link updated for all students!");
    } catch {
      toast.error("Could not save stream link.");
    } finally {
      setSavingClass(false);
    }
  };

  if (user === undefined) return null;

  if (!user) {
    return (
      <div className="min-h-screen bg-[#FAF9F6] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-[24px] border border-[#E7E5E4] p-7 space-y-4">
          <div className="text-center">
            <h1 className="font-display text-2xl font-bold text-[#1C1917]">Live Classroom</h1>
            <p className="text-sm text-[#78716C] mt-1">
              Sign in with your enrolled account to join this class.
            </p>
          </div>
          <InlineLogin message="Only enrolled batch students and teachers can enter this live room." />
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#FAF9F6] flex items-center justify-center text-sm text-[#78716C]">
        Entering live classroom…
      </div>
    );
  }

  if (!allowed) {
    return (
      <div className="min-h-screen bg-[#FAF9F6] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-[24px] border border-[#E7E5E4] p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-[#FEF3C7] text-[#7B1E1E] flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <h1 className="font-display text-2xl font-bold text-[#1C1917]">Enrolled Students Only</h1>
          <p className="text-sm text-[#78716C] leading-relaxed">
            This live classroom is restricted to students enrolled in this batch and its assigned teachers.
          </p>
          <div className="flex flex-wrap justify-center gap-2 pt-2">
            <Link to="/portal" className="h-10 px-5 rounded-full bg-[#7B1E1E] text-white text-sm font-semibold inline-flex items-center">
              Go to My Batches
            </Link>
            <Link to={`/batch/${batchId}`} className="h-10 px-5 rounded-full border border-[#E7E5E4] bg-white text-[#44403C] text-sm font-semibold inline-flex items-center">
              View Batch
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (notFound || !cls) {
    return (
      <div className="min-h-screen bg-[#FAF9F6] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-[24px] border border-[#E7E5E4] p-8 text-center space-y-4">
          <h1 className="font-display text-xl font-bold text-[#1C1917]">Class Not Found</h1>
          <p className="text-sm text-[#78716C]">
            This live class may have been removed or rescheduled.
          </p>
          <Link
            to={canManage ? "/teacher" : `/portal/${batchId}?tab=classes`}
            className="h-10 px-5 rounded-full bg-[#7B1E1E] text-white text-sm font-semibold inline-flex items-center gap-1.5"
          >
            <ArrowLeft className="w-4 h-4" /> Back to Classes
          </Link>
        </div>
      </div>
    );
  }

  const ytId = extractYoutubeId(cls.youtubeUrl);
  const provider = detectVideoProvider(cls.youtubeUrl);
  const jitsiSrc =
    provider === "jitsi" && cls.status !== "completed"
      ? getJitsiEmbedSrc(cls.youtubeUrl, displayName)
      : "";
  const badge = STATUS_META[cls.status] || STATUS_META.scheduled;
  const backLink = canManage ? "/teacher" : `/portal/${batchId}?tab=classes`;

  return (
    <div className="min-h-screen bg-[#FAF9F6] flex flex-col" data-testid="live-classroom-page">
      {/* Compact Classroom Header */}
      <header className="sticky top-0 z-30 bg-white border-b border-[#E7E5E4] px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            to={backLink}
            className="inline-flex items-center gap-1 text-xs sm:text-sm font-medium text-[#57534E] hover:text-[#7B1E1E] shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="hidden sm:inline">Exit</span>
          </Link>
          <span className="text-[#E7E5E4]" aria-hidden="true">|</span>
          <div className="min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <h1 className="font-display font-bold text-sm sm:text-base text-[#1C1917] truncate">
                {cls.title}
              </h1>
              <span className={`text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full shrink-0 ${badge.cls}`}>
                {badge.label}
              </span>
            </div>
            <div className="text-[11px] text-[#78716C] truncate">
              {cls.subject} · {cls.teacherName || "Teacher"} · {fmtScheduled(cls.scheduledAt)}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {canManage && (
            <>
              <button
                type="button"
                onClick={() => {
                  setUrlDraft(cls.youtubeUrl || "");
                  setShowUrlEditor((v) => !v);
                }}
                className="h-8 px-3 rounded-full border border-[#E7E5E4] bg-white hover:border-[#7B1E1E] text-xs font-semibold text-[#44403C] inline-flex items-center gap-1"
              >
                <Link2 className="w-3.5 h-3.5" />
                <span className="hidden md:inline">Stream Link</span>
              </button>
              {cls.status !== "live" ? (
                <button
                  type="button"
                  disabled={savingClass}
                  onClick={() => (cls.youtubeUrl ? handleUpdateClassStatus("live") : handleStartInAppVideo())}
                  className="h-8 px-3.5 rounded-full bg-[#B91C1C] hover:bg-[#991B1B] text-white text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <Radio className="w-3.5 h-3.5" /> Start Class
                </button>
              ) : (
                <button
                  type="button"
                  disabled={savingClass}
                  onClick={() => handleUpdateClassStatus("completed")}
                  className="h-8 px-3.5 rounded-full bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" /> End Class
                </button>
              )}
            </>
          )}
        </div>
      </header>

      {/* Main Split Workspace */}
      <div className="flex-1 max-w-[1600px] w-full mx-auto p-3 sm:p-5 grid lg:grid-cols-12 gap-4 items-start">
        {/* Left Stage: Video Player + Action Bar */}
        <div className="lg:col-span-8 space-y-3">
          {/* Teacher Inline Stream URL Editor */}
          {canManage && showUrlEditor && (
            <form
              onSubmit={handleSaveStreamUrl}
              className="bg-white rounded-[18px] border border-[#E7E5E4] p-4 flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center"
            >
              <input
                type="url"
                placeholder="Paste Unlisted YouTube Live / Recording / Meet / Zoom URL…"
                value={urlDraft}
                onChange={(e) => setUrlDraft(e.target.value)}
                className="flex-1 h-10 px-3.5 rounded-xl border border-[#E7E5E4] text-sm outline-none focus:border-[#7B1E1E]"
              />
              <button
                type="submit"
                disabled={savingClass}
                className="h-10 px-5 rounded-full bg-[#7B1E1E] hover:bg-[#611717] text-white text-xs font-semibold whitespace-nowrap"
              >
                {savingClass ? "Saving…" : "Save Link"}
              </button>
            </form>
          )}

          {/* Embedded Video Stage */}
          <div className="bg-[#1C1917] rounded-[22px] overflow-hidden border border-[#E7E5E4] aspect-video w-full flex items-center justify-center">
            {ytId ? (
              <iframe
                title={cls.title}
                src={`https://www.youtube-nocookie.com/embed/${ytId}?rel=0&modestbranding=1`}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                allowFullScreen
                className="w-full h-full border-0"
              />
            ) : jitsiSrc ? (
              <iframe
                title={cls.title}
                src={jitsiSrc}
                allow="camera; microphone; fullscreen; display-capture; autoplay; clipboard-write; speaker-selection"
                allowFullScreen
                className="w-full h-full border-0"
              />
            ) : provider !== "none" && isSafeHttpUrl(cls.youtubeUrl) && cls.status !== "completed" ? (
              <div className="text-center text-white px-6 py-10 max-w-md space-y-4">
                <div className="w-14 h-14 rounded-2xl bg-white/10 flex items-center justify-center mx-auto">
                  <Video className="w-7 h-7 text-[#F5B400]" />
                </div>
                <div>
                  <h2 className="font-display text-xl font-bold">
                    {PROVIDER_LABEL[provider] || "Live Video Session"}
                  </h2>
                  <p className="text-sm text-white/75 mt-1">
                    Keep this classroom tab open alongside your call for live chat, raise hand, polls, and notes.
                  </p>
                </div>
                <a
                  href={cls.youtubeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 h-11 px-6 rounded-full bg-[#F5B400] hover:bg-[#eab308] text-[#1C1917] text-sm font-bold"
                >
                  Open {PROVIDER_LABEL[provider] || "Video Call"} <ExternalLink className="w-4 h-4" />
                </a>
              </div>
            ) : (
              <div className="text-center text-white px-6 py-10 max-w-md space-y-3">
                <div className="w-14 h-14 rounded-2xl bg-white/10 flex items-center justify-center mx-auto">
                  <Video className="w-7 h-7 text-[#F5B400]" />
                </div>
                <h2 className="font-display text-xl font-bold">
                  {cls.status === "completed" ? "Class Ended" : "Classroom Waiting Room"}
                </h2>
                <p className="text-sm text-white/75 leading-relaxed">
                  {canManage
                    ? "Start a live video class right inside this app with 1 click (camera, mic & screen share), or paste an Unlisted YouTube Live URL."
                    : "Your teacher will start the live class shortly. You can chat with classmates and check notes while waiting."}
                </p>
                {canManage && (
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={savingClass}
                      onClick={handleStartInAppVideo}
                      className="inline-flex items-center gap-1.5 h-10 px-5 rounded-full bg-[#F5B400] hover:bg-[#eab308] text-[#1C1917] text-xs font-bold"
                    >
                      <Radio className="w-3.5 h-3.5" />
                      {savingClass ? "Starting…" : "Start Class (In-App Video)"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowUrlEditor(true)}
                      className="inline-flex items-center gap-1.5 h-10 px-4 rounded-full bg-white/10 hover:bg-white/20 text-white text-xs font-semibold"
                    >
                      <Link2 className="w-3.5 h-3.5" /> Paste YouTube / Meet Link
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Compact Action Strip below player */}
          <div className="bg-white rounded-[18px] border border-[#E7E5E4] p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium text-[#1C1917] truncate">
                {cls.description || `${cls.subject} live interactive session`}
              </div>
              <div className="text-xs text-[#78716C] tabular-nums mt-0.5">
                {raisedHands.length} hand{raisedHands.length === 1 ? "" : "s"} raised · {chatItems.length} message{chatItems.length === 1 ? "" : "s"}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!canManage && (
                <button
                  type="button"
                  disabled={handBusy}
                  onClick={handleToggleHand}
                  className={`h-9 px-4 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                    myHandRaised
                      ? "bg-[#F5B400] text-[#1C1917] hover:bg-[#eab308]"
                      : "border border-[#E7E5E4] bg-white hover:border-[#7B1E1E] text-[#44403C]"
                  }`}
                >
                  <Hand className="w-3.5 h-3.5" />
                  {myHandRaised ? "Lower Hand" : "Raise Hand"}
                </button>
              )}

              {(ytId || jitsiSrc) && isSafeHttpUrl(cls.youtubeUrl) && (
                <a
                  href={cls.youtubeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-9 px-3.5 rounded-full border border-[#E7E5E4] bg-white hover:border-[#7B1E1E] text-xs font-semibold text-[#57534E] inline-flex items-center gap-1 whitespace-nowrap"
                >
                  {jitsiSrc ? "Open Full Tab" : "YouTube"} <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          </div>
        </div>

        {/* Right Interactive Classroom Sidebar */}
        <aside className="lg:col-span-4 bg-white rounded-[22px] border border-[#E7E5E4] flex flex-col overflow-hidden lg:h-[calc(100vh-5.5rem)] lg:sticky lg:top-[4.25rem] min-h-[460px]">
          {/* Sidebar Tabs */}
          <div className="grid grid-cols-4 border-b border-[#E7E5E4] bg-[#FAF9F6] p-1 gap-1 shrink-0">
            {[
              { id: "chat", label: "Chat", icon: MessageSquare, count: 0 },
              { id: "polls", label: "Polls", icon: BarChart3, count: 0 },
              { id: "hands", label: canManage ? "Class" : "Hands", icon: canManage ? Users : Hand, count: raisedHands.length },
              { id: "notes", label: "Notes", icon: PenTool, count: boards.length },
            ].map((t) => {
              const Icon = t.icon;
              const active = activeSideTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveSideTab(t.id)}
                  className={`py-2 px-1.5 rounded-xl text-[11px] font-semibold flex items-center justify-center gap-1 transition-colors whitespace-nowrap ${
                    active
                      ? "bg-white text-[#7B1E1E] shadow-xs border border-[#E7E5E4]"
                      : "text-[#57534E] hover:text-[#1C1917]"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{t.label}</span>
                  {t.count > 0 && (
                    <span className="text-[10px] font-mono-em tabular-nums text-[#7B1E1E]">
                      ({t.count})
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Tab Body */}
          {activeSideTab === "chat" && (
            <div className="flex-1 flex flex-col min-h-0">
              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                {chatItems.length === 0 ? (
                  <div className="text-center py-12 text-xs text-[#78716C]">
                    No messages yet. Say hello or ask a doubt about today&apos;s topic!
                  </div>
                ) : (
                  chatItems.map((m) => {
                    const isMine = m.senderUid === user.uid;
                    const isStaffMsg = m.senderRole === "teacher" || m.senderRole === "admin";
                    return (
                      <div key={m.id} className="group space-y-0.5">
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className={`font-semibold truncate ${isStaffMsg ? "text-[#7B1E1E]" : "text-[#1C1917]"}`}>
                              {m.senderName}
                            </span>
                            {isStaffMsg && (
                              <span className="text-[9px] font-bold uppercase px-1.5 py-0.2 rounded bg-[#FDF2F2] text-[#7B1E1E]">
                                {m.senderRole === "admin" ? "Admin" : "Teacher"}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="text-[#A8A29E] tabular-nums">{fmtTimeOnly(m.createdAt)}</span>
                            {(canManage || isMine) && (
                              <button
                                type="button"
                                onClick={() => deleteLiveChatMessage(batchId, classId, m.id)}
                                title="Delete message"
                                className="opacity-0 group-hover:opacity-100 text-[#A8A29E] hover:text-[#B91C1C] transition-opacity"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </div>
                        <p
                          className={`text-sm leading-relaxed rounded-xl px-3 py-2 break-words ${
                            isStaffMsg
                              ? "bg-[#FDF2F2] text-[#1C1917]"
                              : isMine
                              ? "bg-[#F5F5F4] text-[#1C1917]"
                              : "bg-[#FAF9F6] text-[#44403C]"
                          }`}
                        >
                          {m.text}
                        </p>
                      </div>
                    );
                  })
                )}
                <div ref={chatEndRef} />
              </div>

              <form
                onSubmit={handleSendChat}
                className="p-3 border-t border-[#E7E5E4] bg-white flex items-center gap-2 shrink-0"
              >
                <input
                  type="text"
                  maxLength={600}
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Ask a doubt or comment…"
                  className="flex-1 h-10 px-3.5 rounded-full border border-[#E7E5E4] bg-[#FAF9F6] focus:bg-white text-sm outline-none focus:border-[#7B1E1E]"
                />
                <button
                  type="submit"
                  disabled={!chatInput.trim() || sendingChat}
                  aria-label="Send message"
                  className="w-10 h-10 rounded-full bg-[#7B1E1E] hover:bg-[#611717] disabled:opacity-45 text-white flex items-center justify-center shrink-0"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </div>
          )}

          {activeSideTab === "polls" && (
            <div className="flex-1 overflow-y-auto p-4">
              {canManage ? (
                <TeacherLivePollsPanel batchId={batchId} user={user} classes={[cls]} />
              ) : (
                <StudentLivePollsPanel batchId={batchId} user={user} classes={[cls]} />
              )}
            </div>
          )}

          {activeSideTab === "hands" && (
            <div className="flex-1 overflow-y-auto p-4 space-y-5">
              {/* Raise Hand Queue */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display font-bold text-sm text-[#1C1917] flex items-center gap-1.5">
                    <Hand className="w-4 h-4 text-[#7B1E1E]" /> Raised Hands ({raisedHands.length})
                  </h3>
                  {canManage && raisedHands.length > 0 && (
                    <button
                      type="button"
                      onClick={() => clearAllRaisedHands(batchId, classId, raisedHands)}
                      className="text-xs font-semibold text-[#7B1E1E] hover:underline"
                    >
                      Clear all
                    </button>
                  )}
                </div>

                {raisedHands.length === 0 ? (
                  <p className="text-xs text-[#78716C] bg-[#FAF9F6] rounded-xl p-4 text-center">
                    No hands raised right now.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {raisedHands.map((h, idx) => (
                      <div
                        key={h.id}
                        className="flex items-center justify-between gap-2 bg-[#FEF9EC] border border-[#F5D08A] rounded-xl px-3.5 py-2.5"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-[#1C1917] truncate">
                            {idx + 1}. {h.studentName}
                          </div>
                          <div className="text-[11px] text-[#92400E] tabular-nums">
                            {fmtTimeOnly(h.updatedAt)}
                          </div>
                        </div>
                        {(canManage || h.uid === user.uid) && (
                          <button
                            type="button"
                            onClick={() => lowerStudentHand(batchId, classId, h.uid || h.id)}
                            className="text-xs font-semibold text-[#7B1E1E] hover:underline shrink-0"
                          >
                            Lower
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Teacher-only Attendance List */}
              {canManage && (
                <div className="space-y-2.5 pt-3 border-t border-[#E7E5E4]">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display font-bold text-sm text-[#1C1917] flex items-center gap-1.5">
                      <Users className="w-4 h-4 text-[#0F766E]" /> Attendance ({attendance.length})
                    </h3>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={loadAttendance}
                        title="Refresh attendance"
                        className="text-[#57534E] hover:text-[#7B1E1E]"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${loadingAtt ? "animate-spin" : ""}`} />
                      </button>
                      {attendance.length > 0 && (
                        <button
                          type="button"
                          onClick={() => downloadAttendanceCsv(cls.title, attendance)}
                          className="text-xs font-semibold text-[#0F766E] hover:underline inline-flex items-center gap-1"
                        >
                          <Download className="w-3.5 h-3.5" /> CSV
                        </button>
                      )}
                    </div>
                  </div>

                  {loadingAtt ? (
                    <p className="text-xs text-[#78716C] py-4 text-center">Loading attendance…</p>
                  ) : attendance.length === 0 ? (
                    <p className="text-xs text-[#78716C] bg-[#FAF9F6] rounded-xl p-4 text-center">
                      Students will appear here automatically as they join this room.
                    </p>
                  ) : (
                    <div className="divide-y divide-[#E7E5E4] border border-[#E7E5E4] rounded-xl overflow-hidden">
                      {attendance.map((row) => (
                        <div key={row.id} className="px-3.5 py-2.5 flex items-center justify-between gap-2 bg-white">
                          <span className="text-xs font-medium text-[#1C1917] truncate">
                            {row.studentName}
                          </span>
                          <span className="text-[11px] font-mono-em text-[#78716C] tabular-nums shrink-0">
                            {fmtTimeOnly(row.joinedAt)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {activeSideTab === "notes" && (
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              <div className="text-xs text-[#78716C]">
                Smartboard PDFs shared with this batch open in a new tab so you don&apos;t miss the class.
              </div>
              {boards.length === 0 ? (
                <div className="text-center py-10 text-xs text-[#78716C] bg-[#FAF9F6] rounded-xl">
                  No shared smartboard PDFs yet for this batch.
                </div>
              ) : (
                boards.map((b) => (
                  <Link
                    key={b.id}
                    to={`/board/${b.id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block rounded-xl border border-[#E7E5E4] hover:border-[#7B1E1E] p-3.5 transition-colors group"
                  >
                    <div className="text-xs text-[#78716C] tabular-nums">
                      {b.pageCount || 1} page{b.pageCount === 1 ? "" : "s"} · {b.ownerTeacherName || "Teacher"}
                    </div>
                    <div className="font-display font-bold text-sm text-[#1C1917] group-hover:text-[#7B1E1E] mt-0.5 truncate">
                      {b.title}
                    </div>
                  </Link>
                ))
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
