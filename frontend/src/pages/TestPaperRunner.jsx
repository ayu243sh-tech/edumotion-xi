import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Lock,
  Printer,
  Send,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/useAuth";
import { InlineLogin } from "@/components/DoubtBox";
import {
  OPTION_LETTERS,
  SECTION_META,
  SECTION_ORDER,
  computePaperTotals,
  fetchBatchTestById,
  fetchMyAttempt,
  formatShortDate,
  parseSections,
  safeJsonParse,
  submitBatchTestAttempt,
} from "@/lib/batchTestsDb";
import {
  checkIsAdmin,
  fetchMyEnrollments,
  getMyTeacherProfile,
} from "@/lib/firestoreDb";
import {
  compressImageForUpload,
  isValidDoubtImageId,
  uploadDoubtImage,
} from "@/lib/doubtThreadDb";
import { AuthDoubtImage } from "@/components/DoubtThread";
import { getPyqPaperById } from "@/data/class12PyqPapers";

function formatClock(sec) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
}

export default function TestPaperRunner() {
  const { testId } = useParams();
  const user = useAuth();
  const fileRefs = useRef({});

  const [loading, setLoading] = useState(true);
  const [denied, setDenied] = useState(false);
  const [isStaffPreview, setIsStaffPreview] = useState(false);
  const [paper, setPaper] = useState(null);
  const [attempt, setAttempt] = useState(null);

  // Runner state
  const [started, setStarted] = useState(false);
  const [activeSec, setActiveSec] = useState("all");
  const [answers, setAnswers] = useState({});
  const [answerImages, setAnswerImages] = useState({});
  const [uploadingQid, setUploadingQid] = useState("");
  const [remainingSec, setRemainingSec] = useState(null);
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [zoomImg, setZoomImg] = useState(null);
  const [showSolutions, setShowSolutions] = useState(false);

  const draftKey = user?.uid && testId ? `emx_paper_draft_${user.uid}_${testId}` : "";

  useEffect(() => {
    if (!user || !testId) {
      setLoading(false);
      return;
    }
    let alive = true;
    (async () => {
      setLoading(true);
      setDenied(false);
      try {
        const pyqPaper = getPyqPaperById(testId);
        if (pyqPaper) {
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
              teacherRes.batchIds.some((id) => pyqPaper.batchIds.includes(id))
          );
          const isEnrolled =
            Array.isArray(enrRes) &&
            enrRes.some(
              (e) => e.status === "accepted" && pyqPaper.batchIds.includes(e.batchId)
            );
          if (!isAdmin && !isTeacher && !isEnrolled) {
            setPaper(null);
            setDenied(true);
            return;
          }
          setPaper(pyqPaper);
          setIsStaffPreview(false);
          setShowSolutions(false);
          if (draftKey) {
            try {
              const raw = localStorage.getItem(draftKey);
              if (raw) {
                const saved = JSON.parse(raw);
                if (saved?.answers && typeof saved.answers === "object") setAnswers(saved.answers);
                if (saved?.started) setStarted(true);
              }
            } catch { /* ignore */ }
          }
          return;
        }

        const [p, adminRes, teacherRes] = await Promise.all([
          fetchBatchTestById(testId),
          checkIsAdmin(user).catch(() => false),
          getMyTeacherProfile(user).catch(() => null),
        ]);
        if (!alive) return;
        if (!p) {
          setPaper(null);
          setDenied(true);
          return;
        }
        const staff =
          adminRes === true ||
          Boolean(
            teacherRes &&
              teacherRes.active !== false &&
              Array.isArray(teacherRes.batchIds) &&
              teacherRes.batchIds.includes(p.batchId)
          );
        setPaper(p);
        setIsStaffPreview(staff);

        const existingAtt = await fetchMyAttempt(testId, user.uid).catch(() => null);
        if (!alive) return;
        if (existingAtt) {
          setAttempt(existingAtt);
        } else if (draftKey) {
          try {
            const raw = localStorage.getItem(draftKey);
            if (raw) {
              const saved = JSON.parse(raw);
              if (saved?.answers && typeof saved.answers === "object") setAnswers(saved.answers);
              if (saved?.answerImages && typeof saved.answerImages === "object") setAnswerImages(saved.answerImages);
              if (saved?.started) setStarted(true);
            }
          } catch { /* ignore */ }
        }
      } catch {
        if (alive) setDenied(true);
      } finally {
        if (alive) setLoading(false);
      }
    })();

    return () => {
      alive = false;
    };
  }, [user, testId, draftKey]);

  const sections = useMemo(() => (paper ? parseSections(paper) : null), [paper]);
  const totals = useMemo(() => (sections ? computePaperTotals(sections) : null), [sections]);
  const isBuiltInPyq = Boolean(paper?.isBuiltInPyq);

  const pyqMcqScore = useMemo(() => {
    if (!isBuiltInPyq || !sections) return { score: 0, max: 0, attempted: 0 };
    const key = paper?.answerKey?.mcqAnswers || {};
    let score = 0;
    let max = 0;
    let attempted = 0;
    for (const q of sections.sectionA || []) {
      const m = Number(q.marks) || 1;
      max += m;
      const picked = answers[q.id];
      if (picked === 0 || picked === 1 || picked === 2 || picked === 3) {
        attempted += 1;
        if (picked === key[q.id]) score += m;
      }
    }
    return { score, max, attempted };
  }, [isBuiltInPyq, sections, paper, answers]);

  // Persist local draft safely (zero Firestore writes per keystroke)
  useEffect(() => {
    if (!draftKey || attempt || isStaffPreview) return;
    try {
      localStorage.setItem(draftKey, JSON.stringify({ started, answers, answerImages }));
    } catch { /* ignore storage limit */ }
  }, [draftKey, started, answers, answerImages, attempt, isStaffPreview]);

  // Countdown timer when student starts a timed paper
  useEffect(() => {
    if (!started || attempt || !paper?.durationMin || paper.durationMin <= 0) return;
    setRemainingSec((prev) => (prev === null ? paper.durationMin * 60 : prev));
    const timer = setInterval(() => {
      setRemainingSec((prev) => (prev !== null && prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [started, attempt, paper?.durationMin]);

  const answeredCount = useMemo(() => {
    if (!sections) return 0;
    let count = 0;
    for (const letter of SECTION_ORDER) {
      for (const q of sections[SECTION_META[letter].key] || []) {
        const val = answers[q.id];
        const hasText = typeof val === "string" && val.trim().length > 0;
        const hasMcq = val === 0 || val === 1 || val === 2 || val === 3;
        const hasImg = isValidDoubtImageId(answerImages[q.id]);
        if (hasText || hasMcq || hasImg) count += 1;
      }
    }
    return count;
  }, [sections, answers, answerImages]);

  const handleAttachPhoto = async (qId, file) => {
    if (!file) return;
    setUploadingQid(qId);
    try {
      const processed = await compressImageForUpload(file);
      const imageId = await uploadDoubtImage(user, processed);
      setAnswerImages((prev) => ({ ...prev, [qId]: imageId }));
      toast.success("Handwritten photo attached.");
    } catch (err) {
      toast.error(err?.message || "Could not upload image.");
    } finally {
      setUploadingQid("");
      if (fileRefs.current[qId]) fileRefs.current[qId].value = "";
    }
  };

  const handleFinalSubmit = async () => {
    if (!paper || !user || isStaffPreview) return;
    setSubmitting(true);
    try {
      await submitBatchTestAttempt(user, paper, { answers, answerImages });
      if (draftKey) {
        try {
          localStorage.removeItem(draftKey);
        } catch { /* ignore */ }
      }
      const fresh = await fetchMyAttempt(paper.id, user.uid);
      setAttempt(fresh);
      setConfirmSubmitOpen(false);
      toast.success("Test paper submitted successfully!");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      toast.error(err?.message || "Could not submit your paper. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  if (user === undefined) return null;

  if (!user) {
    return (
      <div className="max-w-md mx-auto px-6 py-16">
        <div className="bg-white rounded-[22px] border border-[#E7E5E4] p-7">
          <InlineLogin message="Sign in with your enrolled account to open this test paper." />
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto px-6 py-16 text-center text-sm text-[#78716C]">
        Loading question paper…
      </div>
    );
  }

  if (denied || !paper || !sections || !totals) {
    return (
      <div className="max-w-lg mx-auto px-6 py-16 text-center space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-[#FEF3C7] text-[#7B1E1E] flex items-center justify-center mx-auto">
          <Lock className="w-6 h-6" />
        </div>
        <h1 className="font-display text-2xl font-bold text-[#1C1917]">Paper Not Accessible</h1>
        <p className="text-sm text-[#78716C]">
          This test paper is either still a draft or restricted to students enrolled in its batch.
        </p>
        <Link
          to="/tests"
          className="inline-flex items-center gap-1.5 h-10 px-5 rounded-full bg-[#7B1E1E] text-white text-sm font-semibold"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Test Papers
        </Link>
      </div>
    );
  }

  // ==================== RESULT / SUBMITTED VIEW ====================
  if (attempt) {
    const submittedAnswers = safeJsonParse(attempt.answersJson, {});
    const submittedImgs = safeJsonParse(attempt.answerImagesJson, {});
    const sectionScores = safeJsonParse(attempt.sectionScoresJson, {});
    const qMarks = safeJsonParse(attempt.questionMarksJson, {});
    const qRemarks = safeJsonParse(attempt.questionRemarksJson, {});
    const revealedMcqs = safeJsonParse(attempt.revealedMcqAnswersJson, {});
    const isGraded = attempt.status === "graded";

    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
          <Link to="/tests" className="inline-flex items-center gap-1.5 text-sm font-medium text-[#57534E] hover:text-[#7B1E1E]">
            <ArrowLeft className="w-4 h-4" /> All Test Papers
          </Link>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 h-9 px-4 rounded-full border border-[#E7E5E4] bg-white hover:border-[#7B1E1E] text-xs font-semibold text-[#44403C]"
          >
            <Printer className="w-3.5 h-3.5" /> Print Sheet
          </button>
        </div>

        {/* Scorecard header */}
        <div className="bg-white rounded-[24px] border border-[#E7E5E4] p-6 sm:p-8 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="text-xs font-mono-em text-[#78716C]">
                {paper.batchName} · {paper.subject} · Submitted {formatShortDate(attempt.submittedAt)}
              </div>
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#1C1917]">{paper.title}</h1>
            </div>
            <div className="text-right">
              {isGraded ? (
                <>
                  <div className="font-display text-3xl sm:text-4xl font-bold text-[#0F766E] tabular-nums">
                    {attempt.totalScore} / {attempt.maxMarks}
                  </div>
                  <div className="text-xs font-semibold text-[#0F766E]">
                    Checked{attempt.gradedBy ? ` by ${attempt.gradedBy}` : ""}
                  </div>
                </>
              ) : (
                <>
                  <div className="font-display text-xl font-bold text-[#92400E]">Awaiting Evaluation</div>
                  <div className="text-xs text-[#78716C]">Your teacher will release marks shortly</div>
                </>
              )}
            </div>
          </div>

          {isGraded && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4 border-t border-[#E7E5E4]">
              {SECTION_ORDER.map((letter) => (
                <div key={letter} className="bg-[#FAF9F6] rounded-xl px-4 py-3">
                  <div className="text-xs text-[#78716C]">{SECTION_META[letter].label}</div>
                  <div className="font-mono-em font-bold text-base text-[#1C1917] tabular-nums mt-0.5">
                    {sectionScores[letter] ?? 0} / {totals.marksBySection[letter]}
                  </div>
                </div>
              ))}
            </div>
          )}

          {isGraded && attempt.teacherNote && (
            <div className="bg-[#FDF2F2] rounded-xl p-4 text-sm text-[#1C1917]">
              <div className="text-xs font-semibold text-[#7B1E1E] mb-1">Teacher Feedback</div>
              <p className="whitespace-pre-line">{attempt.teacherNote}</p>
            </div>
          )}
        </div>

        {/* Review answers section-wise */}
        {SECTION_ORDER.map((letter) => {
          const meta = SECTION_META[letter];
          const qs = sections[meta.key] || [];
          if (qs.length === 0) return null;
          return (
            <div key={letter} className="bg-white rounded-[22px] border border-[#E7E5E4] p-6 space-y-5">
              <div className="border-b border-[#E7E5E4] pb-3 flex items-center justify-between gap-2">
                <h2 className="font-display font-bold text-lg text-[#7B1E1E]">
                  {meta.label} — {meta.title}
                </h2>
                <span className="text-xs font-mono-em text-[#78716C] tabular-nums">
                  {totals.marksBySection[letter]} Marks
                </span>
              </div>

              {qs.map((q, idx) => {
                const ans = submittedAnswers[q.id];
                const imgId = submittedImgs[q.id];
                const correctIdx = revealedMcqs[q.id];
                return (
                  <div key={q.id} className="space-y-2 pb-5 border-b border-[#E7E5E4] last:border-b-0 last:pb-0">
                    <div className="flex items-start justify-between gap-3">
                      <p className="text-sm sm:text-[15px] font-medium text-[#1C1917] leading-relaxed">
                        <b className="mr-1.5">Q{idx + 1}.</b>
                        {q.text}
                      </p>
                      <span className="text-xs font-mono-em font-semibold shrink-0 tabular-nums text-[#44403C]">
                        {isGraded ? `${qMarks[q.id] ?? 0} / ${q.marks}` : `${q.marks} M`}
                      </span>
                    </div>

                    {meta.isMcq ? (
                      <div className="text-xs sm:text-sm bg-[#FAF9F6] rounded-xl p-3.5 space-y-1">
                        <div>
                          Your answer:{" "}
                          <b>
                            {ans === 0 || ans === 1 || ans === 2 || ans === 3
                              ? `${OPTION_LETTERS[ans]}. ${q.options?.[ans] || ""}`
                              : "Not answered"}
                          </b>
                        </div>
                        {isGraded && (correctIdx === 0 || correctIdx === 1 || correctIdx === 2 || correctIdx === 3) && (
                          <div className={ans === correctIdx ? "text-[#0F766E] font-semibold" : "text-[#B91C1C] font-semibold"}>
                            Correct answer: {OPTION_LETTERS[correctIdx]}. {q.options?.[correctIdx] || ""}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <div className="text-sm bg-[#FAF9F6] rounded-xl p-3.5 text-[#1C1917] whitespace-pre-line leading-relaxed">
                          {ans ? ans : <span className="text-[#78716C] italic">No typed response.</span>}
                        </div>
                        {isValidDoubtImageId(imgId) && (
                          <AuthDoubtImage
                            imageId={imgId}
                            user={user}
                            alt={`Handwritten response Q${idx + 1}`}
                            onOpen={(url, alt) => setZoomImg({ url, alt })}
                          />
                        )}
                      </div>
                    )}

                    {isGraded && qRemarks[q.id] && (
                      <div className="text-xs text-[#7B1E1E] bg-[#FDF2F2] rounded-lg px-3 py-2">
                        <b>Remark:</b> {qRemarks[q.id]}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          );
        })}

        {zoomImg && (
          <div
            className="fixed inset-0 z-50 bg-[#1C1917]/85 flex items-center justify-center p-4"
            onClick={() => setZoomImg(null)}
          >
            <button type="button" onClick={() => setZoomImg(null)} className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white flex items-center justify-center">
              <X className="w-5 h-5" />
            </button>
            <img src={zoomImg.url} alt={zoomImg.alt} onClick={(e) => e.stopPropagation()} className="max-w-full max-h-[88vh] rounded-2xl bg-white object-contain" />
          </div>
        )}
      </div>
    );
  }

  // ==================== PRE-START INSTRUCTIONS SHEET ====================
  if (!started) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10 space-y-6">
        <div className="flex items-center justify-between print:hidden">
          <Link to="/tests" className="inline-flex items-center gap-1.5 text-sm font-medium text-[#57534E] hover:text-[#7B1E1E]">
            <ArrowLeft className="w-4 h-4" /> Back to Test Papers
          </Link>
          <button
            type="button"
            onClick={() => {
              setStarted(true);
              setTimeout(() => window.print(), 200);
            }}
            className="inline-flex items-center gap-1.5 h-9 px-4 rounded-full border border-[#E7E5E4] bg-white hover:border-[#7B1E1E] text-xs font-semibold text-[#44403C]"
          >
            <Printer className="w-3.5 h-3.5" /> Print Question Paper
          </button>
        </div>

        <div className="bg-white rounded-[24px] border border-[#E7E5E4] p-7 sm:p-10 space-y-6">
          <div className="text-center border-b border-[#E7E5E4] pb-6 space-y-2">
            <div className="text-xs font-mono-em text-[#78716C]">
              EduMotion XI · {paper.batchName}
            </div>
            <h1 className="font-display text-2xl sm:text-4xl font-bold text-[#1C1917] leading-tight">
              {paper.title}
            </h1>
            <div className="text-sm text-[#57534E]">
              Subject: <b className="text-[#1C1917]">{paper.subject}</b>
              {paper.chapterName ? <> · {paper.chapterName}</> : null}
            </div>
            <div className="flex items-center justify-center gap-6 pt-2 text-xs font-mono-em text-[#44403C] tabular-nums">
              <span>Max Marks: <b>{totals.totalMarks}</b></span>
              <span>Time Allowed: <b>{paper.durationMin > 0 ? `${paper.durationMin} min` : "Untimed"}</b></span>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {SECTION_ORDER.map((letter) => (
              <div key={letter} className="bg-[#FAF9F6] rounded-xl p-3.5 text-center border border-[#E7E5E4]">
                <div className="text-xs font-semibold text-[#7B1E1E]">{SECTION_META[letter].label}</div>
                <div className="text-[11px] text-[#78716C] mt-0.5">{SECTION_META[letter].shortTitle}</div>
                <div className="font-mono-em text-xs font-bold text-[#1C1917] tabular-nums mt-1.5">
                  {totals.counts[letter]} Q · {totals.marksBySection[letter]} M
                </div>
              </div>
            ))}
          </div>

          {paper.instructions && (
            <div className="space-y-2">
              <h2 className="font-display font-bold text-sm text-[#1C1917]">General Instructions</h2>
              <p className="text-sm text-[#57534E] whitespace-pre-line leading-relaxed">
                {paper.instructions}
              </p>
            </div>
          )}

          {isStaffPreview && (
            <div className="rounded-xl bg-[#FEF9EC] border border-[#F5D08A] px-4 py-3 text-xs text-[#92400E]">
              Teacher/Admin Preview Mode — you can view and print this full paper without creating a student submission.
            </div>
          )}

          {isBuiltInPyq && (
            <div className="rounded-xl bg-[#FAF9F6] border border-[#E7E5E4] px-4 py-3 text-xs text-[#44403C]">
              CBSE Class 12 Previous Year Board Practice Paper — write your answers locally, use the countdown timer, print anytime, and tap <b>Check Answers &amp; Marking Scheme</b> to self-evaluate.
            </div>
          )}

          <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => setStarted(true)}
              className="h-12 px-8 rounded-full bg-[#7B1E1E] hover:bg-[#611717] text-white font-semibold text-sm transition-colors"
            >
              {isStaffPreview ? "Open Paper Preview" : isBuiltInPyq ? "Start Practice Paper" : "Start Test Paper"}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ==================== INTERACTIVE PAPER SHEET ====================
  const visibleSections = activeSec === "all" ? SECTION_ORDER : [activeSec];

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 pb-20 pt-4 space-y-6">
      {/* Compact sticky exam bar (<= 15% mobile height) */}
      <div className="sticky top-16 z-30 bg-[#FAF9F6]/95 backdrop-blur border-b border-[#E7E5E4] -mx-4 sm:-mx-6 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-2 print:hidden">
        <div className="min-w-0">
          <div className="font-display font-bold text-sm sm:text-base text-[#1C1917] truncate">
            {paper.title}
          </div>
          <div className="text-[11px] font-mono-em text-[#78716C] tabular-nums">
            {answeredCount}/{totals.totalQuestions} answered · {totals.totalMarks} marks
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {remainingSec !== null && !isStaffPreview && (
            <span
              className={`inline-flex items-center gap-1 text-xs font-mono-em font-bold tabular-nums px-2.5 py-1 rounded-full ${
                remainingSec < 300 ? "bg-[#FEE2E2] text-[#B91C1C]" : "bg-[#F5F5F4] text-[#44403C]"
              }`}
            >
              <Clock className="w-3.5 h-3.5" /> {formatClock(remainingSec)}
            </span>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            title="Print Question Paper"
            className="w-9 h-9 rounded-full border border-[#E7E5E4] bg-white hover:border-[#7B1E1E] flex items-center justify-center text-[#57534E]"
          >
            <Printer className="w-4 h-4" />
          </button>
          {!isStaffPreview && isBuiltInPyq && (
            <button
              type="button"
              onClick={() => setShowSolutions((prev) => !prev)}
              className="h-9 px-4 rounded-full bg-[#0F766E] hover:bg-[#115E59] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              {showSolutions ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              {showSolutions ? "Hide Answers" : "Check Answers"}
            </button>
          )}
          {!isStaffPreview && !isBuiltInPyq && (
            <button
              type="button"
              onClick={() => setConfirmSubmitOpen(true)}
              className="h-9 px-4 rounded-full bg-[#7B1E1E] hover:bg-[#611717] text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Send className="w-3.5 h-3.5" /> Submit
            </button>
          )}
        </div>
      </div>

      {/* Section filter bar */}
      <div className="flex flex-wrap items-center gap-1.5 bg-[#F5F5F4] p-1 rounded-xl border border-[#E7E5E4] print:hidden">
        <button
          type="button"
          onClick={() => setActiveSec("all")}
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
            activeSec === "all" ? "bg-white text-[#1C1917] shadow-xs" : "text-[#57534E]"
          }`}
        >
          Full Paper
        </button>
        {SECTION_ORDER.map((letter) => {
          if (totals.counts[letter] === 0) return null;
          return (
            <button
              key={letter}
              type="button"
              onClick={() => setActiveSec(letter)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                activeSec === letter ? "bg-[#7B1E1E] text-white" : "text-[#57534E] hover:bg-white"
              }`}
            >
              {SECTION_META[letter].label} ({totals.counts[letter]})
            </button>
          );
        })}
      </div>

      {/* Printed header (visible when printing) */}
      <div className="hidden print:block text-center border-b border-black pb-4 mb-6">
        <h1 className="text-2xl font-bold">{paper.title}</h1>
        <p className="text-sm mt-1">
          {paper.batchName} · {paper.subject} · Max Marks: {totals.totalMarks}
          {paper.durationMin > 0 ? ` · Time: ${paper.durationMin} min` : ""}
        </p>
      </div>

      {/* PYQ Self-Evaluation Scorecard when solutions are revealed */}
      {isBuiltInPyq && showSolutions && (
        <div className="bg-[#F0FDFA] rounded-[20px] border border-[#99F6E4] p-5 flex flex-wrap items-center justify-between gap-4 print:hidden">
          <div className="space-y-0.5">
            <div className="text-xs font-mono-em text-[#0F766E] font-semibold">
              SELF-CHECK · MARKING SCHEME UNLOCKED
            </div>
            <div className="font-display text-lg font-bold text-[#1C1917]">
              Section A MCQ Score:{" "}
              <span className="text-[#0F766E] tabular-nums">
                {pyqMcqScore.score} / {pyqMcqScore.max}
              </span>
            </div>
            <p className="text-xs text-[#44403C]">
              Compare your written Section B, C &amp; D answers against the CBSE marking hints shown under each question.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowSolutions(false)}
            className="h-9 px-4 rounded-full border border-[#0F766E]/30 bg-white text-xs font-semibold text-[#0F766E] hover:bg-[#CCFBF1]"
          >
            Hide Solutions
          </button>
        </div>
      )}

      {/* Sections */}
      {visibleSections.map((letter) => {
        const meta = SECTION_META[letter];
        const qs = sections[meta.key] || [];
        if (qs.length === 0) return null;

        return (
          <section
            key={letter}
            className="bg-white rounded-[22px] border border-[#E7E5E4] p-6 sm:p-8 space-y-7 print:border-0 print:p-0 print:rounded-none"
          >
            <div className="border-b border-[#E7E5E4] pb-3 flex items-baseline justify-between gap-2">
              <div>
                <h2 className="font-display text-lg sm:text-xl font-bold text-[#7B1E1E]">
                  {meta.label}
                </h2>
                <p className="text-xs text-[#78716C]">{meta.title}</p>
              </div>
              <div className="text-xs font-mono-em font-semibold text-[#44403C] tabular-nums">
                {totals.marksBySection[letter]} Marks
              </div>
            </div>

            {qs.map((q, idx) => (
              <div
                key={q.id}
                className="space-y-3 pb-6 border-b border-[#E7E5E4] last:border-b-0 last:pb-0"
              >
                <div className="flex items-start justify-between gap-4">
                  <p className="text-[15px] sm:text-base text-[#1C1917] leading-relaxed font-medium">
                    <span className="font-bold mr-2 tabular-nums">Q{idx + 1}.</span>
                    {q.text}
                  </p>
                  <span className="text-xs font-mono-em text-[#57534E] shrink-0 tabular-nums pt-0.5">
                    [{q.marks} {q.marks === 1 ? "mark" : "marks"}]
                  </span>
                </div>

                {q.orText && (
                  <div className="space-y-1.5 pl-4 border-t border-dashed border-[#D6D3D1] pt-2.5">
                    <div className="text-[11px] font-mono-em font-bold text-[#7B1E1E]">OR</div>
                    <p className="text-[15px] text-[#44403C] leading-relaxed">{q.orText}</p>
                  </div>
                )}

                {meta.isMcq ? (
                  <div className="space-y-2.5 pt-1">
                    <div className="grid sm:grid-cols-2 gap-2.5">
                      {OPTION_LETTERS.map((optLetter, optIdx) => {
                        const selected = answers[q.id] === optIdx;
                        const correctIdx = isBuiltInPyq ? paper.answerKey?.mcqAnswers?.[q.id] : undefined;
                        const reveal = isBuiltInPyq && showSolutions;
                        const isCorrect = reveal && optIdx === correctIdx;
                        const isWrongSelected = reveal && selected && optIdx !== correctIdx;
                        return (
                          <button
                            key={optLetter}
                            type="button"
                            disabled={isStaffPreview}
                            onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: optIdx }))}
                            className={`text-left px-4 py-3 rounded-xl border text-sm transition-colors flex items-start gap-2.5 ${
                              isCorrect
                                ? "border-[#0F766E] bg-[#F0FDFA] text-[#115E59] font-semibold"
                                : isWrongSelected
                                ? "border-[#B91C1C] bg-[#FEF2F2] text-[#991B1B]"
                                : selected
                                ? "border-[#7B1E1E] bg-[#FDF2F2] text-[#1C1917] font-medium"
                                : "border-[#E7E5E4] bg-[#FAF9F6] hover:border-[#A8A29E] text-[#44403C]"
                            }`}
                          >
                            <span
                              className={`w-6 h-6 rounded-full text-xs font-bold shrink-0 flex items-center justify-center ${
                                isCorrect
                                  ? "bg-[#0F766E] text-white"
                                  : isWrongSelected
                                  ? "bg-[#B91C1C] text-white"
                                  : selected
                                  ? "bg-[#7B1E1E] text-white"
                                  : "bg-white border border-[#D6D3D1] text-[#57534E]"
                              }`}
                            >
                              {optLetter}
                            </span>
                            <span className="pt-0.5 leading-snug">{q.options?.[optIdx] || ""}</span>
                          </button>
                        );
                      })}
                    </div>
                    {isBuiltInPyq && showSolutions && paper.answerKey?.modelAnswers?.[q.id] && (
                      <div className="rounded-xl bg-[#FEF9EC] border border-[#F5D08A] px-3.5 py-2.5 text-xs text-[#78350F] leading-relaxed">
                        <b>Answer Explanation:</b> {paper.answerKey.modelAnswers[q.id]}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-2.5 pt-1 print:hidden">
                    <div className="flex items-center justify-between gap-2 text-xs text-[#78716C]">
                      <span>{q.wordHint ? `Suggested length: ${q.wordHint}` : "Write your answer clearly"}</span>
                      {!isStaffPreview && !isBuiltInPyq && (
                        <>
                          <input
                            ref={(el) => {
                              fileRefs.current[q.id] = el;
                            }}
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            capture="environment"
                            className="hidden"
                            onChange={(e) => handleAttachPhoto(q.id, e.target.files?.[0])}
                          />
                          <button
                            type="button"
                            disabled={uploadingQid === q.id}
                            onClick={() => fileRefs.current[q.id]?.click()}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-[#7B1E1E] hover:underline"
                          >
                            <Camera className="w-3.5 h-3.5" />
                            {uploadingQid === q.id ? "Uploading…" : answerImages[q.id] ? "Change photo" : "Attach handwritten photo"}
                          </button>
                        </>
                      )}
                    </div>

                    <textarea
                      rows={meta.rows}
                      disabled={isStaffPreview}
                      maxLength={4000}
                      placeholder="Write your answer here…"
                      value={typeof answers[q.id] === "string" ? answers[q.id] : ""}
                      onChange={(e) => setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                      className="w-full rounded-xl border border-[#E7E5E4] bg-[#FAF9F6] focus:bg-white px-4 py-3 text-sm text-[#1C1917] leading-relaxed outline-none focus:border-[#7B1E1E] resize-y"
                    />

                    {isValidDoubtImageId(answerImages[q.id]) && (
                      <div className="relative inline-block">
                        <AuthDoubtImage
                          imageId={answerImages[q.id]}
                          user={user}
                          alt={`Attached answer Q${idx + 1}`}
                          onOpen={(url, alt) => setZoomImg({ url, alt })}
                        />
                        {!isStaffPreview && (
                          <button
                            type="button"
                            onClick={() =>
                              setAnswerImages((prev) => {
                                const next = { ...prev };
                                delete next[q.id];
                                return next;
                              })
                            }
                            className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-[#1C1917] text-white flex items-center justify-center shadow"
                            aria-label="Remove photo"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    )}

                    {isBuiltInPyq && showSolutions && paper.answerKey?.modelAnswers?.[q.id] && (
                      <div className="rounded-xl bg-[#FEF9EC] border border-[#F5D08A] px-3.5 py-2.5 text-xs text-[#78350F] leading-relaxed">
                        <b>Marking Scheme Hint:</b> {paper.answerKey.modelAnswers[q.id]}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </section>
        );
      })}

      {/* Bottom submit / check answers bar */}
      {!isStaffPreview && (
        <div className="bg-white rounded-[20px] border border-[#E7E5E4] p-5 flex flex-wrap items-center justify-between gap-3 print:hidden">
          <div className="text-sm text-[#57534E] tabular-nums">
            Answered <b className="text-[#1C1917]">{answeredCount}</b> of <b className="text-[#1C1917]">{totals.totalQuestions}</b> questions
          </div>
          {isBuiltInPyq ? (
            <button
              type="button"
              onClick={() => {
                setShowSolutions((prev) => !prev);
                if (!showSolutions) window.scrollTo({ top: 0, behavior: "smooth" });
              }}
              className="h-11 px-7 rounded-full bg-[#0F766E] hover:bg-[#115E59] text-white text-sm font-semibold inline-flex items-center gap-2"
            >
              {showSolutions ? <EyeOff className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
              {showSolutions ? "Hide Answers & Marking Scheme" : "Check Answers & Marking Scheme"}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmSubmitOpen(true)}
              className="h-11 px-7 rounded-full bg-[#7B1E1E] hover:bg-[#611717] text-white text-sm font-semibold inline-flex items-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4" /> Submit Final Paper
            </button>
          )}
        </div>
      )}

      {/* Confirm Submit Modal */}
      {confirmSubmitOpen && (
        <div className="fixed inset-0 z-50 bg-[#1C1917]/65 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-[24px] border border-[#E7E5E4] max-w-md w-full p-6 space-y-4 shadow-2xl">
            <h3 className="font-display text-xl font-bold text-[#1C1917]">Submit Test Paper?</h3>
            <p className="text-sm text-[#57534E] leading-relaxed">
              You have answered <b className="text-[#1C1917] tabular-nums">{answeredCount} / {totals.totalQuestions}</b> questions. Once submitted, your paper will be sent to your batch teacher for checking.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setConfirmSubmitOpen(false)}
                className="h-10 px-4 rounded-full border border-[#E7E5E4] text-sm font-semibold text-[#57534E]"
              >
                Keep Writing
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleFinalSubmit}
                className="h-10 px-6 rounded-full bg-[#7B1E1E] hover:bg-[#611717] disabled:opacity-50 text-white text-sm font-semibold"
              >
                {submitting ? "Submitting…" : "Yes, Submit Paper"}
              </button>
            </div>
          </div>
        </div>
      )}

      {zoomImg && (
        <div
          className="fixed inset-0 z-50 bg-[#1C1917]/85 flex items-center justify-center p-4"
          onClick={() => setZoomImg(null)}
        >
          <button type="button" onClick={() => setZoomImg(null)} className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white flex items-center justify-center">
            <X className="w-5 h-5" />
          </button>
          <img src={zoomImg.url} alt={zoomImg.alt} onClick={(e) => e.stopPropagation()} className="max-w-full max-h-[88vh] rounded-2xl bg-white object-contain" />
        </div>
      )}
    </div>
  );
}
