import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  BarChart3,
  CheckCircle2,
  Circle,
  Download,
  Eye,
  Hand,
  Lock,
  Maximize2,
  MessageSquare,
  Mic,
  MicOff,
  Minimize2,
  MonitorOff,
  MonitorUp,
  PenTool,
  Radio,
  RefreshCw,
  Send,
  Square,
  Trash2,
  Users,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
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
  clearAllRaisedHands,
  deleteLiveChatMessage,
  downloadAttendanceCsv,
  fetchClassAttendance,
  fmtTimeOnly,
  formatDuration,
  lowerStudentHand,
  recordLiveAttendance,
  sendLiveChatMessage,
  setMyHandRaised,
  subscribeBatchClass,
  subscribeLiveChat,
  subscribeRaisedHands,
} from "@/lib/liveRoomDb";
import { useNativeLiveStream } from "@/hooks/useNativeLiveStream";

function fmtMb(bytes) {
  if (!bytes || bytes <= 0) return "";
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function LiveClassroom() {
  const { batchId, classId } = useParams();
  const user = useAuth();

  const [loading, setLoading] = useState(true);
  const [allowed, setAllowed] = useState(false);
  const [role, setRole] = useState("student");
  const [displayName, setDisplayName] = useState("Student");
  const [cls, setCls] = useState(null);
  const [notFound, setNotFound] = useState(false);

  // Interactive sidebar state
  const [chatItems, setChatItems] = useState([]);
  const [chatInput, setChatInput] = useState("");
  const [sendingChat, setSendingChat] = useState(false);
  const chatEndRef = useRef(null);

  const [raisedHands, setRaisedHands] = useState([]);
  const [handBusy, setHandBusy] = useState(false);

  const [attendance, setAttendance] = useState([]);
  const [loadingAtt, setLoadingAtt] = useState(false);

  const [boards, setBoards] = useState([]);
  const [activeSideTab, setActiveSideTab] = useState("chat");

  // Stage & video UI state
  const stageRef = useRef(null);
  const videoRef = useRef(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [studentMuted, setStudentMuted] = useState(false);
  const [needsAudioTap, setNeedsAudioTap] = useState(false);
  const [statusBusy, setStatusBusy] = useState(false);

  const canManage = role === "teacher" || role === "admin";
  const myHandRaised = useMemo(
    () => Boolean(user?.uid && raisedHands.some((h) => h.uid === user.uid || h.id === user.uid)),
    [raisedHands, user?.uid]
  );

  // Native WebRTC broadcast + automatic recording hook
  const stream = useNativeLiveStream({
    batchId,
    classId,
    classTitle: cls?.title,
    classStatus: cls?.status,
    user,
    displayName,
    allowed,
    canManage,
  });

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
        const resolvedName =
          isTeacher && teacherRes?.name
            ? teacherRes.name
            : myEnr?.studentName || user.displayName || user.email?.split("@")[0] || "Student";

        setRole(resolvedRole);
        setDisplayName(resolvedName);
        setAllowed(true);

        // Non-blocking attendance log
        recordLiveAttendance(batchId, classId, user, resolvedName);

        // Shared smartboard PDFs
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

  // Real-time Firestore subscriptions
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

  // Attach active MediaStream to <video> safely (autoplay-aware)
  const activeStream = canManage ? stream.localStream : stream.remoteStream;
  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (el.srcObject !== activeStream) {
      el.srcObject = activeStream || null;
    }
    if (!activeStream) {
      setNeedsAudioTap(false);
      return;
    }
    el.muted = canManage ? true : studentMuted;
    const playPromise = el.play();
    if (playPromise && typeof playPromise.catch === "function") {
      playPromise.catch(() => {
        if (!canManage) {
          // Retry muted so video appears immediately, then let student tap for sound
          el.muted = true;
          el.play().catch(() => {});
          setStudentMuted(true);
          setNeedsAudioTap(true);
        }
      });
    }
  }, [activeStream, canManage, studentMuted]);

  // Track browser fullscreen state
  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  // Scroll chat to newest message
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

  // Teacher 1-click Start Class (camera + live broadcast + auto recording)
  const handleStartClass = async () => {
    if (!canManage || !cls || statusBusy) return;
    setStatusBusy(true);
    try {
      const started = await stream.startBroadcast();
      if (!started) return;

      await updateBatchClass(batchId, classId, {
        subject: cls.subject,
        title: cls.title,
        description: cls.description || "",
        youtubeUrl: cls.youtubeUrl || "",
        scheduledAt: cls.scheduledAt,
        status: "live",
      });
      toast.success("Class is LIVE — recording started automatically!");
    } catch {
      toast.error("Could not start live class. Please try again.");
    } finally {
      setStatusBusy(false);
    }
  };

  // Teacher 1-click End Class (stops broadcast + auto downloads .webm recording)
  const handleEndClass = async () => {
    if (!canManage || !cls || statusBusy) return;
    setStatusBusy(true);
    try {
      const rec = await stream.stopBroadcast({ download: true });
      await updateBatchClass(batchId, classId, {
        subject: cls.subject,
        title: cls.title,
        description: cls.description || "",
        youtubeUrl: cls.youtubeUrl || "",
        scheduledAt: cls.scheduledAt,
        status: "completed",
      });
      if (rec?.size > 0) {
        toast.success("Class ended — recording downloaded automatically!");
      } else {
        toast.success("Class ended.");
      }
    } catch {
      toast.error("Could not update class status.");
    } finally {
      setStatusBusy(false);
    }
  };

  const handleToggleFullscreen = async () => {
    const node = stageRef.current;
    if (!node) return;
    try {
      if (!document.fullscreenElement) {
        await node.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore fullscreen restrictions
    }
  };

  const handleToggleStudentAudio = () => {
    const nextMuted = !studentMuted;
    setStudentMuted(nextMuted);
    setNeedsAudioTap(false);
    const el = videoRef.current;
    if (el) {
      el.muted = nextMuted;
      if (!nextMuted) el.play().catch(() => {});
    }
  };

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
      toast.success(next ? "Hand raised!" : "Hand lowered.");
    } catch {
      toast.error("Could not update raise hand status.");
    } finally {
      setHandBusy(false);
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
        Entering classroom…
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

  const backLink = canManage ? "/teacher" : `/portal/${batchId}?tab=classes`;
  const isLive = cls.status === "live";
  const isCompleted = cls.status === "completed";
  const showTeacherVideo = canManage && stream.isBroadcasting && Boolean(stream.localStream);
  const showStudentVideo = !canManage && isLive && Boolean(stream.remoteStream);
  const showVideoEl = showTeacherVideo || showStudentVideo;

  return (
    <div className="min-h-screen bg-[#FAF9F6] flex flex-col" data-testid="live-classroom-page">
      {/* Minimal Studio Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-[#E7E5E4] px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            to={backLink}
            className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-[#57534E] hover:text-[#7B1E1E] shrink-0 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="hidden sm:inline">Exit</span>
          </Link>
          <span className="text-[#E7E5E4]" aria-hidden="true">|</span>
          <div className="min-w-0">
            <h1 className="font-display font-bold text-sm sm:text-base text-[#1C1917] truncate">
              {cls.title}
            </h1>
            <div className="text-[11px] text-[#78716C] truncate">
              {cls.subject} · {cls.teacherName || "Teacher"} · {fmtScheduled(cls.scheduledAt)}
            </div>
          </div>
        </div>

        {/* Status Indicators (Clean, Zero Clutter) */}
        <div className="flex items-center gap-2 shrink-0">
          {canManage && stream.isRecording && (
            <span className="inline-flex items-center gap-1.5 h-7 px-3 rounded-full bg-[#1C1917] text-white text-[11px] font-mono-em font-semibold tabular-nums">
              <Circle className="w-2.5 h-2.5 fill-[#EF4444] text-[#EF4444]" />
              REC {formatDuration(stream.recSeconds)}
            </span>
          )}

          {isLive && (
            <span className="inline-flex items-center gap-1.5 h-7 px-3 rounded-full bg-[#DC2626] text-white text-[11px] font-bold uppercase tracking-wider">
              <Radio className="w-3 h-3" /> Live
            </span>
          )}

          {!isLive && isCompleted && (
            <span className="inline-flex items-center gap-1 h-7 px-3 rounded-full bg-[#CCFBF1] text-[#0F766E] text-[11px] font-bold uppercase tracking-wider">
              Ended
            </span>
          )}

          {canManage && stream.isBroadcasting && (
            <span
              className="hidden sm:inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full bg-[#F5F5F4] text-[#44403C] text-xs font-semibold tabular-nums"
              title="Connected viewers"
            >
              <Eye className="w-3.5 h-3.5 text-[#7B1E1E]" />
              {stream.viewerCount}
            </span>
          )}

          {canManage && stream.lastRecording && !stream.isBroadcasting && (
            <button
              type="button"
              onClick={stream.downloadLastRecording}
              className="h-8 px-3.5 rounded-full bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Recording</span>
            </button>
          )}
        </div>
      </header>

      {/* Main Cinema Stage + Interactive Sidebar */}
      <div className="flex-1 max-w-[1640px] w-full mx-auto p-3 sm:p-5 grid lg:grid-cols-12 gap-4 items-start">
        {/* Left: Dark Cinema Video Stage */}
        <div className="lg:col-span-8 space-y-3">
          {stream.mediaError && (
            <div className="bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] rounded-2xl px-4 py-2.5 text-xs flex items-center justify-between gap-3">
              <span className="inline-flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                {stream.mediaError}
              </span>
              <button
                type="button"
                onClick={stream.clearMediaError}
                className="font-semibold hover:underline shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          <div
            ref={stageRef}
            className="relative bg-[#0C0A09] rounded-[24px] overflow-hidden border border-[#292524] aspect-video w-full shadow-xl select-none"
          >
            {/* Subtle dark studio ambient glow */}
            <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_35%,rgba(123,30,30,0.22),transparent_65%)]" />

            {/* Native Live Video Element */}
            <video
              ref={videoRef}
              autoPlay
              playsInline
              className={`absolute inset-0 w-full h-full transition-opacity duration-300 ${
                showVideoEl ? "opacity-100" : "opacity-0 pointer-events-none"
              } ${
                canManage && stream.isScreenSharing ? "object-contain bg-black" : "object-cover"
              } ${canManage && !stream.isScreenSharing ? "-scale-x-100" : ""}`}
            />

            {/* Top-left subtle overlay tag during live video */}
            {showVideoEl && (
              <div className="absolute top-4 left-4 z-10 flex items-center gap-2">
                <div className="backdrop-blur-md bg-[#1C1917]/70 border border-white/10 text-white text-xs font-medium px-3 py-1.5 rounded-full">
                  {canManage
                    ? stream.isScreenSharing
                      ? "Sharing Screen"
                      : `${displayName} (You)`
                    : cls.teacherName || "Teacher"}
                </div>
                {canManage && !stream.camOn && !stream.isScreenSharing && (
                  <div className="backdrop-blur-md bg-[#DC2626]/85 text-white text-[11px] font-semibold px-2.5 py-1.5 rounded-full">
                    Camera Off
                  </div>
                )}
              </div>
            )}

            {/* Audio-only / Camera-off dark fallback avatar when teacher is live */}
            {canManage && stream.isBroadcasting && !stream.camOn && !stream.isScreenSharing && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#141210] z-[5]">
                <div className="w-20 h-20 rounded-full bg-[#7B1E1E] text-white font-display font-bold text-2xl flex items-center justify-center shadow-lg">
                  {(displayName || "T").slice(0, 1).toUpperCase()}
                </div>
                <div className="text-white/80 text-sm font-medium mt-3">
                  Camera is off · Audio is live
                </div>
              </div>
            )}

            {/* Student Audio Autoplay Unlock Prompt */}
            {showStudentVideo && needsAudioTap && (
              <div className="absolute bottom-20 left-1/2 -translate-x-1/2 z-20">
                <button
                  type="button"
                  onClick={handleToggleStudentAudio}
                  className="inline-flex items-center gap-2 h-10 px-5 rounded-full bg-[#F5B400] hover:bg-[#eab308] text-[#1C1917] text-xs font-bold shadow-xl transition-transform active:scale-95"
                >
                  <Volume2 className="w-4 h-4" /> Tap to Enable Audio
                </button>
              </div>
            )}

            {/* Center Empty / Waiting / Ended State */}
            {!showVideoEl && (
              <div className="relative z-10 h-full w-full flex flex-col items-center justify-center text-center px-6 py-8">
                {canManage ? (
                  isCompleted && !stream.isBroadcasting ? (
                    <div className="max-w-md space-y-4">
                      <div className="w-16 h-16 rounded-2xl bg-[#0F766E]/20 border border-[#0F766E]/40 text-[#5EEAD4] flex items-center justify-center mx-auto">
                        <CheckCircle2 className="w-8 h-8" />
                      </div>
                      <div className="space-y-1.5">
                        <h2 className="font-display text-2xl font-bold text-white">
                          Class Completed
                        </h2>
                        <p className="text-sm text-white/70 leading-relaxed">
                          {stream.lastRecording
                            ? `Recording saved as ${stream.lastRecording.name}${
                                stream.lastRecording.size ? ` (${fmtMb(stream.lastRecording.size)})` : ""
                              }.`
                            : "This live class has ended."}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                        {stream.lastRecording && (
                          <button
                            type="button"
                            onClick={stream.downloadLastRecording}
                            className="h-11 px-6 rounded-full bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-bold inline-flex items-center gap-2 transition-colors"
                          >
                            <Download className="w-4 h-4" /> Download Recording
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={statusBusy}
                          onClick={handleStartClass}
                          className="h-11 px-5 rounded-full bg-white/10 hover:bg-white/20 text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors"
                        >
                          <Radio className="w-3.5 h-3.5" /> Start Again
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="max-w-md space-y-4">
                      <div className="w-16 h-16 rounded-2xl bg-white/10 border border-white/15 text-[#F5B400] flex items-center justify-center mx-auto backdrop-blur-sm">
                        <Video className="w-8 h-8" />
                      </div>
                      <div className="space-y-1.5">
                        <h2 className="font-display text-2xl font-bold text-white">
                          {isLive ? "Resume Live Broadcast" : "Ready to Go Live"}
                        </h2>
                        <p className="text-sm text-white/70 leading-relaxed">
                          Click Start Class — your camera streams directly to enrolled students and recording starts automatically.
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={statusBusy}
                        onClick={handleStartClass}
                        className="h-12 px-7 rounded-full bg-[#DC2626] hover:bg-[#B91C1C] disabled:opacity-60 text-white text-sm font-bold inline-flex items-center gap-2 shadow-lg transition-all active:scale-95"
                      >
                        <Radio className="w-4 h-4" />
                        {statusBusy
                          ? "Opening Camera…"
                          : isLive
                          ? "Resume Camera"
                          : "Start Class"}
                      </button>
                    </div>
                  )
                ) : isCompleted ? (
                  <div className="max-w-md space-y-3">
                    <div className="w-16 h-16 rounded-2xl bg-white/10 text-[#5EEAD4] flex items-center justify-center mx-auto">
                      <CheckCircle2 className="w-8 h-8" />
                    </div>
                    <h2 className="font-display text-2xl font-bold text-white">Class Ended</h2>
                    <p className="text-sm text-white/70">
                      This live session has finished. Check the Notes tab for shared study PDFs.
                    </p>
                  </div>
                ) : isLive ? (
                  <div className="max-w-md space-y-4">
                    <div className="w-16 h-16 rounded-2xl bg-white/10 border border-white/15 text-[#F5B400] flex items-center justify-center mx-auto">
                      <RefreshCw
                        className={`w-7 h-7 ${
                          stream.studentConnState === "connecting" ||
                          stream.studentConnState === "reconnecting"
                            ? "animate-spin"
                            : ""
                        }`}
                      />
                    </div>
                    <div className="space-y-1">
                      <h2 className="font-display text-xl font-bold text-white">
                        {stream.studentConnState === "reconnecting"
                          ? "Reconnecting to Teacher…"
                          : "Connecting to Live Stream…"}
                      </h2>
                      <p className="text-sm text-white/65">
                        Video will appear automatically as soon as your teacher&apos;s camera connects.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={stream.retryConnection}
                      className="h-9 px-5 rounded-full bg-white/15 hover:bg-white/25 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                    >
                      <RefreshCw className="w-3.5 h-3.5" /> Reconnect
                    </button>
                  </div>
                ) : (
                  <div className="max-w-md space-y-3">
                    <div className="w-16 h-16 rounded-2xl bg-white/10 border border-white/15 text-[#F5B400] flex items-center justify-center mx-auto">
                      <Video className="w-7 h-7" />
                    </div>
                    <h2 className="font-display text-2xl font-bold text-white">Waiting Room</h2>
                    <p className="text-sm text-white/70 leading-relaxed">
                      Your teacher hasn&apos;t started the camera yet. Stay on this screen — the stream starts automatically.
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* Floating Glass Control Dock (Ultra Clean, Essential Controls Only) */}
            {(canManage ? stream.isBroadcasting : isLive) && (
              <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 backdrop-blur-xl bg-[#1C1917]/80 border border-white/15 rounded-full px-3 py-2 shadow-2xl">
                {canManage ? (
                  <>
                    <button
                      type="button"
                      onClick={stream.toggleMic}
                      title={stream.micOn ? "Mute microphone" : "Unmute microphone"}
                      className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors ${
                        stream.micOn
                          ? "bg-white/15 hover:bg-white/25 text-white"
                          : "bg-[#DC2626] hover:bg-[#B91C1C] text-white"
                      }`}
                    >
                      {stream.micOn ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
                    </button>

                    <button
                      type="button"
                      onClick={stream.toggleCam}
                      title={stream.camOn ? "Turn camera off" : "Turn camera on"}
                      className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors ${
                        stream.camOn
                          ? "bg-white/15 hover:bg-white/25 text-white"
                          : "bg-[#DC2626] hover:bg-[#B91C1C] text-white"
                      }`}
                    >
                      {stream.camOn ? <Video className="w-4 h-4" /> : <VideoOff className="w-4 h-4" />}
                    </button>

                    <button
                      type="button"
                      onClick={stream.toggleScreenShare}
                      title={stream.isScreenSharing ? "Stop screen share" : "Share screen"}
                      className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors ${
                        stream.isScreenSharing
                          ? "bg-[#F5B400] hover:bg-[#eab308] text-[#1C1917]"
                          : "bg-white/15 hover:bg-white/25 text-white"
                      }`}
                    >
                      {stream.isScreenSharing ? (
                        <MonitorOff className="w-4 h-4" />
                      ) : (
                        <MonitorUp className="w-4 h-4" />
                      )}
                    </button>

                    <span className="w-px h-6 bg-white/15 mx-0.5" aria-hidden="true" />

                    <button
                      type="button"
                      onClick={handleToggleFullscreen}
                      title={isFullscreen ? "Exit fullscreen" : "Fullscreen"}
                      className="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors"
                    >
                      {isFullscreen ? (
                        <Minimize2 className="w-4 h-4" />
                      ) : (
                        <Maximize2 className="w-4 h-4" />
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={statusBusy}
                      onClick={handleEndClass}
                      className="h-10 px-4 rounded-full bg-[#DC2626] hover:bg-[#B91C1C] disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                    >
                      <Square className="w-3.5 h-3.5 fill-current" />
                      {statusBusy ? "Saving…" : "End Class"}
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={handleToggleStudentAudio}
                      title={studentMuted ? "Unmute audio" : "Mute audio"}
                      className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors ${
                        studentMuted
                          ? "bg-[#DC2626] hover:bg-[#B91C1C] text-white"
                          : "bg-white/15 hover:bg-white/25 text-white"
                      }`}
                    >
                      {studentMuted ? (
                        <VolumeX className="w-4 h-4" />
                      ) : (
                        <Volume2 className="w-4 h-4" />
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={handBusy}
                      onClick={handleToggleHand}
                      title={myHandRaised ? "Lower hand" : "Raise hand"}
                      className={`h-10 px-4 rounded-full text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                        myHandRaised
                          ? "bg-[#F5B400] hover:bg-[#eab308] text-[#1C1917]"
                          : "bg-white/15 hover:bg-white/25 text-white"
                      }`}
                    >
                      <Hand className="w-4 h-4" />
                      {myHandRaised ? "Lower" : "Raise Hand"}
                    </button>

                    <button
                      type="button"
                      onClick={handleToggleFullscreen}
                      title={isFullscreen ? "Exit fullscreen" : "Fullscreen"}
                      className="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors"
                    >
                      {isFullscreen ? (
                        <Minimize2 className="w-4 h-4" />
                      ) : (
                        <Maximize2 className="w-4 h-4" />
                      )}
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Minimal Class Summary Bar */}
          <div className="px-1 flex flex-wrap items-center justify-between gap-2 text-xs text-[#78716C]">
            <p className="text-[#44403C] font-medium truncate max-w-xl">
              {cls.description || `${cls.subject} interactive live session`}
            </p>
            <div className="tabular-nums flex items-center gap-3 shrink-0">
              <span>
                {raisedHands.length} hand{raisedHands.length === 1 ? "" : "s"} raised
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {chatItems.length} message{chatItems.length === 1 ? "" : "s"}
              </span>
            </div>
          </div>
        </div>

        {/* Right Interactive Sidebar */}
        <aside className="lg:col-span-4 bg-white rounded-[24px] border border-[#E7E5E4] flex flex-col overflow-hidden lg:h-[calc(100vh-5.5rem)] lg:sticky lg:top-[4.25rem] min-h-[460px] shadow-xs">
          {/* Sidebar Tabs */}
          <div className="grid grid-cols-4 border-b border-[#E7E5E4] bg-[#FAF9F6] p-1 gap-1 shrink-0">
            {[
              { id: "chat", label: "Chat", icon: MessageSquare, count: 0 },
              { id: "polls", label: "Polls", icon: BarChart3, count: 0 },
              {
                id: "hands",
                label: canManage ? "Class" : "Hands",
                icon: canManage ? Users : Hand,
                count: raisedHands.length,
              },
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

          {/* Chat */}
          {activeSideTab === "chat" && (
            <div className="flex-1 flex flex-col min-h-0">
              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                {chatItems.length === 0 ? (
                  <div className="text-center py-12 text-xs text-[#78716C]">
                    No messages yet. Say hello or ask a doubt about today&apos;s class.
                  </div>
                ) : (
                  chatItems.map((m) => {
                    const isMine = m.senderUid === user.uid;
                    const isStaffMsg = m.senderRole === "teacher" || m.senderRole === "admin";
                    return (
                      <div key={m.id} className="group space-y-0.5">
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className={`font-semibold truncate ${
                                isStaffMsg ? "text-[#7B1E1E]" : "text-[#1C1917]"
                              }`}
                            >
                              {m.senderName}
                            </span>
                            {isStaffMsg && (
                              <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-[#FDF2F2] text-[#7B1E1E]">
                                {m.senderRole === "admin" ? "Admin" : "Teacher"}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="text-[#A8A29E] tabular-nums">
                              {fmtTimeOnly(m.createdAt)}
                            </span>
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
                          className={`text-sm leading-relaxed rounded-2xl px-3.5 py-2 break-words ${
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
                  className="flex-1 h-10 px-4 rounded-full border border-[#E7E5E4] bg-[#FAF9F6] focus:bg-white text-sm outline-none focus:border-[#7B1E1E] transition-colors"
                />
                <button
                  type="submit"
                  disabled={!chatInput.trim() || sendingChat}
                  aria-label="Send message"
                  className="w-10 h-10 rounded-full bg-[#7B1E1E] hover:bg-[#611717] disabled:opacity-45 text-white flex items-center justify-center shrink-0 transition-colors"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </div>
          )}

          {/* Polls */}
          {activeSideTab === "polls" && (
            <div className="flex-1 overflow-y-auto p-4">
              {canManage ? (
                <TeacherLivePollsPanel batchId={batchId} user={user} classes={[cls]} />
              ) : (
                <StudentLivePollsPanel batchId={batchId} user={user} classes={[cls]} />
              )}
            </div>
          )}

          {/* Hands & Attendance */}
          {activeSideTab === "hands" && (
            <div className="flex-1 overflow-y-auto p-4 space-y-5">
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
                      Students appear here automatically as they enter.
                    </p>
                  ) : (
                    <div className="divide-y divide-[#E7E5E4] border border-[#E7E5E4] rounded-xl overflow-hidden">
                      {attendance.map((row) => (
                        <div
                          key={row.id}
                          className="px-3.5 py-2.5 flex items-center justify-between gap-2 bg-white"
                        >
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

          {/* Shared Notes */}
          {activeSideTab === "notes" && (
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              <div className="text-xs text-[#78716C]">
                Smartboard PDFs shared with this batch open in a new tab so you don&apos;t miss the stream.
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
